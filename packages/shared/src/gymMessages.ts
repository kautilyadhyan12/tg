// A GYM'S MESSAGES TO ITS MEMBERS, IN THE APP (spec Part 3 §16.1–16.2; ROADMAP 20a).
//
// The worst thing this could do to a real person: a message from a gym to somebody it
// removed, or the same message many times because a job ran twice. `gymMessageDue` is
// the ONE rule that decides what is sent, and it is pure: the worker gathers the facts
// and writes what this returns, one row an occasion.
import { z } from "zod";
import { gymContactSchema } from "./gymContact.js";
import { underAgeOn } from "./memberInvites.js";
import { ADULT_AGE } from "./users.js";
import { classOnlineLinkSchema } from "./classOnline.js";
import { instantSchema } from "./time.js";

/** Every kind of automatic message, in the order one is picked when several are due on
 *  one day: the one that cannot wait a day first. A birthday is only today; a Welcome is
 *  the gym's first word and has three days; a trial's check-in has two. An ending and a
 *  payment notice are still due tomorrow, a come-back after them, and a request for a review,
 *  which can always wait, last. A class reminder is
 *  never one of the day's: `classReminderDue` decides it, a booking at a time. */
export const GYM_MESSAGE_KINDS = [
  "birthday",
  "welcome",
  "trial_check_in",
  "trial_ending",
  "membership_ending",
  "payment_overdue",
  "milestone",
  "miss_you",
  "review",
  "class_reminder",
] as const;
export const gymMessageKindSchema = z.enum(GYM_MESSAGE_KINDS);
export type GymMessageKind = z.infer<typeof gymMessageKindSchema>;

/** A message staff typed for the people they chose (ROADMAP 20f-i). It is no automatic
 *  kind: the rule below never makes one, and it is not in the day's one automatic message. */
export const GYM_GROUP_MESSAGE_KIND = "group";
/** Refer a friend's member's gift, given (20e-ii-b-ii-a): a notice about money, written with
 *  the friend's payment, never one of the day's automatic messages and never switched off. */
export const GYM_REFERRAL_GIFT_MESSAGE_KIND = "referral_gift";
/** Staff asked the member to add their card in the app (18d-vii): a payment notice, never one of
 *  the day's automatic messages and never switched off. */
export const CARD_REQUEST_MESSAGE_KIND = "card_request";
/** Every kind a member's inbox can hold. */
export const gymInboxKindSchema = z.enum([...GYM_MESSAGE_KINDS, GYM_GROUP_MESSAGE_KIND, GYM_REFERRAL_GIFT_MESSAGE_KIND, CARD_REQUEST_MESSAGE_KIND]);
export type GymInboxKind = z.infer<typeof gymInboxKindSchema>;

/** The kinds a person cannot switch off (§16.2: "except a payment notice"). */
export const GYM_MESSAGE_ALWAYS_ON: readonly GymMessageKind[] = ["payment_overdue"];

/** A message is in the inbox for this many days. */
export const GYM_MESSAGE_KEPT_DAYS = 30;
/** The most messages one read of an inbox carries, newest first. */
export const GYM_INBOX_MAX = 100;
/** The longest a message's words can be. */
export const GYM_MESSAGE_BODY_MAX = 500;
/** How long a message is, as a person counts it and as the table's own check does: an
 *  emoji is one, though JavaScript's `length` (and Zod's `max`) call it two. */
export function gymMessageLength(body: string): number {
  return Array.from(body).length;
}
/** A cheer or a come-back line is pinned for this many days (RULINGS 2026-09-07). */
export const GYM_PINNED_NOTE_DAYS = 7;

/** Messages go out from 08:00 up to 21:00 on the gym's own clock. */
export const GYM_MESSAGE_DAY_STARTS_HOUR = 8;
export const GYM_MESSAGE_DAY_ENDS_HOUR = 21;
/** A Welcome still goes this many days after joining (a join at night waits for morning). */
export const GYM_MESSAGE_WELCOME_DAYS = 3;
/** A visit milestone stays due while the visit that reached it is one of the last this
 *  many days: a day that already had another message does not lose it. */
