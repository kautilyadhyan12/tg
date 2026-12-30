// Businesses, their plans and the free trial codes on Kd's admin page (ROADMAP Stage 2 item 14d) against the local Postgres.
//
// THE WORST THING THIS JOB COULD DO: one code starts two businesses' free trials, a business Kd did not choose is given free
// days, or a plan somebody pays for is touched. The first two tests are those.
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  adminBusinessesResponseSchema,
  adminBusinessesSummarySchema,
  adminChangesResponseSchema,
  adminCodesResponseSchema,
  adminMakeCodesResponseSchema,
  adminSecondTrialResponseSchema,
  type AdminBusiness,
  type AdminBusinessKind,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";
import { createMemoryRedis } from "../src/redis.js";
import { countBusinesses } from "../src/modules/admin/businessesRepo.js";
import { createCodeBox } from "../src/modules/admin/codeBox.js";
import { countUnused } from "../src/modules/admin/trialCodesRepo.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { sha256Hex } from "../src/modules/auth/tokens.js";
import { bustEntitlements } from "../src/modules/entitlements/service.js";
import { dayInTz } from "../src/modules/gamification/streak.js";
import { checkTrialFirstPeople, lockOrgRow } from "../src/modules/orgs/repo.js";
import { trialCodeHasher } from "../src/modules/orgs/secondTrialCode.js";
import { expireLapsedGymTrials } from "../src/modules/orgs/trialSweep.js";
import { deleteAddressKeyedRows } from "../src/modules/privacy/repo.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { inOneMoment } from "./oneMoment.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "admin-businesses-test-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};
const PREFIX = "a14d-";
const DAY = 24 * 60 * 60 * 1000;
const SLOW = { timeout: 60_000 };

class Rollback extends Error {}
type App = Awaited<ReturnType<typeof buildApp>>;
type Person = { userId: string; email: string; access: string };
type Gym = { id: string; name: string };

/** `YYYY-MM-DD`, `days` from today on `zone`'s clock. */
const dayIn = (zone: string, days: number): string => dayInTz(new Date(Date.now() + days * DAY), zone);

describe("a code's lock", () => {
  it("opens with its own key on its own row, and on nothing else", () => {
    const box = createCodeBox("one-secret-0123456789-0123456789-ab"); // dummy, gitleaks:allow
    const [hash, other] = [sha256Hex("ABCDEFGHJK"), sha256Hex("MNPQRSTUVW")];
    const sealed = box.lock("ABCDEFGHJK", hash);
    expect(sealed).not.toContain("ABCDEFGHJK");
    expect(box.open(sealed, hash)).toBe("ABCDEFGHJK");
    expect(box.lock("ABCDEFGHJK", hash)).not.toBe(sealed);
    expect(box.open(sealed, other)).toBeNull();
    expect(createCodeBox("another-secret-0123456789-0123456789").open(sealed, hash)).toBeNull(); // dummy, gitleaks:allow
    for (const broken of ["", "v1", "v2." + sealed.slice(3), sealed + ".x", sealed.slice(0, -2)]) expect(box.open(broken, hash)).toBeNull();
  });
});

