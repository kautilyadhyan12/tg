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
/** A change made within this many minutes of an earlier one by the same person at the business waits, and every owner
 *  gets one email listing the run (Kd, 2026-12-06): owners are told of all of them, never flooded. Never a Square change. */
export const OWNER_ALERT_SUMMARY_MINUTES = 10;
/** The changes a summary lists by name, the first of each kind before any repeat; the rest are counted. */
export const OWNER_ALERT_SUMMARY_SHOWN = 10;

/** The link's token: 64 hex characters, after "#" in the page's address. */
export const ownerAlertLinkRequestSchema = z
  .object({ token: z.string().regex(/^[0-9a-f]{64}$/) })
  .strict();
export type OwnerAlertLinkRequest = z.infer<typeof ownerAlertLinkRequestSchema>;

/** Where the change is put right, for an owner who signs in: the Square account in Settings, the tax numbers on Sell, the
 *  Staff tab, or Staff activity for a download, which cannot be taken back. */
export const OWNER_ALERT_PUT_BACK = ["payments", "details", "staff", "activity"] as const;
export type OwnerAlertPutBack = (typeof OWNER_ALERT_PUT_BACK)[number];

const alertFacts = {
  business: z.string().min(1).max(200),
  gymSlug: z.string().min(1).max(200),
  /** Who did it, as the business's staff list names them. */
  actor: z.string().min(1).max(200),
  /** The person the link was sent to did it themselves. */
  isYou: z.boolean(),
  /** What was done, as Staff activity says it: "Disconnected Square “Iron House LLC”". A summary's first change. */
  line: z.string().min(1).max(500),
  /** A summary's other listed changes, oldest first; empty for one change. */
  more: z.array(z.string().min(1).max(500)).max(OWNER_ALERT_SUMMARY_SHOWN - 1),
  /** How many changes it is about: 1, or a summary's count, which can be more than are listed. */
  total: z.number().int().min(1),
  at: z.iso.datetime(),
  /** A summary's last change; null for one change. */
  lastAt: z.iso.datetime().nullable(),
  timeZone: z.string().min(1).max(64),
  /** "Chrome on Windows" (a summary's devices, a few, joined); null when the server did not see it. */
  browser: z.string().min(1).max(200).nullable(),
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
  /** `no_access`: KWAZO has closed the business, or blocked the person the link was sent to. Signing in tells them which. */
  z.object({ state: z.literal("closed"), reason: z.enum(["expired", "not_owner", "no_access"]) }).strict(),
]);
export type OwnerAlertPage = z.infer<typeof ownerAlertPageSchema>;

/** "Disconnected Square" → "disconnected Square", after a name. */
export const lowerFirst = (line: string): string => (line === "" ? line : `${line.charAt(0).toLowerCase()}${line.slice(1)}`);

/** Another owner signed this person out earlier: "Ben Test signed Ana Test out of all devices on 5 Dec 2026 at 2:10 pm."
 *  Outside the word set, as it takes three parts (the sweep of every word set calls a set's functions with two). */
export const ownerAlertDoneBefore = (who: string, actor: string, when: string): string => `${who} signed ${actor} out of all devices on ${when}.`;

/** The email's and the page's words, one set, in the pattern security emails use (Google's and Microsoft's security
 *  alerts): "Security alert", the activity's facts, then "Was this you?" with a Yes and a No. */
