// Kd closes a business and opens it again, and the "have a look" warnings (ROADMAP Stage 2 item 14b; Kd, 2026-12-30) against the
// local Postgres, with pretend Paddle and Razorpay.
//
// THE WORST THING THIS JOB COULD DO: a business Kd did not choose is closed, a member loses something of their own, or a closed
// business goes on being charged. The first tests are those.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import {
  BUSINESS_CLOSED_MESSAGE,
  adminBusinessesResponseSchema,
  adminBusinessesSummarySchema,
  adminChangesResponseSchema,
  adminCloseResponseSchema,
  adminLooksResponseSchema,
  adminOpenResponseSchema,
  adminPeopleResponseSchema,
  myOrgsResponseSchema,
  orgClosureResponseSchema,
  type AdminBusiness,
  type AdminCloseResponse,
  type AdminOpenResponse,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";
import type { EmailMessage } from "../src/email/resend.js";
import { createMemoryRedis } from "../src/redis.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import { countBusinesses } from "../src/modules/admin/businessesRepo.js";
import { carryOnPlans, stopClosedPlans } from "../src/modules/billing/closure.js";
import * as closureRepo from "../src/modules/billing/closureRepo.js";
import { claimPlanEndReminders } from "../src/modules/billing/repo.js";
import { CANCEL_LEAD_MS, applyPaddleSubscription, applyRazorpaySubscription, decideRazorpaySizes, sendDueRazorpayCancels, type BillingDeps } from "../src/modules/billing/service.js";
import { goneForGoodEmail } from "../src/modules/orgs/goneForGood/emails.js";
import { gymHasLivePlan, lockOrgRow } from "../src/modules/orgs/repo.js";
import { hasNewClue, keepTrialLooks } from "../src/modules/orgs/trialLook/keep.js";
import { ORGS_TRIAL_LOOKS_JOB, TRIAL_LOOKS_PATTERN, scheduleTrialLooks } from "../src/modules/orgs/trialLook/schedule.js";
import { getLiveGymId as geoGymId } from "../src/modules/geo/repo.js";
import { liveGymsOf } from "../src/modules/nutrition/gymMealPlanAudienceRepo.js";
import { getLiveGymId as scanGymId } from "../src/modules/nutrition/repo.js";
import { deleteAddressKeyedRows } from "../src/modules/privacy/repo.js";
import { liveTokens } from "../src/modules/push/repo.js";
import { memberOfPayingBusiness } from "../src/modules/scanPacks/repo.js";
import { businessesGiving } from "../src/modules/subscription/repo.js";
import { AGREED_TERMS } from "./agreedTerms.js";
import { BILLING_LOCK_WAIT_MS, holdBillingSuiteLock } from "./billingSuiteLock.js";
import { FakePaddle } from "./fakePaddle.js";
import { FakeRazorpay } from "./fakeRazorpay.js";
import { blockedBy, connectionId } from "./heldLock.js";
import { inOneMoment } from "./oneMoment.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "admin-closures-test-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "fatal",
  // Built at run time so no key-shaped text is in the repository.
  PADDLE_ENV: "sandbox",
  PADDLE_API_KEY: ["pdl", "sdbx", "apikey", "01" + "k".repeat(24), "AdminClosuresPaddleKey", "Xyz"].join("_"),
  PADDLE_CLIENT_TOKEN: ["test", "6".repeat(27)].join("_"),
  RAZORPAY_KEY_ID: ["rzp", "test", "A14bClosures12"].join("_"),
  RAZORPAY_KEY_SECRET: "C".repeat(24),
};
const PREFIX = "a14b-";
const DAY = 24 * 60 * 60 * 1000;
const SLOW = { timeout: 90_000 };
const PRICE = "pri_" + "w".repeat(26);
const PADDLE_PLAN = "zz_a14b_paddle";
const RAZORPAY_PLAN = "zz_a14b_razorpay";
const RAZORPAY_SMALL = "zz_a14b_razor_small";

type App = Awaited<ReturnType<typeof buildApp>>;
type Person = { userId: string; email: string; name: string; access: string };
type Gym = { id: string; name: string; slug: string };

/** Every address the server has, from its own list of them: a line's depth is how far it is drawn in. */
function addressesOf(app: App): { method: string; url: string }[] {
  const at: string[] = [];
  return app
    .printRoutes({ commonPrefix: false })
    .split("\n")
    .flatMap((line) => {
      const m = /^((?:│   |    )*)(?:├── |└── )(\S*)(?: \(([A-Z, ]+)\))?/.exec(line);
      if (m === null) return [];
      const depth = (m[1] ?? "").length / 4;
      at.length = depth;
      at.push(m[2] ?? "");
      return m[3] === undefined ? [] : m[3].split(", ").map((method) => ({ method, url: at.join("") }));
    });
}

describe("a warning cleared", () => {
  const a = { kind: "address" as const, gymId: "a" };
  const b = { kind: "name_city" as const, gymId: "a" };
  const c = { kind: "address" as const, gymId: "c" };
  it("comes back only for a clue not seen before: another kind, or another business", () => {
    for (const [clues, seen, comesBack] of [
      [[a], [a], false],
      [[a], [a, c], false],
      [[], [a], false],
      [[a, b], [a], true],
      [[c], [a, b], true],
      [[a], [], true],
    ] as const) {
      expect({ clues, seen, comesBack: hasNewClue(clues, seen) }).toEqual({ clues, seen, comesBack });
    }
  });
  it("is worked out once an hour, on its own minute", async () => {
    const asked: unknown[] = [];
    await scheduleTrialLooks({ upsertJobScheduler: ((...args: unknown[]) => (asked.push(args), Promise.resolve())) as never });
    expect(asked).toEqual([[ORGS_TRIAL_LOOKS_JOB, { pattern: TRIAL_LOOKS_PATTERN }, expect.objectContaining({ name: ORGS_TRIAL_LOOKS_JOB })]]);
  });
});

describe("the email before a closed business's list is deleted", () => {
  const words = { to: "a@example.com", notice: "month" as const, gymName: "Iron House", orgType: "gym", timezone: "UTC", countedFrom: new Date(0), deletesAt: new Date(DAY), membersLink: "https://x.example/members", payments: true };
  it("sends nobody to a console that opens for nobody", () => {
    const closed = goneForGoodEmail({ ...words, closed: true });
    expect(closed.text).not.toContain("Download");
    expect(closed.text).not.toContain(words.membersLink);
    expect(closed.text).toContain("KWAZO has closed Iron House");
    expect(goneForGoodEmail({ ...words, closed: false }).text).toContain(words.membersLink);
  });
});

