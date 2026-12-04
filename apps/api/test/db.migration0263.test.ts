// MIGRATION 0263 (the old password sign-in, closed; Kd, 2026-12-04), read out of the shipped file and run on
// fixture rows. It runs on a TEMPORARY `users` table, which shadows the real one for this connection only, so it
// never touches or locks a live row; everything is rolled back.
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

class Rollback extends Error {}

interface Row {
  label: string;
  email: string | null;
  password_hash: string | null;
  hash_algo: string | null;
  status: string;
  display_name: string;
}

d("migration 0263 (no account keeps a password)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 1 });
  afterAll(async () => {
    await sql.end({ timeout: 5 });
  });

  it("wipes every account's password and leaves everything else on the row as it was", async () => {
    const migration = await readFile(new URL("../drizzle/0263_old_passwords_wiped.sql", import.meta.url), "utf8");
    if (!/^UPDATE "users" SET "password_hash" = NULL, "hash_algo" = NULL/m.test(migration)) throw new Error("0263 no longer holds its UPDATE");
    let before: Row[] = [];
    let after: Row[] = [];
    await sql
      .begin(async (tx) => {
        await tx`CREATE TEMP TABLE users (LIKE public.users INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP`;
        await tx`ALTER TABLE pg_temp.users ADD COLUMN label text`;
        const person = async (label: string, email: string | null, hash: string | null, algo: string | null, status = "active") => {
          await tx`
            INSERT INTO pg_temp.users (id, email, password_hash, hash_algo, display_name, status, label)
            VALUES (gen_random_uuid(), ${email}, ${hash}, ${algo}, ${`Name ${label}`}, ${status}, ${label})`;
        };
        await person("argon2id", "a@example.com", "$argon2id$v=19$m=19456,t=2,p=1$x$y", "argon2id");
        await person("bcrypt", "b@example.com", "$2a$10$abcdefghijklmnopqrstuv", "bcrypt");
        await person("deleted in its undo days", null, "$argon2id$v=19$m=19456,t=2,p=1$x$z", "argon2id", "deleted");
        await person("code or Google only", "c@example.com", null, null);
        await person("an algorithm left without its hash", "e@example.com", null, "argon2id");
        const read = () => tx<Row[]>`SELECT label, email::text, password_hash, hash_algo, status, display_name FROM pg_temp.users ORDER BY label`;
        before = await read();
        await tx.unsafe(migration);
        after = await read();
        throw new Rollback();
      })
      .catch((err: unknown) => {
        if (!(err instanceof Rollback)) throw err;
      });
    expect(before.filter((r) => r.password_hash !== null)).toHaveLength(3);
    expect(after.map((r) => [r.label, r.password_hash, r.hash_algo])).toEqual(before.map((r) => [r.label, null, null]));
    expect(after.map((r) => [r.label, r.email, r.status, r.display_name])).toEqual(before.map((r) => [r.label, r.email, r.status, r.display_name]));
  });
});