export const OWNER_ALERT_WORDS = {
  subject: (business: string): string => `Security alert for ${business}`,
  preheaderYou: (line: string): string => `Activity on your account: ${lowerFirst(line)}.`,
  preheaderOther: (actor: string, line: string): string => `${actor} ${lowerFirst(line)}.`,
  heading: "Security alert",
  noticedYou: "We noticed this activity on your KWAZO account.",
  noticedOther: (business: string): string => `We noticed this activity at ${business}.`,
  // A summary: one person's run of changes in a few minutes, after the first was emailed on its own.
  noticedManyYou: (count: number): string => `We noticed ${String(count)} changes on your KWAZO account.`,
  noticedManyOther: (count: number, business: string): string => `We noticed ${String(count)} changes at ${business}.`,
  preheaderManyYou: (count: number): string => `Activity on your account: ${String(count)} changes.`,
  preheaderManyOther: (actor: string, count: number): string => `${actor} made ${String(count)} changes.`,
  changes: "Changes",
  moreChanges: (count: number): string => `And ${String(count)} more, all listed in Staff activity.`,
  detailsTitle: "Activity",
  who: "Who",
  what: "What",
  business: "Business",
  when: "When",
  browser: "Device",
  noBrowser: "Not recorded",
  you: "You",
  knownYou: "If this was you, you don't need to do anything.",
  knownOther: "If you know about this, you don't need to do anything.",
  askYou: "If it wasn't you, someone may be using your KWAZO account. Review this activity and we'll help you secure your account.",
  askOther: (actor: string): string => `If you don't, review this activity. You can sign ${actor} out of KWAZO on all devices.`,
  button: "Review activity",
  linkDays: `This link works for ${String(OWNER_ALERT_LINK_DAYS)} days.`,
  footer: (business: string): string => `Sent by KWAZO to the owners of ${business}.`,
  why: (business: string): string => `You're receiving this security email because you're an owner of ${business} on KWAZO.`,
  // The page the button opens.
  pageTitleYou: "Was this you?",
  pageTitleOther: "Do you recognise this activity?",
  yesYou: "Yes, it was me",
  noYou: "No, secure my account",
  yesOther: "Yes, I recognise it",
  noOther: (actor: string): string => `No, sign ${actor} out`,
  noExplainYou: "If you choose No, we'll sign your account out of KWAZO on all devices. You can sign in again with a new code sent to your email.",
  noExplainOther: (actor: string): string =>
    `If you choose No, we'll sign ${actor} out of KWAZO on all devices. They can sign in again only with a new code sent to their email.`,
  confirmed: "Thanks for confirming. You don't need to do anything, and you can close this page.",
  doneYou: "You're signed out of KWAZO on all devices.",
  doneOther: (actor: string): string => `${actor} is signed out of KWAZO on all devices.`,
  doneBeforeYou: (actor: string, when: string): string => `You signed ${actor} out of all devices on ${when}.`,
  /** Another owner signed out the person reading. */
  doneBeforeByOther: (who: string, when: string): string => `${who} signed you out of all devices on ${when}.`,
  /** The person who made the change pressed No on their own alert earlier: dated, since they may have signed in since. */
  doneBeforeSelf: (when: string): string => `You signed out of KWAZO on all devices on ${when}.`,
  stopFailed: "We couldn't complete this. Try again.",
  loadFailed: "We couldn't load this page. Try again.",
  tryAgain: "Try again",
  nextTitle: "What to do next",
  putRight: {
    payments: "Check Square in Settings, under Payments. Connect your own Square account again, or disconnect one you don't recognise.",
    details: "Check your registered name and the numbers on your receipts on the Sell page, under Tax. Correct or remove anything you don't recognise.",
    staff: "Check your owners and staff on the Staff tab. Change or remove anyone you don't recognise.",
    activity: "A downloaded list can't be taken back. Check what else was done in Staff activity.",
  } satisfies Record<OwnerAlertPutBack, string>,
  putRightButton: {
    payments: "Open Payments",
    details: "Open Taxes",
    staff: "Open the Staff tab",
    activity: "Open Staff activity",
  } satisfies Record<OwnerAlertPutBack, string>,
  signInFirst: "You'll be asked to sign in if you aren't already.",
  expiredTitle: "This link has expired",
  expired: `Links in these emails work for ${String(OWNER_ALERT_LINK_DAYS)} days. To check your business, sign in to KWAZO.`,
  notOwnerTitle: "This link no longer works",
  notOwner: "Only an owner of the business can use it.",
  noAccess: "Sign in to KWAZO to see why.",
  notValidTitle: "This link isn't valid",
  notValid: "Open the whole link from the email, or sign in to KWAZO to check your business.",
  signIn: "Sign in",
} as const;
