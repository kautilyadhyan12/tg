// MIGRATION 0263 (the old password sign-in, closed; Kd, 2026-12-04), read out of the shipped file and run on fixture rows.
// It runs on TEMPORARY copies of the three tables it reads or changes, which shadow the real ones for this connection only,
// so it never touches or locks a live row; everything is rolled back.
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

class Rollback extends Error {}

const TABLES = ["one_time_tokens", "refresh_tokens", "users"];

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

  it("wipes every account's password, ends the sign-ins open on an address never proved, and leaves everything else as it was", async () => {
    const migration = await readFile(new URL("../drizzle/0263_old_passwords_wiped.sql", import.meta.url), "utf8");
    if (!/^UPDATE "users" SET "password_hash" = NULL, "hash_algo" = NULL/m.test(migration)) throw new Error("0263 no longer holds its UPDATE");
    const named = [...new Set([...migration.matchAll(/(?:UPDATE|FROM|JOIN|INTO)\s+"(\w+)"/g)].map((m) => m[1]))].sort();
    expect(named, "every table 0263 names is shadowed here").toEqual(TABLES);
    let before: Row[] = [];
    let after: Row[] = [];
    let sessions: { label: string; revoked: boolean; unchanged: boolean }[] = [];
    await sql
      .begin(async (tx) => {
        for (const table of TABLES) {
          await tx.unsafe(`CREATE TEMP TABLE "${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS) ON COMMIT DROP`);
        }
        await tx`ALTER TABLE pg_temp.users ADD COLUMN label text`;
        await tx`ALTER TABLE pg_temp.refresh_tokens ADD COLUMN label text`;
        const person = async (label: string, email: string | null, hash: string | null, algo: string | null, status = "active"): Promise<string> => {
          const [row] = await tx<{ id: string }[]>`
            INSERT INTO pg_temp.users (id, email, password_hash, hash_algo, display_name, status, label)
            VALUES (gen_random_uuid(), ${email}, ${hash}, ${algo}, ${`Name ${label}`}, ${status}, ${label})
            RETURNING id::text`;
          if (row === undefined) throw new Error("no row");
          return row.id;
        };
        const proved = async (userId: string) => {
          await tx`
            INSERT INTO pg_temp.one_time_tokens (user_id, purpose, token_hash, expires_at, used_at)
            VALUES (${userId}, 'verify_email', md5(random()::text), now(), now())`;
        };
        const session = async (userId: string, label: string, revokedAt: string | null = null) => {
          await tx`
            INSERT INTO pg_temp.refresh_tokens (user_id, family_id, token_hash, expires_at, revoked_at, label)
            VALUES (${userId}, gen_random_uuid(), md5(random()::text), now() + interval '30 days', ${revokedAt}::timestamptz, ${label})`;
        };
        const neverProved = await person("argon2id", "a@example.com", "$argon2id$v=19$m=19456,t=2,p=1$x$y", "argon2id");
        const provedBcrypt = await person("bcrypt", "b@example.com", "$2a$10$abcdefghijklmnopqrstuv", "bcrypt");
        await proved(provedBcrypt);
        await person("deleted in its undo days", null, "$argon2id$v=19$m=19456,t=2,p=1$x$z", "argon2id", "deleted");
        const codeOnly = await person("code or Google only", "c@example.com", null, null);
        await proved(codeOnly);
        await person("an algorithm left without its hash", "e@example.com", null, "argon2id");
        // An unproved address's verification token not yet used is no proof.
        await tx`
          INSERT INTO pg_temp.one_time_tokens (user_id, purpose, token_hash, expires_at)
          VALUES (${neverProved}, 'verify_email', md5(random()::text), now() + interval '1 day')`;
        await session(neverProved, "never proved, open");
        await session(neverProved, "never proved, already ended", "2026-11-01T00:00:00Z");
        await session(provedBcrypt, "proved, password, open");
        await session(codeOnly, "proved, code, open");
        const read = () => tx<Row[]>`SELECT label, email::text, password_hash, hash_algo, status, display_name FROM pg_temp.users ORDER BY label`;
        const readSessions = () => tx<{ label: string; revoked_at: Date | null }[]>`SELECT label, revoked_at FROM pg_temp.refresh_tokens ORDER BY label`;
        before = await read();
        const sessionsBefore = await readSessions();
        await tx.unsafe(migration);
        after = await read();
        sessions = (await readSessions()).map((s, i) => ({
          label: s.label,
          revoked: s.revoked_at !== null,
          unchanged: s.revoked_at?.getTime() === sessionsBefore[i]?.revoked_at?.getTime(),
        }));
        throw new Rollback();
      })
      .catch((err: unknown) => {
        if (!(err instanceof Rollback)) throw err;
      });
    expect(before.filter((r) => r.password_hash !== null)).toHaveLength(3);
    expect(after.map((r) => [r.label, r.password_hash, r.hash_algo])).toEqual(before.map((r) => [r.label, null, null]));
    expect(after.map((r) => [r.label, r.email, r.status, r.display_name])).toEqual(before.map((r) => [r.label, r.email, r.status, r.display_name]));
    expect(sessions).toEqual([
      { label: "never proved, already ended", revoked: true, unchanged: true },
      { label: "never proved, open", revoked: true, unchanged: false },
      { label: "proved, code, open", revoked: false, unchanged: true },
      { label: "proved, password, open", revoked: false, unchanged: true },
    ]);
  });
});
