// KD BLOCKS A PERSON (ROADMAP Stage 2 item 14e; rulings/2026-12-29-14e.md) against the local Postgres, through the real routes.
//
// THE WORST THING THIS JOB COULD DO: the wrong person locked out, or a blocked person let back in another way. So the first
// tests: with Sam blocked, every way in refuses Sam and leaves no session behind, and Maya, beside Sam in the list, is untouched.
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import {
  ACCOUNT_BLOCKED,
  BLOCKED_SIGN_IN_KEEP_DAYS,
  GYM_POST_REACTIONS,
  accountBlockedWords,
  adminBlockResponseSchema,
  adminChangesResponseSchema,
  adminPeopleResponseSchema,
  adminPeopleSummarySchema,
  adminUnblockResponseSchema,
  googleRefusedResponseSchema,
  type BlockReason,
} from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { seed } from "../src/db/seed.js";
import type { EmailMessage } from "../src/email/resend.js";
import { createMemoryRedis } from "../src/redis.js";
import { tellOnce } from "../src/modules/admin/blocksRepo.js";
import { countPeople } from "../src/modules/admin/repo.js";
import type { AppleIdentity, AppleVerifier } from "../src/modules/auth/apple.js";
import { createAppleTokenBox } from "../src/modules/auth/appleTokenBox.js";
import type { GoogleIdentity, GooglePhoneIdentity } from "../src/modules/auth/google.js";
import { createLiveHub, type LiveLine } from "../src/modules/live/hub.js";
import { endSignInsForBlock } from "../src/modules/auth/repo.js";
import { emailChangeUndoToken, emailTaken, moveAccountEmail } from "../src/modules/auth/service.js";
import { OAUTH_STATE_COOKIE } from "../src/modules/auth/tokens.js";
import * as challenges from "../src/modules/orgs/challenges/repo.js";
import * as boards from "../src/modules/orgs/leaderboard/repo.js";
import * as pictures from "../src/modules/orgs/pictures/repo.js";
import * as comments from "../src/modules/orgs/posts/commentsRepo.js";
import * as posts from "../src/modules/orgs/posts/repo.js";
import { liveInvite, referrerNow } from "../src/modules/orgs/referrals/repo.js";
import { purgeDueUsers, purgeNow } from "../src/modules/privacy/purge.js";
import { insertStoreRow } from "../src/modules/storePlans/repo.js";
import { blockedBy, connectionId } from "./heldLock.js";
import { inOneMoment } from "./oneMoment.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PASSWORD = "a-Perfectly-fine-pw-1"; // dummy fixture, gitleaks:allow
const WEB_ORIGIN = "http://localhost:5173";
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN,
  JWT_SECRET: "admin-blocks-test-secret-0123456789-ab", // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};
const PREFIX = "a14e-";
const SLUG = "a14e-gym";
const DAY = 24 * 60 * 60 * 1000;

type App = Awaited<ReturnType<typeof buildApp>>;
interface Person {
  userId: string;
  email: string;
  google: string;
  apple: string;
}
interface Reply {
  status: number;
  error: string | null;
  message: string | null;
}

