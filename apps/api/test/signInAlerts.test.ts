// AN EMAIL WHEN AN ACCOUNT SIGNS IN ON A NEW BROWSER OR PHONE (rulings/2026-12-06-new-sign-in-alert.md). The worst thing
// this job could do: a stranger signs in to Priya's account on a browser it has never used and Priya is never told, or
// the email goes to somebody else. Through the real routes on real Postgres (DATABASE_URL-gated); every claim is read
// from the emails the transport was handed or from the tables.
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { SIGN_IN_ALERT_WORDS, phoneRefreshResponseSchema, signInAlertPageSchema, verifyCodePhoneResponseSchema, type SignInAlertPage } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailMessage } from "../src/email/resend.js";
import type { GoogleIdentity, GooglePhoneIdentity, GooglePhoneVerifier, GoogleVerifier } from "../src/modules/auth/google.js";
import { rotateRefreshToken } from "../src/modules/auth/repo.js";
import { BROWSER_COOKIE, OAUTH_STATE_COOKIE, REFRESH_COOKIE, sha256Hex } from "../src/modules/auth/tokens.js";
import { KNOWN_BROWSERS_LEARNED_MOST, learnBrowser } from "../src/modules/signInAlerts/repo.js";
import { sendDueSignInAlerts } from "../src/modules/signInAlerts/send.js";
import { blockedBy, connectionId } from "./heldLock.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

const PREFIX = "sialert-t-";
const CHROME_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";
const SAFARI_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7_1) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const PHONE_APP = "okhttp/4.12.0";
const WEB_ORIGIN = "http://localhost:5173";
const config = () =>
  loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: url ?? "",
    WEB_ORIGIN,
    JWT_SECRET: "sign-in-alerts-secret-0123456789abcdef", // dummy test value, gitleaks:allow
    LOG_LEVEL: "error",
  });

type App = Awaited<ReturnType<typeof buildApp>>;
/** One browser: the cookies it keeps, and the User-Agent it sends. */
interface Browser {
  jar: Map<string, string>;
  userAgent: string;
}
interface Person {
  email: string;
  userId: string;
}

let ipCounter = 0;
const nextIp = () => `10.86.${String(Math.floor(ipCounter / 250) % 250)}.${String((ipCounter++ % 250) + 1)}`;
let seq = 0;
const uniq = (): string => `${String(Date.now())}${String(seq++)}`;
const browser = (userAgent: string): Browser => ({ jar: new Map(), userAgent });

