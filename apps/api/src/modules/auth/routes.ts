// P2.1 — auth routes (thin, R7.1). Route order per R3.3:
// rate limit (per-IP AND per-identifier, R3.7) → Zod parse → handler.
// A browser's tokens travel ONLY as httpOnly cookies (DECISIONS 2026-07-11). The phone
// app has no cookie: a sign-in that names itself `phone` is sent its tokens in the
// reply and sets no cookie (spec Part 3 §10.5). All limits/lifetimes are ported values,
// cited inline.
import "@fastify/cookie"; // module augmentation: reply.setCookie / req.cookies
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Sql } from "postgres";
import { z } from "zod";
import type { AppConfig } from "../../config.js";
import type { RedisLike } from "../../redis.js";
import type { EmailSender } from "./email.js";
import { refusalReason, type GooglePhoneVerifier, type GoogleVerifier } from "./google.js";
import { AppleRefused, AppleUnreachable, type AppleIdentity, type AppleTokenService, type AppleVerifier } from "./apple.js";
import type { AppleTokenBox } from "./appleTokenBox.js";
import { googleWordSecondsLeft, mintGoogleWord } from "./googleWord.js";
import { AccountBlockedError, AuthError, WrongGuessError } from "./errors.js";
import { createDualRateLimit } from "./rateLimit.js";
import { createCodeDoor } from "./codeDoor.js";
import type { RobotCheck } from "../orgs/gymPage/robotCheck.js";
import {
  APPLE_PHONE_WORDS,
  KNOWN_BROWSER_KEEP_DAYS,
  applePhoneSignInRequestSchema,
  confirmCodeCheckRequestSchema,
  googlePhoneSignInRequestSchema,
  googleRefusedRequestSchema,
  phoneRefreshRequestSchema,
  type ConfirmCodeSentResponse,
  type PhoneRefreshRequest,
} from "@app/shared";
import {
  changePasswordRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  sendCodeRequestSchema,
  verifyCodeRequestSchema,
  verifyEmailRequestSchema,
} from "./schemas.js";
import * as service from "./service.js";
import { argon2idHasher } from "./service.js";
import { createLogOnlyEmailSender } from "./email.js";
import { RobotCheckNeeded, type CodeSender } from "./codes.js";
import { checkConfirmCode, requestConfirmCode } from "./fresh.js";
// `cookieOptions` (GAP-2: sameSite 'none' + secure in production) lives in tokens.ts, so the
// session cookies and the trial mark are set by one rule (round one of 2c, L4).
import {
  ACCESS_COOKIE,
  BROWSER_COOKIE,
  OAUTH_STATE_COOKIE,
  REFRESH_COOKIE,
  cookieOptions,
  mintOpaqueToken,
  sha256Hex,
  untilClosedCookieOptions,
} from "./tokens.js";

// The long-lived refresh token travels ONLY to the auth endpoints, not on
// every API request (T3 2026-07-11; DECISIONS).
const REFRESH_PATH = "/v1/auth";

/** `sharedComputer`: a sign-in made with "Shared computer" ticked (Kd, 2026-12-04). Its cookies have no lifetime
 *  of their own, so closing the browser signs it out; the server's own 30 minutes hold either way. */
function setSessionCookies(
  reply: FastifyReply,
  config: AppConfig,
  tokens: service.SessionTokens,
  sharedComputer: boolean,
): void {
  if (sharedComputer) {
    reply.setCookie(ACCESS_COOKIE, tokens.accessToken, untilClosedCookieOptions(config, "/"));
    reply.setCookie(REFRESH_COOKIE, tokens.refreshToken, untilClosedCookieOptions(config, REFRESH_PATH));
    return;
  }
  reply.setCookie(ACCESS_COOKIE, tokens.accessToken, cookieOptions(config, config.ACCESS_TTL_MIN * 60, "/"));
  reply.setCookie(
    REFRESH_COOKIE,
    tokens.refreshToken,
    cookieOptions(config, config.REFRESH_TTL_DAYS * 24 * 60 * 60, REFRESH_PATH),
  );
}

/** The browser's own key (new sign-in alerts, Kd 2026-12-06): the one its cookie holds, or a new one for a browser that
 *  holds none, or one that is not ours. */
const BROWSER_KEY = /^[0-9a-f]{64}$/;
function browserKeyOf(req: FastifyRequest): string {
  const kept = req.cookies[BROWSER_COOKIE];
  return kept !== undefined && BROWSER_KEY.test(kept) ? kept : mintOpaqueToken();
}

