// A run sent again, or deleted, while its streak, badges and XP are worked out (the two extra passes over running,
// integrity 4 and 5), against REAL Postgres with that work stood in for, so the delete or the change lands inside it
// every time. DATABASE_URL-gated.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";

const heal = vi.fn<() => Promise<unknown>>();
vi.mock("../src/modules/gamification/service.js", () => ({ onWorkoutSynced: () => heal() }));
vi.mock("../src/modules/users/service.js", () => ({
  getUserSyncContext: () => Promise.resolve({ timezone: "Asia/Kolkata", weightKg: 70 }),
  getUserPlanAndCutRules: () => Promise.resolve(null),
}));

const { deleteRun, savedRunIfAny } = await import("../src/modules/geo/service.js");
const repo = await import("../src/modules/geo/repo.js");

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");
const EMAIL = "runrace-person@example.com";

d("a run sent again, or deleted, while its streak, badges and XP are worked out (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const logged: unknown[] = [];
  const deps = { sql, log: { error: (o: unknown) => logged.push(o) } };
  let userId = "";
  const keepRun = async (): Promise<string> => {
    const id = randomUUID();
    await sql`INSERT INTO runs (id, user_id, started_at, duration_s, distance_m, polyline, name, source, run_calc_version)
      VALUES (${id}, ${userId}, now() - interval '2 hours', 1800, 5000, 'a~l~Fjk~uOwHJy@P', 'Morning Run', 'mobile', 6)`;
    return id;
  };
  const clear = async () => {
    const me = sql`SELECT id FROM users WHERE email = ${EMAIL}`;
    await sql`DELETE FROM runs WHERE user_id IN (${me})`;
    await sql`DELETE FROM run_removed_ids WHERE user_id IN (${me})`;
    await sql`DELETE FROM users WHERE email = ${EMAIL}`;
  };
  beforeAll(async () => {
    await clear();
    const rows = await sql<{ id: string }[]>`INSERT INTO users (email, display_name, timezone) VALUES (${EMAIL}, 'Race Runner', 'Asia/Kolkata') RETURNING id`;
    userId = rows[0]?.id ?? "";
  });
  afterAll(async () => {
    await clear();
    await sql.end();
  });
  beforeEach(() => {
    heal.mockReset();
    logged.length = 0;
  });

  it("a run deleted while its repeat was being answered is answered as deleted, never as the run it was (integrity 4)", async () => {
    const id = await keepRun();
    heal.mockImplementation(async () => {
      // The person's delete, on this phone or another, lands while the repeat's streak and XP are worked out.
      expect(await repo.removeRun(sql, userId, id)).toBe(true);
    });
    expect(await savedRunIfAny(deps, userId, id)).toBe("removed");
    expect(await sql`SELECT id FROM runs WHERE id = ${id}`).toHaveLength(0);
  });

  it("a run renamed meanwhile is answered with its new name (integrity 4)", async () => {
    const id = await keepRun();
    heal.mockImplementation(async () => {
      await repo.changeRun(sql, userId, id, { name: "Renamed" }, "Asia/Kolkata");
    });
    expect(await savedRunIfAny(deps, userId, id)).toMatchObject({ id, name: "Renamed" });
  });

  it("a delete whose streak and XP work fails still deletes and answers, and says so in the log with the person's id only (integrity 5)", async () => {
    const id = await keepRun();
    heal.mockRejectedValue(new TypeError("a broken badge row"));
    expect(await deleteRun(deps, userId, id)).toBe(true);
    expect(await sql`SELECT id FROM runs WHERE id = ${id}`).toHaveLength(0);
    expect(logged).toEqual([{ event: "geo.run_delete_heal_failed", userId, errName: "TypeError" }]);
  });

  it("the delete pressed again works the streak and XP out again, and still answers that no such run is left (integrity 5)", async () => {
    const id = await keepRun();
    heal.mockRejectedValueOnce(new TypeError("down for a moment"));
    expect(await deleteRun(deps, userId, id)).toBe(true);
    heal.mockResolvedValue({ current: 0 });
    expect(await deleteRun(deps, userId, id)).toBe(false);
    expect(heal).toHaveBeenCalledTimes(2);
    // Somebody else's id, or one never used, works nothing out.
    expect(await deleteRun(deps, userId, randomUUID())).toBe(false);
    expect(heal).toHaveBeenCalledTimes(2);
  });
});