export const GYM_MESSAGE_MILESTONE_DAYS = 7;
/** We miss you is sent only while the absence is no more than this many days past the
 *  gym's own number: on the first day a gym uses it, nobody who left long ago is told. */
export const GYM_MESSAGE_MISS_YOU_LATE_DAYS = 30;
/** As many records of one gym with one date of birth as mark it a stand-in an export wrote
 *  for "not known", never a birthday. */
export const SHARED_BIRTH_DATE_RECORDS = 5;
/** A trial check-in still goes one day late. */
export const GYM_MESSAGE_CHECK_IN_LATE_DAYS = 1;
/** A payment notice never goes sooner than this many days after a bill's due date, however
 *  short the gym's grace period: staff record a bank transfer, or money handed over at the
 *  desk, a day or two later. */
export const GYM_MESSAGE_OVERDUE_WAIT_DAYS = 3;
/** Payment overdue is sent only on the first this many days it could be: on the first day
 *  a gym uses it, nobody is told of a bill from long ago. */
export const GYM_MESSAGE_OVERDUE_LATE_DAYS = 30;
/** How many days after a bill's due date its payment notice goes: the first day it reads
 *  Overdue on the person's page (more than the gym's grace period after it, as
 *  `memberBillState` has it), and never sooner than `GYM_MESSAGE_OVERDUE_WAIT_DAYS`. Null
 *  for a grace period that is no number of days. The Settings box says this same number. */
export function paymentNoticeAfterDays(graceDays: number): number | null {
  if (!Number.isInteger(graceDays) || graceDays < 0) return null;
  return Math.max(graceDays + 1, GYM_MESSAGE_OVERDUE_WAIT_DAYS);
}
/** Payment overdue is sent only by a gym that recorded a payment in the app in the last
 *  this many days. A gym that takes its money somewhere else has bills here that nobody
 *  marks paid, and its members owe it nothing. */
export const GYM_MESSAGE_PAYMENTS_DAYS = 45;

/** The gym's review link (20e-i): the same rule as an online class's link, an `https://`
 *  address of a named site with no sign-in in it and nothing that cannot be seen. */
export const reviewLinkSchema = classOnlineLinkSchema;
/** Ask for a review is sent once ever to one person by one gym: this is its one occasion. */
export const GYM_MESSAGE_REVIEW_OCCASION = "review";

/** We miss you waits until the gym has checked somebody in on this many days since the
 *  person's last visit: half the gym's days, rounded up. A gym that stopped using check-in,
 *  or was shut for those days, has not seen anybody, so nobody there is told they were missed. */
export function missYouGymDays(missYouDays: number): number {
  return Math.ceil(missYouDays / 2);
}

/** The numbers a gym can change (20b); these are the starting values of §16.2. */
export interface GymMessageNumbers {
  /** Trial check-in: on this day of a trial, the first day being day 1. */
  trialCheckInDay: number;
  /** Trial ending: this many days before its last day. */
  trialEndingDays: number;
  /** We miss you: after this many days with no visit. */
  missYouDays: number;
  /** Membership ending: this many days before its last day. */
  membershipEndingDays: number;
  /** Milestone: on each of these visits. */
  milestones: readonly number[];
  /** Class reminder: this many hours before a booked class or session starts. */
  classReminderHours: number;
  /** Ask for a review: once somebody has made this many visits. */
  reviewVisits: number;
}
export const GYM_MESSAGE_STARTING_NUMBERS: GymMessageNumbers = {
  trialCheckInDay: 2,
  trialEndingDays: 2,
  missYouDays: 10,
  membershipEndingDays: 7,
  milestones: [50, 100],
  classReminderHours: 2,
  reviewVisits: 10,
};
/** Every kind is on until a gym switches it off (20b), apart from Ask for a review, which
 *  has nothing to send until the gym gives its review link (20e-i). */
export const GYM_MESSAGE_STARTING_ON: Record<GymMessageKind, boolean> = {
  payment_overdue: true,
  membership_ending: true,
  trial_ending: true,
  trial_check_in: true,
  welcome: true,
  birthday: true,
  milestone: true,
  miss_you: true,
  class_reminder: true,
  review: false,
};