/** Kept by the browser for another KNOWN_BROWSER_KEEP_DAYS from each sign-in and refresh, through sign-outs. */
function keepBrowserKey(reply: FastifyReply, config: AppConfig, key: string): void {
  reply.setCookie(BROWSER_COOKIE, key, cookieOptions(config, KNOWN_BROWSER_KEEP_DAYS * 24 * 60 * 60, REFRESH_PATH));
}

function clearSessionCookies(reply: FastifyReply, config: AppConfig): void {
  reply.setCookie(ACCESS_COOKIE, "", cookieOptions(config, 0, "/"));
  reply.setCookie(REFRESH_COOKIE, "", cookieOptions(config, 0, REFRESH_PATH));
}

// The OAuth `state` cookie. sameSite 'lax' (NOT the session cookies' 'none'):
// the Google→callback hop is a top-level GET navigation to our own API origin,
// where 'lax' IS sent — and 'lax' is the safer default for a CSRF nonce.
const OAUTH_STATE_PATH = "/v1/auth";
const OAUTH_STATE_TTL_S = 600;
function stateCookieOptions(config: AppConfig, maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: OAUTH_STATE_PATH,
    maxAge: maxAgeSeconds,
  };
}

const googleCallbackQuerySchema = z.object({
  code: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
});

/** The sign-in page's "Shared computer" tick, on its way to Google. Anything else is no tick. */
const googleStartQuerySchema = z.object({ sharedComputer: z.literal("1").optional() });
/** The tick rides on the state itself, which the callback must match to the state cookie, so it cannot be
 *  added or taken away on the way back. */
const SHARED_STATE_MARK = ".shared";

/** A BROWSER NEVER HOLDS A TOKEN A SCRIPT CAN READ (CLAUDE.md §4). A browser puts an
 *  `Origin` on every one of these POSTs and the phone app sends none, so the phone's
 *  way is refused to anything that carries one. true: refused, and answered. */
function refusedFromABrowser(req: FastifyRequest, reply: FastifyReply): boolean {
  if (req.headers.origin === undefined) return false;
  void reply.status(400).send({ error: "validation_error", message: "client: not_in_a_browser", requestId: req.id });
  return true;
}

/** The phone app's refresh token, and its own key (12f) if it sent one, from a body that
 *  names a token. null: the body names none (a browser sends nothing or an empty one), so
 *  the cookie is read. undefined: the body names one and was refused, and the reply is
 *  already sent. */
function phoneTokenIn(req: FastifyRequest, reply: FastifyReply): PhoneRefreshRequest | null | undefined {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || !("refreshToken" in body)) return null;
  if (refusedFromABrowser(req, reply)) return undefined;
  return parseBody(phoneRefreshRequestSchema, req, reply) ?? undefined;
}

function requestMeta(req: FastifyRequest): service.RequestMeta {
  return { ip: req.ip || null, userAgent: req.headers["user-agent"] ?? null };
}