d("An email when an account signs in on a new browser (real Postgres)", { timeout: 120_000 }, () => {
  const sql = postgres(url ?? "", { prepare: false, max: 6 });
  const signInCodes = new Map<string, string>();
  const sent: EmailMessage[] = [];
  const identities = new Map<string, GoogleIdentity>();
  const googleVerifier: GoogleVerifier = {
    authUrl: (state) => `https://accounts.google.test/o/oauth2/v2/auth?state=${encodeURIComponent(state)}`,
    exchange: (code) => {
      const id = identities.get(code);
      return id === undefined ? Promise.reject(new Error("unknown code")) : Promise.resolve(id);
    },
  };
  /** Google's answers in the phone app, by the answer the test hands it; the server's own word checks stay real. */
  const phoneIdentities = new Map<string, GooglePhoneIdentity>();
  const googlePhoneVerifier: GooglePhoneVerifier = {
    clientId: "sign-in-alerts.apps.googleusercontent.test",
    verify: (idToken) => {
      const id = phoneIdentities.get(idToken);
      return id === undefined ? Promise.reject(new Error("unknown answer")) : Promise.resolve(id);
    },
  };
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  let refuse = false;
  let refused = 0;
  /** Every try, refused or not: to whom, and its idempotency key. */
  const tries: { to: string; key: string | undefined }[] = [];
  const transport = {
    send: (message: EmailMessage) => {
      tries.push({ to: message.to, key: message.idempotencyKey });
      if (refuse) {
        refused += 1;
        return Promise.reject(new Error("refused"));
      }
      sent.push(message);
      return Promise.resolve();
    },
  };

  const mine = sql`SELECT id FROM users WHERE email LIKE ${`${PREFIX}%@example.com`}`;
  const cleanup = async () => {
    await sql`DELETE FROM sign_in_alerts WHERE user_id IN (${mine})`;
    await sql`DELETE FROM known_browsers WHERE user_id IN (${mine})`;
    await sql`DELETE FROM sign_in_codes WHERE email LIKE ${`${PREFIX}%@example.com`}`;
    await sql`DELETE FROM users WHERE email LIKE ${`${PREFIX}%@example.com`}`;
  };

  beforeAll(async () => {
    await cleanup();
    app = await buildApp(config(), {
      emailSender: {
        sendVerificationEmail: () => Promise.resolve(),
        sendPasswordResetEmail: () => Promise.resolve(),
        sendSignInCodeEmail: (email, code) => {
          signInCodes.set(email, code);
          return Promise.resolve();
        },
      },
      googleVerifier,
      googlePhoneVerifier,
      signInAlertTransport: transport,
    });
  });

  afterAll(async () => {
    await app?.close();
    await cleanup();
    await sql.end({ timeout: 5 });
  });

  /** Cookies a reply sets go into the browser's jar; one set empty is taken out of it, as a browser does. */
  const absorb = (b: Browser, res: { cookies: { name: string; value: string; maxAge?: number }[] }) => {
    for (const c of res.cookies) {
      if (c.value === "" || c.maxAge === 0) b.jar.delete(c.name);
      else b.jar.set(c.name, c.value);
    }
  };
  const call = async (b: Browser, method: "GET" | "POST", path: string, payload?: unknown) => {
    const res = await api().inject({
      method,
      url: path,
      remoteAddress: nextIp(),
      cookies: Object.fromEntries(b.jar),
      headers: { "user-agent": b.userAgent, ...(payload === undefined ? {} : { "content-type": "application/json" }) },
      ...(payload === undefined ? {} : { payload: JSON.stringify(payload) }),
    });
    absorb(b, res);
    return res;
  };

  const askCode = async (email: string) => {
    // Past the minute between two codes for one address.
    await sql`UPDATE sign_in_codes SET created_at = created_at - interval '2 minutes' WHERE email = ${email}`;
    const res = await api().inject({ method: "POST", url: "/v1/auth/code/send", remoteAddress: nextIp(), headers: { "content-type": "application/json" }, payload: JSON.stringify({ email }) });
    expect(res.statusCode, res.body).toBe(200);
    return signInCodes.get(email) ?? "";
  };
  /** A sign-in by emailed code, in this browser. */
  const signInByCode = async (b: Browser, email: string) => {
    const code = await askCode(email);
    const res = await call(b, "POST", "/v1/auth/code/verify", { email, code });
    expect(res.statusCode, res.body).toBe(200);
  };
  /** A sign-in with Google, in this browser. */
  const signInWithGoogle = async (b: Browser, email: string) => {
    const code = `g-${uniq()}`;
    identities.set(code, { subject: `${PREFIX}sub-${email}`, email, name: "Priya Shah" });
    await call(b, "GET", "/v1/auth/google");
    const state = b.jar.get(OAUTH_STATE_COOKIE) ?? "";
    const res = await call(b, "GET", `/v1/auth/google/callback?code=${code}&state=${encodeURIComponent(state)}`);
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`${WEB_ORIGIN}/auth/google/success`);
  };
  /** A phone app's request: no cookie, no Origin. */
  const fromPhone = (path: string, payload: unknown) =>
    api().inject({
      method: "POST",
      url: path,
      remoteAddress: nextIp(),
      headers: { "user-agent": PHONE_APP, "content-type": "application/json" },
      payload: JSON.stringify(payload),
    });
  /** A sign-in by emailed code in the phone app, with the phone's own key (12f) or, as the app before it, none. */
  const signInOnPhone = async (email: string, deviceKey?: string): Promise<string> => {
    const code = await askCode(email);
    const res = await fromPhone("/v1/auth/code/verify", { email, code, client: "phone", ...(deviceKey === undefined ? {} : { deviceKey }) });
    expect(res.statusCode, res.body).toBe(200);
    return verifyCodePhoneResponseSchema.parse(JSON.parse(res.body)).tokens.refreshToken;
  };
  /** Google in the phone app: the server's one-time word, Google's answer with it (`phoneIdentities`), then the sign-in. */
  const googleOnPhone = async (email: string, deviceKey?: string): Promise<string> => {
    const start = await fromPhone("/v1/auth/google/phone/start", {});
    expect(start.statusCode, start.body).toBe(200);
    const { nonce } = JSON.parse(start.body) as { nonce: string };
    const idToken = `phone-${uniq()}`;
    phoneIdentities.set(idToken, { subject: `${PREFIX}sub-${email}`, email, name: "Priya Shah", nonce });
    const res = await fromPhone("/v1/auth/google/phone", { idToken, ...(deviceKey === undefined ? {} : { deviceKey }) });
    expect(res.statusCode, res.body).toBe(200);
    return verifyCodePhoneResponseSchema.parse(JSON.parse(res.body)).tokens.refreshToken;
  };
  /** A phone's own key, as the app makes it: 32 random bytes, written out. */
  const phoneKey = (): string => randomBytes(32).toString("hex");
  const signOut = async (b: Browser) => {
    expect((await call(b, "POST", "/v1/auth/logout")).statusCode).toBeLessThan(300);
  };
  /** A new account, made by its first sign-in in this browser. */
  const person = async (first: string, b: Browser): Promise<Person> => {
    const email = `${PREFIX}${first.toLowerCase()}-${uniq()}@example.com`;
    await signInByCode(b, email);
    const userId = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id ?? "";
    await sql`UPDATE users SET display_name = ${`${first} Shah`} WHERE id = ${userId}`;
    return { email, userId };
  };

  /** A new account, made by its first sign-in on this phone (quiet, as every account's first sign-in is). */
  const personOnPhone = async (first: string, deviceKey: string): Promise<Person> => {
    const email = `${PREFIX}${first.toLowerCase()}-${uniq()}@example.com`;
    await signInOnPhone(email, deviceKey);
    const userId = (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id ?? "";
    await sql`UPDATE users SET display_name = ${`${first} Shah`} WHERE id = ${userId}`;
    return { email, userId };
  };

  const emailsTo = (who: Person) => sent.filter((m) => m.to === who.email);
  /** The request's own send runs once its reply has gone: wait for it, then make sure nothing more comes. */
  const settle = async (check: () => boolean): Promise<void> => {
    for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 30));
    expect(check()).toBe(true);
  };
  const quiet = async () => {
    await new Promise((r) => setTimeout(r, 300));
  };
  const tokenIn = (message: EmailMessage | undefined): string => /\/sign-in-alert#([0-9a-f]{64})/.exec(message?.text ?? "")?.[1] ?? "";
  const page = async (path: "read" | "stop", token: string): Promise<{ status: number; page: SignInAlertPage | null; body: string }> => {
    const res = await api().inject({ method: "POST", url: `/v1/sign-in-alert/${path}`, remoteAddress: nextIp(), headers: { "content-type": "application/json" }, payload: JSON.stringify({ token }) });
    const parsed = signInAlertPageSchema.safeParse(JSON.parse(res.body));
    return { status: res.statusCode, page: parsed.success ? parsed.data : null, body: res.body };
  };
  const waitUntil = async (check: () => boolean | Promise<boolean>): Promise<void> => {
    for (let i = 0; i < 100 && !(await check()); i += 1) await new Promise((r) => setTimeout(r, 30));
    expect(await check()).toBe(true);
  };
  /** Until the server has written down that this person's emails went: it does so just after each leaves, and would undo what a test
   *  writes on the row before that. */
  const writtenDown = (who: Person) =>
    waitUntil(async () => (await sql`SELECT 1 FROM sign_in_alerts WHERE user_id = ${who.userId} AND sent_at IS NULL`).length === 0);
  const knownRows = async (who: Person) =>
    (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM known_browsers WHERE user_id = ${who.userId}`)[0]?.n ?? 0;
  const liveSignIns = async (who: Person) =>
    (await sql<{ n: number }[]>`SELECT count(DISTINCT family_id)::int AS n FROM refresh_tokens WHERE user_id = ${who.userId} AND revoked_at IS NULL`)[0]?.n ?? 0;

  // ── THE WORST THING, FIRST ─────────────────────────────────────────────────────────────────────────────────────
  it("a stranger's sign-in on a browser Priya's account has never used emails Priya once, at her own address, and nobody else", async () => {
    const laptop = browser(CHROME_WINDOWS);
    const priya = await person("Priya", laptop);
    const ben = await person("Ben", browser(SAFARI_MAC));
    await quiet();
    // Each account's first sign-in is its own: nothing to tell.
    expect(emailsTo(priya)).toHaveLength(0);
    expect(emailsTo(ben)).toHaveLength(0);

    const strangers = browser(FIREFOX_LINUX);
    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const email = emailsTo(priya)[0];
    expect(email?.subject).toBe(SIGN_IN_ALERT_WORDS.subject);
    expect(email?.text).toContain(SIGN_IN_ALERT_WORDS.noticed(true));
    expect(email?.text).toContain("Firefox on Linux");
    expect(email?.text).toContain(SIGN_IN_ALERT_WORDS.methods.code);
    expect(email?.text).toContain(priya.email);
    expect(email?.text).toContain(`${WEB_ORIGIN}/sign-in-alert#`);
    expect(emailsTo(ben)).toHaveLength(0);
    // Nobody else at all.
    expect(sent.filter((m) => m.subject === SIGN_IN_ALERT_WORDS.subject && m.to !== priya.email)).toHaveLength(0);

    // The same browser again, after signing out: it is known now.
    await signOut(strangers);
    await signInByCode(strangers, priya.email);
    // Her own laptop again.
    await signOut(laptop);
    await signInByCode(laptop, priya.email);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(1);
    // The worker finds nothing more to send.
    await sendDueSignInAlerts({ sql, transport, log: api().log, config: config() });
    expect(emailsTo(priya)).toHaveLength(1);
  });

  // ── THE SAME PHONE (ROADMAP Stage 5 item 12f): THE WORST THING FIRST ──────────────────────────────────────────
  // A stranger signs in to Priya's account on their own phone and Priya is never told.
  it("a stranger's phone signing in to Priya's account emails Priya at once; her own phone again sends nothing", async () => {
    const before = sent.length;
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const ben = await person("Ben", browser(SAFARI_MAC));
    await quiet();
    expect(emailsTo(priya)).toHaveLength(0);

    // Her own phone, which her account has never used: told once, as a device she has not used.
    const herPhone = phoneKey();
    await signInOnPhone(priya.email, herPhone);
    await settle(() => emailsTo(priya).length === 1);
    expect(emailsTo(priya)[0]?.text).toContain(SIGN_IN_ALERT_WORDS.noticed(true));
    expect(emailsTo(priya)[0]?.text).toContain(SIGN_IN_ALERT_WORDS.phoneApp);
    // The same phone again: nothing.
    await signInOnPhone(priya.email, herPhone);
    await signInOnPhone(priya.email, herPhone);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(1);

    // A stranger's phone: told at once, to her.
    const strangersPhone = phoneKey();
    await signInOnPhone(priya.email, strangersPhone);
    await settle(() => emailsTo(priya).length === 2);
    expect(emailsTo(priya)[1]?.text).toContain(SIGN_IN_ALERT_WORDS.noticed(true));
    expect(emailsTo(priya)[1]?.text).toContain(SIGN_IN_ALERT_WORDS.methods.code);

    // Ben's own phone is known for Ben, never for her.
    const bensPhone = phoneKey();
    await signInOnPhone(ben.email, bensPhone);
    await settle(() => emailsTo(ben).length === 1);
    await signInOnPhone(ben.email, bensPhone);
    await signInOnPhone(priya.email, bensPhone);
    await settle(() => emailsTo(priya).length === 3);

    // A phone that sends no key (the app before this job) is told every time, and the email does not call it new.
    await signInOnPhone(priya.email);
    await settle(() => emailsTo(priya).length === 4);
    expect(emailsTo(priya)[3]?.text).toContain(SIGN_IN_ALERT_WORDS.noticed(false));
    expect(emailsTo(priya)[3]?.text).not.toContain("haven't used before");
    await signInOnPhone(priya.email);
    await settle(() => emailsTo(priya).length === 5);

    // Her own phone still sends nothing; Ben was told only of his own phone; nobody else was told anything.
    await signInOnPhone(priya.email, herPhone);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(5);
    expect(emailsTo(ben)).toHaveLength(1);
    expect(sent.slice(before).filter((m) => m.subject === SIGN_IN_ALERT_WORDS.subject && m.to !== priya.email && m.to !== ben.email)).toHaveLength(0);
    // Only its SHA-256 is kept, never the key.
    const kept = await sql<{ key_hash: string }[]>`SELECT key_hash FROM known_browsers WHERE user_id = ${priya.userId}`;
    expect(kept.map((r) => r.key_hash)).toEqual(expect.arrayContaining([sha256Hex(herPhone), sha256Hex(strangersPhone), sha256Hex(bensPhone)]));
    expect(kept.some((r) => r.key_hash === herPhone)).toBe(false);
  });

  it("Google in the phone app: a phone the account never used is told, the same phone again is not", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const herPhone = phoneKey();
    await googleOnPhone(priya.email, herPhone);
    await settle(() => emailsTo(priya).length === 1);
    expect(emailsTo(priya)[0]?.text).toContain(SIGN_IN_ALERT_WORDS.methods.google);
    expect(emailsTo(priya)[0]?.text).toContain(SIGN_IN_ALERT_WORDS.noticed(true));
    await googleOnPhone(priya.email, herPhone);
    // By code on the same phone: the same phone.
    await signInOnPhone(priya.email, herPhone);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(1);
    await googleOnPhone(priya.email, phoneKey());
    await settle(() => emailsTo(priya).length === 2);
    await googleOnPhone(priya.email);
    await settle(() => emailsTo(priya).length === 3);
  });

  it("No on an email about a stranger's phone forgets that phone, which is told again; her own phone stays known", async () => {
    // Her account made on her own phone: known before any email.
    const herPhone = phoneKey();
    const priya = await personOnPhone("Priya", herPhone);
    // Her new laptop: told, and never answered, so the server cannot tell it from a stranger's.
    const laptop = browser(CHROME_WINDOWS);
    await signInByCode(laptop, priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const strangersPhone = phoneKey();
    await signInOnPhone(priya.email, strangersPhone);
    await settle(() => emailsTo(priya).length === 2);
    const read = await page("read", tokenIn(emailsTo(priya)[1]));
    expect(read.page?.state === "open" ? [read.page.client, read.page.newDevice] : null).toEqual(["phone", true]);

    const stop = await page("stop", tokenIn(emailsTo(priya)[1]));
    expect(stop.page?.state).toBe("done");
    expect(await liveSignIns(priya)).toBe(0);
    expect((await sql`SELECT 1 FROM known_browsers WHERE user_id = ${priya.userId} AND key_hash = ${sha256Hex(strangersPhone)}`).length).toBe(0);

    await signInOnPhone(priya.email, strangersPhone);
    await settle(() => emailsTo(priya).length === 3);
    // First seen since the earliest email: told once more, then known again.
    await signInByCode(laptop, priya.email);
    await settle(() => emailsTo(priya).length === 4);
    await signOut(laptop);
    await signInByCode(laptop, priya.email);
    await signInOnPhone(priya.email, herPhone);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(4);
  });

  // Round one, H1: a stranger signed in swaps their phone's key on a refresh; No must forget the swapped key too.
  it("No forgets a key a stranger's phone swapped to on a refresh: their next sign-in with it is told; her own phone stays known", async () => {
    const herPhone = phoneKey();
    const priya = await personOnPhone("Priya", herPhone);
    const token = await signInOnPhone(priya.email, phoneKey());
    await settle(() => emailsTo(priya).length === 1);
    const swapped = phoneKey();
    expect((await fromPhone("/v1/auth/refresh", { refreshToken: token, deviceKey: swapped })).statusCode).toBe(200);
    expect((await page("stop", tokenIn(emailsTo(priya)[0]))).page?.state).toBe("done");

    await signInOnPhone(priya.email, swapped);
    await settle(() => emailsTo(priya).length === 2);
    await signInOnPhone(priya.email, herPhone);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(2);
  });

  // Re-check, H1: No pressed on the stranger's NEWER email must forget the keys their first sign-in left too.
  it("No on the stranger's second email forgets the keys of their first sign-in and its refresh: both are told again", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const first = phoneKey();
    const token = await signInOnPhone(priya.email, first);
    await settle(() => emailsTo(priya).length === 1);
    const swapped = phoneKey();
    expect((await fromPhone("/v1/auth/refresh", { refreshToken: token, deviceKey: swapped })).statusCode).toBe(200);
    await signInOnPhone(priya.email, phoneKey());
    await settle(() => emailsTo(priya).length === 2);
    expect((await page("stop", tokenIn(emailsTo(priya)[1]))).page?.state).toBe("done");

    await signInOnPhone(priya.email, swapped);
    await settle(() => emailsTo(priya).length === 3);
    await signInOnPhone(priya.email, first);
    await settle(() => emailsTo(priya).length === 4);
  });

  it("No on an email about a phone that sent no key forgets the key it sent on a later refresh", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const token = await signInOnPhone(priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const learned = phoneKey();
    expect((await fromPhone("/v1/auth/refresh", { refreshToken: token, deviceKey: learned })).statusCode).toBe(200);
    expect((await page("stop", tokenIn(emailsTo(priya)[0]))).page?.state).toBe("done");

    await signInOnPhone(priya.email, learned);
    await settle(() => emailsTo(priya).length === 2);
  });

  it("No on an email about a stranger's browser forgets a cookie they swapped to on a refresh", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const strangers = browser(FIREFOX_LINUX);
    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const swapped = phoneKey();
    strangers.jar.set(BROWSER_COOKIE, swapped);
    expect((await call(strangers, "POST", "/v1/auth/refresh")).statusCode).toBe(204);
    expect((await page("stop", tokenIn(emailsTo(priya)[0]))).page?.state).toBe("done");

    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 2);
  });

  // Round one, L1: refreshes cannot make the server keep an endless list of one account's devices.
  it(`a refresh learns no new key once the account holds ${String(KNOWN_BROWSERS_LEARNED_MOST)} browsers and phones, and still keeps a known one fresh`, async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const herPhone = phoneKey();
    const token = await signInOnPhone(priya.email, herPhone);
    await settle(() => emailsTo(priya).length === 1);
    expect(await knownRows(priya)).toBe(2);
    await sql`
      INSERT INTO known_browsers (user_id, key_hash)
      SELECT ${priya.userId}, md5(random()::text) || md5(random()::text)
      FROM generate_series(1, ${KNOWN_BROWSERS_LEARNED_MOST - 2})`;
    expect(await knownRows(priya)).toBe(KNOWN_BROWSERS_LEARNED_MOST);
    await sql`UPDATE known_browsers SET last_seen_at = now() - interval '2 days' WHERE user_id = ${priya.userId} AND key_hash = ${sha256Hex(herPhone)}`;

    const another = phoneKey();
    const first = await fromPhone("/v1/auth/refresh", { refreshToken: token, deviceKey: another });
    expect(first.statusCode).toBe(200);
    expect(await knownRows(priya)).toBe(KNOWN_BROWSERS_LEARNED_MOST);
    const next = phoneRefreshResponseSchema.parse(JSON.parse(first.body)).tokens.refreshToken;
    expect((await fromPhone("/v1/auth/refresh", { refreshToken: next, deviceKey: herPhone })).statusCode).toBe(200);
    const fresh = await sql<{ fresh: boolean }[]>`
      SELECT last_seen_at > now() - interval '1 minute' AS fresh FROM known_browsers
      WHERE user_id = ${priya.userId} AND key_hash = ${sha256Hex(herPhone)}`;
    expect(fresh[0]?.fresh).toBe(true);
    // The key not learned is a phone never seen: its sign-in is told.
    await signInOnPhone(priya.email, another);
    await settle(() => emailsTo(priya).length === 2);
  });

  it("a phone signed in before this job is learned on its next refresh, quietly; a refused refresh learns nothing", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    // Signed in by the app before this job: no key, told.
    const refreshToken = await signInOnPhone(priya.email);
    await settle(() => emailsTo(priya).length === 1);
    // The new app's first refresh sends its key.
    const herPhone = phoneKey();
    const refreshed = await fromPhone("/v1/auth/refresh", { refreshToken, deviceKey: herPhone });
    expect(refreshed.statusCode, refreshed.body).toBe(200);
    await signInOnPhone(priya.email, herPhone);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(1);

    // A refresh the server refuses (a token that is nobody's) remembers nothing.
    const strangersPhone = phoneKey();
    const refused = await fromPhone("/v1/auth/refresh", { refreshToken: randomBytes(32).toString("hex"), deviceKey: strangersPhone });
    expect(refused.statusCode).toBe(401);
    expect((await sql`SELECT 1 FROM known_browsers WHERE key_hash = ${sha256Hex(strangersPhone)}`).length).toBe(0);
    await signInOnPhone(priya.email, strangersPhone);
    await settle(() => emailsTo(priya).length === 2);
  });

  it("a key that is not a phone's own is refused before anybody is signed in, and a browser cannot send one", async () => {
    const email = `${PREFIX}kai-${uniq()}@example.com`;
    // One code: a body refused never spends it.
    const code = await askCode(email);
    for (const deviceKey of ["", "abc", "A".repeat(64), `${"0".repeat(63)}g`, "0".repeat(65), 7, null]) {
      const res = await fromPhone("/v1/auth/code/verify", { email, code, client: "phone", deviceKey });
      expect(res.statusCode, String(deviceKey)).toBe(400);
      expect(res.body).not.toContain("refreshToken");
    }
    // From a browser: the cookie is its key, never the body.
    const laptop = browser(CHROME_WINDOWS);
    expect((await call(laptop, "POST", "/v1/auth/code/verify", { email, code, deviceKey: phoneKey() })).statusCode).toBe(400);
    expect(laptop.jar.size).toBe(0);
    expect((await sql`SELECT 1 FROM users WHERE email = ${email}`).length).toBe(0);
    // The code was never spent: the phone's own key signs in with it.
    expect((await fromPhone("/v1/auth/code/verify", { email, code, client: "phone", deviceKey: phoneKey() })).statusCode).toBe(200);
    expect((await fromPhone("/v1/auth/google/phone", { idToken: "x", deviceKey: "abc" })).statusCode).toBe(400);
    expect((await fromPhone("/v1/auth/refresh", { refreshToken: randomBytes(32).toString("hex"), deviceKey: "abc" })).statusCode).toBe(400);
  });

  it("Google on a never-used browser emails her too, and Ben's browser never counts as hers", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const bensLaptop = browser(SAFARI_MAC);
    const ben = await person("Ben", bensLaptop);

    await signInWithGoogle(browser(CHROME_WINDOWS), priya.email);
    await settle(() => emailsTo(priya).length === 1);
    expect(emailsTo(priya)[0]?.text).toContain(SIGN_IN_ALERT_WORDS.methods.google);
    expect(emailsTo(priya)[0]?.text).toContain("Chrome on Windows");

    // Priya signs in on Ben's laptop: known for Ben, never for her.
    await signOut(bensLaptop);
    await signInByCode(bensLaptop, priya.email);
    await settle(() => emailsTo(priya).length === 2);
    expect(emailsTo(priya)[1]?.text).toContain("Safari on Mac");
    await quiet();
    expect(emailsTo(ben)).toHaveLength(0);
  });

  it("the phone app that sends no key emails her, naming the app, and never says it is a phone she has not used", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    await signInOnPhone(priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const text = emailsTo(priya)[0]?.text ?? "";
    expect(text).toContain(SIGN_IN_ALERT_WORDS.phoneApp);
    expect(text).toContain(SIGN_IN_ALERT_WORDS.noticed(false));
    expect(text).not.toContain("haven't used before");
    const read = await page("read", tokenIn(emailsTo(priya)[0]));
    expect(read.page?.state === "open" ? [read.page.client, read.page.newDevice] : null).toEqual(["phone", false]);
  });

  it("an account used only on a phone that sends no key: its first sign-in is quiet, each one after is told, No keeps it so, one row kept", async () => {
    const email = `${PREFIX}mia-${uniq()}@example.com`;
    await signInOnPhone(email);
    const mia: Person = { email, userId: (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`)[0]?.id ?? "" };
    await quiet();
    expect(emailsTo(mia)).toHaveLength(0);
    await signInOnPhone(email);
    await settle(() => emailsTo(mia).length === 1);
    await signInOnPhone(email);
    await settle(() => emailsTo(mia).length === 2);
    // The phone sends no key of its own: one row stands for it, not one for every sign-in.
    expect(await knownRows(mia)).toBe(1);
    expect((await page("stop", tokenIn(emailsTo(mia)[1]))).page?.state).toBe("done");
    await signInOnPhone(email);
    await settle(() => emailsTo(mia).length === 3);
    expect(await knownRows(mia)).toBe(1);
  });

  it("No on the email's page signs out only Priya, on every device, and her next sign-in on that browser emails again", async () => {
    const laptop = browser(CHROME_WINDOWS);
    const priya = await person("Priya", laptop);
    const bensLaptop = browser(SAFARI_MAC);
    const ben = await person("Ben", bensLaptop);
    const strangers = browser(FIREFOX_LINUX);
    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const token = tokenIn(emailsTo(priya)[0]);
    expect(token).toMatch(/^[0-9a-f]{64}$/);

    // Opening the page changes nothing.
    const read = await page("read", token);
    expect(read.status, read.body).toBe(200);
    expect(read.page?.state).toBe("open");
    if (read.page?.state !== "open") throw new Error("not open");
    expect(read.page.device).toBe("Firefox on Linux");
    expect(read.page.method).toBe("code");
    expect(read.page.account).toBe(priya.email);
    expect(await liveSignIns(priya)).toBe(2);
    // Her phone too, with its notification address.
    await signInOnPhone(priya.email);
    await settle(() => emailsTo(priya).length === 2);
    const phoneFamily = (await sql<{ family_id: string }[]>`
      SELECT family_id FROM refresh_tokens WHERE user_id = ${priya.userId} AND client = 'phone' AND revoked_at IS NULL`)[0]?.family_id ?? "";
    await sql`INSERT INTO push_tokens (user_id, token, platform, family_id) VALUES (${priya.userId}, ${`${PREFIX}push-${uniq()}`}, 'android', ${phoneFamily})`;
    expect(await liveSignIns(priya)).toBe(3);

    const stop = await page("stop", token);
    expect(stop.status, stop.body).toBe(200);
    expect(stop.page?.state).toBe("done");
    expect(await liveSignIns(priya)).toBe(0);
    expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM push_tokens WHERE user_id = ${priya.userId}`)[0]?.n).toBe(0);
    expect(await liveSignIns(ben)).toBe(1);

    // The stranger's browser is forgotten: their next sign-in is told again. Her own laptop stays known.
    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 3);
    await signInByCode(laptop, priya.email);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(3);
  });

  it("No while the stranger's browser is part-way through a refresh leaves nobody signed in", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    await signInByCode(browser(FIREFOX_LINUX), priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const token = tokenIn(emailsTo(priya)[0]);
    const old = (await sql<{ id: string; family_id: string }[]>`
      SELECT id, family_id FROM refresh_tokens WHERE user_id = ${priya.userId} AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`)[0];
    if (old === undefined) throw new Error("no sign-in");
    const held = postgres(url ?? "", { prepare: false, max: 1 });
    let release = (): void => undefined;
    const open = new Promise<void>((r) => (release = r));
    let begun: (pid: number) => void = () => undefined;
    const inFlight = new Promise<number>((r) => (begun = r));
    try {
      // The refresh, as rotateRefreshToken makes it: the account's row, the new token, the old one ended; not yet committed.
      const rotation = held.begin(async (tx) => {
        await tx`SELECT 1 FROM users WHERE id = ${priya.userId} FOR UPDATE`;
        const next = (await tx<{ id: string }[]>`
          INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
          VALUES (${priya.userId}, ${old.family_id}, ${sha256Hex(`race-${uniq()}`)}, now() + interval '30 days') RETURNING id`)[0];
        if (next === undefined) throw new Error("no new token");
        await tx`UPDATE refresh_tokens SET revoked_at = now(), replaced_by = ${next.id} WHERE id = ${old.id}`;
        begun(await connectionId(tx));
        await open;
      });
      const pid = await inFlight;
      const pressing = page("stop", token);
      await blockedBy(sql, pid);
      release();
      await rotation;
      expect((await pressing).page?.state).toBe("done");
      expect(await liveSignIns(priya)).toBe(0);
    } finally {
      release();
      await held.end({ timeout: 5 });
    }
  });

  it("No while the stranger's refresh is finishing: its last step never makes their browser known again", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const strangers = browser(FIREFOX_LINUX);
    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const token = tokenIn(emailsTo(priya)[0]);
    const keyHash = sha256Hex(strangers.jar.get(BROWSER_COOKIE) ?? "");
    const old = (await sql<{ id: string; family_id: string }[]>`
      SELECT id, family_id FROM refresh_tokens WHERE token_hash = ${sha256Hex(strangers.jar.get(REFRESH_COOKIE) ?? "")}`)[0];
    if (old === undefined) throw new Error("no sign-in");
    // The refresh route's two halves, with No between them: the rotation commits, No ends every sign-in and forgets
    // the stranger's browser, then the route learns the browser with the token the rotation made.
    const next = `race-${uniq()}`;
    await rotateRefreshToken(sql, {
      oldId: old.id,
      userId: priya.userId,
      familyId: old.family_id,
      newTokenHash: sha256Hex(next),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ip: null,
      userAgent: null,
      client: "web",
    });
    expect((await page("stop", token)).page?.state).toBe("done");
    await learnBrowser(sql, priya.userId, keyHash, sha256Hex(next));
    expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM known_browsers WHERE user_id = ${priya.userId} AND key_hash = ${keyHash}`)[0]?.n).toBe(0);
    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 2);
  });

  it("No still open when the stranger's refresh learns their browser: the browser stays forgotten once No is done", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const strangers = browser(FIREFOX_LINUX);
    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const keyHash = sha256Hex(strangers.jar.get(BROWSER_COOKIE) ?? "");
    const known = async () =>
      (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM known_browsers WHERE user_id = ${priya.userId} AND key_hash = ${keyHash}`)[0]?.n;
    expect(await known()).toBe(1);
    const old = (await sql<{ id: string; family_id: string }[]>`
      SELECT id, family_id FROM refresh_tokens WHERE token_hash = ${sha256Hex(strangers.jar.get(REFRESH_COOKIE) ?? "")}`)[0];
    if (old === undefined) throw new Error("no sign-in");
    const next = `race-${uniq()}`;
    await rotateRefreshToken(sql, {
      oldId: old.id,
      userId: priya.userId,
      familyId: old.family_id,
      newTokenHash: sha256Hex(next),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      ip: null,
      userAgent: null,
      client: "web",
    });
    const held = postgres(url ?? "", { prepare: false, max: 1 });
    let release = (): void => undefined;
    const open = new Promise<void>((r) => (release = r));
    let begun: (pid: number) => void = () => undefined;
    const inFlight = new Promise<number>((r) => (begun = r));
    try {
      // No, in stop's own order and not yet committed: the account's row, every sign-in ended, the browser forgotten.
      const no = held.begin(async (tx) => {
        await tx`SELECT 1 FROM users WHERE id = ${priya.userId} FOR UPDATE`;
        await tx`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ${priya.userId} AND revoked_at IS NULL`;
        await tx`DELETE FROM known_browsers WHERE user_id = ${priya.userId} AND key_hash = ${keyHash}`;
        begun(await connectionId(tx));
        await open;
      });
      const pid = await inFlight;
      const learning = learnBrowser(sql, priya.userId, keyHash, sha256Hex(next));
      await blockedBy(sql, pid);
      release();
      await no;
      await learning;
      expect(await known()).toBe(0);
    } finally {
      release();
      await held.end({ timeout: 5 });
    }
  });

  it("the page shows the address the email went to, never the address the account has moved to since", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    await signInByCode(browser(FIREFOX_LINUX), priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const moved = `${PREFIX}priya-new-${uniq()}@example.com`;
    await sql`UPDATE users SET email = ${moved} WHERE id = ${priya.userId}`;
    const read = await page("read", tokenIn(emailsTo(priya)[0]));
    expect(read.page?.state).toBe("open");
    if (read.page?.state !== "open") throw new Error("not open");
    expect(read.page.account).toBe(priya.email);
    expect(read.body).not.toContain(moved);
  });

  it("an account signed in before, with no browser remembered, is told of its next sign-in; an account never signed in is not", async () => {
    // Signed out when new sign-in alerts were built, or every browser past its 400 days: not a new account.
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    await sql`DELETE FROM known_browsers WHERE user_id = ${priya.userId}`;
    await signInByCode(browser(FIREFOX_LINUX), priya.email);
    await settle(() => emailsTo(priya).length === 1);
    expect(emailsTo(priya)[0]?.text).toContain("Firefox on Linux");

    // An account a business made, never signed in: its first sign-in is the person's own first, and quiet.
    const email = `${PREFIX}una-${uniq()}@example.com`;
    await sql`INSERT INTO users (email, display_name) VALUES (${email}, 'Una Shah')`;
    await signInByCode(browser(SAFARI_MAC), email);
    await quiet();
    expect(sent.filter((m) => m.to === email)).toHaveLength(0);
  });

  it("the browser's key is its own cookie: 400 days, unreadable by the page, sent only to the sign-in routes", async () => {
    const laptop = browser(CHROME_WINDOWS);
    const email = `${PREFIX}ana-${uniq()}@example.com`;
    const code = await askCode(email);
    const signedIn = await call(laptop, "POST", "/v1/auth/code/verify", { email, code });
    const refreshed = await call(laptop, "POST", "/v1/auth/refresh");
    for (const res of [signedIn, refreshed]) {
      const cookie = res.cookies.find((c) => c.name === BROWSER_COOKIE);
      expect(cookie).toMatchObject({ path: "/v1/auth", httpOnly: true, maxAge: 400 * 24 * 60 * 60 });
      expect(cookie?.value).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("a browser signed in before this job is learned on its next refresh, quietly", async () => {
    const laptop = browser(CHROME_WINDOWS);
    const priya = await person("Priya", laptop);
    const desk = browser(SAFARI_MAC);
    await signInByCode(desk, priya.email);
    await settle(() => emailsTo(priya).length === 1);
    // As before this job: the desk has no browser cookie and is not known.
    const key = desk.jar.get(BROWSER_COOKIE);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    desk.jar.delete(BROWSER_COOKIE);
    await sql`DELETE FROM known_browsers WHERE user_id = ${priya.userId} AND key_hash = ${sha256Hex(key ?? "")}`;
    expect((await call(desk, "POST", "/v1/auth/refresh")).statusCode).toBe(204);
    expect(desk.jar.get(BROWSER_COOKIE)).toMatch(/^[0-9a-f]{64}$/);
    await signOut(desk);
    await signInByCode(desk, priya.email);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(1);
  });

  // ── THE LINK, THE LIMIT, THE SENDING ──────────────────────────────────────────────────────────────────────────
  it("the link works once: pressed again it says when, and past its 7 days it shows nothing of the sign-in", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    await signInByCode(browser(FIREFOX_LINUX), priya.email);
    await settle(() => emailsTo(priya).length === 1);
    const token = tokenIn(emailsTo(priya)[0]);
    const first = await page("stop", token);
    expect(first.page?.state).toBe("done");
    if (first.page?.state !== "done") throw new Error("not done");
    expect(first.page.justNow).toBe(true);
    // She signs in again; a second press ends nothing.
    await signInByCode(browser(CHROME_WINDOWS), priya.email);
    const again = await page("stop", token);
    expect(again.status).toBe(200);
    if (again.page?.state !== "done") throw new Error("not done");
    expect(again.page.justNow).toBe(false);
    expect(await liveSignIns(priya)).toBe(1);

    await signInByCode(browser(SAFARI_MAC), priya.email);
    await settle(() => emailsTo(priya).length === 3);
    const later = tokenIn(emailsTo(priya)[2]);
    await sql`UPDATE sign_in_alerts SET link_until = now() - interval '1 second' WHERE user_id = ${priya.userId} AND stopped_at IS NULL`;
    const expired = await page("read", later);
    expect(expired.status).toBe(200);
    expect(expired.page).toEqual({ state: "closed", reason: "expired" });
    expect(expired.body).not.toContain(priya.email);
    const tooLate = await page("stop", later);
    expect(tooLate.status).toBe(409);
    expect(await liveSignIns(priya)).toBe(2);
  });

  it("a link that is not one of ours, or not whole, is told apart from nothing", async () => {
    for (const token of ["f".repeat(64), "abc", "F".repeat(64)]) {
      for (const path of ["read", "stop"] as const) {
        const res = await page(path, token);
        expect(res.status).toBe(404);
        expect(res.body).toContain("link_not_valid");
      }
    }
  });

  it("at most 10 alerts a day for one account; its other sign-ins still work", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    // Nine already today (written as the sign-ins would have).
    await sql`
      INSERT INTO sign_in_alerts (id, user_id, key_hash, client, method, device, token_hash, link_until, sent_at)
      SELECT gen_random_uuid(), ${priya.userId}, md5(random()::text) || md5(random()::text), 'web', 'code', 'Chrome on Windows',
             md5(random()::text) || md5(random()::text), now() + interval '7 days', now()
      FROM generate_series(1, 9)`;
    await signInByCode(browser(FIREFOX_LINUX), priya.email);
    await settle(() => emailsTo(priya).length === 1);
    await signInByCode(browser(SAFARI_MAC), priya.email);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(1);
    expect(await liveSignIns(priya)).toBe(3);
  });

  it("an email refused at sign-in is sent by the worker, once, to the address the account had when it signed in", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const before = refused;
    refuse = true;
    try {
      await signInByCode(browser(FIREFOX_LINUX), priya.email);
      await waitUntil(() => refused === before + 1);
    } finally {
      refuse = false;
    }
    expect(emailsTo(priya)).toHaveLength(0);
    const left = (await sql<{ tries: number; sent: boolean; later: boolean }[]>`
      SELECT tries, sent_at IS NOT NULL AS sent, next_try_at > now() AS later FROM sign_in_alerts WHERE user_id = ${priya.userId}`)[0];
    expect(left).toEqual({ tries: 1, sent: false, later: true });
    // Before the worker comes, whoever signed in changes the account's address.
    const moved = `${PREFIX}moved-${uniq()}@example.com`;
    await sql`UPDATE users SET email = ${moved} WHERE id = ${priya.userId}`;
    // Only the time to try again passes.
    await sql`UPDATE sign_in_alerts SET next_try_at = now() - interval '1 second' WHERE user_id = ${priya.userId}`;
    await sendDueSignInAlerts({ sql, transport, log: api().log, config: config() });
    expect(emailsTo(priya)).toHaveLength(1);
    expect(sent.filter((m) => m.to === moved)).toHaveLength(0);
    await sendDueSignInAlerts({ sql, transport, log: api().log, config: config() });
    expect(emailsTo(priya)).toHaveLength(1);
    // Both tries carried one key, so an email the provider took without answering is not sent twice.
    const keys = tries.filter((t) => t.to === priya.email).map((t) => t.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(keys[1]).toBe(keys[0]);
  });

  it("given up after the tenth try, whether the email service refused or the try itself failed", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    const failing = { send: () => Promise.reject(new Error("refused")) };
    // A log that fails too: the try raises instead of answering "failed".
    const broken = api().log.child({});
    broken.warn = () => {
      throw new Error("log down");
    };
    for (const log of [api().log, broken]) {
      await signInByCode(browser(FIREFOX_LINUX), priya.email);
      await settle(() => emailsTo(priya).length === 1);
      await writtenDown(priya);
      sent.splice(sent.findIndex((m) => m.to === priya.email), 1);
      await sql`UPDATE sign_in_alerts SET sent_at = NULL, tries = 9, next_try_at = now() - interval '1 second' WHERE user_id = ${priya.userId}`;
      await sendDueSignInAlerts({ sql, transport: failing, log, config: config() });
      const rows = await sql<{ tries: number; waiting: boolean }[]>`
        SELECT tries, next_try_at IS NOT NULL AS waiting FROM sign_in_alerts WHERE user_id = ${priya.userId}`;
      expect(rows).toEqual([{ tries: 10, waiting: false }]);
      await sql`DELETE FROM sign_in_alerts WHERE user_id = ${priya.userId}`;
    }
  });

  it("two Google sign-ins at the same moment on one new browser send one email", async () => {
    const laptop = browser(CHROME_WINDOWS);
    const priya = await person("Priya", laptop);
    // Google linked to her account first, on her own laptop: each sign-in below is a plain one.
    await signInWithGoogle(laptop, priya.email);
    // A browser with its own key already, never used by Priya.
    const shared = browser(SAFARI_MAC);
    await person("Ben", shared);
    await signOut(shared);
    const key = shared.jar.get(BROWSER_COOKIE) ?? "";
    const start = async () => {
      const b: Browser = { jar: new Map([[BROWSER_COOKIE, key]]), userAgent: SAFARI_MAC };
      const code = `g-${uniq()}`;
      identities.set(code, { subject: `${PREFIX}sub-${priya.email}`, email: priya.email, name: "Priya Shah" });
      await call(b, "GET", "/v1/auth/google");
      return { b, code, state: b.jar.get(OAUTH_STATE_COOKIE) ?? "" };
    };
    const one = await start();
    const two = await start();
    const both = await Promise.all([one, two].map((x) => call(x.b, "GET", `/v1/auth/google/callback?code=${x.code}&state=${encodeURIComponent(x.state)}`)));
    expect(both.map((r) => r.headers.location)).toEqual([`${WEB_ORIGIN}/auth/google/success`, `${WEB_ORIGIN}/auth/google/success`]);
    await settle(() => emailsTo(priya).length === 1);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(1);
    expect((await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sign_in_alerts WHERE user_id = ${priya.userId}`)[0]?.n).toBe(1);
  });

  it("an account being deleted is sent nothing", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    await signInByCode(browser(FIREFOX_LINUX), priya.email);
    await settle(() => emailsTo(priya).length === 1);
    sent.splice(sent.findIndex((m) => m.to === priya.email), 1);
    await writtenDown(priya);
    await sql`UPDATE sign_in_alerts SET sent_at = NULL, next_try_at = now() - interval '1 second' WHERE user_id = ${priya.userId}`;
    await sql`UPDATE users SET status = 'deleted' WHERE id = ${priya.userId}`;
    const run = await sendDueSignInAlerts({ sql, transport, log: api().log, config: config() });
    expect(run.nobody).toBeGreaterThanOrEqual(1);
    expect(emailsTo(priya)).toHaveLength(0);
    await sql`UPDATE users SET status = 'active' WHERE id = ${priya.userId}`;
  });
});
