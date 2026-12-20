// Health screening, Safe mode and the consent log (ROADMAP Stage 1 item 3b)
// against REAL Postgres. DATABASE_URL-gated; needs migration 0025.
// Covers, per route: the happy path, a validation failure, and the cross-user
// denial (CLAUDE.md §4) — plus the rules that matter: Safe mode and "no
// calorie cut" are DERIVED on the server from the stored answer, the macro
// rings' number stops cutting for a yes, saving again changes everything at
// once, the consent row carries the wording verbatim, and an unknown wording
// version is refused. The profile's sign-up note flag (ROADMAP 4d) is read from
// this log, so its tests live here too.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { CURRENT_DISCLAIMER_VERSION, CURRENT_PARENT_VERSION, DISCLAIMER_WORDINGS, PRIVACY_VERSION, SIGN_UP_NOTES_KEPT, TERMS_VERSION } from "@app/shared";
import type { ConsentPurpose } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailSender } from "../src/modules/auth/email.js";
import type { UsersEmailSender } from "../src/modules/users/email.js";
import { insertConsent, upsertHealthScreening } from "../src/modules/users/repo.js";
import { CONSENT_LIST_LIMIT, getPlanHealth } from "../src/modules/users/service.js";
import { ageFirst, setAge } from "./setAge.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "ofp-test-secret-0123456789abcdef-32", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;

const silentAuthSender = (): EmailSender => ({
  sendVerificationEmail: () => Promise.resolve(),
  sendPasswordResetEmail: () => Promise.resolve(),
  sendSignInCodeEmail: () => Promise.resolve(),
});
const deleteCodes: string[] = [];
const capturingUsersSender = (): UsersEmailSender => ({
  sendAccountDeletionEmail: () => Promise.resolve(),
  sendAccountDeleteCodeEmail: (_e, code) => {
    deleteCodes.push(code);
    return Promise.resolve();
  },
});

