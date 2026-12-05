// AN EMAIL WHEN AN ACCOUNT SIGNS IN ON A NEW BROWSER OR PHONE (rulings/2026-12-06-new-sign-in-alert.md). The worst thing
// this job could do: a stranger signs in to Priya's account on a browser it has never used and Priya is never told, or
// the email goes to somebody else. Through the real routes on real Postgres (DATABASE_URL-gated); every claim is read
// from the emails the transport was handed or from the tables.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { SIGN_IN_ALERT_WORDS, signInAlertPageSchema, type SignInAlertPage } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import type { EmailMessage } from "../src/email/resend.js";
import type { GoogleIdentity, GoogleVerifier } from "../src/modules/auth/google.js";
import { BROWSER_COOKIE, OAUTH_STATE_COOKIE, sha256Hex } from "../src/modules/auth/tokens.js";
import { sendDueSignInAlerts } from "../src/modules/signInAlerts/send.js";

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
  let app: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };
  const transport = {
    send: (message: EmailMessage) => {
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
  /** A sign-in by emailed code in the phone app: no cookie, no Origin. */
  const signInOnPhone = async (email: string) => {
    const code = await askCode(email);
    const res = await api().inject({
      method: "POST",
      url: "/v1/auth/code/verify",
      remoteAddress: nextIp(),
      headers: { "user-agent": PHONE_APP, "content-type": "application/json" },
      payload: JSON.stringify({ email, code, client: "phone" }),
    });
    expect(res.statusCode, res.body).toBe(200);
  };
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
    expect(email?.text).toContain(SIGN_IN_ALERT_WORDS.noticed);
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

  it("the phone app's sign-in emails her, naming the app", async () => {
    const priya = await person("Priya", browser(CHROME_WINDOWS));
    await signInOnPhone(priya.email);
    await settle(() => emailsTo(priya).length === 1);
    expect(emailsTo(priya)[0]?.text).toContain(SIGN_IN_ALERT_WORDS.phoneApp);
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

    const stop = await page("stop", token);
    expect(stop.status, stop.body).toBe(200);
    expect(stop.page?.state).toBe("done");
    expect(await liveSignIns(priya)).toBe(0);
    expect(await liveSignIns(ben)).toBe(1);

    // The stranger's browser is forgotten: their next sign-in is told again. Her own laptop stays known.
    await signInByCode(strangers, priya.email);
    await settle(() => emailsTo(priya).length === 2);
    await signInByCode(laptop, priya.email);
    await quiet();
    expect(emailsTo(priya)).toHaveLength(2);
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
});