d("close a business and open it again (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 8 });
  // Presses are held to so many a minute: each test starts two minutes after the last on Redis's clock.
  let later = 0;
  const redis = createMemoryRedis(() => Date.now() + later);
  const paddle = new FakePaddle({ [PRICE]: { amount: "2900", currency: "USD" } });
  const razorpay = new FakeRazorpay();
  const RAZORPAY_REF = razorpay.addPlan(290000);
  const SMALL_REF = razorpay.addPlan(100000);
  const billing: BillingDeps = {
    sql,
    redis,
    paddle: { api: paddle, environment: "sandbox", clientToken: baseEnv.PADDLE_CLIENT_TOKEN },
    razorpay: { api: razorpay, keyId: "rzp_test_a14b" },
    log: { info: () => undefined, warn: () => undefined, error: () => undefined },
    now: () => new Date(),
  };
  /** The worker's minute, for this business only: over every business it would reach other test files' plans. */
  const worker = async (gym: Gym) => {
    const stopped = await stopClosedPlans(billing, { gymId: gym.id });
    return { stopped, carried: await carryOnPlans(billing, { gymId: gym.id }) };
  };
  const codesSent: { email: string; code: string }[] = [];
  const sender: EmailSender = {
    sendVerificationEmail: () => Promise.resolve(),
    sendPasswordResetEmail: () => Promise.resolve(),
    sendSignInCodeEmail: (email, code) => {
      codesSent.push({ email, code });
      return Promise.resolve();
    },
  };
  const sent: EmailMessage[] = [];
  /** Addresses whose email the provider refuses, until taken off. */
  const refused = new Set<string>();
  const closedEmailSender = {
    send: (message: EmailMessage) => {
      if (refused.has(message.to)) return Promise.reject(new Error("the provider is down"));
      sent.push(message);
      return Promise.resolve();
    },
  };
  const told = (gym: Gym) => sent.filter((m) => m.subject.includes(gym.name)).map((m) => m.to);

  let app: App | undefined;
  let admin: Person = { userId: "", email: "", name: "", access: "" };
  let door = "";
  const must = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  let ips = 0;
  const call = (opts: { method?: Method; url: string; body?: unknown; access?: string; door?: string }) =>
    must().inject({
      method: opts.method ?? "GET",
      url: opts.url,
      remoteAddress: `10.44.${String(Math.floor(ips / 250) % 250)}.${String((ips++ % 250) + 1)}`,
      headers: { origin: "http://localhost:5173", ...(opts.body !== undefined ? { "content-type": "application/json" } : {}) },
      cookies: { ...(opts.access ? { accessToken: opts.access } : {}), ...(opts.door ? { adminDoor: opts.door } : {}) },
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });
  const asAdmin = (opts: { method?: Method; url: string; body?: unknown }) => call({ ...opts, access: admin.access, door });
  const said = (res: { statusCode: number; body: string }) => {
    const b = JSON.parse(res.body) as { error?: string; message?: string };
    return { status: res.statusCode, error: b.error, message: b.message };
  };

  let people = 0;
  const makePerson = async (name: string, proved = true): Promise<Person> => {
    const email = `${PREFIX}${String(people++)}-${name.toLowerCase()}@example.com`;
    const reg = await call({ method: "POST", url: "/v1/auth/register", body: { email, password: PASSWORD, displayName: `A14b ${name}` } });
    if (reg.statusCode !== 201) throw new Error(`register failed: ${reg.body}`);
    const { userId } = reg.json<{ userId: string }>();
    if (proved) await sql`INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at, used_at) VALUES (${userId}, 'verify_email', md5(random()::text) || md5(random()::text), now(), now())`;
    const login = await call({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    return { userId, email, name: `A14b ${name}`, access: login.cookies.find((c) => c.name === "accessToken")?.value ?? "" };
  };
  let gyms = 0;
  const makeGym = async (owner: Person, over: Record<string, unknown> = {}): Promise<Gym> => {
    const name = `A14b Gym ${String(gyms++)}`;
    const body = { ...AGREED_TERMS, trainsHere: false, name, city: "Austin", country: "US", timezone: "America/Chicago", ...over };
    const res = await call({ method: "POST", url: "/v1/orgs", access: owner.access, body });
    if (res.statusCode !== 201) throw new Error(`gym failed: ${res.body}`);
    const { org } = res.json<{ org: { id: string; name: string; slug: string } }>();
    return { id: org.id, name: org.name, slug: org.slug };
  };
  const startTrial = async (owner: Person, gym: Gym) => {
    const res = await call({ method: "POST", url: `/v1/orgs/${gym.id}/trial`, access: owner.access, body: {} });
    if (res.statusCode !== 200) throw new Error(`trial failed: ${res.body}`);
  };
  const onTrial = async (over: Record<string, unknown> = {}): Promise<{ owner: Person; gym: Gym }> => {
    const owner = await makePerson("Owner");
    const gym = await makeGym(owner, over);
    await startTrial(owner, gym);
    return { owner, gym };
  };
  const join = async (p: Person, gym: Gym) => sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gym.id}, ${p.userId})`;
  const staff = async (p: Person, gym: Gym, role = "owner") => sql`INSERT INTO gym_staff (gym_id, user_id, role, privileges) VALUES (${gym.id}, ${p.userId}, ${role}, '{}')`;

  /** A business paying through Paddle, its paid month ending `endsIn` from now. */
  const payingPaddle = async (over: { endsIn?: number; status?: "active" | "trialing" | "past_due"; graceOver?: boolean } = {}): Promise<{ owner: Person; gym: Gym; sub: string }> => {
    const owner = await makePerson("Payer");
    const gym = await makeGym(owner);
    const made = await paddle.createTransaction({ priceId: PRICE, customData: { gym_id: gym.id } });
    if (made.kind !== "ok") throw new Error("no transaction");
    const sub = paddle.pay(made.value.id, "api", true, owner.email);
    const ends = new Date(Date.now() + (over.endsIn ?? 20 * DAY)).toISOString();
    const status = over.status ?? "active";
    paddle.update(sub, { status, current_billing_period: { starts_at: new Date(Date.parse(ends) - 30 * DAY).toISOString(), ends_at: ends }, next_billed_at: ends });
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, provider_ref, provider_customer_ref, current_period_end, trial_ends_at, past_due_since, provider_updated_at)
      VALUES ('gym', ${gym.id}, (SELECT id FROM plans WHERE code = ${PADDLE_PLAN}), ${status}, 'paddle', ${sub}, ${paddle.subs.get(sub)?.customer_id ?? null}, ${ends},
              ${status === "trialing" ? ends : null}, ${status === "past_due" ? new Date() : null}, ${paddle.subs.get(sub)?.updated_at ?? null})`;
    if (over.graceOver === true) await sql`UPDATE subscriptions SET status = 'expired', ended_at = now(), cancel_reason = 'grace_expired' WHERE owner_id = ${gym.id}`;
    return { owner, gym, sub };
  };
  /** The same through Razorpay. */
  const payingRazorpay = async (over: { endsIn?: number; failed?: "past_due" | "grace_over" } = {}): Promise<{ owner: Person; gym: Gym; sub: string }> => {
    const owner = await makePerson("Rupee");
    const gym = await makeGym(owner, { city: "Pune", country: "IN", timezone: "Asia/Kolkata" });
    const made = await razorpay.createSubscription({ planId: RAZORPAY_REF, startAt: null, notes: { app: "aihg", gym_id: gym.id } });
    if (made.kind !== "ok") throw new Error("no subscription");
    const sub = made.value.id;
    razorpay.clock = Math.floor(Date.now() / 1000);
    razorpay.authenticate(sub);
    const endsAt = Date.now() + (over.endsIn ?? 20 * DAY);
    const now = razorpay.subs.get(sub);
    if (now === undefined) throw new Error("no subscription");
    razorpay.subs.set(sub, { ...now, current_start: Math.floor((endsAt - 30 * DAY) / 1000), current_end: Math.floor(endsAt / 1000), charge_at: Math.floor(endsAt / 1000) });
    if (over.failed !== undefined) razorpay.fail(sub);
    const status = over.failed === undefined ? "active" : over.failed === "past_due" ? "past_due" : "expired";
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, provider_ref, current_period_end, past_due_since, ended_at, cancel_reason, provider_updated_at)
      VALUES ('gym', ${gym.id}, (SELECT id FROM plans WHERE code = ${RAZORPAY_PLAN}), ${status}, 'razorpay', ${sub}, ${new Date(endsAt)},
              ${status === "past_due" ? new Date() : null}, ${status === "expired" ? new Date() : null}, ${status === "expired" ? "grace_expired" : null}, now() - interval '1 minute')`;
    return { owner, gym, sub };
  };
  const askedLongAgo = (gym: Gym) => sql`UPDATE admin_closures SET cancel_asked_at = cancel_asked_at - interval '3 minutes' WHERE gym_id = ${gym.id}`;
  const planRow = async (gym: Gym) => {
    const [row] = await sql<{ status: string; cancel_at_period_end: boolean; cancel_reason: string | null; cancel_sent_at: Date | null; provider_ref: string }[]>`
      SELECT status, cancel_at_period_end, cancel_reason, cancel_sent_at, provider_ref FROM subscriptions WHERE owner_id = ${gym.id} AND provider IN ('paddle','razorpay') ORDER BY created_at LIMIT 1`;
    if (row === undefined) throw new Error("no plan");
    return row;
  };
  const refundsOwed = async (gym: Gym) => (await sql<{ provider_ref: string }[]>`SELECT * FROM billing_refunds WHERE gym_id = ${gym.id}`).length;

  const pressClose = (gym: { id: string }, body: Record<string, unknown> = { reason: "fraud", note: "" }) => asAdmin({ method: "POST", url: `/v1/admin/businesses/${gym.id}/close`, body });
  const pressOpen = (gym: { id: string }) => asAdmin({ method: "POST", url: `/v1/admin/businesses/${gym.id}/open` });
  const close = async (gym: Gym, body?: Record<string, unknown>): Promise<AdminCloseResponse> => {
    const res = await pressClose(gym, body);
    expect(res.statusCode, res.body).toBe(200);
    return adminCloseResponseSchema.parse(res.json());
  };
  const open = async (gym: Gym): Promise<AdminOpenResponse> => {
    const res = await pressOpen(gym);
    expect(res.statusCode, res.body).toBe(200);
    return adminOpenResponseSchema.parse(res.json());
  };
  const listedIn = (res: { json: () => unknown }): AdminBusiness[] => adminBusinessesResponseSchema.parse(res.json()).owners.flatMap((o) => o.businesses);
  const rowOf = async (gym: Gym): Promise<AdminBusiness> => {
    const row = listedIn(await asAdmin({ url: `/v1/admin/businesses?search=${encodeURIComponent(gym.name)}` })).find((b) => b.id === gym.id);
    if (row === undefined) throw new Error(`${gym.name} is not in the list`);
    return row;
  };
  const myPlaces = async (p: Person) => myOrgsResponseSchema.parse((await call({ url: "/v1/orgs/mine", access: p.access })).json()).orgs;
  /** Where what a person has comes from, as their phone is told: read as it is kept, never cleared here. */
  const has = async (p: Person) => (await call({ url: "/v1/entitlements/me", access: p.access })).json<{ source: string }>().source;

  const clean = async () => {
    const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`}`;
    const theirs = sql`SELECT id FROM gyms WHERE owner_user_id IN (${mine})`;
    await sql`DELETE FROM admin_closures WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM trial_looks WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM gym_pages WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM billing_checkouts WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM billing_refunds WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM billing_plan_changes WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM subscriptions WHERE owner_id IN (${theirs}) OR owner_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${theirs}) OR actor_user_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${theirs}) OR user_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${theirs})`;
    await sql`DELETE FROM gyms WHERE id IN (${theirs})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM users WHERE id IN (${mine})`;
  };

  // A billing suite's worker stops the plan of every closed business there is: the suites take turns (billingSuiteLock.ts).
  let releaseLock: (() => Promise<void>) | null = null;
  beforeAll(async () => {
    releaseLock = await holdBillingSuiteLock(sql);
  }, BILLING_LOCK_WAIT_MS);
  beforeAll(async () => {
    await seed(url ?? "");
    await clean();
    for (const [code, currency, price, paddleId, razorpayId, seats] of [
      [PADDLE_PLAN, "USD", 2900, PRICE, null, 200],
      [RAZORPAY_PLAN, "INR", 290000, null, RAZORPAY_REF, 200],
      [RAZORPAY_SMALL, "INR", 100000, null, SMALL_REF, 50],
    ] as const) {
      await sql`
        INSERT INTO plans (code, audience, name_key, price_minor, currency, interval, seat_cap, trial_days, rank, entitlements, member_entitlements, paddle_price_id, razorpay_plan_id)
        SELECT ${code}, 'org', ${`plan.${code}`}, ${price}, ${currency}, 'month', ${seats}, 0, 10, entitlements, member_entitlements, ${paddleId}, ${razorpayId} FROM plans WHERE code = 'org_b1_us_m'
        ON CONFLICT (code) DO UPDATE SET active = true, paddle_price_id = ${paddleId}, razorpay_plan_id = ${razorpayId}`;
    }
    const email = `${PREFIX}admin@example.com`;
    const adminId = (await sql<{ id: string }[]>`INSERT INTO users (email, display_name) VALUES (${email}, 'A14b Admin') RETURNING id`)[0]?.id ?? "";
    app = await buildApp(loadConfig({ ...baseEnv, ADMIN_USER_ID: adminId }), { redis, emailSender: sender, closedEmailSender, paddleApi: paddle, razorpayApi: razorpay });
    const code = await call({ method: "POST", url: "/v1/auth/code/send", body: { email } });
    if (code.statusCode !== 200) throw new Error("code send: " + code.body);
    const verified = await call({ method: "POST", url: "/v1/auth/code/verify", body: { email, code: codesSent.find((c) => c.email === email)?.code ?? "" } });
    admin = { userId: adminId, email, name: "", access: verified.cookies.find((c) => c.name === "accessToken")?.value ?? "" };
    const made = await call({ method: "POST", url: "/v1/admin/door/password", body: { password: "a-long-admin-door-pw-1" }, access: admin.access }); // dummy fixture, gitleaks:allow
    if (made.statusCode !== 200) throw new Error("door password: " + made.body);
    door = made.cookies.find((c) => c.name === "adminDoor")?.value ?? "";
  }, 180_000);

  afterAll(async () => {
    if (app !== undefined) await app.close();
    await clean();
    await sql`DELETE FROM plans WHERE code IN (${PADDLE_PLAN}, ${RAZORPAY_PLAN}, ${RAZORPAY_SMALL})`;
    await releaseLock?.();
    await sql.end({ timeout: 5 });
  }, 180_000);

  beforeEach(() => {
    later += 2 * 60 * 1000;
    refused.clear();
    paddle.down = false;
    razorpay.down = false;
  });

  it("WORST THING: only the business Kd chose closes; its members keep what is their own; opened again, everything is back", SLOW, async () => {
    const chosen = await onTrial();
    const beside = await onTrial();
    const sameOwner = await makeGym(chosen.owner);
    const [member, payer] = [await makePerson("Member"), await makePerson("Pro")];
    await join(member, chosen.gym);
    await join(payer, chosen.gym);
    await join(member, beside.gym);
    // One member pays for KWAZO Pro themselves, and both keep a workout of their own.
    await sql`
      INSERT INTO subscriptions (owner_type, owner_id, plan_id, status, provider, store, provider_ref, current_period_end, sandbox)
      SELECT 'user', ${payer.userId}, id, 'active', 'revenuecat', 'play_store', ${`a14b_${randomUUID()}`}, now() + interval '20 days', false FROM plans WHERE code = 'pro_us_m'`;
    const own = () => sql`
      SELECT u.id, u.email, u.status, u.blocked_at, (SELECT json_agg(m ORDER BY m.id) FROM gym_members m WHERE m.user_id = u.id) AS memberships,
             (SELECT json_agg(s ORDER BY s.id) FROM subscriptions s WHERE s.owner_id = u.id) AS plans
      FROM users u WHERE u.id IN (${member.userId}, ${payer.userId}) ORDER BY u.id`;
    const others = () => sql`
      SELECT g.id, g.status, g.archived_at, (SELECT json_agg(s ORDER BY s.id) FROM subscriptions s WHERE s.owner_id = g.id) AS plans, (SELECT json_agg(st ORDER BY st.user_id) FROM gym_staff st WHERE st.gym_id = g.id) AS staff
      FROM gyms g WHERE g.id IN (${beside.gym.id}, ${sameOwner.id}) ORDER BY g.id`;
    const itself = () => sql`
      SELECT g.name, g.slug, g.owner_user_id, (SELECT json_agg(s ORDER BY s.id) FROM subscriptions s WHERE s.owner_id = g.id) AS plans, (SELECT json_agg(st ORDER BY st.user_id) FROM gym_staff st WHERE st.gym_id = g.id) AS staff
      FROM gyms g WHERE g.id = ${chosen.gym.id}`;
    const [ownBefore, othersBefore, itselfBefore] = [await own(), await others(), await itself()];
    expect(await has(member)).toBe("gym_membership");
    expect(await has(payer)).not.toBe("free");

    expect((await close(chosen.gym)).took).toBe(true);
    expect((await sql<{ status: string }[]>`SELECT status FROM gyms WHERE id = ${chosen.gym.id}`)[0]?.status).toBe("archived");
    expect(await others()).toEqual(othersBefore);
    expect(await own()).toEqual(ownBefore);
    expect(await itself()).toEqual(itselfBefore);
    // Asked again at once, with nothing cleared by the test: Pro bought in the store stays, Pro from the business does not...
    await sql`UPDATE gym_members SET removed_at = now() WHERE user_id = ${member.userId} AND gym_id = ${beside.gym.id}`;
    expect([await has(member), await has(payer)]).toEqual(["free", "own_subscription"]);
    await sql`UPDATE gym_members SET removed_at = NULL WHERE user_id = ${member.userId} AND gym_id = ${beside.gym.id}`;
    // ...and the place is gone from Places, while the one beside it is not.
    expect((await myPlaces(member)).map((o) => o.id)).toEqual([beside.gym.id]);
    expect(await myPlaces(payer)).toEqual([]);

    expect(await open(chosen.gym)).toMatchObject({ took: true, business: { closure: null, plan: { kind: "trial" } } });
    expect(await itself()).toEqual(itselfBefore);
    expect(await own()).toEqual(ownBefore);
    expect(await others()).toEqual(othersBefore);
    expect(new Set((await myPlaces(member)).map((o) => o.id))).toEqual(new Set([chosen.gym.id, beside.gym.id]));
    expect(await has(member)).toBe("gym_membership");
    expect((await call({ url: `/v1/orgs/${chosen.gym.id}/members`, access: chosen.owner.access })).statusCode).toBe(200);
  });

  it("WORST THING: every address of a closed business is shut, to its owner, its member and a stranger, however many there are", { timeout: 120_000 }, async () => {
    const { owner, gym } = await onTrial();
    const [member, stranger] = [await makePerson("Member"), await makePerson("Stranger")];
    await join(member, gym);
    const all = addressesOf(must()).filter((a) => a.url === "/v1/orgs/:gymId" || a.url.startsWith("/v1/orgs/:gymId/"));
    const mine = all.filter((a) => a.method !== "OPTIONS");
    // 483 on the day this was written, and a HEAD beside each GET since: a list read wrongly would be short.
    expect(mine.length).toBeGreaterThan(450);
    const CLOSURE = "/v1/orgs/:gymId/closure";
    await close(gym);
    const wrong: unknown[] = [];
    // Kd's door is not asked for here: a server of the test's own, whose clock runs an hour an address so no limit is met.
    let hours = 0;
    const server = () => buildApp(loadConfig(baseEnv), { redis: createMemoryRedis(() => Date.now() + hours * 60 * 60 * 1000), paddleApi: paddle, razorpayApi: razorpay });
    // The HEADs go to a second one: 600 requests a minute is the most one person has at a server, by the real clock.
    const [apart, forHeads] = [await server(), await server()];
    for (const { method, url: address } of mine) {
      if (address === CLOSURE) continue;
      const at = address.replace(":gymId", gym.id).replace(/:[A-Za-z]+/g, randomUUID());
      for (const [who, p, status, error] of [
        ["owner", owner, 409, "org_archived"],
        ["member", member, 404, "org_not_found"],
        ["stranger", stranger, 404, "org_not_found"],
      ] as const) {
        hours += 1;
        const reads = method === "GET" || method === "HEAD";
        // An address that opens (the console's live line never ends by itself) is said, not waited for.
        const answered = (method === "HEAD" ? forHeads : apart).inject({
          method: method as Method,
          url: at,
          remoteAddress: "10.45.0.1",
          headers: { origin: "http://localhost:5173", ...(reads ? {} : { "content-type": "application/json" }) },
          cookies: { accessToken: p.access },
          ...(reads ? {} : { payload: "{}" }),
        });
        const res = await Promise.race([answered, new Promise<{ statusCode: number; body: string }>((done) => setTimeout(done, 3000, { statusCode: 0, body: '{"error":"never answered"}' }).unref())]);
        const answer = res.statusCode === 204 || res.body === "" ? { status: res.statusCode, error: undefined } : said(res);
        // Refused a step before the gate, open or closed: retired for everybody, KWAZO Pro's alone, and a member's own posts to staff.
        const before = ["join_codes_retired", "member_tap_retired", "pro_only"].includes(answer.error ?? "") || (who === "owner" && address === "/v1/orgs/:gymId/posts/mine" && answer.status === 404);
        // HEAD has no words to read: its status alone, which is its GET's.
        if (method === "HEAD" ? ![status, 404, 410, 403].includes(answer.status) : !before && (answer.status !== status || answer.error !== error)) wrong.push({ who, method, address, ...answer });
      }
    }
    await Promise.all([apart.close(), forHeads.close()]);
    expect(wrong).toEqual([]);
    expect(said(await call({ url: `/v1/orgs/${gym.id}/members`, access: owner.access })).message).toBe(BUSINESS_CLOSED_MESSAGE);
    // The one that stays: when and why, to its staff alone.
    const why = await call({ url: `/v1/orgs/${gym.id}/closure`, access: owner.access });
    expect(orgClosureResponseSchema.parse(why.json())).toMatchObject({ reason: "fraud" });
    for (const p of [member, stranger]) expect((await call({ url: `/v1/orgs/${gym.id}/closure`, access: p.access })).statusCode).toBe(404);
    expect((await call({ url: `/v1/orgs/${gym.id}/closure` })).statusCode).toBe(401);
    await open(gym);
    expect((await call({ url: `/v1/orgs/${gym.id}/closure`, access: owner.access })).statusCode).toBe(404);
    expect((await call({ url: `/v1/orgs/${gym.id}/members`, access: owner.access })).statusCode).toBe(200);
  });

  it("WORST THING: a closed business's plan at Paddle takes no more; opened before its month ends, it carries on", SLOW, async () => {
    for (const status of ["active", "trialing"] as const) {
      const { gym, sub } = await payingPaddle({ status });
      const done = await close(gym);
      expect(done).toMatchObject({ took: true, plan: "stopped", business: { plan: { kind: "paying", state: "ends" }, closure: { planCarriesOn: true } } });
      expect(paddle.renews(sub)).toBe(false);
      // Its members had the month its owner paid for, and it runs out by itself: nothing is given back.
      expect(paddle.subs.get(sub)?.status).toBe(status);
      expect(await refundsOwed(gym)).toBe(0);
      expect(await worker(gym)).toEqual({ stopped: 0, carried: [] });
      const back = await open(gym);
      expect(back).toMatchObject({ took: true, plan: "carries_on" });
      expect(paddle.renews(sub)).toBe(true);
      expect((await planRow(gym)).cancel_at_period_end).toBe(false);
      expect(await worker(gym)).toEqual({ stopped: 0, carried: [] });
      expect(await gymHasLivePlan(sql, gym.id)).toBe(true);
    }
  });

  it("Paddle does not answer: the page says so, and the worker stops the plan, or carries it on, once it does", SLOW, async () => {
    const { gym, sub } = await payingPaddle();
    paddle.down = true;
    expect((await close(gym)).plan).toBe("waiting");
    expect(paddle.renews(sub)).toBe(true);
    expect((await worker(gym)).stopped).toBe(0);
    // Pressed again, Paddle is asked again.
    paddle.down = false;
    expect(await close(gym)).toMatchObject({ took: false, plan: "stopped" });
    expect(paddle.renews(sub)).toBe(false);
    paddle.down = true;
    expect((await open(gym)).plan).toBe("waiting");
    paddle.down = false;
    expect((await worker(gym)).carried).toEqual(["carries_on"]);
    expect(paddle.renews(sub)).toBe(true);

    const second = await payingPaddle();
    paddle.down = true;
    await close(second.gym);
    paddle.down = false;
    expect((await worker(second.gym)).stopped).toBe(1);
    expect(paddle.renews(second.sub)).toBe(false);
    // Paddle took the cancel and its answer was lost before the business was opened: it is taken back all the same.
    const third = await payingPaddle();
    paddle.down = true;
    await close(third.gym);
    paddle.down = false;
    await paddle.cancelAtPeriodEnd(third.sub);
    expect((await open(third.gym)).plan).toBe("carries_on");
    expect(paddle.renews(third.sub)).toBe(true);
  });

  it("a month Paddle charged after the closing goes back; a payment that had failed is not asked for again, and a new plan can be chosen", SLOW, async () => {
    const renewed = await payingPaddle();
    paddle.down = true;
    await close(renewed.gym);
    paddle.down = false;
    await sql`UPDATE admin_closures SET closed_at = now() - interval '5 days' WHERE gym_id = ${renewed.gym.id}`;
    paddle.renew(renewed.sub, new Date(Date.now() - 2 * DAY).toISOString());
    expect((await worker(renewed.gym)).stopped).toBe(1);
    expect(paddle.subs.get(renewed.sub)?.status).toBe("canceled");
    expect(await refundsOwed(renewed.gym)).toBe(1);

    const failed = await payingPaddle({ status: "past_due" });
    expect(await close(failed.gym)).toMatchObject({ plan: "stopped", business: { closure: { planCarriesOn: false } } });
    expect(paddle.subs.get(failed.sub)?.status).toBe("canceled");
    expect(await planRow(failed.gym)).toMatchObject({ status: "expired" });
    expect((await open(failed.gym)).plan).toBe("none");
    const again = await call({ method: "GET", url: `/v1/orgs/${failed.gym.id}/plans`, access: failed.owner.access });
    expect(again.statusCode, again.body).toBe(200);
  });

  it("a failed plan Paddle no longer has, or whose grace had run out, is settled once and not asked about again", SLOW, async () => {
    for (const [gone, over] of [
      [true, { status: "past_due" }],
      [true, { status: "past_due", graceOver: true }],
      [false, { status: "past_due", graceOver: true }],
    ] as const) {
      const { gym, sub } = await payingPaddle(over);
      if (gone) paddle.subs.delete(sub);
      expect({ gone, plan: (await close(gym)).plan }).toEqual({ gone, plan: "stopped" });
      expect(await planRow(gym)).toMatchObject({ status: "expired", cancel_reason: null });
      expect((await worker(gym)).stopped).toBe(0);
      expect((await open(gym)).plan).toBe("none");
      expect(await gymHasLivePlan(sql, gym.id)).toBe(false);
    }
  });

  it("a cancel the business asked for itself is never taken back, and one too close to its end is left to end", SLOW, async () => {
    const own = await payingPaddle();
    await paddle.cancelAtPeriodEnd(own.sub);
    await applyPaddleSubscription(billing, own.sub);
    expect(await close(own.gym)).toMatchObject({ plan: "none", business: { closure: { planCarriesOn: false } } });
    expect((await open(own.gym)).plan).toBe("none");
    expect(paddle.renews(own.sub)).toBe(false);

    // Asked for on Paddle's own page a moment before, its message to us not yet come: theirs all the same.
    const quiet = await payingPaddle();
    await paddle.cancelAtPeriodEnd(quiet.sub);
    expect((await planRow(quiet.gym)).cancel_at_period_end).toBe(false);
    expect(await close(quiet.gym)).toMatchObject({ plan: "none", business: { closure: { planCarriesOn: false } } });
    expect((await open(quiet.gym)).plan).toBe("none");
    expect(paddle.renews(quiet.sub)).toBe(false);
    expect((await planRow(quiet.gym)).cancel_at_period_end).toBe(true);

    const late = await payingPaddle({ endsIn: CANCEL_LEAD_MS / 2 });
    expect(await close(late.gym)).toMatchObject({ plan: "stopped", business: { closure: { planCarriesOn: false } } });
    expect((await open(late.gym)).plan).toBe("ends");
    expect(paddle.renews(late.sub)).toBe(false);
  });

  it("WORST THING: opened in the instant Paddle is being asked to stop: the cancel that lands after is taken back, whoever asked and whether Paddle's answer came", SLOW, async () => {
    for (const from of ["the press", "the worker"] as const) {
      for (const answer of ["came", "lost"] as const) {
        const { gym, sub } = await payingPaddle();
        if (from === "the worker") {
          paddle.down = true;
          await close(gym);
          paddle.down = false;
        }
        let opened: AdminOpenResponse | undefined;
        paddle.duringNextCancel = async () => (opened = await open(gym));
        paddle.afterNextCancel = () => Promise.resolve((paddle.down = answer === "lost"));
        if (from === "the press") await close(gym);
        else await worker(gym);
        // Opened before the cancel landed: Paddle still said the plan renews, and Kd is told it is not settled yet.
        expect(opened).toMatchObject({ took: true, plan: "waiting" });
        paddle.down = false;
        await worker(gym);
        expect({ from, answer, renews: paddle.renews(sub), ending: (await planRow(gym)).cancel_at_period_end }).toEqual({ from, answer, renews: true, ending: false });
        // Without an answer that cancel could have landed later still: looked at until it no longer can.
        if (answer === "lost") {
          expect((await worker(gym)).carried).toEqual(["waiting"]);
          await askedLongAgo(gym);
          expect((await worker(gym)).carried).toEqual(["carries_on"]);
        }
        expect(await worker(gym)).toEqual({ stopped: 0, carried: [] });
      }
    }
    // Open's own answer from Paddle, read before the cancel landed, comes last of all, and Paddle is quiet in between.
    const late = await payingPaddle();
    paddle.down = true;
    await close(late.gym);
    paddle.down = false;
    const read = paddle.getSubscription.bind(paddle);
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => (release = done));
    let opening: Promise<AdminOpenResponse> | undefined;
    paddle.duringNextCancel = async () => {
      const reading = new Promise<void>((seen) => {
        paddle.getSubscription = async (id) => {
          const answer = await read(id);
          paddle.getSubscription = () => Promise.resolve({ kind: "unavailable", status: 503 });
          seen();
          await held;
          return answer;
        };
      });
      opening = open(late.gym);
      await reading;
    };
    await worker(late.gym);
    release();
    await opening;
    paddle.getSubscription = read;
    expect(paddle.renews(late.sub)).toBe(false);
    await worker(late.gym);
    expect({ renews: paddle.renews(late.sub), ending: (await planRow(late.gym)).cancel_at_period_end }).toEqual({ renews: true, ending: false });
    expect((await worker(late.gym)).carried).toEqual([]);
    // The server stopped as it asked, and the cancel lands after the business is opened: found by the worker all the same.
    const cut = await payingPaddle();
    paddle.down = true;
    await close(cut.gym);
    paddle.down = false;
    const [plan] = await closureRepo.closedPlansToStop(sql, { provider: "paddle", gymId: cut.gym.id, limit: 1 });
    const asking = { gymId: cut.gym.id, rowId: plan?.rowId ?? "", owes: false };
    expect((await closureRepo.startAsking(sql, asking)).go).toBe(true);
    // One at a time: a press or a minute meanwhile does not ask as well.
    expect((await closureRepo.startAsking(sql, asking)).go).toBe(false);
    expect((await close(cut.gym)).plan).toBe("waiting");
    expect((await open(cut.gym)).plan).toBe("waiting");
    expect((await worker(cut.gym)).carried).toEqual(["waiting"]);
    await paddle.cancelAtPeriodEnd(cut.sub);
    await worker(cut.gym);
    expect(paddle.renews(cut.sub)).toBe(true);
    await askedLongAgo(cut.gym);
    expect((await worker(cut.gym)).carried).toEqual(["carries_on"]);
    // Open: Paddle is not asked for it any more, whatever was read before.
    expect((await closureRepo.startAsking(sql, asking)).go).toBe(false);
    // Opened, and closed again once the cancel had landed: it reads as ending already, and it is still ours to take back.
    const { gym, sub } = await payingPaddle();
    paddle.duringNextCancel = () => open(gym);
    paddle.afterNextCancel = () => close(gym);
    await close(gym);
    expect(paddle.renews(sub)).toBe(false);
    expect((await rowOf(gym)).closure).toMatchObject({ planCarriesOn: true });
    expect((await open(gym)).plan).toBe("carries_on");
    expect(paddle.renews(sub)).toBe(true);
  });

  it("two presses at once close it once, and open it once", SLOW, async () => {
    const both = await onTrial();
    const presses = await Promise.all([pressClose(both.gym), pressClose(both.gym, { reason: "terms", note: "" })]);
    expect(presses.map((r) => adminCloseResponseSchema.parse(r.json()).took).sort()).toEqual([false, true]);
    expect((await sql`SELECT 1 FROM admin_closures WHERE gym_id = ${both.gym.id}`).length).toBe(1);
    expect(told(both.gym)).toEqual([both.owner.email]);
    const opens = await Promise.all([pressOpen(both.gym), pressOpen(both.gym)]);
    expect(opens.map((r) => adminOpenResponseSchema.parse(r.json()).took).sort()).toEqual([false, true]);
  });

  it("a payment window left open is closed with the business: paid afterwards, it gives no plan and its money goes back", SLOW, async () => {
    const { owner, gym } = await onTrial();
    const made = await paddle.createTransaction({ priceId: PRICE, customData: { gym_id: gym.id } });
    if (made.kind !== "ok") throw new Error("no transaction");
    await sql`
      INSERT INTO billing_checkouts (gym_id, plan_id, created_by, idempotency_key, provider, state, provider_ref)
      VALUES (${gym.id}, (SELECT id FROM plans WHERE code = ${PADDLE_PLAN}), ${owner.userId}, ${randomUUID()}, 'paddle', 'open', ${made.value.id})`;
    await close(gym);
    expect(paddle.cancelledTxns).toContain(made.value.id);
    const sub = paddle.pay(made.value.id, "api", true, owner.email);
    expect(await applyPaddleSubscription(billing, sub)).toBe("set_aside");
    expect(paddle.subs.get(sub)?.status).toBe("canceled");
    expect(await refundsOwed(gym)).toBe(1);
  });

  it("through Razorpay: the plan is set to end and is kept on opening; a failed payment ends it now; one whose grace ran out owes nothing more", SLOW, async () => {
    const running = await payingRazorpay();
    expect(await close(running.gym)).toMatchObject({ plan: "stopped", business: { closure: { planCarriesOn: true } } });
    expect(await planRow(running.gym)).toMatchObject({ status: "active", cancel_at_period_end: true, cancel_sent_at: null });
    expect(await open(running.gym)).toMatchObject({ plan: "carries_on" });
    expect(await planRow(running.gym)).toMatchObject({ status: "active", cancel_at_period_end: false });
    expect(razorpay.cancelled).not.toContain(running.sub);

    // Within the hours before its month ends it is told to Razorpay at once, and can no longer be kept.
    const late = await payingRazorpay({ endsIn: CANCEL_LEAD_MS / 2 });
    await close(late.gym);
    expect(razorpay.endAtCycleEnd.has(late.sub)).toBe(true);
    expect((await open(late.gym)).plan).toBe("ends");

    const failed = await payingRazorpay({ failed: "past_due" });
    razorpay.down = true;
    expect((await close(failed.gym)).plan).toBe("waiting");
    razorpay.down = false;
    expect((await worker(failed.gym)).stopped).toBe(1);
    expect(razorpay.cancelled).toContain(failed.sub);
    expect((await planRow(failed.gym)).status).toBe("expired");
    expect((await worker(failed.gym)).stopped).toBe(0);

    const owed = await payingRazorpay({ failed: "grace_over" });
    expect((await close(owed.gym)).plan).toBe("stopped");
    expect(razorpay.cancelled).toContain(owed.sub);
    expect(await planRow(owed.gym)).toMatchObject({ status: "expired", cancel_reason: null });
    expect((await worker(owed.gym)).stopped).toBe(0);
    await open(owed.gym);
    const mine = (await myPlaces(owed.owner)).find((o) => o.id === owed.gym.id);
    expect(mine).toMatchObject({ paymentOverdue: false });
    // Whatever Razorpay says of it later, it stays ended.
    expect(await applyRazorpaySubscription(billing, owed.sub)).not.toBe("applied");
    expect(await planRow(owed.gym)).toMatchObject({ status: "expired" });
  });

  /** Next month's smaller size chosen and approved at Razorpay, waiting on the plan. */
  const smallerWaiting = async (owner: Person, gym: Gym, sub: string): Promise<string> => {
    await applyRazorpaySubscription(billing, sub);
    const chosen = await must().inject({
      method: "POST",
      url: `/v1/orgs/${gym.id}/billing/size/razorpay`,
      remoteAddress: `10.46.0.${String((ips++ % 250) + 1)}`,
      headers: { origin: "http://localhost:5173", "content-type": "application/json", "idempotency-key": randomUUID() },
      cookies: { accessToken: owner.access },
      payload: JSON.stringify({ planCode: RAZORPAY_SMALL }),
    });
    expect(chosen.statusCode, chosen.body).toBe(200);
    const window = chosen.json<{ checkoutId: string; subscriptionId: string }>();
    razorpay.authenticate(window.subscriptionId);
    const approved = await call({ method: "POST", url: `/v1/orgs/${gym.id}/billing/checkouts/${window.checkoutId}/sync`, access: owner.access, body: {} });
    expect(approved.statusCode, approved.body).toBe(200);
    return window.subscriptionId;
  };
  const waitingRef = async (gym: Gym) =>
    (await sql<{ ref: string | null }[]>`SELECT pending_subscription_ref AS ref FROM subscriptions WHERE owner_id = ${gym.id} AND status IN ('trialing','active') ORDER BY created_at DESC LIMIT 1`)[0]?.ref ?? null;

  it("through Razorpay, a smaller size chosen for next month is still waiting once the business is opened again; closed to the end, it goes with the plan", SLOW, async () => {
    const back = await payingRazorpay();
    const small = await smallerWaiting(back.owner, back.gym, back.sub);
    expect(await waitingRef(back.gym)).toBe(small);
    expect((await close(back.gym)).plan).toBe("stopped");
    // The worker's minute decides sizes too, and leaves this one waiting.
    await worker(back.gym);
    await decideRazorpaySizes(billing);
    expect({ waiting: await waitingRef(back.gym), at: razorpay.subs.get(small)?.status }).toEqual({ waiting: small, at: "authenticated" });
    expect((await open(back.gym)).plan).toBe("carries_on");
    expect({ waiting: await waitingRef(back.gym), at: razorpay.subs.get(small)?.status }).toEqual({ waiting: small, at: "authenticated" });
    expect((await planRow(back.gym)).cancel_at_period_end).toBe(false);

    const shut = await payingRazorpay();
    const gone = await smallerWaiting(shut.owner, shut.gym, shut.sub);
    await close(shut.gym);
    await sql`UPDATE subscriptions SET current_period_end = ${new Date(Date.now() + CANCEL_LEAD_MS / 2)} WHERE owner_id = ${shut.gym.id} AND provider_ref = ${shut.sub}`;
    await sendDueRazorpayCancels(billing, shut.gym.id);
    await decideRazorpaySizes(billing);
    expect(await waitingRef(shut.gym)).toBeNull();
    expect(razorpay.cancelled).toContain(gone);
    expect(razorpay.endAtCycleEnd.has(shut.sub)).toBe(true);
  });

  it("a payment that had failed goes through after the closing, its company silent as Kd pressed: the plan ends and that month goes back", SLOW, async () => {
    const closedAWhileAgo = (gym: Gym) => sql`UPDATE admin_closures SET closed_at = now() - interval '2 days' WHERE gym_id = ${gym.id}`;
    const p = await payingPaddle({ status: "past_due" });
    paddle.down = true;
    expect((await close(p.gym)).plan).toBe("waiting");
    paddle.down = false;
    await closedAWhileAgo(p.gym);
    // Paddle's own retry: the same bill, billed before the closing, paid after it.
    const bill = paddle.renew(p.sub, new Date(Date.now() - 4 * DAY).toISOString());
    const txn = paddle.txns.get(bill);
    if (txn === undefined) throw new Error("no bill");
    paddle.txns.set(bill, { ...txn, payments: [{ status: "error", captured_at: null }, { status: "captured", captured_at: new Date(Date.now() - DAY).toISOString() }] });
    await applyPaddleSubscription(billing, p.sub);
    expect((await planRow(p.gym)).status).toBe("active");
    expect((await worker(p.gym)).stopped).toBe(1);
    expect(paddle.subs.get(p.sub)?.status).toBe("canceled");
    expect((await planRow(p.gym)).status).toBe("expired");
    expect(await refundsOwed(p.gym)).toBe(1);
    expect(await worker(p.gym)).toEqual({ stopped: 0, carried: [] });

    const r = await payingRazorpay({ failed: "past_due" });
    // The month before was paid long ago.
    razorpay.invoices.set(r.sub, (razorpay.invoices.get(r.sub) ?? []).map((i) => (i.status === "paid" ? { ...i, paid_at: Math.floor((Date.now() - 20 * DAY) / 1000) } : i)));
    razorpay.down = true;
    expect((await close(r.gym)).plan).toBe("waiting");
    razorpay.down = false;
    await closedAWhileAgo(r.gym);
    razorpay.clock = Math.floor(Date.now() / 1000);
    razorpay.retrySucceeds(r.sub);
    await applyRazorpaySubscription(billing, r.sub);
    expect(await planRow(r.gym)).toMatchObject({ status: "active", cancel_at_period_end: false });
    expect((await worker(r.gym)).stopped).toBe(1);
    expect(razorpay.cancelled).toContain(r.sub);
    expect((await planRow(r.gym)).status).toBe("expired");
    expect(await refundsOwed(r.gym)).toBe(1);
    expect(await worker(r.gym)).toEqual({ stopped: 0, carried: [] });
    // Razorpay's own word of the cancel, coming later, owes nothing twice.
    await applyRazorpaySubscription(billing, r.sub);
    expect(await refundsOwed(r.gym)).toBe(1);
  });

  it("a payment that had failed was paid before the closing, the word of it coming after: the month is the business's, and opening again carries the plan on", SLOW, async () => {
    const p = await payingPaddle({ status: "past_due" });
    paddle.down = true;
    await close(p.gym);
    paddle.down = false;
    const bill = paddle.renew(p.sub, new Date(Date.now() - 4 * DAY).toISOString());
    const txn = paddle.txns.get(bill);
    if (txn === undefined) throw new Error("no bill");
    paddle.txns.set(bill, { ...txn, payments: [{ status: "captured", captured_at: new Date(Date.now() - DAY).toISOString() }] });
    expect((await worker(p.gym)).stopped).toBe(1);
    expect(paddle.subs.get(p.sub)).toMatchObject({ status: "active", scheduled_change: { action: "cancel" } });
    expect(await refundsOwed(p.gym)).toBe(0);
    expect((await open(p.gym)).plan).toBe("carries_on");
    expect(paddle.renews(p.sub)).toBe(true);

    // Through Razorpay, its word still to come as Kd presses Close: Razorpay's own record is read before the plan is ended.
    const quick = await payingRazorpay({ failed: "past_due" });
    razorpay.clock = Math.floor(Date.now() / 1000) - 90;
    razorpay.retrySucceeds(quick.sub);
    expect((await planRow(quick.gym)).status).toBe("past_due");
    expect((await close(quick.gym)).plan).toBe("stopped");
    expect(razorpay.cancelled).not.toContain(quick.sub);
    expect(await planRow(quick.gym)).toMatchObject({ status: "active", cancel_at_period_end: true });
    expect((await open(quick.gym)).plan).toBe("carries_on");
    expect(await planRow(quick.gym)).toMatchObject({ status: "active", cancel_at_period_end: false });
    expect(await refundsOwed(quick.gym)).toBe(0);

    // The same, Razorpay silent at the press and the worker first to hear of it.
    const later = await payingRazorpay({ failed: "past_due" });
    razorpay.clock = Math.floor(Date.now() / 1000) - 90;
    razorpay.retrySucceeds(later.sub);
    razorpay.down = true;
    expect((await close(later.gym)).plan).toBe("waiting");
    razorpay.down = false;
    expect((await worker(later.gym)).stopped).toBe(1);
    expect(razorpay.cancelled).not.toContain(later.sub);
    expect((await open(later.gym)).plan).toBe("carries_on");

    const r = await payingRazorpay({ failed: "past_due" });
    razorpay.clock = Math.floor((Date.now() - DAY) / 1000);
    razorpay.retrySucceeds(r.sub);
    razorpay.down = true;
    await close(r.gym);
    razorpay.down = false;
    await applyRazorpaySubscription(billing, r.sub);
    expect((await worker(r.gym)).stopped).toBe(1);
    expect(await planRow(r.gym)).toMatchObject({ status: "active", cancel_at_period_end: true });
    expect(await refundsOwed(r.gym)).toBe(0);
    expect((await open(r.gym)).plan).toBe("carries_on");
    expect(await planRow(r.gym)).toMatchObject({ status: "active", cancel_at_period_end: false });
    expect(razorpay.cancelled).not.toContain(r.sub);
  });

  it("opened in the instant a month charged after the closing is being ended at once: Kd is never told that its plan carries on", SLOW, async () => {
    const { gym, sub } = await payingPaddle();
    paddle.down = true;
    await close(gym);
    paddle.down = false;
    await sql`UPDATE admin_closures SET closed_at = now() - interval '5 days' WHERE gym_id = ${gym.id}`;
    paddle.renew(sub, new Date(Date.now() - 2 * DAY).toISOString());
    const real = paddle.cancelSubscriptionNow.bind(paddle);
    let opened: AdminOpenResponse | undefined;
    paddle.cancelSubscriptionNow = async (id: string) => {
      paddle.cancelSubscriptionNow = real;
      opened = await open(gym);
      return await real(id);
    };
    await worker(gym);
    paddle.cancelSubscriptionNow = real;
    expect(opened).toMatchObject({ took: true, plan: "waiting" });
    expect(paddle.subs.get(sub)?.status).toBe("canceled");
    expect(await refundsOwed(gym)).toBe(1);
    await worker(gym);
    expect(await worker(gym)).toEqual({ stopped: 0, carried: [] });
    expect((await planRow(gym)).status).toBe("expired");
  });

  it("opened again while Paddle is silent, its month nearly over: nobody is told that the plan ends, unless it does", SLOW, async () => {
    const { gym, sub } = await payingPaddle({ endsIn: 5 * DAY });
    const reminders = async () => (await claimPlanEndReminders(sql, { now: new Date(), week: 7 * DAY, day: DAY, limit: 5000 })).filter((r) => r.gymId === gym.id).length;
    await close(gym);
    paddle.down = true;
    expect((await open(gym)).plan).toBe("waiting");
    expect(await reminders()).toBe(0);
    paddle.down = false;
    expect((await worker(gym)).carried).toEqual(["carries_on"]);
    expect(paddle.renews(sub)).toBe(true);
    expect(await reminders()).toBe(0);
    // Its owner ends it themselves: that is still said.
    await paddle.cancelAtPeriodEnd(sub);
    await applyPaddleSubscription(billing, sub);
    expect(await reminders()).toBe(1);
  });

  it("Paddle refuses for a moment to carry the plan on: asked again for a day, and only then is it left to end", SLOW, async () => {
    const { gym, sub } = await payingPaddle();
    await close(gym);
    paddle.refuseNextRemoveCancel = true;
    expect((await open(gym)).plan).toBe("waiting");
    expect((await worker(gym)).carried).toEqual(["carries_on"]);
    expect(paddle.renews(sub)).toBe(true);
    const never = await payingPaddle();
    await close(never.gym);
    paddle.refuseNextRemoveCancel = true;
    await open(never.gym);
    await sql`UPDATE admin_closures SET opened_at = now() - interval '25 hours', closed_at = now() - interval '26 hours' WHERE gym_id = ${never.gym.id}`;
    paddle.refuseNextRemoveCancel = true;
    expect((await worker(never.gym)).carried).toEqual(["ends"]);
    expect(await worker(never.gym)).toEqual({ stopped: 0, carried: [] });
  });

  it("not closed while its owner's change of size is with the payment company, which would charge it after; closed a moment later", SLOW, async () => {
    const { owner, gym } = await payingPaddle();
    await sql`
      INSERT INTO billing_plan_changes (gym_id, subscription_id, from_plan_id, to_plan_id, created_by, idempotency_key, provider, state)
      SELECT ${gym.id}, s.id, s.plan_id, s.plan_id, ${owner.userId}, ${randomUUID()}, 'paddle', 'pending' FROM subscriptions s WHERE s.owner_id = ${gym.id}`;
    expect(said(await pressClose(gym))).toMatchObject({ status: 409, error: "plan_changing" });
    expect((await rowOf(gym)).closure).toBeNull();
    expect(told(gym)).toEqual([]);
    // One never answered is given up on after two minutes, as everywhere.
    await sql`UPDATE billing_plan_changes SET created_at = now() - interval '3 minutes' WHERE gym_id = ${gym.id}`;
    expect((await close(gym)).took).toBe(true);
    await sql`DELETE FROM billing_plan_changes WHERE gym_id = ${gym.id}`;
  });

  it("the ownership handed over as Kd presses Close: the business keeps its owner, and the request waits", SLOW, async () => {
    const { owner, gym } = await onTrial();
    const next = await makePerson("Next");
    await staff(next, gym);
    const asked = await call({ method: "POST", url: `/v1/orgs/${gym.id}/staff/${next.userId}/owner-request`, access: owner.access, body: {} });
    expect(asked.statusCode, asked.body).toBe(201);
    const request = (await sql<{ id: string }[]>`SELECT id FROM gym_owner_requests WHERE gym_id = ${gym.id} AND state = 'pending'`)[0]?.id ?? "";
    // Accept is past the gate and waits behind Close for the business's row.
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => (release = done));
    let ready: (pid: number) => void = () => undefined;
    const locked = new Promise<number>((done) => (ready = done));
    const holder = sql.begin(async (tx) => {
      await lockOrgRow(tx, gym.id);
      ready(await connectionId(tx));
      await held;
    });
    const pid = await locked;
    const shut = pressClose(gym);
    await blockedBy(sql, pid);
    const [closing] = await sql<{ pid: number }[]>`SELECT pid FROM pg_stat_activity WHERE ${pid}::int = ANY (pg_blocking_pids(pid))`;
    if (closing === undefined) throw new Error("Close does not wait");
    const accept = call({ method: "POST", url: `/v1/orgs/${gym.id}/owner-request/${request}/accept`, access: next.access, body: {} });
    await blockedBy(sql, closing.pid);
    release();
    await holder;
    expect((await shut).statusCode).toBe(200);
    expect(said(await accept)).toMatchObject({ status: 409, error: "org_archived" });
    expect((await sql<{ owner: string }[]>`SELECT owner_user_id AS owner FROM gyms WHERE id = ${gym.id}`)[0]?.owner).toBe(owner.userId);
    expect((await sql<{ state: string }[]>`SELECT state FROM gym_owner_requests WHERE id = ${request}`)[0]?.state).toBe("pending");
  });

  it("a plan paid in test mode from before that was kept reads as a test once Paddle says anything of it, and once over a free trial can be given", SLOW, async () => {
    const { gym, sub } = await payingPaddle();
    await sql`UPDATE subscriptions SET paid_at = now(), sandbox = false WHERE owner_id = ${gym.id}`;
    expect((await rowOf(gym)).plan.kind).toBe("paying");
    paddle.renew(sub, new Date().toISOString());
    await applyPaddleSubscription(billing, sub);
    expect((await rowOf(gym)).plan.kind).toBe("test");
    paddle.update(sub, { status: "canceled", canceled_at: new Date().toISOString() });
    await applyPaddleSubscription(billing, sub);
    expect(await rowOf(gym)).toMatchObject({ plan: { kind: "ended" }, give: "again" });
  });

  it("the log says which business was closed, and never why", SLOW, async () => {
    const { gym } = await onTrial();
    const info = vi.spyOn(must().log, "info");
    try {
      await close(gym, { reason: "illegal", note: "Seen by the police" });
      const lines = JSON.stringify(info.mock.calls);
      expect(lines).toContain(`"event":"admin.business_closed","gymId":"${gym.id}"`);
      expect(lines).not.toMatch(/illegal|police/);
    } finally {
      info.mockRestore();
    }
  });

  it("the warnings are read once it is this run's turn: one that waited never writes what it saw before", SLOW, async () => {
    const city = `Turnville ${randomUUID().slice(0, 8)}`;
    const older = await onTrial({ name: "Steel Yard Gym", city });
    await sql`UPDATE gyms SET created_at = now() - interval '60 days' WHERE id = ${older.gym.id}`;
    const newer = await onTrial({ name: "Steel Yard Fitness", city });
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => (release = done));
    let ready: (pid: number) => void = () => undefined;
    const locked = new Promise<number>((done) => (ready = done));
    const holder = sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended('trial_looks', 0))`;
      ready(await connectionId(tx));
      await held;
    });
    const pid = await locked;
    const run = keepTrialLooks(sql, new Date());
    await blockedBy(sql, pid);
    await close(newer.gym);
    release();
    await holder;
    await run;
    expect((await sql`SELECT 1 FROM trial_looks WHERE gym_id = ${newer.gym.id}`).length).toBe(0);
    await open(newer.gym);
    await keepTrialLooks(sql, new Date());
    expect((await sql`SELECT 1 FROM trial_looks WHERE gym_id = ${newer.gym.id}`).length).toBe(1);
  });

  it("its owners are emailed the reason once: every owner with an address they proved, and nobody else; one that did not go is sent again, alone", SLOW, async () => {
    const { owner, gym } = await onTrial();
    const [partner, unproved, manager, member] = [await makePerson("Partner"), await makePerson("Unproved", false), await makePerson("Manager"), await makePerson("Member")];
    await staff(partner, gym);
    await staff(unproved, gym);
    await staff(manager, gym, "manager");
    await join(member, gym);
    refused.add(partner.email);
    const first = await close(gym, { reason: "messages", note: "Told me on the phone" });
    expect(first).toMatchObject({ took: true, owners: 2, emailed: 1, business: { closure: { reason: "messages", note: "Told me on the phone", told: false }, ownersEmailed: 2 } });
    expect(new Set(first.business.owners)).toEqual(new Set([owner.name, partner.name, unproved.name]));
    expect(told(gym)).toEqual([owner.email]);
    refused.clear();
    // The reason on the second press is not a new one: that closing's own is sent.
    const second = await close(gym, { reason: "fraud", note: "another" });
    expect(second).toMatchObject({ took: false, owners: 2, emailed: 2, business: { closure: { reason: "messages", note: "Told me on the phone", told: true } } });
    expect(told(gym)).toEqual([owner.email, partner.email]);
    await close(gym);
    expect(told(gym).length).toBe(2);
    const mail = sent.find((m) => m.to === partner.email);
    expect(mail?.subject).toBe(`KWAZO has closed ${gym.name}`);
    expect(mail?.text).toContain("for sending messages that people did not ask for");
    expect(mail?.text).toContain("Nothing has been deleted.");
    expect(JSON.stringify(sent)).not.toContain("Told me on the phone");
    await open(gym);
    expect(told(gym).length).toBe(2);
  });

  it("what the list, its filter, the counts and What you did say; a free trial, codes and days are untouched by a closing", SLOW, async () => {
    const { gym } = await onTrial();
    const before = await rowOf(gym);
    expect(before).toMatchObject({ closure: null, give: "days", plan: { kind: "trial" } });
    await close(gym, { reason: "second_trial", note: "Same laptop" });
    expect(await rowOf(gym)).toMatchObject({ plan: before.plan, give: null, closure: { reason: "second_trial", note: "Same laptop", canOpen: true, planCarriesOn: false } });
    // Counted as closed and as nothing else: were it open, it would be one more free trial and one fewer closed.
    const moves = await inOneMoment(sql, async (tx) => {
      const is = await countBusinesses(tx);
      await tx`UPDATE gyms SET status = 'active' WHERE id = ${gym.id}`;
      const open = await countBusinesses(tx);
      return (["trial", "paying", "test", "ended", "none", "closed"] as const).flatMap((kind) => {
        const by = (open.get(kind) ?? 0) - (is.get(kind) ?? 0);
        return by === 0 ? [] : [[kind, by]];
      });
    });
    expect(moves).toEqual([["trial", 1], ["closed", -1]]);
    expect(adminBusinessesSummarySchema.parse((await asAdmin({ url: "/v1/admin/businesses/summary" })).json()).closed).toBeGreaterThanOrEqual(1);
    const only = listedIn(await asAdmin({ url: "/v1/admin/businesses?plan=closed&search=A14b" }));
    expect(only.map((b) => b.id)).toContain(gym.id);
    expect(only.every((b) => b.closure !== null)).toBe(true);
    await open(gym);
    expect(await rowOf(gym)).toEqual(before);
    const changes = adminChangesResponseSchema.parse((await asAdmin({ url: "/v1/admin/changes" })).json()).changes.slice(0, 2);
    expect(changes).toMatchObject([
      { kind: "business_opened", business: gym.name },
      { kind: "business_closed", business: gym.name, reason: "second_trial", note: "Same laptop" },
    ]);
    for (const body of [{}, { reason: "because", note: "" }, { reason: "fraud" }, { reason: "fraud", note: "x".repeat(301) }, { reason: "fraud", note: "", gymId: gym.id }]) {
      expect((await pressClose(gym, body)).statusCode).toBe(400);
    }
    for (const id of [randomUUID(), "not-an-id"]) {
      expect((await pressClose({ id })).statusCode).toBe(404);
      expect((await pressOpen({ id })).statusCode).toBe(404);
    }
    expect((await rowOf(gym)).closure).toBeNull();
  });

  it("the worker sends nothing for it, no plan reminder and no notification, and its website is gone", SLOW, async () => {
    const { gym, sub } = await payingPaddle({ endsIn: 3 * DAY });
    const member = await makePerson("Member");
    await join(member, gym);
    const trainer = await makePerson("Trainer");
    await staff(trainer, gym, "trainer");
    const [family] = await sql<{ family_id: string }[]>`SELECT family_id FROM refresh_tokens WHERE user_id = ${member.userId} AND revoked_at IS NULL LIMIT 1`;
    await sql`UPDATE refresh_tokens SET client = 'phone' WHERE family_id = ${family?.family_id ?? null}`;
    await sql`INSERT INTO push_tokens (user_id, token, platform, family_id) VALUES (${member.userId}, ${`a14b-${randomUUID()}`}, 'android', ${family?.family_id ?? null})`;
    const notified = async () => (await liveTokens(sql, member.userId, new Date(), "gym_messages", gym.id)).length;
    await sql`INSERT INTO gym_pages (gym_id, shown) VALUES (${gym.id}, true) ON CONFLICT (gym_id) DO UPDATE SET shown = true`;
    const website = async () => (await call({ url: `/v1/public/gyms/${gym.slug}` })).statusCode;
    expect(await website()).toBe(200);
    const onNow = await notified();
    await close(gym);
    expect(paddle.renews(sub)).toBe(false);
    expect({ onNow, closed: await notified() }).toEqual({ onNow: 1, closed: 0 });
    expect(await website()).toBe(404);
    expect(await gymHasLivePlan(sql, gym.id)).toBe(false);
    const reminded = await sql.begin(async (tx) => (await claimPlanEndReminders(tx, { now: new Date(), week: 7 * DAY, day: DAY, limit: 500 })).map((r) => r.gymId));
    expect(reminded).not.toContain(gym.id);
    await open(gym);
    expect(await notified()).toBe(1);
    expect(await website()).toBe(200);
  });

  it("every place that asks which business somebody is a member of leaves a closed one out, and has it back", SLOW, async () => {
    const { gym } = await onTrial();
    const member = await makePerson("Member");
    await join(member, gym);
    const onAdminPage = async () => {
      const seen = async (query: string) => adminPeopleResponseSchema.parse((await asAdmin({ url: `/v1/admin/people?search=${encodeURIComponent(member.email)}${query}` })).json()).people.find((p) => p.id === member.userId);
      return { listed: (await seen("&show=business")) !== undefined, names: (await seen(""))?.gyms };
    };
    const asked = async () => ({
      routes: await geoGymId(sql, member.userId),
      scans: await scanGymId(sql, member.userId),
      packs: await memberOfPayingBusiness(sql, member.userId),
      settings: (await businessesGiving(sql, member.userId)).map((b) => b.id),
      mealPlans: (await liveGymsOf(sql, member.userId)).map((g) => g.gymId),
      listed: (await onAdminPage()).listed,
    });
    const theirs = { routes: gym.id, scans: gym.id, packs: true, settings: [gym.id], mealPlans: [gym.id], listed: true };
    expect(await asked()).toEqual(theirs);
    expect((await onAdminPage()).names).toEqual([gym.name]);
    await close(gym);
    expect(await asked()).toEqual({ routes: null, scans: null, packs: false, settings: [], mealPlans: [], listed: false });
    expect((await onAdminPage()).names).toEqual([]);
    await open(gym);
    expect(await asked()).toEqual(theirs);
    expect((await onAdminPage()).names).toEqual([gym.name]);
  });

  it("an owner who deletes their account leaves nothing to open, and Kd's note goes with them", SLOW, async () => {
    const { owner, gym } = await onTrial();
    await close(gym, { reason: "fraud", note: "Rang Maya about it" });
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${owner.userId}`;
    expect((await rowOf(gym)).closure).toMatchObject({ canOpen: false });
    expect(said(await pressOpen(gym))).toMatchObject({ status: 409, error: "owner_gone" });
    expect((await rowOf(gym)).closure).not.toBeNull();
    await sql.begin((tx) => deleteAddressKeyedRows(tx, owner.userId));
    expect(await sql`SELECT note, told_user_ids, reason FROM admin_closures WHERE gym_id = ${gym.id}`).toEqual([{ note: "", told_user_ids: [], reason: "fraud" }]);
  });

  it("a payment landing as Kd presses Close is stopped too, whichever takes the business's row first", SLOW, async () => {
    const { gym, sub } = await payingPaddle();
    // Its payment is being written as Kd presses: before, nobody could see a plan here.
    const [plan] = await sql<Record<string, unknown>[]>`DELETE FROM subscriptions WHERE owner_id = ${gym.id} RETURNING *`;
    let release: () => void = () => undefined;
    const held = new Promise<void>((done) => (release = done));
    const landing = sql.begin(async (tx) => {
      await lockOrgRow(tx, gym.id);
      await tx`INSERT INTO subscriptions ${tx(plan as Record<string, string>)}`;
      await held;
    });
    const pressed = pressClose(gym);
    await new Promise((done) => setTimeout(done, 150));
    expect((await sql<{ status: string }[]>`SELECT status FROM gyms WHERE id = ${gym.id}`)[0]?.status).toBe("active");
    release();
    await landing;
    expect(adminCloseResponseSchema.parse((await pressed).json())).toMatchObject({ took: true, plan: "stopped", business: { closure: { planCarriesOn: true } } });
    expect(paddle.renews(sub)).toBe(false);
    // And one that lands just after: set aside at once, and its money goes back.
    const after = await payingPaddle();
    await sql`DELETE FROM subscriptions WHERE owner_id = ${after.gym.id}`;
    await close(after.gym);
    expect(await applyPaddleSubscription(billing, after.sub)).toBe("set_aside");
    expect(await gymHasLivePlan(sql, after.gym.id)).toBe(false);
  });

  it("have a look: the worker's list, newest free trial first; cleared, it stays cleared until there is a new clue; it goes with the free trial or the business", SLOW, async () => {
    const city = `Lookville ${randomUUID().slice(0, 8)}`;
    const older = await onTrial({ name: "Iron Temple Gym", city });
    await sql`UPDATE subscriptions SET status = 'expired', ended_at = now(), trial_ends_at = now() - interval '1 day' WHERE owner_id = ${older.gym.id}`;
    await sql`UPDATE gyms SET created_at = now() - interval '60 days' WHERE id = ${older.gym.id}`;
    const newer = await onTrial({ name: "Iron Temple Fitness", city });
    const looks = async () => {
      const all = adminLooksResponseSchema.parse((await asAdmin({ url: "/v1/admin/looks" })).json());
      return { total: all.total, mine: all.looks.filter((l) => l.city === city) };
    };
    expect((await looks()).mine).toEqual([]);
    await keepTrialLooks(sql, new Date());
    const first = await looks();
    expect(first.mine).toMatchObject([{ gymId: newer.gym.id, name: "Iron Temple Fitness", ownerEmail: newer.owner.email, clues: [{ kind: "name_city", gymId: older.gym.id, name: "Iron Temple Gym", plan: "trial_ended" }], business: { id: newer.gym.id, plan: { kind: "trial" } } }]);
    expect(first.total).toBeGreaterThanOrEqual(1);
    const clear = (gymId: string, clues: unknown) => asAdmin({ method: "POST", url: `/v1/admin/looks/${gymId}/clear`, body: { clues } });
    const seen = first.mine[0]?.clues.map(({ kind, gymId }) => ({ kind, gymId })) ?? [];
    expect((await clear(newer.gym.id, seen)).statusCode).toBe(200);
    expect((await clear(newer.gym.id, seen)).statusCode).toBe(200);
    expect((await looks()).mine).toEqual([]);
    await keepTrialLooks(sql, new Date());
    expect((await looks()).mine).toEqual([]);
    expect((await sql`SELECT 1 FROM audit_log WHERE target_id = ${newer.gym.id} AND action = 'admin.look_cleared'`).length).toBe(1);
    // Another older business of the same name: a clue he has not seen.
    const another = await onTrial({ name: "The Iron Temple", city });
    await sql`UPDATE gyms SET created_at = now() - interval '50 days' WHERE id = ${another.gym.id}`;
    await keepTrialLooks(sql, new Date());
    expect((await looks()).mine.find((l) => l.gymId === newer.gym.id)?.clues.length).toBe(2);
    // Cleared from a page that showed only the first clue: the other is still to be seen.
    expect((await clear(newer.gym.id, seen)).statusCode).toBe(200);
    await keepTrialLooks(sql, new Date());
    expect((await looks()).mine.map((l) => l.gymId)).toContain(newer.gym.id);
    // Closed, it is gone at once, before the worker's next hour; and so is one whose free trial ended.
    await close(newer.gym);
    expect((await looks()).mine.map((l) => l.gymId)).not.toContain(newer.gym.id);
    await open(newer.gym);
    expect((await looks()).mine.map((l) => l.gymId)).toContain(newer.gym.id);
    // Cleared, closed over the worker's hours and opened again: what he cleared stays cleared.
    const both = (await looks()).mine.find((l) => l.gymId === newer.gym.id)?.clues.map(({ kind, gymId }) => ({ kind, gymId })) ?? [];
    expect((await clear(newer.gym.id, both)).statusCode).toBe(200);
    await close(newer.gym);
    await keepTrialLooks(sql, new Date());
    await open(newer.gym);
    await keepTrialLooks(sql, new Date());
    expect((await looks()).mine.map((l) => l.gymId)).not.toContain(newer.gym.id);
    // An older business Kd closed says so, before anything about its plan.
    await sql`UPDATE trial_looks SET cleared_at = NULL WHERE gym_id = ${newer.gym.id}`;
    await close(another.gym);
    const clues = (await looks()).mine.find((l) => l.gymId === newer.gym.id)?.clues ?? [];
    expect(new Map(clues.map((c) => [c.gymId, c.plan]))).toEqual(new Map([[older.gym.id, "trial_ended"], [another.gym.id, "closed"]]));
    // Cleared, its free trial over for many of the worker's hours, and started again: still cleared, until there is a new clue.
    const known = (await looks()).mine.find((l) => l.gymId === newer.gym.id)?.clues.map(({ kind, gymId }) => ({ kind, gymId })) ?? [];
    expect((await clear(newer.gym.id, known)).statusCode).toBe(200);
    const trial = (over: boolean) => sql`UPDATE subscriptions SET status = ${over ? "expired" : "trialing"}, ended_at = ${over ? new Date() : null} WHERE owner_id = ${newer.gym.id}`;
    await trial(true);
    expect((await looks()).mine.map((l) => l.gymId)).not.toContain(newer.gym.id);
    await keepTrialLooks(sql, new Date());
    await trial(false);
    await keepTrialLooks(sql, new Date());
    expect((await looks()).mine.map((l) => l.gymId)).not.toContain(newer.gym.id);
    // One he never cleared goes with its free trial.
    await sql`UPDATE trial_looks SET cleared_at = NULL, cleared_clues = '[]' WHERE gym_id = ${newer.gym.id}`;
    await trial(true);
    await keepTrialLooks(sql, new Date());
    expect((await sql`SELECT 1 FROM trial_looks WHERE gym_id = ${newer.gym.id}`).length).toBe(0);
    for (const body of [{}, { clues: [] }, { clues: [{ kind: "guess", gymId: older.gym.id }] }]) {
      expect((await asAdmin({ method: "POST", url: `/v1/admin/looks/${newer.gym.id}/clear`, body })).statusCode).toBe(400);
    }
  });
});