/** Why a message that has an occasion is not sent now. */
export const GYM_MESSAGE_HELD_REASONS = [
  "gym_lapsed",
  "removed",
  "former",
  "gym_off",
  "person_off",
  "already_sent",
  "another_today",
  "night",
] as const;
export type GymMessageHeldReason = (typeof GYM_MESSAGE_HELD_REASONS)[number];

/** Everything the rule reads. Days are `YYYY-MM-DD` on the gym's own calendar. */
export interface GymMessageFacts {
  gym: {
    /** Not closed. */
    open: boolean;
    /** On a plan (a trial counts). */
    live: boolean;
    today: string;
    /** The hour on the gym's clock, 0 to 23. */
    hour: number;
    on: Record<GymMessageKind, boolean>;
    numbers: GymMessageNumbers;
    /** The days the desk or staff checked anybody in, up to today. */
    visitDays: readonly string[];
    /** The gym's own grace period: an unpaid bill reads Overdue on a person's page once
     *  more than this many days have passed since its due date (`memberBillState`). The
     *  payment notice goes by the same number, so the page and the message agree. */
    billsOverdueAfterDays: number;
    /** The gym recorded a payment in the app in the last `GYM_MESSAGE_PAYMENTS_DAYS`. */
    takesPayments: boolean;
  };
  person: {
    /** A live member of the gym in the app, with an account that is not deleted. */
    member: boolean;
    /** Their record on the gym's list is a former one. */
    former: boolean;
    /** One of the gym's own staff: no Welcome to their own gym. */
    staff: boolean;
    /** The kinds they switched off. */
    off: readonly GymMessageKind[];
    joinedOn: string | null;
    /** The day they joined in UTC: it names the Welcome's occasion, so a gym that changes
     *  its time zone cannot make one join into two occasions. */
    joinedUtcOn: string | null;
    /** The trial they are on today. `next`: another membership is already theirs to
     *  carry on with, so the trial's end is no news. */
    trial: { id: string; startsOn: string; endsOn: string; next: boolean } | null;
    /** A membership they are using today that is not a trial, has a last day, and has
     *  nothing of its sort running on after it. `what`: a class pack, a repeating membership
     *  set to stop, or any other membership. */
    ending: { id: string; startsOn: string; endsOn: string; what: GymMessageEnding } | null;
    /** The bills of the memberships they are using today (`membershipMessageFacts`), and
     *  those of the people they pay for (18i), each with that person's name (`forName`). */
    bills: readonly { id: string; dueOn: string; paid: boolean; forName?: string }[];
    /** `MM-DD`. */
    birthday: string | null;
    /** The days the desk or staff checked them in, one a day. */
    visits: number;
    /** How many of those days are in the last `GYM_MESSAGE_MILESTONE_DAYS`, today among them. */
    recentVisitDays: number;
    /** The newest of those days. */
    lastVisitOn: string | null;
    /** The newest day they checked in by ANY means, their own "I'm here" tap among them:
     *  somebody who taps in every day has not been away. */
    lastSeenOn: string | null;
  };
  /** What they were already sent by this gym: every row of today, and every row of an
   *  occasion that could come up again. */
  sent: readonly { kind: GymMessageKind; occasion: string; day: string }[];
}

/** What is ending: the words differ. Somebody who asked to stop is not asked to renew. */
export type GymMessageEnding = "membership" | "pack" | "stopping";

export interface GymMessageOccasion {
  kind: GymMessageKind;
  /** One message is ever sent for (gym, person, kind, occasion). */
  occasion: string;
  /** The last day the words name, for a trial or a membership that is ending. */
  endsOn?: string;
  /** What is ending, where it is no ordinary membership. */
  what?: GymMessageEnding;
  /** What a class reminder is about. */
  reminder?: GymMessageReminder;
  /** Whose payments an overdue notice is about, where any are for somebody they pay for
   *  (18i): `self` where one of their own is overdue too, and the others' names. */
  payingFor?: { self: boolean; names: string[] };
}
/** What a class reminder names: the class, or a personal training session and its trainer;
 *  when it is, as `reminderWhen` says it; and whether it is an online class. */
