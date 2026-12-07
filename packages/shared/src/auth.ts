// P2.1 — auth request/response contracts (R7.2: every shape lives once, here).
// Semantics ported from the audited backend-auth validators: email ≤254,
// password 8–128, one-time tokens ≤128 (authController.js:107,193,234,238).
// All request bodies are .strict() so unknown keys are rejected (Part IV #5).
import { z } from "zod";
import { checkinPhoneDayKeySchema } from "./checkinPhoneKey.js";
import { ROBOT_CHECK_TOKEN_MAX_CHARS } from "./robotCheck.js";
import { deviceKeySchema } from "./signInAlerts.js";

/** citext in the DB handles case; trim + lowercase here so rate-limit
 *  identifier keys and lookups agree on one canonical form. */
export const authEmailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const authPasswordSchema = z.string().min(8).max(128);

/** Raw one-time / opaque tokens are 32 random bytes hex-encoded (64 chars);
 *  the ≤128 ceiling is the audited validator's, kept as a hard cap. */
export const oneTimeTokenSchema = z.string().min(1).max(128);

export const registerRequestSchema = z
  .object({
    email: authEmailSchema,
    password: authPasswordSchema,
    displayName: z.string().trim().min(1).max(100),
  })
  .strict();
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const loginRequestSchema = z
  .object({ email: authEmailSchema, password: z.string().min(1).max(128) })
  .strict();
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const verifyEmailRequestSchema = z.object({ token: oneTimeTokenSchema }).strict();
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;

export const forgotPasswordRequestSchema = z.object({ email: authEmailSchema }).strict();
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z
  .object({ token: oneTimeTokenSchema, password: authPasswordSchema })
  .strict();
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

// ── sign-in by 6-digit email code (Kd ruling 2026-09-07, amended the same day:
// at most two codes a day per address; three since 2026-10-13) ───────────────

/** The rules the SERVER enforces and the SCREEN describes — one home, so the
 *  countdown a person watches and the refusal they get can never disagree. */
export const SIGN_IN_CODE_RULES = {
  /** A code is good for ten minutes. */
  ttlSeconds: 600,
  /** A resend is offered after sixty seconds. */
  resendAfterSeconds: 60,
  /** Three UNUSED codes per address per rolling day — the first and two
   *  resends (Kd 2026-10-13). A code that signed the person in does not count. */
  maxCodesPerDay: 3,
  /** Past those three, ONE more sign-in code goes out after the robot check, four in a
   *  day, then tomorrow (Kd 2026-10-27): a robot cannot run up the emails. A person who
   *  knows somebody's address and passes the check by hand can still use up that day's
   *  four; Kd chose that over more emails a day, and Google's sign-in is not counted. */
  maxCodesPerDayWithRobotCheck: 4,
  /** Five wrong guesses kill the code. */
  maxAttempts: 5,
} as const;

export const signInCodeSchema = z.string().regex(/^\d{6}$/, "six digits");

/** Sends from one internet address in an hour before the code needs the robot check. A
 *  gym's wi-fi or a phone company's gateway puts many people on one address (ROADMAP
 *  Stage 4 item 10); past this many, each send needs the check's answer instead of a
 *  refusal. */
export const SIGN_IN_FREE_SENDS_PER_ADDRESS = 20;

/** `robotToken`: Cloudflare Turnstile's answer, sent only once the server asked for it. */
export const sendCodeRequestSchema = z
  .object({ email: authEmailSchema, robotToken: z.string().min(1).max(ROBOT_CHECK_TOKEN_MAX_CHARS).optional() })
  .strict();
export type SendCodeRequest = z.infer<typeof sendCodeRequestSchema>;

/** The words the sign-in page shows around the robot check. */
export const SIGN_IN_ROBOT_WORDS = {
  /** Asked for: many people at this internet address asked for codes this hour. */
  robot_check: "One quick check that you're not a robot, then we'll send your code.",
  robot_failed: "We couldn't check that you're not a robot. Please try again.",
  /** The check's script did not load (an ad blocker, or a network that stops it). */
  robot_blocked: "The robot check didn't load. Turn off any ad blocker for this page and reload it, or sign in with Google.",
  robot_unavailable: "We couldn't send your code just now. Please try again in a minute.",
} as const;

