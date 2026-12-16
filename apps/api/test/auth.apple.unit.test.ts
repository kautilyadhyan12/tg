// Sign in with Apple's own parts (ROADMAP Stage 5 41k-i), with no database and no Apple: the claims in the shapes Apple
// really sends, Apple's keys read and kept, the server's signed note to Apple, and Apple's token service's answers as
// Apple gave them to KWAZO's key on 2026-12-16 (a made-up code: 400 `invalid_grant`, "The code has expired or has been
// revoked."; a revoke of a made-up token: 200 with no body).
import { generateKeyPairSync, verify as verifySignature } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import {
  APPLE_KEYS_URL,
  AppleRefused,
  AppleUnreachable,
  appleIdentityFromClaims,
  appleKeyRing,
  createAppleTokenService,
} from "../src/modules/auth/apple.js";
import { createAppleTokenBox } from "../src/modules/auth/appleTokenBox.js";
import { loadConfig } from "../src/config.js";
import { APPLE_SIGN_IN_TEST_SETTINGS } from "./appleSignInSettings.js";

const refusalOf = (run: () => unknown): string => {
  try {
    run();
  } catch (err) {
    if (err instanceof AppleRefused) return err.reason;
    return err instanceof Error ? err.name : "thrown";
  }
  return "taken";
};

describe("the claims Apple sends", () => {
  // Apple's documentation's sample token (Authenticating users with Sign in with Apple), and today's boolean form.
  const words = {
    iss: "https://appleid.apple.com",
    aud: "com.kwazo.app",
    exp: 1_579_073_561,
    iat: 1_579_072_961,
    sub: "001234.0c1e9f7d3b1a4d5e8f6a2b7c9d0e1f2a.1234",
    c_hash: "LhSJeVkRSZd3HA6c-VHkWg",
    email: "abcd1234ef@privaterelay.appleid.com",
    email_verified: "true",
    is_private_email: "true",
    auth_time: 1_579_072_961,
    nonce_supported: true,
    nonce: "n".repeat(108),
  };
  const booleans = { ...words, email: "maya@example.com", email_verified: true, is_private_email: false, real_user_status: 2 };

  it("takes Apple's older words and its newer true and false alike", () => {
    expect(appleIdentityFromClaims(words)).toEqual({ subject: words.sub, email: words.email, nonce: words.nonce });
    expect(appleIdentityFromClaims(booleans)).toEqual({ subject: words.sub, email: "maya@example.com", nonce: words.nonce });
  });

  it("takes an answer with no address, as Apple may send after the first time", () => {
    const bare: Record<string, unknown> = { ...booleans };
    delete bare["email"];
    delete bare["email_verified"];
    delete bare["is_private_email"];
    expect(appleIdentityFromClaims(bare)).toEqual({ subject: words.sub, email: null, nonce: words.nonce });
  });

  it.each([
    ["an address Apple marks unconfirmed", { ...booleans, email_verified: false }, "unverified"],
    ["an address Apple marks unconfirmed in words", { ...words, email_verified: "false" }, "unverified"],
    ["an address with no word on it", { ...booleans, email_verified: undefined }, "unverified"],
    ["a confirmation in a word Apple never writes", { ...booleans, email_verified: "TRUE" }, "ZodError"],
    ["no word", { ...booleans, nonce: undefined }, "no_word"],
    ["an empty word", { ...booleans, nonce: "" }, "no_word"],
    ["no person", { ...booleans, sub: undefined }, "ZodError"],
    ["nothing at all", null, "ZodError"],
  ])("refuses %s", (_name, claims, reason) => {
    expect(refusalOf(() => appleIdentityFromClaims(claims))).toBe(reason);
  });
});