export interface GymMessageReminder {
  what: "class" | "session";
  title: string | null;
  when: string;
  online: boolean;
}
export interface GymMessageDue {
  /** The one message to send now, or none. */
  send: GymMessageOccasion | null;
  /** Each occasion not sent, and why. */
  held: (GymMessageOccasion & { reason: GymMessageHeldReason })[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A calendar day as a count of days, or null for anything that is not a real day. */
export function gymMessageDayNumber(day: string | null): number | null {
  return dayNumber(day);
}
function dayNumber(day: string | null): number | null {
  if (day === null || !DAY.test(day)) return null;
  const ms = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  const back = new Date(ms).toISOString().slice(0, 10);
  return back === day ? Math.round(ms / 86_400_000) : null;
}
/** Days from `from` to `to`; null when either is not a day. */
function daysBetween(from: string | null, to: string | null): number | null {
  const a = dayNumber(from);
  const b = dayNumber(to);
  return a === null || b === null ? null : b - a;
}
const isLeap = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** Is `today` this person's birthday? A 29 February birthday is kept on 28 February in
 *  a year with no 29th. */
function isBirthday(birthday: string, today: string): boolean {
  const monthDay = today.slice(5);
  if (birthday === monthDay) return true;
  return birthday === "02-29" && monthDay === "02-28" && !isLeap(Number(today.slice(0, 4)));
}

/** The `MM-DD` to greet somebody on, from the date of birth on the gym's list, or null
 *  where that date cannot be trusted as a birthday. A real birthday that looks like a
 *  stand-in gets no message, which is the safe side. Left out, by its shape first:
 *  - a date `shared` by `SHARED_BIRTH_DATE_RECORDS` of the gym's records: what an export
 *    writes for "not known";
 *  - any 1 January: what a list holds when only the year or an age was known, and the
 *    first day of many systems' calendars (1970, 1980, 2000, 2001);
 *  - 31 December: 1 January as an export made west of Greenwich writes it;
 *  - a date that makes the person under 18, today's and a later one among them: a form
 *    whose date box starts at today. Kept at 18 when 14e-ii let a business invite from 16;
 *  - a date over 110 years back: a spreadsheet's first day (1900). */
export function trustedBirthday(dateOfBirth: string | null, today: string, shared: boolean): string | null {
  if (dateOfBirth === null || shared) return null;
  const age = daysBetween(dateOfBirth, today);
  if (age === null || age < 0) return null;
  const monthDay = dateOfBirth.slice(5);
  if (monthDay === "01-01" || monthDay === "12-31") return null;
  if (underAgeOn(dateOfBirth, today, ADULT_AGE)) return null;
  if (Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4)) > 110) return null;
  return monthDay;
}

/** How many days before its last day a membership of `length` days is told it is ending,
 *  where the gym picked `days`: that many, or half its length where it is shorter than
 *  twice the notice (a month with 30 days picked is told 15 days before), so a week's pass
 *  with a week's notice is not told on the day it began. 0: never (a pass of a day or two,
 *  whose only day before its last is its first). */
export function endingNoticeDays(length: number, days: number): number {
  if (!Number.isInteger(length) || !Number.isInteger(days) || days < 1 || length < 3) return 0;
  return Math.min(days, Math.floor(length / 2));
}

/** Is `today` one of the last days before a membership's last day, that day among them? */
function endingSoon(m: { startsOn: string; endsOn: string }, today: string, days: number): boolean {
  const left = daysBetween(today, m.endsOn);
  const length = daysBetween(m.startsOn, m.endsOn);
  if (left === null || length === null) return false;
  const notice = endingNoticeDays(length + 1, days);
  return notice >= 1 && left >= 0 && left <= notice;
}

/** What there is an occasion for today, whatever else is true, in the order of
 *  `GYM_MESSAGE_KINDS`. A fact that cannot be read gives no occasion. */