/** The refusal that asks for the check, with the key its box draws with. */
export const signInRobotRefusalSchema = z.object({
  error: z.enum(["robot_check", "robot_failed"]),
  message: z.string(),
  robotCheckKey: z.string().min(1),
});
export type SignInRobotRefusal = z.infer<typeof signInRobotRefusalSchema>;

export const sendCodeResponseSchema = z.object({
  message: z.string(),
  resendAfterSeconds: z.number().int().nonnegative(),
  expiresInSeconds: z.number().int().positive(),
});
export type SendCodeResponse = z.infer<typeof sendCodeResponseSchema>;

/** Where a sign-in is made. A browser keeps it in httpOnly cookies; the phone app has no
 *  cookie, so it alone is sent its tokens in the reply (spec Part 3 §10.5; Part 6 §8). */
export const SESSION_CLIENTS = ["web", "phone"] as const;
export type SessionClient = (typeof SESSION_CLIENTS)[number];

/** SHARED COMPUTER (Kd, 2026-12-04): a browser sign-in made with "Shared computer" ticked ends once nobody has used
 *  it for `idleMinutes`, and the server refuses it by itself. The page asks "Still there?" `warnSeconds` before, and
 *  tells the server it is in use at most once every `reportEverySeconds` while somebody is using it. */
export const SHARED_COMPUTER_RULES = { idleMinutes: 30, warnSeconds: 60, reportEverySeconds: 60 } as const;

/** A FRESH CODE (the admin door, 2026-11-08; the Square account, 2026-12-05): a code emailed to the account and typed
 *  by THIS sign-in in the last `FRESH_CODE_MINUTES` — the code it signed in with, or one asked for since to confirm it's
 *  them. A Google sign-in is never fresh by itself. */
export const FRESH_CODE_MINUTES = 10;
/** The refusal a fresh code is needed for; the console answers it with the box that asks for one. */
export const FRESH_CODE_ERROR = "fresh_code_needed";

/** Confirm it's you: the code typed into the box. */
export const confirmCodeCheckRequestSchema = z.object({ code: signInCodeSchema }).strict();
export type ConfirmCodeCheckRequest = z.infer<typeof confirmCodeCheckRequestSchema>;

/** A code was emailed to the person's own address, named so the box can say where to look. */
export const confirmCodeSentResponseSchema = z
  .object({ email: z.string().min(3).max(254), resendAfterSeconds: z.number().int().positive(), expiresInSeconds: z.number().int().positive() })
  .strict();
export type ConfirmCodeSentResponse = z.infer<typeof confirmCodeSentResponseSchema>;

/** The code was right: this sign-in is fresh until `freshUntil`. */
export const confirmCodeCheckResponseSchema = z.object({ freshUntil: z.iso.datetime() }).strict();
export type ConfirmCodeCheckResponse = z.infer<typeof confirmCodeCheckResponseSchema>;

/** The box's words and the server's refusal, one set for both. */
export const FRESH_CODE_WORDS = {
  needed: "To continue, confirm it's you with a code sent to your email.",
  title: "Confirm it's you",
  sending: "Sending a code to your email…",
  sent: (email: string, what: string): string => `We sent a 6-digit code to ${email}. Enter it to ${what}.`,
  label: "6-digit code",
  confirm: "Confirm",
  cancel: "Cancel",
  resend: "Send a new code",
  resent: "We sent a new code.",
  sendFailed: "We couldn't send a code. Try again in a minute.",
} as const;

/** `client`: sent by the phone app only. A browser leaves it out. `sharedComputer`: the browser's
 *  "Shared computer" tick; never the phone's. */
