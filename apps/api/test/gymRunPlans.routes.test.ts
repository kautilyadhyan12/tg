// THE RUN PLANS A GYM GIVES ITS MEMBERS — routes against REAL Postgres (DATABASE_URL-gated).
// ROADMAP Stage 2 item 24c; spec Part 6 §16.6. Who gets a plan is the meal plan's rule
// (`gymMealPlanPick.unit.test.ts`), asked for run plans; this file proves the run plans' own doors,
// writes and wiring.
//
// The first block is the worst thing this job could do to a real person (CLAUDE.md §2.1): one gym's
// run plan read, changed, deleted or given by another gym's staff, by its own staff without the Plans
// tick, by a member or by nobody signed in; or a run plan reaching somebody it was not given to (another
// member, a past member, another gym's member, or under a meal plan's name).
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  GYM_RUN_PLAN_WORDS, gymRunTemplate, gymMealPlanForEntryResponseSchema, gymMealPlanGivePreviewResponseSchema, gymMealPlanGivenResponseSchema,
  gymMealPlanGivenToSelectedResponseSchema, gymMealPlanGroupsResponseSchema, gymMealPlanResponseSchema, gymRunPlanResponseSchema, gymRunPlansResponseSchema,
  type GymRunPlanResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { FoodSearchProvider } from "../src/modules/nutrition/openfoodfacts.adapter.js";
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
  JWT_SECRET: "gym-run-plans-secret-0123456789abcdefgh", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
  JOIN_CODES: "on",
};
const noExternal: FoodSearchProvider = { search: () => Promise.resolve([]) };

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;
interface CreatedOrg { org: { id: string }; joinCode: { code: string } }
interface Person { userId: string; email: string; cookies: Cookies }
type Res = { statusCode: number; body: string };

const T = 240_000;
const LIVE_PLAN = "zz_gym_run_plans";
const MAIL = "grplans-t-";

