// MIGRATION 0286 (Q4): Online payment on a business's website becomes its own setting, apart from Sell in the app. Read out
// of the shipped file, its statements on the price list run on a TEMPORARY copy of it, which shadows the real one for this
// connection only, so no live row is touched or locked; everything is rolled back.
// What must hold on the day it ships: every line sold in the app keeps taking payment on the website, no other line starts to,
// and a free line or a trial can never be paid for online.
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

class Rollback extends Error {}

const migration = readFileSync(new URL("../drizzle/0286_website_visits.sql", import.meta.url), "utf8");
/** The file's statements on the price list, in order. */
const onPriceList = migration
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .filter((s) => s.includes('"gym_membership_types"'));

describe("migration 0286's statements on the price list", () => {
  it("adds the column, carries over the lines sold in the app, then the rule, in that order", () => {
    expect(onPriceList).toHaveLength(3);
    expect(onPriceList[0]).toMatch(/\nALTER TABLE "gym_membership_types" ADD COLUMN "paid_on_website" boolean NOT NULL DEFAULT false;$/);
    expect(onPriceList[1]).toBe('UPDATE "gym_membership_types" SET "paid_on_website" = true WHERE "sold_in_app";');
    expect(onPriceList[2]).toMatch(/ADD CONSTRAINT "gym_membership_types_paid_on_website_check"/);
  });
});

d("migration 0286 on a price list that has lines already", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 1 });
  afterAll(async () => {
    await sql.end({ timeout: 5 });
  });

  it("a line sold in the app keeps taking payment on the website; a line not sold there does not start; a free line can never be switched on", async () => {
    const lines = [
      { name: "Gold Monthly", kind: "recurring", price: 4500, sold: true },
      { name: "10-class pack", kind: "pack", price: 9000, sold: true },
      { name: "Day pass", kind: "one_time", price: 1500, sold: true },
      { name: "Desk Monthly", kind: "recurring", price: 3000, sold: false },
      { name: "Free trial", kind: "trial", price: 0, sold: false },
      { name: "Paid trial", kind: "trial", price: 1000, sold: false },
      { name: "Free Monthly", kind: "recurring", price: 0, sold: false },
    ];
    let after: { name: string; paid: boolean }[] = [];
    let freeRefused = "";
    let trialRefused = "";
    await sql
      .begin(async (tx) => {
        await tx.unsafe(`CREATE TEMP TABLE "gym_membership_types" (name text PRIMARY KEY, kind text NOT NULL, price_minor integer NOT NULL, sold_in_app boolean NOT NULL) ON COMMIT DROP`);
        for (const l of lines) await tx.unsafe(`INSERT INTO "gym_membership_types" (name, kind, price_minor, sold_in_app) VALUES ($1, $2, $3, $4)`, [l.name, l.kind, l.price, l.sold]);
        for (const statement of onPriceList) await tx.unsafe(statement);
        after = await tx.unsafe<{ name: string; paid: boolean }[]>(`SELECT name, paid_on_website AS paid FROM "gym_membership_types" ORDER BY name`);
        // The rule, on the copy: a free line and a trial are refused.
        await tx.unsafe("SAVEPOINT free");
        freeRefused = await tx
          .unsafe(`UPDATE "gym_membership_types" SET paid_on_website = true WHERE name = 'Free Monthly'`)
          .then(() => "")
          .catch((err: unknown) => (err instanceof Error ? err.message : String(err)));
        await tx.unsafe("ROLLBACK TO SAVEPOINT free");
        trialRefused = await tx
          .unsafe(`UPDATE "gym_membership_types" SET paid_on_website = true WHERE name = 'Paid trial'`)
          .then(() => "")
          .catch((err: unknown) => (err instanceof Error ? err.message : String(err)));
        await tx.unsafe("ROLLBACK TO SAVEPOINT free");
        throw new Rollback();
      })
      .catch((err: unknown) => {
        if (!(err instanceof Rollback)) throw err;
      });
    expect(Object.fromEntries(after.map((r) => [r.name, r.paid]))).toEqual({
      "10-class pack": true,
      "Day pass": true,
      "Desk Monthly": false,
      "Free Monthly": false,
      "Free trial": false,
      "Gold Monthly": true,
      "Paid trial": false,
    });
    expect(freeRefused).toMatch(/gym_membership_types_paid_on_website_check/);
    expect(trialRefused).toMatch(/gym_membership_types_paid_on_website_check/);
  });
});
