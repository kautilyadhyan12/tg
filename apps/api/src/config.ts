// Env → typed config, parsed ONCE at boot (R2.3). process.env is read only here
// (and in drizzle.config.ts, a build-time tool). Fail-fast: bad env = no boot.
import { appleIdSchema } from "@app/shared";
import { z } from "zod";

/** One reviewer's sign-in: a made-up person's address, kept in small letters, and the code that never changes there. */
const reviewSignIn = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  code: z.string().regex(/^\d{6}$/),
});
export type ReviewSignIn = Readonly<z.infer<typeof reviewSignIn>>;

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  DATABASE_URL: z.url(),
  // Connections each API process keeps to Postgres (ROADMAP Stage 4 item 11). One meant
  // a slow statement held every other request. Neon's smallest compute (0.25 CU) allows
  // 104 connections and its pooler 10,000 clients; 10 per process plus the worker's 2
  // leaves room for several processes.
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  WEB_ORIGIN: z.url(), // exact origin for CORS-with-credentials (Part IV #6)
  SENTRY_DSN: z.url().optional(),
  POSTHOG_API_KEY: z.string().min(1).optional(),
  POSTHOG_HOST: z.url().default("https://app.posthog.com"),
  // P2.1 auth. An unset secret must never silently sign tokens (ported
  // jwtHelper.js fail-loud); 32+ chars so HS256 isn't brute-forceable.
  JWT_SECRET: z.string().min(32),
  // v1 §6.1: "JWT access (15 min) + rotating refresh tokens"; the 30-day
  // refresh lifetime ports the audited backend-auth's JWT_REFRESH_EXPIRES_IN
  // default ('30d', jwtHelper.js:26). Part 0 rule 4: values quoted, not recalled.
  ACCESS_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  // P2.4: quota counters + entitlement cache (v1 §7.2). Optional in dev/test
  // (in-memory adapter); REQUIRED in production — refinement below.
  REDIS_URL: z.url().optional(),
  // Live updates (ROADMAP Stage 4 item 18). "here": this api holds the console's open lines
  // itself (this laptop, tests). "apart": the lines are held by `src/live.ts`, a server of their
  // own, and this api only tells it what changed, through Redis. LIVE_PORT is that server's port.
  LIVE_LINES: z.enum(["here", "apart"]).default("here"),
  LIVE_PORT: z.coerce.number().int().min(1).max(65535).default(3100),
  // The meal scanner on OpenAI's GPT-6 Luna (rulings/2026-10-28-33a.md). A closed
  // list, because the model is priced in vision.adapter.ts. Key unset = scanning
  // 503s cleanly, the rest of the app runs.
  OPENAI_API_KEY: z.string().min(1).optional(),
  MEAL_VISION_MODEL: z.enum(["gpt-6-luna"]).default("gpt-6-luna"),
  // The nightly update of our copy of Open Food Facts (ROADMAP 33b-iii-a). Off outside a real server,
  // so no folder's worker downloads their files by itself.
  PACKAGED_FOOD_UPDATES: z
    .enum(["on", "off"])
    .default("off")
    .transform((value) => value === "on"),
  // Open Food Facts asks every app to say who it is: "AppName/Version (ContactEmail)". Set on a real
  // server, to the app's own address.
  OPEN_FOOD_FACTS_CONTACT: z.string().trim().max(254).pipe(z.email()).optional(),
  // P2.6b: geo route generation via ORS (v1 §6.1). Unset = route generation
  // 503s cleanly (fail-closed, OPENAI_API_KEY precedent); the browse/read side
  // (saved_routes, runs) works without it.
  ORS_API_KEY: z.string().min(1).optional(),
  // The map the phones draw runs on (ROADMAP 37b-i): OpenFreeMap's unless set. "protomaps" moves every
  // phone to our own copy of Protomaps' world file and the letters kept beside it, the day OpenFreeMap
  // stops (RUNBOOK/switch-the-map.md); no new app version is needed.
  MAP_SOURCE: z.enum(["openfreemap", "protomaps"]).default("openfreemap"),
  MAP_PROTOMAPS_FILE: z.string().trim().max(400).regex(/^https?:\/\/[^\s"'<>\\]+\.pmtiles$/, "MAP_PROTOMAPS_FILE must be the address of a .pmtiles file").optional(),
  MAP_PROTOMAPS_GLYPHS: z
    .string()
    .trim()
    .max(400)
    .regex(/^https?:\/\/[^\s"'<>\\]+$/, "MAP_PROTOMAPS_GLYPHS must be an address")
    .refine((at) => at.includes("{fontstack}") && at.includes("{range}"), "MAP_PROTOMAPS_GLYPHS must hold {fontstack} and {range}")
    .optional(),
  // A run's elevation gain (ROADMAP 37b-ii): the folder where the height map's pieces are kept once
  // fetched, one file per degree square a run has been in (RUNBOOK/height-map.md). REQUIRED in
  // production, so the pieces are kept on a disk that lasts; elsewhere unset means one under the
  // system's temporary folder.
  HEIGHTS_DIR: z.string().trim().min(1).max(500).optional(),
  // Where a missing piece is fetched from: the two free maps on AWS's open-data copies unless set (the
  // Copernicus surface and the Mapzen terrain tiles), or our own copy of the same files the day one of
  // them stops. Only a whole degree square's name is ever asked of either.
  HEIGHTS_COPERNICUS: z
    .string()
    .trim()
    .max(400)
    .regex(/^https?:\/\/[^\s"'<>\\?#]*[^/\s"'<>\\?#]$/, "HEIGHTS_COPERNICUS must be an address with no / at its end")
    .default("https://copernicus-dem-30m.s3.amazonaws.com"),
  HEIGHTS_MAPZEN: z
    .string()
    .trim()
    .max(400)
    .regex(/^https?:\/\/[^\s"'<>\\?#]*[^/\s"'<>\\?#]$/, "HEIGHTS_MAPZEN must be an address with no / at its end")
    .default("https://elevation-tiles-prod.s3.amazonaws.com"),
  // The most degree squares each map keeps in HEIGHTS_DIR (RUNBOOK/height-map.md): 200 is about 5.2 GB of
  // Mapzen and at most 9.7 GB of Copernicus. Past it, nothing new is fetched and an error is logged.
  HEIGHTS_MOST_SQUARES_KEPT: z.coerce.number().int().min(1).max(30_000).default(200),
  // Phone notifications (ROADMAP Stage 5 item 18b-i): the path of the service account's key file that
  // Firebase's console downloads, kept outside the repository. Unset = the worker sends none.
  FIREBASE_SERVICE_ACCOUNT_FILE: z.string().trim().min(1).optional(),
  // iPhone notifications (41j-ii): the path of the key Apple's developer site downloads for its notification service (a
  // .p8 file, kept outside the repository), that key's ID and the team's. All three or none: none = the worker tells no
  // iPhone. RUNBOOK/test-server.md says where the online server keeps it.
  APNS_KEY_FILE: z.string().trim().min(1).optional(),
  APNS_KEY_ID: appleIdSchema.optional(),
  APNS_TEAM_ID: appleIdSchema.optional(),
  // The app Apple is asked to notify: KWAZO from the App Store and TestFlight. A laptop's server that tells its own copy of
  // the app (`com.aihomegym.dev.<copy>`) names that copy here.
  APNS_TOPIC: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/, "APNS_TOPIC is an app's bundle ID, such as com.kwazo.app")
    .default("com.kwazo.app"),
  // Sign in with Apple (41k-i): the app whose answers are taken, Apple's "audience": KWAZO from the App Store and
  // TestFlight. Checking an answer needs only this and Apple's public keys, which Apple publishes.
  APPLE_SIGN_IN_CLIENT_ID: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/, "APPLE_SIGN_IN_CLIENT_ID is an app's bundle ID, such as com.kwazo.app")
    .default("com.kwazo.app"),
  // The key Apple's developer site downloads for Sign in with Apple (a .p8 file, kept outside the repository), that key's
  // ID, the team's, and the key that locks Apple's tokens in the database (32 bytes, base64). All four or none: with none,
  // an Apple sign-in keeps no token, so deleting the account cannot tell Apple to forget KWAZO, and production refuses to
  // start. RUNBOOK/test-server.md says where the online server keeps them.
  APPLE_SIGN_IN_KEY_FILE: z.string().trim().min(1).optional(),
  APPLE_SIGN_IN_KEY_ID: appleIdSchema.optional(),
  APPLE_SIGN_IN_TEAM_ID: appleIdSchema.optional(),
  APPLE_SIGN_IN_TOKENS_KEY: z
    .string()
    .regex(/^[A-Za-z0-9+/]{43}=$/, "APPLE_SIGN_IN_TOKENS_KEY must be 32 bytes, base64")
    .optional(),
  // google-login card: v1 §6.1's Google OAuth. All three unset = Google
  // sign-in cleanly disabled (the routes redirect with ?error=google_not_
  // configured), the rest of auth runs — porting the old `googleConfigured`
  // guard (passport.js:8-12), same pattern as OPENAI_API_KEY. CALLBACK_URL must
  // exactly match the redirect URI registered in the Google Cloud console.
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  GOOGLE_CALLBACK_URL: z.url().optional(),
  // Sign-in by email code (Kd 2026-09-07): codes go out through Resend. Both
  // unset in dev/test = the DEV sender prints the code in the server log;
  // REQUIRED in production (refinement below) — a production box with no way
  // to send a code is a product nobody can sign in to. EMAIL_FROM is the
  // sender line Resend expects, e.g. `KWAZO <hello@your-domain>`, on a
  // domain verified in the Resend dashboard.
  RESEND_API_KEY: z.string().min(1).optional(),
  // Checked for SHAPE at boot ("Name <box@domain>" or "box@domain"), so a
  // malformed sender line fails the deploy rather than every code send.
  EMAIL_FROM: z
    .string()
    .trim()
    .max(254)
    .regex(
      /^(?:[^<>@\r\n]+<[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/,
      "EMAIL_FROM must look like `Name <box@domain>` or `box@domain`",
    )
    .optional(),
  // The one ceiling on code emails a day across EVERYONE — the stop against
  // a client that varies the address, which no per-address rule can see.
  // Sized for launch (Resend Pro has no daily cap); raise it as users grow.
  CODE_EMAILS_PER_DAY: z.coerce.number().int().positive().default(5000),
  // Member invitations (Part 3 §9.12). In production all three below must be set or
  // invitations are switched off (Invite answers 503); outside production the api's
  // own address, a secret derived from JWT_SECRET and the logging sender stand in.
  // The public address of THIS api, for the unsubscribe links an invitation carries.
  API_ORIGIN: z.url().optional(),
  // The invitations' own sender, on a sub-domain of its own, so a stale member list
  // can never get sign-in codes blocked. Same shape rule as EMAIL_FROM.
  INVITE_EMAIL_FROM: z
    .string()
    .trim()
    .max(254)
    .regex(
      /^(?:[^<>@\r\n]+<[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/,
      "INVITE_EMAIL_FROM must look like `Name <box@domain>` or `box@domain`",
    )
    .optional(),
  // Keys the HMAC every invitation and suppression is stored under. NEVER CHANGE IT
  // once set: every stored key would stop matching, and people already invited could
  // be invited again.
  INVITE_HMAC_SECRET: z.string().min(32).optional(),
  // Signs every member's check-in pass (spec Part 3 §12.2). In production, unset means
  // passes are switched off (the pass and a pass's scan answer 503) while key tags still
  // work; outside production a key derived from JWT_SECRET stands in. Changing it only
  // makes the passes of the next minute stop working.
  CHECKIN_PASS_SECRET: z.string().min(32).optional(),
  // The most invitation emails the whole app sends in any 24 hours.
  INVITE_EMAILS_PER_DAY: z.coerce.number().int().positive().default(2000),
  // The off switch: while "true" the worker sends no invitation; they wait.
  INVITES_PAUSED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  // The signing secret of the Resend webhook that reports bounces and complaints
  // (`whsec_` and base64, from Resend's dashboard). Unset: the webhook answers 503.
  RESEND_WEBHOOK_SECRET: z
    .string()
    .regex(/^whsec_[A-Za-z0-9+/]+={0,2}$/, "RESEND_WEBHOOK_SECRET must be Resend's `whsec_…` signing secret")
    .optional(),
  // Where the app tells its operator that a gym's invitations were stopped (the "have
  // a look" list, until the admin panel). Unset: the log alone says so.
  OPERATOR_EMAIL: z.string().trim().max(254).pipe(z.email()).optional(),
  // The one account that opens the admin page (ROADMAP Stage 2 item 14a-i; Kd, 2026-11-07: only his
  // own). Its id, not its email: no change of address can make another account the admin. Unset:
  // every admin address answers as one that does not exist, to everybody.
  ADMIN_USER_ID: z.uuid().optional(),
  // Join codes (ROADMAP 3c; RULINGS 2026-09-21): an invitation to an address is the only
  // way into a gym, so the code routes and the waiting room answer 410 and a new gym gets
  // no code. "on" exists for the old suites, which keep that code from rotting unseen.
  // Switching it on in a real deployment brings back every request left waiting, however
  // old, confirmable with one tap: cancel those first (`gym_join_applications`, pending).
  JOIN_CODES: z
    .enum(["on", "off"])
    .default("off")
    .transform((value) => value === "on"),
  // The member's own "I'm here" tap (ROADMAP 16c; RULINGS 2026-09-21): a visit is made at
  // the front desk, so the tap's route answers 410. "on" exists for its old suite.
  MEMBER_TAP: z
    .enum(["on", "off"])
    .default("off")
    .transform((value) => value === "on"),
  // Paddle sells our plans (ROADMAP Stage 3 item 1a). Sandbox until Kd's live account is
  // approved; each key is checked against the environment below at boot. All unset:
  // paying online answers 503 and the webhook answers 503; the rest of the app runs.
  PADDLE_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
  PADDLE_API_KEY: z.string().regex(/^pdl_(live|sdbx)_apikey_[a-z\d]{26}_[a-zA-Z\d]{22}_[a-zA-Z\d]{3}$/, "PADDLE_API_KEY must be a Paddle API key (Paddle's own pattern)").optional(),
  // Public: sent to the browser to open Paddle's checkout.
  PADDLE_CLIENT_TOKEN: z.string().regex(/^(test|live)_[a-zA-Z\d]{27}$/, "PADDLE_CLIENT_TOKEN must be a Paddle client-side token").optional(),
  PADDLE_WEBHOOK_SECRET: z.string().regex(/^pdl_ntfset_[A-Za-z0-9_+/=-]{10,200}$/, "PADDLE_WEBHOOK_SECRET must be a Paddle notification secret").optional(),
  // Razorpay sells our plans to Indian gyms (ROADMAP Stage 3 item 1d; Kd, RULINGS
  // 2026-09-24). A test key (`rzp_test_…`) until Kd's live account is approved. The key id
  // is public (the browser's checkout needs it); the secret and the webhook secret never
  // leave the server. Unset: an Indian gym is told paying in rupees is coming soon.
  RAZORPAY_KEY_ID: z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]{14}$/, "RAZORPAY_KEY_ID must be a Razorpay key id").optional(),
  RAZORPAY_KEY_SECRET: z.string().regex(/^[A-Za-z0-9]{20,40}$/, "RAZORPAY_KEY_SECRET must be a Razorpay key secret").optional(),
  // Chosen by Kd when the webhook is added in Razorpay's dashboard.
  RAZORPAY_WEBHOOK_SECRET: z.string().regex(/^[\x21-\x7e]{12,200}$/,"RAZORPAY_WEBHOOK_SECRET must be 12 to 200 visible characters").optional(),
  // RevenueCat reads a person's own plan bought through Google Play for us (ROADMAP Stage 5 21e-i;
  // Kd, 2026-12-05). The secret API key (`sk_…`, the dashboard's API keys page) lets the worker ask
  // RevenueCat for a person's plan; the signing secret is the webhook's HMAC secret, shown once when
  // signing is switched on. Neither leaves the server. Unset: the webhook answers 503 and RevenueCat
  // keeps the messages; nobody's plan changes.
  REVENUECAT_SECRET_KEY: z.string().regex(/^sk_[A-Za-z0-9]{20,64}$/, "REVENUECAT_SECRET_KEY must be a RevenueCat secret API key (sk_…)").optional(),
  REVENUECAT_WEBHOOK_SECRET: z.string().regex(/^[\x21-\x7e]{16,200}$/, "REVENUECAT_WEBHOOK_SECRET must be 16 to 200 visible characters").optional(),
  // Square, which a gym connects for its members' card payments (ROADMAP 18d-i): our own
  // application's id and secret, from Square's Developer Console, set together. Sandbox ids
  // start `sandbox-sq0idb-`, production ones `sq0idp-`; each is checked against the
  // environment at boot. The signature key is the webhook subscription's, and the address is
  // the one that subscription was made with, which Square signs. Unset: the Payments box says
  // Square can't be connected on this server yet.
  SQUARE_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
  SQUARE_APPLICATION_ID: z.string().regex(/^(sandbox-)?sq0id[bp]-[A-Za-z0-9_-]{10,60}$/, "SQUARE_APPLICATION_ID must be a Square application id").optional(),
  SQUARE_APPLICATION_SECRET: z.string().regex(/^(sandbox-)?sq0cs[bp]-[A-Za-z0-9_-]{10,100}$/, "SQUARE_APPLICATION_SECRET must be a Square application secret").optional(),
  SQUARE_WEBHOOK_SIGNATURE_KEY: z.string().regex(/^[\x21-\x7e]{10,200}$/, "SQUARE_WEBHOOK_SIGNATURE_KEY must be 10 to 200 visible characters").optional(),
  SQUARE_WEBHOOK_URL: z.url().optional(),
  // The key that locks each gym's Square tokens in the database (AES-256-GCM): 32 random
  // bytes, base64. Required with Square. Changing it makes every connected gym connect again.
  PAYMENT_TOKENS_KEY: z
    .string()
    .regex(/^[A-Za-z0-9+/]{43}=$/, "PAYMENT_TOKENS_KEY must be 32 bytes, base64")
    .optional(),
  // Cloudflare Turnstile, the robot check on a gym page's enquiry form (ROADMAP
  // 20c-iv-a). Set together; REQUIRED in production. Outside production, unset means
  // Cloudflare's own test pair, which passes every check (`robotCheck.ts`).
  TURNSTILE_SITE_KEY: z.string().trim().min(1).max(100).optional(),
  TURNSTILE_SECRET_KEY: z.string().trim().min(1).max(100).optional(),
  // Where a gym page's photos are kept (ROADMAP 20c-iv-b): a folder on the server's own
  // disk until Cloudflare R2 is connected at deploy (Stage 4 item 1). REQUIRED in
  // production, so a deploy never keeps them in a temporary folder; elsewhere unset
  // means one under the system's temporary folder.
  PHOTO_DIR: z.string().trim().min(1).max(500).optional(),
  // The business websites' own address (Q6; Kd, 2026-12-12: `https://kwazo.fyi`, an address of their own, never
  // getkwazo.com): a website is `{PAGES_ORIGIN}/{slug}`, and its page, its list for Google and its robots.txt answer only
  // there. Unset, a website is the console's own `/gyms/{slug}`, and in production nothing serves the page. An origin only:
  // no path, no "/" at its end.
  PAGES_ORIGIN: z
    .url()
    .refine((v) => URL.canParse(v) && new URL(v).origin === v, "PAGES_ORIGIN must be an origin, such as https://kwazo.fyi, with nothing after it")
    .optional(),
  // The built website page (`apps/web/dist/gym.html`, mounted read-only into the api) that a website's head is written
  // into (Q6). Unset, or not there, the page answers 503 and the websites' server sends the page as it was built.
  WEBSITE_PAGE_FILE: z.string().trim().min(1).max(500).optional(),
  // Where an exercise's pictures and clips are kept (job 62a): our own content, made small on the laptop, each named
  // by its sha256. Unset means `media/library/` at the repository's root; a server without them answers 404 and the
  // phone shows the app's own picture, until Cloudflare R2 (Stage 4 item 4).
  LIBRARY_MEDIA_DIR: z.string().trim().min(1).max(500).optional(),
  // The address members are told to write to for help, shown on a gym's Updates (ROADMAP
  // 19b-ii-b; Apple and Google ask it of any app where people post). Kd has not chosen it
  // yet (RULINGS 2026-10-05), so it is REQUIRED in production: the site cannot go online
  // without one. Elsewhere unset means no such line is shown.
  SUPPORT_EMAIL: z.string().trim().max(200).pipe(z.email()).optional(),
  // Google's reviewers sign in with this one address and this one code, which never changes (ROADMAP
  // Stage 5 21c-i; Play Console asks an app whose sign-in is a one-time code for "reusable login
  // credentials that can bypass these requirements"). Signing in only; every other rule of a code
  // still holds there, nothing is emailed to it, and it never opens the admin's account
  // (`modules/auth/codes.ts`). Set together, and only in the server's own secret settings.
  REVIEW_EMAIL: z.string().trim().toLowerCase().max(254).pipe(z.email()).optional(),
  REVIEW_CODE: z.string().regex(/^\d{6}$/, "REVIEW_CODE must be six digits").optional(),
  // Apple's reviewers sign in as made-up people, "address:six digits" each, a comma between them. Each code signs its own
  // address in and, unlike Google's, deletes its account too: Apple asks that an account can be deleted in the app
  // (5.1.1(v)) and its reviewer tries it. `tools/reviewers-again.ts` brings a deleted one back. Never an address of
  // anybody's: online, only ones at the website's own name are taken (below).
  APPLE_REVIEW_SIGN_INS: z
    .string()
    .optional()
    .transform((written, ctx): readonly ReviewSignIn[] => {
      if (written === undefined) return [];
      const read = written.split(",").map((one) => {
        const at = one.lastIndexOf(":");
        return reviewSignIn.safeParse({ email: one.slice(0, Math.max(at, 0)), code: one.slice(at + 1).trim() });
      });
      const good = read.flatMap((one) => (one.success ? [one.data] : []));
      if (good.length !== read.length || new Set(good.map((one) => one.email)).size !== good.length) {
        // Said without what was typed: a code must never reach a log.
        ctx.addIssue({ code: "custom", message: "APPLE_REVIEW_SIGN_INS must be address:six digits, a comma between them, no address twice" });
        return z.NEVER;
      }
      return good;
    }),
});

export type AppConfig = Readonly<z.infer<typeof envSchema>>;

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const parsed = envSchema
    .refine((c) => !c.PACKAGED_FOOD_UPDATES || c.OPEN_FOOD_FACTS_CONTACT !== undefined, {
      path: ["OPEN_FOOD_FACTS_CONTACT"],
      message: "OPEN_FOOD_FACTS_CONTACT is required when PACKAGED_FOOD_UPDATES is on (their page asks every app for a contact)",
    })
    .refine((c) => c.NODE_ENV !== "production" || c.REDIS_URL !== undefined, {
      path: ["REDIS_URL"],
      message: "REDIS_URL is required in production (quotas/entitlement cache)",
    })
    .refine((c) => c.LIVE_LINES !== "apart" || c.REDIS_URL !== undefined, {
      path: ["REDIS_URL"],
      message: "REDIS_URL is required when LIVE_LINES is apart (the api tells the live server through Redis)",
    })
    .refine((c) => c.NODE_ENV !== "production" || c.RESEND_API_KEY !== undefined, {
      path: ["RESEND_API_KEY"],
      message: "RESEND_API_KEY is required in production (sign-in codes are emailed)",
    })
    .refine((c) => c.RESEND_API_KEY === undefined || c.EMAIL_FROM !== undefined, {
      path: ["EMAIL_FROM"],
      message: "EMAIL_FROM is required when RESEND_API_KEY is set",
    })
    .refine((c) => c.INVITE_EMAIL_FROM === undefined || c.RESEND_API_KEY !== undefined, {
      path: ["RESEND_API_KEY"],
      message: "RESEND_API_KEY is required when INVITE_EMAIL_FROM is set",
    })
    .refine((c) => new Set([c.APNS_KEY_FILE === undefined, c.APNS_KEY_ID === undefined, c.APNS_TEAM_ID === undefined]).size === 1, {
      path: ["APNS_KEY_FILE"],
      message: "APNS_KEY_FILE, APNS_KEY_ID and APNS_TEAM_ID are set together",
    })
    .refine(
      (c) =>
        new Set([
          c.APPLE_SIGN_IN_KEY_FILE === undefined,
          c.APPLE_SIGN_IN_KEY_ID === undefined,
          c.APPLE_SIGN_IN_TEAM_ID === undefined,
          c.APPLE_SIGN_IN_TOKENS_KEY === undefined,
        ]).size === 1,
      {
        path: ["APPLE_SIGN_IN_KEY_FILE"],
        message: "APPLE_SIGN_IN_KEY_FILE, APPLE_SIGN_IN_KEY_ID, APPLE_SIGN_IN_TEAM_ID and APPLE_SIGN_IN_TOKENS_KEY are set together",
      },
    )
    .refine((c) => c.NODE_ENV !== "production" || c.APPLE_SIGN_IN_KEY_FILE !== undefined, {
      path: ["APPLE_SIGN_IN_KEY_FILE"],
      message: "APPLE_SIGN_IN_KEY_FILE is required in production (deleting an account tells Apple to forget KWAZO, as Apple asks)",
    })
    .refine((c) => (c.TURNSTILE_SITE_KEY === undefined) === (c.TURNSTILE_SECRET_KEY === undefined), {
      path: ["TURNSTILE_SECRET_KEY"],
      message: "TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are set together",
    })
    .refine((c) => c.NODE_ENV !== "production" || c.TURNSTILE_SECRET_KEY !== undefined, {
      path: ["TURNSTILE_SECRET_KEY"],
      message: "TURNSTILE_SECRET_KEY is required in production (sign-in past an address's first 20 codes an hour, and the gym page's enquiry form)",
    })
    .refine((c) => c.NODE_ENV !== "production" || c.PAGES_ORIGIN === undefined || c.PAGES_ORIGIN.startsWith("https://"), {
      path: ["PAGES_ORIGIN"],
      message: "PAGES_ORIGIN must be https:// in production",
    })
    .refine((c) => c.NODE_ENV !== "production" || c.PHOTO_DIR !== undefined, {
      path: ["PHOTO_DIR"],
      message: "PHOTO_DIR is required in production (a gym page's photos)",
    })
    .refine((c) => c.NODE_ENV !== "production" || c.HEIGHTS_DIR !== undefined, {
      path: ["HEIGHTS_DIR"],
      message: "HEIGHTS_DIR is required in production (the height map's pieces, for a run's elevation gain)",
    })
    .refine((c) => c.NODE_ENV !== "production" || (c.HEIGHTS_COPERNICUS.startsWith("https://") && c.HEIGHTS_MAPZEN.startsWith("https://")), {
      path: ["HEIGHTS_COPERNICUS"],
      message: "HEIGHTS_COPERNICUS and HEIGHTS_MAPZEN must be https:// in production",
    })
    .refine((c) => c.NODE_ENV !== "production" || c.SUPPORT_EMAIL !== undefined, {
      path: ["SUPPORT_EMAIL"],
      message: "SUPPORT_EMAIL is required in production (the help address shown where members post)",
    })
    .refine((c) => (c.REVIEW_EMAIL === undefined) === (c.REVIEW_CODE === undefined), {
      path: ["REVIEW_CODE"],
      message: "REVIEW_EMAIL and REVIEW_CODE are set together",
    })
    .refine((c) => c.APPLE_REVIEW_SIGN_INS.every((one) => one.email !== c.REVIEW_EMAIL), {
      path: ["APPLE_REVIEW_SIGN_INS"],
      message: "APPLE_REVIEW_SIGN_INS must not hold Google's reviewers' address (REVIEW_EMAIL)",
    })
    .refine((c) => c.NODE_ENV !== "production" || c.APPLE_REVIEW_SIGN_INS.every((one) => one.email.endsWith(`@${new URL(c.WEB_ORIGIN).hostname}`)), {
      path: ["APPLE_REVIEW_SIGN_INS"],
      message: "APPLE_REVIEW_SIGN_INS may name only addresses at the website's own name",
    })
    .refine((c) => c.MAP_SOURCE !== "protomaps" || (c.MAP_PROTOMAPS_FILE !== undefined && c.MAP_PROTOMAPS_GLYPHS !== undefined), {
      path: ["MAP_PROTOMAPS_FILE"],
      message: "MAP_PROTOMAPS_FILE and MAP_PROTOMAPS_GLYPHS are required when MAP_SOURCE is protomaps",
    })
    .refine(
      (c) =>
        c.NODE_ENV !== "production" ||
        [c.MAP_PROTOMAPS_FILE, c.MAP_PROTOMAPS_GLYPHS].every((at) => at === undefined || at.startsWith("https://")),
      { path: ["MAP_PROTOMAPS_FILE"], message: "MAP_PROTOMAPS_FILE and MAP_PROTOMAPS_GLYPHS must be https:// in production" },
    )
    .refine((c) => (c.PADDLE_API_KEY === undefined) === (c.PADDLE_CLIENT_TOKEN === undefined), {
      path: ["PADDLE_CLIENT_TOKEN"],
      message: "PADDLE_API_KEY and PADDLE_CLIENT_TOKEN are set together",
    })
    .refine(
      (c) => c.NODE_ENV !== "production" || c.PADDLE_API_KEY === undefined || c.PADDLE_WEBHOOK_SECRET !== undefined,
      {
        path: ["PADDLE_WEBHOOK_SECRET"],
        message: "PADDLE_WEBHOOK_SECRET is required in production when Paddle is set up (renewals and cancels arrive by webhook)",
      },
    )
    .refine(
      (c) =>
        c.PADDLE_API_KEY === undefined ||
        c.PADDLE_API_KEY.startsWith(c.PADDLE_ENV === "sandbox" ? "pdl_sdbx_" : "pdl_live_"),
      { path: ["PADDLE_API_KEY"], message: "PADDLE_API_KEY belongs to the other Paddle environment" },
    )
    .refine(
      (c) =>
        c.PADDLE_CLIENT_TOKEN === undefined ||
        c.PADDLE_CLIENT_TOKEN.startsWith(c.PADDLE_ENV === "sandbox" ? "test_" : "live_"),
      { path: ["PADDLE_CLIENT_TOKEN"], message: "PADDLE_CLIENT_TOKEN belongs to the other Paddle environment" },
    )
    .refine((c) => (c.RAZORPAY_KEY_ID === undefined) === (c.RAZORPAY_KEY_SECRET === undefined), {
      path: ["RAZORPAY_KEY_SECRET"],
      message: "RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are set together",
    })
    .refine(
      (c) => c.NODE_ENV !== "production" || c.RAZORPAY_KEY_ID === undefined || c.RAZORPAY_WEBHOOK_SECRET !== undefined,
      {
        path: ["RAZORPAY_WEBHOOK_SECRET"],
        message: "RAZORPAY_WEBHOOK_SECRET is required in production when Razorpay is set up (renewals and failed payments arrive by webhook)",
      },
    )
    .refine((c) => (c.REVENUECAT_SECRET_KEY === undefined) === (c.REVENUECAT_WEBHOOK_SECRET === undefined), {
      path: ["REVENUECAT_WEBHOOK_SECRET"],
      message: "REVENUECAT_SECRET_KEY and REVENUECAT_WEBHOOK_SECRET are set together (a message is acted on only by asking RevenueCat)",
    })
    .refine((c) => (c.SQUARE_APPLICATION_ID === undefined) === (c.SQUARE_APPLICATION_SECRET === undefined), {
      path: ["SQUARE_APPLICATION_SECRET"],
      message: "SQUARE_APPLICATION_ID and SQUARE_APPLICATION_SECRET are set together",
    })
    .refine((c) => c.SQUARE_APPLICATION_ID === undefined || c.PAYMENT_TOKENS_KEY !== undefined, {
      path: ["PAYMENT_TOKENS_KEY"],
      message: "PAYMENT_TOKENS_KEY is required when Square is set up (a gym's tokens are kept locked)",
    })
    .refine(
      (c) =>
        [c.SQUARE_APPLICATION_ID, c.SQUARE_APPLICATION_SECRET].every(
          (value) => value === undefined || value.startsWith("sandbox-") === (c.SQUARE_ENV === "sandbox"),
        ),
      { path: ["SQUARE_APPLICATION_ID"], message: "SQUARE_APPLICATION_ID and SQUARE_APPLICATION_SECRET belong to the other Square environment" },
    )
    .refine((c) => (c.SQUARE_WEBHOOK_SIGNATURE_KEY === undefined) === (c.SQUARE_WEBHOOK_URL === undefined), {
      path: ["SQUARE_WEBHOOK_URL"],
      message: "SQUARE_WEBHOOK_SIGNATURE_KEY and SQUARE_WEBHOOK_URL are set together",
    })
    .refine(
      (c) => c.NODE_ENV !== "production" || c.SQUARE_APPLICATION_ID === undefined || c.SQUARE_WEBHOOK_SIGNATURE_KEY !== undefined,
      {
        path: ["SQUARE_WEBHOOK_SIGNATURE_KEY"],
        message: "SQUARE_WEBHOOK_SIGNATURE_KEY is required in production when Square is set up (a gym removing the app arrives by webhook)",
      },
    )
    .safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${issues}`);
  }
  return Object.freeze(parsed.data);
}