export const verifyCodeRequestSchema = z
  .object({
    email: authEmailSchema,
    code: signInCodeSchema,
    client: z.literal("phone").optional(),
    sharedComputer: z.boolean().optional(),
    /** The phone app's own key (12f); a browser's is its cookie, never the body. */
    deviceKey: deviceKeySchema.optional(),
  })
  .strict()
  .refine((v) => !(v.client === "phone" && v.sharedComputer === true), {
    message: "a phone is never a shared computer",
    path: ["sharedComputer"],
  })
  .refine((v) => v.client === "phone" || v.deviceKey === undefined, {
    message: "only the phone app sends its own key",
    path: ["deviceKey"],
  });
export type VerifyCodeRequest = z.infer<typeof verifyCodeRequestSchema>;

export const changePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1).max(128),
    newPassword: authPasswordSchema,
  })
  .strict();
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

/** Minimal authenticated-user view (full profile is the users module, P2.2).
 *  No tokens anywhere in a body — cookies only (DECISIONS 2026-07-11). */
export const authUserSchema = z.object({
  id: z.uuid(),
  email: z.string().nullable(),
  displayName: z.string(),
  emailVerified: z.boolean(),
  locale: z.string(),
  units: z.string(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const authSessionResponseSchema = z.object({ user: authUserSchema });
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

/** Who is signed in, and whether this sign-in was made on a shared computer (the page then signs
 *  out by itself when nobody uses it: SHARED_COMPUTER_RULES). */
export const meResponseSchema = z.object({ user: authUserSchema, sharedComputer: z.boolean() });
export type MeResponse = z.infer<typeof meResponseSchema>;

/** A verified code signs you in AND creates the account if the address is new
 *  — the Get started screen greets a new account differently ("your account
 *  is ready") from a returning one, and nothing else reads it. `sharedComputer`: a browser's
 *  sign-in only, as in `meResponseSchema`. */
export const verifyCodeResponseSchema = z.object({
  user: authUserSchema,
  isNewAccount: z.boolean(),
  sharedComputer: z.boolean().optional(),
});
export type VerifyCodeResponse = z.infer<typeof verifyCodeResponseSchema>;

// ── the phone app's sign-in (ROADMAP Stage 5 item 12; spec Part 3 §10.5) ─────────────

/** The phone keeps the refresh token in its own key store and the access token in memory. */
export const phoneSessionTokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: oneTimeTokenSchema,
});
export type PhoneSessionTokens = z.infer<typeof phoneSessionTokensSchema>;

export const verifyCodePhoneResponseSchema = verifyCodeResponseSchema.extend({ tokens: phoneSessionTokensSchema });
export type VerifyCodePhoneResponse = z.infer<typeof verifyCodePhoneResponseSchema>;

/** Sign in with Google on the phone (item 12d). The server hands out a one-time word that
 *  Google writes into its answer, so each answer from Google signs in once, and the client
 *  id the phone asks Google with: the server's own, so the two never differ. */
export const googlePhoneStartResponseSchema = z.object({ nonce: oneTimeTokenSchema, clientId: z.string().min(1).max(200) });
export type GooglePhoneStartResponse = z.infer<typeof googlePhoneStartResponseSchema>;

/** Google's signed answer as the phone got it; the server checks it, never the phone. */
export const googlePhoneSignInRequestSchema = z
  .object({ idToken: z.string().min(1).max(8192), deviceKey: deviceKeySchema.optional() })
  .strict();
export type GooglePhoneSignInRequest = z.infer<typeof googlePhoneSignInRequestSchema>;

/** The phone's own refresh and sign-out: its token travels in the body, never a cookie. A refresh also sends the phone's
 *  own key (12f), so a phone signed in before it kept one is learned quietly, as a browser is on its refresh. */
export const phoneRefreshRequestSchema = z
  .object({ refreshToken: oneTimeTokenSchema, deviceKey: deviceKeySchema.optional() })
  .strict();
export type PhoneRefreshRequest = z.infer<typeof phoneRefreshRequestSchema>;

export const phoneRefreshResponseSchema = z.object({ tokens: phoneSessionTokensSchema });
export type PhoneRefreshResponse = z.infer<typeof phoneRefreshResponseSchema>;

/** The refresh refusal an older phone gets once its account is signed in on another
 *  phone, with the sentence its sign-in screen shows. */
export const SIGNED_IN_ELSEWHERE = {
  error: "signed_in_elsewhere",
  message: "You were signed out because your account was signed in on another phone.",
} as const;

/** What the phone app keeps in the phone's own key store between openings: its refresh
 *  token and whose it is, so the app opens signed in with no internet. `signUpNote`: what of
 *  "Before you start" the server has said this account gave, once it said so, so a person who
 *  gave it is not stopped there when the phone has no internet. */
export const phoneKeptSessionSchema = z.object({
  refreshToken: oneTimeTokenSchema,
  user: authUserSchema,
  // The note's version alone, as phones kept it before 14e-i, or Before you start's whole mark
  // (`START_VERSION`: "v5|2026-12-05|2026-12-05|v1"). A mark the phone cannot read signs nobody out:
  // the shape stays loose enough to take both, and the gate asks the server whenever it differs.
  signUpNote: z
    .string()
    .regex(/^v\d{1,4}(\|\d{4}-\d{2}-\d{2}\|\d{4}-\d{2}-\d{2}\|v\d{1,4})?$/)
    .optional(),
  /** The server has said this person finished setup, so the tabs open with no internet. */
  setupDone: z.boolean().optional(),
  /** This sign-in's keys for passes with no signal, today's and tomorrow's (`checkinPhoneKeyResponseSchema`). */
  passKeys: z.array(checkinPhoneDayKeySchema).max(2).optional(),
  /** The last places the server answered held at least one the person belongs to. */
  belongs: z.boolean().optional(),
  /** The units were chosen on this phone (Settings, setup, or a first setup's own), so a setup in
   *  front of the tabs keeps them rather than the phone's country's. */
  unitsChosen: z.boolean().optional(),
});
export type PhoneKeptSession = z.infer<typeof phoneKeptSessionSchema>;

/** What the phone keeps after a Sign out the server has not heard yet (no signal): the sign-ins to end,
 *  told again at each opening, each return to the app and before each sign-in until the server answers.
 *  Until then each stays open on the server, and its phone notifications with it (18b-i round one, H1).
 *  Several, so a second person's Sign out with no signal never writes over the first's; an older copy
 *  of the app wrote one. */
export const PHONE_SIGN_OUTS_OWED_MAX = 10;
export const phoneSignOutOwedSchema = z
  .object({ signOutOwed: z.union([oneTimeTokenSchema.transform((one) => [one]), z.array(oneTimeTokenSchema).max(PHONE_SIGN_OUTS_OWED_MAX)]) })
  .strict();
export type PhoneSignOutOwed = z.infer<typeof phoneSignOutOwedSchema>;

/** A code asked for on the phone, kept while the person fetches it from their email (12e): if Android closes the app
 *  meanwhile, it reopens on the code step, for as long as the code is good (Kd). Never the code itself. */
export const PHONE_CODE_WAITING_SECONDS = SIGN_IN_CODE_RULES.ttlSeconds;
export const phoneCodeWaitingSchema = z
  .object({
    email: authEmailSchema,
    /** When the code was asked for, and when Resend may be pressed, in the phone's milliseconds. */
    sentAt: z.number().int().nonnegative(),
    resendAt: z.number().int().nonnegative(),
    /** `too-soon`: the server refused inside its gap, so the person has an earlier code. */
    arrival: z.enum(["sent", "too-soon"]),
  })
  .strict();
export type PhoneCodeWaiting = z.infer<typeof phoneCodeWaitingSchema>;

/** A refusal as this api words it: `message` is written for people, and `retryAfterSeconds`
 *  is the server's own wait. The phone app reads every refusal through this. */
export const apiRefusalSchema = z.object({
  error: z.string().min(1),
  message: z.string(),
  retryAfterSeconds: z.number().int().positive().optional(),
  /** Sent with `robot_check` and `robot_failed`: the key the robot check's box draws with. */
  robotCheckKey: z.string().min(1).max(100).optional(),
});
export type ApiRefusal = z.infer<typeof apiRefusalSchema>;

export const registerResponseSchema = z.object({
  userId: z.uuid(),
  message: z.string(),
});
export type RegisterResponse = z.infer<typeof registerResponseSchema>;
