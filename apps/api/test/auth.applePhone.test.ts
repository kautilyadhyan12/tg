// Sign in with Apple on the iPhone (ROADMAP Stage 5 41k-i), against real Postgres. DATABASE_URL-gated. Apple's answers
// are real signed tokens made here with a test key, checked by the REAL verifier (apple.ts: the signature, Apple as the
// issuer, KWAZO as the audience, the time, the word), handed that key in place of Apple's: nothing here calls Apple. The
// claims are in the two shapes Apple's tokens really come in (Apple's "Authenticating users with Sign in with Apple":
// yes and no as true and false, or as the words "true" and "false"), with the claims Apple adds that KWAZO never reads.
// Apple's token service is a stand-in that holds what it was asked. Where TEST_REDIS_URL is set (`test:local` and CI's
// database job) the one-time words live in the real Redis.
import { createHmac, createSign, generateKeyPairSync, randomBytes, randomUUID, type KeyObject } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import postgres from "postgres";
import { applePhoneStartResponseSchema, verifyCodePhoneResponseSchema } from "@app/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createAppleVerifier, type AppleExchange, type AppleRevoke, type AppleTokenService } from "../src/modules/auth/apple.js";
import { sendAppleForgets } from "../src/modules/auth/appleForgets.js";
import { createAppleTokenBox } from "../src/modules/auth/appleTokenBox.js";
import { mintGoogleWord } from "../src/modules/auth/googleWord.js";
import { moveEmail, undoEmailChange } from "../src/modules/auth/repo.js";
import * as authService from "../src/modules/auth/service.js";
import { softDeleteUser } from "../src/modules/users/repo.js";
import { createIoRedis, createMemoryRedis } from "../src/redis.js";

const url = process.env["DATABASE_URL"];
const d = describe.skipIf(url === undefined || url === "");

type App = Awaited<ReturnType<typeof buildApp>>;

const KWAZO = "com.kwazo.app";
const JWT_SECRET = "aphone41k-test-secret-0123456789abcdef-32"; // dummy test value, gitleaks:allow
const BOX_KEY = Buffer.alloc(32, 7).toString("base64"); // dummy test value, gitleaks:allow
const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: url ?? "",
  WEB_ORIGIN: "http://localhost:5173",
  JWT_SECRET, // dummy test value, gitleaks:allow
  LOG_LEVEL: "error",
};

// A real Redis keeps an address's counts for a minute after a run: each run its own addresses.
const RUN = 1 + Math.floor(Math.random() * 200);
let ipCounter = 0;
const nextIp = () => `10.${String(RUN)}.${String(Math.floor(ipCounter / 250))}.${String((ipCounter++ % 250) + 1)}`;
const redisUrl = process.env["TEST_REDIS_URL"];

const appleKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
const strangerKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
const KID = "W6WcOKB";
const ring = { find: (kid: string) => Promise.resolve(kid === KID ? appleKey.publicKey : null) };

const b64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
/** A signed identity token in Apple's shape. */
function identityToken(claims: Record<string, unknown>, key: KeyObject = appleKey.privateKey, header: Record<string, unknown> = {}): string {
  const signed = `${b64url({ kid: KID, alg: "RS256", ...header })}.${b64url(claims)}`;
  const signature = createSign("RSA-SHA256").update(signed).sign(key).toString("base64url");
  return `${signed}.${signature}`;
}

const nowS = () => Math.floor(Date.now() / 1000);
/** Apple's own sub: six digits, 32 hex, four digits. */
const appleSub = (n: number) => `00${String(1000 + n)}.${n.toString(16).padStart(32, "a")}.${String(1000 + n)}`;
/** Apple's newer tokens: yes and no as true and false. */
const claimsFor = (sub: string, email: string | undefined, nonce: string, extra: Record<string, unknown> = {}) => ({
  iss: "https://appleid.apple.com",
  aud: KWAZO,
  exp: nowS() + 600,
  iat: nowS(),
  sub,
  c_hash: "dGVzdC1jaGFzaA",
  ...(email === undefined ? {} : { email, email_verified: true, is_private_email: email.includes("@privaterelay.") }),
  auth_time: nowS(),
  nonce_supported: true,
  real_user_status: 2,
  nonce,
  ...extra,
});

/** A stand-in for Apple's token service: a code is good once, for the person it was made for. */
function fakeAppleTokens() {
  const codes = new Map<string, { subject: string; refreshToken: string }>();
  const revoked: string[] = [];
  const exchanged: string[] = [];
  /** While held, Apple answers no exchange: the test sees what the person was told first. */
  let held: Promise<void> = Promise.resolve();
  let release: () => void = () => undefined;
  let answer: AppleRevoke = "done";
  const tokens: AppleTokenService = {
    exchange: async (code, subject): Promise<AppleExchange> => {
      await held;
      exchanged.push(code);
      const made = codes.get(code);
      codes.delete(code);
      if (made === undefined) return { kind: "refused", reason: "code_refused" };
      if (made.subject !== subject) return { kind: "refused", reason: "other_person" };
      return { kind: "token", refreshToken: made.refreshToken };
    },
    revoke: (refreshToken) => {
      if (answer === "done") revoked.push(refreshToken);
      return Promise.resolve(answer);
    },
  };
  return {
    tokens,
    revoked,
    exchanged,
    codeFor: (subject: string, refreshToken: string) => {
      const code = `c${Math.random().toString(16).slice(2)}.0.${subject.slice(0, 6)}`;
      codes.set(code, { subject, refreshToken });
      return code;
    },
    answerWith: (next: AppleRevoke) => {
      answer = next;
    },
    hold: () => {
      held = new Promise((done) => {
        release = done;
      });
    },
    release: () => {
      release();
      held = Promise.resolve();
    },
  };
}