export function gymMessageOccasions(facts: GymMessageFacts): GymMessageOccasion[] {
  const { gym, person } = facts;
  const { numbers, today } = gym;
  if (dayNumber(today) === null) return [];
  const found: GymMessageOccasion[] = [];

  // A bill that reads Overdue on the person's page today, and has for a while at most.
  // One notice is for every bill of theirs overdue that morning: a bill is told once a
  // notice has been sent on or after the first day its own could go.
  const wait = paymentNoticeAfterDays(gym.billsOverdueAfterDays);
  const todayNumber = dayNumber(today) ?? 0;
  if (gym.takesPayments && wait !== null) {
    const untold = person.bills
      .flatMap((bill) => {
        const late = daysBetween(bill.dueOn, today);
        if (bill.paid || late === null || late < wait || late >= wait + GYM_MESSAGE_OVERDUE_LATE_DAYS) return [];
        const firstDay = todayNumber - (late - wait);
        const told = facts.sent.some((row) => row.kind === "payment_overdue" && (dayNumber(row.day) ?? Number.NEGATIVE_INFINITY) >= firstDay);
        return told ? [] : [{ id: bill.id, late, forName: bill.forName }];
      })
      .sort((a, b) => (a.late === b.late ? a.id.localeCompare(b.id) : b.late - a.late));
    const oldest = untold[0];
    if (oldest !== undefined) {
      // A payer is told whose payments these are (18i): one notice names everybody in it.
      const names = [...new Set(untold.flatMap((b) => (b.forName === undefined ? [] : [paidForName(b.forName)])))].sort((a, b) => a.localeCompare(b));
      const self = untold.some((b) => b.forName === undefined);
      found.push({ kind: "payment_overdue", occasion: `bill:${oldest.id}`, ...(names.length === 0 ? {} : { payingFor: { self, names } }) });
    }
  }

  // An occasion is named by the row it belongs to, never by a day a freeze can move.
  if (person.ending !== null && endingSoon(person.ending, today, numbers.membershipEndingDays)) {
    const { id, endsOn, what } = person.ending;
    found.push({ kind: "membership_ending", occasion: `ends:${id}`, endsOn, ...(what === "membership" ? {} : { what }) });
  }

  if (person.trial !== null) {
    const { id, startsOn, endsOn, next } = person.trial;
    const left = daysBetween(today, endsOn);
    const into = daysBetween(startsOn, today);
    if (left !== null && into !== null && into >= 0 && left >= 0) {
      if (!next && endingSoon(person.trial, today, numbers.trialEndingDays)) found.push({ kind: "trial_ending", occasion: `trial:${id}`, endsOn });
      const day = into + 1;
      if (day >= numbers.trialCheckInDay && day <= numbers.trialCheckInDay + GYM_MESSAGE_CHECK_IN_LATE_DAYS) {
        found.push({ kind: "trial_check_in", occasion: `trial:${id}` });
      }
    }
  }

  const sinceJoined = daysBetween(person.joinedOn, today);
  if (!person.staff && sinceJoined !== null && sinceJoined >= 0 && sinceJoined < GYM_MESSAGE_WELCOME_DAYS && dayNumber(person.joinedUtcOn) !== null) {
    found.push({ kind: "welcome", occasion: `joined:${String(person.joinedUtcOn)}` });
  }

  if (person.birthday !== null && isBirthday(person.birthday, today)) found.push({ kind: "birthday", occasion: `birthday:${today.slice(0, 4)}` });

  // The newest milestone reached by a visit of the last few days. It stays due on each of
  // them, so a day that had another message, or a night, does not lose it; once sent, its
  // number is its occasion and it is not sent again.
  const sinceVisit = daysBetween(person.lastVisitOn, today);
  if (sinceVisit !== null && sinceVisit >= 0 && sinceVisit < GYM_MESSAGE_MILESTONE_DAYS) {
    const recent = Number.isInteger(person.recentVisitDays) ? Math.min(Math.max(person.recentVisitDays, 0), GYM_MESSAGE_MILESTONE_DAYS) : 0;
    const reached = numbers.milestones.filter((m) => m <= person.visits && m > person.visits - recent);
    if (reached.length > 0) found.push({ kind: "milestone", occasion: `visits:${String(Math.max(...reached))}` });
  }

  // Asked once ever, by somebody who has been coming for a while and came this week: never
  // somebody who stopped coming long ago, on the first day a gym switches this on.
  if (!person.staff && sinceVisit !== null && sinceVisit >= 0 && sinceVisit < GYM_MESSAGE_MILESTONE_DAYS && person.visits >= numbers.reviewVisits) {
    found.push({ kind: "review", occasion: GYM_MESSAGE_REVIEW_OCCASION });
  }

  // Away is counted from the last check-in of any kind, and only for a while: somebody who
  // stopped coming long before the gym used this is not told on its first day.
  const sinceSeen = daysBetween(person.lastSeenOn, today);
  if (!person.staff && sinceSeen !== null && sinceSeen >= numbers.missYouDays && sinceSeen <= numbers.missYouDays + GYM_MESSAGE_MISS_YOU_LATE_DAYS) {
    const lastSeenOn = person.lastSeenOn ?? "";
    const gymDaysSince = new Set(gym.visitDays.filter((day) => dayNumber(day) !== null && day > lastSeenOn && day <= today)).size;
    if (gymDaysSince >= missYouGymDays(numbers.missYouDays)) found.push({ kind: "miss_you", occasion: `absent:${lastSeenOn}` });
  }

  return found.sort((a, b) => GYM_MESSAGE_KINDS.indexOf(a.kind) - GYM_MESSAGE_KINDS.indexOf(b.kind));
}