let ipCounter = 0;
const nextIp = () => `10.8.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }) =>
  Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));

/** The golden person of users.onboarding.routes.test.ts as one onboarding
 *  save: a plan that burns 1,817 kcal a day and cuts 550 of them (eat 1,267). */
const LOSING_ANSWERS = {
  weightGoal: "lose",
  age: 30,
  gender: "female",
  heightCm: 165,
  weightKg: 70,
  targetWeightKg: 65,
  pace: "steady",
  dayActivity: "sitting",
  trainingDays: 3,
  sessionMinutes: 45,
};

const UNANSWERED = {
  answered: false,
  hasCondition: null,
  checkFirst: null,
  safeMode: false,
  noCalorieCut: false,
  updatedAt: null,
};

d("health screening + consent routes (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const inject = (opts: {
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    url: string;
    body?: unknown;
    cookies?: Record<string, string>;
    /** A FIXED address, for the one test about a shared connection. Everything
     *  else takes nextIp() so only the per-person dimension can trip. */
    ip?: string;
  }) =>
    api().inject({
      method: opts.method,
      url: opts.url,
      remoteAddress: opts.ip ?? nextIp(),
      headers: opts.body !== undefined ? { "content-type": "application/json" } : {},
      cookies: opts.cookies ?? {},
      ...(opts.body !== undefined ? { payload: JSON.stringify(opts.body) } : {}),
    });

  const makeUser = async (email: string) => {
    const reg = await inject({
      method: "POST",
      url: "/v1/auth/register",
      body: { email, password: PASSWORD, displayName: "HS Fixture" },
    });
    expect(reg.statusCode).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    const login = await inject({ method: "POST", url: "/v1/auth/login", body: { email, password: PASSWORD } });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login) };
  };

  const getScreening = async (cookies: Record<string, string>) => {
    const res = await inject({ method: "GET", url: "/v1/users/me/health-screening", cookies });
    expect(res.statusCode).toBe(200);
    return (JSON.parse(res.body) as { healthScreening: Record<string, unknown> }).healthScreening;
  };
  const putScreening = async (cookies: Record<string, string>, body: unknown) =>
    inject({ method: "PUT", url: "/v1/users/me/health-screening", body, cookies });

  beforeAll(async () => {
    // consent_log has NO cascade (kept as proof) — clear it first, then users;
    // user_health_screenings cascades. Sign-in codes are keyed on the ADDRESS,
    // not the user, and carry a sixty-second resend gap, so without this line
    // a second run inside a minute 429s at the delete-code step.
    await sql`DELETE FROM consent_log WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'hs-%@example.com')`;
    await sql`DELETE FROM users WHERE email LIKE 'hs-%@example.com'`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE 'hs-%@example.com'`;
    app = await buildApp(loadConfig(baseEnv), {
      emailSender: silentAuthSender(),
      usersEmailSender: capturingUsersSender(),
    });
  }, 60_000);

  afterAll(async () => {
    if (app !== undefined) await app.close();
    await sql.end({ timeout: 5 });
  });

  it("every route requires authentication", { timeout: 30_000 }, async () => {
    expect((await inject({ method: "GET", url: "/v1/users/me/health-screening" })).statusCode).toBe(401);
    expect((await putScreening({}, { hasCondition: false })).statusCode).toBe(401);
    expect((await inject({ method: "GET", url: "/v1/users/me/consents" })).statusCode).toBe(401);
    expect(
      (await inject({ method: "POST", url: "/v1/users/me/consents", body: { purpose: "sign_up", wordingVersion: "v1", appVersion: "web-test" } })).statusCode,
    ).toBe(401);
  });

  it("reads the UNANSWERED screening before the health screen — no row is not a 404, and no rule applies", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-empty@example.com");
    expect(await getScreening(cookies)).toEqual(UNANSWERED);
    expect(await getPlanHealth(sql, userId)).toBeNull();
  });

  it("a NO stores a no: nothing derived, no calorie cut held, no Safe mode", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-no@example.com");
    const res = await putScreening(cookies, { hasCondition: false });
    expect(res.statusCode).toBe(200);
    const s = (JSON.parse(res.body) as { healthScreening: Record<string, unknown> }).healthScreening;
    expect(s).toMatchObject({ answered: true, hasCondition: false, checkFirst: null, safeMode: false, noCalorieCut: false });
    expect(typeof s["updatedAt"]).toBe("string");
    expect(await getScreening(cookies)).toEqual(s);
    expect(await getPlanHealth(sql, userId)).toEqual({ hasCondition: false, safeMode: false });
    // `checkFirst: null` spelled out is the same no.
    expect((await putScreening(cookies, { hasCondition: false, checkFirst: null })).statusCode).toBe(200);
  });

  it("a YES with 'cleared': no calorie cut, but NOT Safe mode; the plan health says so", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-cleared@example.com");
    const res = await putScreening(cookies, { hasCondition: true, checkFirst: "cleared" });
    expect(res.statusCode).toBe(200);
    expect(await getScreening(cookies)).toMatchObject({
      answered: true,
      hasCondition: true,
      checkFirst: "cleared",
      safeMode: false,
      noCalorieCut: true,
    });
    expect(await getPlanHealth(sql, userId)).toEqual({ hasCondition: true, safeMode: false });
  });

  it("a YES with 'not yet' is Safe mode AND no calorie cut — derived on the server, whatever the screen sends", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-notyet@example.com");
    const res = await putScreening(cookies, { hasCondition: true, checkFirst: "not_yet" });
    expect(res.statusCode).toBe(200);
    expect(await getScreening(cookies)).toMatchObject({ safeMode: true, noCalorieCut: true, checkFirst: "not_yet" });
    expect(await getPlanHealth(sql, userId)).toEqual({ hasCondition: true, safeMode: true });
    // The derived flags are NOT accepted from a client: the body is strict.
    const forged = await putScreening(cookies, { hasCondition: true, checkFirst: "not_yet", safeMode: false });
    expect(forged.statusCode).toBe(400);
    expect(await getScreening(cookies)).toMatchObject({ safeMode: true });
  });

  it("saving again changes the person's settings, and everything reading them updates at once (Kd 2026-09-09)", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-change@example.com");
    expect((await putScreening(cookies, { hasCondition: true, checkFirst: "not_yet" })).statusCode).toBe(200);
    expect(await getScreening(cookies)).toMatchObject({ safeMode: true, noCalorieCut: true });
    // Cleared later by a professional.
    expect((await putScreening(cookies, { hasCondition: true, checkFirst: "cleared" })).statusCode).toBe(200);
    expect(await getScreening(cookies)).toMatchObject({ safeMode: false, noCalorieCut: true });
    expect(await getPlanHealth(sql, userId)).toEqual({ hasCondition: true, safeMode: false });
    // The condition is gone.
    expect((await putScreening(cookies, { hasCondition: false })).statusCode).toBe(200);
    expect(await getScreening(cookies)).toMatchObject({ safeMode: false, noCalorieCut: false, checkFirst: null });
    // One row throughout.
    const rows = await sql<{ n: string }[]>`
      SELECT count(*)::text AS n FROM user_health_screenings WHERE user_id = ${userId}`;
    expect(rows[0]?.n).toBe("1");
  });

  it("PUT is a full replace: the same body twice yields the same answer, and the second save is a real write (updatedAt moves)", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-idem@example.com");
    const body = { hasCondition: true, checkFirst: "cleared" };
    const first = await putScreening(cookies, body);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const second = await putScreening(cookies, body);
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    const parse = (raw: string) => (JSON.parse(raw) as { healthScreening: Record<string, unknown> }).healthScreening;
    const [a, b] = [parse(first.body), parse(second.body)];
    const { updatedAt: aAt, ...aRest } = a;
    const { updatedAt: bAt, ...bRest } = b;
    expect(bRest).toEqual(aRest);
    // ON CONFLICT … DO UPDATE, not DO NOTHING: the second save is written.
    expect(String(bAt) > String(aAt)).toBe(true);
    const rows = await sql<{ n: string }[]>`
      SELECT count(*)::text AS n FROM user_health_screenings WHERE user_id = ${userId}`;
    expect(rows[0]?.n).toBe("1");
  });

  it("refuses every contradiction and every stray field, and writes nothing", { timeout: 30_000 }, async () => {
    const { cookies } = await makeUser("hs-invalid@example.com");
    const bad: unknown[] = [
      { hasCondition: true }, // a yes must choose
      { hasCondition: true, checkFirst: null },
      { hasCondition: false, checkFirst: "cleared" }, // nothing to be cleared of
      { hasCondition: false, checkFirst: "not_yet" },
      { hasCondition: true, checkFirst: "maybe" },
      { hasCondition: "yes", checkFirst: "cleared" },
      { hasCondition: true, checkFirst: "cleared", pregnant: true }, // no named condition, ever
      {},
    ];
    for (const body of bad) {
      const res = await putScreening(cookies, body);
      expect(res.statusCode, `expected 400 for ${JSON.stringify(body)}`).toBe(400);
    }
    expect(await getScreening(cookies)).toEqual(UNANSWERED);
  });

  it("the database refuses the contradiction too, for any writer that skips the contract", { timeout: 30_000 }, async () => {
    const { userId } = await makeUser("hs-check@example.com");
    const refused = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: "23514" });
    await refused(sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first) VALUES (${userId}, true, NULL)`);
    await refused(sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first) VALUES (${userId}, false, 'cleared')`);
    await refused(sql`INSERT INTO user_health_screenings (user_id, has_condition, check_first) VALUES (${userId}, true, 'maybe')`);
  });

  it("isolates users: A's screening is invisible to B and unaffected by B's writes", { timeout: 30_000 }, async () => {
    const a = await makeUser("hs-tenant-a@example.com");
    const b = await makeUser("hs-tenant-b@example.com");
    expect((await putScreening(a.cookies, { hasCondition: true, checkFirst: "not_yet" })).statusCode).toBe(200);
    expect((await putScreening(b.cookies, { hasCondition: false })).statusCode).toBe(200);
    expect(await getScreening(a.cookies)).toMatchObject({ hasCondition: true, safeMode: true });
    expect(await getScreening(b.cookies)).toMatchObject({ hasCondition: false, safeMode: false });
    const rows = await sql<{ user_id: string; has_condition: boolean }[]>`
      SELECT user_id, has_condition FROM user_health_screenings
      WHERE user_id IN (${a.userId}, ${b.userId}) ORDER BY has_condition`;
    expect(rows).toEqual([
      { user_id: b.userId, has_condition: false },
      { user_id: a.userId, has_condition: true },
    ]);
  });

  it("the macro rings' number stops cutting calories for a yes — the live screen honours the rule today", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-targets@example.com");
    expect((await inject({ method: "PATCH", url: "/v1/users/me/onboarding", body: await ageFirst(sql, userId, LOSING_ANSWERS), cookies })).statusCode).toBe(200);
    const targets = async () => {
      const res = await inject({ method: "GET", url: "/v1/nutrition/targets", cookies });
      expect(res.statusCode).toBe(200);
      return (JSON.parse(res.body) as { targets: { tdee: number; kcal: number; noCalorieCut: boolean } }).targets;
    };
    // Before the screen: the plan's 550 cut.
    expect(await targets()).toMatchObject({ tdee: 1817, kcal: 1267, noCalorieCut: false });
    // A yes, cleared: no cut — eat the daily burn.
    expect((await putScreening(cookies, { hasCondition: true, checkFirst: "cleared" })).statusCode).toBe(200);
    expect(await targets()).toMatchObject({ tdee: 1817, kcal: 1817, noCalorieCut: true });
    // A yes, not yet: the same.
    expect((await putScreening(cookies, { hasCondition: true, checkFirst: "not_yet" })).statusCode).toBe(200);
    expect(await targets()).toMatchObject({ kcal: 1817, noCalorieCut: true });
    // Back to no: the cut returns.
    expect((await putScreening(cookies, { hasCondition: false })).statusCode).toBe(200);
    expect(await targets()).toMatchObject({ kcal: 1267, noCalorieCut: false });
  });

  it("the macro rings' number never cuts calories under 18, with a NO on the health screen (RULINGS 2026-09-07)", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-teen@example.com");
    expect((await putScreening(cookies, { hasCondition: false })).statusCode).toBe(200);
    expect((await inject({ method: "PATCH", url: "/v1/users/me/onboarding", body: await ageFirst(sql, userId, LOSING_ANSWERS), cookies })).statusCode).toBe(200);
    // The age is the date of birth's since 14e-i.
    const targetsAt = async (age: number) => {
      await setAge(sql, userId, age);
      const res = await inject({ method: "GET", url: "/v1/nutrition/targets", cookies });
      expect(res.statusCode).toBe(200);
      return (JSON.parse(res.body) as { targets: { tdee: number; kcal: number; noCalorieCut: boolean } }).targets;
    };
    // 16: resting 10·70 + 6.25·165 − 5·16 − 161 = 1490.25 → 1490; × 1.2 = 1788;
    // + 113 training = 1901 — the whole daily burn, no cut, and it says so.
    expect(await targetsAt(16)).toEqual(expect.objectContaining({ tdee: 1901, kcal: 1901, noCalorieCut: true }));
    expect(await targetsAt(17)).toMatchObject({ tdee: 1895, kcal: 1895, noCalorieCut: true });
    // 18 is an adult for this rule: the cut runs (1889 − 550).
    expect(await targetsAt(18)).toMatchObject({ tdee: 1889, kcal: 1339, noCalorieCut: false });
  });

  it("a soft-deleted person's session is refused before any write (401), and the tables stay empty", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-deleted@example.com");
    expect((await inject({ method: "POST", url: "/v1/users/me/delete-code", cookies })).statusCode).toBe(200);
    const code = deleteCodes[deleteCodes.length - 1];
    expect((await inject({ method: "DELETE", url: "/v1/users/me", cookies, body: { code } })).statusCode).toBe(200);
    expect((await putScreening(cookies, { hasCondition: false })).statusCode).toBe(401);
    expect(
      (await inject({ method: "POST", url: "/v1/users/me/consents", body: { purpose: "sign_up", wordingVersion: "v1", appVersion: "web-test" }, cookies })).statusCode,
    ).toBe(401);
    const s = await sql<{ n: string }[]>`SELECT count(*)::text AS n FROM user_health_screenings WHERE user_id = ${userId}`;
    const c = await sql<{ n: string }[]>`SELECT count(*)::text AS n FROM consent_log WHERE user_id = ${userId}`;
    expect(s[0]?.n).toBe("0");
    expect(c[0]?.n).toBe("0");
  });

  it("the repo's active-only inserts refuse a soft-deleted user on their own — the guard the route never reaches", { timeout: 30_000 }, async () => {
    const { userId } = await makeUser("hs-deleted-repo@example.com");
    // Prove the guard has something to guard: the same calls succeed while active.
    expect(await upsertHealthScreening(sql, userId, { hasCondition: false, checkFirst: null })).not.toBeNull();
    await sql`DELETE FROM user_health_screenings WHERE user_id = ${userId}`;
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${userId}`;
    expect(await upsertHealthScreening(sql, userId, { hasCondition: true, checkFirst: "not_yet" })).toBeNull();
    expect(
      await insertConsent(sql, userId, { purpose: "sign_up", wordingVersion: "v1", wording: "w", appVersion: "test" }),
    ).toBeNull();
    const s = await sql<{ n: string }[]>`SELECT count(*)::text AS n FROM user_health_screenings WHERE user_id = ${userId}`;
    const c = await sql<{ n: string }[]>`SELECT count(*)::text AS n FROM consent_log WHERE user_id = ${userId}`;
    expect(s[0]?.n).toBe("0");
    expect(c[0]?.n).toBe("0");
  });

  // ── the consent log ───────────────────────────────────────────────────────

  it("records a tap with the wording VERBATIM, the app build and the time, and lists it back newest first", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-consent@example.com");
    const post = (purpose: string, appVersion = "web-0.0.1") =>
      inject({ method: "POST", url: "/v1/users/me/consents", body: { purpose, wordingVersion: "v1", appVersion }, cookies });
    const first = await post("health_step");
    expect(first.statusCode).toBe(201);
    const c1 = (JSON.parse(first.body) as { consent: Record<string, unknown> }).consent;
    expect(c1).toMatchObject({
      purpose: "health_step",
      wordingVersion: "v1",
      wording: DISCLAIMER_WORDINGS.health_step["v1"],
      appVersion: "web-0.0.1",
    });
    expect(typeof c1["id"]).toBe("string");
    expect(typeof c1["recordedAt"]).toBe("string");

    // The fitness notice is kept only by Before you start, with the date of birth (14e-i): the old app's lone tap is
    // refused, with the words that app shows, and nothing is kept.
    const lone = await post("sign_up");
    expect(lone.statusCode).toBe(409);
    expect(JSON.parse(lone.body)).toMatchObject({ error: "update_needed", message: "Update KWAZO from Google Play to continue." });
    expect((await post("plan_screen", "android-12")).statusCode).toBe(201);

    const list = await inject({ method: "GET", url: "/v1/users/me/consents", cookies });
    expect(list.statusCode).toBe(200);
    const { consents, total } = JSON.parse(list.body) as { consents: Record<string, unknown>[]; total: number };
    expect(total).toBe(2);
    expect(consents.map((c) => c["purpose"])).toEqual(["plan_screen", "health_step"]);
    expect(consents[0]).toMatchObject({ wording: DISCLAIMER_WORDINGS.plan_screen["v1"], appVersion: "android-12" });

    // The row holds the words, not a pointer to them.
    const rows = await sql<{ wording: string }[]>`
      SELECT wording FROM consent_log WHERE user_id = ${userId} AND purpose = 'health_step'`;
    expect(rows[0]?.wording).toBe(DISCLAIMER_WORDINGS.health_step["v1"]);
  });

  it("refuses an unknown wording version, a bad purpose and a stray field — a consent to words nobody showed is a record of nothing", { timeout: 30_000 }, async () => {
    const { cookies } = await makeUser("hs-consent-bad@example.com");
    const bad: { body: unknown; status: number }[] = [
      { body: { purpose: "sign_up", wordingVersion: "v99", appVersion: "web" }, status: 400 },
      { body: { purpose: "sign_up", wordingVersion: "latest", appVersion: "web" }, status: 400 },
      { body: { purpose: "marketing", wordingVersion: "v1", appVersion: "web" }, status: 400 },
      { body: { purpose: "sign_up", wordingVersion: "v1", appVersion: "" }, status: 400 },
      { body: { purpose: "sign_up", wordingVersion: "v1", appVersion: "web", wording: "my own words" }, status: 400 },
      { body: { purpose: "sign_up", wordingVersion: "v1" }, status: 400 },
    ];
    for (const { body, status } of bad) {
      const res = await inject({ method: "POST", url: "/v1/users/me/consents", body, cookies });
      expect(res.statusCode, `expected ${String(status)} for ${JSON.stringify(body)}`).toBe(status);
    }
    const list = await inject({ method: "GET", url: "/v1/users/me/consents", cookies });
    expect(JSON.parse(list.body)).toEqual({ consents: [], total: 0 });
  });

  it("lists one capped page and says how many there are in all, so a short list never passes for the whole record", { timeout: 30_000 }, async () => {
    const { userId, cookies } = await makeUser("hs-consent-many@example.com");
    const n = CONSENT_LIST_LIMIT + 1;
    // Straight into the table: the route's own ceiling is thirty an hour.
    await sql`
      INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version, recorded_at)
      SELECT ${userId}, 'plan_screen', 'v1', 'w', 'test', now() - (g * interval '1 second')
      FROM generate_series(1, ${n}) AS g`;
    const list = await inject({ method: "GET", url: "/v1/users/me/consents", cookies });
    expect(list.statusCode).toBe(200);
    const body = JSON.parse(list.body) as { consents: unknown[]; total: number };
    expect(body.consents).toHaveLength(CONSENT_LIST_LIMIT);
    expect(body.total).toBe(n);
  });

  it("caps disclaimer taps at thirty an hour per person, without touching anyone else's", { timeout: 60_000 }, async () => {
    const a = await makeUser("hs-consent-flood@example.com");
    const b = await makeUser("hs-consent-calm@example.com");
    const tap = (cookies: Record<string, string>) =>
      inject({ method: "POST", url: "/v1/users/me/consents", body: { purpose: "plan_screen", wordingVersion: "v1", appVersion: "web" }, cookies });
    // Every request arrives from a fresh IP (nextIp), so only the per-person bucket can trip.
    for (let i = 0; i < 30; i += 1) expect((await tap(a.cookies)).statusCode, `tap ${String(i + 1)}`).toBe(201);
    const refused = await tap(a.cookies);
    expect(refused.statusCode).toBe(429);
    expect((JSON.parse(refused.body) as { error: string }).error).toBe("rate_limited");
    expect((await tap(b.cookies)).statusCode).toBe(201);
    const rows = await sql<{ n: string }[]>`SELECT count(*)::text AS n FROM consent_log WHERE user_id = ${a.userId}`;
    expect(rows[0]?.n).toBe("30");
  });

  // The case the test above is deliberately blind to (it gives every request a
  // fresh IP), and the one the limiter got wrong: `max: 30` with no `ipMax`
  // capped the ADDRESS at thirty too, so on a gym's one connection the
  // ELEVENTH person to onboard could not record their disclaimer tap — and
  // cannot finish signing up without it. Eleven people, three taps each, one
  // address: 33 requests, all of which must be served.
  it("does NOT throttle a gym: eleven people onboarding from ONE address all record their taps", { timeout: 90_000 }, async () => {
    const gymIp = "203.0.113.42";
    const people = [];
    for (let i = 0; i < 11; i += 1) people.push(await makeUser(`hs-consent-nat-${String(i)}@example.com`));
    const codes: number[] = [];
    for (const person of people) {
      // The fitness notice is kept by Before you start since 14e-i; the health step's tap twice keeps the count at 33.
      for (const purpose of ["health_step", "plan_screen", "health_step"]) {
        const res = await inject({
          method: "POST",
          url: "/v1/users/me/consents",
          body: { purpose, wordingVersion: "v1", appVersion: "web" },
          cookies: person.cookies,
          ip: gymIp,
        });
        codes.push(res.statusCode);
      }
    }
    expect(codes).toEqual(Array.from({ length: 33 }, () => 201));
  });

  it("isolates users: A's consents are never in B's list, and B cannot write into A's", { timeout: 30_000 }, async () => {
    const a = await makeUser("hs-consent-a@example.com");
    const b = await makeUser("hs-consent-b@example.com");
    expect(
      (await inject({ method: "POST", url: "/v1/users/me/consents", body: { purpose: "health_step", wordingVersion: "v1", appVersion: "web" }, cookies: a.cookies })).statusCode,
    ).toBe(201);
    const bList = await inject({ method: "GET", url: "/v1/users/me/consents", cookies: b.cookies });
    expect((JSON.parse(bList.body) as { consents: unknown[] }).consents).toEqual([]);
    const aList = await inject({ method: "GET", url: "/v1/users/me/consents", cookies: a.cookies });
    expect((JSON.parse(aList.body) as { consents: unknown[] }).consents).toHaveLength(1);
    const rows = await sql<{ user_id: string }[]>`
      SELECT user_id FROM consent_log WHERE user_id IN (${a.userId}, ${b.userId})`;
    expect(rows).toEqual([{ user_id: a.userId }]);
  });

  // ── the sign-up note's gate (ROADMAP 4d) ──────────────────────────────────
  // The screens show "Before you start" to a signed-in person until the
  // profile says the note has been ticked. Only one tap may say so: THIS
  // person's, on THE SIGN-UP NOTE, in the words shown TODAY.

  const agreedFlag = async (cookies: Record<string, string>) => {
    const res = await inject({ method: "GET", url: "/v1/users/me", cookies });
    expect(res.statusCode).toBe(200);
    return (JSON.parse(res.body) as { user: { signUpDisclaimerAgreed: unknown } }).user.signUpDisclaimerAgreed;
  };
  const tap = (cookies: Record<string, string>, purpose: ConsentPurpose, wordingVersion: string) =>
    inject({ method: "POST", url: "/v1/users/me/consents", body: { purpose, wordingVersion, appVersion: "web-test" }, cookies });
  /** A consent row put straight into the log, as Before you start keeps it. */
  const keep = async (userId: string, purpose: string, version: string) => {
    await sql`INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version) VALUES (${userId}, ${purpose}, ${version}, 'kept words', 'web-test')`;
  };
  /** Before you start for an adult in London (14e-i): the date of birth and today's agreements, together. */
  const start = (cookies: Record<string, string>) =>
    inject({
      method: "POST",
      url: "/v1/users/me/start",
      cookies,
      body: {
        dateOfBirth: "1994-04-21",
        timeZone: "Europe/London",
        locale: "en-GB",
        agreed: { note: CURRENT_DISCLAIMER_VERSION.sign_up, terms: TERMS_VERSION, privacy: PRIVACY_VERSION },
        appVersion: "web-test",
      },
    });

  it("a new account has not given Before you start; a tap on the note alone no longer opens it, the start does, in the PATCH reply too (14e-i)", { timeout: 30_000 }, async () => {
    const { cookies } = await makeUser("hs-note-new@example.com");
    expect(await agreedFlag(cookies)).toBe(false);

    expect((await tap(cookies, "sign_up", CURRENT_DISCLAIMER_VERSION.sign_up)).statusCode).toBe(409);
    expect(await agreedFlag(cookies)).toBe(false);
    expect((await start(cookies)).statusCode).toBe(200);
    expect(await agreedFlag(cookies)).toBe(true);

    const patched = await inject({ method: "PATCH", url: "/v1/users/me", body: { displayName: "Note Ticked" }, cookies });
    expect(patched.statusCode).toBe(200);
    expect((JSON.parse(patched.body) as { user: Record<string, unknown> }).user).toMatchObject({
      displayName: "Note Ticked",
      signUpDisclaimerAgreed: true,
    });
  });

  it("older words, another screen's note or someone else's tap never count as ticking it", { timeout: 30_000 }, async () => {
    const a = await makeUser("hs-note-a@example.com");
    const b = await makeUser("hs-note-b@example.com");

    // Words the note no longer shows: new words are asked for once more.
    // v5 is not among them: it said more than today's line, so it still stands (43b; users.start.routes.test.ts).
    expect(SIGN_UP_NOTES_KEPT).toEqual(["v5", "v6"]);
    const older = Object.keys(DISCLAIMER_WORDINGS.sign_up).filter((v) => !["v5", "v6"].includes(v));
    expect(older.length).toBeGreaterThan(0);
    for (const version of older) await keep(a.userId, "sign_up", version);
    expect(await agreedFlag(a.cookies)).toBe(false);

    // The health step's and the plan's notes, in today's words.
    expect((await tap(a.cookies, "health_step", CURRENT_DISCLAIMER_VERSION.health_step)).statusCode).toBe(201);
    expect((await tap(a.cookies, "plan_screen", CURRENT_DISCLAIMER_VERSION.plan_screen)).statusCode).toBe(201);
    expect(await agreedFlag(a.cookies)).toBe(false);

    // The same two notes in the sign-up note's version, put straight into the
    // log: the route takes only a note's own versions, and today neither note
    // has that one, so without these rows the note itself is never checked.
    for (const purpose of ["health_step", "plan_screen"]) {
      await sql`
        INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
        VALUES (${a.userId}, ${purpose}, ${CURRENT_DISCLAIMER_VERSION.sign_up}, 'another note', 'web-test')`;
    }
    expect(await agreedFlag(a.cookies)).toBe(false);

    // A date of birth alone, with no agreement to today's Terms and Privacy Policy, is not enough either.
    await sql`UPDATE users SET date_of_birth = '1994-04-21' WHERE id = ${a.userId}`;
    await keep(a.userId, "sign_up", CURRENT_DISCLAIMER_VERSION.sign_up);
    expect(await agreedFlag(a.cookies)).toBe(false);

    // Under 18 by the date of birth, with the notice and both documents in today's words but no parent's agreement:
    // still not through; the parent's agreement in today's words opens it.
    await keep(a.userId, "terms", TERMS_VERSION);
    await keep(a.userId, "privacy", PRIVACY_VERSION);
    expect(await agreedFlag(a.cookies)).toBe(true);
    await sql`UPDATE users SET date_of_birth = ((now() AT TIME ZONE 'UTC')::date - interval '17 years')::date WHERE id = ${a.userId}`;
    expect(await agreedFlag(a.cookies)).toBe(false);
    await keep(a.userId, "parent", CURRENT_PARENT_VERSION);
    expect(await agreedFlag(a.cookies)).toBe(true);
    await sql`DELETE FROM consent_log WHERE user_id = ${a.userId} AND purpose IN ('terms', 'privacy', 'parent')`;
    expect(await agreedFlag(a.cookies)).toBe(false);

    // A stranger's whole start, in today's words, opens it for the stranger only.
    expect((await start(b.cookies)).statusCode).toBe(200);
    expect(await agreedFlag(b.cookies)).toBe(true);
    expect(await agreedFlag(a.cookies)).toBe(false);
  });

  it("a later date of the Terms or the Privacy Policy stops nobody who agreed to an earlier one (Kd, 2026-12-06)", { timeout: 30_000 }, async () => {
    const a = await makeUser("hs-note-later@example.com");
    await sql`UPDATE users SET date_of_birth = '1994-04-21' WHERE id = ${a.userId}`;
    await keep(a.userId, "sign_up", CURRENT_DISCLAIMER_VERSION.sign_up);
    expect(await agreedFlag(a.cookies)).toBe(false);
    // Agreed on an earlier day of both documents: through, with nothing asked again.
    await keep(a.userId, "terms", "2026-11-08");
    expect(await agreedFlag(a.cookies)).toBe(false);
    await keep(a.userId, "privacy", "2026-11-08");
    expect(await agreedFlag(a.cookies)).toBe(true);
    // The fitness notice in older words is still asked for again.
    await sql`DELETE FROM consent_log WHERE user_id = ${a.userId} AND purpose = 'sign_up'`;
    expect(await agreedFlag(a.cookies)).toBe(false);
  });

  it("the flag cannot be sent: a profile PATCH carrying it is refused and changes nothing", { timeout: 30_000 }, async () => {
    const { cookies } = await makeUser("hs-note-forged@example.com");
    const forged = await inject({ method: "PATCH", url: "/v1/users/me", body: { signUpDisclaimerAgreed: true }, cookies });
    expect(forged.statusCode).toBe(400);
    const withName = await inject({
      method: "PATCH",
      url: "/v1/users/me",
      body: { displayName: "Forger", signUpDisclaimerAgreed: true },
      cookies,
    });
    expect(withName.statusCode).toBe(400);
    expect(await agreedFlag(cookies)).toBe(false);
  });
});
