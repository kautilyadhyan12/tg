// Who finished a business's challenge (ROADMAP 45a), against REAL Postgres. DATABASE_URL-gated. The worst thing first: a
// badge for a challenge somebody did not finish, or one given from a number still being typed. Then a tie, a hidden member,
// teams, the lowest wins, two runs at once, and a number changed after.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { getMe } from "../src/modules/gamification/service.js";
import { readFileSync } from "node:fs";
import { runChallengeResults } from "../src/modules/orgs/challenges/resultsJob.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");
const T = 60_000;

d("who finished a business's challenge (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const log = { info: () => undefined, warn: () => undefined };
  /** Every challenge here ends on Sunday 8 November 2026, on UTC's calendar. */
  const ENDS = "2026-11-08";
  const on = (day: string) => new Date(`${day}T12:00:00Z`);

  const mine = sql`SELECT id FROM users WHERE email LIKE 'finish-%@example.com'`;
  const theirs = sql`SELECT id FROM gyms WHERE owner_user_id IN (${mine})`;
  const clear = async () => {
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${theirs})`;
    await sql`DELETE FROM workouts WHERE user_id IN (${mine})`;
    for (const t of ["gym_posts", "gym_attendance", "gym_members", "gym_member_list_entries", "gym_staff"]) await sql`DELETE FROM ${sql(t)} WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM gyms WHERE id IN (${theirs})`;
    await sql`DELETE FROM user_achievements WHERE user_id IN (${mine})`;
    await sql`DELETE FROM users WHERE email LIKE 'finish-%@example.com'`;
  };
  beforeAll(clear, T);
  afterAll(async () => {
    await clear();
    await sql.end();
  }, T);

  const person = async (name: string): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO users (email, display_name, timezone, date_of_birth) VALUES (${`finish-${randomUUID()}@example.com`}, ${name}, 'UTC', '1994-04-21') RETURNING id`;
    return row?.id ?? "";
  };
  const gym = async (live = true): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gyms (slug, name, owner_user_id, timezone) VALUES (${`finish-${randomUUID()}`}, 'Finish House', ${await person("Olga Owner")}, 'UTC') RETURNING id`;
    const id = row?.id ?? "";
    if (live) await sql`INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider) SELECT 'gym', ${id}, p.id, 'trialing', 'pilot' FROM plans p WHERE p.audience = 'org' ORDER BY p.id LIMIT 1`;
    return id;
  };
  const member = async (gymId: string, name: string): Promise<string> => {
    const id = await person(name);
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at) VALUES (${gymId}, ${id}, '2026-01-01T00:00:00Z')`;
    return id;
  };
  const challenge = async (
    gymId: string,
    over: { countedBy?: "app" | "staff"; subject?: "gym_visits" | "workouts"; target?: number | null; lowest?: boolean; teams?: "none" | "staff"; ends?: string } = {},
  ): Promise<string> => {
    const staff = (over.countedBy ?? "staff") === "staff";
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gym_challenges (gym_id, challenge_key, name, subject, measure, counted_by, starts_on, ends_on, target, who, unit, lowest_wins, teams)
      VALUES (${gymId}, ${randomUUID()}, 'November', ${staff ? "own" : (over.subject ?? "gym_visits")}, ${staff ? null : "days"}, ${staff ? "staff" : "app"}, '2026-11-02', ${over.ends ?? ENDS},
              ${over.target ?? null}, 'everyone', ${staff ? "reps" : ""}, ${over.lowest ?? false}, ${over.teams ?? "none"})
      RETURNING id`;
    return row?.id ?? "";
  };
  const score = (gymId: string, challengeId: string, userId: string, value: number) => sql`
    INSERT INTO gym_challenge_scores (gym_id, challenge_id, user_id, value) VALUES (${gymId}, ${challengeId}, ${userId}, ${value})
    ON CONFLICT (challenge_id, user_id) DO UPDATE SET value = EXCLUDED.value`;
  const run = async (gymId: string, day: string) => (await runChallengeResults({ sql, log, now: () => on(day) }, [gymId])).finishers;
  const finished = async (challengeId: string) =>
    (await sql<{ name: string }[]>`
      SELECT u.display_name AS name FROM gym_challenge_finishes f JOIN users u ON u.id = f.user_id WHERE f.challenge_id = ${challengeId} ORDER BY 1`).map((r) => r.name);

  it("with a number to reach: whoever reached it and nobody else, three days after it ends, once", async () => {
    const g = await gym();
    const c = await challenge(g, { target: 100 });
    const [asha, ben, chen] = [await member(g, "Asha One"), await member(g, "Ben Two"), await member(g, "Chen Three")];
    await member(g, "Dev Nothing");
    await score(g, c, asha, 100);
    await score(g, c, ben, 99);
    await score(g, c, chen, 250);
    // The staff are still typing: nothing is written until the third full day after the last.
    for (const day of ["2026-11-08", "2026-11-09", "2026-11-11"]) expect(await run(g, day)).toMatchObject({ challenges: 0, people: 0 });
    await score(g, c, chen, 25); // typed wrong the first time
    expect(await run(g, "2026-11-12")).toEqual({ challenges: 1, people: 1, failed: 0 });
    expect(await finished(c)).toEqual(["Asha One"]);
    expect((await sql<{ code: string }[]>`SELECT code FROM user_achievements WHERE user_id = ${asha}`).map((r) => r.code)).toEqual(["gym_challenges_1"]);
    expect((await getMe({ sql }, asha, "UTC", on("2026-11-12"))).xp.total).toBe(100 + 50);
    expect((await getMe({ sql }, ben, "UTC", on("2026-11-12"))).xp.total).toBe(0);
    // A number changed after takes it from nobody and gives it to nobody.
    await score(g, c, asha, 1);
    await score(g, c, ben, 500);
    expect(await run(g, "2026-11-13")).toMatchObject({ challenges: 0 });
    expect(await finished(c)).toEqual(["Asha One"]);
  }, T);

  it("the most wins: the first three places, a tie sharing one, and the staff leaving theirs to the next", async () => {
    const g = await gym();
    const c = await challenge(g);
    const values: [string, number][] = [["Asha A", 50], ["Ben B", 40], ["Chen C", 40], ["Dev D", 30], ["Esha E", 0]];
    for (const [name, value] of values) {
      const id = await member(g, name);
      if (value > 0) await score(g, c, id, value);
    }
    const coach = await member(g, "Coach Kim");
    await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${g}, ${coach}, 'trainer')`;
    await score(g, c, coach, 999);
    await run(g, "2026-11-12");
    expect(await finished(c)).toEqual(["Asha A", "Ben B", "Chen C"]);
  }, T);

  it("somebody who chose Hide me has the place they would have, and takes nobody's", async () => {
    const g = await gym();
    const c = await challenge(g);
    for (const [name, value] of [["Asha A", 50], ["Ben B", 40], ["Chen C", 30], ["Dev D", 20]] as const) await score(g, c, await member(g, name), value);
    const hidden = await member(g, "Hana Hidden");
    await sql`UPDATE users SET leaderboard_opt_out = true WHERE id = ${hidden}`;
    await score(g, c, hidden, 45);
    await run(g, "2026-11-12");
    expect(await finished(c)).toEqual(["Asha A", "Ben B", "Chen C", "Hana Hidden"]);
  }, T);

  it("two people with a number are no first three; the lowest wins where it does", async () => {
    const g = await gym();
    const few = await challenge(g);
    const race = await challenge(g, { lowest: true });
    const people = [];
    for (const name of ["Asha A", "Ben B", "Chen C", "Dev D"]) people.push(await member(g, name));
    for (const [i, id] of people.entries()) {
      if (i < 2) await score(g, few, id, 10 + i);
      await score(g, race, id, 60 + i * 10);
    }
    await run(g, "2026-11-12");
    expect(await finished(few)).toEqual([]);
    expect(await finished(race)).toEqual(["Asha A", "Ben B", "Chen C"]);
  }, T);

  it("in teams: the people who did something for the team that came first", async () => {
    const g = await gym();
    const c = await challenge(g, { teams: "staff" });
    const teams: string[] = [];
    for (const [i, name] of ["Red", "Blue"].entries()) {
      const [t] = await sql<{ id: string }[]>`INSERT INTO gym_challenge_teams (gym_id, challenge_id, name, position) VALUES (${g}, ${c}, ${name}, ${i}) RETURNING id`;
      teams.push(t?.id ?? "");
    }
    for (const [name, team, value] of [["Asha A", 0, 30], ["Ben B", 0, 0], ["Chen C", 1, 20], ["Dev D", 1, 5]] as const) {
      const id = await member(g, name);
      await sql`INSERT INTO gym_challenge_team_people (gym_id, challenge_id, team_id, user_id) VALUES (${g}, ${c}, ${teams[team] ?? ""}, ${id})`;
      if (value > 0) await score(g, c, id, value);
    }
    await run(g, "2026-11-12");
    expect(await finished(c)).toEqual(["Asha A"]);
  }, T);

  it("where the app counts: the day after the last, from the visits themselves", async () => {
    const g = await gym();
    const c = await challenge(g, { countedBy: "app", target: 2 });
    const [asha, ben] = [await member(g, "Asha A"), await member(g, "Ben B")];
    for (const [id, day] of [[asha, "2026-11-03"], [asha, "2026-11-08"], [ben, "2026-11-08"], [ben, "2026-11-09"]] as const) {
      await sql`
        INSERT INTO gym_attendance (gym_id, user_id, marked_by_user_id, day, method, hours_status, slot_key)
        SELECT id, ${id}, owner_user_id, ${day}::date, 'staff', 'hours_unset', 'hours_unset' FROM gyms WHERE id = ${g}`;
    }
    expect(await run(g, "2026-11-09")).toMatchObject({ challenges: 0 });
    await run(g, "2026-11-10");
    expect(await finished(c)).toEqual(["Asha A"]);
  }, T);

  it("somebody who left after the last day has what they finished; somebody who left during it has not (L6)", async () => {
    const g = await gym();
    const c = await challenge(g, { target: 100 });
    const [after, during, back] = [await member(g, "Ana After"), await member(g, "Dan During"), await member(g, "Bea Back")];
    for (const id of [after, during, back]) await score(g, c, id, 150);
    const left = (id: string, at: string) => sql`UPDATE gym_members SET removed_at = ${at} WHERE gym_id = ${g} AND user_id = ${id}`;
    await left(after, "2026-11-10T09:00:00Z");
    await left(during, "2026-11-08T20:00:00Z");
    await left(back, "2026-11-05T09:00:00Z");
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at) VALUES (${g}, ${back}, '2026-11-07T00:00:00Z')`;
    expect(await run(g, "2026-11-12")).toMatchObject({ challenges: 1, people: 2, failed: 0 });
    expect(await finished(c)).toEqual(["Ana After", "Bea Back"]);
  }, T);

  it.each(["workouts", "gym_visits"] as const)("somebody who left after the last day keeps what the app counted for them: %s, a visit under their record alone too (L6)", async (subject) => {
    const g = await gym();
    const c = await challenge(g, { countedBy: "app", subject, target: 2 });
    const [ana, dan, stay] = [await member(g, "Ana After"), await member(g, "Dan During"), await member(g, "Sam Stays")];
    for (const id of [ana, dan, stay]) {
      const [entry] = await sql<{ id: string }[]>`
        INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
        VALUES (${g}, 'Finish Fixture', ${`finish-r-${randomUUID()}@example.com`}, encode(sha256(${randomUUID()}::bytea), 'hex'), 'typed') RETURNING id`;
      await sql`UPDATE gym_members SET entry_id = ${entry?.id ?? ""} WHERE gym_id = ${g} AND user_id = ${id}`;
      for (const day of ["2026-11-03", "2026-11-04"]) {
        const at = new Date(`${day}T10:00:00Z`);
        if (subject === "workouts")
          await sql`
            INSERT INTO workouts (id, user_id, started_at, platform, engine_version, sets_count, total_reps, duration_ms, created_at)
            VALUES (${randomUUID()}, ${id}, ${at}, 'android', 'test', 1, 10, 1800000, ${at})`;
        else
          await sql`
            INSERT INTO gym_attendance (gym_id, entry_id, marked_by_user_id, day, marked_at, method, hours_status, slot_key)
            SELECT id, ${entry?.id ?? ""}, owner_user_id, ${day}::date, ${at}, 'staff', 'hours_unset', 'hours_unset' FROM gyms WHERE id = ${g}`;
      }
    }
    await sql`UPDATE gym_members SET removed_at = '2026-11-09T09:00:00Z' WHERE gym_id = ${g} AND user_id = ${ana}`;
    await sql`UPDATE gym_members SET removed_at = '2026-11-05T09:00:00Z' WHERE gym_id = ${g} AND user_id = ${dan}`;
    expect(await run(g, "2026-11-10")).toMatchObject({ challenges: 1, failed: 0 });
    expect(await finished(c)).toEqual(["Ana After", "Sam Stays"]);
  }, T);

  it("the worker's results job is the one that posts the result and writes the finishers (T5)", async () => {
    const g = await gym();
    const c = await challenge(g, { target: 5 });
    await score(g, c, await member(g, "Asha A"), 5);
    const done = await runChallengeResults({ sql, log, now: () => on("2026-11-12") }, [g]);
    expect(done).toEqual({ posted: 1, finishers: { challenges: 1, people: 1, failed: 0 } });
    const worker = readFileSync(new URL("../src/worker.ts", import.meta.url), "utf8");
    const job = worker.slice(worker.indexOf("if (job.name === ORGS_CHALLENGE_RESULTS_JOB) {"));
    expect(job.slice(0, job.indexOf("return;"))).toContain("await runChallengeResults({ sql, log, now: () => new Date() })");
  }, T);

  it("never a cancelled one, one of a business whose plan has ended, or one from long ago", async () => {
    const [open, ended] = [await gym(), await gym(false)];
    const cancelled = await challenge(open, { target: 1 });
    const old = await challenge(open, { target: 1, ends: "2026-11-03" });
    const unpaid = await challenge(ended, { target: 1 });
    const [a, b] = [await member(open, "Asha A"), await member(ended, "Ben B")];
    await score(open, cancelled, a, 5);
    await score(open, old, a, 5);
    await score(ended, unpaid, b, 5);
    await sql`UPDATE gym_challenges SET cancelled_at = now() WHERE id = ${cancelled}`;
    await run(open, "2026-11-20");
    await run(ended, "2026-11-20");
    expect([await finished(cancelled), await finished(old), await finished(unpaid)]).toEqual([[], [], []]);
  }, T);

  it("two runs at the same instant write it once; another business's people are never in it", async () => {
    const [g, other] = [await gym(), await gym()];
    const c = await challenge(g, { target: 5 });
    await score(g, c, await member(g, "Asha A"), 5);
    await member(other, "Olive Other");
    const runs = await Promise.all([run(g, "2026-11-12"), run(g, "2026-11-12")]);
    expect(runs.reduce((n, r) => n + r.people, 0)).toBe(1);
    expect(await finished(c)).toEqual(["Asha A"]);
  }, T);
});