d("businesses and their plans on the admin page (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 8 });
  // Kd's presses are held to 60 a minute: each test starts two minutes after the last on Redis's clock.
  let later = 0;
  const redis = createMemoryRedis(() => Date.now() + later);
  const codesSent: { email: string; code: string }[] = [];
  const sender: EmailSender = {
    sendVerificationEmail: () => Promise.resolve(),
    sendPasswordResetEmail: () => Promise.resolve(),
    sendSignInCodeEmail: (email, code) => {
      codesSent.push({ email, code });
      return Promise.resolve();
    },
  };
  let app: App | undefined;
  let admin: Person = { userId: "", email: "", access: "" };
  let door = "";
  let planId = "";

  const must = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  let ips = 0;
  const call = (opts: { method?: "GET" | "POST"; url: string; body?: unknown; access?: string; door?: string }) =>
    must().inject({
      method: opts.method ?? "GET",
      url: opts.url,
      remoteAddress: `10.41.${String(Math.floor(ips / 250))}.${String((ips++ % 250) + 1)}`,
      headers: opts.body !== undefined ? { "content-type": "application/json" } : {},
      cookies: { ...(opts.access ? { accessToken: opts.access } : {}), ...(opts.door ? { adminDoor: opts.door } : {}) },
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  const asAdmin = (opts: { method?: "GET" | "POST"; url: string; body?: unknown }) => call({ ...opts, access: admin.access, door });
  const said = (res: { statusCode: number; body: string }) => {
    const b = JSON.parse(res.body) as { error?: string; message?: string };
    return { status: res.statusCode, error: b.error, message: b.message };
  };

  let people = 0;
  /** A business's owner: a confirmed address, signed in. */
  const makeOwner = async (name = "Owner"): Promise<Person> => {
    const email = `${PREFIX}${String(people++)}-${name.toLowerCase()}@example.com`;
    const reg = await call({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: `A14d ${name}` } });
    if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
    const { userId } = reg.json<{ userId: string }>();
    await sql`
      INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at, used_at)
      VALUES (${userId}, 'verify_email', md5(random()::text) || md5(random()::text), now(), now())`;
    const login = await call({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    return { userId, email, access: login.cookies.find((c) => c.name === "accessToken")?.value ?? "" };
  };
  let gyms = 0;
  const makeGym = async (owner: Person, over: { name?: string; city?: string; timezone?: string } = {}): Promise<Gym> => {
    const name = over.name ?? `A14d Gym ${String(gyms++)}`;
    const res = await call({
      method: "POST",
      url: "/v1/orgs",
      access: owner.access,
      body: { ...AGREED_TERMS, trainsHere: false, name, city: over.city ?? "Austin", country: "US", timezone: over.timezone ?? "America/Chicago" },
    });
    if (res.statusCode !== 201) throw new Error(`gym failed: ${res.body}`);
    return { id: res.json<{ org: { id: string } }>().org.id, name };
  };
  /** The press on the plan box, in a browser of the owner's own, with a code or none. */
  const startTrial = (owner: Person, gym: Gym, code?: string) =>
    call({ method: "POST", url: `/v1/orgs/${gym.id}/trial`, access: owner.access, body: code === undefined ? {} : { code } });
  /** An owner whose one business is on its usual free trial. */
  const onTrial = async (over: { name?: string; city?: string; timezone?: string } = {}): Promise<{ owner: Person; gym: Gym }> => {
    const owner = await makeOwner();
    const gym = await makeGym(owner, over);
    const res = await startTrial(owner, gym);
    if (res.statusCode !== 200) throw new Error(`trial failed: ${res.body}`);
    return { owner, gym };
  };
  /** A business with one plan row, written as the billing code leaves it. */
  const withPlan = async (over: Record<string, unknown>, name?: string): Promise<Gym> => {
    const gym = await makeGym(await makeOwner(), name === undefined ? {} : { name });
    await addPlan(gym, over);
    return gym;
  };
  const addPlan = async (gym: Gym, over: Record<string, unknown>) => {
    const row = { owner_type: "gym", owner_id: gym.id, plan_id: planId, status: "active", provider: "paddle", ...over };
    await sql`INSERT INTO subscriptions ${sql(row)}`;
  };
  const end = async (gym: Gym) => sql`UPDATE subscriptions SET status = 'expired', ended_at = now(), trial_ends_at = now() - interval '1 minute' WHERE owner_id = ${gym.id}`;
  const plansOf = async (...of: Gym[]) => await sql<Record<string, unknown>[]>`SELECT * FROM subscriptions WHERE owner_id = ANY(${of.map((g) => g.id)}::uuid[]) ORDER BY owner_id, created_at, id`;

  /** Every business a page of owners holds. */
  const listedIn = (res: { json: () => unknown }): AdminBusiness[] => adminBusinessesResponseSchema.parse(res.json()).owners.flatMap((o) => o.businesses);
  const list = async (query = "") => listedIn(await asAdmin({ url: `/v1/admin/businesses?search=A14d${query}` }));
  const rowOf = async (gym: Gym): Promise<AdminBusiness> => {
    const row = listedIn(await asAdmin({ url: `/v1/admin/businesses?search=${encodeURIComponent(gym.name)}` })).find((b) => b.id === gym.id);
    if (row === undefined) throw new Error(`${gym.name} is not in the list`);
    return row;
  };
  const summaryNow = async () => adminBusinessesSummarySchema.parse((await asAdmin({ url: "/v1/admin/businesses/summary" })).json());
  const setDay = (gym: { id: string }, lastDay: string, seen: string | null) =>
    asAdmin({ method: "POST", url: `/v1/admin/businesses/${gym.id}/trial-day`, body: { lastDay, seen } });
  const lastDayOf = async (gym: Gym): Promise<string> => {
    const { plan } = await rowOf(gym);
    if (plan.kind !== "trial" || plan.lastDay === null) throw new Error(`${gym.name} is not on a free trial`);
    return plan.lastDay;
  };

  const makeCodes = (over: Record<string, unknown> = {}) =>
    asAdmin({
      method: "POST",
      url: "/v1/admin/trial-codes",
      body: { pressId: randomUUID(), days: 60, count: 1, note: "A14d", lastDay: dayIn("Asia/Kolkata", 30), zone: "Asia/Calcutta", ...over },
    });
  const oneCode = async (over: Record<string, unknown> = {}): Promise<string> => {
    const res = await makeCodes(over);
    if (res.statusCode !== 200) throw new Error(`codes: ${res.body}`);
    const [code] = adminMakeCodesResponseSchema.parse(res.json()).codes;
    if (code === undefined) throw new Error("no code");
    return code;
  };
  const keptAs = trialCodeHasher(baseEnv.JWT_SECRET);
  const hashOf = (code: string) => keptAs(code.replace("-", ""));
  const codeRow = async (code: string) => {
    const row = (await sql<{ id: string; used_at: Date | null; subscription_id: string | null; cancelled_at: Date | null; code_locked: string | null }[]>`
      SELECT id, used_at, subscription_id, cancelled_at, code_locked FROM second_trial_codes WHERE code_hash = ${hashOf(code)}`)[0];
    if (row === undefined) throw new Error("no such code");
    return row;
  };
  const listed = async (code: string) => {
    const { id } = await codeRow(code);
    const found = adminCodesResponseSchema.parse((await asAdmin({ url: "/v1/admin/trial-codes" })).json()).codes.find((c) => c.id === id);
    if (found === undefined) throw new Error("not in the list");
    return found;
  };
  /** The owner trains there too, as one of its members. */
  const trainsThere = async (p: Person, gym: Gym) => sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym.id}, ${p.userId})`;
  /** What a person's phone is told of their meal scans. */
  const scansOf = async (p: Person) => {
    await bustEntitlements(redis, p.userId);
    return (await call({ url: "/v1/entitlements/me", access: p.access })).json<{ entitlements: { meal_scan: { window: string; limit: number } } }>().entitlements.meal_scan;
  };

  const clean = async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    const theirs = sql`SELECT id FROM gyms WHERE owner_user_id IN (${mine})`;
    await sql`DELETE FROM second_trial_codes WHERE note LIKE 'A14d%' OR subscription_id IN (SELECT id FROM subscriptions WHERE owner_id IN (${theirs}))`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${theirs})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${theirs}) OR actor_user_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${theirs}) OR user_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM gyms WHERE id IN (${theirs})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM users WHERE id IN (${mine})`;
  };

  beforeAll(async () => {
    await seed(url ?? "");
    await clean();
    planId = (await sql<{ id: string }[]>`SELECT id FROM plans WHERE code = 'org_b1_us_m'`)[0]?.id ?? "";
    const email = `${PREFIX}admin@example.com`;
    const adminId = (await sql<{ id: string }[]>`INSERT INTO users (email, display_name) VALUES (${email}, 'A14d Admin') RETURNING id`)[0]?.id ?? "";
    app = await buildApp(loadConfig({ ...baseEnv, ADMIN_USER_ID: adminId }), { redis, emailSender: sender });
    const sent = await call({ method: "POST", url: "/v1/auth/code/send", body: { email } });
    if (sent.statusCode !== 200) throw new Error("code send: " + sent.body);
    const verified = await call({ method: "POST", url: "/v1/auth/code/verify", body: { email, code: codesSent.find((c) => c.email === email)?.code ?? "" } });
    admin = { userId: adminId, email, access: verified.cookies.find((c) => c.name === "accessToken")?.value ?? "" };
    const made = await call({ method: "POST", url: "/v1/admin/door/password", body: { password: "a-long-admin-door-pw-1" }, access: admin.access }); // dummy fixture, gitleaks:allow
    if (made.statusCode !== 200) throw new Error("door password: " + made.body);
    door = made.cookies.find((c) => c.name === "adminDoor")?.value ?? "";
  }, 180_000);

  afterAll(async () => {
    if (app !== undefined) await app.close();
    await clean();
    await sql.end({ timeout: 5 });
  }, 180_000);

  beforeEach(() => {
    later += 2 * 60 * 1000;
  });

  it("WORST THING: one code typed by two businesses at the same instant starts one free trial, and never another", SLOW, async () => {
    for (let round = 0; round < 3; round++) {
      const code = await oneCode();
      const owners = await Promise.all([makeOwner(), makeOwner(), makeOwner()]);
      const theirs = await Promise.all(owners.map((o) => makeGym(o)));
      const [a, b, c] = owners.map((owner, i) => ({ owner, gym: theirs[i] as Gym }));
      if (a === undefined || b === undefined || c === undefined) throw new Error("three businesses");
      const answers = await Promise.all([startTrial(a.owner, a.gym, code), startTrial(b.owner, b.gym, code)]);
      expect(answers.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      expect(said(answers.find((r) => r.statusCode === 409) ?? answers[0]).error).toBe("trial_code_not_valid");
      const trials = await plansOf(a.gym, b.gym);
      expect(trials.length).toBe(1);
      expect((await codeRow(code)).subscription_id).toBe(trials[0]?.["id"]);
      // Later, a third business: refused, and nothing started, not even the usual free trial.
      expect(said(await startTrial(c.owner, c.gym, code)).error).toBe("trial_code_not_valid");
      expect(await plansOf(c.gym)).toEqual([]);
    }
  });

  it("WORST THING: Kd's new last day changes the business he chose and no other; a plan somebody pays for is refused, whatever the page said", SLOW, async () => {
    const chosen = await onTrial();
    const beside = await onTrial();
    // The same owner's other business, whose free trial is over: not touched by a change to the one chosen.
    const sameOwner = await makeGym(chosen.owner);
    await addPlan(sameOwner, { status: "expired", provider: "none", trial_ends_at: new Date(Date.now() - DAY), ended_at: new Date(Date.now() - DAY) });
    const soon = new Date(Date.now() + 20 * DAY);
    const paying = {
      active: await withPlan({ provider_ref: "a14d_active", current_period_end: soon }),
      "last payment failed": await withPlan({ provider_ref: "a14d_failed", status: "past_due", past_due_since: new Date(), current_period_end: soon }),
      "set to end": await withPlan({ provider: "razorpay", provider_ref: "a14d_ending", cancel_at_period_end: true, current_period_end: soon }),
      "paid trial": await withPlan({ provider_ref: "a14d_trial", status: "trialing", trial_ends_at: soon, current_period_end: soon }),
      "in test mode": await withPlan({ provider_ref: "a14d_sandbox", sandbox: true, current_period_end: soon }),
      "paid before": await withPlan({ provider_ref: "a14d_before", status: "expired", paid_at: new Date(Date.now() - 90 * DAY), ended_at: new Date(Date.now() - 30 * DAY) }),
      "owes a payment": await withPlan({ provider_ref: "a14d_owes", status: "expired", cancel_reason: "grace_expired", ended_at: new Date(), trial_ends_at: new Date(Date.now() - DAY) }),
    };
    const others = [beside.gym, sameOwner, ...Object.values(paying)];
    const before = await plansOf(...others);

    const seen = await lastDayOf(chosen.gym);
    const to = dayIn("America/Chicago", 45);
    const res = await setDay(chosen.gym, to, seen);
    expect(res.statusCode, res.body).toBe(200);
    expect(await lastDayOf(chosen.gym)).toBe(to);
    for (const [what, gym] of Object.entries(paying)) {
      // The page can say anything: that the trial had ended, another day, or the very day the plan has.
      for (const claimed of [null, seen, dayInTz(soon, "America/Chicago")]) {
        const refused = await setDay(gym, to, claimed);
        expect({ what, status: refused.statusCode }).toEqual({ what, status: 409 });
        expect(said(refused).message).toContain("Nothing was changed");
      }
    }
    expect(await plansOf(...others)).toEqual(before);
    expect(await sql`SELECT count(*)::int AS n FROM audit_log WHERE actor_user_id = ${admin.userId} AND gym_id = ANY(${others.map((g) => g.id)}::uuid[])`).toEqual([{ n: 0 }]);
  });

  it("the last day: the whole of it on the business's own clock; the same press twice changes it once; a page out of date changes nothing", SLOW, async () => {
    for (const timezone of ["Pacific/Auckland", "America/Los_Angeles"]) {
      const { gym } = await onTrial({ timezone });
      const seen = await lastDayOf(gym);
      const to = dayIn(timezone, 40);
      // Twice at once, as a press whose answer was lost is sent again.
      const answers = await Promise.all([setDay(gym, to, seen), setDay(gym, to, seen)]);
      expect(answers.map((r) => r.statusCode)).toEqual([200, 200]);
      const row = (await sql<{ clock: string }[]>`
        SELECT to_char(trial_ends_at AT TIME ZONE ${timezone}, 'YYYY-MM-DD HH24:MI:SS') AS clock FROM subscriptions WHERE owner_id = ${gym.id}`)[0];
      expect(row?.clock).toBe(`${to} 23:59:59`);
      const notes = await sql<{ meta: unknown }[]>`SELECT meta FROM audit_log WHERE gym_id = ${gym.id} AND action = 'admin.trial_day_set'`;
      expect(notes.map((n) => n.meta)).toEqual([{ from: seen, to }]);
      // Another page still showing the old day.
      const stale = await setDay(gym, dayIn(timezone, 90), seen);
      expect(said(stale)).toMatchObject({ status: 409, error: "trial_changed" });
      expect(said(await setDay(gym, dayIn(timezone, 90), null))).toMatchObject({ status: 409, error: "trial_changed" });
      expect(await lastDayOf(gym)).toBe(to);
      // From today to a year ahead, on its own clock: a slip is put right by an earlier day.
      for (const [days, status] of [[-1, 409], [366, 409], [365, 200], [0, 200]] as const) {
        const set = await setDay(gym, dayIn(timezone, days), await lastDayOf(gym));
        expect({ days, status: set.statusCode }).toEqual({ days, status });
      }
    }
    expect((await setDay({ id: randomUUID() }, dayIn("UTC", 3), null)).statusCode).toBe(404);
    expect((await setDay({ id: "not-an-id" }, dayIn("UTC", 3), null)).statusCode).toBe(404);
    const { gym } = await onTrial();
    for (const body of [{}, { lastDay: "2027-02-30", seen: null }, { lastDay: "soon", seen: null }, { lastDay: dayIn("UTC", 5) }, { days: 30, seen: null }]) {
      expect((await asAdmin({ method: "POST", url: `/v1/admin/businesses/${gym.id}/trial-day`, body })).statusCode).toBe(400);
    }
  });

  it("the free trial ends by the new day and not by the old one; ended and never paid, it starts again to the day picked", SLOW, async () => {
    const { owner, gym } = await onTrial();
    await trainsThere(owner, gym);
    const deps = { sql, log: { info: () => undefined } };
    const sweepAt = async (days: number) => (await expireLapsedGymTrials(deps, { now: new Date(Date.now() + days * DAY), gymIds: [gym.id] })).expired;
    await setDay(gym, dayIn("America/Chicago", 30), await lastDayOf(gym));
    expect(await sweepAt(16)).toBe(0);
    expect(await sweepAt(32)).toBe(1);
    expect(await scansOf(owner)).toEqual({ window: "month", limit: 3 });
    const over = await rowOf(gym);
    expect(over).toMatchObject({ plan: { kind: "ended", paid: "never" }, give: "again" });

    // Two presses at once start it once.
    const to = dayIn("America/Chicago", 21);
    const answers = await Promise.all([setDay(gym, to, null), setDay(gym, to, null)]);
    expect(answers.map((r) => r.statusCode)).toEqual([200, 200]);
    expect(await rowOf(gym)).toMatchObject({ plan: { kind: "trial", lastDay: to }, give: "days" });
    const rows = await plansOf(gym);
    expect(rows.map((r) => [r["status"], r["trial_member_scans"]])).toEqual([["expired", 5], ["trialing", 5]]);
    expect(await scansOf(owner)).toMatchObject({ window: "trial", limit: 5 });
    // The business's own page reads the same day, and its console is open again.
    const mine = (await call({ url: "/v1/orgs/mine", access: owner.access })).json<{ orgs: { id: string; subscription: { status: string; trialEndsAt: string } | null }[] }>();
    const own = mine.orgs.find((o) => o.id === gym.id)?.subscription;
    expect([own?.status, dayInTz(new Date(own?.trialEndsAt ?? 0), "America/Chicago")]).toEqual(["trialing", to]);
    expect(await sweepAt(20)).toBe(0);
    expect(await sweepAt(23)).toBe(1);
    // One that never started its trial starts it itself.
    const fresh = await makeGym(await makeOwner());
    expect(await rowOf(fresh)).toMatchObject({ plan: { kind: "none" }, give: null });
    expect(said(await setDay(fresh, to, null))).toMatchObject({ status: 409, error: "trial_never_started" });
    expect(await plansOf(fresh)).toEqual([]);
  });

  it("a free trial Kd gave days to is left alone by the check on its first people, which ends one he did not look at", SLOW, async () => {
    const old = await onTrial();
    await sql`UPDATE subscriptions SET created_at = now() - interval '40 days' WHERE owner_id = ${old.gym.id}`;
    await end(old.gym);
    const given = await onTrial();
    const not = await onTrial();
    const both = [given.gym, not.gym];
    await sql`
      WITH p AS (INSERT INTO users (email, display_name) SELECT ${PREFIX} || 'crowd-' || i || '@example.com', 'A14d Crowd' FROM generate_series(1, 11) AS i RETURNING id)
      INSERT INTO gym_members (gym_id, user_id, joined_at)
      SELECT g, p.id, CASE WHEN g = ${old.gym.id}::uuid THEN now() - interval '30 days' ELSE now() END
      FROM p CROSS JOIN unnest(${[old.gym.id, ...both.map((g) => g.id)]}::uuid[]) AS g`;
    expect((await setDay(given.gym, dayIn("America/Chicago", 30), await lastDayOf(given.gym))).statusCode).toBe(200);
    const check = (gym: Gym) =>
      sql.begin(async (tx) => {
        await lockOrgRow(tx, gym.id);
        return (await checkTrialFirstPeople(tx, gym.id)).kind;
      });
    expect([await check(given.gym), await check(not.gym)]).toEqual(["none", "ended"]);
    expect((await rowOf(given.gym)).plan.kind).toBe("trial");
    // Ended by that check, then started again by Kd: when that trial is over too, its page no longer says it ended for its people.
    const endedForPeople = async () =>
      (await call({ url: "/v1/orgs/mine", access: not.owner.access })).json<{ orgs: { id: string; trialEndedFirstPeople: boolean }[] }>().orgs.find((o) => o.id === not.gym.id)?.trialEndedFirstPeople;
    expect(await endedForPeople()).toBe(true);
    expect((await setDay(not.gym, dayIn("America/Chicago", 10), null)).statusCode).toBe(200);
    expect(await check(not.gym)).toBe("none");
    await sql`UPDATE subscriptions SET status = 'expired', ended_at = now() WHERE owner_id = ${not.gym.id} AND status = 'trialing'`;
    expect(await endedForPeople()).toBe(false);
  });

  it("a code for a longer free trial gives its own days, 5 scans a member, and is used up by that business", SLOW, async () => {
    const code = await oneCode({ days: 90, note: "A14d Pune gyms" });
    // On the page to read again and copy, for as long as a business could use it.
    for (let look = 0; look < 2; look++) expect(await listed(code)).toMatchObject({ code, firstLetters: code.slice(0, 3), days: 90, note: "A14d Pune gyms", state: "unused", used: null });
    const owner = await makeOwner();
    const gym = await makeGym(owner);
    // Typed in small letters with a space, as it is read out.
    const res = await startTrial(owner, gym, ` ${code.toLowerCase().replace("-", " ")}`);
    expect(res.statusCode, res.body).toBe(200);
    expect(await lastDayOf(gym)).toBe(dayIn("America/Chicago", 90));
    await trainsThere(owner, gym);
    expect(await scansOf(owner)).toMatchObject({ window: "trial", limit: 5 });
    expect(await listed(code)).toMatchObject({ code: null, state: "used", used: { business: gym.name } });
    expect((await codeRow(code)).code_locked).toBeNull();
    // The same press again: the state it asked for holds, and nothing is given twice.
    expect((await startTrial(owner, gym, code)).json<{ outcome: string }>().outcome).toBe("already_subscribed");
    expect((await plansOf(gym)).length).toBe(1);
    expect(said(await asAdmin({ method: "POST", url: `/v1/admin/trial-codes/${(await codeRow(code)).id}/cancel` }))).toEqual({
      status: 409,
      error: "code_used",
      message: `This code was used already by ${gym.name}, so it can't be cancelled.`,
    });
  });

  it("where a code for a longer first free trial does not work: said why, nothing started, the code kept", SLOW, async () => {
    const { owner, gym } = await onTrial();
    const code = await oneCode();
    // On its free trial already, started without the code.
    expect(said(await startTrial(owner, gym, code))).toMatchObject({
      status: 409,
      error: "trial_already_running",
      message: "This gym's free trial has already started, so the code wasn't used. Write to us if it should give you more days.",
    });
    // Its free trial over, and the owner's second business: neither is a first one.
    await end(gym);
    const second = await makeGym(owner);
    for (const at of [gym, second]) {
      expect(said(await startTrial(owner, at, code))).toMatchObject({
        status: 409,
        error: "trial_code_first_only",
        message: "That code is for a first free trial, and this gym's owner has already had one. Choose a plan, or write to us.",
      });
    }
    // Handed to a new owner who never had a trial: the business itself has.
    const next = await makeOwner();
    await sql`UPDATE gyms SET owner_user_id = ${next.userId} WHERE id = ${gym.id}`;
    await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${gym.id}, ${next.userId}, 'owner') ON CONFLICT DO NOTHING`;
    await sql`UPDATE gym_staff SET privileges = (SELECT privileges FROM gym_staff WHERE gym_id = ${gym.id} AND user_id = ${owner.userId}) WHERE gym_id = ${gym.id} AND user_id = ${next.userId}`;
    expect(said(await startTrial(next, gym, code)).message).toBe("That code is for a first free trial, and this gym has already had one. Choose a plan, or write to us.");
    expect((await plansOf(second)).length).toBe(0);
    expect((await codeRow(code)).used_at).toBeNull();
    // Not the owner's address to confirm it with: asked for that first.
    const unproved = await makeOwner();
    await sql`DELETE FROM one_time_tokens WHERE user_id = ${unproved.userId}`;
    expect(said(await startTrial(unproved, await makeGym(unproved), code)).error).toBe("email_not_confirmed");
    // On a computer that had a free trial, a new owner's code works: Kd gave it by hand.
    const elsewhere = await makeOwner();
    const theirs = await makeGym(elsewhere);
    const mark = "ab".repeat(32);
    await sql`UPDATE subscriptions SET trial_device_hash = ${sha256Hex(mark)} WHERE owner_id = ${gym.id}`;
    const press = (body: object) =>
      must().inject({
        method: "POST",
        url: `/v1/orgs/${theirs.id}/trial`,
        remoteAddress: "10.41.9.9",
        headers: { "content-type": "application/json" },
        cookies: { accessToken: elsewhere.access, trial_mark: mark },
        payload: JSON.stringify(body),
      });
    expect(said(await press({})).error).toBe("trial_used_on_device");
    expect((await press({ code })).statusCode).toBe(200);
    expect(await lastDayOf(theirs)).toBe(dayIn("America/Chicago", 60));
  });

  it("a code cancelled, out of date, made up, or another owner's second-trial code starts nothing, not even the usual free trial", SLOW, async () => {
    const owner = await makeOwner();
    const gym = await makeGym(owner);
    const cancelled = await oneCode();
    const cancel = async () => asAdmin({ method: "POST", url: `/v1/admin/trial-codes/${(await codeRow(cancelled)).id}/cancel` });
    expect((await cancel()).json<{ code: { state: string; code: string | null } }>().code).toMatchObject({ state: "cancelled", code: null });
    expect((await codeRow(cancelled)).code_locked).toBeNull();
    expect((await cancel()).statusCode).toBe(200); // pressed twice
    const late = await oneCode();
    await sql`UPDATE second_trial_codes SET created_at = now() - interval '9 days', expires_at = now() - interval '1 second' WHERE code_hash = ${hashOf(late)}`;
    expect(await listed(late)).toMatchObject({ state: "too_late", code: null });
    const someone = await makeOwner();
    const theirs = adminSecondTrialResponseSchema.parse(
      (await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body: { pressId: randomUUID(), email: someone.email, note: "A14d" } })).json(),
    ).code;
    for (const typed of [cancelled, late, theirs, "ABCDE-FGHJK", "hello"]) {
      const res = await startTrial(owner, gym, typed);
      expect({ typed, ...said(res) }).toMatchObject({ typed, status: 409, error: "trial_code_not_valid" });
    }
    expect(await plansOf(gym)).toEqual([]);
    expect((await asAdmin({ method: "POST", url: `/v1/admin/trial-codes/${randomUUID()}/cancel` })).statusCode).toBe(404);
  });

  it("the second-trial code made on the page: for that owner alone, once, by any spelling of the address, which is not kept", SLOW, async () => {
    const { owner, gym } = await onTrial();
    await end(gym);
    const pressId = randomUUID();
    const body = { pressId, email: ` ${owner.email.toUpperCase()} `, note: "A14d second" };
    const res = await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body });
    const made = adminSecondTrialResponseSchema.parse(res.json());
    expect(made.hasAccount).toBe(true);
    expect(Math.round((Date.parse(made.usableUntil) - Date.now()) / DAY)).toBe(14);
    // The same press sent twice, as after a lost answer: the same code, not a second one.
    expect((await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body })).json()).toEqual(made);
    expect(await listed(made.code)).toMatchObject({ code: made.code, days: null, note: "A14d second", state: "unused" });
    const kept = await sql<{ whole: string }[]>`SELECT c::text AS whole FROM second_trial_codes c WHERE batch_id = ${pressId}`;
    expect(kept.length).toBe(1);
    expect(kept[0]?.whole.toLowerCase()).not.toContain(owner.email.toLowerCase());
    expect(kept[0]?.whole).not.toContain(made.code.replace("-", ""));

    const stranger = await onTrial();
    await end(stranger.gym);
    expect(said(await startTrial(stranger.owner, stranger.gym, made.code)).error).toBe("trial_code_not_valid");
    expect((await startTrial(owner, gym, made.code)).statusCode).toBe(200);
    expect(await lastDayOf(gym)).toBe(dayIn("America/Chicago", 15));
    expect(await listed(made.code)).toMatchObject({ code: null, days: null, state: "used", used: { business: gym.name } });
    // That press once more, with the code used: none is made in its place.
    expect(said(await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body }))).toMatchObject({ status: 409, error: "codes_already_made" });
    expect((await sql`SELECT 1 FROM second_trial_codes WHERE batch_id = ${pressId}`).length).toBe(1);
    const nobody = await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body: { pressId: randomUUID(), email: `${PREFIX}nobody@example.com`, note: "A14d" } });
    expect(adminSecondTrialResponseSchema.parse(nobody.json()).hasAccount).toBe(false);
    expect((await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body: { pressId: randomUUID(), email: "raj", note: "" } })).statusCode).toBe(400);
  });

  it("WORST THING: a copy of the database gives no unused code up: nothing kept of one says any of its letters, or can be tried against", SLOW, async () => {
    const long = (await oneCode()).replace("-", "");
    const second = adminSecondTrialResponseSchema.parse(
      (await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body: { pressId: randomUUID(), email: `${PREFIX}copy@example.com`, note: "A14d" } })).json(),
    ).code.replace("-", "");
    for (const code of [long, second]) {
      const [row] = await sql<Record<string, unknown>[]>`SELECT * FROM second_trial_codes WHERE code_hash = ${hashOf(code)}`;
      if (row === undefined) throw new Error("no such code");
      expect(row["first_letters"]).toBeNull();
      // Whoever holds the copy and guesses the code itself cannot tell from the row that it is right.
      const kept = JSON.stringify(row);
      for (const algorithm of ["sha256", "sha1", "md5", "sha512"]) {
        for (const guess of [code, `${code.slice(0, 5)}-${code.slice(5)}`, code.toLowerCase()]) {
          for (const as of ["hex", "base64", "base64url"] as const) expect(kept).not.toContain(createHash(algorithm).update(guess).digest(as));
        }
      }
      expect(kept).not.toContain(code.slice(0, 3) + code.slice(3, 5));
    }
    // Used, it opens nothing any more, and its first letters are how Kd knows it again.
    const owner = await makeOwner();
    const gym = await makeGym(owner);
    expect((await startTrial(owner, gym, long)).statusCode).toBe(200);
    expect(await listed(long)).toMatchObject({ state: "used", code: null, firstLetters: long.slice(0, 3) });
  });

  it("the server's secret changed: a code from before says it no longer works, and does not", SLOW, async () => {
    const secret = "another-secret-0123456789-abcdefgh"; // dummy test value, gitleaks:allow
    const code = await oneCode();
    const { id } = await codeRow(code);
    const plain = code.replace("-", "");
    const hash = trialCodeHasher(secret)(plain);
    await sql`UPDATE second_trial_codes SET code_hash = ${hash}, code_locked = ${createCodeBox(secret).lock(plain, hash)} WHERE id = ${id}`;
    const { codes } = adminCodesResponseSchema.parse((await asAdmin({ url: "/v1/admin/trial-codes" })).json());
    expect(codes.find((c) => c.id === id)).toMatchObject({ state: "lost", code: null, firstLetters: null });
    const owner = await makeOwner();
    const gym = await makeGym(owner);
    expect(said(await startTrial(owner, gym, code)).error).toBe("trial_code_not_valid");
    expect(await plansOf(gym)).toEqual([]);
  });

  it("a last day is that day on every clock, also where midnight comes twice that night", SLOW, async () => {
    for (const zone of ["Atlantic/Azores", "America/Havana", "Europe/London"]) {
      // Its next night on which the clocks go back at one o'clock to midnight; in London they never do, so any day.
      const [night] = await sql<{ day: string }[]>`
        SELECT d.day::text AS day FROM (SELECT current_date + n AS day FROM generate_series(2, 364) n) d
        WHERE ${zone} = 'Europe/London' OR (((d.day + 1)::timestamp AT TIME ZONE ${zone} - interval '1 second') AT TIME ZONE ${zone})::date > d.day
        ORDER BY d.day LIMIT 1`;
      const day = night?.day ?? "";
      const { gym } = await onTrial();
      await sql`UPDATE gyms SET timezone = ${zone} WHERE id = ${gym.id}`;
      const res = await setDay(gym, day, await lastDayOf(gym));
      expect({ zone, status: res.statusCode, body: res.statusCode === 200 ? "" : res.body }).toEqual({ zone, status: 200, body: "" });
      expect({ zone, day: await lastDayOf(gym) }).toEqual({ zone, day });
      const [end] = await sql<{ clock: string }[]>`
        SELECT to_char(trial_ends_at AT TIME ZONE ${zone}, 'YYYY-MM-DD HH24:MI:SS') AS clock FROM subscriptions WHERE owner_id = ${gym.id} AND status = 'trialing'`;
      expect({ zone, clock: end?.clock }).toEqual({ zone, clock: `${day} 23:59:59` });
      // Sent again, it finds the day set.
      expect((await setDay(gym, day, day)).statusCode).toBe(200);
      const codes = await makeCodes({ zone, lastDay: day });
      const until = adminMakeCodesResponseSchema.parse(codes.json()).usableUntil;
      expect({ zone, day: dayInTz(new Date(until), zone) }).toEqual({ zone, day });
    }
  });

  it("making codes: as many as asked, never in the database as they are; a press sent twice makes them once and answers the same; a slip is refused", SLOW, async () => {
    const pressId = randomUUID();
    const res = await makeCodes({ pressId, count: 50, days: 365, note: "A14d fifty" });
    const { codes, usableUntil } = adminMakeCodesResponseSchema.parse(res.json());
    expect(new Set(codes).size).toBe(50);
    // To the end of the last day on Kd's own clock (Asia/Calcutta is Asia/Kolkata by its old name).
    expect(new Date(usableUntil).toISOString()).toBe(`${dayIn("Asia/Kolkata", 30)}T18:29:59.000Z`);
    const kept = await sql<{ whole: string }[]>`SELECT c::text AS whole FROM second_trial_codes c WHERE batch_id = ${pressId}`;
    expect(kept.length).toBe(50);
    const all = kept.map((k) => k.whole).join(" ");
    for (const code of codes) expect(all).not.toContain(code.replace("-", ""));
    // Again, one after the other and two at once.
    expect(adminMakeCodesResponseSchema.parse((await makeCodes({ pressId, count: 50, days: 365, note: "A14d fifty" })).json())).toEqual({ codes, usableUntil });
    const twice = randomUUID();
    const [one, two] = await Promise.all([makeCodes({ pressId: twice, count: 7 }), makeCodes({ pressId: twice, count: 7 })]);
    expect(adminMakeCodesResponseSchema.parse(one.json()).codes).toEqual(adminMakeCodesResponseSchema.parse(two.json()).codes);
    expect((await sql`SELECT 1 FROM second_trial_codes WHERE batch_id = ${twice}`).length).toBe(7);
    // The list, 50 at a time, newest first, every code once.
    const first = adminCodesResponseSchema.parse((await asAdmin({ url: "/v1/admin/trial-codes" })).json());
    expect(first.codes.length).toBe(50);
    const next = adminCodesResponseSchema.parse((await asAdmin({ url: `/v1/admin/trial-codes?after=${first.next ?? ""}` })).json());
    expect(next.codes.length).toBeGreaterThanOrEqual(7);
    expect([...first.codes, ...next.codes].map((c) => c.code)).toEqual(expect.arrayContaining(codes));
    const ids = [...first.codes, ...next.codes].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);

    // Only this file's, by their notes: others make codes of their own meanwhile.
    const none = async () => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM second_trial_codes WHERE note LIKE 'A14d%' OR note LIKE 'xxx%'`)[0]?.n;
    const before = await none();
    for (const over of [{ days: 15 }, { days: 366 }, { days: 30.5 }, { count: 0 }, { count: 51 }, { note: "x".repeat(101) }, { pressId: "x" }, { zone: "" }, { lastDay: "2027-13-01" }]) {
      expect({ over, status: (await makeCodes(over)).statusCode }).toEqual({ over, status: 400 });
    }
    for (const lastDay of [dayIn("Asia/Kolkata", -1), dayIn("Asia/Kolkata", 366)]) expect(said(await makeCodes({ lastDay }))).toMatchObject({ status: 409, error: "day_not_allowed" });
    expect(await none()).toBe(before);
  });

  it("each kind: the filter, the counts and the row say one thing, business by business", SLOW, async () => {
    const soon = new Date(Date.now() + 20 * DAY);
    const day = dayInTz(soon, "America/Chicago");
    const closed = await onTrial({ name: "A14d Kind closed" });
    await sql`UPDATE gyms SET status = 'archived', archived_at = now() WHERE id = ${closed.gym.id}`;
    const ended = { status: "expired", ended_at: new Date(Date.now() - 3 * DAY) };
    const endedDay = dayIn("America/Chicago", -3);
    // A payment set aside beside a running trial, and beside none: never the business's plan.
    const aside = { provider_ref: "a14d_k_aside", status: "expired", ended_at: new Date(), cancel_reason: "too_many_members" };
    const besideAside = await onTrial({ name: "A14d Kind trial with a payment set aside" });
    await addPlan(besideAside.gym, aside);
    const cases: { gym: Gym; plan: AdminBusiness["plan"]; give: AdminBusiness["give"] }[] = [
      // Closed (14b), it is still said where its plan stands, and nothing is given to it.
      { gym: closed.gym, plan: { kind: "trial", lastDay: dayIn("America/Chicago", 15) }, give: null },
      { gym: besideAside.gym, plan: { kind: "trial", lastDay: dayIn("America/Chicago", 15) }, give: "days" },
      { gym: await withPlan({ provider: "pilot" }, "A14d Kind given by hand"), plan: { kind: "trial", lastDay: null }, give: null },
      { gym: await withPlan({ provider_ref: "a14d_k1", current_period_end: soon }, "A14d Kind paying"), plan: { kind: "paying", state: "renews", on: day }, give: null },
      { gym: await withPlan({ provider_ref: "a14d_k2", cancel_at_period_end: true, current_period_end: soon }, "A14d Kind paying to its end"), plan: { kind: "paying", state: "ends", on: day }, give: null },
      { gym: await withPlan({ provider: "razorpay", provider_ref: "a14d_k3", status: "past_due", past_due_since: new Date(), current_period_end: soon }, "A14d Kind failed"), plan: { kind: "paying", state: "failed", on: day }, give: null },
      { gym: await withPlan({ provider_ref: "a14d_k4", status: "trialing", trial_ends_at: soon, current_period_end: soon }, "A14d Kind first payment to come"), plan: { kind: "paying", state: "starts", on: day }, give: null },
      { gym: await withPlan({ provider_ref: "a14d_k5", sandbox: true, current_period_end: soon }, "A14d Kind test"), plan: { kind: "test", state: "renews", on: day }, give: null },
      { gym: await withPlan({ provider: "none", trial_ends_at: ended.ended_at, ...ended }, "A14d Kind ended"), plan: { kind: "ended", on: endedDay, paid: "never" }, give: "again" },
      { gym: await withPlan({ provider_ref: "a14d_k6", paid_at: new Date(Date.now() - 60 * DAY), ...ended }, "A14d Kind paid before"), plan: { kind: "ended", on: endedDay, paid: "before" }, give: null },
      { gym: await withPlan({ provider_ref: "a14d_k7", paid_at: new Date(Date.now() - 60 * DAY), cancel_reason: "grace_expired", ...ended }, "A14d Kind owes"), plan: { kind: "ended", on: endedDay, paid: "owes" }, give: null },
      // Only ever paid in test mode, which took no money.
      { gym: await withPlan({ provider_ref: "a14d_k8", paid_at: new Date(Date.now() - 60 * DAY), sandbox: true, ...ended }, "A14d Kind test ended"), plan: { kind: "ended", on: endedDay, paid: "never" }, give: "again" },
      { gym: await withPlan({ ...aside, provider_ref: "a14d_k9" }, "A14d Kind none"), plan: { kind: "none" }, give: null },
    ];
    const rows = await list(encodeURIComponent(" Kind"));
    for (const c of cases) {
      const row = rows.find((r) => r.id === c.gym.id);
      expect({ name: c.gym.name, plan: row?.plan, give: row?.give }).toEqual({ name: c.gym.name, plan: c.plan, give: c.give });
    }
    expect(rows.length).toBe(cases.length);
    for (const kind of ["trial", "paying", "test", "ended", "none", "closed"] as const) {
      const filtered = await list(`${encodeURIComponent(" Kind")}&plan=${kind}`);
      expect({ kind, ids: filtered.map((b) => b.id) }).toEqual({ kind, ids: rows.filter((b) => (b.closure === null ? b.plan.kind : "closed") === kind).map((b) => b.id) });
    }
    expect((await asAdmin({ url: "/v1/admin/businesses?plan=rich" })).statusCode).toBe(400);
    // Each count moves by exactly the business that changed, in one moment of the database that nothing else can move.
    const gym = cases[1]?.gym.id ?? "";
    await sql
      .begin("isolation level repeatable read", async (tx) => {
        const moved = async (change: () => Promise<unknown>) => {
          const [was, is] = [await countBusinesses(tx), (await change(), await countBusinesses(tx))];
          const by: Partial<Record<AdminBusinessKind, number>> = {};
          for (const kind of ["trial", "paying", "test", "ended", "none", "closed"] as const) if (was.get(kind) !== is.get(kind)) by[kind] = (is.get(kind) ?? 0) - (was.get(kind) ?? 0);
          return by;
        };
        expect(await moved(() => tx`UPDATE subscriptions SET provider = 'paddle' WHERE owner_id = ${gym} AND status = 'trialing'`)).toEqual({ trial: -1, paying: 1 });
        expect(await moved(() => tx`UPDATE subscriptions SET sandbox = true WHERE owner_id = ${gym} AND status = 'trialing'`)).toEqual({ paying: -1, test: 1 });
        expect(await moved(() => tx`UPDATE subscriptions SET status = 'expired' WHERE owner_id = ${gym}`)).toEqual({ test: -1, ended: 1 });
        expect(await moved(() => tx`UPDATE gyms SET status = 'archived', archived_at = now() WHERE id = ${gym}`)).toEqual({ ended: -1, closed: 1 });
        throw new Rollback();
      })
      .catch((err: unknown) => {
        if (!(err instanceof Rollback)) throw err;
      });
    const summary = await summaryNow();
    expect(summary.trial + summary.paying + summary.test + summary.ended + summary.none + summary.closed).toBe(summary.everyone);
    expect(summary.everyone).toBeGreaterThanOrEqual(cases.length);
  });

  it("a press sent again with something else asked is never answered with the first one's codes, and makes none", SLOW, async () => {
    const [asha, ben] = [await onTrial(), await onTrial()];
    const second = (pressId: string, email: string, note = "A14d") => asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body: { pressId, email, note } });
    const madeBy = async (pressId: string) => (await sql`SELECT 1 FROM second_trial_codes WHERE batch_id = ${pressId}`).length;
    const already = { status: 409, error: "codes_already_made" };
    const first = randomUUID();
    const code = adminSecondTrialResponseSchema.parse((await second(first, asha.owner.email)).json()).code;
    expect(said(await second(first, ben.owner.email))).toMatchObject(already);
    expect(said(await second(first, asha.owner.email, "A14d another note"))).toMatchObject(already);
    // The other kind of code, by that press.
    expect(said(await makeCodes({ pressId: first }))).toMatchObject(already);
    // As it was asked, however the address is spelled: the same code.
    expect(adminSecondTrialResponseSchema.parse((await second(first, asha.owner.email.toUpperCase())).json()).code).toBe(code);
    expect(await madeBy(first)).toBe(1);

    const longer = randomUUID();
    const asked = { pressId: longer, days: 30, count: 2 };
    const { codes } = adminMakeCodesResponseSchema.parse((await makeCodes(asked)).json());
    for (const changed of [{ days: 365 }, { count: 1 }, { count: 3 }, { note: "A14d another" }, { lastDay: dayIn("Asia/Kolkata", 31) }]) {
      expect({ changed, ...said(await makeCodes({ ...asked, ...changed })) }).toMatchObject({ changed, ...already });
    }
    expect(said(await second(longer, ben.owner.email))).toMatchObject(already);
    expect(adminMakeCodesResponseSchema.parse((await makeCodes(asked)).json()).codes).toEqual(codes);
    expect(await madeBy(longer)).toBe(2);
    // Two different things asked by one press at the same instant: one is made.
    const both = randomUUID();
    const pair = await Promise.all([makeCodes({ pressId: both, count: 5 }), makeCodes({ pressId: both, count: 9 })]);
    expect(pair.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect([5, 9]).toContain(await madeBy(both));
  });

  it("Kd's press on a closed business, on one whose trial ended while the page still showed it, and beside the night's run: nothing is given", SLOW, async () => {
    const to = dayIn("America/Chicago", 40);
    const closed = await onTrial();
    const seen = await lastDayOf(closed.gym);
    await sql`UPDATE gyms SET status = 'archived', archived_at = now() WHERE id = ${closed.gym.id}`;
    // The trial's row says running still: only the business is closed.
    const whole = await plansOf(closed.gym);
    for (const claimed of [seen, null]) expect(said(await setDay(closed.gym, to, claimed))).toMatchObject({ status: 409, error: "business_closed" });
    expect(await plansOf(closed.gym)).toEqual(whole);

    const ended = await onTrial();
    await end(ended.gym);
    const over = await plansOf(ended.gym);
    expect(said(await setDay(ended.gym, to, seen))).toMatchObject({ status: 409, error: "trial_changed" });
    expect(await plansOf(ended.gym)).toEqual(over);

    // The night's run has ended the trial and not yet finished when Kd presses: his press waits for it, and finds it ended.
    const beside = await onTrial();
    const was = await lastDayOf(beside.gym);
    let pressed: ReturnType<typeof setDay> | undefined;
    await sql.begin(async (tx) => {
      await tx`UPDATE subscriptions SET status = 'expired', ended_at = now() WHERE owner_id = ${beside.gym.id}`;
      pressed = setDay(beside.gym, to, was);
      // Long enough for the press to reach the row the run holds: it cannot answer before the run is done.
      const early = await Promise.race([pressed.then(() => "answered"), new Promise((r) => setTimeout(() => { r("waiting"); }, 700))]);
      expect(early).toBe("waiting");
    });
    if (pressed === undefined) throw new Error("not pressed");
    expect(said(await pressed)).toMatchObject({ status: 409, error: "trial_changed" });
    expect((await plansOf(beside.gym)).map((r) => [r["status"], r["trial_given_at"]])).toEqual([["expired", null]]);
  });

  it("an ended free trial names its own last day, not the morning the night's run ended it", SLOW, async () => {
    const { gym } = await onTrial();
    const lastDay = dayIn("America/Chicago", -4);
    // 04:00 UTC the day after next, as the run comes.
    await sql`
      UPDATE subscriptions SET status = 'expired', trial_ends_at = ((${lastDay}::date + 1)::timestamp AT TIME ZONE 'America/Chicago') - interval '1 second',
             ended_at = ((${lastDay}::date + 2)::timestamp AT TIME ZONE 'UTC') + interval '4 hours'
      WHERE owner_id = ${gym.id}`;
    expect((await rowOf(gym)).plan).toEqual({ kind: "ended", on: lastDay, paid: "never" });
  });

  it("a note naming somebody goes with their account, on either kind of code; another business's note stays", SLOW, async () => {
    const asha = await makeOwner("Asha");
    const other = await makeOwner();
    const theirs: string[] = [];
    for (const owner of [asha, other]) {
      const code = await oneCode({ note: `A14d for ${owner.email}` });
      expect((await startTrial(owner, await makeGym(owner), code)).statusCode).toBe(200);
      theirs.push(code);
    }
    const [hers, his] = theirs;
    if (hers === undefined || his === undefined) throw new Error("no codes");
    await sql.begin((tx) => deleteAddressKeyedRows(tx, asha.userId));
    expect(await listed(hers)).toMatchObject({ note: "", state: "used" });
    expect(await listed(his)).toMatchObject({ note: `A14d for ${other.email}` });
    // Cleaned up by its note no more, so by its own row.
    await sql`UPDATE second_trial_codes SET note = 'A14d' WHERE code_hash = ${hashOf(hers)}`;
  });

  it("a null character, which the database cannot keep, is refused and never an error of the server's", SLOW, async () => {
    for (const path of ["businesses?search=a%00b", "people?search=a%00b", "websites?q=a%00b"]) expect({ path, status: (await asAdmin({ url: `/v1/admin/${path}` })).statusCode }).toEqual({ path, status: 400 });
    expect((await makeCodes({ note: "A14d \u0000" })).statusCode).toBe(400);
    expect((await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body: { pressId: randomUUID(), email: "raj@example.com", note: "a\u0000" } })).statusCode).toBe(400);
  });

  it("how many codes are not used: up by those made, down by one used, cancelled or out of date", SLOW, async () => {
    const codes = adminMakeCodesResponseSchema.parse((await makeCodes({ count: 4 })).json()).codes;
    const [used, cancelled, late] = codes;
    if (used === undefined || cancelled === undefined || late === undefined) throw new Error("no codes");
    /** How many of these four the page's count has. */
    const counted = () =>
      inOneMoment(sql, async (tx) => {
        const is = await countUnused(tx, new Date());
        await tx`DELETE FROM second_trial_codes WHERE code_hash = ANY(${codes.map(hashOf)}::text[])`;
        return is - (await countUnused(tx, new Date()));
      });
    expect(await counted()).toBe(4);
    expect((await summaryNow()).codesUnused).toBeGreaterThanOrEqual(4);
    const owner = await makeOwner();
    await startTrial(owner, await makeGym(owner), used);
    await asAdmin({ method: "POST", url: `/v1/admin/trial-codes/${(await codeRow(cancelled)).id}/cancel` });
    await sql`UPDATE second_trial_codes SET created_at = now() - interval '9 days', expires_at = now() - interval '1 second' WHERE code_hash = ${hashOf(late)}`;
    expect(await counted()).toBe(1);
  });

  it("the row: the owner, the members in its app, and its own today; found by its name, its city, its owner's name or email", SLOW, async () => {
    const { owner, gym } = await onTrial({ name: "A14d 100% Iron_Temple", city: "A14d Townsville", timezone: "Pacific/Auckland" });
    const member = await makeOwner("Member");
    const left = await makeOwner("Left");
    await sql`INSERT INTO gym_members (gym_id, user_id, removed_at) VALUES (${gym.id}, ${member.userId}, NULL), (${gym.id}, ${left.userId}, now())`;
    const inApp = (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_members WHERE gym_id = ${gym.id} AND removed_at IS NULL`)[0]?.n;
    const row = await rowOf(gym);
    expect(row).toMatchObject({ name: gym.name, city: "A14d Townsville", ownerName: "A14d Owner", ownerEmail: owner.email, members: inApp, today: dayIn("Pacific/Auckland", 0) });
    const find = async (text: string) =>
      listedIn(await asAdmin({ url: `/v1/admin/businesses?search=${encodeURIComponent(text)}` })).map((b) => b.id);
    for (const text of ["100% iron_temple", "a14d townsville", owner.email.toUpperCase()]) expect({ text, found: await find(text) }).toEqual({ text, found: [gym.id] });
    expect(await find("A14d Owner")).toContain(gym.id);
    // The signs are themselves, never "anything".
    expect(await find("A14d 100_ Iron%Temple")).toEqual([]);
    // Its owner's account deleted: the business is still there, with nobody named.
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${owner.userId}`;
    expect(await rowOf(gym)).toMatchObject({ ownerName: null, ownerEmail: null });
  });

  it("grouped by owner: each once, with all they own counted; no owner in two places however the pages fall; a business never under another owner", SLOW, async () => {
    const answer = async (query: string) => adminBusinessesResponseSchema.parse((await asAdmin({ url: `/v1/admin/businesses?${query}` })).json());
    const many = await makeOwner("Many");
    const few = await makeOwner("Few");
    const theirs: Gym[] = [];
    // Seven of one owner's, with another owner's between them.
    for (let i = 0; i < 7; i++) {
      if (i === 4) later += 61 * 60 * 1000; // five businesses an hour to an account
      theirs.push(await makeGym(many, { name: `A14d Many ${String(i)}` }));
      if (i === 3) await makeGym(few, { name: "A14d Between" });
    }
    await addPlan(theirs[1] as Gym, { provider_ref: "a14d_many_paying", current_period_end: new Date(Date.now() + 20 * DAY) });
    const byEmail = await answer(`search=${encodeURIComponent(many.email)}`);
    expect(byEmail.owners).toHaveLength(1);
    expect(byEmail.owners[0]).toMatchObject({ id: many.userId, name: "A14d Many", email: many.email, blocked: false, total: 7 });
    expect(byEmail.owners[0]?.joinedAt).not.toBeNull();
    // The newest five come with the list; asked for alone, all seven do, whatever else is asked.
    const newest = [...theirs].reverse().map((g) => g.id);
    expect(byEmail.owners[0]?.businesses.map((b) => b.id)).toEqual(newest.slice(0, 5));
    expect((await answer(`owner=${many.userId}&plan=paying`)).owners[0]?.businesses.map((b) => b.id)).toEqual(newest);
    // A filter or a business's own name finds only that one, and still says how many they own.
    for (const query of ["search=A14d%20Many%201", `search=${encodeURIComponent(many.email)}&plan=paying`]) {
      const one = (await answer(query)).owners;
      expect({ query, owners: one.map((o) => ({ id: o.id, total: o.total, found: o.businesses.map((b) => b.id) })) }).toEqual({ query, owners: [{ id: many.userId, total: 7, found: [theirs[1]?.id] }] });
    }
    // Every owner's page after page: none twice, none missed, and each business under the person who owns it.
    const owners: { id: string; found: string[] }[] = [];
    let after = "";
    for (let page = 0; page < 40; page++) {
      const { owners: here, next } = await answer(`search=a14d${after === "" ? "" : `&after=${after}`}`);
      owners.push(...here.map((o) => ({ id: o.id, found: o.businesses.map((b) => b.id) })));
      if (next === null) break;
      after = next;
    }
    expect(new Set(owners.map((o) => o.id)).size).toBe(owners.length);
    const truth = await sql<{ id: string; owner_user_id: string }[]>`SELECT g.id, g.owner_user_id FROM gyms g JOIN users u ON u.id = g.owner_user_id WHERE u.email LIKE ${`${PREFIX}%`}`;
    expect(new Set(owners.map((o) => o.id))).toEqual(new Set(truth.map((t) => t.owner_user_id)));
    const ownerOf = new Map(truth.map((t) => [t.id, t.owner_user_id]));
    for (const o of owners) for (const id of o.found) expect(ownerOf.get(id)).toBe(o.id);
    // The one whose newest business is newest comes first.
    expect(owners[0]?.id).toBe(many.userId);
    expect(owners[1]?.id).toBe(few.userId);
    // Blocked, and an owner whose account is gone.
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${few.userId}`;
    expect((await answer(`owner=${few.userId}`)).owners[0]).toMatchObject({ blocked: true, total: 1 });
    await sql`UPDATE users SET status = 'deleted', blocked_at = NULL WHERE id = ${few.userId}`;
    expect((await answer(`owner=${few.userId}`)).owners[0]).toMatchObject({ name: null, email: null, joinedAt: null, blocked: false, total: 1 });
    expect((await answer(`owner=${randomUUID()}`)).owners).toEqual([]);
    expect((await asAdmin({ url: "/v1/admin/businesses?owner=me" })).statusCode).toBe(400);
  });

  it("What you did: each change with its business, its days, and what a code was for", SLOW, async () => {
    await sql`DELETE FROM audit_log WHERE actor_user_id = ${admin.userId}`;
    const { gym } = await onTrial();
    const from = await lastDayOf(gym);
    const to = dayIn("America/Chicago", 33);
    await setDay(gym, to, from);
    await end(gym);
    await setDay(gym, to, null);
    const code = await oneCode({ count: 3, days: 45, note: "A14d fair" });
    await asAdmin({ method: "POST", url: `/v1/admin/trial-codes/${(await codeRow(code)).id}/cancel` });
    await asAdmin({ method: "POST", url: "/v1/admin/trial-codes/second", body: { pressId: randomUUID(), email: "a14d-raj@example.com", note: "A14d Raj" } });
    const { changes } = adminChangesResponseSchema.parse((await asAdmin({ url: "/v1/admin/changes" })).json());
    expect(changes.map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== "id" && k !== "at")))).toEqual([
      { kind: "codes_made", count: 1, days: null, note: "A14d Raj" },
      { kind: "code_cancelled", firstLetters: code.slice(0, 3), note: "A14d fair" },
      { kind: "codes_made", count: 3, days: 45, note: "A14d fair" },
      { kind: "trial_again", business: gym.name, to },
      { kind: "trial_day", business: gym.name, from, to },
    ]);
  });
});
