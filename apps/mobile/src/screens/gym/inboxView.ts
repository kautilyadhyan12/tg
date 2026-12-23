import { CARD_REQUEST_MESSAGE_KIND, GYM_MESSAGE_KEPT_DAYS, inboxAge, reviewLinkSchema, unreadBadge, type GymInboxKind, type GymInboxMessage } from "@app/shared";

// A member's inbox from their place, as the phone draws it (spec Part 3 §16.1; ROADMAP Stage 5 item 18a). The words
// are the browser's own, from @app/shared; this file only adds what the phone draws differently.

export const inboxPath = (gymId: string) => `/v1/orgs/${encodeURIComponent(gymId)}/inbox`;
export const inboxReadPath = (gymId: string) => `${inboxPath(gymId)}/read`;
export const inboxSwitchPath = (gymId: string) => `${inboxPath(gymId)}/switches`;

export const INBOX_NOT_READ = "Couldn’t load your messages.";
export const LINK_NOT_OPENED = "No app on this phone can open that.";
export const SWITCH_NOT_SAVED = "We couldn’t change that. Please try again.";

/** An inbox with nothing in it (43f-ii): its box's two lines and its button. */
export const NO_MESSAGES = "No messages yet";
export const emptyInboxSoft = (gymName: string) => `When ${gymName} sends you one, it shows up here. Messages stay for ${String(GYM_MESSAGE_KEPT_DAYS)} days.`;
export const CHOOSE_WHAT = "Choose what they can send you";
/** "just now" under a message reads "Just now". */
export const whenLine = (when: string) => `${when.charAt(0).toUpperCase()}${when.slice(1)}`;

export interface InboxRow {
  id: string;
  /** What the message is about, in two or three words. */
  about: string;
  body: string;
  when: string | null;
  isNew: boolean;
  /** The gym's review page, for Ask for a review; null for every other message. */
  link: string | null;
  /** The place asked for a card (18d-vii): Add card under it opens My membership there, on Add card (20l). */
  addCard: boolean;
}

/** One message as the list draws it. Only a plain https page is ever a button: the server's own rule, read again. */
export function inboxRow(message: GymInboxMessage, nowMs: number): InboxRow {
  const link = message.kind === "review" && reviewLinkSchema.safeParse(message.link).success ? message.link : null;
  return { id: message.id, about: MESSAGE_ABOUT[message.kind], body: message.body, when: inboxAge(message.sentAt, nowMs), isNew: !message.read, link, addCard: message.kind === CARD_REQUEST_MESSAGE_KIND };
}

/** What a screen reader hears for a place's Inbox button. */
export function inboxButtonSay(gymName: string, unread: number): string {
  const badge = unreadBadge(unread);
  if (badge === null) return `Inbox at ${gymName}`;
  return `Inbox at ${gymName}, ${unread === 1 ? "1 new message" : `${badge} new messages`}`;
}

/** Each place's count of new messages, as the dot and the Inbox buttons read it. `counts`: from the newest read of
 *  the places to answer, numbered `applied`; `said`: what an Inbox said since, with the number of reads started then. */
export interface UnreadCounts {
  applied: number;
  counts: Readonly<Record<string, number>>;
  said: Readonly<Record<string, { unread: number; after: number }>>;
}

export const NO_COUNTS: UnreadCounts = { applied: 0, counts: {}, said: {} };

/** A read of the places answered: an older read than one already taken changes nothing, and what an Inbox said after
 *  this read started stays, for the read's count was worked out before it. */
export function placesAnswered(was: UnreadCounts, number: number, orgs: readonly { id: string; isMember: boolean; newMessages: number }[]): UnreadCounts {
  if (number < was.applied) return was;
  return {
    applied: number,
    counts: Object.fromEntries(orgs.filter((org) => org.isMember).map((org) => [org.id, org.newMessages])),
    said: Object.fromEntries(Object.entries(was.said).filter(([, one]) => one.after >= number)),
  };
}

/** A place's Inbox said its count; `started`: the reads of the places started by then. */
export function inboxAnswered(was: UnreadCounts, gymId: string, unread: number, started: number): UnreadCounts {
  return { ...was, said: { ...was.said, [gymId]: { unread, after: started } } };
}

/** A place's count, or null before the places are read. */
export function placeUnread(now: UnreadCounts, gymId: string): number | null {
  return now.said[gymId]?.unread ?? now.counts[gymId] ?? null;
}

/** All the places' new messages together: the Gym tab's dot is lit while there are any. */
export function allUnread(now: UnreadCounts): number {
  return Object.keys(now.counts).reduce((sum, gymId) => sum + (placeUnread(now, gymId) ?? 0), 0);
}

// What a message is about, over its words (44c, Kd's drawing). A kind added to the server's list does not build until it is
// named here. A reminder is for a class or a personal training session, and an ending for a membership or a class pack, so
// neither name says which: the words under it do.
export const MESSAGE_ABOUT: Readonly<Record<GymInboxKind, string>> = {
  birthday: "Happy birthday",
  welcome: "Welcome",
  trial_check_in: "Your trial",
  trial_ending: "Your trial",
  membership_ending: "Ending soon",
  payment_overdue: "Payment overdue",
  milestone: "A milestone",
  miss_you: "We miss you",
  review: "A review",
  class_reminder: "Reminder",
  group: "News",
  referral_gift: "Your gift",
  card_request: "Add a card",
};

/** When a message came, as the row draws it: "3" over "hours ago"; "Now" alone. */
export function whenParts(when: string | null): { big: string; small: string | null } | null {
  if (when === null) return null;
  const [number = "", ...rest] = when.split(" ");
  return /^\d+$/.test(number) && rest.length > 0 ? { big: number, small: rest.join(" ") } : { big: when === "just now" ? "Now" : whenLine(when), small: null };
}

/** A message of more lines than this is cut to three; a fourth line alone is shown, since More would show only it. */
export const LINES_WHOLE = 4;
export const LINES_SHOWN = 3;
/** How wide "… More" is at the end of the third line, at the usual text. */
export const MORE_WIDE = 54;

/** A line of words as the phone laid it out, and how wide it came out. */
export interface LaidLine {
  text: string;
  width: number;
}

/** A long message's first three lines, as the phone laid them out in a box `box` wide, ending at a whole word where More needs
 *  the room; null for one that is shown whole. A short third line ("25 Dec") has the room already and loses nothing. */
export function cutToLines(lines: readonly LaidLine[], box: number, more: number): string | null {
  if (lines.length <= LINES_WHOLE) return null;
  const kept = lines.slice(0, LINES_SHOWN);
  const before = kept.slice(0, -1).map((line) => line.text).join("");
  const third = kept.at(-1);
  const words = (third?.text ?? "").trimEnd();
  const room = box - more;
  let last = words;
  if (third !== undefined && third.width > room) {
    const letters = Array.from(words);
    const fits = letters.slice(0, Math.max(0, Math.floor((letters.length * room) / third.width))).join("");
    // Cut at a word, but a last line that is one long word (a web address) is cut inside it.
    const at = fits.lastIndexOf(" ");
    last = at > 0 ? fits.slice(0, at) : fits;
  }
  return `${before}${last}`.replace(/[\s,.;:–-]+$/u, "");
}
