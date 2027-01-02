// P2.1 — auth service: the audited backend-auth semantics (R3.7), re-expressed
// on Postgres-backed rotating refresh tokens (v1 §6.1, Part 4 §3.1):
//   · bcrypt cost 10 (GAP-1 DECISIONS 2026-07-11: bcrypt-only this task)
//   · timing-equalizer dummy-hash on unknown emails (authController.js:16-18)
//   · "Invalid email or password" NEVER distinguishes no-user / wrong-password
//   · one-time tokens stored as SHA-256 only
//   · refresh reuse kills the whole family
import { createHmac, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { hash as argon2Hash, hashSync as argon2HashSync, verify as argon2Verify } from "@node-rs/argon2";
import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "postgres";
import {
  APPLE_PHONE_WORDS,
  EMAIL_CHANGE_WORDS,
  SIGNED_IN_ELSEWHERE,
  type SessionClient,
  type SignInAlertMethod,
} from "@app/shared";
import type { AppConfig } from "../../config.js";
import { maskedAddress } from "../../email/templates.js";
import { DPDP_RETENTION_MS } from "../../retention.js";
import * as codes from "./codes.js";
import type { CodePurpose, CodeSender } from "./codes.js";
import type { EmailSender } from "./email.js";
import { AccountBlockedError, AuthError } from "./errors.js";
import * as repo from "./repo.js";
import type { HashAlgo } from "./repo.js";
import { mintOpaqueToken, newFamilyId, sha256Hex, signAccessToken } from "./tokens.js";
import { deviceName } from "../signInAlerts/device.js";
import { learnBrowser as learnBrowserRow, type SignInSeen } from "../signInAlerts/repo.js";
import { signInAlertToken } from "../signInAlerts/link.js";
import type { AuthUser } from "./schemas.js";
import type { AppleTokenService } from "./apple.js";
import type { AppleTokenBox } from "./appleTokenBox.js";

export { AuthError } from "./errors.js";

// argon2id parameters — OWASP minimum (memory 19456 KiB, iterations 2,
// parallelism 1). `algorithm: 2` is Algorithm.Argon2id; the library exports it
// as a `const enum`, which cannot be imported as a value under isolatedModules
// (R2.1/TS2748), so the numeric member value is passed directly — the
// '$argon2id$' output format is asserted in the unit tests. Version defaults to
// v19 (0x13). `as const` keeps `algorithm` a literal `2` (a widened `number`
// would not satisfy the Algorithm parameter type).
const ARGON2ID_OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1, algorithm: 2 } as const;

/** Verifies bcrypt (legacy) AND argon2id hashes, produces argon2id, and signals
 *  the rehash-on-login upgrade (v1 §6.1). Injectable so the timing-equalizer
 *  path is unit-testable with a spy (a wall-clock assertion would be flaky). */
export interface PasswordHasher {
  /** The algorithm this hasher PRODUCES; written to users.hash_algo on create/rehash. */
  readonly algo: HashAlgo;
  hash(password: string): Promise<string>;
  /** Verify against a hash produced by EITHER algorithm, dispatched on the stored algo. */
  verify(password: string, hash: string, algo: HashAlgo): Promise<boolean>;
  /** True when a stored hash should be upgraded to `this.algo` on next login. */
  needsRehash(algo: HashAlgo | null): boolean;
}

export const argon2idHasher: PasswordHasher = {
  algo: "argon2id",
  hash: (password) => argon2Hash(password, ARGON2ID_OPTS),
  verify: (password, hash, algo) => {
    switch (algo) {
      // NB argon2Verify(hashed, password) — the hash is the FIRST argument,
      // opposite to bcrypt.compare(password, hash) (Part IV trap class).
      case "argon2id":
        return argon2Verify(hash, password);
      case "bcrypt":
        return bcrypt.compare(password, hash);
      default: {
        const _exhaustive: never = algo; // R2.4: exhaustive over HashAlgo
        return _exhaustive;
      }
    }
  },
  needsRehash: (algo) => algo !== "argon2id",
};

// Pre-computed argon2id hash equalizing login timing when the email doesn't
// exist — ported in spirit from authController.js:14-18 (deliberate fix:
// without it "no such account" returns faster than "wrong password", letting
// attackers enumerate registered emails). Exported so a unit test can assert it
// is argon2id. NOTE (DECISIONS): one dummy cannot equalize timing across a mixed
// bcrypt+argon2id population — a not-yet-upgraded bcrypt user's login times
// differently from an unknown-email attempt until they rehash. Self-healing.
export const DUMMY_HASH = argon2HashSync("timing-equalizer-not-a-real-password", ARGON2ID_OPTS);

// One-time token lifetimes, ported from authController.js:74 (24 h
// verification) and :211 (1 h reset).
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;

// The uniform credentials failure (R3.7: never distinguish which part failed).
const invalidCredentials = () => new AuthError(401, "invalid_credentials", "Invalid email or password");

export interface AuthDeps {
  sql: Sql;
  config: AppConfig;
  emailSender: EmailSender;
  hasher: PasswordHasher;
  log: FastifyBaseLogger;
}

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string; // raw opaque — cookie-bound by the route, never stored raw
}

/** A refreshed sign-in: its new tokens, whose it is, and whether it was made on a shared computer, whose cookies the
 *  browser forgets when it is closed. */
export interface RefreshedSession {
  tokens: SessionTokens;
  userId: string;
  sharedComputer: boolean;
}

/** How a sign-in is told apart for the new sign-in alert (Kd, 2026-12-06): the browser's own key from its cookie, or the
 *  phone app's own key from its key store (12f), and how it was made. Null from a phone app that sends no key (the app
 *  before 12f): it cannot be told apart, so each of its sign-ins is told. */