let ipCounter = 0;
const nextIp = () => `10.95.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies => Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
let uniqN = 0;
const uniq = () => `${String(Date.now())}${String(uniqN++)}`;

const EASY_3K = { kind: "easy", go: { m: 3000 }, effort: "easy", note: "Flat loop round the park." } as const;
const LONG_8K = { kind: "long", go: { m: 8000 }, effort: "easy", note: "" } as const;
const INTERVALS = { kind: "fast", warmS: 600, reps: { count: 6, each: { m: 400 }, restS: 90 }, coolS: 600, effort: "hard", note: "Track, lane 2." } as const;
const BLANK = [null, null, null, null, null, null, null];

d("the run plans a gym gives its members (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  const redis = createMemoryRedis();
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const mine = () => sql`SELECT id FROM gyms WHERE owner_user_id IN (SELECT id FROM users WHERE email LIKE ${MAIL + "%@example.com"})`;
  const cleanup = async () => {
    await sql`DELETE FROM gym_run_plans WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_meal_plans WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_held_memberships WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_membership_types WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_entry_tags WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_tags WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine()})`;
    await sql`DELETE FROM gym_join_applications WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine()})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine()})`;
    await sql`DELETE FROM users WHERE email LIKE ${MAIL + "%@example.com"}`;
    await sql`DELETE FROM plans WHERE code = ${LIVE_PLAN}`;
  };

  const send = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, cookies: Cookies, payload?: unknown) =>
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

  const makeUser = async (local: string, name = `Sam ${local}`): Promise<Person> => {
    const email = `${MAIL}${local}-${uniq()}@example.com`;
    const reg = await post("/v1/auth/register", { email, password: PASSWORD, displayName: name });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    const login = await post("/v1/auth/login", { email, password: PASSWORD });
    expect(login.statusCode, login.body).toBe(200);
    await proveAddress(sql, email);
    return { userId, email, cookies: cookieMap(login) };
  };
  const makeGym = async (owner: Person, name: string): Promise<CreatedOrg> => {
    const res = await post("/v1/orgs", { ...AGREED_TERMS, trainsHere: true, name, city: "Austin", country: "US", timezone: "America/Chicago" }, owner.cookies);
    expect(res.statusCode, res.body).toBe(201);
    const created = JSON.parse(res.body) as CreatedOrg;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id = ${created.org.id}`;
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider)
      VALUES ('gym', ${created.org.id}, (SELECT id FROM plans WHERE code = ${LIVE_PLAN}), 'trialing', 'pilot')`;
    return created;
  };
  const record = async (gymId: string, fullName: string, email: string | null = `${MAIL}r-${uniq()}@example.com`): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO gym_member_list_entries (gym_id, full_name, email, identity_key, source)
      VALUES (${gymId}, ${fullName}, ${email}, encode(sha256(${`grplans-${uniq()}`}::bytea), 'hex'), 'typed')
      RETURNING id`;
    if (row === undefined) throw new Error("no record");
    return row.id;
  };
  const memberOn = async (gymId: string, person: Person, entryId: string | null) => {
    await sql`INSERT INTO gym_members (gym_id, user_id, joined_at, entry_id) VALUES (${gymId}, ${person.userId}, now() - interval '30 days', ${entryId})`;
  };
  const staffOf = async (gymId: string, owner: Person, person: Person, ticks: string[]) => {
    await memberOn(gymId, person, null);
    expect((await post(`/v1/orgs/${gymId}/staff`, { email: person.email, role: "trainer" }, owner.cookies)).statusCode).toBe(201);
    expect((await put(`/v1/orgs/${gymId}/staff/${person.userId}/privileges`, { privileges: ticks }, owner.cookies)).statusCode).toBe(200);
  };
  const tag = async (gymId: string, name: string, ...entryIds: string[]): Promise<string> => {
    const [row] = await sql<{ id: string }[]>`INSERT INTO gym_member_tags (gym_id, name) VALUES (${gymId}, ${name}) RETURNING id`;
    if (row === undefined) throw new Error("no tag");
    for (const entryId of entryIds) await sql`INSERT INTO gym_member_entry_tags (gym_id, entry_id, tag_id) VALUES (${gymId}, ${entryId}, ${row.id})`;
    return row.id;
  };

  const plansUrl = (gymId: string) => `/v1/orgs/${gymId}/run-plans`;
  const planUrl = (gymId: string, planId: string) => `${plansUrl(gymId)}/${planId}`;
  const dayUrl = (gymId: string, planId: string, day: number, week = 1) => `${planUrl(gymId, planId)}/weeks/${String(week)}/days/${String(day)}`;
  const ok = (res: Res, status = 200) => {
    expect(res.statusCode, res.body).toBe(status);
    return JSON.parse(res.body) as unknown;
  };
  const errorOf = (res: Res) => (JSON.parse(res.body) as { error: string }).error;
  const parsed = (res: Res): GymRunPlanResponse => gymRunPlanResponseSchema.parse(ok(res));
  const create = async (gymId: string, cookies: Cookies, name: string, id: string = randomUUID(), start = "blank") => parsed(await post(plansUrl(gymId), { id, name, start }, cookies));
  /** A day saved as a screen that read the plan `from` would save it: at that day's version and the plan's
   *  layout. Without `from`, the plan is read first, as it is now. */
  const putDay = async (gymId: string, planId: string, day: number, cookies: Cookies, run: unknown, from?: GymRunPlanResponse, changeId: string = randomUUID(), week = 1) => {
    const seen = from ?? gymRunPlanResponseSchema.safeParse(JSON.parse((await get(planUrl(gymId, planId), cookies)).body)).data;
    const version = seen?.plan[week - 1]?.days[day - 1]?.version ?? "0".repeat(16);
    return await put(dayUrl(gymId, planId, day, week), { changeId, version, layout: seen?.layout ?? 0, run }, cookies);
  };
  const runsOf = (plan: GymRunPlanResponse, week = 1) => plan.plan[week - 1]?.days.map((d) => d.run);
  const give = async (gymId: string, planId: string, cookies: Cookies, to: unknown) =>
    gymMealPlanGivenResponseSchema.parse(ok(await post(`${planUrl(gymId, planId)}/give`, { to }, cookies))).given;
  const giveTicked = async (gymId: string, planId: string, cookies: Cookies, entryIds: string[]) =>
    gymMealPlanGivenToSelectedResponseSchema.parse(ok(await post(`/v1/orgs/${gymId}/member-list/selected/run-plan`, { planId, selection: { kind: "ticked", entryIds } }, cookies))).given;
  const forRecord = async (gymId: string, entryId: string, cookies: Cookies, kind: "run" | "meal" = "run") =>
    gymMealPlanForEntryResponseSchema.parse(ok(await get(`/v1/orgs/${gymId}/member-list/entries/${entryId}/${kind}-plan`, cookies)));
  const stored = async (planId: string) => {
    const [row] = await sql<{ name: string; units: string; weeks: unknown; updated_at: Date }[]>`SELECT name, units, weeks, updated_at FROM gym_run_plans WHERE id = ${planId}`;
    return row;
  };

  beforeAll(async () => {
    await cleanup();
    await sql`
      INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements)
      VALUES (${LIVE_PLAN}, 'org', ${"plan." + LIVE_PLAN}, 0, 'INR', 'month', 100000, 0, 10, '{}'::jsonb, '{}'::jsonb)
      ON CONFLICT (code) DO UPDATE SET active = true`;
    app = await buildApp(loadConfig(baseEnv), {
      redis,
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: () => Promise.resolve(),
      },
      nutrition: { foodSearchProvider: noExternal },
    });
    await api().ready();
  }, T);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await sql.end({ timeout: 5 });
  }, T);

  it("a gym's run plan is read, changed, given and deleted by its own staff with the Plans tick alone", { timeout: T }, async () => {
    const owner = await makeUser("w-owner");
    const iron = await makeGym(owner, "Runs Iron House");
    const gymId = iron.org.id;
    const noTick = await makeUser("w-notick");
    await staffOf(gymId, owner, noTick, ["members.read", "members.confirm"]);
    const member = await makeUser("w-member");
    const memberRecord = await record(gymId, "Mo Member", member.email);
    await memberOn(gymId, member, memberRecord);
    const nextDoor = await makeUser("w-nextdoor");
    const other = await makeGym(nextDoor, "Runs Next Door");
    const theirTrainer = await makeUser("w-their-trainer");
    await staffOf(other.org.id, nextDoor, theirTrainer, ["members.read", "members.confirm", "plans.manage"]);

    const plan = parsed(await putDay(gymId, (await create(gymId, owner.cookies, "5K starter")).id, 1, owner.cookies, EASY_3K));
    const given = await give(gymId, plan.id, owner.cookies, { kind: "everyone" });
    const audienceId = given.groups[0]?.audienceId ?? "";
    const before = await stored(plan.id);

    const doors = (cookies: Cookies) => [
      get(plansUrl(gymId), cookies),
      get(planUrl(gymId, plan.id), cookies),
      send("PATCH", planUrl(gymId, plan.id), cookies, { name: "Taken over" }),
      putDay(gymId, plan.id, 1, cookies, LONG_8K, plan),
      post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: plan.version, copyOf: 1 }, cookies),
      post(`${planUrl(gymId, plan.id)}/weeks/1/remove`, { changeId: randomUUID(), version: plan.version }, cookies),
      send("PATCH", planUrl(gymId, plan.id), cookies, { units: "metric" }),
      send("DELETE", planUrl(gymId, plan.id), cookies),
      post(plansUrl(gymId), { id: randomUUID(), name: "Sneaked in", start: "blank" }, cookies),
      get(`${plansUrl(gymId)}/groups`, cookies),
      get(`${planUrl(gymId, plan.id)}/given`, cookies),
      post(`${planUrl(gymId, plan.id)}/give-preview`, { to: { kind: "everyone" } }, cookies),
      post(`${planUrl(gymId, plan.id)}/give`, { to: { kind: "everyone" } }, cookies),
      post(`${planUrl(gymId, plan.id)}/stop`, { audienceIds: [audienceId] }, cookies),
      get(`/v1/orgs/${gymId}/member-list/entries/${memberRecord}/run-plan`, cookies),
      post(`/v1/orgs/${gymId}/member-list/selected/run-plan`, { planId: plan.id, selection: { kind: "ticked", entryIds: [memberRecord] } }, cookies),
      post(`/v1/orgs/${gymId}/member-list/selected/run-plan-preview`, { planId: plan.id, selection: { kind: "ticked", entryIds: [memberRecord] } }, cookies),
    ];
    for (const [who, cookies, codes] of [
      ["another gym's owner", nextDoor.cookies, [404]],
      ["another gym's staff with the tick", theirTrainer.cookies, [404]],
      ["a member of this gym", member.cookies, [404]],
      ["staff of this gym without the tick", noTick.cookies, [403]],
      ["nobody signed in", {}, [401]],
    ] as const) {
      for (const res of await Promise.all(doors(cookies))) {
        expect(codes, `${who}: ${res.body}`).toContain(res.statusCode);
        expect(res.body, who).not.toContain("5K starter");
        expect(res.body, who).not.toContain("Mo Member");
        expect(res.body, who).not.toContain("Flat loop round the park.");
      }
    }

    // Another gym's staff naming this plan under their own gym find nothing, and change nothing.
    for (const cookies of [nextDoor.cookies, theirTrainer.cookies]) {
      for (const res of await Promise.all([
        get(planUrl(other.org.id, plan.id), cookies),
        send("PATCH", planUrl(other.org.id, plan.id), cookies, { name: "Taken over" }),
        putDay(other.org.id, plan.id, 1, cookies, LONG_8K, plan),
        post(`${planUrl(other.org.id, plan.id)}/weeks`, { changeId: randomUUID(), version: plan.version, copyOf: null }, cookies),
        post(`${planUrl(other.org.id, plan.id)}/give`, { to: { kind: "everyone" } }, cookies),
        get(`${planUrl(other.org.id, plan.id)}/given`, cookies),
      ])) {
        expect(res.statusCode, res.body).toBe(404);
        expect(errorOf(res)).toBe("plan_not_found");
      }
      expect((await send("DELETE", planUrl(other.org.id, plan.id), cookies)).statusCode).toBe(204);
      expect((await post(plansUrl(other.org.id), { id: plan.id, name: "Same id", start: "c25k" }, cookies)).statusCode).toBe(404);
    }
    expect(gymRunPlansResponseSchema.parse(ok(await get(plansUrl(other.org.id), nextDoor.cookies))).plans).toEqual([]);

    expect(await stored(plan.id)).toEqual(before);
    const audiences = await sql<{ kind: string; gym_id: string }[]>`SELECT kind, gym_id FROM gym_run_plan_audiences WHERE plan_id = ${plan.id}`;
    expect(audiences).toEqual([{ kind: "everyone", gym_id: gymId }]);
  });

  it("a run plan reaches only those it was given to: never another member, a past member, another gym's member, or under a meal plan's name", { timeout: T }, async () => {
    const owner = await makeUser("r-owner");
    const iron = await makeGym(owner, "Runs Reach");
    const gymId = iron.org.id;
    const ann = await record(gymId, "Ann Lee");
    const bob = await record(gymId, "Bob Ray");
    const gus = await record(gymId, "Gus Old");
    const nextDoor = await makeUser("r-nextdoor");
    const other = await makeGym(nextDoor, "Runs Reach Next Door");
    const tia = await record(other.org.id, "Tia Next");

    const starter = await create(gymId, owner.cookies, "5K starter");
    expect((await giveTicked(gymId, starter.id, owner.cookies, [ann, gus])).count).toBe(2);
    await sql`UPDATE gym_member_list_entries SET former_at = now() WHERE id = ${gus}`;

    expect((await forRecord(gymId, ann, owner.cookies)).plan?.name).toBe("5K starter");
    expect((await forRecord(gymId, bob, owner.cookies)).plan).toBeNull();
    // A past member is nobody the gym gives to now.
    expect((await get(`/v1/orgs/${gymId}/member-list/entries/${gus}/run-plan`, owner.cookies)).statusCode).toBe(404);
    const who = gymMealPlanGivenResponseSchema.parse(ok(await get(`${planUrl(gymId, starter.id)}/given`, owner.cookies))).given;
    expect(who.gets).toBe(1);
    expect(who.members.map((m) => m.name)).toEqual(["Ann Lee"]);

    // A meal plan given to everybody gives nobody a run plan, and a run plan never answers as a meal plan.
    const lean = gymMealPlanResponseSchema.parse(ok(await post(`/v1/orgs/${gymId}/meal-plans`, { id: randomUUID(), name: "Lean week" }, owner.cookies)));
    ok(await post(`/v1/orgs/${gymId}/meal-plans/${lean.id}/give`, { to: { kind: "everyone" } }, owner.cookies));
    expect((await forRecord(gymId, bob, owner.cookies)).plan).toBeNull();
    expect((await forRecord(gymId, bob, owner.cookies, "meal")).plan?.name).toBe("Lean week");
    expect((await forRecord(gymId, ann, owner.cookies, "meal")).plan?.name).toBe("Lean week");
    for (const res of [
      await post(`/v1/orgs/${gymId}/meal-plans/${starter.id}/give`, { to: { kind: "everyone" } }, owner.cookies),
      await post(`/v1/orgs/${gymId}/member-list/selected/meal-plan`, { planId: starter.id, selection: { kind: "ticked", entryIds: [bob] } }, owner.cookies),
      await post(`${planUrl(gymId, lean.id)}/give`, { to: { kind: "everyone" } }, owner.cookies),
      await post(`/v1/orgs/${gymId}/member-list/selected/run-plan`, { planId: lean.id, selection: { kind: "ticked", entryIds: [bob] } }, owner.cookies),
    ]) {
      expect(res.statusCode, res.body).toBe(404);
      expect(errorOf(res)).toBe("plan_not_found");
    }
    expect((await forRecord(gymId, bob, owner.cookies)).plan).toBeNull();

    // Another gym's staff ticking this gym's records from their own gym gives nobody here anything; nor
    // does this gym's owner give the other gym's plan, or tick the other gym's record.
    const theirs = await create(other.org.id, nextDoor.cookies, "Their runs");
    expect((await giveTicked(other.org.id, theirs.id, nextDoor.cookies, [ann, bob])).count).toBe(0);
    expect((await post(`/v1/orgs/${gymId}/member-list/selected/run-plan`, { planId: theirs.id, selection: { kind: "ticked", entryIds: [bob] } }, owner.cookies)).statusCode).toBe(404);
    expect((await giveTicked(gymId, starter.id, owner.cookies, [tia])).count).toBe(0);
    expect((await forRecord(gymId, bob, owner.cookies)).plan).toBeNull();
    expect((await forRecord(other.org.id, tia, nextDoor.cookies)).plan).toBeNull();
  });

  it("starts from a plan, writes a day at a time with the coach's own words, adds and takes out weeks; a change sent twice is made once, a change laid over another's refused", { timeout: T }, async () => {
    const owner = await makeUser("d-owner");
    const gym = await makeGym(owner, "Runs Days");
    const gymId = gym.org.id;
    // Couch to 5K: the NHS plan's nine weeks, as the server makes them, in miles for a US gym.
    const c25k = await create(gymId, owner.cookies, "Couch to 5K club", randomUUID(), "c25k");
    expect(c25k).toMatchObject({ units: "imperial", weeks: 9, runs: 27, writtenBy: "Sam d-owner" });
    expect(c25k.plan.map((w) => w.days.map((d) => d.run))).toEqual(gymRunTemplate("c25k"));
    const builder = await create(gymId, owner.cookies, "Half builder", randomUUID(), "half");
    expect(builder.weeks).toBe(12);
    expect(builder.plan.map((w) => w.days.map((d) => d.run))).toEqual(gymRunTemplate("half"));

    const plan = await create(gymId, owner.cookies, "Club week");
    expect(runsOf(plan)).toEqual(BLANK);
    const changeId = randomUUID();
    const first = parsed(await putDay(gymId, plan.id, 1, owner.cookies, EASY_3K, plan, changeId));
    // The same change sent again (a lost reply) changes nothing more, whatever version it carries.
    const again = parsed(await putDay(gymId, plan.id, 1, owner.cookies, EASY_3K, plan, changeId));
    expect(again.plan).toEqual(first.plan);
    const week = parsed(await putDay(gymId, plan.id, 3, owner.cookies, INTERVALS, first));
    const full = parsed(await putDay(gymId, plan.id, 2, owner.cookies, { kind: "rest" }, week));
    expect(runsOf(full)).toEqual([EASY_3K, { kind: "rest" }, INTERVALS, null, null, null, null]);
    expect(full.runs).toBe(2);

    // Add a week, a copy of week 1; then a blank one; then take week 1 out: the others move up.
    const two = parsed(await post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: full.version, copyOf: 1 }, owner.cookies));
    expect(two.weeks).toBe(2);
    expect(runsOf(two, 2)).toEqual(runsOf(full, 1));
    // Week 2's own day is written, not week 1's.
    const second = parsed(await putDay(gymId, plan.id, 7, owner.cookies, LONG_8K, two, randomUUID(), 2));
    expect(runsOf(second, 1)?.[6]).toBeNull();
    expect(runsOf(second, 2)?.[6]).toEqual(LONG_8K);
    const three = parsed(await post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: second.version, copyOf: null }, owner.cookies));
    expect(runsOf(three, 3)).toEqual(BLANK);
    // A week added on a plan somebody else changed meanwhile is refused.
    const stale = await post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: second.version, copyOf: 1 }, owner.cookies);
    expect(stale.statusCode, stale.body).toBe(409);
    expect(errorOf(stale)).toBe("plan_changed");
    const removed = parsed(await post(`${planUrl(gymId, plan.id)}/weeks/1/remove`, { changeId: randomUUID(), version: three.version }, owner.cookies));
    expect(removed.weeks).toBe(2);
    expect(runsOf(removed, 1)?.[6]).toEqual(LONG_8K);

    // Somebody else changed a day after this screen read it: refused, never laid over.
    const changedNow = parsed(await putDay(gymId, plan.id, 1, owner.cookies, { ...EASY_3K, note: "Hills today." }, removed));
    const late = await putDay(gymId, plan.id, 1, owner.cookies, null, removed);
    expect(late.statusCode, late.body).toBe(409);
    expect(errorOf(late)).toBe("plan_changed");
    // Another day changed by somebody else meanwhile is no reason to refuse this one: the weeks did not move.
    expect(runsOf(parsed(await putDay(gymId, plan.id, 2, owner.cookies, EASY_3K, removed)))?.[1]).toEqual(EASY_3K);
    expect(changedNow.layout).toBe(removed.layout);
    // A day in a week that is not there is refused too.
    expect(errorOf(await putDay(gymId, plan.id, 1, owner.cookies, EASY_3K, removed, randomUUID(), 5))).toBe("plan_changed");
    const kept = (await stored(plan.id))?.weeks as unknown[][];
    expect(kept[0]?.[0]).toEqual({ ...EASY_3K, note: "Hills today." });

    // The plan's only week stays; units change; one name for one run plan in a gym, whatever its capitals.
    const one = await create(gymId, owner.cookies, "One week");
    const last = await post(`${planUrl(gymId, one.id)}/weeks/1/remove`, { changeId: randomUUID(), version: one.version }, owner.cookies);
    expect(JSON.parse(last.body)).toMatchObject({ error: "last_week", message: GYM_RUN_PLAN_WORDS.last_week });
    expect(parsed(await send("PATCH", planUrl(gymId, one.id), owner.cookies, { units: "metric" })).units).toBe("metric");
    const taken = await send("PATCH", planUrl(gymId, one.id), owner.cookies, { name: "couch to 5k CLUB" });
    expect(taken.statusCode, taken.body).toBe(409);
    expect(JSON.parse(taken.body)).toMatchObject({ error: "name_taken", message: GYM_RUN_PLAN_WORDS.name_taken });
    expect((await post(plansUrl(gymId), { id: randomUUID(), name: "COUCH to 5K club", start: "blank" }, owner.cookies)).statusCode).toBe(409);
    ok(await post(`/v1/orgs/${gymId}/meal-plans`, { id: randomUUID(), name: "Couch to 5K club" }, owner.cookies));
    // The same new plan sent twice is one plan.
    const id = randomUUID();
    await create(gymId, owner.cookies, "Hills", id);
    await create(gymId, owner.cookies, "Hills", id);
    const [count] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_run_plans WHERE gym_id = ${gymId}`;
    expect(count?.n).toBe(5);
    const list = gymRunPlansResponseSchema.parse(ok(await get(plansUrl(gymId), owner.cookies))).plans;
    expect(list.find((p) => p.name === "Couch to 5K club")).toMatchObject({ weeks: 9, runs: 27, units: "imperial", gets: 0, givenTo: { everyone: false, groups: [], members: 0 } });
  });

  it("a day saved after somebody else took out an earlier week is refused, never written into the week that moved up into its place", { timeout: T }, async () => {
    const owner = await makeUser("m-owner");
    const gym = await makeGym(owner, "Runs Moved");
    const gymId = gym.org.id;
    const coach = await makeUser("m-coach");
    await staffOf(gymId, owner, coach, ["members.read", "plans.manage"]);
    const addWeek = async (at: GymRunPlanResponse, copyOf: number | null) =>
      parsed(await post(`${planUrl(gymId, at.id)}/weeks`, { changeId: randomUUID(), version: at.version, copyOf }, owner.cookies));
    const removeWeek = async (at: GymRunPlanResponse, week: number) =>
      parsed(await post(`${planUrl(gymId, at.id)}/weeks/${String(week)}/remove`, { changeId: randomUUID(), version: at.version }, owner.cookies));

    // Four weeks with nothing planned: the coach opens week 3's Tuesday, the owner takes out week 2.
    let blank = await create(gymId, owner.cookies, "Four empty weeks");
    for (let i = 0; i < 3; i += 1) blank = await addWeek(blank, null);
    const coachSaw = parsed(await get(planUrl(gymId, blank.id), coach.cookies));
    const afterRemove = await removeWeek(blank, 2);
    expect(afterRemove.layout).not.toBe(coachSaw.layout);
    const late = await putDay(gymId, blank.id, 2, coach.cookies, LONG_8K, coachSaw, randomUUID(), 3);
    expect(late.statusCode, late.body).toBe(409);
    expect(errorOf(late)).toBe("plan_changed");
    expect((await stored(blank.id))?.weeks).toEqual([BLANK, BLANK, BLANK]);
    // Read again, the coach's save lands where the coach now sees it.
    const reread = parsed(await get(planUrl(gymId, blank.id), coach.cookies));
    const saved = parsed(await putDay(gymId, blank.id, 2, coach.cookies, LONG_8K, reread, randomUUID(), 2));
    expect(saved.plan.map((w) => w.days[1]?.run)).toEqual([null, LONG_8K, null]);

    // A 10K plan with week 1 copied twice (weeks 11 and 12, the same days): the coach opens week 11's
    // Sunday, the owner takes out week 3; week 12 is now where week 11 was, and the same as it.
    let tenK = await create(gymId, owner.cookies, "10K club", randomUUID(), "10k");
    tenK = await addWeek(await addWeek(tenK, 1), 1);
    const coachOpened = parsed(await get(planUrl(gymId, tenK.id), coach.cookies));
    const before = (await stored(tenK.id))?.weeks;
    const shorter = await removeWeek(tenK, 3);
    const refused = await putDay(gymId, tenK.id, 7, coach.cookies, { ...LONG_8K, note: "Race pace for the last 2 km." }, coachOpened, randomUUID(), 11);
    expect(refused.statusCode, refused.body).toBe(409);
    expect(errorOf(refused)).toBe("plan_changed");
    expect((await stored(tenK.id))?.weeks).toEqual((before as unknown[]).filter((_, w) => w !== 2));
    expect(shorter.weeks).toBe(11);
  });

  it("refuses a run no plan should hold, a bad day or week and a bad body; holds 24 weeks at most; Delete takes who it was given to", { timeout: T }, async () => {
    const owner = await makeUser("v-owner");
    const gym = await makeGym(owner, "Runs Checks");
    const gymId = gym.org.id;
    const plan = await create(gymId, owner.cookies, "Checks");
    for (const run of [
      { kind: "easy", go: { m: 500 }, effort: "easy", note: "" },
      { kind: "easy", go: { m: 3050 }, effort: "easy", note: "" },
      { kind: "long", go: { m: 61_000 }, effort: "easy", note: "" },
      { kind: "easy", go: { m: 3000 }, effort: "flat out", note: "" },
      { kind: "easy", go: { m: 3000 }, effort: "easy", note: "x".repeat(281) },
      { kind: "fast", warmS: 600, reps: { count: 40, each: { m: 400 }, restS: 90 }, coolS: 600, effort: "hard", note: "" },
      { kind: "walk_run", index: 27, effort: "easy", note: "" },
      { kind: "sprint", go: { m: 3000 }, effort: "hard", note: "" },
      { kind: "easy", m: 3000 },
    ]) {
      const res = await putDay(gymId, plan.id, 2, owner.cookies, run);
      expect(res.statusCode, JSON.stringify(run)).toBe(400);
    }
    for (const day of [0, 8]) expect((await putDay(gymId, plan.id, day, owner.cookies, EASY_3K)).statusCode).toBe(400);
    expect((await putDay(gymId, plan.id, 1, owner.cookies, EASY_3K, undefined, randomUUID(), 25)).statusCode).toBe(400);
    expect((await put(dayUrl(gymId, plan.id, 1), { run: EASY_3K }, owner.cookies)).statusCode).toBe(400);
    // A save without the day's version or the plan's layout is refused, never taken unchecked.
    const monday = plan.plan[0]?.days[0]?.version;
    expect((await put(dayUrl(gymId, plan.id, 1), { changeId: randomUUID(), layout: plan.layout, run: EASY_3K }, owner.cookies)).statusCode).toBe(400);
    expect((await put(dayUrl(gymId, plan.id, 1), { changeId: randomUUID(), version: monday, run: EASY_3K }, owner.cookies)).statusCode).toBe(400);
    expect((await post(plansUrl(gymId), { id: randomUUID(), name: " ", start: "blank" }, owner.cookies)).statusCode).toBe(400);
    expect((await post(plansUrl(gymId), { id: randomUUID(), name: "Marathon", start: "marathon" }, owner.cookies)).statusCode).toBe(400);
    expect((await post(plansUrl(gymId), { id: randomUUID(), name: "No start" }, owner.cookies)).statusCode).toBe(400);
    expect((await send("PATCH", planUrl(gymId, plan.id), owner.cookies, {})).statusCode).toBe(400);
    expect((await send("PATCH", planUrl(gymId, plan.id), owner.cookies, { units: "furlongs" })).statusCode).toBe(400);
    expect((await stored(plan.id))?.weeks).toEqual([BLANK]);

    // 24 weeks at most.
    let at = plan;
    for (let w = 1; w < 24; w += 1) at = parsed(await post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: at.version, copyOf: null }, owner.cookies));
    expect(at.weeks).toBe(24);
    const most = await post(`${planUrl(gymId, plan.id)}/weeks`, { changeId: randomUUID(), version: at.version, copyOf: null }, owner.cookies);
    expect(JSON.parse(most.body)).toMatchObject({ error: "weeks_most", message: GYM_RUN_PLAN_WORDS.weeks_most });

    const ann = await record(gymId, "Ann Lee");
    await give(gymId, plan.id, owner.cookies, { kind: "everyone" });
    await giveTicked(gymId, plan.id, owner.cookies, [ann]);
    expect((await send("DELETE", planUrl(gymId, plan.id), owner.cookies)).statusCode).toBe(204);
    expect(await sql`SELECT id FROM gym_run_plan_audiences WHERE gym_id = ${gymId}`).toHaveLength(0);
    expect((await forRecord(gymId, ann, owner.cookies)).plan).toBeNull();
    const gone = await get(planUrl(gymId, plan.id), owner.cookies);
    expect(gone.statusCode).toBe(404);
    expect(JSON.parse(gone.body)).toMatchObject({ error: "plan_not_found", message: GYM_RUN_PLAN_WORDS.not_found });
    expect((await send("DELETE", planUrl(gymId, plan.id), owner.cookies)).statusCode).toBe(204);
  });

  it("everybody, a membership, a tag and members ticked each reach their own people, the newest given wins, and Stop gives back the one before", { timeout: T }, async () => {
    const owner = await makeUser("g-owner");
    const gym = await makeGym(owner, "Runs Giving");
    const gymId = gym.org.id;
    const ann = await record(gymId, "Ann Lee");
    const bob = await record(gymId, "Bob Ray");
    const cy = await record(gymId, "Cy Day");
    const beginners = await tag(gymId, "Beginners", bob);
    const groups = gymMealPlanGroupsResponseSchema.parse(ok(await get(`${plansUrl(gymId)}/groups`, owner.cookies)));
    expect(groups.tags.map((t) => t.name)).toEqual(["Beginners"]);

    const base = await create(gymId, owner.cookies, "Base week");
    const c25k = await create(gymId, owner.cookies, "Couch to 5K");
    const tempo = await create(gymId, owner.cookies, "Tempo week");
    await give(gymId, base.id, owner.cookies, { kind: "everyone" });
    await sql`UPDATE gym_run_plan_audiences SET given_at = now() - interval '3 hours' WHERE plan_id = ${base.id}`;

    // The box before Give names who it reaches and what it changes for them.
    const preview = gymMealPlanGivePreviewResponseSchema.parse(ok(await post(`${planUrl(gymId, c25k.id)}/give-preview`, { to: { kind: "tag", tagId: beginners } }, owner.cookies))).preview;
    expect(preview).toMatchObject({ count: 1, switching: 1, groupName: "Beginners", replaces: null });
    expect(preview.people.map((p) => p.name)).toEqual(["Bob Ray"]);
    await give(gymId, c25k.id, owner.cookies, { kind: "tag", tagId: beginners });
    await sql`UPDATE gym_run_plan_audiences SET given_at = now() - interval '2 hours' WHERE plan_id = ${c25k.id}`;
    await giveTicked(gymId, tempo.id, owner.cookies, [cy]);

    expect((await forRecord(gymId, ann, owner.cookies)).plan?.name).toBe("Base week");
    expect(await forRecord(gymId, bob, owner.cookies)).toMatchObject({ plan: { name: "Couch to 5K" }, through: { kind: "tag", name: "Beginners" } });
    expect(await forRecord(gymId, cy, owner.cookies)).toMatchObject({ plan: { name: "Tempo week" }, through: { kind: "member", name: null } });

    const list = gymRunPlansResponseSchema.parse(ok(await get(plansUrl(gymId), owner.cookies))).plans;
    const line = (name: string) => list.find((p) => p.name === name);
    expect(line("Base week")).toMatchObject({ gets: 1, givenTo: { everyone: true, groups: [], members: 0 } });
    expect(line("Couch to 5K")).toMatchObject({ gets: 1, givenTo: { everyone: false, groups: ["Beginners"], members: 0 } });
    expect(line("Tempo week")).toMatchObject({ gets: 1, givenTo: { everyone: false, groups: [], members: 1 } });

    // Stop for the tag: Bob gets Everybody's again.
    const given = gymMealPlanGivenResponseSchema.parse(ok(await get(`${planUrl(gymId, c25k.id)}/given`, owner.cookies))).given;
    const stopped = gymMealPlanGivenResponseSchema.parse(ok(await post(`${planUrl(gymId, c25k.id)}/stop`, { audienceIds: given.groups.map((g) => g.audienceId) }, owner.cookies))).given;
    expect(stopped.gets).toBe(0);
    expect((await forRecord(gymId, bob, owner.cookies)).plan?.name).toBe("Base week");
  });

  it("Merge duplicate keeps a run plan chosen for either record, as it keeps a meal plan", { timeout: T }, async () => {
    const owner = await makeUser("m-owner");
    const gym = await makeGym(owner, "Runs Merge");
    const gymId = gym.org.id;
    const first = await record(gymId, "Ann Lee");
    const second = await record(gymId, "Ann Lee");
    const runs = await create(gymId, owner.cookies, "Run week");
    const meals = gymMealPlanResponseSchema.parse(ok(await post(`/v1/orgs/${gymId}/meal-plans`, { id: randomUUID(), name: "Meal week" }, owner.cookies)));
    await giveTicked(gymId, runs.id, owner.cookies, [first]);
    ok(await post(`/v1/orgs/${gymId}/member-list/selected/meal-plan`, { planId: meals.id, selection: { kind: "ticked", entryIds: [first] } }, owner.cookies));
    const merged = await post(`/v1/orgs/${gymId}/member-list/entries/${first}/merge`, { keepEntryId: second }, owner.cookies);
    expect(merged.statusCode, merged.body).toBe(200);
    expect((await forRecord(gymId, second, owner.cookies)).plan?.name).toBe("Run week");
    expect((await forRecord(gymId, second, owner.cookies, "meal")).plan?.name).toBe("Meal week");
  });
});
