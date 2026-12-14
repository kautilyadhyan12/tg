// A GYM'S RUN PLAN ON THE MEMBER'S PHONE — routes against REAL Postgres (DATABASE_URL-gated).
// ROADMAP Stage 5 item 37w; spec Part 6 §16.6. Which week a day is in, the ticks, the 10 % line and where the
// choice starts are table-tested in `packages/shared/test/gymRunPlanMember.test.ts`; who gets a plan is the
// meal plan's rule (`gymMealPlanPick.unit.test.ts`). This file proves the wiring and the gates.
//
// The first two blocks are the worst thing this job could do to a real person (CLAUDE.md §2.1): a run from a
// gym's plan shown to somebody in Safe mode, or a gym's plan shown to somebody it was not given to: another
// gym's member, a removed member, or a member outside the group the plan was given to. The third: a plan counted as
// reached, and its weeks run, before the member is ever shown it (round one's H1).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { gymMealPlanGivenResponseSchema, gymRunPlanResponseSchema, gymRunTemplate, runPlanResponseSchema, type GymRunPlanResponse, type RunPlanResponse } from "@app/shared";
import { buildApp } from "../src/app.js";
import { givePro } from "./givePro.js";
import { loadConfig } from "../src/config.js";
import type { FoodSearchProvider } from "../src/modules/nutrition/openfoodfacts.adapter.js";
import { insertRun } from "../src/modules/geo/repo.js";
import { markReached } from "../src/modules/nutrition/gymRunPlanRepo.js";
import { createMemoryRedis } from "../src/redis.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "gym-run-plan-phone-secret-0123456789ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  JOIN_CODES: "on",
};
const noExternal: FoodSearchProvider = { search: () => Promise.resolve([]) };

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface CreatedOrg { org: { id: string } }
interface Person { userId: string; email: string; cookies: Cookies }
type Res = { statusCode: number; body: string };

const T = 240_000;
const LIVE_PLAN = "zz_gym_run_plan_phone";
const MAIL = "grphone-t-";
const PATH = "/v1/geo/run-plan";
/** The new phone says it shows a gym's plan; the app the testers hold sends nothing. */
const SHOWS = "?gyms=1";

// Tuesday 1 December 2026, 10:00 in Kolkata: week 1 starts Monday 7 December.
let clock = new Date("2026-12-01T04:30:00.000Z");
const at = (day: string) => new Date(`${day}T04:30:00.000Z`);

