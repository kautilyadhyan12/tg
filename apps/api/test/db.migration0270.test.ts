// MIGRATION 0270 (ROADMAP Stage 5 item 42: time zones by the names every database knows), read out of the shipped file.
// Its list is the server's own (`CURRENT_ZONE_NAMES`), and it rewrites every column the schema keeps a zone in. Then it
// runs on TEMPORARY copies of those eight tables, which shadow the real ones for this connection only, so it never touches
// or locks a live row; everything is rolled back.
import { readFileSync } from "node:fs";
import { CURRENT_ZONE_NAMES } from "@app/shared";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import * as schema from "../src/db/schema/index.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

class Rollback extends Error {}

const migration = readFileSync(new URL("../drizzle/0270_time_zone_names.sql", import.meta.url), "utf8");
/** The `UPDATE "table" SET "column"` statements of the file, as "table.column". */
const rewritten = [...migration.matchAll(/^UPDATE "(\w+)" SET "(\w+)" = z\."new_name" FROM "zone_renames" z WHERE lower\("\1"\."\2"\) = lower\(z\."old_name"\);$/gm)].map(
  (m) => `${m[1] ?? ""}.${m[2] ?? ""}`,
);

describe("migration 0270's list and columns", () => {
  it("holds the server's own list of old names, pair for pair", () => {
    const pairs = [...migration.matchAll(/\('([^']+)', '([^']+)'\)/g)].map((m) => [m[1], m[2]]);
    expect(pairs).toEqual([...CURRENT_ZONE_NAMES].sort(([a], [b]) => (a < b ? -1 : 1)));
    expect(pairs).toHaveLength(113);
  });

  it("rewrites every column the schema keeps a time zone in, and no other", () => {
    const exported: unknown[] = Object.values(schema);
    const zoneColumns = exported
      .filter((t): t is PgTable => t instanceof PgTable)
      .flatMap((t) => {
        const config = getTableConfig(t);
        return config.columns.filter((c) => /^(time_?zone|zone)$/.test(c.name)).map((c) => `${config.name}.${c.name}`);
      });
    expect([...rewritten].sort()).toEqual([...zoneColumns].sort());
    expect(rewritten).toHaveLength(8);
  });
});

d("migration 0270 (a kept zone takes the name every database knows)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 1 });
  afterAll(async () => {
    await sql.end({ timeout: 5 });
  });

  it("renames the old names, in any letters, in all eight places, and leaves today's names, none and unknown ones as they were", async () => {
    const kept = ["Asia/Calcutta", "asia/calcutta", "Europe/Kiev", "US/Eastern", "America/Buenos_Aires", "Asia/Saigon", "Asia/Kolkata", "Europe/London", "Mars/Olympus_Mons", "", null];
    const after = new Map<string, (string | null)[]>();
    await sql
      .begin(async (tx) => {
        for (const place of rewritten) {
          const [table = "", column = ""] = place.split(".");
          await tx.unsafe(`CREATE TEMP TABLE "${table}" (n int PRIMARY KEY, "${column}" text) ON COMMIT DROP`);
          for (const [n, zone] of kept.entries()) await tx.unsafe(`INSERT INTO "${table}" (n, "${column}") VALUES ($1, $2)`, [n, zone]);
        }
        await tx.unsafe(migration);
        for (const place of rewritten) {
          const [table = "", column = ""] = place.split(".");
          const rows = await tx.unsafe<{ zone: string | null }[]>(`SELECT "${column}" AS zone FROM "${table}" ORDER BY n`);
          after.set(place, rows.map((r) => r.zone));
        }
        throw new Rollback();
      })
      .catch((err: unknown) => {
        if (!(err instanceof Rollback)) throw err;
      });
    const expected = ["Asia/Kolkata", "Asia/Kolkata", "Europe/Kyiv", "America/New_York", "America/Argentina/Buenos_Aires", "Asia/Ho_Chi_Minh", "Asia/Kolkata", "Europe/London", "Mars/Olympus_Mons", "", null];
    expect(Object.fromEntries(after)).toEqual(Object.fromEntries(rewritten.map((place) => [place, expected])));
  });
});