describe("Apple's keys, read from Apple and kept", () => {
  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = rsa.publicKey.export({ format: "jwk" });
  // Apple's own answer's shape: a list of keys, each with kty, kid, use, alg, n and e.
  const appleAnswer = (kids: string[]) => ({ keys: kids.map((kid) => ({ kty: "RSA", kid, use: "sig", alg: "RS256", n: jwk.n, e: jwk.e })) });
  const answering = (body: unknown, status = 200) =>
    vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })));

  it("reads Apple's page once and keeps it, however many sign-ins ask at once", async () => {
    const ask = answering(appleAnswer(["Sf2lFqwkpX", "W6WcOKB"]));
    const ring = appleKeyRing({ fetch: ask, now: () => 1_000 });
    const found = await Promise.all(Array.from({ length: 20 }, () => ring.find("W6WcOKB")));
    expect(found.every((key) => key !== null)).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]?.[0]).toBe(APPLE_KEYS_URL);
    const key = found[0];
    expect(key?.export({ format: "jwk" })).toEqual(jwk);
  });

  it("asks again for a key it has not heard of at most once a minute", async () => {
    let at = 0;
    const ask = answering(appleAnswer(["Sf2lFqwkpX"]));
    const ring = appleKeyRing({ fetch: ask, now: () => at });
    expect(await ring.find("NewKey")).toBeNull();
    expect(await ring.find("NewKey")).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    at = 61_000;
    expect(await ring.find("NewKey")).toBeNull();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("with Apple not answering and nothing kept, says Apple cannot be reached; with keys kept, uses them", async () => {
    const down = vi.fn(() => Promise.resolve(new Response("busy", { status: 503 })));
    await expect(appleKeyRing({ fetch: down as unknown as typeof fetch, now: () => 0 }).find("W6WcOKB")).rejects.toBeInstanceOf(AppleUnreachable);
    let at = 0;
    let up = true;
    const flaky = vi.fn(() => (up ? Promise.resolve(new Response(JSON.stringify(appleAnswer(["W6WcOKB"])))) : Promise.reject(new Error("offline"))));
    const ring = appleKeyRing({ fetch: flaky as unknown as typeof fetch, now: () => at });
    expect(await ring.find("W6WcOKB")).not.toBeNull();
    up = false;
    at = 7 * 60 * 60_000;
    expect(await ring.find("W6WcOKB")).not.toBeNull();
  });

  it("with old keys and Apple's page down, asks Apple at most once a minute, not at every sign-in (round one, L4)", async () => {
    let at = 0;
    let up = true;
    const flaky = vi.fn<typeof fetch>(() => (up ? Promise.resolve(new Response(JSON.stringify(appleAnswer(["W6WcOKB"])))) : Promise.reject(new Error("offline"))));
    const ring = appleKeyRing({ fetch: flaky, now: () => at });
    expect(await ring.find("W6WcOKB")).not.toBeNull();
    up = false;
    at = 7 * 60 * 60_000;
    for (let i = 0; i < 20; i++) expect(await ring.find("W6WcOKB")).not.toBeNull();
    expect(flaky).toHaveBeenCalledTimes(2);
    at += 61_000;
    expect(await ring.find("W6WcOKB")).not.toBeNull();
    expect(flaky).toHaveBeenCalledTimes(3);
  });

  it("a key id not kept, when Apple's page cannot be read, is Apple being down, not the person's answer refused (round one, L4)", async () => {
    let at = 0;
    let up = true;
    const flaky = vi.fn<typeof fetch>(() => (up ? Promise.resolve(new Response(JSON.stringify(appleAnswer(["W6WcOKB"])))) : Promise.reject(new Error("offline"))));
    const ring = appleKeyRing({ fetch: flaky, now: () => at });
    expect(await ring.find("W6WcOKB")).not.toBeNull();
    up = false;
    at = 61_000;
    await expect(ring.find("NewKey")).rejects.toBeInstanceOf(AppleUnreachable);
    // Within the same minute, still down, and Apple is not asked again.
    await expect(ring.find("NewKey")).rejects.toBeInstanceOf(AppleUnreachable);
    expect(flaky).toHaveBeenCalledTimes(2);
  });

  it("refuses a page that is not Apple's list of keys", async () => {
    const odd = answering({ keys: [{ kty: "EC", kid: "x", crv: "P-256" }] });
    await expect(appleKeyRing({ fetch: odd, now: () => 0 }).find("x")).rejects.toBeInstanceOf(AppleUnreachable);
  });
});