/** Why this occasion is not sent now, or null when it may be. `picked`: another message
 *  was already picked for this person in this same run. */
function heldReason(occasion: GymMessageOccasion, facts: GymMessageFacts, picked: boolean): GymMessageHeldReason | null {
  const { gym, person, sent } = facts;
  if (!gym.open || !gym.live) return "gym_lapsed";
  if (!person.member) return "removed";
  if (person.former) return "former";
  if (!gym.on[occasion.kind]) return "gym_off";
  if (person.off.includes(occasion.kind) && !GYM_MESSAGE_ALWAYS_ON.includes(occasion.kind)) return "person_off";
  if (sent.some((row) => row.kind === occasion.kind && row.occasion === occasion.occasion)) return "already_sent";
  // A class reminder is not the day's one message: it goes on top of it.
  if (picked || sent.some((row) => row.day === gym.today && row.kind !== "class_reminder")) return "another_today";
  const hour = Number.isInteger(gym.hour) ? gym.hour : -1;
  if (hour < GYM_MESSAGE_DAY_STARTS_HOUR || hour >= GYM_MESSAGE_DAY_ENDS_HOUR) return "night";
  return null;
}

/** THE RULE: the one message to send this person now, and why each other is not sent.
 *  At most one a day; run again with what it sent, it sends nothing. */
export function gymMessageDue(facts: GymMessageFacts): GymMessageDue {
  const due: GymMessageDue = { send: null, held: [] };
  for (const occasion of gymMessageOccasions(facts)) {
    const reason = heldReason(occasion, facts, due.send !== null);
    if (reason === null) due.send = occasion;
    else due.held.push({ ...occasion, reason });
  }
  return due;
}

// ── THE WORDS ──

/** A first name to greet somebody by, from the name on their account, or null where it
 *  holds none (an address, or nothing a person would be called). */
export function greetingName(displayName: string | null): string | null {
  const first = (displayName ?? "").trim().split(/\s+/)[0] ?? "";
  if (first.length === 0 || first.length > 40 || first.includes("@") || !/\p{L}/u.test(first)) return null;
  return first;
}