d("Sign in with Apple on the iPhone (real Postgres)", () => {
  const sql = postgres(url ?? "", { prepare: false, max: 8 });
  const apple = fakeAppleTokens();
  const box = createAppleTokenBox(BOX_KEY);
  let app: App | undefined;
  let unconfigured: App | undefined;
  const api = (): App => {
    if (app === undefined) throw new Error("beforeAll did not build the app");
    return app;
  };

  const post = (path: string, body: unknown, opts: { ip?: string; origin?: string; to?: App } = {}) =>
    (opts.to ?? api()).inject({
      method: "POST",
      url: path,
      remoteAddress: opts.ip ?? nextIp(),
      headers: { "content-type": "application/json", ...(opts.origin === undefined ? {} : { origin: opts.origin }) },
      payload: JSON.stringify(body),
    });

  const nonce = async (ip?: string): Promise<string> => {
    const res = await post("/v1/auth/apple/phone/start", {}, ip === undefined ? {} : { ip });
    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    return applePhoneStartResponseSchema.parse(JSON.parse(res.body)).nonce;
  };
  const signIn = (token: string, more: Record<string, unknown> = {}, ip?: string) =>
    post("/v1/auth/apple/phone", { identityToken: token, ...more }, ip === undefined ? {} : { ip });
  const errorOf = (res: { body: string }) => JSON.parse(res.body) as { error: string; message: string };
  const accounts = async (email: string) => (await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`).map((r) => r.id);
  const linksOf = async (userId: string) =>
    (await sql<{ provider: string; subject: string }[]>`SELECT provider, subject FROM auth_identities WHERE user_id = ${userId} ORDER BY provider`).map(
      (r) => `${r.provider}:${r.subject}`,
    );
  const liveSessions = async (userId: string) =>
    (await sql`SELECT 1 FROM refresh_tokens WHERE user_id = ${userId} AND revoked_at IS NULL`).length;
  /** The token kept on an Apple link, opened: asked of Apple once the reply has gone, so waited for. */
  const keptToken = async (sub: string) => {
    const [row] = await sql<{ sealed: string | null }[]>`SELECT sealed_refresh_token AS sealed FROM auth_identities WHERE subject = ${sub}`;
    return row?.sealed === null || row?.sealed === undefined ? null : box.open(row.sealed);
  };
  const tokenKept = async (sub: string, token: string) => {
    await expect.poll(() => keptToken(sub), { timeout: 5_000, interval: 20 }).toBe(token);
  };
  /** Apple was asked with this code (after the reply), and whatever it led to is written. */
  const codeAsked = async (code: string) => {
    await expect.poll(() => apple.exchanged.includes(code), { timeout: 5_000, interval: 20 }).toBe(true);
    await new Promise((done) => setTimeout(done, 100));
  };

  beforeAll(async () => {
    await sql`DELETE FROM users WHERE email LIKE 'aphone41k-%' OR email LIKE '%.aphone41k@privaterelay.appleid.com' OR email LIKE '%.aphone41k@private.icloud.com'`;
    await sql`DELETE FROM sign_in_revokes`;
    const redis = redisUrl === undefined || redisUrl === "" ? createMemoryRedis() : createIoRedis(redisUrl);
    // A real Redis answers once it has connected; until then a sign-in says Apple is down.
    for (let i = 0; i < 50 && (await redis.incrWithTtl("aphone41k:warm", 5)) === null; i++) {
      await new Promise((done) => setTimeout(done, 100));
    }
    app = await buildApp(loadConfig(baseEnv), {
      appleVerifier: createAppleVerifier(KWAZO, ring),
      appleTokens: { tokens: apple.tokens, box },
      redis,
    });
    unconfigured = await buildApp(loadConfig(baseEnv), { appleVerifier: null, appleTokens: null });
  }, 60_000);

  afterAll(async () => {
    if (app !== undefined) await app.close();
    if (unconfigured !== undefined) await unconfigured.close();
    await sql.end({ timeout: 5 });
  });

  // THE WORST THING (the plan's line): somebody signs in with Apple and lands in another person's account, with an answer
  // made for another app, copied, signed by anyone but Apple, or carrying an address Apple has not confirmed.
  describe("the worst thing: nobody gets into an account that is not theirs", () => {
    const ravi = "aphone41k-ravi@example.com";
    let raviId = "";

    beforeAll(async () => {
      const res = await signIn(identityToken(claimsFor(appleSub(1), ravi, await nonce())));
      expect(res.statusCode).toBe(200);
      raviId = (await accounts(ravi))[0] ?? "";
      expect(raviId).not.toBe("");
    });

    const attacker = appleSub(666);
    const refusedCases: [string, (n: string) => string][] = [
      ["made for another app", (n) => identityToken(claimsFor(attacker, ravi, n, { aud: "com.somebody.else" }))],
      ["made for KWAZO's website, not the app", (n) => identityToken(claimsFor(attacker, ravi, n, { aud: "com.kwazo.web" }))],
      ["an address Apple marks unconfirmed", (n) => identityToken(claimsFor(attacker, ravi, n, { email_verified: false }))],
      ["an address Apple marks unconfirmed in words", (n) => identityToken(claimsFor(attacker, ravi, n, { email_verified: "false" }))],
      ["an address with no word on whether Apple confirmed it", (n) => identityToken(claimsFor(attacker, ravi, n, { email_verified: undefined }))],
      ["a confirmation Apple never writes", (n) => identityToken(claimsFor(attacker, ravi, n, { email_verified: "yes" }))],
      ["signed by a key that is not Apple's", (n) => identityToken(claimsFor(attacker, ravi, n), strangerKey.privateKey)],
      ["naming a key Apple does not publish", (n) => identityToken(claimsFor(attacker, ravi, n), appleKey.privateKey, { kid: "NotApple" })],
      ["naming no key", (n) => identityToken(claimsFor(attacker, ravi, n), appleKey.privateKey, { kid: undefined })],
      ["not issued by Apple", (n) => identityToken(claimsFor(attacker, ravi, n, { iss: "https://appleid.apple.com.evil.example" }))],
      ["out of date", (n) => identityToken(claimsFor(attacker, ravi, n, { iat: nowS() - 7200, exp: nowS() - 3600 }))],
      ["made more than an hour ago, whatever its end says", (n) => identityToken(claimsFor(attacker, ravi, n, { iat: nowS() - 7200 }))],
      ["with no one-time word", () => identityToken(claimsFor(attacker, ravi, "", { nonce: undefined }))],
      ["with a one-time word the server never gave", () => identityToken(claimsFor(attacker, ravi, "a".repeat(64)))],
      ["with a word in the server's shape, signed by somebody else", () => identityToken(claimsFor(attacker, ravi, mintGoogleWord("somebody-elses-secret-0123456789abcdef", Date.now(), "apple")))],
      ["with the server's word for Google's door", () => identityToken(claimsFor(attacker, ravi, mintGoogleWord(JWT_SECRET, Date.now(), "google")))],
      ["with a word of the server's that ran out", () => identityToken(claimsFor(attacker, ravi, mintGoogleWord(JWT_SECRET, Date.now() - 11 * 60 * 1000, "apple")))],
      ["with its signature cut off", (n) => identityToken(claimsFor(attacker, ravi, n)).slice(0, -10)],
      ["signed with the shared-secret kind, Apple's public key as the secret", (n) => {
        const signed = `${b64url({ kid: KID, alg: "HS256" })}.${b64url(claimsFor(attacker, ravi, n))}`;
        const secret = appleKey.publicKey.export({ type: "spki", format: "pem" });
        return `${signed}.${createHmac("sha256", secret).update(signed).digest("base64url")}`;
      }],
      ["with no signature at all", (n) => `${b64url({ kid: KID, alg: "none" })}.${b64url(claimsFor(attacker, ravi, n))}.`],
    ];
    it.each(refusedCases)("an answer %s is refused, and Ravi's account gains no link and no sign-in", async (_name, make) => {
      const before = await liveSessions(raviId);
      const res = await signIn(make(await nonce()), { authorizationCode: apple.codeFor(attacker, "attacker-refresh") });
      expect(res.statusCode).toBe(401);
      expect(errorOf(res)).toMatchObject({ error: "apple_failed", message: "Sign in with Apple didn’t work. Try again, or sign in with your email." });
      expect(res.body).not.toContain("refreshToken");
      expect(await linksOf(raviId)).toEqual([`apple:${appleSub(1)}`]);
      expect(await liveSessions(raviId)).toBe(before);
      expect(await sql`SELECT 1 FROM auth_identities WHERE subject = ${attacker}`).toHaveLength(0);
    });

    it("Ravi's own answer, copied and sent again, is refused", async () => {
      const token = identityToken(claimsFor(appleSub(1), ravi, await nonce()));
      expect((await signIn(token)).statusCode).toBe(200);
      const again = await signIn(token);
      expect(again.statusCode).toBe(401);
      expect(errorOf(again).error).toBe("apple_failed");
    });

    it("the same answer sent ten times at once signs in once", async () => {
      const email = "aphone41k-burst@example.com";
      const token = identityToken(claimsFor(appleSub(2), email, await nonce()));
      const codes = (await Promise.all(Array.from({ length: 10 }, () => signIn(token)))).map((res) => res.statusCode);
      expect(codes.filter((code) => code === 200)).toHaveLength(1);
      expect(codes.filter((code) => code === 401)).toHaveLength(9);
      expect(await accounts(email)).toHaveLength(1);
    });

    it("an answer with no address signs in only somebody Apple already linked: a stranger with none makes nothing", async () => {
      const res = await signIn(identityToken(claimsFor(appleSub(3), undefined, await nonce())));
      expect(res.statusCode).toBe(403);
      expect(errorOf(res)).toMatchObject({ error: "apple_no_email", message: "Apple didn’t share a confirmed email address. Sign in with your email instead." });
      expect(await sql`SELECT 1 FROM auth_identities WHERE subject = ${appleSub(3)}`).toHaveLength(0);
      // Ravi, linked, signs in with no address, as Apple sends after the first time.
      const ok = await signIn(identityToken(claimsFor(appleSub(1), undefined, await nonce())));
      expect(ok.statusCode).toBe(200);
      expect(verifyCodePhoneResponseSchema.parse(JSON.parse(ok.body)).user.id).toBe(raviId);
    });

    it("a hidden Apple address is an account of its own, never Ravi's", async () => {
      const hidden = "x7k2mq9pzd.aphone41k@privaterelay.appleid.com";
      const res = await signIn(identityToken(claimsFor(appleSub(4), hidden, await nonce())));
      expect(res.statusCode).toBe(200);
      const body = verifyCodePhoneResponseSchema.parse(JSON.parse(res.body));
      expect(body.isNewAccount).toBe(true);
      expect(body.user.id).not.toBe(raviId);
      expect(body.user.email).toBe(hidden);
    });

    it("an account that is no longer open is refused", async () => {
      const email = "aphone41k-closed@example.com";
      expect((await signIn(identityToken(claimsFor(appleSub(5), email, await nonce())))).statusCode).toBe(200);
      await sql`UPDATE users SET status = 'deleted' WHERE email = ${email}`;
      const res = await signIn(identityToken(claimsFor(appleSub(5), email, await nonce())));
      expect(res.statusCode).toBe(403);
      expect(errorOf(res)).toMatchObject({ error: "apple_unavailable", message: "This account was deleted, so it can’t sign in. Use a different account." });
      expect(res.body).not.toContain("refreshToken");
    });
  });

  it("a new person gets an account in the name Apple's box gave, and a phone's session", async () => {
    const email = "aphone41k-maya@example.com";
    const res = await signIn(identityToken(claimsFor(appleSub(10), email, await nonce())), { givenName: "Maya", familyName: "Rao" });
    expect(res.statusCode).toBe(200);
    expect(res.cookies).toEqual([]);
    const body = verifyCodePhoneResponseSchema.parse(JSON.parse(res.body));
    expect(body.isNewAccount).toBe(true);
    expect(body.user).toMatchObject({ email, displayName: "Maya Rao" });
    const rows = await sql`SELECT client FROM refresh_tokens WHERE user_id = ${body.user.id} AND revoked_at IS NULL`;
    expect(rows.map((r) => r["client"] as string)).toEqual(["phone"]);
  });

  it("Apple's older tokens, yes and no written as words, sign in the same way", async () => {
    const hidden = "q4w8e2r6ty.aphone41k@privaterelay.appleid.com";
    const res = await signIn(identityToken(claimsFor(appleSub(11), hidden, await nonce(), { email_verified: "true", is_private_email: "true" })));
    expect(res.statusCode).toBe(200);
    expect(verifyCodePhoneResponseSchema.parse(JSON.parse(res.body)).user.email).toBe(hidden);
  });

  it("Apple's newer hidden addresses (@private.icloud.com) are taken as any other", async () => {
    const hidden = "zz81kq4mp7.aphone41k@private.icloud.com";
    const res = await signIn(identityToken(claimsFor(appleSub(12), hidden, await nonce(), { is_private_email: true })));
    expect(res.statusCode).toBe(200);
    expect(verifyCodePhoneResponseSchema.parse(JSON.parse(res.body)).user.email).toBe(hidden);
  });

  it("an account made with an email code is found by the address Apple vouches for, and gains the Apple link", async () => {
    const email = "aphone41k-coded@example.com";
    const made = await sql<{ id: string }[]>`INSERT INTO users (email, display_name) VALUES (${email}, 'Coded Person') RETURNING id`;
    const id = made[0]?.id ?? "";
    const res = await signIn(identityToken(claimsFor(appleSub(13), email, await nonce())));
    expect(res.statusCode).toBe(200);
    const body = verifyCodePhoneResponseSchema.parse(JSON.parse(res.body));
    expect(body).toMatchObject({ isNewAccount: false, user: { id } });
    expect(await linksOf(id)).toEqual([`apple:${appleSub(13)}`]);
  });

  it("a first sign-in on a phone is told by email as signed in with Apple", async () => {
    const email = "aphone41k-alert@example.com";
    const deviceKey = "ab".repeat(32);
    expect((await signIn(identityToken(claimsFor(appleSub(14), email, await nonce())))).statusCode).toBe(200);
    expect((await signIn(identityToken(claimsFor(appleSub(14), email, await nonce())), { deviceKey })).statusCode).toBe(200);
    const [id] = await accounts(email);
    const methods = await sql<{ method: string }[]>`SELECT method FROM sign_in_alerts WHERE user_id = ${id ?? ""}`;
    expect(methods.map((m) => m.method)).toContain("apple");
  });

  it("a body without Apple's answer is refused, and so is one with a name past Apple's length", async () => {
    expect(errorOf(await post("/v1/auth/apple/phone", { token: "x" })).error).toBe("validation_error");
    const long = await signIn(identityToken(claimsFor(appleSub(15), "aphone41k-long@example.com", await nonce())), { givenName: "M".repeat(101) });
    expect(long.statusCode).toBe(400);
    expect(errorOf(long).error).toBe("validation_error");
  });

  it("a browser is refused both routes: it never holds a token a script can read", async () => {
    const origin = "http://localhost:5173";
    expect((await post("/v1/auth/apple/phone/start", {}, { origin })).statusCode).toBe(400);
    const res = await post("/v1/auth/apple/phone", { identityToken: identityToken(claimsFor(appleSub(16), "aphone41k-browser@example.com", await nonce())) }, { origin });
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain("refreshToken");
  });

  it("with Apple not offered, the phone is told so in words", async () => {
    if (unconfigured === undefined) throw new Error("beforeAll did not build the app");
    const res = await post("/v1/auth/apple/phone/start", {}, { to: unconfigured });
    expect(res.statusCode).toBe(503);
    expect(errorOf(res)).toMatchObject({ error: "apple_not_configured", message: "Sign in with Apple isn’t available. Sign in with your email." });
  });

  // APPLE'S RULE: deleting an account tells Apple to forget KWAZO. The sign-in keeps Apple's token, locked; the deletion
  // owes it to Apple in its own step; the worker gives it back.
  describe("deleting the account tells Apple", () => {
    it("the sign-in keeps Apple's token locked, never as Apple gave it", async () => {
      const email = "aphone41k-kept@example.com";
      const sub = appleSub(20);
      const res = await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "apple-refresh-kept-20") });
      expect(res.statusCode).toBe(200);
      await tokenKept(sub, "apple-refresh-kept-20");
      const [row] = await sql<{ sealed: string | null }[]>`SELECT sealed_refresh_token AS sealed FROM auth_identities WHERE subject = ${sub}`;
      expect(row?.sealed).toMatch(/^v1\./);
      expect(row?.sealed).not.toContain("apple-refresh-kept-20");
      expect(box.open(row?.sealed ?? "")).toBe("apple-refresh-kept-20");
    });

    it("a code Apple refuses never fails the sign-in, and keeps nothing", async () => {
      const email = "aphone41k-badcode@example.com";
      const sub = appleSub(21);
      const res = await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: "c.0.never-given" });
      expect(res.statusCode).toBe(200);
      await codeAsked("c.0.never-given");
      const [row] = await sql<{ sealed: string | null }[]>`SELECT sealed_refresh_token AS sealed FROM auth_identities WHERE subject = ${sub}`;
      expect(row?.sealed).toBeNull();
    });

    it("a code made for somebody else keeps nothing on this person's link", async () => {
      const email = "aphone41k-swapped@example.com";
      const sub = appleSub(22);
      const swapped = apple.codeFor(appleSub(99), "someone-elses-refresh");
      const res = await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: swapped });
      expect(res.statusCode).toBe(200);
      await codeAsked(swapped);
      const [row] = await sql<{ sealed: string | null }[]>`SELECT sealed_refresh_token AS sealed FROM auth_identities WHERE subject = ${sub}`;
      expect(row?.sealed).toBeNull();
    });

    it("the deletion owes the token to Apple in its own step, and the worker gives it back once", async () => {
      const email = "aphone41k-deleted@example.com";
      const sub = appleSub(23);
      const res = await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "apple-refresh-23") });
      const userId = verifyCodePhoneResponseSchema.parse(JSON.parse(res.body)).user.id;
      await tokenKept(sub, "apple-refresh-23");
      await sql`DELETE FROM sign_in_revokes`;
      expect(await softDeleteUser(sql, userId)).not.toBeNull();
      const [link] = await sql<{ sealed: string | null }[]>`SELECT sealed_refresh_token AS sealed FROM auth_identities WHERE subject = ${sub}`;
      expect(link?.sealed).toBeNull();
      const owed = await sql<{ sealed_token: string }[]>`SELECT sealed_token FROM sign_in_revokes`;
      expect(owed.map((o) => box.open(o.sealed_token))).toEqual(["apple-refresh-23"]);
      const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const deps = { sql, apple: { tokens: apple.tokens, box }, log: log as never, now: () => new Date() };
      expect(await sendAppleForgets(deps)).toEqual({ forgotten: 1, later: 0, givenUp: 0 });
      expect(apple.revoked).toContain("apple-refresh-23");
      expect(await sendAppleForgets(deps)).toEqual({ forgotten: 0, later: 0, givenUp: 0 });
      expect(apple.revoked.filter((t) => t === "apple-refresh-23")).toHaveLength(1);
    });

    it("Apple not answering keeps the forget owed and tries again later", async () => {
      const email = "aphone41k-later@example.com";
      const sub = appleSub(24);
      const res = await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "apple-refresh-24") });
      const userId = verifyCodePhoneResponseSchema.parse(JSON.parse(res.body)).user.id;
      await tokenKept(sub, "apple-refresh-24");
      await sql`DELETE FROM sign_in_revokes`;
      await softDeleteUser(sql, userId);
      const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const deps = { sql, apple: { tokens: apple.tokens, box }, log: log as never, now: () => new Date() };
      apple.answerWith("later");
      try {
        expect(await sendAppleForgets(deps)).toEqual({ forgotten: 0, later: 1, givenUp: 0 });
      } finally {
        apple.answerWith("done");
      }
      const [row] = await sql<{ tries: number; due: boolean }[]>`SELECT tries, not_before > now() AS due FROM sign_in_revokes`;
      expect(row).toEqual({ tries: 1, due: true });
      // Its minute passes.
      await sql`UPDATE sign_in_revokes SET not_before = now() - interval '1 minute'`;
      expect(await sendAppleForgets(deps)).toEqual({ forgotten: 1, later: 0, givenUp: 0 });
      expect(await sql`SELECT 1 FROM sign_in_revokes`).toHaveLength(0);
    });

    it("a token that arrives after its account was deleted is owed to Apple at once", async () => {
      const email = "aphone41k-late@example.com";
      const sub = appleSub(25);
      const first = await signIn(identityToken(claimsFor(sub, email, await nonce())));
      const userId = verifyCodePhoneResponseSchema.parse(JSON.parse(first.body)).user.id;
      await sql`DELETE FROM sign_in_revokes`;
      await softDeleteUser(sql, userId);
      const { keepAppleToken } = await import("../src/modules/auth/repo.js");
      expect(await keepAppleToken(sql, { userId, subject: sub, sealed: box.lock("arrived-late"), signedInAt: new Date() })).toBe("owed");
      const owed = await sql<{ sealed_token: string }[]>`SELECT sealed_token FROM sign_in_revokes`;
      expect(owed.map((o) => box.open(o.sealed_token))).toEqual(["arrived-late"]);
      const [link] = await sql<{ sealed: string | null }[]>`SELECT sealed_refresh_token AS sealed FROM auth_identities WHERE subject = ${sub}`;
      expect(link?.sealed).toBeNull();
    });
  });

  // Item 19's security pass, H1: a stranger with a phone left signed in moves the address, and Undo this change gives it
  // back. An Apple link made since the move may be theirs (an Apple account at their address links by it), so it goes,
  // and Apple is told; the person's own Apple link, made before, stays.
  it("Undo this change drops an Apple link made since the move, and owes Apple its token; the person's own stays", async () => {
    const maya = "aphone41k-undo-maya@example.com";
    const res = await signIn(identityToken(claimsFor(appleSub(40), maya, await nonce())));
    const userId = verifyCodePhoneResponseSchema.parse(JSON.parse(res.body)).user.id;
    await sql`DELETE FROM sign_in_revokes`;
    const thief = "aphone41k-undo-thief@example.com";
    const tokenHash = "e".repeat(64);
    await sql`
      INSERT INTO email_changes (id, user_id, old_email, new_email, token_hash, expires_at)
      VALUES (gen_random_uuid(), ${userId}, ${maya}, ${thief}, ${tokenHash}, now() + interval '14 days')`;
    await sql`UPDATE users SET email = ${thief} WHERE id = ${userId}`;
    await sql`INSERT INTO auth_identities (user_id, provider, subject, sealed_refresh_token) VALUES (${userId}, 'apple', ${appleSub(41)}, ${box.lock("thiefs-refresh")})`;
    expect(await undoEmailChange(sql, tokenHash)).toMatchObject({ kind: "done", oldEmail: maya });
    expect(await linksOf(userId)).toEqual([`apple:${appleSub(40)}`]);
    const owed = await sql<{ sealed_token: string }[]>`SELECT sealed_token FROM sign_in_revokes`;
    expect(owed.map((o) => box.open(o.sealed_token))).toEqual(["thiefs-refresh"]);
  });

  // Round one's H1: Change email is the other way a person takes their address back. An Apple link made while an earlier
  // change could still be undone may be whoever moved the address, and goes with the move, Apple told; the person's
  // own link, made before, stays.
  describe("Change email and the Apple links (round one, H1)", () => {
    const move = async (userId: string, from: string, to: string) => {
      return await moveEmail(sql, { userId, from, to, nameFrom: null, nameTo: "", change: { id: randomUUID(), tokenHash: randomBytes(32).toString("hex") } });
    };

    it("a stranger who moved the address and linked their own Apple account loses it when the owner moves it back", async () => {
      const maya = "aphone41k-h1-maya@example.com";
      const thief = "aphone41k-h1-thief@example.com";
      const own = verifyCodePhoneResponseSchema.parse(JSON.parse((await signIn(identityToken(claimsFor(appleSub(50), maya, await nonce())))).body));
      await sql`DELETE FROM sign_in_revokes`;
      expect(await move(own.user.id, maya, thief)).toMatchObject({ kind: "moved" });
      // The stranger, on her phone, with their Apple account at their address: it links to her account by the address.
      const theirs = await signIn(identityToken(claimsFor(appleSub(51), thief, await nonce())), { authorizationCode: apple.codeFor(appleSub(51), "thiefs-refresh-h1") });
      expect(verifyCodePhoneResponseSchema.parse(JSON.parse(theirs.body)).user.id).toBe(own.user.id);
      await tokenKept(appleSub(51), "thiefs-refresh-h1");
      // She moves her address back with Change email, not Undo.
      expect(await move(own.user.id, thief, maya)).toMatchObject({ kind: "moved" });
      expect(await linksOf(own.user.id)).toEqual([`apple:${appleSub(50)}`]);
      const owed = await sql<{ sealed_token: string }[]>`SELECT sealed_token FROM sign_in_revokes`;
      expect(owed.map((o) => box.open(o.sealed_token))).toEqual(["thiefs-refresh-h1"]);
      // The stranger's Apple account no longer opens her account: their address has just left it, so it starts nothing
      // for 14 days (item 19's rule), and links to nothing.
      const later = await signIn(identityToken(claimsFor(appleSub(51), thief, await nonce())));
      expect([later.statusCode, errorOf(later).error]).toEqual([409, "email_moved"]);
      expect(later.body).not.toContain("refreshToken");
      expect(await linksOf(own.user.id)).toEqual([`apple:${appleSub(50)}`]);
      // Hers still does.
      const hers = await signIn(identityToken(claimsFor(appleSub(50), undefined, await nonce())));
      expect(verifyCodePhoneResponseSchema.parse(JSON.parse(hers.body)).user.id).toBe(own.user.id);
    });

    it("a person who hid their email and moves to their own keeps signing in with Apple", async () => {
      const hidden = "h1keep9qz2.aphone41k@privaterelay.appleid.com";
      const own = "aphone41k-h1-own@example.com";
      const first = verifyCodePhoneResponseSchema.parse(JSON.parse((await signIn(identityToken(claimsFor(appleSub(52), hidden, await nonce())))).body));
      expect(await move(first.user.id, hidden, own)).toMatchObject({ kind: "moved" });
      expect(await move(first.user.id, own, "aphone41k-h1-own2@example.com")).toMatchObject({ kind: "moved" });
      expect(await linksOf(first.user.id)).toEqual([`apple:${appleSub(52)}`]);
      const again = await signIn(identityToken(claimsFor(appleSub(52), hidden, await nonce())));
      expect(verifyCodePhoneResponseSchema.parse(JSON.parse(again.body)).user.id).toBe(first.user.id);
    });
  });

  // Round one's L1: Apple's box has already said yes to KWAZO when the server refuses the sign-in; the code it handed is
  // given back to Apple at once, so a deleted account is not let into Apple's list of apps again with nothing owed.
  describe("a refused Apple sign-in that carries a code (round one, L1)", () => {
    it("a deleted account's sign-in is refused, and Apple is told to forget the yes its box just gave", async () => {
      const email = "aphone41k-l1-deleted@example.com";
      const sub = appleSub(60);
      const made = verifyCodePhoneResponseSchema.parse(JSON.parse((await signIn(identityToken(claimsFor(sub, email, await nonce())))).body));
      await softDeleteUser(sql, made.user.id);
      await sql`DELETE FROM sign_in_revokes`;
      const res = await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "refused-refresh-60") });
      expect([res.statusCode, errorOf(res).error]).toEqual([403, "apple_unavailable"]);
      const owed = await sql<{ sealed_token: string }[]>`SELECT sealed_token FROM sign_in_revokes`;
      expect(owed.map((o) => box.open(o.sealed_token))).toEqual(["refused-refresh-60"]);
    });

    it("an answer with no address for nobody linked: nothing made, and the code given back", async () => {
      const sub = appleSub(61);
      await sql`DELETE FROM sign_in_revokes`;
      const res = await signIn(identityToken(claimsFor(sub, undefined, await nonce())), { authorizationCode: apple.codeFor(sub, "refused-refresh-61") });
      expect([res.statusCode, errorOf(res).error]).toEqual([403, "apple_no_email"]);
      const owed = await sql<{ sealed_token: string }[]>`SELECT sealed_token FROM sign_in_revokes`;
      expect(owed.map((o) => box.open(o.sealed_token))).toEqual(["refused-refresh-61"]);
    });
  });

  // Round one's L3 and the re-check's L5: Apple is asked for the token once the reply has gone, so nobody waits on Apple,
  // and the newest token is always the one kept, so a grant given again is never left with an ended token. The one it
  // replaces is owed to Apple only when Apple's box asked the person afresh (it hands the name only then), a grant of its
  // own; the same grant's goes with the newest.
  describe("a later Apple sign-in and the kept token (round one L3, re-check L5)", () => {
    it("the person is answered before Apple is asked", async () => {
      const email = "aphone41k-l3-first@example.com";
      const sub = appleSub(69);
      apple.hold();
      try {
        const code = apple.codeFor(sub, "held-refresh-69");
        const res = await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: code });
        expect(res.statusCode).toBe(200);
        expect(await keptToken(sub)).toBeNull();
      } finally {
        apple.release();
      }
      await tokenKept(sub, "held-refresh-69");
    });

    it("a later sign-in keeps Apple's newest token, the same grant's old one not owed", async () => {
      const email = "aphone41k-l3-kept@example.com";
      const sub = appleSub(70);
      await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "first-refresh-70"), givenName: "Lena" });
      await tokenKept(sub, "first-refresh-70");
      await sql`DELETE FROM sign_in_revokes`;
      expect((await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "second-refresh-70") })).statusCode).toBe(200);
      await tokenKept(sub, "second-refresh-70");
      expect(await sql`SELECT 1 FROM sign_in_revokes`).toHaveLength(0);
    });

    it("a grant given again with no name shared keeps the live token, never the ended one (re-check, L5)", async () => {
      const email = "aphone41k-l5@example.com";
      const sub = appleSub(72);
      await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "ended-refresh-72"), givenName: "Noor" });
      await tokenKept(sub, "ended-refresh-72");
      // The person removes KWAZO at Apple, then signs in again sharing no name.
      await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "live-refresh-72") });
      await tokenKept(sub, "live-refresh-72");
    });

    it("Apple's box asking afresh replaces the kept token, and the old one is owed to Apple", async () => {
      const email = "aphone41k-l3-again@example.com";
      const sub = appleSub(71);
      await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "first-refresh-71"), givenName: "Omar" });
      await tokenKept(sub, "first-refresh-71");
      await sql`DELETE FROM sign_in_revokes`;
      await signIn(identityToken(claimsFor(sub, email, await nonce())), { authorizationCode: apple.codeFor(sub, "second-refresh-71"), givenName: "Omar" });
      await tokenKept(sub, "second-refresh-71");
      const owed = await sql<{ sealed_token: string }[]>`SELECT sealed_token FROM sign_in_revokes`;
      expect(owed.map((o) => box.open(o.sealed_token))).toEqual(["first-refresh-71"]);
    });
  });

  // Round one's test note: the token's keeping waits on the account's own row, so a deletion at the same instant either
  // finds it or is seen by it. Here the deletion holds the row when the token arrives.
  it("a token kept while the account is being deleted waits for the deletion, then is owed to Apple", { timeout: 30_000 }, async () => {
    const email = "aphone41k-race@example.com";
    const sub = appleSub(80);
    const made = verifyCodePhoneResponseSchema.parse(JSON.parse((await signIn(identityToken(claimsFor(sub, email, await nonce())))).body));
    await sql`DELETE FROM sign_in_revokes`;
    const { keepAppleToken } = await import("../src/modules/auth/repo.js");
    const keeping: { run: Promise<"kept" | "older" | "owed"> | null } = { run: null };
    await sql.begin(async (tx) => {
      await tx`SELECT 1 FROM users WHERE id = ${made.user.id} FOR UPDATE`;
      keeping.run = keepAppleToken(sql, { userId: made.user.id, subject: sub, sealed: box.lock("raced-refresh-80"), signedInAt: new Date() });
      await expect
        .poll(
          async () =>
            (await sql<{ n: number }[]>`
              SELECT count(*)::int AS n FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE '%FROM users%FOR SHARE%'`)[0]?.n ?? 0,
          { timeout: 10_000, interval: 25 },
        )
        .toBeGreaterThanOrEqual(1);
      await tx`UPDATE users SET status = 'deleted', deleted_at = now() WHERE id = ${made.user.id}`;
    });
    expect(await keeping.run).toBe("owed");
    const owed = await sql<{ sealed_token: string }[]>`SELECT sealed_token FROM sign_in_revokes`;
    expect(owed.map((o) => box.open(o.sealed_token))).toEqual(["raced-refresh-80"]);
    const [link] = await sql<{ sealed: string | null }[]>`SELECT sealed_refresh_token AS sealed FROM auth_identities WHERE subject = ${sub}`;
    expect(link?.sealed).toBeNull();
  });

  // ── The two extra passes over sign-in and notifications on iPhone (41k-iii) ──

  /** The same database, with `then` run once the first statement holding `words` has answered and before its reader goes
   *  on: another request committed between two of the sign-in's own statements. */
  const between = (words: string, then: () => Promise<void>): typeof sql => {
    let done = false;
    return new Proxy(sql, {
      apply(target, self, args: unknown[]) {
        const asked: unknown = Reflect.apply(target, self, args);
        const text = Array.isArray(args[0]) ? args[0].join("?") : "";
        if (done || !text.includes(words)) return asked;
        done = true;
        return Promise.resolve(asked).then(async (rows) => {
          await then();
          return rows;
        });
      },
    });
  };
  const depsWith = (through: typeof sql) => ({ sql: through, config: loadConfig(baseEnv), emailSender: {} as never, hasher: {} as never, log: api().log });
  const meta = { ip: null, userAgent: null };

  // THE WORST THING of the data-integrity pass (H1): a stranger moved Maya's address to theirs and linked their own Apple
  // or Google account. Maya presses Undo at the very moment they sign in again: they must not stay in her account.
  describe("a sign-in by a link that goes while it is being made (H1)", () => {
    const { appleSignIn, googleSignIn } = authService;
    it.each<["apple" | "google", "Undo this change" | "Change email"]>([
      ["apple", "Undo this change"],
      ["google", "Undo this change"],
      ["apple", "Change email"],
      ["google", "Change email"],
    ])("%s, crossing %s: nobody is let into the account by the link just dropped", async (provider, how) => {
      const tag = `${provider}-${how === "Change email" ? "move" : "undo"}`;
      const [maya, thief] = [`aphone41k-x-${tag}-maya@example.com`, `aphone41k-x-${tag}-thief@example.com`];
      const [made] = await sql<{ id: string }[]>`INSERT INTO users (email, display_name) VALUES (${maya}, 'Maya') RETURNING id`;
      if (made === undefined) throw new Error("no account");
      await sql`INSERT INTO one_time_tokens (user_id, purpose, token_hash, expires_at, used_at) VALUES (${made.id}, 'verify_email', ${randomBytes(32).toString("hex")}, now(), now())`;
      const tokenHash = randomBytes(32).toString("hex");
      const move = (from: string, to: string, hash: string) => moveEmail(sql, { userId: made.id, from, to, nameFrom: null, nameTo: "", change: { id: randomUUID(), tokenHash: hash } });
      expect(await move(maya, thief, tokenHash)).toMatchObject({ kind: "moved" });
      const subject = `x-${tag}-thief`;
      await sql`INSERT INTO auth_identities (user_id, provider, subject) VALUES (${made.id}, ${provider}, ${subject})`;
      const sessionsBefore = await liveSessions(made.id);

      const crossing = between("SELECT user_id FROM auth_identities", async () => {
        if (how === "Undo this change") expect(await undoEmailChange(sql, tokenHash)).toMatchObject({ kind: "done" });
        else expect(await move(thief, maya, randomBytes(32).toString("hex"))).toMatchObject({ kind: "moved" });
      });
      const deps = depsWith(crossing);
      const signedIn = await (provider === "apple"
        ? appleSignIn(deps, { subject, email: thief }, null, meta, null)
        : googleSignIn(deps, { subject, email: thief, name: null }, meta, "phone")
      ).then(
        (got) => got.user.id,
        (err: unknown) => (err instanceof Error && "code" in err ? String(err.code) : String(err)),
      );
      expect(signedIn).not.toBe(made.id);
      expect(await liveSessions(made.id)).toBe(how === "Undo this change" ? 0 : sessionsBefore);
      expect(await linksOf(made.id)).toEqual([]);
    });

    it("a sign-in nothing crosses is let in as ever, Apple's and Google's", async () => {
      for (const provider of ["apple", "google"] as const) {
        const email = `aphone41k-x-plain-${provider}@example.com`;
        const identity = { subject: `x-plain-${provider}`, email };
        const run = () =>
          provider === "apple" ? appleSignIn(depsWith(sql), identity, null, meta, null) : googleSignIn(depsWith(sql), { ...identity, name: null }, meta, "phone");
        const first = await run();
        expect(first.isNewAccount).toBe(true);
        const second = await run();
        expect([second.user.id, second.isNewAccount]).toEqual([first.user.id, false]);
        expect(await liveSessions(first.user.id)).toBe(1);
      }
    });
  });

  // L6: one Apple id signing in twice at once with two addresses (changed at Apple in between) made two accounts.
  it("one Apple id with two addresses at one instant ends on one account, its link, and both sign-ins in it", { timeout: 60_000 }, async () => {
    for (let i = 0; i < 12; i += 1) {
      const sub = appleSub(200 + i);
      const emails = [`aphone41k-l6-${String(i)}-a@example.com`, `aphone41k-l6-${String(i)}-b@example.com`];
      const words = [await nonce(), await nonce()];
      const got = await Promise.all(emails.map((email, n) => signIn(identityToken(claimsFor(sub, email, words[n] ?? "")))));
      const ids = got.map((res) => verifyCodePhoneResponseSchema.parse(JSON.parse(res.body)).user.id);
      expect(new Set(ids).size).toBe(1);
      const made = await sql<{ id: string }[]>`SELECT id FROM users WHERE email IN ${sql(emails)}`;
      expect(made.map((u) => u.id)).toEqual([ids[0]]);
      expect(await linksOf(ids[0] ?? "")).toEqual([`apple:${sub}`]);
    }
  });

  it("an account found by its address is not signed in by an Apple id another account took meanwhile (L6)", async () => {
    const [a, b] = ["aphone41k-l6-found-a@example.com", "aphone41k-l6-found-b@example.com"];
    const ids: string[] = [];
    for (const email of [a, b]) ids.push((await sql<{ id: string }[]>`INSERT INTO users (email, display_name) VALUES (${email}, 'Kept') RETURNING id`)[0]?.id ?? "");
    const sub = appleSub(230);
    const crossing = between("SELECT user_id FROM auth_identities", async () => {
      await sql`INSERT INTO auth_identities (user_id, provider, subject) VALUES (${ids[1] ?? ""}, 'apple', ${sub})`;
    });
    const got = await authService.appleSignIn(depsWith(crossing), { subject: sub, email: a }, null, meta, null);
    expect(got.user.id).toBe(ids[1]);
    expect(await liveSessions(ids[0] ?? "")).toBe(0);
  });

  // L2: Apple answered the first sign-in's code after the second's, and the newest token was the one given back.
  it("Apple answering two sign-ins in the other order keeps the newest one's token, and gives neither back", async () => {
    const email = "aphone41k-l2-order@example.com";
    const sub = appleSub(240);
    const made = verifyCodePhoneResponseSchema.parse(JSON.parse((await signIn(identityToken(claimsFor(sub, email, await nonce())))).body));
    await sql`DELETE FROM sign_in_revokes`;
    let answerFirst: () => void = () => undefined;
    const firstWaits = new Promise<void>((done) => {
      answerFirst = done;
    });
    const tokens: AppleTokenService = {
      exchange: async (code) => {
        if (code === "first") await firstWaits;
        return { kind: "token", refreshToken: `${code}-refresh-240` };
      },
      revoke: () => Promise.resolve("done"),
    };
    const keep = (code: string, second: number, fresh: boolean) =>
      authService.keepAppleToken({ sql, log: api().log }, { tokens, box }, { userId: made.user.id, subject: sub, code, fresh, signedInAt: new Date(Date.UTC(2026, 11, 26, 6, 0, second)) });
    const first = keep("first", 0, true);
    await keep("second", 30, false);
    expect(await keptToken(sub)).toBe("second-refresh-240");
    answerFirst();
    await first;
    expect(await keptToken(sub)).toBe("second-refresh-240");
    expect(await sql`SELECT 1 FROM sign_in_revokes`).toHaveLength(0);
    // A later sign-in's still replaces it.
    await keep("third", 59, false);
    expect(await keptToken(sub)).toBe("third-refresh-240");
  });

  describe("Apple's forgets under a wrong key, and two workers at once", () => {
    const owe = async (n: number) => {
      await sql`DELETE FROM sign_in_revokes`;
      for (let i = 0; i < n; i += 1) await sql`INSERT INTO sign_in_revokes (provider, sealed_token, not_before) VALUES ('apple', ${box.lock(`owed-${String(i)}`)}, now() - interval '1 minute')`;
    };

    // Integrity L3, security L1: one run with a mistyped setting deleted every token owed to Apple.
    it("a wrong APPLE_SIGN_IN_TOKENS_KEY deletes nothing, says so once a run, and the right one put back sends them all", async () => {
      await owe(3);
      const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
      const run = (key: string, at: Date) => sendAppleForgets({ sql, apple: { tokens: apple.tokens, box: createAppleTokenBox(key) }, log: log as never, now: () => at });
      const other = Buffer.alloc(32, 9).toString("base64");
      const start = new Date();
      expect(await run(other, start)).toEqual({ forgotten: 0, later: 3, givenUp: 0 });
      expect(log.error).toHaveBeenCalledTimes(1);
      expect(log.error.mock.calls[0]?.[0]).toMatchObject({ event: "auth.apple.forget_unreadable", count: 3 });
      // Not asked again every minute, and still there a month later.
      expect(await run(other, new Date(start.getTime() + 60 * 60_000))).toEqual({ forgotten: 0, later: 0, givenUp: 0 });
      for (let day = 1; day <= 30; day += 1) await run(other, new Date(start.getTime() + day * 86_400_000 + 60_000 * day));
      expect(await sql`SELECT 1 FROM sign_in_revokes`).toHaveLength(3);
      expect(await run(BOX_KEY, new Date(start.getTime() + 33 * 86_400_000))).toEqual({ forgotten: 3, later: 0, givenUp: 0 });
      expect(apple.revoked).toEqual(expect.arrayContaining(["owed-0", "owed-1", "owed-2"]));
    });

    it("one nothing ever opens is let go after 40 tries", async () => {
      await sql`DELETE FROM sign_in_revokes`;
      await sql`INSERT INTO sign_in_revokes (provider, sealed_token, tries, not_before) VALUES ('apple', 'v1.not.a.token', 39, now() - interval '1 minute')`;
      const deps = { sql, apple: { tokens: apple.tokens, box }, log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never, now: () => new Date() };
      expect(await sendAppleForgets(deps)).toEqual({ forgotten: 0, later: 0, givenUp: 1 });
      expect(await sql`SELECT 1 FROM sign_in_revokes`).toHaveLength(0);
    });

    // Integrity L4: fifty answers of five seconds are 250 s, past a two-minute hold.
    it("a second worker starting while a full run waits on Apple's slowest answers sends none of them again", async () => {
      await owe(50);
      const start = Date.now();
      const clock = { at: start };
      const askedOf: string[] = [];
      const slow: AppleTokenService = {
        exchange: () => Promise.resolve({ kind: "refused", reason: "unreachable" }),
        revoke: async (token) => {
          askedOf.push(token);
          clock.at += 5_000;
          // At four minutes in, another worker's run.
          if (askedOf.length === 48) await sendAppleForgets({ ...deps, apple: { tokens: { ...slow, revoke: (t) => (askedOf.push(t), Promise.resolve("done")) }, box } });
          return "done";
        },
      };
      const deps = { sql, apple: { tokens: slow, box }, log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never, now: () => new Date(clock.at) };
      expect(await sendAppleForgets(deps)).toEqual({ forgotten: 50, later: 0, givenUp: 0 });
      expect(askedOf).toHaveLength(50);
    });
  });

  // THE LOG NEVER HOLDS THE PERSON: a refusal is one fixed word.
  it("a refused answer is logged as a short reason, never with the person's address, name or the token", async () => {
    const warned = vi.spyOn(api().log, "warn");
    try {
      const email = "aphone41k-logged-priya@example.com";
      const late = identityToken(claimsFor(appleSub(30), email, await nonce(), { iat: nowS() - 7200, exp: nowS() - 3600 }));
      const forged = identityToken(claimsFor(appleSub(30), email, await nonce()), strangerKey.privateKey);
      const cut = late.split(".").slice(0, 2).join(".");
      for (const token of [late, forged, cut]) expect((await signIn(token, { givenName: "Priya" })).statusCode).toBe(401);
      const lines = warned.mock.calls.map((call) => JSON.stringify(call));
      expect(lines.filter((line) => line.includes("auth.apple.phone_refused"))).toHaveLength(3);
      for (const line of lines) {
        expect(line).not.toContain(email);
        expect(line).not.toContain("Priya");
        expect(line).not.toContain("eyJ");
      }
      expect(lines.join("\n")).toMatch(/"reason":"expired"/);
      expect(lines.join("\n")).toMatch(/"reason":"bad_signature"/);
      expect(lines.join("\n")).toMatch(/"reason":"malformed"/);
    } finally {
      warned.mockRestore();
    }
  });
});
