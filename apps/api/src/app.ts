// Fastify app factory (P0.4). Route order doctrine (R3.3) applies per-module
// from P2.1 on; here only platform concerns: logging, CORS, rate limit,
// error mapping, /health.
import { REQUEST_TIMEOUT_MS } from "./requestTimeout.js";
import { registerListLimit, TooManyItemsError } from "./listLimit.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify, { LogController, type FastifyError, type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import sensible from "@fastify/sensible";
import * as Sentry from "@sentry/node";
import postgres from "postgres";
import { createAnalytics, type Analytics } from "./analytics.js";
import { createResendTransport, type EmailTransport } from "./email/resend.js";
import { createDevEmailSender, createResendEmailSender, type EmailSender } from "./modules/auth/email.js";
import { fromOurWebsite } from "./modules/auth/fromOurWebsite.js";
import { accessClaimsOf, registerAuthenticate } from "./modules/auth/plugin.js";
import { AuthError, type PasswordHasher } from "./modules/auth/service.js";
import { registerAuthRoutes } from "./modules/auth/routes.js";
import type { CodeSender } from "./modules/auth/codes.js";
import { confirmCodeSenderFor } from "./modules/auth/fresh.js";
import { registerOwnerAlertRoutes } from "./modules/orgs/ownerAlerts/routes.js";
import { alertsWrittenBy, withAlertList } from "./modules/orgs/ownerAlerts/scope.js";
import { alertsAfterReply } from "./modules/orgs/ownerAlerts/send.js";
import { registerSignInAlertRoutes } from "./modules/signInAlerts/routes.js";
import { alertAfterReply } from "./modules/signInAlerts/send.js";
import { createGooglePhoneVerifier, createGoogleVerifier, type GooglePhoneVerifier, type GoogleVerifier } from "./modules/auth/google.js";
import { appleTokensFrom, createAppleVerifier, type AppleTokenService, type AppleVerifier } from "./modules/auth/apple.js";
import type { AppleTokenBox } from "./modules/auth/appleTokenBox.js";
import { registerWorkoutRoutes } from "./modules/workouts/routes.js";
import {
  createDevUsersEmailSender,
  createResendUsersEmailSender,
  type UsersEmailSender,
} from "./modules/users/email.js";
import { changeEmailSenderFor, type ChangeEmailSender } from "./modules/users/changeEmailSender.js";
import { OnboardingIncompleteError, UsersError } from "./modules/users/service.js";
import { createDevCoOwnerEmailSender, createResendCoOwnerEmailSender, type CoOwnerEmailSender } from "./modules/orgs/coOwners/email.js";
import { createDevAgreementEmailSender, createResendAgreementEmailSender, type AgreementEmailSender } from "./modules/orgs/agreement/email.js";
import { createDevCancelEmailSender, createResendCancelEmailSender, type CancelEmailSender } from "./modules/orgs/myMembership/cancelEmail.js";
import { emailBoughtCopy } from "./modules/orgs/agreement/service.js";
import { registerUserRoutes } from "./modules/users/routes.js";
import { registerPrivacyRoutes } from "./modules/privacy/routes.js";
import { registerPushRoutes } from "./modules/push/routes.js";
import { registerReminderRoutes } from "./modules/reminders/routes.js";
import { registerExerciseRoutes } from "./modules/exercises/routes.js";
import { createDiskMediaStore, MEDIA_FOLDER, type LibraryMediaStore } from "./modules/library/media.js";
import { withVoices } from "./modules/library/voice.js";
import { registerLibraryRoutes } from "./modules/library/routes.js";
import { registerTrainingRoutes } from "./modules/training/routes.js";
import { registerGamificationRoutes } from "./modules/gamification/routes.js";
import { registerGoalRoutes } from "./modules/goals/routes.js";
import { GoalsError } from "./modules/goals/service.js";
import { registerEntitlementRoutes } from "./modules/entitlements/routes.js";
import { registerAdminRoutes } from "./modules/admin/routes.js";
import { createDevTakeDownEmailSender, createResendTakeDownEmailSender, type TakeDownEmailSender } from "./modules/admin/websites.js";
import { registerAppMinutesRoutes } from "./modules/appMinutes/routes.js";
import { registerStepsRoutes } from "./modules/steps/routes.js";
import { registerAppWorkoutRoutes } from "./modules/appWorkouts/routes.js";
import { createIoRedis, createMemoryRedis, type RedisLike } from "./redis.js";
import type { AppConfig } from "./config.js";
import { registerNutritionRoutes, type NutritionRouteOverrides } from "./modules/nutrition/routes.js";
import { NutritionError } from "./modules/nutrition/service.js";
import { registerGeoRoutes, type GeoRouteOverrides } from "./modules/geo/routes.js";
import { GeoError } from "./modules/geo/errors.js";
import { registerOrgRoutes, type OrgRouteOverrides } from "./modules/orgs/routes.js";
import { inviteSettings } from "./modules/orgs/invites/settings.js";
import { registerUnsubscribeRoutes } from "./modules/orgs/invites/unsubscribe.js";
import { checkinDeskLimitKey, registerCheckinRoutes } from "./modules/orgs/checkin/routes.js";
import { createRobotCheck, type RobotCheck } from "./modules/orgs/gymPage/robotCheck.js";
import { createDiskPhotoStore, type PhotoStore } from "./modules/orgs/gymPage/photoStore.js";
import type { PhotoCheck } from "./modules/orgs/photoCheck/check.js";
import { createPhotoCheck } from "./modules/orgs/photoCheck/openai.adapter.js";
import { registerResendWebhookRoutes } from "./modules/webhooks/resendRoutes.js";
import type { PaddleApi } from "./modules/billing/paddle.js";
import type { RazorpayApi } from "./modules/billing/razorpay.js";
import { registerBillingRoutes } from "./modules/billing/routes.js";
import { paddleSettings, razorpaySettings } from "./modules/billing/settings.js";
import { createRevenueCatApi, type RevenueCatApi } from "./modules/storePlans/revenuecat.js";
import { registerStorePlanRoutes } from "./modules/storePlans/routes.js";
import { registerSubscriptionRoutes } from "./modules/subscription/routes.js";
import { registerPaymentRoutes } from "./modules/orgs/payments/routes.js";
import { joinCodeSenderFor, onlineLines, type JoinCodeSender } from "./modules/orgs/payments/websiteJoin.js";
import { registerWebsiteJoinRoutes } from "./modules/orgs/payments/websiteJoinRoutes.js";
import { websiteServingOf } from "./modules/orgs/gymPage/websiteRoutes.js";
import { squareSettings } from "./modules/orgs/payments/settings.js";
import type { SquareApi } from "./modules/orgs/payments/square.js";
import { OrgsError } from "./modules/orgs/service.js";
import { ExportError } from "./modules/privacy/export.js";
import { createLiveHub, type LiveHub } from "./modules/live/hub.js";
import { NO_NEWS, createLocalNews, createRedisNews, hearRedisNews, liveChannel, type LiveNewsSender } from "./modules/live/news.js";
import { registerLiveRoutes } from "./modules/live/routes.js";
import { registerClosedGate, registerClosureRoute } from "./modules/orgs/closedGate.js";
import { safeErrorSerializer, safeRequestSerializer, scrubbedForSentry } from "./logSafety.js";
import { sentryOptions } from "./sentry.js";