export interface SignInHow {
  browserKey: string | null;
  method: SignInAlertMethod;
}

/** A begun sign-in: its tokens, and the new sign-in alert it wrote, if any, which the route sends once it has answered. */
export interface IssuedSession {
  tokens: SessionTokens;
  alertId: string | null;
}

/** The browser, as the sign-in's transaction notes it: the alert's id is made here so its link is worked out from it. */
function seenFor(deps: AuthDeps, client: SessionClient, meta: RequestMeta, how: SignInHow): SignInSeen {
  const alertId = randomUUID();
  return {
    keyHash: client === "phone" ? (how.browserKey === null ? null : sha256Hex(how.browserKey)) : sha256Hex(how.browserKey ?? mintOpaqueToken()),
    client,
    method: how.method,
    device: deviceName(client, meta.userAgent),
    alertId,
    tokenHash: sha256Hex(signInAlertToken(deps.config, alertId)),
  };
}

const refreshExpiry = (deps: AuthDeps): Date => new Date(Date.now() + deps.config.REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

/** A new sign-in session on the account, begun only while it still holds `address`, the address the
 *  sign-in found it by (null for an account with none), and `link`, the Google or Apple link it is made
 *  by: null, with nothing written, once an Undo this change or a Change email has moved the address or
 *  dropped the link, and the caller looks again (item 19's data-integrity re-check, N1; 41k-iii, H1). */
async function issueSession(
  deps: AuthDeps,
  userId: string,
  address: string | null,
  meta: RequestMeta,
  client: SessionClient = "web",
  /** The sign-in page's "Shared computer" tick; a browser's only. */
  sharedComputer = false,
  /** A sign-in by code, Google or Apple, told apart for the new sign-in alert; null for the old password doors. */
  how: SignInHow | null = null,
  link: repo.SignInLink | null = null,
): Promise<IssuedSession | null> {
  const familyId = newFamilyId();
  const refreshToken = mintOpaqueToken();
  const row = {
    userId,
    address,
    link,
    familyId,
    tokenHash: sha256Hex(refreshToken),
    expiresAt: refreshExpiry(deps),
    ip: meta.ip,
    userAgent: meta.userAgent,
  };
  const seen = how === null ? null : seenFor(deps, client, meta, how);
  const begun =
    client === "phone"
      ? await repo.startPhoneSession(deps.sql, row, seen)
      : await repo.insertRefreshToken(deps.sql, { ...row, sharedComputer }, seen);
  return begun === null ? null : { tokens: { accessToken: signAccessToken(userId, deps.config, familyId), refreshToken }, alertId: begun.alertId };
}

async function toAuthUser(sql: Sql, row: repo.UserAuthRow): Promise<AuthUser> {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    emailVerified: await repo.isEmailVerified(sql, row.id),
    locale: row.locale,
    units: row.units,
  };
}

// ── register ────────────────────────────────────────────────────────────────

export async function register(
  deps: AuthDeps,
  input: { email: string; password: string; displayName: string },
): Promise<{ userId: string }> {
  // Nobody has proved this address, so a blocked person's reads as any address that is taken.
  const taken = () => new AuthError(400, "email_taken", "An account with this email already exists");
  if ((await repo.blockedSignIn(deps.sql, { email: input.email, link: null })) !== null) throw taken();
  const passwordHash = await deps.hasher.hash(input.password);
  const userId = await repo.createUser(deps.sql, {
    email: input.email,
    passwordHash,
    algo: deps.hasher.algo,
    displayName: input.displayName,
  });
  if (userId === null) {
    // Ported semantics (authController.js:65-70): register reveals duplicates.
    throw taken();
  }
  const rawToken = mintOpaqueToken();
  await repo.createOneTimeToken(deps.sql, {
    userId,
    purpose: "verify_email",
    tokenHash: sha256Hex(rawToken),
    expiresAt: new Date(Date.now() + VERIFY_TTL_MS),
  });
  // Don't fail registration if email fails — ported (authController.js:84-90).
  try {
    await deps.emailSender.sendVerificationEmail(input.email, input.displayName, rawToken);
  } catch (err) {
    // R2.5/R3.10: logged with event name + userId only — never token/address.
    deps.log.warn({ err, event: "email.verification.send_failed", userId }, "email send failed");
  }
  return { userId };
}

// ── login ───────────────────────────────────────────────────────────────────