let ipCounter = 0;
const nextIp = () => `10.96.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let uniqN = 0;
const uniq = () => `${String(Date.now())}${String(uniqN++)}`;

const EASY_4K = { kind: "easy", go: { m: 4000 }, effort: "easy", note: "Flat loop round the park." } as const;
const LONG_10K = { kind: "long", go: { m: 10_000 }, effort: "easy", note: "Take water." } as const;

d("a gym's run plan on the member's phone (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const people = () => sql`SELECT id FROM users WHERE email LIKE ${MAIL + "%@example.com"}`;
  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (${people()})`;
  const cleanup = async () => {
    await sql`DELETE FROM gym_run_plan_starts WHERE user_id IN (${people()})`;
    await sql`DELETE FROM own_run_plans WHERE user_id IN (${people()})`;
    await sql`DELETE FROM runs WHERE user_id IN (${people()})`;
    await sql`DELETE FROM user_achievements WHERE user_id IN (${people()})`;
    await sql`DELETE FROM user_xp WHERE user_id IN (${people()})`;
    await sql`DELETE FROM streaks WHERE user_id IN (${people()})`;
    await sql`DELETE FROM gym_run_plans WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_entry_tags WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_tags WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id IN (SELECT id FROM users WHERE email LIKE ${MAIL + "%@example.com"})`;
    await sql`DELETE FROM users WHERE email LIKE ${MAIL + "%@example.com"}`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });
  const get = (path: string, cookies: Cookies = {}) => send("GET", path, cookies);
  const post = (path: string, payload: unknown, cookies: Cookies = {}) => send("POST", path, cookies, payload);
  const put = (path: string, payload: unknown, cookies: Cookies = {}) => send("PUT", path, cookies, payload);
  const ok = (res: Res, status = 200) => {
    expect(res.statusCode, res.body).toBe(status);
    return JSON.parse(res.body) as unknown;
  };
  const errorOf = (res: Res) => (JSON.parse(res.body) as { error: string }).error;

  const makeUser = async (local: string, name = `Sam ${local}`): Promise<Person> => {
    const email = `${MAIL}${local}-${uniq()}@example.com`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode, login.body).toBe(200);
    await proveAddress(sql, email);
    await sql`UPDATE users SET timezone = 'Asia/Kolkata' WHERE id = ${userId}`;
    return { userId, email, cookies: cookieMap(login) };
  };
  const makeGym = async (owner: Person, name: string): Promise<string> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, city: "Austin", country: "US", timezone: "America/Chicago" }, owner.cookies);
    expect(res.statusCode, res.body).toBe(201);
    const gymId = (JSON.parse(res.body) as CreatedOrg).org.id;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${gymId}`;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${gymId}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return gymId;
  };
  /** A member of the gym, on a record of their own on its list. */
  const memberOf = async (gymId: string, person: Person, name: string): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
      VALUES (${gymId}, ${name}, ${person.email}, encode(sha256(${`grphone-${uniq()}`}::bytea), 'hex'), 'typed')
      RETURNING id`;
    if (row === undefined) throw new Error("no record");
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at, entry_id) VALUES (${gymId}, ${person.userId}, now() - interval '30 days', ${row.id})`;
    return row.id;
  };
  const tag = async (gymId: string, name: string, ...entryIds: string[]): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`INSERT INTO gym_member_tags (gym_id, name) VALUES (${gymId}, ${name}) RETURNING id`;
    if (row === undefined) throw new Error("no tag");
    for (const entryId of entryIds) await tagged(gymId, row.id, entryId);
    return row.id;
  };
  const tagged = async (gymId: string, tagId: string, entryId: string) => {
    await sql`INSERT INTO gym_member_entry_tags (gym_id, entry_id, tag_id) VALUES (${gymId}, ${entryId}, ${tagId})`;
  };
  const planUrl = (gymId: string, planId: string) => `/v1/orgs/${gymId}/run-plans/${planId}`;
  const create = async (gymId: string, owner: Person, name: string, start: string): Promise<GymRunPlanResponse> =>
    gymRunPlanResponseSchema.parse(ok(await post(`/v1/orgs/${gymId}/run-plans`, { id: randomUUID(), name, start }, owner.cookies)));
  /** A day as the coach saves it, the plan read first. */
  const setDay = async (gymId: string, planId: string, owner: Person, week: number, day: number, run: unknown) => {
    const seen = gymRunPlanResponseSchema.parse(ok(await get(planUrl(gymId, planId), owner.cookies)));
    const version = seen.plan[week - 1]?.days[day - 1]?.version ?? "";
    ok(await put(`${planUrl(gymId, planId)}/weeks/${String(week)}/days/${String(day)}`, { changeId: randomUUID(), version, layout: seen.layout, run }, owner.cookies));
  };
  const give = async (gymId: string, planId: string, owner: Person, to: unknown) =>
    gymMealPlanGivenResponseSchema.parse(ok(await post(`${planUrl(gymId, planId)}/give`, { to }, owner.cookies))).given;

  const read = async (p: Person): Promise<RunPlanResponse> => runPlanResponseSchema.parse(ok(await get(PATH + SHOWS, p.cookies)));
  /** The app the testers hold: the raw reply, its plan never asked to be shown. */
  const raw = async (p: Person): Promise<Record<string, unknown>> => ok(await get(PATH, p.cookies)) as Record<string, unknown>;
  const pick = (p: Person, body: unknown) => put(`${PATH}/choice${SHOWS}`, body, p.cookies);
  const health = async (p: Person, body: Record<string, unknown>) => {
    ok(await put("/v1/users/me/health-screening", body, p.cookies));
  };
  const starts = async (p: Person) =>
    await sql<{ gymId: string; reachedOn: string }[]>`
      SELECT gym_id AS "gymId", reached_on::text AS "reachedOn" FROM gym_run_plan_starts WHERE user_id = ${p.userId} ORDER BY gym_id`;
  const stored = async (p: Person) =>
    await sql<{ choice: string | null; gymId: string | null }[]>`SELECT choice, gym_id AS "gymId" FROM own_run_plans WHERE user_id = ${p.userId}`;
  const keepRun = async (p: Person, startedAt: string, distanceM: number, movingS: number) => {
    await insertRun(sql, p.userId, {
      id: randomUUID(), startedAt: new Date(startedAt), timeZone: null, name: "Run", effort: null, note: null, distanceM, movingS, elapsedS: movingS, leftOutM: 0, leftOutS: 0, kcal: 0,
      splits: { km: [], mi: [], starts: [0], pace: [], hills: [] }, polyline: "", calcVersion: 2, climb: { state: "none" }, shape: null,
      bests: { k1: null, mile: null, k5: null, k10: null },
    });
  };
  /** The gyms the reply names, with the plan each gives this person. */
  const gymsOf = (r: RunPlanResponse) => r.gyms.map((g) => [g.gymId, g.plan?.name ?? null]);

  beforeAll(async () => {
    await cleanup();
    // A business plan gives its members what only KWAZO Pro has, as every business plan of the app's does (21e-iii).
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{"pro_features": true}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true, member_entitlements = EXCLUDED.member_entitlements`;
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: () => Promise.resolve(),
      },
      nutrition: { foodSearchProvider: noExternal },
      geo: { now: () => clock },
    });
    await api().ready();
  }, T);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, T);

  it("THE WORST THING: Safe mode shows no run from a gym's plan, picked or not, and the plan does not reach them until they are cleared", { timeout: T }, async () => {
    clock = at("2026-12-01");
    const owner = await makeUser("safe-owner");
    const gymId = await makeGym(owner, "Phone Safe Gym");
    const ann = await makeUser("safe-ann");
    await memberOf(gymId, ann, "Ann Safe");
    const plan = await create(gymId, owner, "10K builder", "10k");
    await give(gymId, plan.id, owner, { kind: "everyone" });
    await health(ann, { hasCondition: true, checkFirst: "not_yet" });

    const picked = runPlanResponseSchema.parse(ok(await pick(ann, { choice: "gym", gymId })));
    for (const reply of [await read(ann), picked, await read(ann)]) {
      expect(reply.plan).toEqual({ kind: "none", why: "safe_mode" });
      expect(reply.gyms).toEqual([]);
      expect(reply.gymChoice).toBeNull();
      expect(JSON.stringify(reply)).not.toContain("\"go\"");
      expect(JSON.stringify(reply)).not.toContain("10K builder");
    }
    // Not reached while she could not see it: her week 1 is not counting down.
    expect(await starts(ann)).toEqual([]);

    // Cleared on Thursday: the plan reaches her that day, so week 1 is the Monday after.
    clock = at("2026-12-03");
    await health(ann, { hasCondition: true, checkFirst: "cleared" });
    const cleared = await read(ann);
    expect(cleared.gymChoice).toBe(gymId);
    expect(cleared.gyms[0]?.plan?.startsOn).toBe("2026-12-07");
    expect(cleared.gyms[0]?.plan?.days.map((x) => x.run)).toEqual(gymRunTemplate("10k")[0]);
    expect(await starts(ann)).toEqual([{ gymId, reachedOn: "2026-12-03" }]);
  });

  it("THE WORST THING: a gym's plan reaches only the members it was given to; a gym is picked only by its live members", { timeout: T }, async () => {
    clock = at("2026-12-01");
    const owner = await makeUser("owner", "Maya Okafor");
    const iron = await makeGym(owner, "Phone Iron House");
    const ann = await makeUser("ann");
    const annRecord = await memberOf(iron, ann, "Ann Lee");
    const bob = await makeUser("bob");
    await memberOf(iron, bob, "Bob Ray");
    const gus = await makeUser("gus");
    // KWAZO Pro of their own, so it is the gym's own rule that answers them outside it.
    await givePro(sql, gus.userId);
    const gusRecord = await memberOf(iron, gus, "Gus Old");
    await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${iron} AND user_id = ${gus.userId}`;
    const nextDoor = await makeUser("nextdoor");
    const oak = await makeGym(nextDoor, "Phone Oak Gym");
    const tia = await makeUser("tia");
    await memberOf(oak, tia, "Tia Next");
    const cal = await makeUser("cal");
    // KWAZO Pro of their own, so it is the gym's own rule that answers them outside it.
    await givePro(sql, cal.userId);

    // Iron gives its plan to the Runners tag (Ann, and Gus before he was removed); Oak to everybody there.
    const runners = await tag(iron, "Runners", annRecord, gusRecord);
    const tenK = await create(iron, owner, "10K builder", "10k");
    await give(iron, tenK.id, owner, { kind: "tag", tagId: runners });
    const oakPlan = await create(oak, nextDoor, "Oak couch to 5K", "c25k");
    await give(oak, oakPlan.id, nextDoor, { kind: "everyone" });

    // Ann: her gym and the plan given to her group, by who wrote it, shown first; never Oak's.
    const annReply = await read(ann);
    expect(gymsOf(annReply)).toEqual([[iron, "10K builder"]]);
    expect(annReply.gyms[0]?.plan?.writtenBy).toBe("Maya Okafor");
    expect(annReply.gyms[0]?.name).toBe("Phone Iron House");
    expect(annReply.gymChoice).toBe(iron);
    // An app from before 37w is never told a gym, which it could not read.
    expect((await raw(ann))["choice"]).toBe("suggested");
    // Bob, outside the group: his gym, given nothing.
    const bobReply = await read(bob);
    expect(bobReply.gyms.map((g) => [g.gymId, g.plan])).toEqual([[iron, null]]);
    expect(bobReply.gymChoice).toBeNull();
    // Tia: only Oak's. Cal, in no gym, and Gus, removed: nothing.
    expect(gymsOf(await read(tia))).toEqual([[oak, "Oak couch to 5K"]]);
    expect((await read(cal)).gyms).toEqual([]);
    expect((await read(gus)).gyms).toEqual([]);
    expect((await get(PATH)).statusCode).toBe(401);
    // A plan reaches, and starts counting for, only those it was given to.
    expect((await starts(bob)).length + (await starts(cal)).length + (await starts(gus)).length).toBe(0);
    expect((await starts(ann)).map((s) => s.gymId)).toEqual([iron]);

    // Picking a gym: only one the person is a live member of. Refused, nothing is kept.
    for (const [who, gymId] of [[ann, oak], [cal, iron], [gus, iron], [tia, iron]] as const) {
      const res = await pick(who, { choice: "gym", gymId });
      expect(res.statusCode, res.body).toBe(404);
      expect(errorOf(res)).toBe("not_member");
      expect(await stored(who)).toEqual([]);
    }
    expect((await pick(ann, { choice: "gym", gymId: randomUUID() })).statusCode).toBe(404);
    expect((await put(`${PATH}/choice`, { choice: "gym", gymId: iron })).statusCode).toBe(401);
    for (const body of [{ choice: "gym" }, { choice: "mine", gymId: iron }, { choice: "gym", gymId: "iron" }, { choice: "gym", gymId: iron, userId: bob.userId }]) {
      expect((await pick(ann, body)).statusCode, JSON.stringify(body)).toBe(400);
    }

    // Bob picks his gym, which gave him nothing: kept, and it gives him nothing.
    const bobPicked = runPlanResponseSchema.parse(ok(await pick(bob, { choice: "gym", gymId: iron.toUpperCase() })));
    expect(bobPicked.gymChoice).toBe(iron);
    expect(bobPicked.gyms.map((g) => g.plan)).toEqual([null]);
    expect(await stored(bob)).toEqual([{ choice: "gym", gymId: iron }]);
    // Ann picks Suggested, then her gym again: her row only. Writing her own week picks My plan.
    expect((runPlanResponseSchema.parse(ok(await pick(ann, { choice: "suggested" })))).gymChoice).toBeNull();
    expect(await stored(ann)).toEqual([{ choice: "suggested", gymId: null }]);
    expect((runPlanResponseSchema.parse(ok(await pick(ann, { choice: "gym", gymId: iron })))).gymChoice).toBe(iron);
    expect(await stored(ann)).toEqual([{ choice: "gym", gymId: iron }]);
    ok(await put(`${PATH}/own${SHOWS}`, { days: [{ kind: "easy", m: 3000 }, null, null, null, null, null, null] }, ann.cookies));
    expect(await stored(ann)).toEqual([{ choice: "mine", gymId: null }]);
    await pick(ann, { choice: "gym", gymId: iron });
    expect(await stored(bob)).toEqual([{ choice: "gym", gymId: iron }]);

    // Ann leaves the gym: its plan goes, and the choice falls back to her own week, though the row stays. She pays for
    // KWAZO Pro herself, or leaving would leave her free, and a free person is sent nothing of the run plan (21e-iii).
    await givePro(sql, ann.userId);
    await sql`UPDATE gym_members SET removed_at = now() WHERE gym_id = ${iron} AND user_id = ${ann.userId}`;
    const gone = await read(ann);
    expect(gone.gyms).toEqual([]);
    expect([gone.gymChoice, gone.choice]).toEqual([null, "mine"]);
  });

  it("THE WORST THING: a plan reaches the member only when it is shown to them, on an app that can show it; until then its weeks do not run", { timeout: T }, async () => {
    clock = at("2026-12-01");
    const owner = await makeUser("shown-owner");
    const gymId = await makeGym(owner, "Phone Shown Gym");
    const ann = await makeUser("shown-ann");
    await memberOf(gymId, ann, "Ann Shown");
    const bob = await makeUser("shown-bob");
    await memberOf(gymId, bob, "Bob Shown");
    // Ann writes her own week first: My plan is picked.
    ok(await put(`${PATH}/own${SHOWS}`, { days: [{ kind: "easy", m: 3000 }, null, null, null, null, null, null] }, ann.cookies));
    const plan = await create(gymId, owner, "Two weeks", "blank");
    ok(await post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: plan.version, copyOf: null }, owner.cookies));
    await give(gymId, plan.id, owner, { kind: "everyone" });

    // Ann reads with My plan shown: the gym's plan is in the reply, starting the Monday after today, and nothing is kept.
    const mine = await read(ann);
    expect([mine.gymChoice, mine.choice]).toEqual([null, "mine"]);
    expect([mine.gyms[0]?.plan?.startsOn, mine.gyms[0]?.plan?.week]).toEqual(["2026-12-07", null]);
    expect(await starts(ann)).toEqual([]);
    // Bob's app is the one the testers hold: the gym's plan is what it would start at, but it cannot show it.
    expect((await raw(bob))["choice"]).toBe("suggested");
    expect(ok(await put(`${PATH}/choice`, { choice: "suggested" }, bob.cookies))).toMatchObject({ choice: "suggested" });
    expect(await starts(bob)).toEqual([]);

    // Three weeks on, Ann picks the gym for the first time: week 1 is the Monday after today, never "finished".
    clock = at("2026-12-23");
    const picked = runPlanResponseSchema.parse(ok(await pick(ann, { choice: "gym", gymId })));
    expect(picked.gymChoice).toBe(gymId);
    expect([picked.gyms[0]?.plan?.startsOn, picked.gyms[0]?.plan?.week, picked.gyms[0]?.plan?.finished]).toEqual(["2026-12-28", null, false]);
    expect(await starts(ann)).toEqual([{ gymId, reachedOn: "2026-12-23" }]);

    // Bob updates the app and opens it: two reads at the same instant keep one day.
    await sql`DELETE FROM own_run_plans WHERE user_id = ${bob.userId}`;
    const [a, b] = await Promise.all([read(bob), read(bob)]);
    expect([a.gymChoice, b.gymChoice]).toEqual([gymId, gymId]);
    expect(await starts(bob)).toEqual([{ gymId, reachedOn: "2026-12-23" }]);

    // The day kept is the first: the same plan marked again later keeps it; a different plan replaces it.
    expect(await markReached(sql, bob.userId, gymId, plan.id, "2027-01-05")).toBe("2026-12-23");
    expect(await starts(bob)).toEqual([{ gymId, reachedOn: "2026-12-23" }]);
    const next = await create(gymId, owner, "Next block", "blank");
    expect(await markReached(sql, bob.userId, gymId, next.id, "2027-01-05")).toBe("2027-01-05");
    expect(await starts(bob)).toEqual([{ gymId, reachedOn: "2027-01-05" }]);

    // A query this server does not know is refused, never read as the app that shows a gym's plan.
    expect((await get(`${PATH}?gyms=yes`, ann.cookies)).statusCode).toBe(400);
    expect((await get(`${PATH}?other=1`, ann.cookies)).statusCode).toBe(400);
  });

  it("each member's week 1 is the Monday after the plan first reached them; a different plan starts again; then it is finished", { timeout: T }, async () => {
    clock = at("2026-12-01");
    const owner = await makeUser("weeks-owner");
    const gymId = await makeGym(owner, "Phone Weeks Gym");
    const ann = await makeUser("weeks-ann");
    const annRecord = await memberOf(gymId, ann, "Ann Weeks");
    const bob = await makeUser("weeks-bob");
    const bobRecord = await memberOf(gymId, bob, "Bob Weeks");
    const club = await tag(gymId, "Run club", annRecord);
    // Two weeks: an easy 4 km on Tuesday and a long 10 km on Sunday, each week.
    const plan = await create(gymId, owner, "Two weeks", "blank");
    ok(await post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: plan.version, copyOf: null }, owner.cookies));
    for (const week of [1, 2]) {
      await setDay(gymId, plan.id, owner, week, 2, EASY_4K);
      await setDay(gymId, plan.id, owner, week, 7, LONG_10K);
    }
    await give(gymId, plan.id, owner, { kind: "tag", tagId: club });

    // Tuesday: it reaches Ann. Week 1 is next Monday; until then she sees week 1 on its dates.
    const first = (await read(ann)).gyms[0]?.plan;
    expect([first?.startsOn, first?.week, first?.finished, first?.weeks]).toEqual(["2026-12-07", null, false, 2]);
    expect(first?.days.map((x) => x.day)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(first?.days[1]?.run).toEqual(EASY_4K);
    expect(first?.ahead.map((a) => a.week)).toEqual([2]);
    // Read again later that week: the day it first reached her stays.
    clock = at("2026-12-04");
    expect((await read(ann)).gyms[0]?.plan?.startsOn).toBe("2026-12-07");
    expect(await starts(ann)).toEqual([{ gymId, reachedOn: "2026-12-01" }]);

    // Week 1. A 4 km run on Tuesday ticks it; with only that run in the last 30 days, Sunday's 10 km is past
    // the 10 % line (4.4 km), said beside it, never changed.
    await keepRun(ann, "2026-12-08T01:00:00.000Z", 4000, 1500);
    clock = at("2026-12-09");
    const week1 = (await read(ann)).gyms[0]?.plan;
    expect(week1?.week).toBe(1);
    expect(week1?.days.map((x) => [x.weekday, x.done, x.over]).filter(([, done, over]) => done === true || over === true)).toEqual([[2, true, false], [7, false, true]]);
    expect(week1?.days[6]?.run).toEqual(LONG_10K);

    // Bob joins the club a fortnight later: the plan reaches him then, and he starts at week 1 too.
    clock = at("2026-12-16");
    expect((await read(bob)).gyms[0]?.plan).toBeNull();
    await tagged(gymId, club, bobRecord);
    const bobPlan = (await read(bob)).gyms[0]?.plan;
    expect([bobPlan?.startsOn, bobPlan?.week]).toEqual(["2026-12-21", null]);
    expect((await read(ann)).gyms[0]?.plan?.week).toBe(2);

    // After the last week: finished, no runs. The coach adds a week: Ann is on it.
    clock = at("2026-12-22");
    const done = (await read(ann)).gyms[0]?.plan;
    expect([done?.finished, done?.week, done?.days, done?.ahead]).toEqual([true, null, [], []]);
    const longer = gymRunPlanResponseSchema.parse(ok(await get(planUrl(gymId, plan.id), owner.cookies)));
    ok(await post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: longer.version, copyOf: 2 }, owner.cookies));
    expect((await read(ann)).gyms[0]?.plan?.week).toBe(3);

    // The gym gives the club a different plan: it starts again at week 1, the Monday after today.
    const next = await create(gymId, owner, "Next block", "5k");
    await give(gymId, next.id, owner, { kind: "tag", tagId: club });
    const again = (await read(ann)).gyms[0]?.plan;
    expect([again?.name, again?.startsOn, again?.week]).toEqual(["Next block", "2026-12-28", null]);
    expect(await starts(ann)).toEqual([{ gymId, reachedOn: "2026-12-22" }]);
    // The plan deleted: nothing is given to the club now, and the day it reached her goes with it.
    expect((await api().inject({ method: "DELETE", url: planUrl(gymId, next.id), remoteAddress: nextIp(), cookies: owner.cookies })).statusCode).toBe(204);
    const deleted = await read(ann);
    expect(gymsOf(deleted)).toEqual([[gymId, null]]);
    expect(deleted.gymChoice).toBeNull();
    expect(await starts(ann)).toEqual([]);
  });
});