/** Welcome, as sent. Fixed words with the gym's name and the person's first name. */
export function welcomeMessage(gymName: string, displayName: string | null): string {
  const name = greetingName(displayName);
  const gym = gymName.trim();
  return (name === null ? `Welcome to ${gym}.` : `Welcome to ${gym}, ${name}.`) + " We're glad to have you with us. You'll find our messages here in your inbox.";
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A calendar day as a message says it, "14 October", or null for anything that is not one. */
export function dayInWords(day: string | null): string | null {
  if (day === null || dayNumber(day) === null) return null;
  const month = MONTHS[Number(day.slice(5, 7)) - 1];
  return month === undefined ? null : `${String(Number(day.slice(8, 10)))} ${month}`;
}

/** The fixed words of each kind, before the gym's own line. Null where the occasion does
 *  not name what the words need: a milestone's number, an ending's last day. */
/** How an overdue notice names somebody the reader pays for (18i): the name on the gym's
 *  list, or its first word where that is long. */
export function paidForName(fullName: string): string {
  const name = fullName.trim().replace(/\s+/g, " ");
  if (name.length > 0 && name.length <= 40) return name;
  return greetingName(name) ?? "somebody you pay for";
}
/** The most names one overdue notice lists; the rest are "and 2 more". Fewer where three
 *  long ones would not fit the message (`automaticMessage`). */
const PAYING_FOR_NAMED = 3;

/** "Aarav", "you and Aarav", "Aarav, Diya and Kabir", "Aarav, Diya, Kabir and 2 more". */
function andList(items: readonly string[], named: number): string {
  const shown = items.slice(0, named);
  const more = items.length - shown.length;
  if (more > 0) return `${shown.join(", ")} and ${String(more)} more`;
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1] ?? ""}`;
}

function fixedWords(send: GymMessageOccasion, gym: string, displayName: string | null, named: number): string | null {
  // The words are spec Part 3 §16.10's (ROADMAP 28a).
  if (send.kind === "welcome") return welcomeMessage(gym, displayName);
  const name = greetingName(displayName);
  if (send.kind === "birthday") return (name === null ? "Happy birthday!" : `Happy birthday, ${name}!`) + ` Wishing you a great day from all of us at ${gym}.`;
  // The rest open as a person would: "Hi Maya, your …", or "Your …" with no name.
  const hi = (rest: string): string => (name === null ? rest.charAt(0).toUpperCase() + rest.slice(1) : `Hi ${name}, ${rest}`);
  if (send.kind === "miss_you") return hi(`we haven't seen you at ${gym} in a while and wanted to check in. We'd be glad to see you back whenever you're ready.`);
  if (send.kind === "trial_check_in") return hi(`how is your trial at ${gym} going so far? If you have any questions or would like help getting started, just let us know.`);
  if (send.kind === "class_reminder") {
    const about = send.reminder;
    if (about === undefined || about.when.trim() === "") return null;
    const title = (about.title ?? "").trim();
    if (about.what === "session") {
      const trainer = greetingName(title);
      return hi(`a reminder that you have a personal training session${trainer === null ? "" : ` with ${trainer}`} ${about.when} at ${gym}. See you there.`);
    }
    if (title === "") return null;
    if (about.online) return hi(`a reminder that you're booked for ${title} ${about.when} with ${gym}. This class is online.`);
    return hi(`a reminder that you're booked for ${title} ${about.when} at ${gym}. See you there.`);
  }
  if (send.kind === "review") return hi(`thank you for being a member of ${gym}. If you have a minute, a short review would mean a lot to us.`);
  if (send.kind === "payment_overdue") {
    const settle = "Please get in touch with us so we can help you settle it.";
    const paying = send.payingFor;
    if (paying === undefined || paying.names.length === 0) return hi(`this is a reminder that your payment to ${gym} is overdue. ${settle}`);
    // "for Aarav Sharma", "for you and Aarav Sharma", "for Aarav Sharma and Diya Sharma".
    const whom = andList([...(paying.self ? ["you"] : []), ...paying.names], named);
    const many = paying.names.length + (paying.self ? 1 : 0) > 1;
    return hi(`this is a reminder that ${many ? "the payments" : "the payment"} to ${gym} for ${whom} ${many ? "are" : "is"} overdue. ${settle}`);
  }
  if (send.kind === "trial_ending" || send.kind === "membership_ending") {
    const day = dayInWords(send.endsOn ?? null);
    if (day === null) return null;
    if (send.kind === "trial_ending") return hi(`your trial at ${gym} ends on ${day}. We hope you've enjoyed it. If you'd like to continue, we'll be glad to help you choose a membership.`);
    // A pack may run out of classes before its last day, so its day is the last it can be used.
    if (send.what === "pack") return hi(`your class pack at ${gym} is valid until ${day}. If you'd like another pack, just let us know.`);
    // Somebody who asked to stop is told the day, and not asked to stay.
    if (send.what === "stopping") return hi(`a reminder that your membership at ${gym} ends on ${day}. Thank you for being a member.`);
    return hi(`your membership at ${gym} ends on ${day}. We'd be glad to have you stay. Let us know if you'd like to renew and we'll take care of the rest.`);
  }
  const visits = /^visits:([1-9][0-9]{0,5})$/.exec(send.occasion)?.[1];
  if (visits === undefined) return null;
  return (name === null ? "Congratulations!" : `Congratulations, ${name}!`) + ` You've now made ${Number(visits).toLocaleString("en")} visits to ${gym}. Well done.`;
}

