// AN EMAIL WHEN AN ACCOUNT SIGNS IN ON A NEW BROWSER OR PHONE (Kd, 2026-12-06; rulings/2026-12-06-new-sign-in-alert.md).
// Whoever signs in on a browser or phone their account has never used is emailed at once: when, the device, and how
// they signed in. The email's button opens a page that asks "Was this you?"; its No signs the account out of KWAZO
// everywhere and says how to put it right. The words are the industry's own (Google's, Microsoft's, Netflix's and
// Zoho's new sign-in alerts). The server's half is `apps/api/src/modules/signInAlerts`.
import { z } from "zod";

/** How long the email's button works. */
export const SIGN_IN_ALERT_LINK_DAYS = 7;
/** How long an alert is kept, then deleted (the Privacy Policy says so). */
export const SIGN_IN_ALERT_KEEP_DAYS = 30;
/** A browser that has not signed in or stayed signed in for this long is forgotten: 400 days, the longest a browser
 *  keeps a cookie. */
export const KNOWN_BROWSER_KEEP_DAYS = 400;
/** The most alerts one account is sent in a rolling day. */
export const SIGN_IN_ALERTS_PER_DAY = 10;

export const SIGN_IN_ALERT_METHODS = ["code", "google", "apple"] as const;
export type SignInAlertMethod = (typeof SIGN_IN_ALERT_METHODS)[number];
export const SIGN_IN_ALERT_CLIENTS = ["web", "phone"] as const;
export type SignInAlertClient = (typeof SIGN_IN_ALERT_CLIENTS)[number];

/** The phone app's own key (ROADMAP Stage 5 item 12f): 32 random bytes written in hex, made once and kept in the
 *  phone's key store through sign-outs, and sent with each sign-in and refresh, so the phone is told apart as a browser
 *  is by its cookie. Never a credential: the server keeps only its SHA-256. */
export const deviceKeySchema = z.string().regex(/^[0-9a-f]{64}$/);

/** The link's token: 64 hex characters, after "#" in the page's address. */
export const signInAlertLinkRequestSchema = z
  .object({ token: z.string().regex(/^[0-9a-f]{64}$/) })
  .strict();
export type SignInAlertLinkRequest = z.infer<typeof signInAlertLinkRequestSchema>;

const alertFacts = {
  /** The account's email address, where its sign-in codes go. */
  account: z.string().min(1).max(320),
  at: z.iso.datetime(),
  /** "Chrome on Windows", "KWAZO app on Android"; null when the server did not see it. */
  device: z.string().min(1).max(80).nullable(),
  method: z.enum(SIGN_IN_ALERT_METHODS),
  client: z.enum(SIGN_IN_ALERT_CLIENTS),
  /** The server told this device apart and had not seen it on the account: a browser always, the phone app when it
   *  sent its own key (12f). False for a phone app that sent none, which is told of each sign-in. */
  newDevice: z.boolean(),
};

export const signInAlertPageSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("open"), ...alertFacts }).strict(),
  z
    .object({
      state: z.literal("done"),
      ...alertFacts,
      stoppedAt: z.iso.datetime(),
      /** This press did it, rather than an earlier one. */
      justNow: z.boolean(),
    })
    .strict(),
  z.object({ state: z.literal("closed"), reason: z.literal("expired") }).strict(),
]);
export type SignInAlertPage = z.infer<typeof signInAlertPageSchema>;

/** The email's and the page's words, one set. */
export const SIGN_IN_ALERT_WORDS = {
  subject: "New sign-in to your KWAZO account",
  preheader: (device: string): string => `We noticed a new sign-in on ${device}.`,
  preheaderNoDevice: "We noticed a new sign-in to your KWAZO account.",
  heading: "New sign-in to your account",
  /** `newDevice`: the server told the device apart (a browser, or the phone app with its own key, 12f). A phone app
   *  that sends no key is told of each sign-in, so nothing is said about the phone. */
  noticed: (newDevice: boolean): string =>
    newDevice
      ? "We noticed a new sign-in to your KWAZO account on a device you haven't used before."
      : "We noticed a new sign-in to your KWAZO account in the KWAZO app.",
  detailsTitle: "Sign-in details",
  account: "Account",
  when: "When",
  device: "Device",
  method: "Signed in with",
  methods: { code: "Email code", google: "Google", apple: "Apple" } satisfies Record<SignInAlertMethod, string>,
  noDevice: "Not recorded",
  /** The phone app, as the Device line names it: "KWAZO app", or "KWAZO app on Android". */
  phoneApp: "KWAZO app",
  known: "If this was you, you don't need to do anything.",
  ask: "If it wasn't you, someone may have access to your account. Review this activity and we'll help you secure your account.",
  button: "Review activity",
  linkDays: `This link works for ${String(SIGN_IN_ALERT_LINK_DAYS)} days.`,
  footer: (email: string): string => `Sent by KWAZO to ${email}.`,
  why: "You received this email to let you know about important activity on your KWAZO account.",
  // The page the button opens.
  pageTitle: "Was this you?",
  yes: "Yes, it was me",
  no: "No, secure my account",
  noExplain: "If you choose No, we'll sign your account out of KWAZO on all devices.",
  confirmed: "Thanks for confirming. You don't need to do anything, and you can close this page.",
  done: "You're signed out of KWAZO on all devices.",
  doneBefore: (when: string): string => `You signed out of KWAZO on all devices on ${when}.`,
  nextTitle: "What to do next",
  next: {
    code: (email: string): string =>
      `Your sign-in codes are sent to ${email}. Change the password for that email account so only you can read it, then sign in to KWAZO again.`,
    google: (email: string): string =>
      `This sign-in used the Google Account ${email}. Secure your Google Account, then sign in to KWAZO again.`,
    // The account's address may be one Apple hides and forwards, which is not the Apple Account's own: it is not named.
    apple: (): string => "This sign-in used Sign in with Apple. Secure your Apple Account, then sign in to KWAZO again.",
  } satisfies Record<SignInAlertMethod, (email: string) => string>,
  stopFailed: "We couldn't complete this. Try again.",
  loadFailed: "We couldn't load this page. Try again.",
  tryAgain: "Try again",
  expiredTitle: "This link has expired",
  expired: `Links in these emails work for ${String(SIGN_IN_ALERT_LINK_DAYS)} days. To check your account, sign in to KWAZO.`,
  notValidTitle: "This link isn't valid",
  notValid: "Open the whole link from the email, or sign in to KWAZO to check your account.",
} as const;
