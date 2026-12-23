// A place's classes, in words: the browser's rules (apps/web/src/components/gym/classesView.js), on the
// place's own clock. Pure, so tested alone. A class's day and clock time arrive as the gym's own and
// are printed as they are, never moved to the phone's zone.
import {
  CLASS_BOOKING_WORDS,
  CLASS_ONLINE_LINK_REFUSED,
  CLASS_ONLINE_WORDS,
  addDays,
  formatMinor,
  lateCancelRefusalSchema,
  pressableOnlineLink,
  reminderClock,
  type ClassBookingView,
  type GymClockFormat,
  type MemberClassesResponse,
} from "@app/shared";
import { newGoalId } from "../goals/words";
import { dayIn, visitTime, WEEK_HEADS } from "./visitsView";

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** One key a tap, the same uuid maker as a goal's: kept while its answer is unknown, so a second press
 *  books once. */
export const newRequestKey = (random: () => number = Math.random): string => newGoalId(random);

/** "Wed 14 Oct"; the day as it came for one that cannot be read. */
export function shortDay(day: string): string {
  const at = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day) return day;
  const js = at.getUTCDay();
  return `${WEEK_HEADS[js === 0 ? 6 : js - 1] ?? ""} ${String(at.getUTCDate())} ${MONTH_SHORT[at.getUTCMonth()] ?? ""}`;
}

const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** "Today · Thu 29 Oct", "Tomorrow · Fri 30 Oct", "Sat 31 Oct". `today` is the gym's own day; null for a
 *  week that does not hold it. */
