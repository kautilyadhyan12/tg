// MIGRATION 0303 (ROADMAP Stage 2 item 14c; Kd, 2026-12-29): a person has KWAZO Pro by buying it in the app, and no other way.
// Read out of the shipped file, its statements run on TEMPORARY copies of the two tables, which shadow the real ones for this
// connection only, so no live row is touched or locked; everything is rolled back.
// What must hold on the day it ships: nobody who bought it loses it, a plan given in RevenueCat's dashboard ends, every
// number Kd set for a person is gone, and the store of a plan can only be one that sells it.
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

class Rollback extends Error {}

const statements = readFileSync(new URL("../drizzle/0303_pro_is_bought.sql", import.meta.url), "utf8")
  .split("--> statement-breakpoint")
  .map((s) => s.replace(/^--.*$/gm, "").trim());
const onRows = statements.filter((s) => s.includes('"usage_limits"') || s.includes('"subscriptions"'));

describe("migration 0303", () => {
  it("ends what was given before it tightens the rule, and never drops the table the last version still reads", () => {
    expect(onRows).toHaveLength(5);
    expect(onRows[0]).toBe('DELETE FROM "usage_limits";');
    expect(onRows[1]).toMatch(/^UPDATE "subscriptions" SET/);
    expect(onRows[2]).toMatch(/DROP CONSTRAINT "subscriptions_store_check"/);
    expect(onRows[3]).toMatch(/ADD CONSTRAINT "subscriptions_store_check"/);
    expect(onRows[4]).toBe('ALTER TABLE "subscriptions" ADD COLUMN "sandbox" boolean DEFAULT false NOT NULL;');
    expect(statements.join("\n")).not.toMatch(/DROP TABLE/i);
  });
});

d("migration 0303 on plans that are there already", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 1 });
  afterAll(async () => {
    await sql.end({ timeout: 5 });
  });

  it("bought plans and businesses' plans are left exactly as they were; a given one ends; nobody keeps a number", async () => {
    const ENDED = "2026-12-01T00:00:00.000Z";
    const rows = [
      { who: "pays at Google Play", provider: "revenuecat", status: "active", store: "play_store", ended: null },
      { who: "pays at the App Store", provider: "revenuecat", status: "active", store: "app_store", ended: null },
      { who: "a payment being retried", provider: "revenuecat", status: "past_due", store: "play_store", ended: null },
      { who: "bought before the store was kept", provider: "revenuecat", status: "active", store: null, ended: null },
      { who: "a business paying", provider: "paddle", status: "active", store: null, ended: null },
      { who: "a business on a free trial", provider: "none", status: "trialing", store: null, ended: null },
      { who: "given, running", provider: "revenuecat", status: "active", store: "promotional", ended: null },
      { who: "given, over already", provider: "revenuecat", status: "expired", store: "promotional", ended: ENDED },
    ];
    type Row = { who: string; provider: string; status: string; store: string | null; ended_at: Date | null; sandbox?: boolean };
    const seen: { before: Row[]; after: Row[]; numbers: number; refused: string } = { before: [], after: [], numbers: -1, refused: "" };
    await sql
      .begin(async (tx) => {
        await tx.unsafe(`CREATE TEMP TABLE "usage_limits" (user_id text PRIMARY KEY, meal_scans_a_day smallint) ON COMMIT DROP`);
        await tx.unsafe(`INSERT INTO "usage_limits" VALUES ('a tester with 15', 15), ('somebody held to 0', 0)`);
        await tx.unsafe(`CREATE TEMP TABLE "subscriptions" (who text PRIMARY KEY, provider text NOT NULL, status text NOT NULL, store text, ended_at timestamptz,
          CONSTRAINT "subscriptions_store_check" CHECK (store IS NULL OR (provider = 'revenuecat' AND store IN ('play_store','app_store','promotional')))) ON COMMIT DROP`);
        for (const r of rows) await tx.unsafe(`INSERT INTO "subscriptions" VALUES ($1, $2, $3, $4, $5)`, [r.who, r.provider, r.status, r.store, r.ended]);
        const read = async () => [...(await tx.unsafe<Row[]>(`SELECT * FROM "subscriptions" ORDER BY who`))];
        seen.before = await read();
        for (const statement of onRows) await tx.unsafe(statement);
        seen.after = await read();
        seen.numbers = (await tx.unsafe(`SELECT 1 FROM "usage_limits"`)).length;
        seen.refused = await tx
          .unsafe(`INSERT INTO "subscriptions" VALUES ('given again', 'revenuecat', 'active', 'promotional', NULL)`)
          .then(() => "")
          .catch((err: unknown) => (err instanceof Error ? err.message : String(err)));
        throw new Rollback();
      })
      .catch((err: unknown) => {
        // The refused insert above leaves the transaction broken, which is what it proves; anything else is a fault.
        if (!(err instanceof Rollback) && seen.refused === "") throw err;
      });
    const given = (r: Row) => r.who.startsWith("given");
    expect(seen.after.filter((r) => !given(r))).toEqual(seen.before.filter((r) => !given(r)).map((r) => ({ ...r, sandbox: false })));
    expect(seen.after.filter((r) => !given(r))).toHaveLength(6);
    const [over, running] = seen.after.filter(given).sort((a, b) => a.who.localeCompare(b.who));
    expect(over).toMatchObject({ status: "expired", store: null, ended_at: new Date(ENDED) });
    expect(running).toMatchObject({ status: "expired", store: null });
    expect(running?.ended_at).toBeInstanceOf(Date);
    expect(seen.numbers).toBe(0);
    expect(seen.refused).toMatch(/subscriptions_store_check/);
  });

  it("the table people's plans are really in refuses one given in RevenueCat's dashboard, and takes one bought at a store", async () => {
    const insert = async (store: string): Promise<string> => {
      let said = "written";
      await sql
        .begin(async (tx) => {
          await tx`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, store)
            SELECT 'user', gen_random_uuid(), id, 'active', 'revenuecat', ${store} FROM plans WHERE code = 'pro_us_m'`;
          throw new Rollback();
        })
        .catch((err: unknown) => {
          if (!(err instanceof Rollback)) said = err instanceof Error ? err.message : String(err);
        });
      return said;
    };
    expect(await insert("promotional")).toMatch(/subscriptions_store_check/);
    expect(await insert("play_store")).toBe("written");
    expect(await insert("app_store")).toBe("written");
  });
});