export async function login(
  deps: AuthDeps,
  input: { email: string; password: string },
  meta: RequestMeta,
): Promise<{ user: AuthUser; tokens: SessionTokens }> {
  const user = await repo.findUserByEmail(deps.sql, input.email);
  if (user === null || user.passwordHash === null || user.hashAlgo === null || user.status !== "active") {
    // Timing equalizer: run a verify anyway so "no such account" (and
    // OAuth-only / deleted / algo-less accounts) takes as long as "wrong
    // password". The dummy is argon2id, so verify against this hasher's algo.
    await deps.hasher.verify(input.password, DUMMY_HASH, deps.hasher.algo);
    throw invalidCredentials();
  }
  const ok = await deps.hasher.verify(input.password, user.passwordHash, user.hashAlgo);
  if (!ok) throw invalidCredentials();
  if (user.blocked !== null) throw new AccountBlockedError(user.blocked);
  const checked = [user.passwordHash];
  // Transparent upgrade to argon2id (v1 §6.1). BEST-EFFORT: a rehash write
  // failure must NEVER fail an already-valid login — swallowed + logged, same
  // pattern as the email sends above (R2.5 exception, deliberate). Awaited so
  // the upgrade is durable before the session is returned (and observable).
  if (deps.hasher.needsRehash(user.hashAlgo)) {
    try {
      const rehashed = await deps.hasher.hash(input.password);
      const upgraded = await repo.replacePasswordHash(deps.sql, {
        userId: user.id,
        checkedHash: user.passwordHash,
        newHash: rehashed,
        algo: deps.hasher.algo,
      });
      if (upgraded) checked.push(rehashed);
    } catch (err) {
      deps.log.warn(
        { err, event: "auth.password_rehash_failed", userId: user.id },
        "password rehash on login failed",
      );
    }
  }
  // The session is written only if the password checked is still the account's: the
  // address's first proof may have ended it while it was being checked.
  const familyId = newFamilyId();
  const refreshToken = mintOpaqueToken();
  const started = await repo.insertRefreshTokenForPassword(deps.sql, {
    userId: user.id,
    checkedHashes: checked,
    familyId,
    tokenHash: sha256Hex(refreshToken),
    expiresAt: refreshExpiry(deps),
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  if (!started) throw invalidCredentials();
  return {
    user: await toAuthUser(deps.sql, user),
    tokens: { accessToken: signAccessToken(user.id, deps.config, familyId), refreshToken },
  };
}

// ── Google sign-in (google-login card; v1 §6.1) ─────────────────────────────

/** The outside companies an account can be signed in with, as auth_identities names them. */
export type OutsideSignIn = "google" | "apple";

/** An account that can't accept a Google or Apple sign-in: deleted, the only status besides
 *  active. The phone shows these words; the browser's callback redirects generically. */
const outsideUnavailable = (provider: OutsideSignIn) =>
  new AuthError(403, `${provider}_unavailable`, "This account was deleted, so it can’t sign in. Use a different account.");

/** An Apple answer with no address Apple vouches for can sign in only a person Apple already linked. */
const appleNoEmail = () => new AuthError(403, "apple_no_email", APPLE_PHONE_WORDS.apple_no_email);

/** Ported fallback (passport.js:55): Google display name, else "New User".
 *  display_name is NOT NULL (identity.ts:25). Bounded defensively. */
function oauthDisplayName(name: string | null): string {
  const trimmed = (name ?? "").trim();
  return trimmed.length > 0 ? trimmed.slice(0, 100) : "New User";
}

/** Record email-verified once (idempotent — skips if a verify_email marker
 *  already exists), using the derivation isEmailVerified() already reads
 *  (DECISIONS: no verified column). Google asserts the address; a proved
 *  sign-in code proves it. The first proof also ends any password and session
 *  set up before it (repo). Runs before the new session is issued. */
async function ensureEmailVerified(
  deps: AuthDeps,
  userId: string,
  email: string,
  link?: { provider: OutsideSignIn; subject: string },
): Promise<boolean> {
  return await repo.recordVerifiedEmail(deps.sql, userId, email, sha256Hex(mintOpaqueToken()), link);
}

/** An address an account moved off in the last 14 days starts no new account: whoever holds it is told
 *  where it went, partly hidden, and how to undo it (item 19's security pass, H1). They have just proved
 *  the address, so this tells a stranger nothing. */
async function refuseIfMovedOff(deps: AuthDeps, email: string): Promise<void> {
  const moved = await repo.liveMoveOff(deps.sql, email);
  if (moved !== null) throw new AuthError(409, "email_moved", EMAIL_CHANGE_WORDS.movedOff(maskedAddress(moved.newEmail)));
}

/** No new account for a blocked person's address, however it is spelled, or their Google or Apple account, whether their own
 *  account is still here or was deleted within the year (14e). Asked once the address or the link is proved, and only where
 *  no account was found. */
async function refuseIfBlocked(deps: AuthDeps, email: string, link: repo.SignInLink | null): Promise<void> {
  const reason = await repo.blockedSignIn(deps.sql, { email, link });
  if (reason !== null) throw new AccountBlockedError(reason);
}

/** The account found by the address just proved, where Kd has blocked it (14e): refused, but for an address the account never
 *  proved, which it gives up to the person who has. True: look the address up again. */
async function givenUpByBlocked(deps: AuthDeps, user: repo.UserAuthRow, email: string): Promise<boolean> {
  if (user.blocked === null) return false;
  if (await repo.releaseUnproved(deps.sql, user.id, email)) return true;
  throw new AccountBlockedError(user.blocked);
}

/** How many times a sign-in looks an address up while other requests move or take it. */
const ADDRESS_LOOKS = 3;

/** Google sign-in: log in the linked identity, else link Google to an existing
 *  same-email account (password untouched — passport.js:41-43), else create an
 *  OAuth-only user. Returns a session exactly like password login; a phone's is a phone's
 *  (one phone at a time), as a sign-in by code from the phone is. */
export async function googleSignIn(
  deps: AuthDeps,
  identity: { subject: string; email: string; name: string | null },
  meta: RequestMeta,
  client: SessionClient = "web",
  /** The sign-in page's "Shared computer" tick, carried through Google (routes.ts). */
  sharedComputer = false,
  /** The browser's own key from its cookie, or the phone app's own key; null from a phone app that sends none. */
  browserKey: string | null = null,
): Promise<{ user: AuthUser; tokens: SessionTokens; isNewAccount: boolean; alertId: string | null }> {
  return await outsideSignIn(deps, "google", identity, meta, client, sharedComputer, browserKey);
}

/** Sign in with Apple, on the iPhone (41k-i): as Google's, by the person's Apple id first. `identity.email` is the
 *  address Apple vouches for (apple.ts refuses one Apple has not confirmed) or null when Apple left it out, which signs
 *  in only a person Apple already linked. `name` is what Apple's box handed the app the first time, typed by the person:
 *  a new account's name, never anything else. */
export async function appleSignIn(
  deps: AuthDeps,
  identity: { subject: string; email: string | null },
  name: string | null,
  meta: RequestMeta,
  deviceKey: string | null,
): Promise<{ user: AuthUser; tokens: SessionTokens; isNewAccount: boolean; alertId: string | null }> {
  return await outsideSignIn(deps, "apple", { ...identity, name }, meta, "phone", false, deviceKey);
}

async function outsideSignIn(
  deps: AuthDeps,
  provider: OutsideSignIn,
  identity: { subject: string; email: string | null; name: string | null },
  meta: RequestMeta,
  client: SessionClient,
  sharedComputer: boolean,
  browserKey: string | null,
): Promise<{ user: AuthUser; tokens: SessionTokens; isNewAccount: boolean; alertId: string | null }> {
  const how: SignInHow = { browserKey, method: provider };
  const vouched = identity.email;
  const link = { provider, subject: identity.subject };
  // The account found is linked and signed in only if it still holds the address it was found by, under
  // its row's lock, and only while the link is still its own: a Change email or an Undo this change that
  // commits between the read and the write moves the address or drops the link, and the sign-in looks
  // again (item 19's data-integrity pass, H1, and re-check, N1; 41k-iii, H1). So does a create that lost
  // a race on the address or on the link.
  for (let look = 0; look < ADDRESS_LOOKS; look += 1) {
    // 1. Known identity → straight login.
    const linkedUserId = await repo.findUserIdByAuthIdentity(deps.sql, provider, identity.subject);
    if (linkedUserId !== null) {
      const user = await repo.findUserById(deps.sql, linkedUserId);
      if (user === null || user.status !== "active") throw outsideUnavailable(provider);
      if (user.blocked !== null) throw new AccountBlockedError(user.blocked);
      // A link saved before 12d's fix could lack its proof: the company still vouches for this
      // address, so it is proved now (once; a no-op when it already is).
      if (vouched !== null && user.email?.toLowerCase() === vouched.toLowerCase() && !(await ensureEmailVerified(deps, user.id, vouched))) continue;
      const issued = await issueSession(deps, user.id, user.email, meta, client, sharedComputer, how, link);
      if (issued === null) continue;
      return { user: await toAuthUser(deps.sql, user), tokens: issued.tokens, isNewAccount: false, alertId: issued.alertId };
    }
    // Linking or making an account takes an address the company vouches for.
    if (vouched === null) throw appleNoEmail();

    // 2. Existing account with this email → link the identity to it, then log in. A
    //    password stays only if the address was proved before it; one set on an
    //    address nobody had proved ends here (ensureEmailVerified).
    const byEmail = await repo.findUserByEmail(deps.sql, vouched);
    if (byEmail !== null) {
      if (byEmail.status !== "active") throw outsideUnavailable(provider);
      if (await givenUpByBlocked(deps, byEmail, vouched)) continue;
      if (!(await ensureEmailVerified(deps, byEmail.id, vouched, link))) continue;
      const issued = await issueSession(deps, byEmail.id, vouched, meta, client, sharedComputer, how, link);
      if (issued === null) continue;
      return { user: await toAuthUser(deps.sql, byEmail), tokens: issued.tokens, isNewAccount: false, alertId: issued.alertId };
    }

    // 3. Brand-new user from the company's profile.
    await refuseIfBlocked(deps, vouched, link);
    await refuseIfMovedOff(deps, vouched);
    const newUserId = await repo.createLinkedUser(deps.sql, {
      email: vouched,
      displayName: oauthDisplayName(identity.name),
      markerHash: sha256Hex(mintOpaqueToken()),
      link,
    });
    if (newUserId === null) continue;
    const created = await repo.findUserById(deps.sql, newUserId);
    if (created === null) throw new Error(`created ${provider} user could not be re-read`);
    const issued = await issueSession(deps, newUserId, vouched, meta, client, sharedComputer, how, link);
    if (issued === null) continue;
    return { user: await toAuthUser(deps.sql, created), tokens: issued.tokens, isNewAccount: true, alertId: issued.alertId };
  }
  throw outsideUnavailable(provider);
}

/** Keeps Apple's own token for this sign-in, locked, so that deleting the account tells Apple to forget KWAZO (Apple's
 *  rule; 41k-i). Run once the sign-in's reply has gone, so nobody waits on Apple, and never throws: Apple not answering,
 *  or a code Apple refuses, is logged as one word and the next sign-in keeps one. The newest token is always the one kept,
 *  so a grant the person gave Apple again is never left with an ended token (re-check, L5); the one it replaces is owed to
 *  Apple only when Apple's box asked the person afresh (`fresh`: it hands the name only then), a grant of its own. A token
 *  that arrives after its account was deleted, or its link dropped, is owed to Apple at once. */
export async function keepAppleToken(
  deps: Pick<AuthDeps, "sql" | "log">,
  apple: { tokens: AppleTokenService; box: AppleTokenBox } | null,
  input: { userId: string; subject: string; code: string; fresh: boolean; signedInAt: Date },
): Promise<void> {
  if (apple === null) {
    deps.log.warn({ event: "auth.apple.token_not_kept", reason: "no_key" }, "Apple's sign-in token is not kept: APPLE_SIGN_IN_KEY_FILE is missing");
    return;
  }
  try {
    const answer = await apple.tokens.exchange(input.code, input.subject);
    if (answer.kind === "refused") {
      deps.log.warn({ event: "auth.apple.token_not_kept", reason: answer.reason }, "Apple's sign-in token is not kept");
      return;
    }
    const kept = await repo.keepAppleToken(deps.sql, {
      userId: input.userId,
      subject: input.subject,
      sealed: apple.box.lock(answer.refreshToken),
      signedInAt: input.signedInAt,
      oweReplaced: input.fresh,
    });
    if (kept === "owed") deps.log.info({ event: "auth.apple.token_owed" }, "Apple's sign-in token arrived for an account or link that is gone: Apple is told to forget it");
  } catch {
    deps.log.warn({ event: "auth.apple.token_not_kept", reason: "store_failed" }, "Apple's sign-in token could not be kept");
  }
}

/** A sign-in the server refused after Apple's box had already said yes to KWAZO (a deleted account, no address for a new
 *  one, a blocked person with no Apple link of ours): the code is exchanged and its token owed to Apple at once, so KWAZO is not left in the person's Apple Account
 *  with nothing to give back (41k-i, round one L1). Never throws: the refusal is what the person is told. */
export async function forgetAppleCode(
  deps: Pick<AuthDeps, "sql" | "log">,
  apple: { tokens: AppleTokenService; box: AppleTokenBox } | null,
  input: { subject: string; code: string },
): Promise<void> {
  if (apple === null) return;
  try {
    // A blocked person's own Apple link stands, for when they are unblocked (14e): giving this code back would end it.
    const linkedId = await repo.findUserIdByAuthIdentity(deps.sql, "apple", input.subject);
    const linked = linkedId === null ? null : await repo.findUserById(deps.sql, linkedId);
    if (linked !== null && linked.blocked !== null) return;
    const answer = await apple.tokens.exchange(input.code, input.subject);
    if (answer.kind === "refused") {
      deps.log.warn({ event: "auth.apple.refused_code_not_given_back", reason: answer.reason }, "a refused Apple sign-in's code could not be exchanged");
      return;
    }
    await repo.oweAppleForget(deps.sql, apple.box.lock(answer.refreshToken));
  } catch {
    deps.log.warn({ event: "auth.apple.refused_code_not_given_back", reason: "store_failed" }, "a refused Apple sign-in's token could not be kept to give back");
  }
}


// ── sign-in by email code (Kd 2026-09-07) ───────────────────────────────────

/** The starting display name for an account made by proving an email: the
 *  part before the @, the person's own data rather than an invented one
 *  (RULINGS: no invented defaults). Onboarding v2's "about you" screen is
 *  where they set the real one. Bounded like the OAuth fallback. Exported for the
 *  roster's "Check this is them", where such a name is no evidence of who it is. */
export function displayNameFromEmail(email: string): string {
  const local = email.split("@")[0]?.trim() ?? "";
  return local.length > 0 ? local.slice(0, 100) : "New User";
}

const codeDeps = (deps: AuthDeps): codes.CodeDeps => ({ sql: deps.sql, config: deps.config, log: deps.log });

/** Ask for a sign-in code. Same answer whether or not the address has an
 *  account, and no account is created here. */
export async function requestSignInCode(
  deps: AuthDeps,
  email: string,
  robot: codes.RobotAnswer,
): Promise<codes.CodeSent> {
  return await codes.requestCode(codeDeps(deps), { email, purpose: "sign_in", robot }, (to, code) =>
    deps.emailSender.sendSignInCodeEmail(to, code),
  );
}

/** A proved code signs the address in — and creates the account first if the
 *  address is new. Returns a session exactly like password or Google login. */
export async function signInWithCode(
  deps: AuthDeps,
  input: { email: string; code: string; client?: "phone" | undefined; sharedComputer?: boolean | undefined; deviceKey?: string | undefined },
  meta: RequestMeta,
  /** The browser's own key from its cookie; the phone's own is `input.deviceKey`. */
  browserKey: string | null = null,
): Promise<{ user: AuthUser; tokens: SessionTokens; isNewAccount: boolean; alertId: string | null }> {
  await codes.redeemCode(codeDeps(deps), { email: input.email, purpose: "sign_in", code: input.code });

  // The account found by the address is signed in only if it still holds it under its row's lock:
  // one moved off it by Change email meanwhile is not, and the address is looked up again (item
  // 19's data-integrity pass, L2).
  for (let look = 0; look < ADDRESS_LOOKS; look += 1) {
    let user = await repo.findUserByEmail(deps.sql, input.email);
    let isNewAccount = false;
    if (user === null) {
      await refuseIfBlocked(deps, input.email, null);
      await refuseIfMovedOff(deps, input.email);
      const newUserId = await repo.createPasswordlessUser(deps.sql, {
        email: input.email,
        displayName: displayNameFromEmail(input.email),
      });
      // Lost a concurrent create race on the email → the other one is ours.
      if (newUserId === null) continue;
      user = await repo.findUserById(deps.sql, newUserId);
      isNewAccount = true;
    }
    if (user === null) continue;
    if (user.status !== "active") {
      // The person has just PROVED they hold the address, so telling them their
      // own account is mid-deletion reveals nothing to a stranger.
      throw new AuthError(
        403,
        "account_unavailable",
        "This account is being deleted. Use the link in the email we sent you to restore it, then try again.",
      );
    }
    if (await givenUpByBlocked(deps, user, input.email)) continue;
    if (!(await ensureEmailVerified(deps, user.id, input.email))) continue;
    const issued = await issueSession(deps, user.id, input.email, meta, input.client ?? "web", input.sharedComputer === true, {
      browserKey: input.client === "phone" ? (input.deviceKey ?? null) : browserKey,
      method: "code",
    });
    if (issued === null) continue;
    return { user: await toAuthUser(deps.sql, user), tokens: issued.tokens, isNewAccount, alertId: issued.alertId };
  }
  throw new Error("code sign-in found no account that kept the address");
}

// ── narrow code exports for the users module (R7.1) ─────────────────────────
// Deleting an account is confirmed with a code of its own purpose. The users
// module reaches the mechanism through these and never through the repo.

export async function requestEmailCode(
  deps: { sql: Sql; config: AppConfig; log: FastifyBaseLogger },
  input: { email: string; purpose: CodePurpose; boundTo?: string; robot?: codes.RobotAnswer },
  send: CodeSender,
): Promise<{ resendAfterSeconds: number; expiresInSeconds: number }> {
  // Apple's reviewers' code can come through the delete door, emailing nothing; `emailed` is left out, so no reply tells.
  const sent = await codes.requestCode(deps, input, send);
  return { resendAfterSeconds: sent.resendAfterSeconds, expiresInSeconds: sent.expiresInSeconds };
}

export async function redeemEmailCode(
  deps: { sql: Sql; config: AppConfig; log: FastifyBaseLogger },
  input: { email: string; purpose: CodePurpose; code: string; boundTo?: string },
): Promise<void> {
  await codes.redeemCode(deps, input);
}

export async function provedEmailCodeLately(
  deps: { sql: Sql; config: AppConfig; log: FastifyBaseLogger },
  input: { email: string; purpose: CodePurpose; code: string },
): Promise<boolean> {
  return await codes.provedLately(deps, input);
}

// ── change email (19c; RULINGS 2026-09-23, E) ─────────────────────────────────
// The users module asks for the code and moves the account through these, never through the repo.

/** Whether this account proved a change code for this address in the last `minutes`: a Confirm sent
 *  again after its answer was lost is told the move worked (item 19's data-integrity pass, H2). */
export async function movedHereLately(sql: Sql, input: { userId: string; email: string; minutes: number }): Promise<boolean> {
  return await repo.usedCodeSince(sql, { email: input.email, purpose: "change_email", userId: input.userId, minutes: input.minutes });
}

/** Whether an account, a deleted one in its undo days too, holds this address. */
export async function emailTaken(sql: Sql, email: string): Promise<boolean> {
  return await repo.emailTaken(sql, email);
}

/** The account moves to an address its holder has just proved. A name that was only the old
 *  address's first part becomes the new one's (the boards print it); the Google sign-in tied to
 *  the old address ends. */
export async function moveAccountEmail(
  sql: Sql,
  config: Pick<AppConfig, "JWT_SECRET">,
  input: { userId: string; from: string | null; to: string },
): Promise<repo.MovedEmail> {
  const id = randomUUID();
  return await repo.moveEmail(sql, {
    userId: input.userId,
    from: input.from,
    to: input.to,
    nameFrom: input.from === null ? null : displayNameFromEmail(input.from),
    nameTo: displayNameFromEmail(input.to),
    change: { id, tokenHash: sha256Hex(emailChangeUndoToken(config, id)) },
  });
}

/** A change's Undo link token: worked out from its id and the server's secret, so the note can be sent
 *  again with the same link while only the token's SHA-256 is stored. 64 hex characters. */
export function emailChangeUndoToken(config: Pick<AppConfig, "JWT_SECRET">, changeId: string): string {
  return createHmac("sha256", config.JWT_SECRET).update(`email-change-undo:${changeId}`).digest("hex");
}

/** What an Undo link's page shows. */
export async function readEmailChangeLink(sql: Sql, token: string): Promise<repo.EmailChangeLink> {
  return await repo.readEmailChange(sql, sha256Hex(token));
}

/** Undo the change an Undo link names (repo: one transaction). */
export async function undoEmailChangeLink(sql: Sql, token: string): Promise<repo.UndoneEmailChange> {
  return await repo.undoEmailChange(sql, sha256Hex(token));
}

/** Whether the sign-in session an access token was issued under is still live (an undo ends them all). */
export async function sessionStillLive(sql: Sql, userId: string, familyId: string | null): Promise<boolean> {
  return familyId !== null && (await repo.sessionLive(sql, userId, familyId));
}

/** Whether the sign-in an access token was issued under was made on a shared computer. */
export async function onSharedComputer(sql: Sql, userId: string, familyId: string | null): Promise<boolean> {
  return familyId !== null && (await repo.sessionOnSharedComputer(sql, userId, familyId));
}

/** The page says a person is using this shared computer's sign-in: its 30 minutes start again. Nothing for a
 *  sign-in not made on one. */
export async function sharedComputerInUse(sql: Sql, userId: string, familyId: string | null): Promise<void> {
  if (familyId !== null) await repo.markSharedComputerUsed(sql, userId, familyId);
}

// ── refresh (rotation + reuse detection) ────────────────────────────────────

const invalidRefresh = () => new AuthError(401, "invalid_refresh", "Invalid refresh token");

const signedInElsewhere = () => new AuthError(401, SIGNED_IN_ELSEWHERE.error, SIGNED_IN_ELSEWHERE.message);

/** The refusal of a sign-in ended for a reason its holder is told: a newer phone sign-in, or a block that still stands (14e).
 *  One that has been lifted since only ended the session: they sign in again. */
async function endedRefusal(deps: AuthDeps, userId: string, why: repo.EndedFor): Promise<AuthError> {
  if (why === "signed_in_elsewhere") return signedInElsewhere();
  const blocked = (await repo.findUserById(deps.sql, userId))?.blocked ?? null;
  return blocked === null ? invalidRefresh() : new AccountBlockedError(blocked, 401);
}

/** `from`: how the token arrived, the browser's cookie or the phone's request body. A
 *  token is taken only the way its own sign-in was made, so a phone's token never
 *  becomes a browser's cookies and a browser's never comes back in a reply. */
export async function refresh(
  deps: AuthDeps,
  rawRefreshToken: string,
  meta: RequestMeta,
  from: SessionClient = "web",
): Promise<RefreshedSession> {
  const tokenHash = sha256Hex(rawRefreshToken);
  const row = await repo.findRefreshTokenByHash(deps.sql, tokenHash);
  if (row === null || row.client !== from) throw invalidRefresh();
  // A newer phone sign-in ended this one: no theft, so nothing more to end, and the
  // phone is told why (spec Part 3 §10.5).
  if (row.revokedReason !== null) throw await endedRefusal(deps, row.userId, row.revokedReason);
  /** The phone's lost reply (repo.reissueAfterLostReply); null where it is not one. A token
   *  answered as often as a lost reply may be is refused, and nothing is ended. */
  const afterLostReply = async (): Promise<SessionTokens | null> => {
    if (row.client !== "phone") return null;
    const owner = await repo.findUserById(deps.sql, row.userId);
    if (owner === null || owner.status !== "active" || owner.blocked !== null) return null;
    const again = mintOpaqueToken();
    const reissued = await repo.reissueAfterLostReply(deps.sql, {
      oldId: row.id,
      userId: row.userId,
      familyId: row.familyId,
      newTokenHash: sha256Hex(again),
      expiresAt: refreshExpiry(deps),
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    if (reissued === "full") throw invalidRefresh();
    return reissued === "reissued"
      ? { accessToken: signAccessToken(row.userId, deps.config, row.familyId), refreshToken: again }
      : null;
  };
  const refreshed = (tokens: SessionTokens): RefreshedSession => ({ tokens, userId: row.userId, sharedComputer: row.sharedComputer });
  if (row.revokedAt !== null) {
    const tokens = await afterLostReply();
    if (tokens !== null) return refreshed(tokens);
    const ended = row.client === "phone" ? await repo.successorEndedFor(deps.sql, { tokenId: row.id, userId: row.userId }) : null;
    if (ended !== null) throw await endedRefusal(deps, row.userId, ended);
    // Reuse of a rotated-out/revoked member: the family is compromised —
    // kill it all (Part 4 §3.1).
    await repo.revokeFamily(deps.sql, row.userId, row.familyId);
    throw invalidRefresh();
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    throw invalidRefresh();
  }
  // A shared computer nobody has used for 30 minutes: the sign-in ends here, for good.
  if (row.unusedTooLong) {
    await repo.revokeFamily(deps.sql, row.userId, row.familyId);
    throw invalidRefresh();
  }
  const user = await repo.findUserById(deps.sql, row.userId);
  if (user === null || user.status !== "active") {
    throw invalidRefresh();
  }
  if (user.blocked !== null) throw new AccountBlockedError(user.blocked, 401);
  const refreshToken = mintOpaqueToken();
  try {
    await repo.rotateRefreshToken(deps.sql, {
      oldId: row.id,
      userId: row.userId,
      familyId: row.familyId,
      newTokenHash: sha256Hex(refreshToken),
      expiresAt: new Date(Date.now() + deps.config.REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
      ip: meta.ip,
      userAgent: meta.userAgent,
      client: row.client,
    });
  } catch (err) {
    if (err instanceof repo.RefreshRotationRaceError) {
      // The token was ended between the read above and the rotation. By a newer phone
      // sign-in or a block: say so, as above.
      const now = await repo.findRefreshTokenByHash(deps.sql, tokenHash);
      if (now !== null && now.revokedReason !== null) throw await endedRefusal(deps, row.userId, now.revokedReason);
      // The phone's own second try, sent while its first was still being answered.
      const tokens = await afterLostReply();
      if (tokens !== null) return refreshed(tokens);
      // A concurrent presentation of the same token beat us: that IS reuse —
      // kill the family, including the winner's freshly minted successor
      // (T3 2026-07-11; Part 4 §3.1 "reuse kills the family").
      await repo.revokeFamily(deps.sql, row.userId, row.familyId);
      throw invalidRefresh();
    }
    throw err;
  }
  return refreshed({ accessToken: signAccessToken(row.userId, deps.config, row.familyId), refreshToken });
}

// ── logout ──────────────────────────────────────────────────────────────────

/** Revokes the presented token's whole family (the login session). Unknown
 *  token → still succeeds: logout must be idempotent and never an oracle. `from` as
 *  in `refresh`: a token that came the other way ends nothing. */
export async function logout(
  deps: AuthDeps,
  rawRefreshToken: string | null,
  from: SessionClient = "web",
): Promise<void> {
  if (rawRefreshToken === null) return;
  const row = await repo.findRefreshTokenByHash(deps.sql, sha256Hex(rawRefreshToken));
  if (row !== null && row.client === from) await repo.revokeFamily(deps.sql, row.userId, row.familyId);
}

// ── email verification ──────────────────────────────────────────────────────

/** Ported: successful verification logs the user in (authController.js:129). */
export async function verifyEmail(
  deps: AuthDeps,
  rawToken: string,
  meta: RequestMeta,
): Promise<{ user: AuthUser; tokens: SessionTokens }> {
  const userId = await repo.consumeVerifyEmailToken(deps.sql, sha256Hex(rawToken));
  if (userId === null) {
    throw new AuthError(400, "invalid_token", "Invalid or expired verification token");
  }
  const user = await repo.findUserById(deps.sql, userId);
  const tokens = user === null || user.status !== "active" ? null : ((await issueSession(deps, userId, user.email, meta))?.tokens ?? null);
  if (user === null || tokens === null) {
    throw new AuthError(400, "invalid_token", "Invalid or expired verification token");
  }
  return { user: await toAuthUser(deps.sql, user), tokens };
}

// ── forgot / reset password ─────────────────────────────────────────────────

/** ALWAYS resolves to the same outcome — existence is never revealed
 *  (authController.js:200-204). The route sends one fixed 200 body. */
export async function forgotPassword(deps: AuthDeps, email: string): Promise<void> {
  const user = await repo.findUserByEmail(deps.sql, email);
  if (user === null || user.status !== "active" || user.blocked !== null) return;
  const rawToken = mintOpaqueToken();
  await repo.createOneTimeToken(deps.sql, {
    userId: user.id,
    purpose: "password_reset",
    tokenHash: sha256Hex(rawToken),
    expiresAt: new Date(Date.now() + RESET_TTL_MS),
  });
  try {
    await deps.emailSender.sendPasswordResetEmail(email, user.displayName, rawToken);
  } catch (err) {
    // Sender failure must not change the uniform response (no oracle) — but
    // it is logged (R2.5), with event name + userId only (R3.10).
    deps.log.warn({ err, event: "email.password_reset.send_failed", userId: user.id }, "email send failed");
  }
}

export async function resetPassword(
  deps: AuthDeps,
  input: { token: string; password: string },
): Promise<void> {
  const userId = await repo.consumeOneTimeToken(deps.sql, "password_reset", sha256Hex(input.token));
  if (userId === null) {
    throw new AuthError(400, "invalid_token", "Invalid or expired reset token");
  }
  await repo.setPasswordHash(deps.sql, userId, await deps.hasher.hash(input.password), deps.hasher.algo);
  // A reset means the credential may have been compromised: log out everywhere.
  await repo.revokeAllRefreshTokens(deps.sql, userId);
}

// ── change password (authenticated) ─────────────────────────────────────────

export async function changePassword(
  deps: AuthDeps,
  userId: string,
  input: { currentPassword: string; newPassword: string },
  meta: RequestMeta,
): Promise<SessionTokens> {
  const user = await repo.findUserById(deps.sql, userId);
  if (user === null || user.status !== "active") throw invalidCredentials();
  if (user.passwordHash === null || user.hashAlgo === null) {
    // Ported (authController.js:309-314): OAuth-only accounts have no password.
    throw new AuthError(400, "no_password", "Password change not available for this account");
  }
  const ok = await deps.hasher.verify(input.currentPassword, user.passwordHash, user.hashAlgo);
  if (!ok) throw new AuthError(401, "invalid_credentials", "Current password is incorrect");
  // Revoke every session, then hand the caller a fresh one — only if the password
  // checked is still the account's (the address's first proof may have ended it).
  const familyId = newFamilyId();
  const refreshToken = mintOpaqueToken();
  const changed = await repo.changePasswordIfUnchanged(deps.sql, {
    userId,
    checkedHash: user.passwordHash,
    newHash: await deps.hasher.hash(input.newPassword),
    algo: deps.hasher.algo,
    familyId,
    tokenHash: sha256Hex(refreshToken),
    expiresAt: refreshExpiry(deps),
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  if (!changed) throw new AuthError(401, "invalid_credentials", "Current password is incorrect");
  return { accessToken: signAccessToken(userId, deps.config, familyId), refreshToken };
}

// ── narrow service-interface exports for the users module (P2.2, R7.1) ──────
// Cross-module calls go through these — never through this module's repo or
// tables. one_time_tokens / refresh_tokens stay auth-owned.

/** Part 4 §5.2: the token lives exactly as long as the undo window, so it is
 *  read from src/retention.ts rather than restated here — see that file for
 *  why the number has exactly one home. */
const RESTORE_TTL_MS = DPDP_RETENTION_MS;

export async function isUserEmailVerified(sql: Sql, userId: string): Promise<boolean> {
  return await repo.isEmailVerified(sql, userId);
}

/** The active account's address, and whether THIS sign-in session may answer for it:
 *  the address is proved, and the session is still live and began after the first
 *  proof (Part 3 §10.2; see `recordVerifiedEmail`). Null when there is no such account
 *  or it has no address. */
export async function accountAddress(
  sql: Sql,
  userId: string,
  familyId: string | null,
): Promise<{ email: string; provedForSession: boolean } | null> {
  const user = await repo.findUserById(sql, userId);
  if (user === null || user.status !== "active" || user.email === null) return null;
  const provedForSession = familyId !== null && (await repo.sessionBegunAfterProof(sql, userId, familyId));
  return { email: user.email, provedForSession };
}

/** Mints + stores (hashed) a restore_account token; returns the raw token for
 *  the undo email. Supersedes any previous unused restore token (repo semantics). */
export async function issueRestoreToken(sql: Sql, userId: string): Promise<string> {
  const rawToken = mintOpaqueToken();
  await repo.createOneTimeToken(sql, {
    userId,
    purpose: "restore_account",
    tokenHash: sha256Hex(rawToken),
    expiresAt: new Date(Date.now() + RESTORE_TTL_MS),
  });
  return rawToken;
}

/** Atomic single-use consume; null = unknown/used/expired (uniformly). */
export async function consumeRestoreToken(sql: Sql, rawToken: string): Promise<string | null> {
  return await repo.consumeOneTimeToken(sql, "restore_account", sha256Hex(rawToken));
}

/** A browser, or the phone app with its own key (12f), already signed in, on its refresh, remembered as the account's,
 *  quietly (new sign-in alerts): one signed in before they were built, or before the phone kept a key, is never taken
 *  for a new one. */
/** `refreshToken`: the one the refresh has just given, so a sign-in ended since is never taken for live. */
export async function learnBrowser(sql: Sql, userId: string, browserKey: string, refreshToken: string): Promise<void> {
  await learnBrowserRow(sql, userId, sha256Hex(browserKey), sha256Hex(refreshToken));
}

/** "Log out everywhere" — Part 4 §5.2 Day 0: all refresh tokens revoked. */
export async function revokeAllSessions(sql: Sql, userId: string): Promise<void> {
  await repo.revokeAllRefreshTokens(sql, userId);
}

// ── me ──────────────────────────────────────────────────────────────────────

export async function getMe(deps: AuthDeps, userId: string): Promise<AuthUser> {
  const user = await repo.findUserById(deps.sql, userId);
  if (user === null || user.status !== "active") {
    throw new AuthError(401, "unauthorized", "authentication required");
  }
  return await toAuthUser(deps.sql, user);
}