/** Test-only seams (GAP-5 DECISIONS 2026-07-11): production callers pass
 *  nothing; tests inject a capturing EmailSender to reach raw one-time tokens
 *  (they are stored only as SHA-256 — unreachable via the DB by design). */
export interface BuildAppOverrides {
  emailSender?: EmailSender;
  usersEmailSender?: UsersEmailSender;
  /** Change email's code and notes (Stage 5 19c). */
  changeEmailSender?: ChangeEmailSender;
  /** The co-owner request's email (ROADMAP 4b-i). */
  coOwnerEmailSender?: CoOwnerEmailSender;
  /** The email to a business's owners when its website is taken down (Q6). */
  takeDownEmailSender?: TakeDownEmailSender;
  /** The email with the reason to a person Kd has blocked (14e). */
  blockedEmailSender?: TakeDownEmailSender;
  /** The email with the reason to the owners of a business Kd has closed (14b). */
  closedEmailSender?: TakeDownEmailSender;
  /** A business website's report, emailed to the support address (Q6). */
  reportEmailSender?: TakeDownEmailSender;
  /** The copy of a signed membership agreement (ROADMAP 18u-i). */
  agreementEmailSender?: AgreementEmailSender;
  /** The confirmation of a membership cancelled in the app (18l). */
  cancelEmailSender?: CancelEmailSender;
  /** Tests inject the in-memory adapter (with its `down` switch) to drive
   *  fail-open/fail-closed paths deterministically (P2.4). */
  redis?: RedisLike;
  /** P2.6a: tests inject fake vision and OpenFoodFacts providers. */
  nutrition?: NutritionRouteOverrides;
  /** P2.6b: tests inject a fake ORS route provider (and the reserved-for-P5
   *  geocode resolver) — no test calls the real OpenRouteService. */
  geo?: GeoRouteOverrides;
  /** google-login: tests inject a fake GoogleVerifier to drive the OAuth flow
   *  without calling Google; unset in prod builds the real one from config. */
  googleVerifier?: GoogleVerifier;
  /** 12d: tests build the real phone verifier with their own signing keys. */
  googlePhoneVerifier?: GooglePhoneVerifier | null;
  /** Sign in with Apple's check (41k-i): tests hand their own keys; null = not offered. */
  appleVerifier?: AppleVerifier | null;
  /** Apple's token service and its box: tests hand a stand-in for Apple; null = none kept. */
  appleTokens?: { tokens: AppleTokenService; box: AppleTokenBox } | null;
  /** orgs: tests inject a deterministic byte source to drive the join-code and
   *  slug collision retries; unset uses node:crypto. */
  orgs?: OrgRouteOverrides;
  /** goals: the day a goal's period is counted around. The plan and the streak read the real clock. */
  goals?: { now?: () => Date };
  /** training: the server's clock a saved workout's end is held against. */
  training?: { now?: () => Date };
  /** reminders: the moment a saved reminder's "today" is read from. */
  reminders?: { now?: () => Date };
  /** Tests read what Sentry would be sent through a transport that records it;
   *  unset, the SDK sends to SENTRY_DSN. */
  sentryTransport?: Sentry.NodeOptions["transport"];
  /** Tests replace Paddle's API with a fake; the keys in the config still switch it on. */
  paddleApi?: PaddleApi;
  razorpayApi?: RazorpayApi;
  /** Tests replace Square's API with a fake; the keys in the config still switch it on. */
  squareApi?: SquareApi;
  /** Tests replace RevenueCat's API with a fake (21e-ii); unset, the secret key in the config switches it on. */
  revenueCat?: RevenueCatApi;
  /** Tests answer the robot check themselves; unset asks Cloudflare. */
  robotCheck?: RobotCheck;
  /** Tests keep a gym page's photos where they can look; unset is `PHOTO_DIR`. */
  photoStore?: PhotoStore;
  /** Tests answer the check of a member's photo themselves (44e); unset asks OpenAI. */
  photoCheck?: PhotoCheck;
  /** Tests hold an exercise's pictures and clips in memory; unset is `LIBRARY_MEDIA_DIR`. */
  libraryMedia?: LibraryMediaStore;
  /** Tests hold a password check open to race it against an address's first proof;
   *  unset is argon2id. */
  passwordHasher?: PasswordHasher;
  /** THE OLD PASSWORD SIGN-IN, FOR TESTS AND LOCAL WALKS ONLY (Kd, 2026-12-04;
   *  rulings/2026-12-04-old-password-sign-in.md). The real server has no password doors:
   *  sign up, sign in, forgot, reset and change password, and the old verification link
   *  answer "not found". The tests (`test/openOldPasswordSignIn.ts`) and the local walks'
   *  api (`tools/local-api.ts`) still make their people with them, so they pass this;
   *  `src/index.ts` never does, and a production build refuses it. */
  oldPasswordSignIn?: true;
  /** "Confirm it's you" codes (owner alerts): tests keep them; unset, Resend or the laptop's log. */
  confirmCodeSender?: CodeSender;
  /** The code that proves a visitor's email before they pay to join on a business's website (Q7). */
  joinCodeSender?: JoinCodeSender;
  /** The email to every owner about a change (owner alerts): tests record it; unset, Resend or the laptop's log. */
  ownerAlertTransport?: EmailTransport;
  /** The email to an account signed in on a new browser or phone: tests record it; unset, Resend or the laptop's log. */
  signInAlertTransport?: EmailTransport;
  /** Tests shorten a live line's heartbeat and its longest life (ROADMAP Stage 4 item 18). */
  live?: { heartbeatMs?: number; maxLineMs?: number; hub?: LiveHub };
}