export function dayHeading(day: string, today: string | null): string {
  if (today === null) return shortDay(day);
  if (day === today) return `Today · ${shortDay(day)}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(today) && day === nextDay(today)) return `Tomorrow · ${shortDay(day)}`;
  return shortDay(day);
}

/** "6:30 PM · 45 min" or "18:30 · 45 min", on the gym's clock. */
export function whenText(c: ClassBookingView, clock: GymClockFormat): string {
  return `${reminderClock(c.localStartMinute, clock) ?? ""} · ${String(c.minutes)} min`;
}

/** "Wed 7 Oct, 7:30 AM": an instant on the gym's clock. */
export function instantText(at: string, zone: string, clock: GymClockFormat): string {
  const day = dayIn(zone, new Date(at));
  const time = visitTime(at, zone, clock);
  return day === null || time === "" ? "" : `${shortDay(day)}, ${time}`;
}

const clockIn = (at: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(new Date(at));

/** The line that says whose clock the times are on, when the phone's differs for any class listed; null
 *  when they agree. */
export function zoneNote(classes: readonly ClassBookingView[], gymName: string, phoneZone: string): string | null {
  const differs = classes.some((c) => {
    try {
      return clockIn(c.startsAt, phoneZone) !== clockIn(c.startsAt, c.timezone);
    } catch {
      return true;
    }
  });
  if (!differs) return null;
  return `Times are ${gymName} time (${(classes[0]?.timezone ?? "").replaceAll("_", " ")}), not this phone’s.`;
}

/** How full the class is. A free place that is the first in line's is not left for anybody else, so
 *  the class reads full to them. */
export function placesText(c: ClassBookingView): string | null {
  if (c.cancelled || c.places === null) return null;
  const left = c.places - c.booked;
  const waiting = `${String(c.waitlisted)} on the waitlist`;
  if (left <= 0) return c.waitlisted > 0 ? `Full · ${waiting}` : "Full";
  const noReason = c.can.why === null || c.can.why === "waitlist_full";
  if (c.waitlisted > 0 && !c.can.book && !c.can.claim && noReason && c.mine?.status !== "booked") return `Full · ${waiting} · a free place is going to the first in line`;
  return left === 1 ? "1 place left" : `${String(left)} of ${String(c.places)} places left`;
}

/** "1st", "2nd", "11th", "23rd". */
export function ordinal(n: number): string {
  const tens = n % 100;
  const ones = n % 10;
  const end = tens >= 11 && tens <= 13 ? "th" : ones === 1 ? "st" : ones === 2 ? "nd" : ones === 3 ? "rd" : "th";
  return `${String(n)}${end}`;
}

export type Tone = "good" | "gold" | "plain";

/** What the person holds in the class, as its pill and the line under it; null where they hold nothing.
 *  Waiting never reads as booked. */
export function mineText(c: ClassBookingView, now: number): { pill: string; tone: Tone; line: string | null } | null {
  if (c.mine === null || c.cancelled) return null;
  switch (c.mine.status) {
    case "booked":
      return { pill: "You’re booked", tone: "good", line: c.mine.packCharged ? "1 class used from your pack" : null };
    case "waitlisted":
      return {
        pill: "On the waitlist",
        tone: "gold",
        line: c.mine.waitlistPlace === null ? "Not booked yet" : `Not booked yet · ${ordinal(c.mine.waitlistPlace)} in line`,
      };
    case "attended":
      // A check-in at the gym before the class marks it; the list shows only classes still to start.
      return { pill: Date.parse(c.startsAt) > now ? "Checked in" : "Attended", tone: "good", line: null };
    case "no_show":
      return { pill: "No-show", tone: "plain", line: null };
    case "late_cancelled":
      return { pill: "Late cancel", tone: "plain", line: c.mine.packCharged ? "The class stays used on your pack" : null };
    default:
      return null;
  }
}

export interface Take {
  kind: "claim" | "book" | "waitlist";
  label: string;
  joinWaitlist: boolean;
}

/** The buttons a class offers this person: at most one to take a place, and one to give it up. */
export function actionsOf(c: ClassBookingView): { take: Take | null; give: { late: boolean; label: string } | null } {
  const take: Take | null = c.can.claim
    ? { kind: "claim", label: "Claim place", joinWaitlist: false }
    : c.can.book
      ? { kind: "book", label: "Book", joinWaitlist: false }
      : c.can.joinWaitlist
        ? { kind: "waitlist", label: "Join waitlist", joinWaitlist: true }
        : null;
  const give =
    c.can.cancel === null ? null : { late: c.can.cancel === "late", label: c.mine?.status === "waitlisted" ? "Leave waitlist" : "Cancel booking" };
  return { take, give };
}

/** On an iPhone, for an online class (41l-ii, `iphoneSales.ts`): why it cannot be booked, without naming the front desk,
 *  since Apple's rule lets the app name no other way to buy or pay for what books it. */
export const IPHONE_ONLINE_WHY: Readonly<Partial<Record<NonNullable<ClassBookingView["can"]["why"]>, string>>> = {
  no_membership: "You need a membership to book this class.",
  not_covered: "Your membership doesn't include this class.",
  payment_overdue: "Your payment is overdue, so you can't book this class.",
};

/** One plain line for a class the person cannot book or wait for, or null. `iphone`: the phone is an iPhone. */
export function whyText(c: ClassBookingView, clock: GymClockFormat, iphone = false): string | null {
  if (c.cancelled) return CLASS_BOOKING_WORDS.class_cancelled;
  if (c.can.claim) return "A place is free. The first person on the waitlist to claim it gets it.";
  const why = c.can.why;
  if (why === null) return null;
  if (why === "not_open_yet") {
    const opens = instantText(c.opensAt, c.timezone, clock);
    return opens === "" ? CLASS_BOOKING_WORDS.not_open_yet : `Booking opens ${opens}.`;
  }
  const own = iphone && c.online !== null ? IPHONE_ONLINE_WHY[why] : undefined;
  return own ?? CLASS_BOOKING_WORDS[why];
}

/** How long past a class's end, by this phone's clock, a link the server last sent is still offered:
 *  the read at its end may get no answer, and this phone's clock may be a few minutes fast. */
export const LINK_AFTER_END_MS = 5 * 60_000;

/** An online class as this member meets it; null for a class at the gym. The link comes only to
 *  somebody who holds a place, from 30 minutes before the class until it ends, and only one that
 *  keeps the shared link rule is offered. */
export function onlineText(c: ClassBookingView, now: number): { line: string; link: string | null } | null {
  if (c.online === null || c.cancelled) return null;
  if (c.online.state !== "open") return { line: CLASS_ONLINE_WORDS[c.online.state], link: null };
  if (now > Date.parse(c.startsAt) + c.minutes * 60_000 + LINK_AFTER_END_MS) return { line: CLASS_ONLINE_WORDS.closed, link: null };
  const link = pressableOnlineLink(c.online.link);
  return link === null ? { line: CLASS_ONLINE_LINK_REFUSED, link: null } : { line: CLASS_ONLINE_WORDS.open, link };
}

/** How often the list is read again while a link is due and not here, by this phone's clock. */
export const LINK_READ_AGAIN_MS = 20_000;
const LINK_READ_SLOWER_AFTER_MS = 10 * 60_000;
const LINK_READ_SLOWER_MS = 60_000;

/** When the list should be read again by itself, for the online classes they hold a place in; null
 *  where nothing is waited for. The browser's moments: the server decides, and this phone's clock may be
 *  fast or slow. */
export function nextReadAt(classes: readonly ClassBookingView[], now: number): number | null {
  let soonest: number | null = null;
  const want = (at: number) => {
    if (soonest === null || at < soonest) soonest = at;
  };
  for (const c of classes) {
    const online = c.online;
    if (online === null) continue;
    if (online.state === "early") {
      const at = Date.parse(online.opensAt);
      if (Number.isNaN(at) || at - now > 86_400_000) continue;
      want(at > now ? at + 1000 : now + (now - at > LINK_READ_SLOWER_AFTER_MS ? LINK_READ_SLOWER_MS : LINK_READ_AGAIN_MS));
    } else if (online.state === "no_link") {
      want(now + LINK_READ_AGAIN_MS);
    } else if (online.state === "open") {
      const end = Date.parse(c.startsAt) + c.minutes * 60_000;
      if (Number.isNaN(end)) continue;
      want(end > now ? end + 1000 : now + LINK_READ_AGAIN_MS);
    }
  }
  return soonest;
}

/** The late cancel fee this class costs this person; 0 for none. */
export const lateFee = (c: ClassBookingView): number => (c.fees !== null && c.fees.lateCancelMinor > 0 ? c.fees.lateCancelMinor : 0);

export interface CancelAsk {
  title: string;
  lines: string[];
  yes: string;
  no: string;
}

/** What the box asks before a booking is cancelled or a waitlist left. Every fee in it is the one the
 *  request then says yes to. */
export function cancelAsk(c: ClassBookingView, clock: GymClockFormat, gym: string): CancelAsk {
  const what = `${c.className}, ${shortDay(c.localDate)} at ${reminderClock(c.localStartMinute, clock) ?? ""}`;
  if (c.mine?.status === "waitlisted") {
    return { title: "Leave the waitlist?", lines: [what, "You lose your place in line."], yes: "Leave waitlist", no: "Stay on it" };
  }
  const fee = lateFee(c);
  if (c.can.cancel === "late") {
    const words =
      fee > 0 && c.fees !== null
        ? `It’s too late to cancel for free. Cancelling now counts as a late cancel, and ${gym} adds a one-time late cancel fee of ${formatMinor(fee, c.fees.currency)} to your bill.`
        : c.mine?.packCharged === true
          ? CLASS_BOOKING_WORDS.late_cancel_pack
          : CLASS_BOOKING_WORDS.late_cancel;
    return { title: "Cancel late?", lines: [what, words], yes: "Cancel booking", no: "Keep it" };
  }
  // "Free" is said only where something follows that is not: a fee, or a pack's class.
  const pack = c.mine?.packCharged === true;
  if (!pack && fee === 0) return { title: "Cancel your booking?", lines: [what], yes: "Cancel booking", no: "Keep it" };
  const until = instantText(c.freeCancelUntil, c.timezone, clock);
  const free = until === "" ? "Free to cancel now." : `Free to cancel until ${until}.`;
  const after =
    pack || c.fees === null ? " Your pack gets the class back." : ` After that, ${gym} charges a one-time late cancel fee of ${formatMinor(fee, c.fees.currency)}.`;
  return { title: "Cancel your booking?", lines: [what, `${free}${after}`], yes: "Cancel booking", no: "Keep it" };
}

/** What a class's fees mean for this person, said under it before they book and while they hold a
 *  place: when free cancelling ends and what a late cancel costs after it, and what not coming costs.
 *  Empty where neither costs anything. `now` is the phone's clock, against the gym's free-cancel time. */
export function feeLines(c: ClassBookingView, clock: GymClockFormat, now: number, gym: string): string[] {
  if (c.fees === null || c.cancelled) return [];
  const { take, give } = actionsOf(c);
  if (take === null && give === null) return [];
  const lines: string[] = [];
  const late = c.fees.lateCancelMinor;
  if (late > 0) {
    const money = formatMinor(late, c.fees.currency);
    const until = instantText(c.freeCancelUntil, c.timezone, clock);
    // A held place has the server's word; leaving a waitlist is always free, so a place still to come
    // is judged by the time.
    const booked = c.mine?.status === "booked";
    const stillFree = booked ? c.can.cancel === "free" : !insideFreeCancel(c, now);
    if (stillFree && until !== "") lines.push(`Free to cancel until ${until}. After that, ${gym} charges a one-time late cancel fee of ${money}.`);
    else if (booked) lines.push(`If you cancel now, ${gym} adds a one-time late cancel fee of ${money} to your bill.`);
    else if (!freeCancelPassed(c, now) && until !== "") lines.push(endsSoon(until, money, gym));
    else if (c.mine?.status === "waitlisted") lines.push(`This class starts soon. If you get a place and then cancel, ${gym} adds a one-time late cancel fee of ${money} to your bill.`);
    else lines.push(`This class starts soon. If you book and then cancel, ${gym} adds a one-time late cancel fee of ${money} to your bill.`);
  }
  if (c.fees.noShowMinor > 0) {
    lines.push(`If you don’t come, ${gym} adds a one-time no-show fee of ${formatMinor(c.fees.noShowMinor, c.fees.currency)} to your bill.`);
  }
  return lines;
}

/** How long before the gym's free-cancel time the phone already treats a class as inside it: a phone
 *  clock a few minutes slow then still warns, rather than skipping Book's box. */
export const CLOCK_MARGIN_MS = 5 * 60_000;

/** The class is inside its free-cancel time, or close enough to it by this phone's clock. */
export function insideFreeCancel(c: ClassBookingView, now: number): boolean {
  const until = Date.parse(c.freeCancelUntil);
  return Number.isNaN(until) || until - now <= CLOCK_MARGIN_MS;
}

/** The free-cancel time has passed by this phone's clock; inside the margin before it, it has not. */
function freeCancelPassed(c: ClassBookingView, now: number): boolean {
  const until = Date.parse(c.freeCancelUntil);
  return Number.isNaN(until) || until <= now;
}

/** Inside the margin: free cancelling has not ended yet, and ends in minutes. The fee is the gym's own. */
const endsSoon = (until: string, money: string, gym: string) =>
  `Free cancelling ends at ${until}. If you cancel after that, ${gym} adds a one-time late cancel fee of ${money} to your bill.`;

/** The box before a booking that could not be cancelled without a late cancel fee: the class starts
 *  inside its free-cancel time. Null where Book needs no question. */
export function bookAsk(c: ClassBookingView, take: Take, clock: GymClockFormat, now: number, gym: string): CancelAsk | null {
  const fee = lateFee(c);
  if (fee === 0 || c.fees === null || !insideFreeCancel(c, now)) return null;
  const what = `${c.className}, ${shortDay(c.localDate)} at ${reminderClock(c.localStartMinute, clock) ?? ""}`;
  const money = formatMinor(fee, c.fees.currency);
  const until = instantText(c.freeCancelUntil, c.timezone, clock);
  return {
    title: `${take.label}?`,
    lines: [
      what,
      !freeCancelPassed(c, now) && until !== ""
        ? endsSoon(until, money, gym)
        : `This class starts soon, so it can’t be cancelled for free. If you book and then cancel, ${gym} adds a one-time late cancel fee of ${money} to your bill.`,
    ],
    yes: take.label,
    no: "Not now",
  };
}

/** What is said once a cancel has gone through, from the class as the server now has it. */
export function cancelledText(c: ClassBookingView): string {
  return c.mine?.status === "late_cancelled" ? "Cancelled late." : "Cancelled.";
}

/** The class as a late cancel the server now asks for, with the fee it says it costs now (its 409's
 *  `packCharged`, `feeMinor` and `currency`). */
export function askedLate(c: ClassBookingView, body: unknown): ClassBookingView {
  const read = lateCancelRefusalSchema.safeParse(body);
  // An answer that is not the shape is no fee, never a guessed one.
  const { packCharged, feeMinor, currency } = read.success ? read.data : { packCharged: false, feeMinor: 0, currency: null };
  return {
    ...c,
    can: { ...c.can, cancel: "late" },
    mine: c.mine === null ? null : { ...c.mine, packCharged },
    fees: feeMinor > 0 && currency !== null ? { lateCancelMinor: feeMinor, noShowMinor: c.fees?.noShowMinor ?? 0, currency } : null,
  };
}

/** What a place's page says when its classes can't be read: the server's 404 is for anybody who is not
 *  a member of a place on a live plan. */
export function couldNotRead(status: number | null, name: string): string {
  return status === 404 ? `${name}’s classes aren’t available right now.` : "Couldn’t load the classes.";
}

/** A week with no classes (43f-ii): its box's bold line, over `emptyWeek`. */
export function noClassesTitle(week: number): string {
  return week === 0 ? "No classes this week" : "No classes in these 7 days";
}

/** The page's line for a week with no classes. */
export function emptyWeek(week: number, name: string): string {
  return week === 0 ? `${name} has no classes in the next 7 days.` : `${name} has no classes in these 7 days.`;
}

/** The line under a list the server cut short. */
export const MORE_CLASSES = "These 7 days have more classes than this page shows. The later ones are not listed.";

/** Book answered with the booking an earlier press made, cancelled since. */
export const EARLIER_CANCELLED = "Your earlier booking was cancelled. Press Book to book again.";

// One day at a time (44c, Kd's drawing): a row of seven days, and the picked day's classes.

/** The seven days of a week, from its first. */
export const weekDays = (from: string): string[] => [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(from, n));

/** A day as the row of days draws it: "Tue" over "22". */
export function dayInRow(day: string): { weekday: string; number: string } {
  const [weekday = "", number = ""] = shortDay(day).split(" ");
  return { weekday, number };
}

/** The day the page opens on: the asked class's own, else the first with a class, else the week's first. */
export function openingDay(list: Pick<MemberClassesResponse, "from" | "classes">, sessionId: string | undefined): string {
  const asked = sessionId === undefined ? undefined : list.classes.find((c) => c.sessionId === sessionId);
  return asked?.localDate ?? list.classes[0]?.localDate ?? list.from;
}

/** Whether the person has a place on a day: the green dot under it. Waiting is not a place. */
export function hasPlaceOn(classes: readonly ClassBookingView[], day: string): boolean {
  return classes.some((c) => c.localDate === day && !c.cancelled && (c.mine?.status === "booked" || c.mine?.status === "attended"));
}

/** A day this full is split under Morning, Afternoon and Evening, with its number of classes beside the day. */
export const BUSY_DAY = 6;
const NOON = 12 * 60;
const EVENING = 17 * 60;
export const DAY_PARTS = ["Morning", "Afternoon", "Evening"] as const;
export type DayPart = (typeof DAY_PARTS)[number];
export const dayPartOf = (startMinute: number): DayPart => (startMinute < NOON ? "Morning" : startMinute < EVENING ? "Afternoon" : "Evening");

/** The picked day's classes under their parts of the day; one group with no name where the day is not busy. */
export function dayGroups(classes: readonly ClassBookingView[]): { part: DayPart | null; classes: ClassBookingView[] }[] {
  if (classes.length === 0) return [];
  if (classes.length < BUSY_DAY) return [{ part: null, classes: [...classes] }];
  return DAY_PARTS.map((part) => ({ part, classes: classes.filter((c) => dayPartOf(c.localStartMinute) === part) })).filter((group) => group.classes.length > 0);
}

export const NO_CLASSES_THAT_DAY = "No classes on this day.";

/** The line under a day's classes. A list the server cut short says so on its last listed day and on every later one,
 *  which may have classes this page was not sent: "No classes on this day." is never said of those. */
export function dayLine(list: Pick<MemberClassesResponse, "classes" | "more">, day: string): string | null {
  const last = list.classes.at(-1)?.localDate;
  if (list.more && last !== undefined && day >= last) return MORE_CLASSES;
  return list.classes.some((c) => c.localDate === day) ? null : NO_CLASSES_THAT_DAY;
}

export interface ClassFact {
  text: string;
  tone: "good" | "gold" | "plain";
  /** After it, softer: the person's place in the line. */
  after: string | null;
}

/** The one fact under a class's name: what the person holds, else how full it is. Null where there is neither. */
export function classFact(c: ClassBookingView, now: number): ClassFact | null {
  const mine = mineText(c, now);
  if (mine !== null) return { text: mine.pill, tone: mine.tone, after: c.mine?.status === "waitlisted" && c.mine.waitlistPlace !== null ? `${ordinal(c.mine.waitlistPlace)} in line` : null };
  const places = placesText(c);
  return places === null ? null : { text: places, tone: "plain", after: null };
}

/** The line under what they hold, where the fact above does not say it: a place in line is said there. */
export function mineLine(c: ClassBookingView, now: number): string | null {
  return c.mine?.status === "waitlisted" && !c.cancelled ? "Not booked yet" : (mineText(c, now)?.line ?? null);
}

/** "6:30 PM" as its hour and its half of the day, "18:30" whole. */
export function clockParts(startMinute: number, clock: GymClockFormat): { time: string; half: string | null } {
  const [time = "", half] = (reminderClock(startMinute, clock) ?? "").split(" ");
  return { time, half: half ?? null };
}