let ipCounter = 0;
const nextIp = () => `10.142.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;

d("Kd blocks a person (real Postgres)", { timeout: 120_000 }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 8 });
  const redis = createMemoryRedis();
  const codes = new Map<string, string>();
  const links = new Map<string, string>();
  const sent: EmailMessage[] = [];
  let mailDown = false;
  const web = new Map<string, GoogleIdentity>();
  const phoneGoogle = new Map<string, GooglePhoneIdentity>();
  const phoneApple = new Map<string, AppleIdentity>();
  const exchanged: string[] = [];
  const appleVerifier: AppleVerifier = {
    verify: (token) => {
      const id = phoneApple.get(token);
      return id === undefined ? Promise.reject(new Error("unknown answer")) : Promise.resolve(id);
    },
  };
  let built: App | undefined;
  const app = (): App => {
    if (built === undefined) throw new Error("beforeAll did not build the app");
    return built;
  };
  let admin = { userId: "", access: "", door: "" };
  let sam: Person = { userId: "", email: "", google: "", apple: "" };
  let maya: Person = { userId: "", email: "", google: "", apple: "" };
  let gymId = "";

  const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%`} OR display_name LIKE 'A14e %'`;
  const clean = async () => {
    const gyms = sql`SELECT id FROM gyms WHERE slug LIKE ${`${SLUG}%`}`;
    await sql`DELETE FROM audit_log WHERE actor_user_id IN (${mine}) OR target_id IN (SELECT id::text FROM users WHERE email LIKE ${`${PREFIX}%`})`;
    await sql`DELETE FROM subscriptions WHERE owner_id IN (${mine}) OR owner_id IN (${gyms})`;
    await sql`DELETE FROM gym_posts WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_challenges WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_referral_links WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_referral_settings WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_staff WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gym_members WHERE gym_id IN (${gyms})`;
    await sql`DELETE FROM gyms WHERE slug LIKE ${`${SLUG}%`}`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE ${`${PREFIX}%`}`;
    await sql`DELETE FROM users WHERE id IN (${mine})`;
    await sql`DELETE FROM blocked_sign_ins`;
  };

  const send = async (path: string, body: unknown, cookies: Record<string, string> = {}, method: "POST" | "GET" = "POST") =>
    await app().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
    });
  const read = (res: { statusCode: number; body: string }): Reply => {
    const body: unknown = res.body === "" ? {} : JSON.parse(res.body);
    const at = (key: "error" | "message"): string | null => {
      const value: unknown = typeof body === "object" && body !== null ? Reflect.get(body, key) : null;
      return typeof value === "string" ? value : null;
    };
    return { status: res.statusCode, error: at("error"), message: at("message") };
  };
  /** The open console lines of the server under test. */
  const hub = createLiveHub();
  const asAdmin = (path: string, body?: unknown, method: "POST" | "GET" = body === undefined ? "GET" : "POST") =>
    send(path, body, { accessToken: admin.access, adminDoor: admin.door }, method);
  const block = async (p: { userId: string }, reason: BlockReason = "abuse", note = "") =>
    adminBlockResponseSchema.parse((await asAdmin(`/v1/admin/people/${p.userId}/block`, { reason, note })).json());
  const unblock = async (p: { userId: string }) => adminUnblockResponseSchema.parse((await asAdmin(`/v1/admin/people/${p.userId}/unblock`, {})).json()).person;
  const people = async (query: string) => adminPeopleResponseSchema.parse((await asAdmin(`/v1/admin/people?${query}`)).json());
  const liveSessions = async (p: { userId: string }): Promise<number> =>
    (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM refresh_tokens WHERE user_id = ${p.userId} AND revoked_at IS NULL`)[0]?.n ?? -1;

  // ── EVERY WAY IN, as the browser and the phone app ask for it ──
  const askCode = async (email: string) => {
    await sql`UPDATE sign_in_codes SET created_at = created_at - interval '2 minutes' WHERE email = ${email}`;
    const res = await send("/v1/auth/code/send", { email });
    return { res, code: codes.get(email) ?? "" };
  };
  const byCode = async (email: string, client?: "phone") => {
    const { code } = await askCode(email);
    return await send("/v1/auth/code/verify", { email, code, ...(client === undefined ? {} : { client }) });
  };
  const byGoogleWeb = async (subject: string, email: string) => {
    const code = `g-${uniq()}`;
    web.set(code, { subject, email, name: "A14e Google" });
    const start = await send("/v1/auth/google", undefined, {}, "GET");
    const state = start.cookies.find((c) => c.name === OAUTH_STATE_COOKIE)?.value ?? "";
    return await send(`/v1/auth/google/callback?code=${code}&state=${encodeURIComponent(state)}`, undefined, { [OAUTH_STATE_COOKIE]: state }, "GET");
  };
  const byGooglePhone = async (subject: string, email: string) => {
    const { nonce } = (await send("/v1/auth/google/phone/start", {})).json<{ nonce: string }>();
    const idToken = `phone-${uniq()}`;
    phoneGoogle.set(idToken, { subject, email, name: "A14e Google", nonce });
    return await send("/v1/auth/google/phone", { idToken });
  };
  const byApple = async (subject: string, email: string | null) => {
    const { nonce } = (await send("/v1/auth/apple/phone/start", {})).json<{ nonce: string }>();
    const identityToken = `apple-${uniq()}`;
    phoneApple.set(identityToken, { subject, email, nonce });
    return await send("/v1/auth/apple/phone", { identityToken, authorizationCode: `code-${uniq()}` });
  };
  const byPassword = (email: string) => send("/v1/auth/login", { email, password: PASSWORD });

  /** Why the website was told Google's sign-in was refused, by the word in the address it was sent back to; null for no reason. */
  const googleWhy = async (location: unknown): Promise<string | null> => {
    const to = new URL(String(location));
    if (to.searchParams.get("error") !== ACCOUNT_BLOCKED) return null;
    expect([...to.searchParams.keys()].sort()).toEqual(["error", "why"]);
    const res = await send("/v1/auth/google/refused", { why: to.searchParams.get("why") });
    return res.statusCode === 200 ? googleRefusedResponseSchema.parse(res.json()).message : null;
  };

  /** Somebody with every way in already theirs: a proved address, a password, and a Google and an Apple link. */
  const makePerson = async (name: string, email = `${PREFIX}${name.toLowerCase()}-${uniq()}@example.com`): Promise<Person> => {
    const google = `a14e-g-${uniq()}`;
    const apple = `a14e-a-${uniq()}`;
    expect((await byGooglePhone(google, email)).statusCode).toBe(200);
    expect((await byApple(apple, email)).statusCode).toBe(200);
    const userId = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id ?? "";
    // A password on a proved account, as the old doors' people have one.
    const reg = await send("/v1/auth/register", { email: `${PREFIX}pw-${uniq()}@example.com`, password: PASSWORD, displayName: "A14e Password" });
    const from = reg.json<{ userId: string }>().userId;
    await sql`UPDATE users SET display_name = ${`A14e ${name}`}, password_hash = f.password_hash, hash_algo = f.hash_algo FROM users f WHERE users.id = ${userId} AND f.id = ${from}`;
    await sql`DELETE FROM users WHERE id = ${from}`;
    return { userId, email, google, apple };
  };

  beforeAll(async () => {
    await seed(url ?? "");
    await clean();
    const adminEmail = `${PREFIX}admin@example.com`;
    const adminId = (await sql<{ id: string }[]>`INSERT INTO users (email, display_name) VALUES (${adminEmail}, 'A14e Admin') RETURNING id`)[0]?.id ?? "";
    built = await buildApp(loadConfig({ ...baseEnv, ADMIN_USER_ID: adminId }), {
      redis,
      live: { hub },
      emailSender: {
        sendVerificationEmail: (email, _name, token) => Promise.resolve(void links.set(`verify:${email}`, token)),
        sendPasswordResetEmail: (email, _name, token) => Promise.resolve(void links.set(`reset:${email}`, token)),
        sendSignInCodeEmail: (email, code) => Promise.resolve(void codes.set(email, code)),
      },
      usersEmailSender: {
        sendAccountDeletionEmail: (email, _name, token) => Promise.resolve(void links.set(`restore:${email}`, token)),
        sendAccountDeleteCodeEmail: (email, code) => Promise.resolve(void codes.set(`delete:${email}`, code)),
      },
      googleVerifier: {
        authUrl: (state) => `https://accounts.google.test/auth?state=${encodeURIComponent(state)}`,
        exchange: (code) => {
          const id = web.get(code);
          return id === undefined ? Promise.reject(new Error("unknown code")) : Promise.resolve(id);
        },
      },
      googlePhoneVerifier: {
        clientId: "a14e.apps.googleusercontent.test",
        verify: (idToken) => {
          const id = phoneGoogle.get(idToken);
          return id === undefined ? Promise.reject(new Error("unknown answer")) : Promise.resolve(id);
        },
      },
      appleVerifier,
      appleTokens: {
        tokens: {
          exchange: (_code, subject) => {
            exchanged.push(subject);
            return Promise.resolve({ kind: "token", refreshToken: `apple-token-${uniq()}` });
          },
          revoke: () => Promise.resolve("done"),
        },
        box: createAppleTokenBox(randomBytes(32).toString("base64")),
      },
      blockedEmailSender: {
        send: (message) => {
          if (mailDown) return Promise.reject(new Error("mail is down"));
          sent.push(message);
          return Promise.resolve();
        },
      },
    });
    const { code } = await askCode(adminEmail);
    const verified = await send("/v1/auth/code/verify", { email: adminEmail, code });
    const access = verified.cookies.find((c) => c.name === "accessToken")?.value ?? "";
    const made = await send("/v1/admin/door/password", { password: "a-long-admin-door-pw-1" }, { accessToken: access }); // dummy fixture, gitleaks:allow
    if (made.statusCode !== 200) throw new Error("door password: " + made.body);
    admin = { userId: adminId, access, door: made.cookies.find((c) => c.name === "adminDoor")?.value ?? "" };
    gymId = (await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${SLUG}, 'A14e Studio', ${adminId}) RETURNING id`)[0]?.id ?? "";
  }, 180_000);

  beforeEach(async () => {
    // The admin's own minute, which this file's presses outrun.
    for (const limit of ["admin_read", "admin_write"]) await redis.del(`rl:${limit}:id:${admin.userId}`);
    mailDown = false;
    sent.length = 0;
    exchanged.length = 0;
    sam = await makePerson("Sam");
    maya = await makePerson("Maya");
    sent.length = 0;
    exchanged.length = 0;
  });

  afterAll(async () => {
    await built?.close();
    await clean();
    await sql.end({ timeout: 5 });
  }, 180_000);

  /** What each way in answers this person. The browser's Google sends them back to the sign-in page. */
  const everyWay = async (p: Person): Promise<Record<string, Reply | string>> => {
    const google = await byGoogleWeb(p.google, p.email);
    return {
      "a code on the website": read(await byCode(p.email)),
      "a code on the phone": read(await byCode(p.email, "phone")),
      "Google on the phone": read(await byGooglePhone(p.google, p.email)),
      "Google on the phone, a Google account not linked yet": read(await byGooglePhone(`a14e-g-${uniq()}`, p.email)),
      "Apple": read(await byApple(p.apple, p.email)),
      "Apple with the address hidden": read(await byApple(p.apple, null)),
      "Apple, an Apple Account not linked yet": read(await byApple(`a14e-a-${uniq()}`, p.email)),
      "a password": read(await byPassword(p.email)),
      "Google on the website": (await googleWhy(google.headers.location)) ?? String(google.headers.location),
    };
  };

  it("WORST THING: every way in refuses the blocked person, and leaves no session; the person beside them is untouched", async () => {
    // Sessions both of them hold before it, on a browser and on a phone.
    const hold = async (p: Person) => {
      const browser = await byCode(p.email);
      const phone = (await byCode(p.email, "phone")).json<{ tokens: { accessToken: string; refreshToken: string } }>().tokens;
      const cookie = (name: string) => browser.cookies.find((c) => c.name === name)?.value ?? "";
      return { access: cookie("accessToken"), refresh: cookie("refreshToken"), phone };
    };
    const samHeld = await hold(sam);
    const mayaHeld = await hold(maya);
    const mayaBefore = await sql`SELECT * FROM users WHERE id = ${maya.userId}`;
    const linksBefore = await sql`SELECT * FROM auth_identities WHERE user_id = ${sam.userId} ORDER BY id`;

    const done = await block(sam, "abuse", "third complaint this week");
    expect(done).toMatchObject({ took: true, emailed: true, person: { id: sam.userId, block: { reason: "abuse", note: "third complaint this week" } } });

    const refused: Reply = { status: 403, error: ACCOUNT_BLOCKED, message: accountBlockedWords("abuse") };
    const ways = await everyWay(sam);
    for (const [way, answer] of Object.entries(ways)) {
      expect({ way, answer }).toEqual({ way, answer: way === "Google on the website" ? accountBlockedWords("abuse") : refused });
    }
    // What was open: the next thing asked on it is refused, and its renewal says why.
    expect((await send("/v1/auth/me", undefined, { accessToken: samHeld.access }, "GET")).statusCode).toBe(401);
    expect((await app().inject({ method: "GET", url: "/v1/entitlements/me", headers: { authorization: `Bearer ${samHeld.phone.accessToken}` } })).statusCode).toBe(401);
    const told: Reply = { ...refused, status: 401 };
    const renewed = await send("/v1/auth/refresh", undefined, { refreshToken: samHeld.refresh });
    expect(read(renewed)).toEqual(told);
    // Told once on this browser, which keeps nothing of Sam's: the next person at a shared computer is never told it of themselves.
    expect(renewed.cookies.filter((c) => c.value === "" && c.maxAge === 0).map((c) => c.name).sort()).toEqual(["accessToken", "refreshToken"]);
    expect(read(await send("/v1/auth/refresh", { refreshToken: samHeld.phone.refreshToken }))).toEqual(told);
    // Told again however often it asks.
    expect(read(await send("/v1/auth/refresh", { refreshToken: samHeld.phone.refreshToken }))).toEqual(told);
    expect(await liveSessions(sam)).toBe(0);
    // Nothing was linked or unlinked by the tries.
    expect(await sql`SELECT * FROM auth_identities WHERE user_id = ${sam.userId} ORDER BY id`).toEqual(linksBefore);

    // Maya: every session she had still works, every way in lets her in, and her row is as it was.
    expect((await send("/v1/auth/me", undefined, { accessToken: mayaHeld.access }, "GET")).statusCode).toBe(200);
    expect((await send("/v1/auth/refresh", { refreshToken: mayaHeld.phone.refreshToken })).statusCode).toBe(200);
    const strip = (rows: readonly postgres.Row[]) => rows.map((r) => ({ ...r, last_active_at: null }));
    expect(strip(await sql`SELECT * FROM users WHERE id = ${maya.userId}`)).toEqual(strip(mayaBefore));
    for (const [way, answer] of Object.entries(await everyWay(maya))) {
      if (way === "Google on the website") expect(answer).toBe(`${WEB_ORIGIN}/auth/google/success`);
      else expect({ way, answer }).toMatchObject({ way, answer: { status: 200, error: null } });
    }
    expect((await people(`search=${maya.email}`)).people[0]?.block).toBeNull();
  });

  it("the links sent before a block let nobody in: Forgot password, the verification link, Undo of a deletion", async () => {
    await send("/v1/auth/forgot-password", { email: sam.email });
    const reset = links.get(`reset:${sam.email}`) ?? "";
    expect(reset).not.toBe("");
    // An account whose address nobody has proved, with its link still waiting.
    const email = `${PREFIX}new-${uniq()}@example.com`;
    const userId = (await send("/v1/auth/register", { email, password: PASSWORD, displayName: "A14e New" })).json<{ userId: string }>().userId;
    const verify = links.get(`verify:${email}`) ?? "";
    await block(sam);
    await block({ userId });

    expect((await send("/v1/auth/reset-password", { token: reset, password: `${PASSWORD}-2` })).statusCode).toBe(200);
    expect(read(await send("/v1/auth/login", { email: sam.email, password: `${PASSWORD}-2` }))).toMatchObject({ status: 403, error: ACCOUNT_BLOCKED });
    // A wrong password is only ever a wrong password.
    expect(read(await send("/v1/auth/login", { email: sam.email, password: "not-the-password" }))).toMatchObject({ status: 401, error: "invalid_credentials" });
    expect((await send("/v1/auth/verify-email", { token: verify })).statusCode).toBe(400);
    links.clear();
    await send("/v1/auth/forgot-password", { email: sam.email });
    expect(links.size).toBe(0);
    expect(await liveSessions(sam)).toBe(0);
    expect(await liveSessions({ userId })).toBe(0);

    // They can still delete the account on the website, which needs no sign-in; brought back within its days, it is still blocked.
    expect((await send("/v1/account-deletion/code", { email: sam.email })).statusCode).toBe(200);
    expect((await send("/v1/account-deletion", { email: sam.email, code: codes.get(`delete:${sam.email}`) })).statusCode).toBe(200);
    expect(read(await byCode(sam.email))).toMatchObject({ status: 403, error: "account_unavailable" });
    expect((await send("/v1/users/me/restore", { token: links.get(`restore:${sam.email}`) })).statusCode).toBe(200);
    expect(read(await byCode(sam.email))).toMatchObject({ status: 403, error: ACCOUNT_BLOCKED });
    expect(await liveSessions(sam)).toBe(0);
  });

  it("a sign-in under way as the block lands begins nothing, whichever way it came", async () => {
    const { code } = await askCode(sam.email);
    const ways: [string, () => Promise<{ statusCode: number; body: string }>][] = [
      ["a code", () => send("/v1/auth/code/verify", { email: sam.email, code })],
      ["Google", () => byGooglePhone(sam.google, sam.email)],
      ["Apple", () => byApple(sam.apple, sam.email)],
      // No address to prove, so nothing looks at the account again before the session itself is begun.
      ["Apple with the address hidden", () => byApple(sam.apple, null)],
      ["a password", () => byPassword(sam.email)],
    ];
    for (const [way, signIn] of ways) {
      const started: Promise<{ statusCode: number; body: string }>[] = [];
      await sql.begin(async (tx) => {
        const pid = await connectionId(tx);
        await tx`UPDATE users SET blocked_at = now() WHERE id = ${sam.userId}`;
        await tx`INSERT INTO person_blocks (user_id, reason, blocked_at) VALUES (${sam.userId}, 'spam', now())`;
        started.push(signIn());
        await blockedBy(sql, pid);
      });
      const res = await started[0];
      if (res === undefined) throw new Error("never started");
      // A password whose account changed under it reads as any other wrong one; the rest say why.
      expect({ way, status: res.statusCode }).toEqual({ way, status: way === "a password" ? 401 : 403 });
      await unblock(sam);
      await sql`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ${sam.userId} AND revoked_at IS NULL`;
    }
    // And a session being renewed as the block lands, the phone's and a browser's: the renewal waits for the block, and says why.
    const phone = (await byCode(maya.email, "phone")).json<{ tokens: { refreshToken: string } }>().tokens.refreshToken;
    const web = (await byCode(maya.email)).cookies.find((c) => c.name === "refreshToken")?.value ?? "";
    for (const renew of [() => send("/v1/auth/refresh", { refreshToken: phone }), () => send("/v1/auth/refresh", undefined, { refreshToken: web })]) {
      const started: ReturnType<typeof send>[] = [];
      await sql.begin(async (tx) => {
        const pid = await connectionId(tx);
        await tx`UPDATE users SET blocked_at = now() WHERE id = ${maya.userId}`;
        await tx`INSERT INTO person_blocks (user_id, reason, blocked_at) VALUES (${maya.userId}, 'spam', now())`;
        await endSignInsForBlock(tx, maya.userId);
        started.push(renew());
        await blockedBy(sql, pid);
      });
      const res = await started[0];
      if (res === undefined) throw new Error("never started");
      expect(read(res)).toEqual({ status: 401, error: ACCOUNT_BLOCKED, message: accountBlockedWords("spam") });
      expect(await liveSessions(maya)).toBe(0);
      await unblock(maya);
      // The other sign-in is put back as it was, for its own turn.
      await sql`UPDATE refresh_tokens SET revoked_at = NULL, revoked_reason = NULL WHERE user_id = ${maya.userId} AND client = 'web' AND revoked_reason = 'blocked'`;
    }
  });

  it("a request on a session still standing is refused by the block itself, and nothing is sent to their phone again", async () => {
    const token = async (p: Person): Promise<string> => {
      const access = (await byCode(p.email, "phone")).json<{ tokens: { accessToken: string } }>().tokens.accessToken;
      await sql`INSERT INTO push_tokens (user_id, token, platform, family_id) SELECT ${p.userId}, ${`a14e-push-${uniq()}`}, 'android', family_id FROM refresh_tokens WHERE user_id = ${p.userId} AND client = 'phone' AND revoked_at IS NULL LIMIT 1`;
      return access;
    };
    const me = async (access: string) => (await app().inject({ method: "GET", url: "/v1/auth/me", headers: { authorization: `Bearer ${access}` } })).statusCode;
    const pushes = async (p: Person) => (await sql`SELECT 1 FROM push_tokens WHERE user_id = ${p.userId}`).length;
    const [samAccess, mayaAccess] = [await token(sam), await token(maya)];
    // The column alone, with the session left as it was.
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${sam.userId}`;
    expect(await liveSessions(sam)).toBeGreaterThan(0);
    expect([await me(samAccess), await me(mayaAccess)]).toEqual([401, 200]);
    await sql`UPDATE users SET blocked_at = NULL WHERE id = ${sam.userId}`;
    expect([await me(samAccess), await pushes(sam), await pushes(maya)]).toEqual([200, 1, 1]);
    await block(sam);
    expect([await pushes(sam), await pushes(maya)]).toEqual([0, 1]);
  });

  const jwt = { JWT_SECRET: baseEnv.JWT_SECRET };
  const elsewhere = () => `${PREFIX}elsewhere-${uniq()}@example.com`;

  it("Undo this change takes the block with it: the address they go back to, and the address and Google account they leave", async () => {
    const left = elsewhere();
    const moved = await moveAccountEmail(sql, jwt, { userId: sam.userId, from: sam.email, to: left });
    if (moved.kind !== "moved" || moved.changeId === null) throw new Error("the account did not move");
    const google = `a14e-g-${uniq()}`;
    expect((await byGooglePhone(google, left)).statusCode).toBe(200);
    await block(sam, "abuse");
    const refused = { status: 403, error: ACCOUNT_BLOCKED, message: accountBlockedWords("abuse") };
    expect(read(await byCode(left))).toEqual(refused);
    // The note's link at the old address needs no sign-in.
    expect((await send("/v1/email-change/undo", { token: emailChangeUndoToken(jwt, moved.changeId) })).statusCode).toBe(200);
    expect((await sql<{ email: string }[]>`SELECT email::text AS email FROM users WHERE id = ${sam.userId}`)[0]?.email).toBe(sam.email);
    expect(read(await byCode(sam.email))).toEqual(refused);
    expect(read(await byCode(left))).toEqual(refused);
    expect(read(await byGooglePhone(google, left))).toEqual(refused);
    expect(read(await byGooglePhone(google, elsewhere()))).toEqual(refused);
    expect(read(await byGooglePhone(`a14e-g-${uniq()}`, left))).toEqual(refused);
    // Kd finds the address they left, and unblocking the person frees it with them.
    expect((await people(`search=${left}`)).kept).toMatchObject({ email: left, reason: "abuse" });
    await unblock(sam);
    expect((await people(`search=${left}`)).kept).toBeNull();
    expect((await byCode(sam.email)).statusCode).toBe(200);
    expect((await byGooglePhone(google, left)).statusCode).toBe(200);
    // Somebody not blocked leaves nothing behind.
    const mayaLeft = elsewhere();
    const mayaMoved = await moveAccountEmail(sql, jwt, { userId: maya.userId, from: maya.email, to: mayaLeft });
    if (mayaMoved.kind !== "moved" || mayaMoved.changeId === null) throw new Error("the account did not move");
    expect((await send("/v1/email-change/undo", { token: emailChangeUndoToken(jwt, mayaMoved.changeId) })).statusCode).toBe(200);
    expect((await byCode(mayaLeft)).statusCode).toBe(200);
  });

  it("a Change email landing just after the block moves nothing", async () => {
    await block(sam);
    expect(await moveAccountEmail(sql, jwt, { userId: sam.userId, from: sam.email, to: elsewhere() })).toEqual({ kind: "stale" });
  });

  it("another account at the same mailbox is named to Kd, and a search for the mailbox finds both", async () => {
    const other = await makePerson("Two", sam.email.replace("@", "+two@"));
    const row = async (search: string, p: Person) => (await people(`search=${encodeURIComponent(search)}`)).people.find((x) => x.id === p.userId);
    expect((await row(sam.email, sam))?.sameMailbox).toEqual([other.email]);
    expect((await row(sam.email, other))?.sameMailbox).toEqual([sam.email]);
    expect((await people(`search=${encodeURIComponent(sam.email.replace("@", "+three@"))}`)).people.map((p) => p.id).sort()).toEqual([sam.userId, other.userId].sort());
    expect((await row(maya.email, maya))?.sameMailbox).toEqual([]);
    await block(sam);
    // The other was theirs already and stays open until Kd blocks it too.
    expect((await byCode(other.email)).statusCode).toBe(200);
    await block(other);
    expect((await row(sam.email, sam))?.sameMailbox).toEqual([]);
    expect(read(await byCode(other.email))).toMatchObject({ status: 403, error: ACCOUNT_BLOCKED });
  });

  it("the owner of an address somebody else typed, and never proved, is not taken for the person blocked", async () => {
    for (const way of ["a code", "Google"]) {
      const email = `${PREFIX}owner-${uniq()}@example.com`;
      const typed = (await send("/v1/auth/register", { email, password: PASSWORD, displayName: "A14e Typed" })).json<{ userId: string }>().userId;
      await block({ userId: typed });
      // Spelled another way it was never known to be the blocked person's either.
      expect((await byCode(email.replace("@", "+mine@"))).statusCode).toBe(200);
      expect((way === "a code" ? await byCode(email) : await byGooglePhone(`a14e-g-${uniq()}`, email)).statusCode).toBe(200);
      const holders = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
      expect(holders).toHaveLength(1);
      expect(holders[0]?.id).not.toBe(typed);
      expect(await sql`SELECT email, blocked_at IS NOT NULL AS blocked FROM users WHERE id = ${typed}`).toEqual([{ email: null, blocked: true }]);
      expect(await liveSessions({ userId: typed })).toBe(0);
      expect(read(await byPassword(email))).toMatchObject({ status: 401, error: "invalid_credentials" });
      // Nor does its purge keep the owner's address blocked.
      const typedAgain = (await send("/v1/auth/register", { email: `${PREFIX}gone-${uniq()}@example.com`, password: PASSWORD, displayName: "A14e Gone" })).json<{ userId: string }>().userId;
      await block({ userId: typedAgain });
      await deleteAndPurge({ userId: typedAgain });
      expect(await sql`SELECT 1 FROM blocked_sign_ins`).toHaveLength(0);
    }
  });

  it("Google's refusal on the website is told once, by a word only the server gives out", async () => {
    await block(sam, "illegal");
    const location = String((await byGoogleWeb(sam.google, sam.email)).headers.location);
    expect(location.startsWith(`${WEB_ORIGIN}/login?error=account_blocked&why=`)).toBe(true);
    expect(location).not.toContain("illegal");
    expect(await googleWhy(location)).toBe(accountBlockedWords("illegal"));
    expect(await googleWhy(location)).toBeNull();
    expect((await send("/v1/auth/google/refused", { why: "a".repeat(64) })).statusCode).toBe(404);
    for (const bad of [{}, { why: "illegal" }, { why: "a".repeat(64), reason: "illegal" }]) expect((await send("/v1/auth/google/refused", bad)).statusCode).toBe(400);
  });

  it("a stranger asking about a blocked address reads what they would of any other", async () => {
    await block(sam);
    const about = async (email: string) => {
      const { res } = await askCode(email);
      const wrong = read(await send("/v1/auth/code/verify", { email, code: "000000" }));
      return { sent: { status: res.statusCode, body: res.json<unknown>() }, wrong };
    };
    const [blocked, other, nobody] = [await about(sam.email), await about(maya.email), await about(`${PREFIX}nobody-${uniq()}@example.com`)];
    expect(blocked).toEqual(other);
    expect(blocked).toEqual(nobody);
  });

  it("the same mailbox spelled another way starts no new account; somebody else's address does", async () => {
    const at = sam.email.replace("@", "+again@");
    await block(sam, "spam");
    expect(read(await byCode(at))).toEqual({ status: 403, error: ACCOUNT_BLOCKED, message: accountBlockedWords("spam") });
    expect(read(await send("/v1/auth/register", { email: at, password: PASSWORD, displayName: "A14e Again" }))).toMatchObject({ status: 400, error: "email_taken" });
    expect((await sql`SELECT 1 FROM users WHERE email = ${at}`).length).toBe(0);
    expect((await byCode(`${PREFIX}other-${uniq()}@example.com`)).statusCode).toBe(200);
  });

  it("Unblock lets them in by every way again, with everything as it was", async () => {
    const before = await sql`SELECT id, email, display_name, password_hash, status, created_at FROM users WHERE id = ${sam.userId}`;
    const phone = (await byCode(sam.email, "phone")).json<{ tokens: { refreshToken: string } }>().tokens;
    await block(sam);
    expect(await byApple(sam.apple, null).then((r) => r.statusCode)).toBe(403);
    // Apple's own grant is left alone for when they are back: the refused sign-in's code was not handed back to Apple.
    expect(exchanged).toEqual([]);
    expect(await unblock(sam)).toMatchObject({ id: sam.userId, block: null });
    // The session the block ended stays ended, and no longer says blocked.
    expect(read(await send("/v1/auth/refresh", { refreshToken: phone.refreshToken }))).toMatchObject({ status: 401, error: "invalid_refresh" });
    expect(await sql`SELECT id, email, display_name, password_hash, status, created_at FROM users WHERE id = ${sam.userId}`).toEqual(before);
    for (const [way, answer] of Object.entries(await everyWay(sam))) {
      if (way === "Google on the website") expect(answer).toBe(`${WEB_ORIGIN}/auth/google/success`);
      else expect({ way, answer }).toMatchObject({ way, answer: { status: 200, error: null } });
    }
    expect((await sql<{ live: number; ended: number }[]>`SELECT count(*) FILTER (WHERE ended_at IS NULL)::int AS live, count(*) FILTER (WHERE ended_at IS NOT NULL)::int AS ended FROM person_blocks WHERE user_id = ${sam.userId}`)[0]).toEqual({ live: 0, ended: 1 });
  });

  it("a block ends the console lines they have open, at every business, and nobody else's; the log never says why", async () => {
    const ended: string[] = [];
    const line = (who: { userId: string }, name: string): LiveLine => {
      const one: LiveLine = {
        gymId: randomUUID(),
        userId: who.userId,
        send: () => undefined,
        end: () => {
          ended.push(name);
          hub.close(one);
        },
      };
      return one;
    };
    const lines = [line(sam, "Sam's first"), line(maya, "Maya's"), line(sam, "Sam's second")];
    for (const one of lines) expect(hub.open(one)).toBe("open");
    if (built === undefined) throw new Error("beforeAll did not build the app");
    const info = vi.spyOn(built.log, "info");
    await block(sam, "nudity", "Seen by Maya");
    // The log says who, and never why.
    const logged = JSON.stringify(info.mock.calls);
    info.mockRestore();
    expect(logged).toContain(`"event":"admin.person_blocked","userId":"${sam.userId}"`);
    expect(logged).not.toMatch(/nudity|Maya/);
    expect(ended.sort()).toEqual(["Sam's first", "Sam's second"]);
    for (const one of lines) hub.close(one);
    await unblock(sam);
  });

  it("two presses at once block once and email once; pressed again, nothing changes", async () => {
    const both = await Promise.all([block(sam, "abuse", "first"), block(sam, "spam", "second")]);
    expect(both.map((b) => b.took).sort()).toEqual([false, true]);
    expect(sent).toHaveLength(1);
    // Whichever of the two sent it, both say it has gone.
    expect(both.map((b) => b.person.block?.told)).toEqual([true, true]);
    expect(both.find((b) => b.took)?.emailed).toBe(true);
    const kept = both.find((b) => b.took)?.person.block;
    const again = await block(sam, "terms", "third");
    expect(again).toMatchObject({ took: false, emailed: false });
    expect(again.person.block).toEqual(kept);
    expect(sent).toHaveLength(1);
    expect((await sql`SELECT 1 FROM person_blocks WHERE user_id = ${sam.userId}`).length).toBe(1);
    expect((await sql`SELECT 1 FROM audit_log WHERE action = 'admin.person_blocked' AND target_id = ${sam.userId}`).length).toBe(1);
    await unblock(sam);
    await unblock(sam);
    expect((await sql`SELECT 1 FROM audit_log WHERE action = 'admin.person_unblocked' AND target_id = ${sam.userId}`).length).toBe(1);
  });

  it("of two presses at once either may send the email, and the one that blocked them is told it went, whichever did", async () => {
    for (let round = 0; round < 8; round += 1) {
      sent.length = 0;
      const both = await Promise.all([block(sam), block(sam)]);
      expect({ round, sent: sent.length, told: both.map((b) => b.person.block?.told), blocked: both.filter((b) => b.took).map((b) => b.emailed) }).toEqual({ round, sent: 1, told: [true, true], blocked: [true] });
      // Asked once more, it is told already and nothing is sent.
      const [live] = await sql<{ id: string }[]>`SELECT id FROM person_blocks WHERE user_id = ${sam.userId} AND ended_at IS NULL`;
      expect(await tellOnce(sql, live?.id ?? "", () => new Date(), () => Promise.reject(new Error("sent twice")))).toBe("already");
      await unblock(sam);
    }
  });

  it("the email: the reason, how to write to us and the Delete page; the store only where they still pay; never to an address nobody proved", async () => {
    await block(sam, "nudity", "a note that is Kd's alone");
    const letter = sent[0];
    expect(letter?.to).toBe(sam.email);
    expect(letter?.subject).toBe("Your KWAZO account is blocked");
    expect(letter?.text).toContain("for nudity or sexual content");
    expect(letter?.text).toContain("support@getkwazo.com");
    expect(letter?.text).toContain(`${WEB_ORIGIN}/delete-account`);
    expect(letter?.text).not.toContain("KWAZO Pro");
    expect(`${letter?.text ?? ""}${letter?.html ?? ""}`).not.toContain("Kd's alone");

    const pays = async (over: { cancelled?: boolean; test?: boolean; store?: string }) => {
      await sql`DELETE FROM subscriptions WHERE owner_type = 'user' AND owner_id = ${maya.userId}`;
      await sql.begin(async (tx) => {
        await insertStoreRow(tx, {
          userId: maya.userId,
          recordId: randomUUID(),
          plan: {
            planCode: "pro_us_m", unknownProduct: null, status: "active", periodEnd: new Date(Date.now() + 20 * DAY),
            cancelAtPeriodEnd: over.cancelled ?? false, store: over.store ?? "play_store", sandbox: over.test ?? false, answeredAt: new Date(),
          },
          now: new Date(),
        });
      });
      sent.length = 0;
      await block(maya);
      await unblock(maya);
      return sent[0]?.text ?? "";
    };
    expect(await pays({})).toContain("You still pay for KWAZO Pro on Google Play. To stop paying, cancel it there.");
    expect(await pays({ store: "app_store" })).toContain("You still pay for KWAZO Pro on the App Store.");
    expect(await pays({ cancelled: true })).not.toContain("KWAZO Pro");
    expect(await pays({ test: true })).not.toContain("KWAZO Pro");
    // The block never touched what they bought.
    expect((await sql<{ status: string }[]>`SELECT status FROM subscriptions WHERE owner_type = 'user' AND owner_id = ${maya.userId}`)[0]?.status).toBe("active");

    const email = `${PREFIX}typed-${uniq()}@example.com`;
    const userId = (await send("/v1/auth/register", { email, password: PASSWORD, displayName: "A14e Typed" })).json<{ userId: string }>().userId;
    sent.length = 0;
    expect(await block({ userId })).toMatchObject({ took: true, emailed: false, person: { emailProved: false } });
    expect(sent).toHaveLength(0);
  });

  it("an email that does not go leaves them blocked, and Kd is told it did not", async () => {
    mailDown = true;
    expect(await block(sam, "nudity")).toMatchObject({ took: true, emailed: false, person: { block: { told: false } } });
    expect(read(await byCode(sam.email))).toMatchObject({ status: 403, error: ACCOUNT_BLOCKED });
    // Pressed again, the email that never went goes, with that block's own reason; and only once.
    mailDown = false;
    expect(await block(sam, "spam")).toMatchObject({ took: false, emailed: true, person: { block: { reason: "nudity", told: true } } });
    expect(sent.map((m) => m.text)).toEqual([expect.stringContaining("for nudity or sexual content")]);
    expect(await block(sam, "spam")).toMatchObject({ took: false, emailed: false, person: { block: { told: true } } });
    expect(sent).toHaveLength(1);
  });

  it("refused: Kd's own account, somebody who is not there, and a form that does not read", async () => {
    const body = { reason: "abuse", note: "" };
    expect(read(await asAdmin(`/v1/admin/people/${admin.userId}/block`, body))).toMatchObject({ status: 409, error: "own_account" });
    expect((await send("/v1/auth/me", undefined, { accessToken: admin.access }, "GET")).statusCode).toBe(200);
    for (const id of [randomUUID(), "not-an-id"]) {
      expect((await asAdmin(`/v1/admin/people/${id}/block`, body)).statusCode).toBe(404);
      expect((await asAdmin(`/v1/admin/people/${id}/unblock`, {})).statusCode).toBe(404);
    }
    for (const bad of [{}, { reason: "ugly", note: "" }, { reason: "abuse" }, { reason: "abuse", note: "x".repeat(301) }, { ...body, more: 1 }]) {
      expect((await asAdmin(`/v1/admin/people/${sam.userId}/block`, bad)).statusCode).toBe(400);
    }
    expect((await byCode(sam.email)).statusCode).toBe(200);
  });

  it("the list: who is blocked, its filter and count, and what the box says of their businesses", async () => {
    const otherGym = (await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${SLUG}-${uniq()}`}, 'A14e Shared', ${sam.userId}) RETURNING id`)[0]?.id ?? "";
    const ownGym = (await sql<{ id: string }[]>`INSERT INTO gyms (slug, name, owner_user_id) VALUES (${`${SLUG}-${uniq()}`}, 'A14e Alone', ${sam.userId}) RETURNING id`)[0]?.id ?? "";
    for (const [gym, who, role] of [[otherGym, sam, "owner"], [otherGym, maya, "owner"], [ownGym, sam, "owner"], [ownGym, maya, "trainer"]] as const) {
      await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${gym}, ${who.userId}, ${role})`;
    }
    const row = async (p: Person) => (await people(`search=${p.email}`)).people[0];
    expect((await row(sam))?.owns).toEqual([{ name: "A14e Alone", alone: true }, { name: "A14e Shared", alone: false }]);
    expect((await row(sam))?.staff).toBe(true);
    expect((await people(`search=${PREFIX}admin`)).people[0]?.staff).toBe(false);
    expect((await people(`search=${PREFIX}admin`)).people[0]?.you).toBe(true);
    expect((await row(sam))?.you).toBe(false);
    await block(sam, "illegal", "a note");
    expect((await row(sam))?.block).toMatchObject({ reason: "illegal", note: "a note" });
    const shown = (await people(`show=blocked&search=${PREFIX}`)).people;
    expect(shown.filter((p) => p.block === null)).toEqual([]);
    expect(shown.filter((p) => [sam.userId, maya.userId, admin.userId].includes(p.id)).map((p) => p.id)).toEqual([sam.userId]);
    const one = await inOneMoment(sql, async (tx) => {
      const is = await countPeople(tx);
      await tx`UPDATE users SET blocked_at = NULL WHERE id = ${sam.userId}`;
      return is.blocked - (await countPeople(tx)).blocked;
    });
    expect(one).toBe(1);
    expect(adminPeopleSummarySchema.parse((await asAdmin("/v1/admin/people/summary?zone=UTC")).json()).blocked).toBeGreaterThanOrEqual(1);
    // Sam cannot sign in, so Maya is now the only owner there who can.
    expect((await row(maya))?.owns).toEqual([{ name: "A14e Shared", alone: true }]);
    // The gym is not closed by it, and Sam is still its owner.
    expect((await sql<{ status: string }[]>`SELECT status FROM gyms WHERE id = ${ownGym}`)[0]?.status).toBe("active");
  });

  it("other members stop seeing them; their gym still has them, and Unblock brings it all back", async () => {
    for (const p of [sam, maya]) await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${p.userId})`;
    const postId = randomUUID();
    const mayaPost = randomUUID();
    await sql`INSERT INTO gym_posts (id, gym_id, author_user_id, post_key, body, by_member) VALUES (${postId}, ${gymId}, ${sam.userId}, ${randomUUID()}, 'from Sam', true), (${mayaPost}, ${gymId}, ${maya.userId}, ${randomUUID()}, 'from Maya', true)`;
    await sql`INSERT INTO gym_post_comments (gym_id, post_id, author_user_id, by_member, comment_key, body) VALUES (${gymId}, ${mayaPost}, ${sam.userId}, true, ${randomUUID()}, 'Sam says')`;
    const mayaComment = randomUUID();
    await sql`INSERT INTO gym_post_comments (id, gym_id, post_id, author_user_id, by_member, comment_key, body, created_at) VALUES (${mayaComment}, ${gymId}, ${mayaPost}, ${maya.userId}, true, ${randomUUID()}, 'Maya says', now() + interval '1 second')`;
    await sql`INSERT INTO gym_post_comment_reactions (gym_id, comment_id, user_id, reaction) VALUES (${gymId}, ${mayaComment}, ${sam.userId}, ${GYM_POST_REACTIONS[0]})`;
    const challenge = randomUUID();
    const team = randomUUID();
    await sql`INSERT INTO gym_challenges (id, gym_id, challenge_key, name, subject, measure, counted_by, starts_on, ends_on, who, teams) VALUES (${challenge}, ${gymId}, ${randomUUID()}, 'A14e', 'gym_visits', 'days', 'app', '2026-12-01', '2026-12-31', 'joined', 'staff')`;
    await sql`INSERT INTO gym_challenge_teams (id, gym_id, challenge_id, name, position) VALUES (${team}, ${gymId}, ${challenge}, 'Reds', 0)`;
    for (const p of [sam, maya]) {
      await sql`INSERT INTO gym_challenge_people (gym_id, challenge_id, user_id) VALUES (${gymId}, ${challenge}, ${p.userId})`;
      await sql`INSERT INTO gym_challenge_team_people (gym_id, challenge_id, team_id, user_id) VALUES (${gymId}, ${challenge}, ${team}, ${p.userId})`;
    }
    await sql`INSERT INTO gym_post_reactions (gym_id, post_id, user_id, reaction) VALUES (${gymId}, ${mayaPost}, ${sam.userId}, ${GYM_POST_REACTIONS[0]})`;
    await sql`INSERT INTO user_pictures (id, user_id, picture_key, storage_key, content_type, byte_size, width, height) VALUES (${randomUUID()}, ${sam.userId}, ${randomUUID()}, ${`a14e/${uniq()}`}, 'image/jpeg', 100, 10, 10)`;
    await sql`UPDATE users SET date_of_birth = '1990-01-01' WHERE id IN (${sam.userId}, ${maya.userId})`;
    await sql`INSERT INTO gym_referral_settings (gym_id, switched_on, member_gift_kind, member_percent_bp) VALUES (${gymId}, true, 'percent', 1000)`;
    const code = [...randomBytes(16)].map((b) => "abcdefghijklmnopqrstuvwxyz234567".charAt(b % 32)).join("");
    await sql`INSERT INTO gym_referral_links (gym_id, user_id, code) VALUES (${gymId}, ${sam.userId}, ${code})`;
    const seen = async () => {
      const reader = { member: maya.userId };
      const now = new Date();
      return {
        posts: (await posts.postsPage(sql, gymId, reader, null, 20)).map((p) => p.body).sort(),
        comments: (await comments.commentsPage(sql, gymId, mayaPost, reader, null, 20)).map((c) => c.body),
        reactions: (await posts.reactionCounts(sql, gymId, [mayaPost], maya.userId)).length,
        picture: (await pictures.picturesOf(sql, gymId, maya.userId, [sam.userId], now)).length,
        board: (await boards.memberFacts(sql, gymId, sam.userId, now.toISOString())) !== null,
        invite: (await liveInvite(sql, code)) !== null,
        commentReactions: (await comments.reactionCounts(sql, gymId, [mayaComment], maya.userId)).length,
        joined: (await challenges.joinedCounts(sql, gymId, [challenge])).get(challenge) ?? 0,
        inTeam: (await challenges.teamSizes(sql, gymId, [challenge])).get(team) ?? 0,
        inApp: await challenges.inAppCount(sql, gymId),
        mayScore: await sql.begin(async (tx) => (await challenges.inChallenge(tx, gymId, challenge, true, [sam.userId, maya.userId])).has(sam.userId)),
        referrer: await sql.begin(async (tx) => (await referrerNow(tx, gymId, sam.userId)) !== null),
      };
    };
    const shown = {
      posts: ["from Maya", "from Sam"], comments: ["Sam says", "Maya says"], reactions: 1, picture: 1, board: true, invite: true,
      commentReactions: 1, joined: 2, inTeam: 2, inApp: 2, mayScore: true, referrer: true,
    };
    expect(await seen()).toEqual(shown);
    await block(sam);
    expect(await seen()).toEqual({
      posts: ["from Maya"], comments: ["Maya says"], reactions: 0, picture: 0, board: false, invite: false,
      commentReactions: 0, joined: 1, inTeam: 1, inApp: 1, mayScore: false, referrer: false,
    });
    // The gym's own record of them is untouched: still a member, by name.
    expect(await sql`SELECT u.display_name FROM gym_members m JOIN users u ON u.id = m.user_id WHERE m.gym_id = ${gymId} AND m.user_id = ${sam.userId} AND m.removed_at IS NULL AND u.status = 'active'`).toEqual([{ display_name: "A14e Sam" }]);
    await unblock(sam);
    expect(await seen()).toEqual(shown);
  });

  it("what they posted as a business's staff is the business's: it stays, without their name, and the name is back with them", async () => {
    await sql`INSERT INTO gym_members (gym_id, user_id) VALUES (${gymId}, ${maya.userId})`;
    await sql`INSERT INTO gym_staff (gym_id, user_id, role) VALUES (${gymId}, ${sam.userId}, 'trainer')`;
    const postId = randomUUID();
    await sql`INSERT INTO gym_posts (id, gym_id, author_user_id, post_key, body, by_member) VALUES (${postId}, ${gymId}, ${sam.userId}, ${randomUUID()}, 'Closed on Friday', false)`;
    await sql`INSERT INTO gym_post_comments (gym_id, post_id, author_user_id, by_member, comment_key, body) VALUES (${gymId}, ${postId}, ${sam.userId}, false, ${randomUUID()}, 'Until noon')`;
    const seen = async (reader: posts.Reader) => {
      const post = await posts.postById(sql, gymId, postId, reader);
      const comment = (await comments.commentsPage(sql, gymId, postId, reader, null, 20))[0];
      return [post, comment].map((w) => [w?.body, w?.authorName, w?.authorEmail, w?.authorRecordName]);
    };
    const named = [["Closed on Friday", "A14e Sam", sam.email, null], ["Until noon", "A14e Sam", sam.email, null]];
    const unnamed = [["Closed on Friday", null, null, null], ["Until noon", null, null, null]];
    for (const reader of [{ member: maya.userId }, "staff"] as const) {
      expect(await seen(reader)).toEqual(named);
      await block(sam);
      expect(await seen(reader)).toEqual(unnamed);
      await unblock(sam);
    }
    expect(await seen("staff")).toEqual(named);
  });

  const photos = { remove: () => Promise.resolve(true), get: () => Promise.resolve(null) };
  const log = { info: () => undefined, warn: () => undefined, error: () => undefined };
  const deleteAndPurge = async (p: { userId: string }) => {
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${p.userId}`;
    expect(await purgeNow({ sql, log, photos }, p.userId, new Date())).toBe("purged");
  };

  it("a blocked person who deletes their account cannot start again with the same address, Google or Apple for a year; anybody else can", async () => {
    await block(sam, "abuse", "a note about Sam");
    await deleteAndPurge(sam);
    await deleteAndPurge(maya);
    // Nothing kept says who it was.
    expect((await sql`SELECT 1 FROM person_blocks WHERE user_id = ${sam.userId}`).length).toBe(0);
    const kept = await sql<{ kind: string; key_hash: string; reason: string; days: number }[]>`
      SELECT kind, key_hash, reason, round(extract(epoch FROM expires_at - now()) / 86400)::int AS days FROM blocked_sign_ins ORDER BY kind`;
    expect(kept.map(({ kind, reason, days }) => ({ kind, reason, days }))).toEqual(["apple", "email", "google"].map((kind) => ({ kind, reason: "abuse", days: BLOCKED_SIGN_IN_KEEP_DAYS })));
    for (const k of kept) expect(k.key_hash).toMatch(/^[0-9a-f]{64}$/);

    const refused = { status: 403, error: ACCOUNT_BLOCKED, message: accountBlockedWords("abuse") };
    expect(read(await byCode(sam.email))).toEqual(refused);
    expect(read(await byCode(sam.email.replace("@", "+x@"), "phone"))).toEqual(refused);
    expect(read(await byGooglePhone(`a14e-g-${uniq()}`, sam.email))).toEqual(refused);
    expect(read(await byGooglePhone(sam.google, elsewhere()))).toEqual(refused);
    expect(read(await byApple(sam.apple, elsewhere()))).toEqual(refused);
    expect(await googleWhy((await byGoogleWeb(sam.google, sam.email)).headers.location)).toBe(accountBlockedWords("abuse"));
    expect(read(await send("/v1/auth/register", { email: sam.email, password: PASSWORD, displayName: "A14e Back" }))).toMatchObject({ status: 400, error: "email_taken" });
    // Refused with no account of ours to keep it for: Apple's own yes is given back.
    expect(exchanged).toContain(sam.apple);
    // Maya, never blocked, deleted hers the same way and comes back freely.
    expect((await byCode(maya.email)).statusCode).toBe(200);
    // Nor can an account already signed in be moved onto it, asked for or confirmed.
    const mover = await makePerson("Mover");
    expect(await emailTaken(sql, sam.email)).toBe(true);
    expect(await emailTaken(sql, elsewhere())).toBe(false);
    expect((await moveAccountEmail(sql, { JWT_SECRET: baseEnv.JWT_SECRET }, { userId: mover.userId, from: mover.email, to: sam.email })).kind).toBe("taken");
    expect((await moveAccountEmail(sql, { JWT_SECRET: baseEnv.JWT_SECRET }, { userId: mover.userId, from: mover.email, to: elsewhere() })).kind).toBe("moved");

    // A day before the year is up it stands; the clean-up after the year lets it go.
    const inDays = (n: number) => new Date(Date.now() + n * DAY);
    await purgeDueUsers({ sql, log, photos, purgeOne: () => Promise.resolve("skipped") }, { now: inDays(BLOCKED_SIGN_IN_KEEP_DAYS - 1) });
    expect((await sql`SELECT 1 FROM blocked_sign_ins`).length).toBe(3);
    const swept = await purgeDueUsers({ sql, log, photos, purgeOne: () => Promise.resolve("skipped") }, { now: inDays(BLOCKED_SIGN_IN_KEEP_DAYS + 1) });
    expect(swept.blockedSignInsExpired).toBe(3);
    expect((await byCode(sam.email)).statusCode).toBe(200);
  });

  it("an address still blocked with no account is found by searching for it, and let back in", async () => {
    await block(sam, "spam");
    expect((await people(`search=${sam.email}`)).kept).toBeNull();
    // In the days the deletion can be undone, and after them.
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${sam.userId}`;
    expect(await people(`search=${sam.email}`)).toMatchObject({ people: [], kept: { email: sam.email, reason: "spam" } });
    // Spelled another way, as a sign-in refuses it.
    const spelled = sam.email.replace("@", "+z@");
    expect(read(await byCode(spelled))).toMatchObject({ status: 403, error: ACCOUNT_BLOCKED });
    expect((await people(`search=${encodeURIComponent(spelled)}`)).kept).toMatchObject({ email: spelled, reason: "spam" });
    expect(await purgeNow({ sql, log, photos }, sam.userId, new Date())).toBe("purged");
    expect(await people(`search=${sam.email.toUpperCase()}`)).toMatchObject({ people: [], kept: { email: sam.email, reason: "spam" } });
    expect((await people(`search=${sam.email.slice(0, -4)}`)).kept).toBeNull();
    expect(read(await asAdmin("/v1/admin/blocked-sign-ins/lift", { email: "not an address" })).status).toBe(400);
    expect((await asAdmin("/v1/admin/blocked-sign-ins/lift", { email: sam.email })).json()).toEqual({ lifted: true });
    expect(read(await asAdmin("/v1/admin/blocked-sign-ins/lift", { email: sam.email }))).toMatchObject({ status: 404, error: "not_blocked" });
    expect((await people(`search=${sam.email}`)).kept).toBeNull();
    // With the Google and Apple accounts that were theirs.
    expect((await sql`SELECT 1 FROM blocked_sign_ins`).length).toBe(0);
    expect((await byGooglePhone(sam.google, sam.email)).statusCode).toBe(200);

    // Lifted in the undo days, however it is spelled, the account comes back unblocked.
    await block(maya);
    await sql`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${maya.userId}`;
    expect((await asAdmin("/v1/admin/blocked-sign-ins/lift", { email: maya.email.replace("@", "+z@") })).statusCode).toBe(200);
    await sql`UPDATE users SET status = 'active', deleted_at = NULL WHERE id = ${maya.userId}`;
    expect((await byCode(maya.email)).statusCode).toBe(200);
  });

  it("two accounts of one mailbox, both blocked and deleted: unblocking the address lets back in everything that was theirs", async () => {
    const other = await makePerson("Two", sam.email.replace("@", "+two@"));
    for (const p of [sam, other]) await block(p);
    for (const p of [sam, other]) await deleteAndPurge(p);
    // One address between them, two Google accounts and two Apple Accounts.
    expect((await sql`SELECT 1 FROM blocked_sign_ins`).length).toBe(5);
    expect((await asAdmin("/v1/admin/blocked-sign-ins/lift", { email: sam.email })).json()).toEqual({ lifted: true });
    expect((await sql`SELECT 1 FROM blocked_sign_ins`).length).toBe(0);
    expect((await byGooglePhone(sam.google, sam.email)).statusCode).toBe(200);
    expect((await byApple(other.apple, elsewhere())).statusCode).toBe(200);
  });

  it("an address an open account uses is never said to be blocked with no account, though its mailbox's other one is", async () => {
    const other = await makePerson("Two", sam.email.replace("@", "+two@"));
    await block(sam, "spam");
    await deleteAndPurge(sam);
    const used = await people(`search=${encodeURIComponent(other.email)}`);
    expect({ kept: used.kept, found: used.people.map((p) => p.id) }).toEqual({ kept: null, found: [other.userId] });
    // The blocked address itself is still found, and the other account still signs in.
    expect((await people(`search=${encodeURIComponent(sam.email)}`)).kept).toMatchObject({ email: sam.email, reason: "spam" });
    expect((await byCode(other.email)).statusCode).toBe(200);
  });

  it("What you did lists each block with its reason and note, and each unblock; the reason and the note go with the account", async () => {
    await sql`DELETE FROM audit_log WHERE actor_user_id = ${admin.userId} AND action LIKE 'admin.%block%'`;
    await block(sam, "terms", "posted a stranger's phone number");
    await unblock(sam);
    await block(sam, "abuse");
    const listed = async () => adminChangesResponseSchema.parse((await asAdmin("/v1/admin/changes")).json()).changes.slice(0, 4).map((c) => ({ ...c, id: undefined, at: undefined }));
    const person = { name: "A14e Sam", email: sam.email };
    expect((await listed()).slice(0, 3)).toEqual([
      { kind: "person_blocked", person, reason: "abuse", note: "" },
      { kind: "person_unblocked", person },
      { kind: "person_blocked", person, reason: "terms", note: "posted a stranger's phone number" },
    ]);
    await deleteAndPurge(sam);
    await asAdmin("/v1/admin/blocked-sign-ins/lift", { email: sam.email });
    expect(await listed()).toEqual([
      { kind: "sign_in_unblocked" },
      { kind: "person_blocked", person: null, reason: null, note: "" },
      { kind: "person_unblocked", person: null },
      { kind: "person_blocked", person: null, reason: null, note: "" },
    ]);
    // The log that is kept never held the reason, the note or the address.
    const log14e = await sql<{ meta: unknown; target_id: string | null }[]>`SELECT meta, target_id FROM audit_log WHERE actor_user_id = ${admin.userId} AND action LIKE 'admin.%block%'`;
    expect(JSON.stringify(log14e)).not.toMatch(/phone number|@example\.com|abuse|terms/);
  });
});