/** What one process serves: everything (the api), or only the console's open lines (`live.ts`). */
export type AppServes = "everything" | "lines";

declare module "fastify" {
  interface FastifyInstance {
    analytics: Analytics;
  }
}

export async function buildApp(
  config: AppConfig,
  overrides: BuildAppOverrides = {},
  serves: AppServes = "everything",
): Promise<FastifyInstance> {
  if (overrides.oldPasswordSignIn === true && config.NODE_ENV === "production") {
    throw new Error("The old password sign-in is for tests and local walks only: the real server never opens it.");
  }
  if (config.SENTRY_DSN !== undefined) {
    Sentry.init(sentryOptions(config.SENTRY_DSN, config.NODE_ENV, overrides.sentryTransport));
  }
  /** A fault nobody expected goes to Sentry with its request id, and with
   *  nothing else from the request: sentryOptions takes the request off. */
  const reportError = (err: unknown, requestId: string): void => {
    // Scrubbed first: a database error carries the WHOLE failing row in `detail`
    // (spec Part 3 §9.9, measured 2026-09-20), and an event carrying it would put a
    // member's name, address and phone number in Sentry. See `logSafety.ts`.
    if (config.SENTRY_DSN !== undefined) Sentry.captureException(scrubbedForSentry(err), { extra: { requestId } });
  };

  const app = Fastify({
    trustProxy: true, // behind Caddy (R3.7); secure cookies depend on this
    requestTimeout: REQUEST_TIMEOUT_MS,
    logger: {
      level: config.LOG_LEVEL,
      // R3.10: never log tokens/cookies.
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          "res.headers['set-cookie']",
        ],
        censor: "[redacted]",
      },
      // AN ERROR SAYS WHAT WENT WRONG, NEVER WHO IT WENT WRONG ABOUT. pino's own
      // serializer copies every property of an error onto the line, and a database
      // error carries the whole failing row in `detail` — a member's name, address
      // and phone number (spec Part 3 §9.9). This is an allowlist; `logSafety.ts`
      // says why that rather than a list of fields to strip.
      // …AND A REQUEST LINE SAYS WHICH ROUTE, NEVER WHAT WAS ASKED OF IT. pino's own
      // `req` serializer writes the url as it arrived, query string and all, so a
      // member's address typed into a search box and a gym's own words for what a
      // person bought were written on every request that carried them (found by the
      // member list's own log capture, 2026-09-22). `logSafety.ts` says why it is
      // global rather than route by route.
      serializers: { err: safeErrorSerializer, req: safeRequestSerializer },
    },
    logController: new LogController({ disableRequestLogging: config.NODE_ENV === "test" }),
  });

  await app.register(sensible);
  // Cookie parse/serialize only — session cookies are set explicitly by the
  // auth routes with the GAP-2 flags; no cookie signing (values are a JWT and
  // an opaque random, both self-authenticating).
  await app.register(cookie);
  await app.register(cors, {
    // Array form: the header is emitted only on an exact match — a foreign
    // Origin gets nothing. '*' would silently break credentialed cookies (Part IV #6).
    origin: [config.WEB_ORIGIN],
    credentials: true,
    // @fastify/cors v11 defaults to 'GET,HEAD,POST' — which silently refused
    // every browser DELETE/PATCH/PUT at preflight (user PATCH, DPDP account
    // DELETE, measurements CRUD). Found by the Card 4
    // browser smoke; inject() tests bypass CORS so no route test saw it.
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
    // Response headers browser JS may READ. @fastify/cors emits
    // Access-Control-Expose-Headers only when this is set (index.js:232-237),
    // and the default is null — so without this line a custom header is sent
    // by the server and silently invisible to the client, exactly the shape of
    // the Card 4 preflight bug (inject() tests cannot see either).
    // Content-Disposition carries a download's file name (the member list's CSV); Retry-After says
    // when a refused live line may be asked for again.
    exposedHeaders: ["Idempotent-Replay", "Content-Disposition", "Retry-After"],
    // A browser asks before each save it sends with a JSON body. That question is
    // answered here, before the floor below counts anything; two hours (Chromium's own
    // ceiling) saves a round trip a save, where a browser would otherwise ask again
    // after five seconds.
    maxAge: 7200,
  });
  // A browser's change is taken only from our own website (`fromOurWebsite.ts`). After
  // CORS, which answers a browser's pre-check, and before the floor below counts anything.
  app.addHook("onRequest", async (req, reply) => {
    if (fromOurWebsite(req.method, req.headers, config.WEB_ORIGIN) === "pass") return;
    return reply.status(403).send({
      error: "cross_site_request",
      message: "This change was refused because it did not come from our website.",
      requestId: req.id,
    });
  });
  // The app-wide floor under the per-route limits. A gym's front desk and its members on
  // the gym's wi-fi are ONE address (ROADMAP Stage 4 item 10), so a signed-in person is
  // counted on their own (by the access token, only once its signature verifies; the
  // answer is reused by `authenticate`) and an address counts only the people who are
  // not signed in. One person signing in made 7 requests with no session (measured
  // 2026-10-02), so 600 a minute lets some eighty people at one address sign in in the
  // same minute. A front desk's scan is counted by its own device, once the server's mark
  // on its cookie verifies, so nobody on the gym's wi-fi can use up the desk's allowance.
  await app.register(rateLimit, {
    global: true,
    keyGenerator: (req) => {
      const claims = accessClaimsOf(req, config);
      if (claims !== null) return `person:${claims.userId}`;
      return checkinDeskLimitKey(req, config) ?? `address:${req.ip}`;
    },
    max: 600,
    timeWindow: "1 minute",
    // A typed refusal that says how long to wait, the shape the code door's 429 has.
    errorResponseBuilder: (_req, context) => {
      const seconds = Math.max(1, Math.ceil(context.ttl / 1000));
      return new AuthError(429, "rate_limited", `Too many requests. Please try again in ${String(seconds)} seconds.`, seconds);
    },
  });
  // A request with more list items than its route takes is refused before any route reads it
  // (`listLimit.ts`): after the floor above, so a flood of them is counted too.
  registerListLimit(app);

  // Unmatched routes: same typed shape as errors, and rate-limited too —
  // otherwise 404 scanning traffic bypasses the limiter entirely.
  app.setNotFoundHandler({ preHandler: app.rateLimit() }, (req, reply) => {
    void reply.status(404).send({
      error: "not_found",
      message: `Route ${req.method}:${req.url} not found`,
      requestId: req.id,
    });
  });

  // Central error mapper (R8.1): typed errors → HTTP; internals never leak.
  app.setErrorHandler((err: FastifyError, req, reply) => {
    const status = err.statusCode ?? 500;
    // Client-safe allowlist: our typed module errors (messages authored for
    // clients) and Fastify/plugin-authored FST_* errors. These pass through
    // with THEIR OWN status — including a typed 503 like NutritionError's
    // when the scanner's provider is down (an expected-operational outage,
    // warn-logged, no Sentry — collapsing it to a generic 500 would misreport
    // an upstream provider blip as an app crash).
    const clientSafe =
      err instanceof AuthError ||
      err instanceof UsersError ||
      err instanceof GoalsError ||
      err instanceof NutritionError ||
      err instanceof GeoError ||
      err instanceof OrgsError ||
      err instanceof ExportError ||
      err instanceof TooManyItemsError ||
      (typeof err.code === "string" && err.code.startsWith("FST_"));
    if (clientSafe) {
      if (status >= 500) {
        req.log.warn({ code: err.code, requestId: req.id }, "typed operational failure");
      }
      void reply.status(status).send({
        error: err.code,
        message: err.message,
        requestId: req.id,
        // A 429 from the code door carries the server's own countdown so the
        // screen never invents one (AuthError.retryAfterSeconds).
        ...(err instanceof AuthError && err.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: err.retryAfterSeconds }
          : {}),
        // A refused finish names the questions still open.
        ...(err instanceof OnboardingIncompleteError ? { missing: err.missing } : {}),
      });
      return;
    }
    if (status >= 500) {
      req.log.error({ err, requestId: req.id }, "unhandled error");
      reportError(err, req.id);
      void reply.status(500).send({
        error: "internal_error",
        message: "Something went wrong",
        requestId: req.id,
      });
      return;
    }
    // Non-allowlisted sub-500: generic body (T3 2026-07-11 — arbitrary
    // err.message was never authored for clients).
    void reply.status(status).send({
      error: "request_error",
      message: "Request could not be processed",
      requestId: req.id,
    });
  });

  const analytics = createAnalytics(config);
  app.decorate("analytics", analytics);

  const sql = postgres(config.DATABASE_URL, { prepare: false, max: config.DATABASE_POOL_MAX, onnotice: () => undefined });
  // P2.4: REDIS_URL → real Redis; otherwise the in-memory adapter (config
  // fail-fast makes REDIS_URL mandatory in production).
  const redis =
    overrides.redis ??
    (config.REDIS_URL !== undefined ? createIoRedis(config.REDIS_URL) : createMemoryRedis());
  app.addHook("onClose", async () => {
    await analytics.shutdown();
    await redis.close();
    await sql.end({ timeout: 5 });
  });

  app.get("/health", async () => {
    await sql`SELECT 1`;
    return { status: "ok" };
  });

  registerAuthenticate(app, { sql, config });
  // Before any address of a business is added, so that it stands behind them all (14b).
  registerClosedGate(app, { sql });

  // Live updates (ROADMAP Stage 4 item 18): who holds the console's open lines, and how a change
  // reaches them. With Redis every change goes on its channel and every server holding lines
  // hears it; without, straight to this server's own lines.
  const holdsLines = serves === "lines" || config.LIVE_LINES === "here";
  const hub = overrides.live?.hub ?? createLiveHub();
  const channel = liveChannel(config.DATABASE_URL);
  let news: LiveNewsSender = NO_NEWS;
  if (config.REDIS_URL !== undefined) news = createRedisNews(config.REDIS_URL, channel, app.log);
  else if (holdsLines) news = createLocalNews(hub);
  let stopHearing: (() => void) | null = null;
  if (holdsLines) {
    if (config.REDIS_URL !== undefined) stopHearing = hearRedisNews(config.REDIS_URL, channel, hub, app.log);
    registerLiveRoutes(app, {
      sql,
      redis,
      config,
      hub,
      ...(overrides.live?.heartbeatMs === undefined ? {} : { heartbeatMs: overrides.live.heartbeatMs }),
      ...(overrides.live?.maxLineMs === undefined ? {} : { maxLineMs: overrides.live.maxLineMs }),
    });
  }
  // Open lines never finish by themselves, so they are ended before the server waits for its
  // requests to finish.
  app.addHook("preClose", async () => {
    hub.endAll();
    stopHearing?.();
    await news.close();
  });
  if (serves === "lines") return app;

  // Email (Kd 2026-09-07): Resend when a key is configured — which production
  // REQUIRES (config refinement) — otherwise the dev sender that prints the
  // code in the log, which refuses to exist in production. Tests override.
  const transport =
    config.RESEND_API_KEY !== undefined && config.EMAIL_FROM !== undefined
      ? createResendTransport({ apiKey: config.RESEND_API_KEY, from: config.EMAIL_FROM })
      : null;
  const emailSender =
    overrides.emailSender ??
    (transport !== null ? createResendEmailSender(transport, app.log) : createDevEmailSender(app.log, config));
  const usersEmailSender =
    overrides.usersEmailSender ??
    (transport !== null
      ? createResendUsersEmailSender(transport, app.log, config.WEB_ORIGIN)
      : createDevUsersEmailSender(app.log, config));
  const changeEmailSender = overrides.changeEmailSender ?? changeEmailSenderFor(config, transport, app.log);

  // One robot check for the whole app: the sign-in code past an address's first 20
  // an hour, Change email's code past an account's third a day, and a gym page's enquiry form.
  const robotCheck = overrides.robotCheck ?? createRobotCheck(config);
  // NEW SIGN-IN ALERTS (Kd, 2026-12-06; rulings/2026-12-06-new-sign-in-alert.md): a sign-in on a browser or phone the
  // account has never used writes its alert in the same step; the sign-in's request emails it once its reply has gone, and
  // the worker sends whatever it did not. The page the email's button opens reads and stops it.
  const signInAlerts = { sql, transport: overrides.signInAlertTransport ?? transport, log: app.log, config };
  registerAuthRoutes(app, {
    sql,
    config,
    redis,
    robotCheck,
    googleVerifier: overrides.googleVerifier ?? createGoogleVerifier(config),
    googlePhoneVerifier: overrides.googlePhoneVerifier === undefined ? createGooglePhoneVerifier(config) : overrides.googlePhoneVerifier,
    appleVerifier: overrides.appleVerifier === undefined ? createAppleVerifier(config.APPLE_SIGN_IN_CLIENT_ID) : overrides.appleVerifier,
    appleTokens: overrides.appleTokens === undefined ? appleTokensFrom(config, Date.now) : overrides.appleTokens,
    emailSender,
    ...(overrides.passwordHasher === undefined ? {} : { hasher: overrides.passwordHasher }),
    oldPasswordSignIn: overrides.oldPasswordSignIn === true,
    confirmCodeSender: overrides.confirmCodeSender ?? confirmCodeSenderFor(config, transport, app.log),
    signInAlertAfterReply: alertAfterReply(signInAlerts),
  });
  registerSignInAlertRoutes(app, { sql, redis });
  // OWNER ALERTS (Kd, 2026-12-04; rulings/2026-12-05-owner-alerts.md): a change every owner is told of is written with
  // its alert; the request that wrote it emails the owners once its reply has gone, naming the browser it was made in,
  // and the worker sends whatever it did not. Each request keeps its own list from its handler on (after its body is
  // read), so two requests by one person at once never send each other's. The page the email's button opens reads and
  // stops it.
  const ownerAlerts = { sql, transport: overrides.ownerAlertTransport ?? transport, log: app.log, config };
  const ownerAlertsAfterReply = alertsAfterReply(ownerAlerts);
  app.addHook("preHandler", (req, _reply, done) => {
    withAlertList(req, done);
  });
  app.addHook("onResponse", async (req) => {
    const ids = alertsWrittenBy(req);
    if (ids.length > 0) await ownerAlertsAfterReply(req, ids);
  });
  registerOwnerAlertRoutes(app, { sql, redis });
  registerWorkoutRoutes(app, { sql, redis, news });
  // Deleting an account ends things at its gyms, so it reads the gyms' clock.
  // The server's own disk until Cloudflare R2 is connected at deploy (Stage 4 item 1): a business's pages and posts,
  // and the purge of somebody Before you start turns away (14e-i).
  const photos = overrides.photoStore ?? createDiskPhotoStore(config.PHOTO_DIR ?? join(tmpdir(), "aihg-gym-photos"));
  registerUserRoutes(app, { sql, config, redis, emailSender: usersEmailSender, changeEmailSender, robotCheck, news, photos, ...(overrides.orgs?.now === undefined ? {} : { now: overrides.orgs.now }) });
  // Part 4 §5.2's export right. Serves /v1/users/me/export but lives in the
  // privacy module, next to the Day-14 delete list it must stay in step with.
  registerPrivacyRoutes(app, { sql, redis });
  registerPushRoutes(app, { sql, redis });
  registerReminderRoutes(app, { sql, redis, ...(overrides.reminders?.now === undefined ? {} : { now: overrides.reminders.now }) });
  registerExerciseRoutes(app, { sql });
  // An exercise's picture and clip: the server's own disk until Cloudflare R2 (Stage 4 item 4).
  registerLibraryRoutes(app, { sql, media: overrides.libraryMedia ?? withVoices(createDiskMediaStore(config.LIBRARY_MEDIA_DIR ?? MEDIA_FOLDER)) });
  registerTrainingRoutes(app, { sql, redis, news, ...(overrides.training?.now === undefined ? {} : { now: overrides.training.now }) });
  registerGamificationRoutes(app, { sql });
  registerGoalRoutes(app, { sql, ...(overrides.goals?.now === undefined ? {} : { now: overrides.goals.now }) });
  registerEntitlementRoutes(app, { sql, redis });
  // The companies a business pays us through; the admin page stops a closed business's plan there (14b).
  const paddle = paddleSettings(config, overrides.paddleApi);
  const razorpay = razorpaySettings(config, overrides.razorpayApi);
  const billing = {
    sql,
    redis,
    paddle,
    razorpay,
    log: app.log,
    now: () => new Date(),
    report: (err: Error) => {
      reportError(err, "billing");
    },
  };
  // Kd's own admin page: only the account ADMIN_USER_ID names (ROADMAP Stage 2 item 14a-i).
  registerAdminRoutes(app, {
    sql,
    redis,
    config,
    // Take this website down (Q6): its owners are emailed from the same sender as the other letters KWAZO writes them.
    takeDownEmail:
      overrides.takeDownEmailSender ??
      (transport !== null ? createResendTakeDownEmailSender(transport) : createDevTakeDownEmailSender(app.log, config.NODE_ENV === "production")),
    blockedEmail:
      overrides.blockedEmailSender ??
      (transport !== null ? createResendTakeDownEmailSender(transport) : createDevTakeDownEmailSender(app.log, config.NODE_ENV === "production", "person_blocked")),
    closedEmail:
      overrides.closedEmailSender ??
      (transport !== null ? createResendTakeDownEmailSender(transport) : createDevTakeDownEmailSender(app.log, config.NODE_ENV === "production", "business_closed")),
    billing,
    news,
    ...(overrides.passwordHasher === undefined ? {} : { hasher: overrides.passwordHasher }),
  });
  // The minutes the app is open each day, from the person's phone (14a-ii; the phone's part is 21f).
  registerAppMinutesRoutes(app, { sql, redis });
  // A person's steps each day, as Google Health Connect totalled them on their phone (Stage 5 item 40b).
  registerStepsRoutes(app, { sql, redis });
  // Gym workouts from a watch, through Google Health Connect (Stage 5 item 40d).
  registerAppWorkoutRoutes(app, { sql, redis });
  registerNutritionRoutes(app, { sql, redis, config, reportError }, overrides.nutrition ?? {});
  registerGeoRoutes(app, { sql, redis, config }, overrides.geo ?? {});
  const invites = inviteSettings(config);
  // The business's own Square account (18d-i), once for every route that asks it.
  const square = squareSettings(config, overrides.squareApi);
  // Member emails come from "Iron House via KWAZO", on the invitations' mailbox where one is set.
  const memberMailbox = config.INVITE_EMAIL_FROM ?? config.EMAIL_FROM;
  const agreementEmail =
    overrides.agreementEmailSender ??
    (transport !== null && memberMailbox !== undefined ? createResendAgreementEmailSender(transport, app.log, memberMailbox) : createDevAgreementEmailSender(app.log, config));
  const reportSender =
    overrides.reportEmailSender ?? (transport !== null ? createResendTakeDownEmailSender(transport) : createDevTakeDownEmailSender(app.log, config.NODE_ENV === "production"));
  registerOrgRoutes(
    app,
    {
      sql,
      redis,
      invites,
      onlinePayments: { paddle: paddle !== null, razorpay: razorpay !== null },
      robotCheck,
      photos,
      photoCheck:
        overrides.photoCheck ??
        createPhotoCheck(config, {
          redis,
          log: app.log,
          reportError: (err) => {
            reportError(err, "photo-check");
          },
        }),
      supportEmail: config.SUPPORT_EMAIL ?? null,
      // Report this page (Q6): KWAZO's own letter to its own support address, through the same sender as the take-down's.
      reportEmail: (message) => reportSender.send(message),
      billing,
      coOwnerEmail:
        overrides.coOwnerEmailSender ??
        (transport !== null ? createResendCoOwnerEmailSender(transport, app.log) : createDevCoOwnerEmailSender(app.log, config)),
      agreementEmail,
      cancelEmail:
        overrides.cancelEmailSender ??
        (transport !== null && memberMailbox !== undefined ? createResendCancelEmailSender(transport, app.log, memberMailbox) : createDevCancelEmailSender(app.log, config)),
      webOrigin: config.WEB_ORIGIN,
      news,
      joinCodes: config.JOIN_CODES,
      memberTap: config.MEMBER_TAP,
      config,
      // Join's Pay online on the business's website (Q7): the lines it may be offered for now.
      onlineJoin: (gymId) => onlineLines({ sql, square, log: app.log, now: overrides.orgs?.now ?? (() => new Date()) }, gymId),
    },
    overrides.orgs ?? {},
  );
  // Check-in at the front desk (spec Part 3 §12): the member's pass, the desk devices and
  // the scan, whose device key is the one credential that is not a person's session.
  registerClosureRoute(app, { sql, redis });
  registerCheckinRoutes(app, { sql, redis, config, news, ...(overrides.orgs?.now === undefined ? {} : { now: overrides.orgs.now }) });
  // A gym's own Square account for its members' card payments (ROADMAP 18d-i), and Square's
  // messages about it.
  // The copy of an agreement signed as a line is bought in the app (18k-iii-a), or on the website (Q7).
  const agreementCopy = (gymId: string, membershipId: string): Promise<void> =>
    emailBoughtCopy({ sql, now: overrides.orgs?.now ?? (() => new Date()), email: agreementEmail, addressKey: invites?.hmacKey ?? null, log: app.log }, gymId, membershipId);
  registerPaymentRoutes(app, {
    sql,
    redis,
    news,
    square,
    now: overrides.orgs?.now ?? (() => new Date()),
    agreementCopy,
    invites,
  });
  // Pay online when joining, from the business's website (Q7).
  registerWebsiteJoinRoutes(app, {
    sql,
    redis,
    news,
    config,
    robotCheck,
    square,
    now: overrides.orgs?.now ?? (() => new Date()),
    agreementCopy,
    invites,
    sendCode: overrides.joinCodeSender ?? joinCodeSenderFor(config, transport, app.log),
    pageAddress: websiteServingOf(config).address,
  });
  // The unsubscribe link in every invitation: public, and not under /v1/orgs.
  registerUnsubscribeRoutes(app, { sql, redis, settings: invites });
  // What Resend reports about each email: signed, kept once, acted on by the worker.
  registerResendWebhookRoutes(app, {
    sql,
    secret: config.RESEND_WEBHOOK_SECRET,
    nowSeconds: () => Math.floor(Date.now() / 1000),
  });
  // A gym paying us through Paddle, or Razorpay for an Indian gym, and their webhooks.
  registerBillingRoutes(app, {
    ...billing,
    webhookSecret: config.PADDLE_WEBHOOK_SECRET,
    razorpayWebhookSecret: config.RAZORPAY_WEBHOOK_SECRET,
    nowSeconds: () => Math.floor(Date.now() / 1000),
  });
  // A person's own plan bought through Google Play: RevenueCat's messages, signed, kept once, acted
  // on by the worker, which asks RevenueCat itself (ROADMAP Stage 5 21e-i).
  registerStorePlanRoutes(app, {
    sql,
    webhookSecret: config.REVENUECAT_WEBHOOK_SECRET,
    nowSeconds: () => Math.floor(Date.now() / 1000),
  });
  // A person's own subscription, and the check the phone asks for right after a purchase (21e-ii).
  const revenueCat = overrides.revenueCat ?? (config.REVENUECAT_SECRET_KEY === undefined ? null : createRevenueCatApi({ secretKey: config.REVENUECAT_SECRET_KEY }));
  registerSubscriptionRoutes(app, {
    sql,
    redis,
    storePlans: revenueCat === null ? null : { sql, redis, revenueCat, log: app.log, now: () => new Date() },
  });

  return app;
}