describe("Apple's token service", () => {
  const ec = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const key = { keyId: "ABC123DEFG", teamId: "2DZSG5Z5R6", privateKey: ec.privateKey };
  const urls = { token: "https://apple.test/auth/token", revoke: "https://apple.test/auth/revoke" };
  const idTokenFor = (sub: string) => jwt.sign({ iss: "https://appleid.apple.com", aud: "com.kwazo.app", sub }, "not-checked-here");
  const asked: { url: string; form: URLSearchParams }[] = [];
  const appleSays = (status: number, body: string) =>
    vi.fn<typeof fetch>((url, init) => {
      asked.push({ url: typeof url === "string" ? url : url instanceof URL ? url.href : url.url, form: new URLSearchParams(typeof init?.body === "string" ? init.body : "") });
      return Promise.resolve(new Response(body, { status }));
    });
  const service = (ask: ReturnType<typeof appleSays>, now = () => 1_765_900_000_000) =>
    createAppleTokenService({ clientId: "com.kwazo.app", key, now, urls, fetch: ask });

  it("signs its note to Apple as Apple asks: the team, KWAZO, an hour, with the key's id", async () => {
    asked.length = 0;
    await service(appleSays(200, ""), () => 1_765_900_000_000).revoke("rt");
    const secret = asked[0]?.form.get("client_secret") ?? "";
    const [head = "", body = "", signature = ""] = secret.split(".");
    expect(JSON.parse(Buffer.from(head, "base64url").toString())).toEqual({ alg: "ES256", typ: "JWT", kid: "ABC123DEFG" });
    expect(JSON.parse(Buffer.from(body, "base64url").toString())).toEqual({
      iss: "2DZSG5Z5R6",
      iat: 1_765_900_000,
      exp: 1_765_903_600,
      aud: "https://appleid.apple.com",
      sub: "com.kwazo.app",
    });
    expect(verifySignature("sha256", Buffer.from(`${head}.${body}`), { key: ec.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true);
    expect(asked[0]?.form.get("client_id")).toBe("com.kwazo.app");
  });

  it("makes its note again after 50 minutes, not before", async () => {
    asked.length = 0;
    let at = 1_765_900_000_000;
    const tokens = service(appleSays(200, ""), () => at);
    await tokens.revoke("a");
    at += 49 * 60_000;
    await tokens.revoke("b");
    at += 2 * 60_000;
    await tokens.revoke("c");
    const secrets = asked.map((a) => a.form.get("client_secret"));
    expect(secrets[0]).toBe(secrets[1]);
    expect(secrets[2]).not.toBe(secrets[1]);
  });

  it("exchanges a code for the person's refresh token, as Apple answers a good one", async () => {
    asked.length = 0;
    const answer = JSON.stringify({ access_token: "a.b.c", token_type: "Bearer", expires_in: 3600, refresh_token: "r1234.0.abcd", id_token: idTokenFor("001234.abc.1234") });
    expect(await service(appleSays(200, answer)).exchange("c0ffee.0.code", "001234.abc.1234")).toEqual({ kind: "token", refreshToken: "r1234.0.abcd" });
    expect(asked[0]?.url).toBe(urls.token);
    expect(asked[0]?.form.get("grant_type")).toBe("authorization_code");
    expect(asked[0]?.form.get("code")).toBe("c0ffee.0.code");
  });

  it.each([
    ["Apple's own answer to a made-up code", 400, '{"error":"invalid_grant","error_description":"The code has expired or has been revoked."}', "code_refused"],
    ["Apple refusing the server's key", 400, '{"error":"invalid_client"}', "key_refused"],
    ["Apple's answer for another person", 200, JSON.stringify({ refresh_token: "r", id_token: idTokenFor("somebody.else") }), "other_person"],
    ["Apple's answer with no refresh token", 200, JSON.stringify({ id_token: idTokenFor("001234.abc.1234") }), "no_token"],
    ["a page that is not Apple's answer", 200, "<html>maintenance</html>", "apple_error"],
    ["Apple down", 503, "", "apple_error"],
  ])("keeps nothing on %s", async (_name, status, body, reason) => {
    expect(await service(appleSays(status, body)).exchange("c.0.x", "001234.abc.1234")).toEqual({ kind: "refused", reason });
  });

  it("keeps nothing when Apple cannot be reached", async () => {
    const offline = vi.fn(() => Promise.reject(new Error("ECONNRESET")));
    expect(await createAppleTokenService({ clientId: "com.kwazo.app", key, now: Date.now, urls, fetch: offline }).exchange("c", "s")).toEqual({
      kind: "refused",
      reason: "unreachable",
    });
  });

  it.each([
    ["Apple's own answer: 200 and nothing else", 200, "", "done"],
    ["Apple refusing the server's key", 400, '{"error":"invalid_client"}', "key_refused"],
    ["Apple refusing the request", 400, '{"error":"invalid_request"}', "later"],
    ["Apple down", 500, "", "later"],
  ])("a forget given back to Apple: %s", async (_name, status, body, answer) => {
    asked.length = 0;
    expect(await service(appleSays(status, body)).revoke("r1234.0.abcd")).toBe(answer);
    expect(asked[0]?.url).toBe(urls.revoke);
    expect(Object.fromEntries([...(asked[0]?.form.entries() ?? [])].filter(([k]) => k !== "client_secret"))).toEqual({
      client_id: "com.kwazo.app",
      token: "r1234.0.abcd",
      token_type_hint: "refresh_token",
    });
  });
});

describe("the box Apple's tokens are kept in", () => {
  const box = createAppleTokenBox(Buffer.alloc(32, 3).toString("base64"));

  it("opens what it locked, and never shows it in the locked form", () => {
    const sealed = box.lock("r1234.0.abcd");
    expect(sealed).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain("r1234");
    expect(box.open(sealed)).toBe("r1234.0.abcd");
    expect(box.lock("r1234.0.abcd")).not.toBe(sealed);
  });

  it("opens nothing locked under another key, changed, or not its own", () => {
    const other = createAppleTokenBox(Buffer.alloc(32, 4).toString("base64"));
    const sealed = box.lock("r1234.0.abcd");
    expect(other.open(sealed)).toBeNull();
    const [scheme, iv, body = "", tag] = sealed.split(".");
    const flipped = `${body.slice(0, -1)}${body.endsWith("A") ? "B" : "A"}`;
    expect(box.open([scheme, iv, flipped, tag].join("."))).toBeNull();
    expect(box.open("v2.x.y.z")).toBeNull();
    expect(box.open("not-locked")).toBeNull();
  });

  it("refuses a key that is not 32 bytes", () => {
    expect(() => createAppleTokenBox(Buffer.alloc(16).toString("base64"))).toThrow("APPLE_SIGN_IN_TOKENS_KEY must be 32 bytes");
  });
});

describe("the four Apple sign-in settings", () => {
  const base = {
    DATABASE_URL: "postgres://localhost/test",
    WEB_ORIGIN: "http://localhost:5173",
    JWT_SECRET: "apple-config-secret-0123456789abcdef-32", // dummy test value, gitleaks:allow
  };

  it("take KWAZO's app as the one Apple's answers are made for, unless told another", () => {
    expect(loadConfig(base).APPLE_SIGN_IN_CLIENT_ID).toBe("com.kwazo.app");
    expect(() => loadConfig({ ...base, APPLE_SIGN_IN_CLIENT_ID: "not an app" })).toThrow(/APPLE_SIGN_IN_CLIENT_ID/);
  });

  it("are set together, or not at all", () => {
    expect(() => loadConfig({ ...base, ...APPLE_SIGN_IN_TEST_SETTINGS })).not.toThrow();
    const three: Record<string, string> = { ...APPLE_SIGN_IN_TEST_SETTINGS };
    delete three["APPLE_SIGN_IN_TOKENS_KEY"];
    expect(() => loadConfig({ ...base, ...three })).toThrow(/set together/);
    expect(() => loadConfig({ ...base, ...APPLE_SIGN_IN_TEST_SETTINGS, APPLE_SIGN_IN_TOKENS_KEY: "short" })).toThrow(/32 bytes/);
  });

  it("are required in production, so a deleted account is always told to Apple", () => {
    const production = {
      ...base,
      NODE_ENV: "production",
      REDIS_URL: "redis://localhost:6379",
      RESEND_API_KEY: "re_x",
      EMAIL_FROM: "KWAZO <hello@example.com>",
      TURNSTILE_SITE_KEY: "site",
      TURNSTILE_SECRET_KEY: "secret",
      PHOTO_DIR: "/srv/aihg/photos",
      HEIGHTS_DIR: "/srv/aihg/heights",
      SUPPORT_EMAIL: "help@example.com",
    };
    expect(() => loadConfig(production)).toThrow(/APPLE_SIGN_IN_KEY_FILE is required in production/);
    expect(loadConfig({ ...production, ...APPLE_SIGN_IN_TEST_SETTINGS }).APPLE_SIGN_IN_KEY_ID).toBe("ABC123DEFG");
  });
});