/** Zod-parse a body; 400 with issue paths/codes only — never echo values (R3.10). */
function parseBody<T>(
  schema: z.ZodType<T>,
  req: FastifyRequest,
  reply: FastifyReply,
): T | null {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    void reply.status(400).send({
      error: "validation_error",
      message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.code}`).join("; "),
      requestId: req.id,
    });
    return null;
  }
  return parsed.data;
}

/** Best-effort identifier for the per-identifier limiter: the body's email
 *  (pre-validation, so extraction is defensive). null = no identifier — the
 *  per-IP bucket still applies regardless. */
function identifierFrom(req: FastifyRequest): string | null {
  const body: unknown = req.body;
  if (typeof body === "object" && body !== null && "email" in body && typeof body.email === "string") {
    return body.email.trim().toLowerCase().slice(0, 254);
  }
  return null;
}

export function registerAuthRoutes(
  app: FastifyInstance,
  deps: {
    sql: Sql;
    config: AppConfig;
    redis: RedisLike;
    emailSender?: EmailSender;
    // null = Google not configured; the routes redirect cleanly (google.ts).
    googleVerifier?: GoogleVerifier | null;
    /** The phone's Google sign-in; null = Google not configured, and the phone is told so. */
    googlePhoneVerifier?: GooglePhoneVerifier | null;
    /** Sign in with Apple on the iPhone (41k-i); null = not offered, and the phone is told so. */
    appleVerifier?: AppleVerifier | null;
    /** Apple's token for a sign-in, asked for and kept locked; null = no key, and none is kept (production refuses). */
    appleTokens?: { tokens: AppleTokenService; box: AppleTokenBox } | null;
    robotCheck: RobotCheck;
    /** Tests only: a hasher that can hold a password check open; unset is argon2id. */
    hasher?: service.PasswordHasher;
    /** The old password sign-in's doors, for tests and local walks only (below). */
    oldPasswordSignIn: boolean;
    /** How the "Confirm it's you" code reaches the person (fresh.ts). */
    confirmCodeSender: CodeSender;
    /** A new sign-in alert's first send, once the sign-in's reply has gone (signInAlerts/send.ts). Unset: the worker
     *  sends it, from a minute on. */
    signInAlertAfterReply?: (alertId: string) => Promise<void>;
  },
): void {
  // NEW SIGN-IN ALERTS (Kd, 2026-12-06): a sign-in on a browser or phone the account has never used writes its alert in
  // the sign-in's own transaction; the request emails it once its reply has gone.
  const alertWritten = new WeakMap<FastifyRequest, string>();
  const noteAlert = (req: FastifyRequest, alertId: string | null): void => {
    if (alertId !== null) alertWritten.set(req, alertId);
  };
  const sendAlertAfterReply = async (req: FastifyRequest): Promise<void> => {
    const alertId = alertWritten.get(req);
    if (alertId !== undefined && deps.signInAlertAfterReply !== undefined) await deps.signInAlertAfterReply(alertId);
  };
  const googleVerifier = deps.googleVerifier ?? null;
  const googlePhoneVerifier = deps.googlePhoneVerifier ?? null;
  const appleVerifier = deps.appleVerifier ?? null;
  const appleTokens = deps.appleTokens ?? null;
  const authDeps: service.AuthDeps = {
    sql: deps.sql,
    config: deps.config,
    emailSender: deps.emailSender ?? createLogOnlyEmailSender(app.log),
    hasher: deps.hasher ?? argon2idHasher,
    log: app.log,
  };

  // GOOGLE IN THE BROWSER (R3.7). A callback drives a token exchange with Google and maybe a user
  // INSERT. A whole gym signs in on one wi-fi (ROADMAP Stage 4 item 10), so the address
  // is charged only for what one person there could not do for free: an answer Google
  // refused. 60 of those in a minute and the address waits out that minute before
  // Google is asked again. A callback whose state is not ours is refused before any
  // work and costs nothing; starting a sign-in only redirects. Both stay under the
  // app-wide floor. A troublemaker at the address can hold Google back only while they
  // keep failing, and never for longer than a minute after.
  const GOOGLE_REFUSED_MAX = 60;
  const GOOGLE_REFUSED_WINDOW_S = 60;
  const googleRefusedKey = (req: FastifyRequest) => `rl:google_refused:ip:${req.ip}`;

  // ── sign-in by email code (Kd 2026-09-07) ─────────────────────────────────
  // The walls around the door (robot check, the address’s hour, the day’s ceiling, wrong guesses)
  // are shared with the website’s Delete your account page: codeDoor.ts.
  const door = createCodeDoor({ config: deps.config, redis: deps.redis, robotCheck: deps.robotCheck });

  app.post("/v1/auth/code/send", { preHandler: door.beforeSend }, async (req, reply) => {
    const input = parseBody(sendCodeRequestSchema, req, reply);
    if (input === null) return;
    let sent: Awaited<ReturnType<typeof service.requestSignInCode>>;
    try {
      sent = await service.requestSignInCode(authDeps, input.email, door.passedRobot(req) ? "passed" : "not_passed");
    } catch (err) {
      if (err instanceof RobotCheckNeeded) return door.askForRobot(req, reply);
      throw err;
    }
    // The day's ceiling counts emails: the reviewers' code is emailed to nobody (21c-i).
    if (sent.emailed) await door.countSent();
    // One fixed body for known AND unknown addresses, and for the reviewers' — asking never reveals
    // whether an account exists, or which address is theirs.
    return reply
      .status(200)
      .send({ message: "We emailed you a 6-digit code.", resendAfterSeconds: sent.resendAfterSeconds, expiresInSeconds: sent.expiresInSeconds });
  });

  app.post("/v1/auth/code/verify", { preHandler: [door.guessRoom], onResponse: sendAlertAfterReply }, async (req, reply) => {
    const input = parseBody(verifyCodeRequestSchema, req, reply);
    if (input === null) return;
    if (input.client === "phone" && refusedFromABrowser(req, reply)) return;
    const browserKey = input.client === "phone" ? null : browserKeyOf(req);
    let signedIn: Awaited<ReturnType<typeof service.signInWithCode>>;
    try {
      signedIn = await service.signInWithCode(authDeps, input, requestMeta(req), browserKey);
    } catch (err) {
      if (err instanceof WrongGuessError) await door.countWrongGuess(req);
      throw err;
    }
    const { user, tokens, isNewAccount } = signedIn;
    noteAlert(req, signedIn.alertId);
    if (input.client === "phone" || browserKey === null) {
      return reply.header("cache-control", "no-store").status(200).send({ user, isNewAccount, tokens });
    }
    const sharedComputer = input.sharedComputer === true;
    setSessionCookies(reply, deps.config, tokens, sharedComputer);
    keepBrowserKey(reply, deps.config, browserKey);
    return reply.status(200).send({ user, isNewAccount, sharedComputer });
  });

  /** A browser, or a phone with its own key, remembered as the account's on its refresh. The refresh has already
   *  rotated: a failure here must not lose its reply (a web sign-in has no lost-reply grace). */
  const learnQuietly = async (req: FastifyRequest, userId: string, key: string, refreshToken: string): Promise<void> => {
    try {
      await service.learnBrowser(deps.sql, userId, key, refreshToken);
    } catch (err) {
      req.log.warn({ event: "auth.known_browser.learn_failed", errName: err instanceof Error ? err.name : typeof err }, "a browser was not learned on its refresh");
    }
  };

  app.post("/v1/auth/refresh", async (req, reply) => {
    const phone = phoneTokenIn(req, reply);
    if (phone === undefined) return;
    if (phone !== null) {
      const { tokens, userId } = await service.refresh(authDeps, phone.refreshToken, requestMeta(req), "phone");
      // A phone signed in before it kept a key of its own (12f) is learned here, quietly, as a browser is below.
      if (phone.deviceKey !== undefined) await learnQuietly(req, userId, phone.deviceKey, tokens.refreshToken);
      return reply.header("cache-control", "no-store").status(200).send({ tokens });
    }
    const raw = req.cookies[REFRESH_COOKIE];
    if (raw === undefined || raw === "") {
      return reply.status(401).send({
        error: "invalid_refresh",
        message: "Invalid refresh token",
        requestId: req.id,
      });
    }
    let renewed: service.RefreshedSession;
    try {
      renewed = await service.refresh(authDeps, raw, requestMeta(req));
    } catch (err) {
      // A blocked person is told once on this browser (14e): with the cookies left, the sign-in page would say it again to
      // whoever opens it next at a shared computer.
      if (err instanceof AccountBlockedError) clearSessionCookies(reply, deps.config);
      throw err;
    }
    const { tokens, userId, sharedComputer } = renewed;
    setSessionCookies(reply, deps.config, tokens, sharedComputer);
    // A browser signed in already is this account's: one signed in before new sign-in alerts were built is learned here,
    // quietly, so its next sign-in is not taken for a new browser.
    const browserKey = browserKeyOf(req);
    await learnQuietly(req, userId, browserKey, tokens.refreshToken);
    keepBrowserKey(reply, deps.config, browserKey);
    return reply.status(204).send();
  });

  // ── a shared computer in use (Kd, 2026-12-04) ──────────────────────────────
  // The page says somebody is using it (a key, a click, the mouse), at most once a minute
  // (SHARED_COMPUTER_RULES.reportEverySeconds), and Stay signed in says so too: the sign-in's 30 minutes start
  // again. Nothing else moves them, so a page left open, reading in the background, still signs out. Only the
  // caller's own sign-in, never another's; a sign-in not made on a shared computer is left as it is. Ten a minute for one
  // person is far above what a page sends; a desk's staff share one internet address, hence the explicit ipMax.
  const stillHereLimit = createDualRateLimit({
    name: "auth_still_here",
    max: 10,
    ipMax: 600,
    windowMs: 60 * 1000,
    identifier: (req) => req.authUser?.id ?? null,
    redis: deps.redis,
  });
  app.post("/v1/auth/still-here", { preHandler: [app.authenticate, stillHereLimit] }, async (req, reply) => {
    const who = req.authUser;
    if (who === undefined) throw new Error("authenticate preHandler did not run");
    await service.sharedComputerInUse(deps.sql, who.id, who.familyId);
    return reply.status(204).send();
  });

  // ── confirm it's you (owner alerts, Kd 2026-12-04) ─────────────────────────
  // A code to the person's own address, typed by this sign-in, makes it fresh for FRESH_CODE_MINUTES: the box the
  // console opens before the business's Square account changes (fresh.ts). Signed in only, and the address is the
  // account's own, never one typed. The day's three unused codes are this purpose's own; a desk's staff share one
  // internet address, hence the explicit ipMax.
  const CONFIRM_HOUR_MS = 60 * 60 * 1000;
  const byPerson = (req: FastifyRequest): string | null => req.authUser?.id ?? null;
  const confirmSendLimit = createDualRateLimit({ name: "confirm_code_send", max: 10, ipMax: 300, windowMs: CONFIRM_HOUR_MS, identifier: byPerson, redis: deps.redis });
  const confirmCheckLimit = createDualRateLimit({ name: "confirm_code_check", max: 30, ipMax: 600, windowMs: CONFIRM_HOUR_MS, identifier: byPerson, redis: deps.redis });
  const confirmDeps = { sql: deps.sql, config: deps.config, log: app.log };

  app.post("/v1/auth/confirm-code", { preHandler: [app.authenticate, confirmSendLimit] }, async (req, reply) => {
    const who = req.authUser;
    if (who === undefined) throw new Error("authenticate preHandler did not run");
    const sent: ConfirmCodeSentResponse = await requestConfirmCode(confirmDeps, who.id, deps.confirmCodeSender);
    return reply.status(200).header("cache-control", "no-store").send(sent);
  });

  app.post("/v1/auth/confirm-code/check", { preHandler: [app.authenticate, confirmCheckLimit] }, async (req, reply) => {
    const input = parseBody(confirmCodeCheckRequestSchema, req, reply);
    if (input === null) return;
    const who = req.authUser;
    if (who === undefined) throw new Error("authenticate preHandler did not run");
    return reply.status(200).header("cache-control", "no-store").send(await checkConfirmCode(confirmDeps, who.id, who.familyId, input.code));
  });

  app.post("/v1/auth/logout", async (req, reply) => {
    const phone = phoneTokenIn(req, reply);
    if (phone === undefined) return;
    if (phone !== null) {
      await service.logout(authDeps, phone.refreshToken, "phone");
      return reply.status(200).send({ message: "Logged out successfully" });
    }
    await service.logout(authDeps, req.cookies[REFRESH_COOKIE] ?? null);
    clearSessionCookies(reply, deps.config);
    return reply.status(200).send({ message: "Logged out successfully" });
  });

  // ── the old password sign-in: tests and local walks only ────────────────
  // Closed on the real server (Kd, 2026-12-04; rulings/2026-12-04-old-password-sign-in.md):
  // businesses and members sign in with an emailed code or Google, and no account keeps a
  // password. The tests and the local walks' api still make their people with these doors,
  // so they exist only when `buildApp` is told `oldPasswordSignIn` (app.ts), which the real
  // server's entry never is. Without it each answers "not found".
  if (deps.oldPasswordSignIn) {
    // R3.7: strict per-route limits on register/login/forgot, per-IP AND
    // per-identifier. Numbers ported from rateLimiter.js:5-6 (20/hr auth) and
    // :17-18 (5/hr reset). Custom dual-bucket limiter — @fastify/rate-limit
    // cannot run after the global limiter (rateLimit.ts explains; PROVE-run fix).
    const HOUR_MS = 60 * 60 * 1000;
    const authLimit = createDualRateLimit({
      name: "auth",
      max: 20,
      windowMs: HOUR_MS,
      identifier: identifierFrom,
      redis: deps.redis,
    });
    const resetLimit = createDualRateLimit({
      name: "reset",
      max: 5,
      windowMs: HOUR_MS,
      identifier: identifierFrom,
      redis: deps.redis,
    });
    // Each call runs argon2 twice and ends every session: by account, as login's limit
    // counts by address, with a front desk's shared address well above it.
    const changePasswordLimit = createDualRateLimit({
      name: "change_password",
      max: 10,
      ipMax: 100,
      windowMs: HOUR_MS,
      identifier: (req) => req.authUser?.id ?? null,
      redis: deps.redis,
    });

    app.post("/v1/auth/register", { preHandler: [authLimit] }, async (req, reply) => {
      const input = parseBody(registerRequestSchema, req, reply);
      if (input === null) return;
      const { userId } = await service.register(authDeps, input);
      return reply.status(201).send({
        userId,
        message: "Registration successful! Please check your email to verify your account.",
      });
    });

    app.post("/v1/auth/login", { preHandler: [authLimit] }, async (req, reply) => {
      const input = parseBody(loginRequestSchema, req, reply);
      if (input === null) return;
      const { user, tokens } = await service.login(authDeps, input, requestMeta(req));
      setSessionCookies(reply, deps.config, tokens, false);
      return reply.status(200).send({ user });
    });

    app.post("/v1/auth/verify-email", { preHandler: [authLimit] }, async (req, reply) => {
      const input = parseBody(verifyEmailRequestSchema, req, reply);
      if (input === null) return;
      const { user, tokens } = await service.verifyEmail(authDeps, input.token, requestMeta(req));
      setSessionCookies(reply, deps.config, tokens, false);
      return reply.status(200).send({ user });
    });

    app.post("/v1/auth/forgot-password", { preHandler: [resetLimit] }, async (req, reply) => {
      const input = parseBody(forgotPasswordRequestSchema, req, reply);
      if (input === null) return;
      await service.forgotPassword(authDeps, input.email);
      // One fixed body for known AND unknown emails (authController.js:200-223).
      return reply.status(200).send({
        message: "If an account exists with this email, a reset link has been sent.",
      });
    });

    app.post("/v1/auth/reset-password", { preHandler: [resetLimit] }, async (req, reply) => {
      const input = parseBody(resetPasswordRequestSchema, req, reply);
      if (input === null) return;
      await service.resetPassword(authDeps, input);
      return reply.status(200).send({
        message: "Password reset successful. You can now log in.",
      });
    });

    app.post(
      "/v1/auth/change-password",
      { preHandler: [app.authenticate, changePasswordLimit] },
      async (req, reply) => {
        const input = parseBody(changePasswordRequestSchema, req, reply);
        if (input === null) return;
        const userId = req.authUser?.id;
        if (userId === undefined) throw new Error("authenticate preHandler did not run");
        const tokens = await service.changePassword(authDeps, userId, input, requestMeta(req));
        setSessionCookies(reply, deps.config, tokens, false);
        return reply.status(200).send({ message: "Password changed successfully" });
      },
    );
  }

  app.get("/v1/auth/me", { preHandler: [app.authenticate] }, async (req, reply) => {
    const who = req.authUser;
    if (who === undefined) throw new Error("authenticate preHandler did not run");
    const user = await service.getMe(authDeps, who.id);
    const sharedComputer = await service.onSharedComputer(deps.sql, who.id, who.familyId);
    return reply.status(200).send({ user, sharedComputer });
  });

  // ── Google OAuth (google-login card; v1 §6.1) ─────────────────────────────
  // Tokens NEVER travel in the URL and NEVER touch localStorage — the callback
  // sets the same httpOnly cookies as password login (R3.7/R3.10; the old
  // #token= fragment flow is deliberately not ported).
  const loginRedirect = (reply: FastifyReply, errorCode: string) =>
    reply.redirect(`${deps.config.WEB_ORIGIN}/login?error=${errorCode}`);

  // Step 1: send the browser to Google (with a CSRF `state` cookie).
  app.get("/v1/auth/google", async (req, reply) => {
    if (googleVerifier === null) return loginRedirect(reply, "google_not_configured");
    const shared = googleStartQuerySchema.safeParse(req.query).data?.sharedComputer === "1";
    const state = `${mintOpaqueToken()}${shared ? SHARED_STATE_MARK : ""}`;
    reply.setCookie(OAUTH_STATE_COOKIE, state, stateCookieOptions(deps.config, OAUTH_STATE_TTL_S));
    return reply.redirect(googleVerifier.authUrl(state));
  });

  const GOOGLE_REFUSED_WHY_S = 120;
  const googleRefusedWhyKey = (why: string) => `google_refused_why:${sha256Hex(why)}`;
  app.post("/v1/auth/google/refused", async (req, reply) => {
    const input = parseBody(googleRefusedRequestSchema, req, reply);
    if (input === null) return;
    const message = await deps.redis.get(googleRefusedWhyKey(input.why));
    if (message === null) return reply.status(404).send({ error: "not_found", message: "Sign-in failed. Please try again.", requestId: req.id });
    await deps.redis.del(googleRefusedWhyKey(input.why));
    return reply.header("cache-control", "no-store").status(200).send({ message });
  });

  // Step 2: Google redirects back with `code` + `state`.
  app.get("/v1/auth/google/callback", { onResponse: sendAlertAfterReply }, async (req, reply) => {
    if (googleVerifier === null) return loginRedirect(reply, "google_not_configured");
    const parsed = googleCallbackQuerySchema.safeParse(req.query);
    const cookieState = req.cookies[OAUTH_STATE_COOKIE];
    // Single-use state: clear it regardless of outcome.
    reply.clearCookie(OAUTH_STATE_COOKIE, { path: OAUTH_STATE_PATH });
    if (!parsed.success) return loginRedirect(reply, "google_failed");
    const { code, state } = parsed.data;
    if (
      code === undefined ||
      state === undefined ||
      cookieState === undefined ||
      cookieState === "" ||
      state !== cookieState
    ) {
      return loginRedirect(reply, "google_failed");
    }
    if (Number((await deps.redis.get(googleRefusedKey(req))) ?? "0") >= GOOGLE_REFUSED_MAX) {
      return loginRedirect(reply, "google_busy");
    }
    const sharedComputer = state.endsWith(SHARED_STATE_MARK);
    const browserKey = browserKeyOf(req);
    let tokens: service.SessionTokens;
    try {
      const identity = await googleVerifier.exchange(code);
      const signedIn = await service.googleSignIn(authDeps, identity, requestMeta(req), "web", sharedComputer, browserKey);
      tokens = signedIn.tokens;
      noteAlert(req, signedIn.alertId);
    } catch (err) {
      // Exchange failure / unavailable account → clean login redirect, never a
      // 500 or a leaked reason (R8.1). R3.10: log a SAFE summary, never the raw
      // error — a gaxios failure carries client_secret + the auth code on
      // .config, which pino's redact paths do not cover (T3 finding).
      app.log.warn({ event: "auth.google.callback_failed", reason: refusalReason(err) }, "google sign-in failed");
      // Google said yes and the person is blocked (14e): the sign-in page asks once, with a word only this answer has, and is
      // told why. The internet address is not charged for it.
      if (err instanceof AccountBlockedError) {
        const why = mintOpaqueToken();
        if (await deps.redis.setex(googleRefusedWhyKey(why), GOOGLE_REFUSED_WHY_S, err.message)) return loginRedirect(reply, `${err.code}&why=${why}`);
        return loginRedirect(reply, "google_failed");
      }
      await deps.redis.incrWithTtl(googleRefusedKey(req), GOOGLE_REFUSED_WINDOW_S);
      return loginRedirect(reply, "google_failed");
    }
    setSessionCookies(reply, deps.config, tokens, sharedComputer);
    keepBrowserKey(reply, deps.config, browserKey);
    return reply.redirect(`${deps.config.WEB_ORIGIN}/auth/google/success`);
  });

  // ── Google on the phone (ROADMAP Stage 5 item 12d) ────────────────────────
  // The phone asks here for a one-time word, asks Google with it (Credential Manager), and
  // sends back Google's signed answer, which carries the word. The server keeps nothing
  // when it hands a word out (googleWord.ts); a word is marked used in Redis when an
  // answer brings it back, so a copied answer signs nobody in again. NO PER-ADDRESS GATE
  // HERE, unlike the browser's callback, which asks Google: every check on this road is
  // local (Google's keys are cached by the SDK), so a refusal costs nothing, and a gate
  // would only let one person on a gym's wi-fi keep Google off for everybody there (the
  // security pass on item 12, H5). The app-wide floor still bounds an address.
  const googleWordUsedKey = (word: string) => `google_word_used:${sha256Hex(word)}`;
  const GOOGLE_PHONE_WORDS = {
    google_not_configured: "Google sign-in isn’t available. Sign in with your email.",
    google_down: "Google sign-in isn’t working right now. Try again, or sign in with your email.",
    google_failed: "Google sign-in didn’t work. Try again, or sign in with your email.",
  } as const;
  const googlePhoneRefusal = (req: FastifyRequest, reply: FastifyReply, status: number, error: keyof typeof GOOGLE_PHONE_WORDS) =>
    reply.status(status).send({ error, message: GOOGLE_PHONE_WORDS[error], requestId: req.id });

  app.post("/v1/auth/google/phone/start", async (req, reply) => {
    if (refusedFromABrowser(req, reply)) return;
    if (googlePhoneVerifier === null) return googlePhoneRefusal(req, reply, 503, "google_not_configured");
    const nonce = mintGoogleWord(deps.config.JWT_SECRET, Date.now());
    return reply.header("cache-control", "no-store").status(200).send({ nonce, clientId: googlePhoneVerifier.clientId });
  });

  app.post("/v1/auth/google/phone", { onResponse: sendAlertAfterReply }, async (req, reply) => {
    if (refusedFromABrowser(req, reply)) return;
    const input = parseBody(googlePhoneSignInRequestSchema, req, reply);
    if (input === null) return;
    if (googlePhoneVerifier === null) return googlePhoneRefusal(req, reply, 503, "google_not_configured");
    const refused = (reason: string) => {
      app.log.warn({ event: "auth.google.phone_refused", reason }, "google phone sign-in refused");
      return googlePhoneRefusal(req, reply, 401, "google_failed");
    };
    let identity: Awaited<ReturnType<GooglePhoneVerifier["verify"]>>;
    try {
      identity = await googlePhoneVerifier.verify(input.idToken);
    } catch (err) {
      return refused(refusalReason(err));
    }
    // Only once the answer is Google's: a junk body marks nobody's word.
    const left = googleWordSecondsLeft(deps.config.JWT_SECRET, identity.nonce, Date.now());
    if (left === null) return refused("word_not_ours");
    // The first answer to bring the word back marks it, for the minutes it has left.
    const uses = await deps.redis.incrWithTtl(googleWordUsedKey(identity.nonce), left);
    if (uses === null) return googlePhoneRefusal(req, reply, 503, "google_down");
    if (uses !== 1) return refused("word_used");
    const { user, tokens, isNewAccount, alertId } = await service.googleSignIn(authDeps, identity, requestMeta(req), "phone", false, input.deviceKey ?? null);
    noteAlert(req, alertId);
    return reply.header("cache-control", "no-store").status(200).send({ user, isNewAccount, tokens });
  });

  // ── Apple on the iPhone (ROADMAP Stage 5 41k-i) ─────────────────────────────
  // Google's road, with Apple's box: a one-time word signed for Apple's door alone (googleWord.ts), Apple's signed answer
  // checked here against Apple's own keys (apple.ts) and the word marked used in Redis, so a copied answer signs nobody
  // in again. Once the reply has gone, the sign-in's own token is asked of Apple and kept, locked, so that deleting the
  // account can tell Apple to forget KWAZO: nobody waits on Apple, and it never fails the sign-in (re-check, L5). No
  // per-address gate, for Google's reason.
  const appleCodeOf = new WeakMap<FastifyRequest, { userId: string; subject: string; code: string; fresh: boolean; signedInAt: Date }>();
  const keepAppleTokenAfterReply = async (req: FastifyRequest): Promise<void> => {
    const owed = appleCodeOf.get(req);
    if (owed !== undefined) await service.keepAppleToken(authDeps, appleTokens, owed);
  };
  const appleWordUsedKey = (word: string) => `apple_word_used:${sha256Hex(word)}`;
  const applePhoneRefusal = (req: FastifyRequest, reply: FastifyReply, status: number, error: keyof typeof APPLE_PHONE_WORDS) =>
    reply.status(status).send({ error, message: APPLE_PHONE_WORDS[error], requestId: req.id });

  app.post("/v1/auth/apple/phone/start", async (req, reply) => {
    if (refusedFromABrowser(req, reply)) return;
    if (appleVerifier === null) return applePhoneRefusal(req, reply, 503, "apple_not_configured");
    const nonce = mintGoogleWord(deps.config.JWT_SECRET, Date.now(), "apple");
    return reply.header("cache-control", "no-store").status(200).send({ nonce });
  });

  app.post("/v1/auth/apple/phone", { onResponse: [sendAlertAfterReply, keepAppleTokenAfterReply] }, async (req, reply) => {
    if (refusedFromABrowser(req, reply)) return;
    const input = parseBody(applePhoneSignInRequestSchema, req, reply);
    if (input === null) return;
    if (appleVerifier === null) return applePhoneRefusal(req, reply, 503, "apple_not_configured");
    const refused = (reason: string) => {
      app.log.warn({ event: "auth.apple.phone_refused", reason }, "apple phone sign-in refused");
      return applePhoneRefusal(req, reply, 401, "apple_failed");
    };
    let identity: AppleIdentity;
    try {
      identity = await appleVerifier.verify(input.identityToken);
    } catch (err) {
      if (err instanceof AppleUnreachable) return applePhoneRefusal(req, reply, 503, "apple_down");
      return refused(err instanceof AppleRefused ? err.reason : "other");
    }
    // Only once the answer is Apple's: a junk body marks nobody's word.
    const left = googleWordSecondsLeft(deps.config.JWT_SECRET, identity.nonce, Date.now(), "apple");
    if (left === null) return refused("word_not_ours");
    const uses = await deps.redis.incrWithTtl(appleWordUsedKey(identity.nonce), left);
    if (uses === null) return applePhoneRefusal(req, reply, 503, "apple_down");
    if (uses !== 1) return refused("word_used");
    const name = [input.givenName, input.familyName].filter((part): part is string => part !== undefined && part !== "").join(" ");
    let signedIn: Awaited<ReturnType<typeof service.appleSignIn>>;
    try {
      signedIn = await service.appleSignIn(authDeps, identity, name === "" ? null : name, requestMeta(req), input.deviceKey ?? null);
    } catch (err) {
      // Apple's box has said yes to KWAZO already: its code is given back before the refusal is (round one, L1).
      if (err instanceof AuthError && input.authorizationCode !== undefined) {
        await service.forgetAppleCode(authDeps, appleTokens, { subject: identity.subject, code: input.authorizationCode });
      }
      throw err;
    }
    const { user, tokens, isNewAccount, alertId } = signedIn;
    if (input.authorizationCode !== undefined) {
      // Apple's box hands a name only when it asked the person afresh: a new grant, whose replaced token is owed.
      const fresh = input.givenName !== undefined || input.familyName !== undefined;
      appleCodeOf.set(req, { userId: user.id, subject: identity.subject, code: input.authorizationCode, fresh, signedInAt: new Date() });
    }
    noteAlert(req, alertId);
    return reply.header("cache-control", "no-store").status(200).send({ user, isNewAccount, tokens });
  });
}
