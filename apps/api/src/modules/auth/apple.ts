// SIGN IN WITH APPLE (ROADMAP Stage 5 41k-i; spec Part 6 §16.1). The one file that knows Apple's sign-in service: it
// checks Apple's signed answer from an iPhone (signed by one of Apple's published keys, made for KWAZO, by Apple, in
// date, carrying the server's one-time word), asks Apple for a sign-in's own token from its authorization code, and
// tells Apple to forget a sign-in when the account goes. Nothing Apple sends is logged or thrown on: a refusal is one of
// the fixed words below. Every answer is parsed (`@app/shared`).
import { createPrivateKey, createPublicKey, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import {
  APPLE_SIGN_IN_ISSUER,
  appleIdTokenClaimsSchema,
  appleKeysSchema,
  appleSignInKeyFileSchema,
  appleTokenAnswerSchema,
  appleTokenErrorSchema,
} from "@app/shared";
import { createAppleTokenBox, type AppleTokenBox } from "./appleTokenBox.js";

/** What the server takes from Apple's answer once it is checked. */
export interface AppleIdentity {
  /** Apple's own id for the person, the same for every app of KWAZO's team. Keyed in auth_identities. */
  subject: string;
  /** The address Apple vouches for: the person's own or one Apple hides and forwards; null when Apple left it out. */
  email: string | null;
  /** The one-time word the server gave the phone. */
  nonce: string;
}

export interface AppleVerifier {
  /** Throws `AppleRefused` on any answer that is not Apple's, not made for this app, out of date, carries an address
   *  Apple has not confirmed, or no one-time word; `AppleUnreachable` when Apple's keys cannot be read. */
  verify(identityToken: string): Promise<AppleIdentity>;
}

/** WHY APPLE'S ANSWER WAS REFUSED, AS A FIXED WORD: the library's own messages are matched, never logged. */
export const APPLE_REFUSALS = [
  "expired",
  "too_early",
  "too_old",
  "bad_signature",
  "unknown_key",
  "malformed",
  "wrong_app",
  "wrong_issuer",
  "wrong_kind",
  "unverified",
  "no_word",
  "bad_claims",
  "other",
] as const;
export type AppleRefusal = (typeof APPLE_REFUSALS)[number];

export class AppleRefused extends Error {
  readonly reason: AppleRefusal;
  constructor(reason: AppleRefusal) {
    super(`Apple's answer refused: ${reason}`);
    this.name = "AppleRefused";
    this.reason = reason;
  }
}

/** Apple's keys could not be read, and none are kept: no answer can be checked now. */
export class AppleUnreachable extends Error {
  constructor() {
    super("Apple's keys could not be read");
    this.name = "AppleUnreachable";
  }
}

const REFUSAL_BY_START: readonly [string, AppleRefusal][] = [
  ["jwt expired", "expired"],
  ["maxAge exceeded", "too_old"],
  ["jwt not active", "too_early"],
  ["invalid signature", "bad_signature"],
  ["jwt malformed", "malformed"],
  ["jwt signature is required", "malformed"],
  ["invalid token", "malformed"],
  ["invalid algorithm", "wrong_kind"],
  ["jwt audience invalid", "wrong_app"],
  ["jwt issuer invalid", "wrong_issuer"],
  ["iat required when maxAge is specified", "malformed"],
];

function refusalOf(err: unknown): AppleRefusal {
  if (err instanceof AppleRefused) return err.reason;
  if (err instanceof z.ZodError) return "bad_claims";
  if (!(err instanceof Error)) return "other";
  return REFUSAL_BY_START.find(([start]) => err.message.startsWith(start))?.[1] ?? "other";
}

/** The claims, read once the signature, issuer, audience and time are checked. An address Apple marks unconfirmed is
 *  refused outright, as Google's is: it would link a sign-in to whoever holds that address here. An answer with no
 *  address is taken: it can only sign in a person Apple already linked (service.ts). Exported for the tests. */
export function appleIdentityFromClaims(raw: unknown): AppleIdentity {
  const claims = appleIdTokenClaimsSchema.parse(raw);
  if (claims.nonce === undefined || claims.nonce === "") throw new AppleRefused("no_word");
  if (claims.email !== undefined && claims.email_verified !== true) throw new AppleRefused("unverified");
  return { subject: claims.sub, email: claims.email ?? null, nonce: claims.nonce };
}

/** Apple's public keys by key id. */
export interface AppleKeyRing {
  /** The key Apple signed with, or null for a key id Apple does not publish. */
  find(kid: string): Promise<KeyObject | null>;
}

export const APPLE_KEYS_URL = "https://appleid.apple.com/auth/keys";
/** Apple's keys are kept for six hours; an answer naming a key not kept asks Apple again at most once a minute. */
const KEYS_KEPT_MS = 6 * 60 * 60_000;
const KEYS_AGAIN_MS = 60_000;
const APPLE_TIMEOUT_MS = 5_000;

/** Apple's own keys, read from Apple and kept. One read at a time, however many sign-ins wait on it, and at most one a
 *  minute whatever the keys' age, so neither a key id Apple never published nor Apple's page being down sends every
 *  sign-in to Apple (round one, L4). A key not found is refused only when Apple's page was read and lacks it; when the
 *  page could not be read, Apple is down. */
export function appleKeyRing(deps: { fetch?: typeof fetch; now?: () => number } = {}): AppleKeyRing {
  const ask = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  let kept: { keys: Map<string, KeyObject>; at: number } | null = null;
  let lastRead = Number.NEGATIVE_INFINITY;
  let lastFailed = false;
  let reading: Promise<void> | null = null;

  const read = async (): Promise<Map<string, KeyObject>> => {
    const res = await ask(APPLE_KEYS_URL, { signal: AbortSignal.timeout(APPLE_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Apple's keys answered ${String(res.status)}`);
    const body = appleKeysSchema.parse(await res.json());
    return new Map(body.keys.map((key) => [key.kid, createPublicKey({ key: { kty: "RSA", n: key.n, e: key.e }, format: "jwk" })]));
  };

  return {
    async find(kid) {
      const fresh = kept !== null && now() - kept.at < KEYS_KEPT_MS;
      const known = kept?.keys.get(kid);
      if (fresh && known !== undefined) return known;
      if (reading === null && now() - lastRead >= KEYS_AGAIN_MS) {
        lastRead = now();
        reading = read()
          .then(
            (keys) => {
              kept = { keys, at: now() };
              lastFailed = false;
            },
            () => {
              lastFailed = true;
            },
          )
          .finally(() => {
            reading = null;
          });
      }
      if (reading !== null) await reading;
      // Kept keys a little past their hours still check an answer.
      const found = kept?.keys.get(kid);
      if (found !== undefined) return found;
      if (kept === null || lastFailed) throw new AppleUnreachable();
      return null;
    },
  };
}

/** The verifier for answers made for `clientId` (APPLE_SIGN_IN_CLIENT_ID). */
export function createAppleVerifier(clientId: string, keys: AppleKeyRing = appleKeyRing()): AppleVerifier {
  return {
    async verify(identityToken) {
      try {
        const decoded = jwt.decode(identityToken, { complete: true });
        if (decoded === null || typeof decoded.payload === "string") throw new AppleRefused("malformed");
        const kid = decoded.header.kid;
        if (kid === undefined || kid === "") throw new AppleRefused("unknown_key");
        const key = await keys.find(kid);
        if (key === null) throw new AppleRefused("unknown_key");
        const payload = jwt.verify(identityToken, key, {
          algorithms: ["RS256"],
          audience: clientId,
          issuer: APPLE_SIGN_IN_ISSUER,
          // Apple's answers last ten minutes; one made more than an hour ago is refused whatever its end says.
          maxAge: "1h",
          clockTolerance: 30,
        });
        return appleIdentityFromClaims(payload);
      } catch (err) {
        if (err instanceof AppleUnreachable) throw err;
        throw new AppleRefused(refusalOf(err));
      }
    },
  };
}

// ── The sign-in's own token: asked for once, and given back when the account goes ──────────────────────────────────

export interface AppleSignInKey {
  keyId: string;
  teamId: string;
  privateKey: KeyObject;
}

/** Reads and checks the key Apple's developer site downloads for Sign in with Apple. A file that is missing, or not one
 *  P-256 key as Apple's are, stops the boot. */
export function readAppleSignInKey(input: { path: string; keyId: string; teamId: string }): AppleSignInKey {
  const pem = appleSignInKeyFileSchema.parse(readFileSync(input.path, "utf8"));
  const privateKey = createPrivateKey(pem);
  if (privateKey.asymmetricKeyType !== "ec" || privateKey.asymmetricKeyDetails?.namedCurve !== "prime256v1") {
    throw new Error("APPLE_SIGN_IN_KEY_FILE is not the P-256 key Apple downloads for Sign in with Apple");
  }
  return { keyId: input.keyId, teamId: input.teamId, privateKey };
}

/** Why Apple gave no token, as a fixed word: `code_refused` (Apple's invalid_grant: the code was used or is too old),
 *  `key_refused` (invalid_client: the server's key or its settings), `other_person` (the token is not this person's),
 *  `no_token`, `apple_error`, `unreachable`. */
export type AppleExchangeRefusal = "code_refused" | "key_refused" | "other_person" | "no_token" | "apple_error" | "unreachable";

export type AppleExchange = { kind: "token"; refreshToken: string } | { kind: "refused"; reason: AppleExchangeRefusal };

/** `done`: Apple answered yes (it does so for a token it no longer knows too). Apple's yes does not prove the server's
 *  key: on 2026-12-16 Apple answered 200 to a made-up token signed with a key it never made, and to a note that was not a
 *  signed note at all (round one, L2), so `key_refused` may never be read here; the key is proved by a sign-in's token
 *  being kept (`auth.apple.token_not_kept` never saying `key_refused`). `later`: anything else. Both are tried again. */
export type AppleRevoke = "done" | "key_refused" | "later";

export interface AppleTokenService {
  /** The sign-in's refresh token from the code Apple handed the phone, checked to be `subject`'s. */
  exchange(code: string, subject: string): Promise<AppleExchange>;
  revoke(refreshToken: string): Promise<AppleRevoke>;
}

export const APPLE_TOKEN_URL = "https://appleid.apple.com/auth/token";
export const APPLE_REVOKE_URL = "https://appleid.apple.com/auth/revoke";
/** The server's own signed note to Apple lasts an hour (Apple allows six months) and is made again after 50 minutes. */
const SECRET_MINUTES = 60;
const SECRET_AGAIN_MINUTES = 50;

export function createAppleTokenService(deps: {
  clientId: string;
  key: AppleSignInKey;
  now: () => number;
  /** Only for the tests and the tool that tries Apple's real service. */
  fetch?: typeof fetch;
  urls?: { token: string; revoke: string };
}): AppleTokenService {
  const ask = deps.fetch ?? fetch;
  const urls = deps.urls ?? { token: APPLE_TOKEN_URL, revoke: APPLE_REVOKE_URL };
  let signed: { secret: string; until: number } | null = null;

  /** Apple's "client secret": a note signed with the team's key that says which app asks. */
  const clientSecret = (): string => {
    const nowMs = deps.now();
    if (signed !== null && signed.until > nowMs) return signed.secret;
    const iat = Math.floor(nowMs / 1000);
    const secret = jwt.sign(
      { iss: deps.key.teamId, iat, exp: iat + SECRET_MINUTES * 60, aud: APPLE_SIGN_IN_ISSUER, sub: deps.clientId },
      deps.key.privateKey,
      { algorithm: "ES256", keyid: deps.key.keyId },
    );
    signed = { secret, until: nowMs + SECRET_AGAIN_MINUTES * 60_000 };
    return secret;
  };

  const post = async (url: string, form: Record<string, string>): Promise<{ status: number; body: unknown } | null> => {
    try {
      const res = await ask(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: deps.clientId, client_secret: clientSecret(), ...form }).toString(),
        signal: AbortSignal.timeout(APPLE_TIMEOUT_MS),
      });
      const text = (await res.text()).slice(0, 16_384);
      let body: unknown = null;
      try {
        body = text === "" ? null : (JSON.parse(text) as unknown);
      } catch {
        body = null;
      }
      return { status: res.status, body };
    } catch {
      return null;
    }
  };

  return {
    async exchange(code, subject) {
      const answer = await post(urls.token, { code, grant_type: "authorization_code" });
      if (answer === null) return { kind: "refused", reason: "unreachable" };
      if (answer.status !== 200) {
        const error = appleTokenErrorSchema.safeParse(answer.body).data?.error;
        return { kind: "refused", reason: error === "invalid_grant" ? "code_refused" : error === "invalid_client" ? "key_refused" : "apple_error" };
      }
      const parsed = appleTokenAnswerSchema.safeParse(answer.body);
      if (!parsed.success) return { kind: "refused", reason: "apple_error" };
      // Straight from Apple over its own https, in answer to the server's signed request: whose it is is read, not
      // checked again (OpenID Connect Core §3.1.3.7).
      const claims = appleIdTokenClaimsSchema.safeParse(jwt.decode(parsed.data.id_token));
      if (!claims.success) return { kind: "refused", reason: "apple_error" };
      if (claims.data.sub !== subject) return { kind: "refused", reason: "other_person" };
      const refreshToken = parsed.data.refresh_token;
      return refreshToken === undefined ? { kind: "refused", reason: "no_token" } : { kind: "token", refreshToken };
    },
    async revoke(refreshToken) {
      const answer = await post(urls.revoke, { token: refreshToken, token_type_hint: "refresh_token" });
      if (answer === null) return "later";
      if (answer.status === 200) return "done";
      return appleTokenErrorSchema.safeParse(answer.body).data?.error === "invalid_client" ? "key_refused" : "later";
    },
  };
}

/** Apple's token service and the box its tokens are locked in, made from the settings (the api keeps tokens, the worker
 *  gives them back): null while the four Apple sign-in settings are unset. The key file is read and checked here, at
 *  boot: a missing or wrong one stops the start. */
export function appleTokensFrom(
  config: {
    APPLE_SIGN_IN_CLIENT_ID: string;
    APPLE_SIGN_IN_KEY_FILE?: string | undefined;
    APPLE_SIGN_IN_KEY_ID?: string | undefined;
    APPLE_SIGN_IN_TEAM_ID?: string | undefined;
    APPLE_SIGN_IN_TOKENS_KEY?: string | undefined;
  },
  now: () => number,
): { tokens: AppleTokenService; box: AppleTokenBox } | null {
  const { APPLE_SIGN_IN_KEY_FILE: path, APPLE_SIGN_IN_KEY_ID: keyId, APPLE_SIGN_IN_TEAM_ID: teamId, APPLE_SIGN_IN_TOKENS_KEY: boxKey } = config;
  if (path === undefined || keyId === undefined || teamId === undefined || boxKey === undefined) return null;
  return {
    tokens: createAppleTokenService({ clientId: config.APPLE_SIGN_IN_CLIENT_ID, key: readAppleSignInKey({ path, keyId, teamId }), now }),
    box: createAppleTokenBox(boxKey),
  };
}
