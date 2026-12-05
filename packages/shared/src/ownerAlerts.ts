// OWNERS TOLD OF RISKY CHANGES (Kd, 2026-12-04; rulings/2026-12-05-owner-alerts.md). When somebody connects, changes or
// disconnects the business's Square account, downloads its member list, adds or removes an owner, or changes what staff
// may do, every owner with a proved address is emailed at once: who, what, when, and the browser it was done in. The
// email's button opens a page whose one button signs that person out of KWAZO everywhere, and says where to put the
// change right. The server's half is `apps/api/src/modules/orgs/ownerAlerts`.
import { z } from "zod";

/** How long the email's button works. */
export const OWNER_ALERT_LINK_DAYS = 7;
/** How long an alert is kept, then deleted with its emails (the Privacy Policy says so). */
export const OWNER_ALERT_KEEP_DAYS = 30;

/** The link's token: 64 hex characters, after "#" in the page's address. */
export const ownerAlertLinkRequestSchema = z
  .object({ token: z.string().regex(/^[0-9a-f]{64}$/) })
  .strict();
export type OwnerAlertLinkRequest = z.infer<typeof ownerAlertLinkRequestSchema>;

/** Where the change is put right, for an owner who signs in: the Square account in Settings, the Staff tab, or
 *  Staff activity for a download, which cannot be taken back. */
export const OWNER_ALERT_PUT_BACK = ["payments", "staff", "activity"] as const;
export type OwnerAlertPutBack = (typeof OWNER_ALERT_PUT_BACK)[number];

const alertFacts = {
  business: z.string().min(1).max(200),
  gymSlug: z.string().min(1).max(200),
  /** Who did it, as the business's staff list names them. */
  actor: z.string().min(1).max(200),
  /** The person the link was sent to did it themselves. */
  isYou: z.boolean(),
  /** What was done, as Staff activity says it: "Disconnected Square “Iron House LLC”". */
  line: z.string().min(1).max(500),
  at: z.iso.datetime(),
  timeZone: z.string().min(1).max(64),
  /** "Chrome on Windows"; null when the server did not see it. */
  browser: z.string().min(1).max(80).nullable(),
  putBack: z.enum(OWNER_ALERT_PUT_BACK),
};

export const ownerAlertPageSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("open"), ...alertFacts }).strict(),
  z
    .object({
      state: z.literal("done"),
      ...alertFacts,
      /** Who pressed it: null for the person reading, or when that account is gone. */
      stoppedBy: z.string().min(1).max(200).nullable(),
      stoppedAt: z.iso.datetime(),
      /** This press did it, rather than an earlier one. */
      justNow: z.boolean(),
    })
    .strict(),
  z.object({ state: z.literal("closed"), reason: z.enum(["expired", "not_owner"]) }).strict(),
]);
export type OwnerAlertPage = z.infer<typeof ownerAlertPageSchema>;

/** "Disconnected Square" → "disconnected Square", after a name. */
export const lowerFirst = (line: string): string => (line === "" ? line : `${line.charAt(0).toLowerCase()}${line.slice(1)}`);

// The three sentences made of three parts are functions of their own, outside the word set below, so the sweep of every
// word set (`kindFreeSentences.test.ts`, which calls a word set's functions with two words) reads them whole.
/** The email's subject: "Iron House: Ana Test removed Mia Test from the staff". */
export const ownerAlertSubject = (business: string, who: string, line: string): string => `${business}: ${who} ${lowerFirst(line)}`;
/** "Ana Test removed Mia Test from the staff at Iron House." */
export const ownerAlertHappened = (actor: string, line: string, business: string): string => `${actor} ${lowerFirst(line)} at ${business}.`;
/** Another owner signed this person out earlier. */
export const ownerAlertDoneBefore = (who: string, actor: string, when: string): string => `${who} signed ${actor} out of KWAZO everywhere on ${when}.`;

/** The email's and the page's words, one set. */
export const OWNER_ALERT_WORDS = {
  heading: (business: string): string => `A change at ${business}`,
  detailsTitle: "What happened",
  who: "Who",
  what: "What",
  when: "When",
  browser: "Browser",
  noBrowser: "Not recorded",
  you: "You",
  known: "If you know about this change, there's nothing you need to do.",
  otherAsk: (actor: string): string =>
    `If you don't, press Sign ${actor} out. It signs ${actor} out of KWAZO on every computer and phone, and shows you how to put the change right.`,
  youAsk: "If it wasn't you, someone may be using your KWAZO profile. Press This wasn't me to sign your profile out of KWAZO everywhere, then sign in again with a new code.",
  otherButton: (actor: string): string => `Sign ${actor} out`,
  youButton: "This wasn't me",
  linkDays: `The button works for ${String(OWNER_ALERT_LINK_DAYS)} days.`,
  footer: (business: string): string => `Sent by KWAZO to the owners of ${business}.`,
  why: (business: string): string => `You're receiving this because you're an owner of ${business} on KWAZO, and KWAZO tells every owner about changes like this one.`,
  // The page the button opens.
  pageTitleOther: (actor: string): string => `Sign ${actor} out of KWAZO?`,
  pageTitleYou: "Sign out of KWAZO everywhere?",
  happenedYou: (line: string, business: string): string => `You ${lowerFirst(line)} at ${business}.`,
  otherExplain: (actor: string): string =>
    `This signs ${actor} out of KWAZO on every computer and phone. They can sign in again only with a new code sent to their email.`,
  youExplain: "If this wasn't you, someone may be using your KWAZO profile. Sign out everywhere, then sign in again with a new code sent to your email.",
  otherPress: (actor: string): string => `Sign ${actor} out everywhere`,
  youPress: "Sign out everywhere",
  closeIfKnown: "If you know about this change, you can close this page.",
  doneOther: (actor: string): string => `${actor} is signed out of KWAZO everywhere.`,
  doneYou: "You're signed out of KWAZO everywhere.",
  doneBeforeYou: (actor: string, when: string): string => `You signed ${actor} out of KWAZO everywhere on ${when}.`,
  /** Another owner signed out the person reading. */
  doneBeforeByOther: (who: string, when: string): string => `${who} signed you out of KWAZO everywhere on ${when}.`,
  stopFailed: "We couldn't sign them out. Try again.",
  loadFailed: "We couldn't load this page. Try again.",
  tryAgain: "Try again",
  putRightTitle: "Put it right",
  putRight: {
    payments: "Check Square in Settings, under Payments. Connect your own Square account again, or disconnect one you don't recognise.",
    staff: "Check your owners and staff on the Staff tab. Change or remove anyone you don't recognise.",
    activity: "A downloaded list can't be taken back. Check what else was done in Staff activity.",
  } satisfies Record<OwnerAlertPutBack, string>,
  putRightButton: {
    payments: "Open Payments",
    staff: "Open the Staff tab",
    activity: "Open Staff activity",
  } satisfies Record<OwnerAlertPutBack, string>,
  signInFirst: "You'll be asked to sign in if you aren't already.",
  expiredTitle: "This link has expired",
  expired: `The button in these emails works for ${String(OWNER_ALERT_LINK_DAYS)} days. To check your business, sign in to KWAZO.`,
  notOwnerTitle: "This link no longer works",
  notOwner: "Only an owner of the business can use it.",
  notValidTitle: "This link isn't valid",
  notValid: "Open the whole link from the email, or sign in to KWAZO to check your business.",
  signIn: "Sign in",
} as const;