/** A message as sent: the fixed words, then the gym's own line for that kind on a line of
 *  its own. Null where the words cannot be made: nothing is sent. */
export function automaticMessage(send: GymMessageOccasion, gymName: string, displayName: string | null, ownLine: string | null): string | null {
  const line = (ownLine ?? "").trim();
  const whole = (named: number): string | null => {
    const fixed = fixedWords(send, gymName.trim(), displayName, named);
    if (fixed === null) return null;
    return line === "" ? fixed : [fixed, line].join("\n");
  };
  // An overdue notice for people somebody pays for names fewer of them where three long
  // names would pass the length a message may have; every other message fits as it is.
  for (let named = PAYING_FOR_NAMED; named > 1; named -= 1) {
    const body = whole(named);
    if (body === null || gymMessageLength(body) <= GYM_MESSAGE_BODY_MAX) return body;
  }
  return whole(1);
}

/** The four come-back lines a gym can send (Kd's, 2026-09-07; worded as spec Part 3 §16.10
 *  has them since 28a), as the member reads them. */
export const GYM_COME_BACK_LINES: Record<string, string> = {
  miss_you: "We miss you. Hope to see you soon.",
  door_open: "The door is always open whenever you're ready.",
  start_again: "It's never too late to start again. We're here to help.",
  checking_in: "Just checking in. How are you doing?",
};

// ── THE INBOX, AS A MEMBER READS IT ──

export const gymInboxMessageSchema = z.object({
  id: z.uuid(),
  kind: gymInboxKindSchema,
  // Counted as the rule that let it be sent counts it: a shorter limit here and one long
  // message would make the whole inbox unreadable.
  body: z
    .string()
    .min(1)
    .refine((body) => gymMessageLength(body) <= GYM_MESSAGE_BODY_MAX, { message: "too_long" }),
  sentAt: instantSchema,
  /** Where the message's button goes: the gym's review link, for Ask for a review. Null
   *  for every other message, and from an api older than 20e-i. */
  link: reviewLinkSchema.nullable().default(null),
  /** False until the member has opened the inbox with it in. */
  read: z.boolean(),
});
export type GymInboxMessage = z.infer<typeof gymInboxMessageSchema>;

export const gymInboxResponseSchema = z.object({
  gymId: z.uuid(),
  gymName: z.string(),
  /** `paused`: the gym is closed or on no plan, and its members are shown no messages. */
  status: z.enum(["shown", "paused"]),
  messages: z.array(gymInboxMessageSchema).max(GYM_INBOX_MAX),
  unread: z.number().int().min(0),
  asOf: instantSchema,
  /** The gym's phone and email for its members (ROADMAP 20a-iii), since they cannot reply
   *  here. Both null for a paused gym and from an api too old to send them. */
  contact: gymContactSchema.default({ phone: null, email: null }),
  /** False once the member has switched this gym's messages to groups off (ROADMAP 20f-i). */
  groupMessages: z.boolean().default(true),
  /** The automatic kinds the member has switched off for this gym (ROADMAP 20b-i). */
  off: z.array(gymMessageKindSchema).default([]),
});
export type GymInboxResponse = z.infer<typeof gymInboxResponseSchema>;

/** Mark as read every message sent up to this instant: the `asOf` of the read the member
 *  was shown, so a message that arrived after it stays new. `ids`, the messages that read showed:
 *  only those (and, when the read was cut at `GYM_INBOX_MAX`, any older than all of them), so a
 *  message written before `asOf` and saved after the read stays new too. */
export const markGymInboxReadRequestSchema = z
  .object({ upTo: instantSchema, ids: z.array(z.uuid()).max(GYM_INBOX_MAX).optional() })
  .strict();
export type MarkGymInboxReadRequest = z.infer<typeof markGymInboxReadRequestSchema>;

export const markGymInboxReadResponseSchema = z.object({ unread: z.number().int().min(0) });
export type MarkGymInboxReadResponse = z.infer<typeof markGymInboxReadResponseSchema>;
