// Before you start (ROADMAP Stage 5 14e-i; Kd, 2026-12-05): the date of birth and "I agree", in one
// request. The worst thing it could do to a real person: let somebody under the app's age in, or keep
// anything about a person it turned away. Real Postgres. Every date of birth is counted back from today
// on the phone's own day, so the tests do not expire.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import {
  CURRENT_DISCLAIMER_VERSION,
  CURRENT_PARENT_VERSION,
  PRIVACY_VERSION,
  TERMS_VERSION,
  startResponseSchema,
  userProfileResponseSchema,
  type UserProfile,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createIoRedis, createMemoryRedis, type RedisLike } from "../src/redis.js";
import { proveAddress } from "./proveAddress.js";
import { AGREED_TERMS } from "./agreedTerms.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET: "users-start-routes-secret-0123456789", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

type App = Awaited<ReturnType<typeof buildApp>>;
type Cookies = Record<string, string>;

const T = 180_000;
let ipCounter = 0;
const nextIp = () => `10.92.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
const cookieMap = (res: { cookies: { name: string; value: string }[] }): Cookies =>
  Object.fromEntries(res.cookies.map((c) => [c.name, c.value]));
const redisUrl = process.env["TEST_REDIS_URL"];
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;

const NEW_YORK = "America/New_York";
const KOLKATA = "Asia/Kolkata";

/** Today on that zone's calendar, 'YYYY-MM-DD'. */
const todayIn = (zone: string): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
/** Born `years` years before today in `zone`, `days` later than that (a positive `days` is younger). */
const bornAgo = (years: number, zone: string, days = 0): string => {
  const [y, m, dd] = todayIn(zone).split("-").map(Number);
  return new Date(Date.UTC((y ?? 0) - years, (m ?? 1) - 1, (dd ?? 1) + days)).toISOString().slice(0, 10);
};

const startBody = (dateOfBirth: string, zone: string | null, locale: string | null, parent = false) => ({
  dateOfBirth,
  timeZone: zone,
  locale,
  agreed: {
    note: CURRENT_DISCLAIMER_VERSION.sign_up,
    terms: TERMS_VERSION,
    privacy: PRIVACY_VERSION,
    ...(parent ? { parent: CURRENT_PARENT_VERSION } : {}),
  },
  appVersion: "test-14e-i",
});

d("Before you start: the date of birth and the agreement (real Postgres)", { timeout: T }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 5 });
  let app: App | undefined;
  let redis: RedisLike | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const everyone: string[] = [];

  const cleanup = async () => {
    const mine = sql`SELECT id FROM gyms WHERE owner_user_id = ANY(${everyone})`;
    await sql`DELETE FROM subscriptions WHERE owner_type = 'gym' AND owner_id IN (${mine})`;
    await sql`DELETE FROM gym_waiver_signatures WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_waivers WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM audit_log WHERE gym_id IN (${mine})`;
    await sql`DELETE FROM gyms WHERE id IN (${mine})`;
    await sql`DELETE FROM consent_log WHERE user_id = ANY(${everyone})`;
    await sql`DELETE FROM audit_log WHERE target_type = 'user' AND target_id = ANY(${everyone})`;
    await sql`DELETE FROM users WHERE id = ANY(${everyone})`;
  };

  const inject = (method: "GET" | "POST", path: string, cookies: Cookies, payload?: unknown) =>
    api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      ...(payload === undefined ? {} : { headers: { "content-type": "application/json" }, payload: JSON.stringify(payload) }),
    });

  interface Person {
    userId: string;
    cookies: Cookies;
    email: string;
  }
  const signedIn = async (displayName: string): Promise<Person> => {
    const email = `start14e-t-${uniq()}@example.com`;
    const reg = await inject("POST", "/v1/auth/register", {}, { email, password: PASSWORD, displayName });
    expect(reg.statusCode, reg.body).toBe(201);
    const { userId } = JSON.parse(reg.body) as { userId: string };
    everyone.push(userId);
    await proveAddress(sql, email);
    const login = await inject("POST", "/v1/auth/login", {}, { email, password: PASSWORD });
    expect(login.statusCode).toBe(200);
    return { userId, cookies: cookieMap(login), email };
  };
  const start = (who: Person, body: unknown) => inject("POST", "/v1/users/me/start", who.cookies, body);
  const startedAs = async (who: Person, body: unknown): Promise<string> => {
    const res = await start(who, body);
    expect(res.statusCode, res.body).toBe(200);
    return startResponseSchema.parse(JSON.parse(res.body)).result;
  };
  const profileOf = async (who: Person): Promise<UserProfile> => {
    const res = await inject("GET", "/v1/users/me", who.cookies);
    expect(res.statusCode, res.body).toBe(200);
    return userProfileResponseSchema.parse(JSON.parse(res.body)).user;
  };
  const consentsOf = async (who: Person) =>
    (await sql<{ purpose: string; wording_version: string }[]>`
      SELECT purpose, wording_version FROM consent_log WHERE user_id = ${who.userId} ORDER BY purpose`).map((r) => `${r.purpose} ${r.wording_version}`);
  /** Everything a turned-away person could have left behind. */
  const leftBehind = async (who: Person) => {
    const [user] = await sql<{ status: string; email: string | null; display_name: string; date_of_birth: string | null; password: boolean }[]>`
      SELECT status, email, display_name, date_of_birth::text AS date_of_birth, (password_hash IS NOT NULL OR hash_algo IS NOT NULL) AS password
      FROM users WHERE id = ${who.userId}`;
    const count = async (table: string, column = "user_id") =>
      (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ${sql(table)} WHERE ${sql(column)} = ${who.userId}`)[0]?.n;
    return {
      user,
      consents: await count("consent_log"),
      signIns: await count("refresh_tokens"),
      profile: await count("user_fitness_profiles"),
      weighIns: await count("body_measurements"),
      health: await count("user_health_screenings"),
      tokens: await count("one_time_tokens"),
      waivers: await count("gym_waiver_signatures"),
      memberships: (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_members WHERE user_id = ${who.userId} AND removed_at IS NULL`)[0]?.n,
      codes: (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sign_in_codes WHERE email = ${who.email}`)[0]?.n,
      purged: (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM audit_log WHERE action = 'user.purged' AND target_id = ${who.userId}`)[0]?.n,
    };
  };
  const NOTHING_KEPT = {
    user: { status: "deleted", email: null, display_name: "Deleted user", date_of_birth: null, password: false },
    consents: 0,
    signIns: 0,
    profile: 0,
    weighIns: 0,
    health: 0,
    tokens: 0,
    waivers: 0,
    memberships: 0,
    codes: 0,
    purged: 1,
  };

  beforeAll(async () => {
    await cleanup();
    redis = redisUrl === undefined || redisUrl === "" ? createMemoryRedis() : createIoRedis(redisUrl);
    app = await buildApp(loadConfig(baseEnv), { redis });
    await api().ready();
  }, T);

  afterAll(async () => {
    await cleanup();
    await app?.close();
    await redis?.close();
    await sql.end({ timeout: 5 });
  }, T);

  it(
    "THE WORST THING: somebody under the app's age is turned away and nothing about them is kept: 15 in New York, 17 in India, and one day short of 16",
    async () => {
      const cases: [string, string, string, string][] = [
        ["Maya, 15, New York", bornAgo(15, NEW_YORK), NEW_YORK, "en-US"],
        ["Arjun, 17, India", bornAgo(17, KOLKATA), KOLKATA, "en-IN"],
        ["Arjun's phone left on English (United States)", bornAgo(17, KOLKATA), KOLKATA, "en-US"],
        ["Tess, 16 tomorrow, New York", bornAgo(16, NEW_YORK, 1), NEW_YORK, "en-US"],
        ["Noor, 16, a phone on UTC with no region", bornAgo(16, "UTC", -40), "UTC", "en"],
      ];
      for (const [who, dob, zone, locale] of cases) {
        const person = await signedIn(who);
        // What somebody already in the app has: a fitness profile, a tick on the old note, a weigh-in, a health answer,
        // a sign-in code not yet used and a link from an email, with the password their account was made with.
        await sql`INSERT INTO user_fitness_profiles (user_id, gender) VALUES (${person.userId}, 'female')`;
        await sql`INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
                  VALUES (${person.userId}, 'sign_up', 'v4', 'You must be 18 or older to use this app.', 'test')`;
        await sql`INSERT INTO body_measurements (user_id, measured_at, weight_kg) VALUES (${person.userId}, now(), 61)`;
        await sql`INSERT INTO user_health_screenings (user_id, has_condition) VALUES (${person.userId}, false)`;
        await sql`INSERT INTO sign_in_codes (email, purpose, code_hash, expires_at) VALUES (${person.email}, 'sign_in', ${randomUUID()}, now() + interval '10 minutes')`;
        await sql`INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at) VALUES (${person.userId}, 'password_reset', ${randomUUID()}, now() + interval '1 hour')`;
        const before = await leftBehind(person);
        expect([before.profile, before.weighIns, before.health, before.codes, (before.tokens ?? 0) > 0, before.user?.password], who).toEqual([1, 1, 1, 1, true, true]);
        expect(await startedAs(person, startBody(dob, zone, locale, true)), who).toBe("turned_away");
        expect(await leftBehind(person), who).toEqual(NOTHING_KEPT);
        // Their sign-in is over: the app shows them nothing more.
        expect((await inject("GET", "/v1/users/me", person.cookies)).statusCode, who).toBe(401);
        expect((await start(person, startBody(bornAgo(30, zone), zone, locale))).statusCode, who).toBe(401);
      }
    },
    T,
  );

  it("THE WORST THING (43b): under 18, today's one line agreed and no parent's box is refused, and an earlier tick on v5 opens nothing", async () => {
    expect(CURRENT_DISCLAIMER_VERSION.sign_up).toBe("v6");
    const mia = await signedIn("Mia Seventeen");
    await sql`INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
              VALUES (${mia.userId}, 'sign_up', 'v5', 'the old paragraph', 'test')`;
    const res = await start(mia, startBody(bornAgo(17, NEW_YORK), NEW_YORK, "en-US"));
    expect(res.statusCode, res.body).toBe(409);
    expect(JSON.parse(res.body)).toMatchObject({ error: "parent_needed" });
    const now = await profileOf(mia);
    expect([now.signUpDisclaimerAgreed, now.dateOfBirth, await consentsOf(mia)]).toEqual([false, null, ["sign_up v5"]]);
    // Her date of birth kept without a parent's agreement (an account from before the parent's box): still not through.
    await sql`UPDATE users SET date_of_birth = ${bornAgo(17, NEW_YORK)} WHERE id = ${mia.userId}`;
    await sql`INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
              VALUES (${mia.userId}, 'terms', ${TERMS_VERSION}, 'x', 'test'), (${mia.userId}, 'privacy', ${PRIVACY_VERSION}, 'x', 'test')`;
    expect((await profileOf(mia)).signUpDisclaimerAgreed).toBe(false);
  });

  it("somebody who agreed to v5's paragraph is not asked again (43b, Kd 2026-12-20); v4 is, and a new agreement is today's words", async () => {
    const kept = async (version: string): Promise<boolean> => {
      const who = await signedIn(`Kept ${version}`);
      await sql`UPDATE users SET date_of_birth = ${bornAgo(30, NEW_YORK)} WHERE id = ${who.userId}`;
      await sql`INSERT INTO consent_log (user_id, purpose, wording_version, wording, app_version)
                VALUES (${who.userId}, 'sign_up', ${version}, 'x', 'test'), (${who.userId}, 'terms', '2026-12-06', 'x', 'test'),
                       (${who.userId}, 'privacy', '2026-12-06', 'x', 'test')`;
      return (await profileOf(who)).signUpDisclaimerAgreed;
    };
    expect([await kept("v5"), await kept("v6"), await kept("v4"), await kept("v3")]).toEqual([true, true, false, false]);
    const ben = await signedIn("Ben Old Phone");
    const today = startBody(bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
    // A phone on the build before 43b sends v5 and an earlier Terms date: it is told to update, never that the words have
    // just changed, which opening that build again would not cure (round one, H1); nothing is kept.
    const old = await start(ben, { ...today, agreed: { ...today.agreed, note: "v5", terms: "2026-12-19", privacy: "2026-12-19" } });
    expect(old.statusCode, old.body).toBe(409);
    expect(JSON.parse(old.body)).toMatchObject({ error: "update_needed", message: "Update KWAZO from Google Play to continue." });
    expect(await consentsOf(ben)).toEqual([]);
  });

  it("lets in 16 in New York on the birthday itself, with a parent's tick, and 18 in India; the gate opens only then", async () => {
    const tess = await signedIn("Tess Sixteen");
    expect((await profileOf(tess)).signUpDisclaimerAgreed).toBe(false);
    expect(await startedAs(tess, startBody(bornAgo(16, NEW_YORK), NEW_YORK, "en-US", true))).toBe("started");
    const tessNow = await profileOf(tess);
    expect([tessNow.signUpDisclaimerAgreed, tessNow.dateOfBirth, tessNow.under18]).toEqual([true, bornAgo(16, NEW_YORK), true]);
    expect(await consentsOf(tess)).toEqual([
      `parent ${CURRENT_PARENT_VERSION}`,
      `privacy ${PRIVACY_VERSION}`,
      `sign_up ${CURRENT_DISCLAIMER_VERSION.sign_up}`,
      `terms ${TERMS_VERSION}`,
    ]);

    const ravi = await signedIn("Ravi Eighteen");
    expect(await startedAs(ravi, startBody(bornAgo(18, KOLKATA, -2), KOLKATA, "en-IN"))).toBe("started");
    const raviNow = await profileOf(ravi);
    expect([raviNow.signUpDisclaimerAgreed, raviNow.under18]).toEqual([true, false]);
    // No parent's tick is asked of an adult, and none is kept.
    expect((await consentsOf(ravi)).some((row) => row.startsWith("parent"))).toBe(false);
  });

  it("under 18 without the parent's tick is refused and nothing is kept", async () => {
    const leo = await signedIn("Leo Seventeen");
    const res = await start(leo, startBody(bornAgo(17, NEW_YORK), NEW_YORK, "en-US"));
    expect(res.statusCode, res.body).toBe(409);
    expect(JSON.parse(res.body)).toMatchObject({ error: "parent_needed" });
    expect([(await profileOf(leo)).dateOfBirth, await consentsOf(leo)]).toEqual([null, []]);
  });

  it("is safe to press twice, and a date once kept is never changed: an older year cannot be typed later", async () => {
    const leo = await signedIn("Leo Twice");
    const body = startBody(bornAgo(17, NEW_YORK, -10), NEW_YORK, "en-US", true);
    expect(await startedAs(leo, body)).toBe("started");
    expect(await startedAs(leo, body)).toBe("started");
    expect((await consentsOf(leo)).length).toBe(4);
    const older = await start(leo, startBody(bornAgo(30, NEW_YORK), NEW_YORK, "en-US"));
    expect(older.statusCode, older.body).toBe(409);
    expect(JSON.parse(older.body)).toMatchObject({ error: "date_set" });
    expect((await profileOf(leo)).dateOfBirth).toBe(bornAgo(17, NEW_YORK, -10));
  });

  it("two presses at once keep one date and one of each agreement", async () => {
    const zoe = await signedIn("Zoe Twice At Once");
    const body = startBody(bornAgo(30, KOLKATA), KOLKATA, "en-IN");
    const results = await Promise.all([start(zoe, body), start(zoe, body), start(zoe, body)]);
    expect(results.map((r) => r.statusCode)).toEqual([200, 200, 200]);
    expect(await consentsOf(zoe)).toEqual([`privacy ${PRIVACY_VERSION}`, `sign_up ${CURRENT_DISCLAIMER_VERSION.sign_up}`, `terms ${TERMS_VERSION}`]);
    expect((await profileOf(zoe)).dateOfBirth).toBe(bornAgo(30, KOLKATA));
  });

  it("keeps a phone's zone sent by an old name by the name every database knows (item 42)", async () => {
    const ian = await signedIn("Ian Old Zone");
    expect(await startedAs(ian, startBody(bornAgo(30, KOLKATA), "Asia/Calcutta", "en-IN"))).toBe("started");
    const [kept] = await sql<{ timezone: string | null }[]>`SELECT timezone FROM users WHERE id = ${ian.userId}`;
    expect(kept?.timezone).toBe(KOLKATA);
  });

  it("keeps the phone's zone for an account with none, so later reads take the same day; one already set stays", async () => {
    const nia = await signedIn("Nia Zone");
    expect(await startedAs(nia, startBody(bornAgo(30, KOLKATA), KOLKATA, "en-IN"))).toBe("started");
    const [kept] = await sql<{ timezone: string | null }[]>`SELECT timezone FROM users WHERE id = ${nia.userId}`;
    expect(kept?.timezone).toBe(KOLKATA);
    const ola = await signedIn("Ola Zone");
    await sql`UPDATE users SET timezone = 'Europe/London' WHERE id = ${ola.userId}`;
    expect(await startedAs(ola, startBody(bornAgo(30, KOLKATA), KOLKATA, "en-IN"))).toBe("started");
    const [stayed] = await sql<{ timezone: string | null }[]>`SELECT timezone FROM users WHERE id = ${ola.userId}`;
    expect(stayed?.timezone).toBe("Europe/London");
  });

  it("an 18th birthday where the phone's day and the account's differ: a parent agrees, and the gate opens", async () => {
    // 18 today in Kolkata, still 17 in Honolulu, the account's own zone: the parent's agreement is asked and kept.
    const kai = await signedIn("Kai Birthday");
    await sql`UPDATE users SET timezone = 'Pacific/Honolulu' WHERE id = ${kai.userId}`;
    const dob = bornAgo(18, KOLKATA);
    if (todayIn(KOLKATA) !== todayIn("Pacific/Honolulu")) {
      const without = await start(kai, startBody(dob, KOLKATA, "en-IN"));
      expect(without.statusCode, without.body).toBe(409);
      expect(JSON.parse(without.body)).toMatchObject({ error: "parent_needed" });
      expect(await startedAs(kai, startBody(dob, KOLKATA, "en-IN", true))).toBe("started");
      expect((await consentsOf(kai)).some((row) => row.startsWith("parent"))).toBe(true);
    } else {
      expect(await startedAs(kai, startBody(dob, KOLKATA, "en-IN"))).toBe("started");
    }
    expect((await profileOf(kai)).signUpDisclaimerAgreed).toBe(true);
  });

  it("refuses words that are not today's, a date that is not one, and anything but the request's own fields", async () => {
    const ana = await signedIn("Ana Words");
    const today = startBody(bornAgo(30, NEW_YORK), NEW_YORK, "en-US");
    const old = await start(ana, { ...today, agreed: { ...today.agreed, note: "v4" } });
    expect(old.statusCode).toBe(409);
    expect(JSON.parse(old.body)).toMatchObject({ error: "update_needed" });
    const oldTerms = await start(ana, { ...today, agreed: { ...today.agreed, terms: "2026-01-01" } });
    expect(oldTerms.statusCode).toBe(409);
    expect(JSON.parse(oldTerms.body)).toMatchObject({ error: "update_needed" });
    // Words this server never showed, or a later day than its own: not an older app, so the words changed.
    for (const agreed of [{ ...today.agreed, note: "v9" }, { ...today.agreed, terms: "2099-01-01" }, { ...today.agreed, note: "v5", terms: "2099-01-01" }]) {
      const newer = await start(ana, { ...today, agreed });
      expect(newer.statusCode).toBe(409);
      expect(JSON.parse(newer.body)).toMatchObject({ error: "words_changed" });
    }
    expect((await start(ana, { ...today, dateOfBirth: "2009-02-30" })).statusCode).toBe(400);
    expect((await start(ana, { ...today, age: 30 })).statusCode).toBe(400);
    const future = await start(ana, startBody(bornAgo(-1, NEW_YORK), NEW_YORK, "en-US"));
    expect(future.statusCode, future.body).toBe(400);
    expect(JSON.parse(future.body)).toMatchObject({ error: "not_a_date" });
    expect([(await profileOf(ana)).dateOfBirth, await consentsOf(ana)]).toEqual([null, []]);
  });

  it("asks for a sign-in, and touches only the signed-in person: a member turned away leaves the gym and the others as they were", async () => {
    expect((await inject("POST", "/v1/users/me/start", {}, startBody(bornAgo(30, NEW_YORK), NEW_YORK, "en-US"))).statusCode).toBe(401);
    const owner = await signedIn("Gym Owner Start");
    const made = await inject("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name: `Start Gym ${uniq()}`, city: "Leeds", country: "GB", timezone: "Europe/London" });
    expect(made.statusCode, made.body).toBe(201);
    const gymId = (JSON.parse(made.body) as { org: { id: string } }).org.id;
    const mia = await signedIn("Mia Member");
    const kim = await signedIn("Kim Member");
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${mia.userId}), (${gymId}, ${kim.userId})`;
    // Both signed the business's waiver before: Mia's, signed alone at 14, is no signature and goes with her; Kim's stays.
    const [waiver] = await sql<{ id: string }[]>`INSERT INTO gym_waivers (gym_id, version, body) VALUES (${gymId}, 1, 'Train at your own risk.') RETURNING id`;
    await sql`INSERT INTO gym_waiver_signatures (gym_id, waiver_id, user_id, signed_name)
              VALUES (${gymId}, ${waiver?.id ?? randomUUID()}, ${mia.userId}, 'Mia Member'), (${gymId}, ${waiver?.id ?? randomUUID()}, ${kim.userId}, 'Kim Member')`;
    expect(await startedAs(kim, startBody(bornAgo(25, "Europe/London"), "Europe/London", "en-GB"))).toBe("started");
    expect(await startedAs(mia, startBody(bornAgo(14, "Europe/London"), "Europe/London", "en-GB", true))).toBe("turned_away");
    expect(await leftBehind(mia)).toEqual(NOTHING_KEPT);
    const kimNow = await profileOf(kim);
    expect([kimNow.signUpDisclaimerAgreed, kimNow.dateOfBirth]).toEqual([true, bornAgo(25, "Europe/London")]);
    const [kept] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_members WHERE gym_id = ${gymId} AND user_id = ${kim.userId} AND removed_at IS NULL`;
    expect(kept?.n).toBe(1);
    expect((await leftBehind(kim)).waivers).toBe(1);
    // A business's owner is never deleted by a date typed here: refused as Delete account refuses, nothing kept.
    const refused = await start(owner, startBody(bornAgo(14, "Europe/London"), "Europe/London", "en-GB", true));
    expect(refused.statusCode, refused.body).toBe(409);
    expect(JSON.parse(refused.body)).toMatchObject({ error: "owns_gym" });
    expect([(await profileOf(owner)).dateOfBirth, await consentsOf(owner)]).toEqual([null, []]);
  });

  it("one answer for under 18: a business's list saying 16 makes an adult date of birth under 18 too", async () => {
    const owner = await signedIn("List Owner Start");
    const made = await inject("POST", "/v1/orgs", owner.cookies, { ...AGREED_TERMS, trainsHere: false, name: `List Gym ${uniq()}`, city: "Leeds", country: "GB", timezone: "Europe/London" });
    const gymId = (JSON.parse(made.body) as { org: { id: string } }).org.id;
    const sam = await signedIn("Sam Listed");
    expect(await startedAs(sam, startBody(bornAgo(30, "Europe/London"), "Europe/London", "en-GB"))).toBe("started");
    expect((await profileOf(sam)).under18).toBe(false);
    const [entry] = await sql<{ id: string }[]>`
      INSERT INTO gym_member_list_entries (gym_id, full_name, email, date_of_birth, identity_key, source)
      VALUES (${gymId}, 'Sam Listed', ${sam.email}, ${bornAgo(16, "Europe/London")}, encode(sha256(${randomUUID()}::bytea), 'hex'), 'typed') RETURNING id`;
    await sql`INSERT INTO gym_members (gym_id, user_id, entry_id) VALUES (${gymId}, ${sam.userId}, ${entry?.id ?? randomUUID()})`;
    const samNow = await profileOf(sam);
    expect([samNow.under18, samNow.signUpDisclaimerAgreed]).toEqual([true, true]);
    await sql`DELETE FROM gym_members WHERE gym_id = ${gymId}`;
    await sql`DELETE FROM gym_member_list_entries WHERE gym_id = ${gymId}`;
  });
});
