// MIGRATION 0308 (ROADMAP Stage 2 item 14f): a business's plan paid while Paddle and Razorpay were in test mode says so. Read out of the
// shipped file and run on a TEMPORARY copy of the table, which shadows the real one for this connection only; rolled back at the end.
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");
const migration = readFileSync(new URL("../drizzle/0308_admin_passes.sql", import.meta.url), "utf8");

class Rollback extends Error {}

d("migration 0308 on plans that are there already", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 1 });
  afterAll(async () => {
    await sql.end({ timeout: 5 });
  });

  it("marks a business's own plans from before it, and nobody's bought plan, no free trial, and none made since", async () => {
    const rows = [
      { who: "a business through Paddle", owner: "gym", provider: "paddle", made: "2026-11-02", is: true },
      { who: "a business through Razorpay, ended", owner: "gym", provider: "razorpay", made: "2026-12-30", is: true },
      { who: "a business that pays once it is live", owner: "gym", provider: "paddle", made: "2027-02-01", is: false },
      { who: "a business on a free trial", owner: "gym", provider: "none", made: "2026-11-02", is: false },
      { who: "a person at Google Play", owner: "user", provider: "revenuecat", made: "2026-11-02", is: false },
    ];
    let after: { who: string; sandbox: boolean }[] = [];
    await sql
      .begin(async (tx) => {
        await tx.unsafe(`CREATE TEMP TABLE "subscriptions" (who text PRIMARY KEY, owner_type text NOT NULL, provider text NOT NULL, created_at timestamptz NOT NULL,
          sandbox boolean DEFAULT false NOT NULL) ON COMMIT DROP`);
        for (const r of rows) await tx.unsafe(`INSERT INTO "subscriptions" (who, owner_type, provider, created_at) VALUES ($1, $2, $3, $4)`, [r.who, r.owner, r.provider, r.made]);
        await tx.unsafe(migration);
        after = [...(await tx.unsafe<{ who: string; sandbox: boolean }[]>(`SELECT who, sandbox FROM "subscriptions"`))];
        throw new Rollback();
      })
      .catch((err: unknown) => {
        if (!(err instanceof Rollback)) throw err;
      });
    expect(new Map(after.map((r) => [r.who, r.sandbox]))).toEqual(new Map(rows.map((r) => [r.who, r.is])));
  });
});
