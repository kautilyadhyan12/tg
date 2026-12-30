// A PERSON'S MEMBERSHIP — Part 3 §13.2; ROADMAP Stage 2 item 17a-ii.
//
// A gym's record of a person holds memberships, each given from one line of the
// price list (`memberships.ts`). This file is the ONE rule that says what a held
// membership is on a given day: `heldMembershipView` reads it, `moveHeldMembership`
// changes it. Both are pure: the day is passed in (the gym's own, from the server's
// clock), and nothing here reads a clock.
//
// Days are 'YYYY-MM-DD' calendar days with no time and no zone.
//
// What is stored, and what is worked out:
//   `frozenDays`   how many days it has been frozen, in all. Periods are counted from
//                  the start day in the type's own unit, and these days are added
//                  AFTER that, so every later date moves by exactly the days frozen
//                  (moving the start instead loses days at a month's end). One taken
//                  from the gym's list (`linkHeldMembership`) also counts here the
//                  days its list's day sits past the type's own term;
//   `giftDays`     free days given by Refer a friend (20e-ii-b-ii-b), added to period
//   `giftFrom`     `giftFrom` and every one after it: the end of the period the member
//                  is in, or of what they have paid, moves later, and nothing before it
//                  moves. Once a later gift finds that period begun, they are folded
//                  into `frozenDays` (`addGiftDays`);
//   `paidPeriods`  how many periods are marked paid. A repeating membership is paid
//                  up to the start of that period; any other kind has one period;
//   `paidFloor`    the count it was given with for the periods before it was given:
//                  a mark is never taken back below it;
//   `renews`       false once staff cancelled a repeating membership at the end of
//                  what is paid;
//   `fullFrom`     where the gym bills everyone on one day of the month (18y), the first
//                  of those days after the start: the first period runs from the start to
//                  the day before it (the part month), and every later one is counted
//                  from it. Null for a membership counted from its start;
//   `contractPeriods` its contract (18v-i), copied from its type when it was given: so many
//   `contractThen`    periods, then it goes on renewing or ends. Until that many periods
//                    have begun it is "in contract", and staff stop it only by ending it with
//                    the contract or by releasing the member with a reason;
//   `noticeDays`  its notice to cancel (18v-ii-a), copied from its type as the contract is;
//   `stopsAfter`  once notice is given, the periods it still renews and is paid for, then stops:
//                  to the end of the period the notice's last day falls in;
//   `leaveFeeMinor` its minimum term's early cancellation fee (18v-ii-b), copied as the term is;
//   `leftEarly`   staff ended it inside its minimum term with that fee: the term holds it no more;
//   `coolingOffDays` its cooling-off period (18v-iii), copied from its type when it was given;
//   `coolingOffAdded` the gym's day it was added, stored with the days (`cooling_off_added`); null where it was changed to
//                  another membership that stands;
//   `coolingOffSigned` the gym's day its agreement was signed, where it was (read, never stored);
//   `changedMind` staff cancelled it inside its cooling-off period, with a full refund;
//   the end day, the renewal day and what is owed are worked out from those.
import { z } from "zod";
import {
  membershipKindSchema,
  membershipTermUnitSchema,
  contractThenSchema,
  renewalReminderStatusSchema,
  priceRaiseStatusSchema,
  renewalReminderWhenSchema,
  SALES_TAX_PCM_MAX,
  TAX_RATES_MAX,
  type ContractThen,
  type MembershipKind,
  type MembershipTermUnit,
} from "./memberships.js";
import { confirmPtSessionsField } from "./ptSessionsEnding.js";
import { MEMBERSHIP_PAYMENTS, gymDiscountSchema } from "./discounts.js";
import { appPurchaseCheckSchema, appPurchaseOpenSchema } from "./appPurchaseStaff.js";
import { appCancelSchema } from "./appCancel.js";
import { friendGiftSchema } from "./friendGift.js";
import { GIFT_DAYS_MAX, memberGiftSchema } from "./memberGift.js";
import { memberBillingSchema, memberPaymentByHandSchema } from "./memberBills.js";

export const HELD_MEMBERSHIP_STATUSES = ["active", "frozen", "ended", "cancelled"] as const;
export const heldMembershipStatusSchema = z.enum(HELD_MEMBERSHIP_STATUSES);
export type HeldMembershipStatus = z.infer<typeof heldMembershipStatusSchema>;

/** What a screen shows: the stored four, and `upcoming` for one that has not started. */
export const HELD_MEMBERSHIP_SHOWN = ["upcoming", ...HELD_MEMBERSHIP_STATUSES] as const;
export const heldMembershipShownSchema = z.enum(HELD_MEMBERSHIP_SHOWN);
export type HeldMembershipShown = z.infer<typeof heldMembershipShownSchema>;

/** Why a member is let out of their contract early (18v-i): what gym software asks. */
export const CONTRACT_RELEASES = ["moved", "medical", "death", "other"] as const;
export const contractReleaseSchema = z.enum(CONTRACT_RELEASES);
export type ContractRelease = z.infer<typeof contractReleaseSchema>;
export const CONTRACT_RELEASE_WORDS: Readonly<Record<ContractRelease, string>> = {
  moved: "Moved away",
  medical: "Medical or disability",
  death: "Death",
  other: "Other reason",
};

/** How many memberships one record can have running, frozen or still to start. */
export const HELD_LIVE_MAX = 20;
/** How many of the ones that are over a page shows, newest first. A regular buying a day
 *  pass a visit has hundreds. */
export const HELD_EARLIER_PAGE = 30;
/** How far ahead of today a repeating membership can be marked paid. */
export const HELD_PAID_AHEAD_MAX = 12;
export const HELD_START_MIN = "2000-01-01";
/** A start day at most this many days after today. */
export const HELD_START_AHEAD_DAYS = 366;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_A_DAY = 86_400_000;

/** The digits of `day` from `from` up to `to` as a number; -1 where one is not a digit. */
function digits(day: string, from: number, to: number): number {
  let n = 0;
  for (let i = from; i < to; i++) {
    const c = day.charCodeAt(i) - 48;
    if (c < 0 || c > 9) return -1;
    n = n * 10 + c;
  }
  return n;
}

/** The year, month and day of a 'YYYY-MM-DD' text, or null where it is not written so.
 *  Read by position: a list of a gym's people asks this of every membership on it. */
function parts(day: string): [number, number, number] | null {
  if (day.length !== 10 || day.charCodeAt(4) !== 45 || day.charCodeAt(7) !== 45) return null;
  const y = digits(day, 0, 4);
  const m = digits(day, 5, 7);
  const d = digits(day, 8, 10);
  return y < 0 || m < 0 || d < 0 ? null : [y, m, d];
}

const pad = (n: number, width: number) => String(n).padStart(width, "0");
const dayOf = (y: number, m: number, d: number) => `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;

/** The latest day of the month a gym can bill everyone on (18y): every month has it. */
export const BILL_DAY_MAX = 28;

/** The days in a month; `month` is 1 to 12. */
function monthLength(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Whether the text is a day the calendar has: "2026-02-30" is not. */
export function isCalendarDay(day: string): boolean {
  const p = parts(day);
  if (p === null) return false;
  const [y, m, d] = p;
  return y >= 1 && m >= 1 && m <= 12 && d >= 1 && d <= monthLength(y, m);
}

/** A day as a count of days, for arithmetic. */
function ordinal(day: string): number {
  const p = parts(day);
  if (p === null) throw new Error(`not a day: ${day}`);
  return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / MS_A_DAY);
}

function fromOrdinal(n: number): string {
  const d = new Date(n * MS_A_DAY);
  return dayOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function addDays(day: string, days: number): string {
  return fromOrdinal(ordinal(day) + days);
}

/** `to` minus `from`, in days. */
export function daysBetween(from: string, to: string): number {
  return ordinal(to) - ordinal(from);
}

/** The same day of the month so many months on; where that month is shorter, its
 *  last day (31 Jan + 1 month is 28 Feb, or 29 Feb in a leap year). */
function addMonths(day: string, months: number): string {
  const p = parts(day);
  if (p === null) throw new Error(`not a day: ${day}`);
  const index = p[0] * 12 + (p[1] - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return dayOf(year, month, Math.min(p[2], monthLength(year, month)));
}

/** The day `periods` terms after `anchor`. Always counted from the anchor, never from
 *  the period before: 31 Jan, 28 Feb, 31 Mar, not 31 Jan, 28 Feb, 28 Mar. */
export function addTerms(anchor: string, count: number, unit: MembershipTermUnit, periods: number): string {
  const n = count * periods;
  switch (unit) {
    case "day":
      return addDays(anchor, n);
    case "week":
      return addDays(anchor, 7 * n);
    case "month":
      return addMonths(anchor, n);
    case "year":
      return addMonths(anchor, 12 * n);
  }
}

/** What is kept about one held membership. The term is the type's as it was when the
 *  membership was given: a later change to the type moves nobody's dates. */
export interface HeldMembership {
  kind: MembershipKind;
  termCount: number | null;
  termUnit: MembershipTermUnit | null;
  packClasses: number | null;
  packDays: number | null;
  /** Nothing to pay: the type's price was 0 when it was given. */
  free: boolean;
  startsOn: string;
  frozenDays: number;
  /** Refer a friend's free days, added to period `giftFrom` and every later one. */
  giftDays: number;
  giftFrom: number;
  status: HeldMembershipStatus;
  frozenOn: string | null;
  cancelledOn: string | null;
  paidPeriods: number;
  paidFloor: number;
  renews: boolean;
  classesLeft: number | null;
  /** The first of the gym's billing days after the start (18y); null where it is counted from its start. */
  fullFrom: string | null;
  /** Its contract (18v-i): so many periods, then it renews or ends. Both null for none. A
   *  screen's own copy may leave them out: read as none. */
  contractPeriods?: number | null;
  contractThen?: ContractThen | null;
  /** Its notice to cancel in days (18v-ii-a); null for none. A screen's own copy may leave it out. */
  noticeDays?: number | null;
  /** Notice given (18v-ii-a): it renews, and is paid for, to so many periods (counted as `periods` of
   *  `contractOf` are, the part month among them), then stops. Null where none is given. */
  stopsAfter?: number | null;
  /** Its minimum term's early cancellation fee as it was given (18v-ii-b); null for none. A screen's own copy may leave it out. */
  leaveFeeMinor?: number | null;
  /** Ended inside its minimum term with that fee (18v-ii-b): the term holds it no more. */
  leftEarly?: boolean;
  /** Its cooling-off period in days as it was given (18v-iii); null for none. A screen's own copy may leave it out. */
  coolingOffDays?: number | null;
  /** The gym's day it was added (18v-iii); null where it was changed to another membership that stands. */
  coolingOffAdded?: string | null;
  /** The gym's day its agreement was signed (18v-iii), where it was. */
  coolingOffSigned?: string | null;
  /** Cancelled inside its cooling-off period, with a full refund (18v-iii). */
  changedMind?: boolean;
}

/** The day its cooling-off days count from (18v-iii; round one, H1): the day it was added, or its start where that is
 *  earlier (somebody who has been a member since then is not new); a signing of its agreement inside those first days
 *  moves them to the signing, and one after them never opens them again. Null where it has none. */
function coolingOffFrom(m: HeldMembership): string | null {
  const days = m.coolingOffDays ?? null;
  const added = m.coolingOffAdded ?? null;
  if (days === null || days <= 0 || added === null) return null;
  const base = m.startsOn < added ? m.startsOn : added;
  const signed = m.coolingOffSigned ?? null;
  return signed !== null && signed > base && signed <= addDays(base, days) ? signed : base;
}

/** THE COOLING-OFF PERIOD (18v-iii): its last day, while a member may cancel with a full refund today. It
 *  runs from `coolingOffFrom` to so many days after, weekends counted: added on 4 November with 3 days, to
 *  7 November; signed on 6 November, to 9 November. Null where it has none or nothing to pay, today is outside
 *  it, it is over or cancelled, or it was cancelled early with a fee already. */
function coolingOffOf(m: HeldMembership, today: string): { until: string } | null {
  const days = m.coolingOffDays ?? null;
  const from = coolingOffFrom(m);
  if (days === null || days <= 0 || from === null || m.free || m.changedMind === true || m.leftEarly === true) return null;
  if (m.status !== "active" && m.status !== "frozen") return null;
  const until = addDays(from, days);
  return today >= from && today <= until ? { until } : null;
}

/** The minimum term where it has one: a repeating membership only. `periods` is how many periods
 *  it runs for: its whole payments, and on top of them the part month of one billed from the gym's
 *  day (18y), which is not one of them. */
function contractOf(m: HeldMembership): { periods: number; then: ContractThen } | null {
  const periods = m.contractPeriods ?? null;
  const then = m.contractThen ?? null;
  if (m.kind !== "recurring" || periods === null || then === null) return null;
  return { periods: periods + ((m.fullFrom ?? null) === null ? 0 : 1), then };
}

/** The number of periods it runs for and no more, where its contract or a notice given ends it,
 *  whichever is first: null where it renews, or already stops at the end of what is paid. */
function endsAfter(m: HeldMembership): number | null {
  if (!m.renews) return null;
  const c = contractOf(m);
  const term = c !== null && c.then === "ends" ? c.periods : null;
  const notice = m.kind === "recurring" ? (m.stopsAfter ?? null) : null;
  if (term === null) return notice;
  return notice === null ? term : Math.min(term, notice);
}

/** What giving notice today would do (18v-ii-a): the periods it then still runs and is paid for, and
 *  its last day. It runs to the end of the period the notice's last day falls in, and never ends
 *  before what is paid, nor inside a minimum term that renews (the later of the two ends it). Null
 *  where it has no notice, has notice given, is set to stop already, or a minimum term ends it. A
 *  frozen one counts the days frozen so far, as the unfreeze will. */
function noticeOf(m: HeldMembership, today: string): { periods: number; lastDay: string } | null {
  const days = m.kind === "recurring" ? (m.noticeDays ?? null) : null;
  if (days === null || !m.renews || (m.stopsAfter ?? null) !== null || endsAfter(m) !== null) return null;
  const frozenSoFar = m.status === "frozen" && m.frozenOn !== null ? Math.max(0, daysBetween(m.frozenOn, today)) : 0;
  const at: HeldMembership = { ...m, frozenDays: m.frozenDays + frozenSoFar };
  let periods = Math.max(m.paidPeriods, periodIndex(at, addDays(today, days - 1)) + 1);
  const c = contractOf(m);
  if (c !== null && m.paidPeriods <= c.periods) periods = Math.max(periods, c.periods);
  return { periods, lastDay: addDays(periodStart(at, periods), -1) };
}

/** WHAT ENDING IT EARLY WITH ITS FEE TODAY WOULD DO (18v-ii-b): what is written, and its last day. It
 *  runs to the end of what is paid, or to the end of the period its notice's last day falls in where
 *  that is later, then stops; it ends today where neither reaches today, and where it is frozen with no
 *  notice, as a release does. Null where it holds no fee, left early already, is in no running minimum
 *  term, or would run to the term's last day anyway: that is no early cancellation, and costs nothing. */
function leaveOf(m: HeldMembership, today: string): { patch: Partial<HeldMembership>; lastDay: string } | null {
  const fee = m.leaveFeeMinor ?? null;
  const c = contractOf(m);
  if (fee === null || fee <= 0 || c === null || m.leftEarly === true || !m.renews || today < m.startsOn) return null;
  if (m.status !== "active" && m.status !== "frozen") return null;
  // Inside its cooling-off period it is cancelled with a full refund, never with a fee (18v-iii).
  if (coolingOffOf(m, today) !== null) return null;
  const frozenSoFar = m.status === "frozen" && m.frozenOn !== null ? Math.max(0, daysBetween(m.frozenOn, today)) : 0;
  const at: HeldMembership = { ...m, frozenDays: m.frozenDays + frozenSoFar };
  const termUntil = addDays(periodStart(at, c.periods), -1);
  // A term that ends by itself takes no notice (18v-ii-a).
  const days = c.then === "renews" ? (m.noticeDays ?? null) : null;
  let periods = m.paidPeriods;
  if (days !== null) periods = Math.max(periods, periodIndex(at, addDays(today, days - 1)) + 1);
  // Notice already given never runs longer for leaving early.
  const stops = m.stopsAfter ?? null;
  if (stops !== null) periods = Math.min(periods, Math.max(stops, m.paidPeriods));
  const runsTo = periods > 0 ? addDays(periodStart(at, periods), -1) : null;
  let patch: Partial<HeldMembership>;
  let lastDay: string;
  if (runsTo !== null && runsTo >= today && days !== null) {
    patch = { stopsAfter: periods };
    lastDay = runsTo;
  } else if (runsTo !== null && runsTo >= today && m.status === "active") {
    patch = { renews: false, stopsAfter: null };
    lastDay = runsTo;
  } else {
    patch = { status: "cancelled", frozenOn: null, cancelledOn: today };
    lastDay = today;
  }
  return lastDay < termUntil ? { patch, lastDay } : null;
}

function term(m: Pick<HeldMembership, "kind" | "termCount" | "termUnit" | "packDays">): { count: number; unit: MembershipTermUnit } {
  if (m.kind === "pack") {
    if (m.packDays === null) throw new Error("a pack without its days");
    return { count: m.packDays, unit: "day" };
  }
  if (m.termCount === null || m.termUnit === null) throw new Error("a membership without its term");
  return { count: m.termCount, unit: m.termUnit };
}

/** The first day of period `index` (0 is the first). */
export function periodStart(m: HeldMembership, index: number): string {
  const t = term(m);
  // Billed from the gym's day: the first period is the part month, and the rest count from that day.
  // A screen's own copy of a membership may leave `fullFrom` out: read as none.
  const full = m.fullFrom ?? null;
  const base = full === null || index === 0 ? addTerms(m.startsOn, t.count, t.unit, index) : addTerms(full, t.count, t.unit, index - 1);
  return addDays(base, m.frozenDays + (index >= m.giftFrom ? m.giftDays : 0));
}

/** Which period `day` falls in: 0 for the first, and 0 for a day before it starts. */
export function periodIndex(m: HeldMembership, day: string): number {
  // The day as it would be had it never been frozen nor given days, so the first guess is
  // never too high: periods are counted from the start.
  const at = addDays(day, -m.frozenDays - m.giftDays);
  const t = term(m);
  // Counted from the gym's billing day where a part month comes first, as period 0.
  const anchor = m.fullFrom ?? m.startsOn;
  const before = (m.fullFrom ?? null) === null ? 0 : 1;
  // A first guess that is never too high, then forward to the period holding the day. A day
  // before the start is in none yet, and reads as the first.
  let index = 0;
  if (at > anchor) {
    const a = parts(anchor);
    const d = parts(at);
    if (a === null || d === null) throw new Error("not a day");
    if (t.unit === "day" || t.unit === "week") {
      index = before + Math.floor(daysBetween(anchor, at) / ((t.unit === "week" ? 7 : 1) * t.count));
    } else {
      const months = (d[0] - a[0]) * 12 + (d[1] - a[1]) - 1;
      index = before + Math.max(0, Math.floor(months / ((t.unit === "year" ? 12 : 1) * t.count)));
    }
  }
  while (periodStart(m, index + 1) <= day) index += 1;
  return index;
}

// ── Billing everyone on one day of the month (§14.8; ROADMAP 18y) ────────────

/** THE DAY A NEW MEMBERSHIP'S FULL PERIODS START, where the gym bills everyone on `billDay` of
 *  the month: the first such day after `startsOn`. Only a repeating membership counted in
 *  months or years; null for any other, where the gym has no day, and where it starts on that
 *  day already. */
export function fullFromOf(type: { kind: MembershipKind; termUnit: MembershipTermUnit | null }, startsOn: string, billDay: number | null): string | null {
  if (billDay === null || type.kind !== "recurring" || (type.termUnit !== "month" && type.termUnit !== "year")) return null;
  if (!Number.isInteger(billDay) || billDay < 1 || billDay > BILL_DAY_MAX) throw new Error(`not a billing day: ${String(billDay)}`);
  const p = parts(startsOn);
  if (p === null) throw new Error(`not a day: ${startsOn}`);
  if (p[2] === billDay) return null;
  const inMonth = dayOf(p[0], p[1], billDay);
  return p[2] < billDay ? inMonth : addMonths(inMonth, 1);
}

/** "1st", "2nd", "3rd", "11th", "22nd": a day of the month as it is said. */
export function dayOfMonthWords(day: number): string {
  const teen = day % 100 >= 11 && day % 100 <= 13;
  const end = teen ? "th" : day % 10 === 1 ? "st" : day % 10 === 2 ? "nd" : day % 10 === 3 ? "rd" : "th";
  return `${String(day)}${end}`;
}

/** The part month of a membership billed from the gym's day: the days from its start to that
 *  day, and the days of a whole period ending on it. Null for one with no part month. */
export function partPeriod(
  m: Pick<HeldMembership, "kind" | "termCount" | "termUnit" | "packDays" | "startsOn" | "fullFrom">,
): { days: number; fullDays: number } | null {
  const full = m.fullFrom ?? null;
  if (full === null) return null;
  const t = term(m);
  return { days: daysBetween(m.startsOn, full), fullDays: daysBetween(addTerms(full, t.count, t.unit, -1), full) };
}

/** THE PRICE OF THE PART MONTH: a whole period's price for the days used, rounded down to the
 *  cent. A billing day is never past the 28th, so the days are always fewer than a period's. */
export function partMinor(listedMinor: number, part: { days: number; fullDays: number }): number {
  return Math.floor((listedMinor * part.days) / part.fullDays);
}

/** What period `index` costs before tax, from what a whole period costs: the part month's share
 *  for the first period of one billed from the gym's day, else the whole. */
export function periodListedMinor(m: HeldMembership, index: number, listedMinor: number): number {
  const part = index === 0 ? partPeriod(m) : null;
  return part === null ? listedMinor : partMinor(listedMinor, part);
}

/** The day a repeating membership is paid up to: the first day not paid for. */
function paidUntil(m: HeldMembership): string {
  return periodStart(m, m.paidPeriods);
}

/** The last day it runs, or null for a repeating membership that goes on renewing. */
function lastDay(m: HeldMembership): string | null {
  if (m.kind === "recurring") {
    if (!m.renews) return addDays(paidUntil(m), -1);
    const after = endsAfter(m);
    return after === null ? null : addDays(periodStart(m, after), -1);
  }
  return addDays(periodStart(m, 1), -1);
}

/** The clock alone: an active membership past its last day, or a pack with no class
 *  left, has ended. Nothing else moves by itself. */
function settle(m: HeldMembership, today: string): HeldMembership {
  if (m.status !== "active") return m;
  const last = lastDay(m);
  const over = (last !== null && today > last) || (m.kind === "pack" && m.classesLeft === 0);
  return over ? { ...m, status: "ended" } : m;
}

export const heldMembershipViewSchema = z
  .object({
    status: heldMembershipShownSchema,
    /** The last day it runs: set for one that ends, null for one that renews and for
     *  one frozen (its dates move a day for every day frozen). */
    endsOn: z.string().nullable(),
    /** The next renewal of a repeating membership that renews; null while frozen. */
    renewsOn: z.string().nullable(),
    /** Its contract while it lasts (18v-i): its last day (moving with a freeze, as every
     *  date does), and whether it then renews or ends. Null for none, and once it is over. */
    contract: z.object({ until: z.string(), then: contractThenSchema }).strict().nullable().default(null),
    /** Its notice to cancel while it renews (18v-ii-a): the days, and whether notice is given. Null for none. */
    notice: z.object({ days: z.number().int(), given: z.boolean() }).strict().nullable().default(null),
    /** What is owed, or null where there is nothing to pay or it is over. `since` is
     *  the day the payment fell due; `until` the day a repeating one is paid up to. */
    payment: z
      .discriminatedUnion("state", [
        z.object({ state: z.literal("paid"), until: z.string().nullable() }).strict(),
        z.object({ state: z.literal("due"), since: z.string().nullable() }).strict(),
      ])
      .nullable(),
    can: z
      .object({
        freeze: z.boolean(),
        unfreeze: z.boolean(),
        cancel: z.boolean(),
        /** The last day it would run if cancelled at the end of what is paid. */
        cancelAtPeriodEnd: z.string().nullable(),
        /** The last day it would run if set to end with its contract (18v-i); null where it
         *  is in none, or one that ends already. */
        cancelAtContractEnd: z.string().nullable().default(null),
        /** Cancelling now or at the end of what is paid lets the member out of a contract
         *  that is running: it asks for the reason (18v-i). */
        releaseNeeded: z.boolean().default(false),
        /** The last day it would run if notice were given today (18v-ii-a); null where it has none, has
         *  notice given, or that is the same day as another way already offered. */
        cancelAfterNotice: z.string().nullable().default(null),
        /** The earliest last day its notice allows (18v-ii-a): ending before it asks the reason. Null
         *  where no notice applies. */
        noticeEnds: z.string().nullable().default(null),
        /** Giving notice today charges nothing more: what is paid already runs past the notice's end
         *  (18v-ii-a, re-check H3). False where it has no notice. */
        noticePaid: z.boolean().default(false),
        /** Ending it inside its minimum term with its early cancellation fee (18v-ii-b): the fee, and the last
         *  day it would run. Null where it holds no fee, is in no running term, or would run to the term's end anyway. */
        leaveEarly: z.object({ feeMinor: z.number().int().min(1), endsOn: z.string() }).strict().nullable().default(null),
        /** Cancel with a full refund (18v-iii): the last day of its cooling-off period, while today is inside it. */
        coolingOff: z.object({ until: z.string() }).strict().nullable().default(null),
        /** Mark paid: the count it moves to, and for a repeating one the day paid up to. */
        markPaid: z.object({ paidPeriods: z.number().int(), until: z.string().nullable() }).strict().nullable(),
        /** Take the last mark back. */
        undoPaid: z.object({ paidPeriods: z.number().int() }).strict().nullable(),
      })
      .strict(),
  })
  .strict();
export type HeldMembershipView = z.infer<typeof heldMembershipViewSchema>;

/** A membership's state, its dates and what is owed: `heldMembershipView` without what
 *  staff can do to it. A list of many people reads this alone. */
export type HeldMembershipFacts = Pick<HeldMembershipView, "status" | "endsOn" | "renewsOn" | "payment">;

/** What both readings of a membership the clock has been applied to work from. */
interface Settled {
  facts: HeldMembershipFacts;
  frozen: boolean;
  /** The day its dates are read on: a frozen membership's stand still at the day it was frozen. */
  asOf: string;
  upcoming: boolean;
  recurring: boolean;
  /** The day a repeating one is paid up to. */
  until: string | null;
}

function settled(m: HeldMembership, today: string): Settled {
  const frozen = m.status === "frozen";
  const asOf = frozen && m.frozenOn !== null ? m.frozenOn : today;
  const upcoming = !frozen && today < m.startsOn;
  const recurring = m.kind === "recurring";
  if (m.status === "ended" || m.status === "cancelled") {
    const last = lastDay(m);
    const facts = { status: m.status, endsOn: m.status === "cancelled" ? m.cancelledOn : last, renewsOn: null, payment: null };
    return { facts, frozen, asOf, upcoming, recurring, until: null };
  }
  const until = recurring ? paidUntil(m) : null;

  let payment: HeldMembershipView["payment"] = null;
  if (!m.free) {
    if (recurring && until !== null) {
      // Nothing marked paid is owing, from the start day where that is still to come.
      payment =
        until > asOf && m.paidPeriods > 0
          ? { state: "paid", until: frozen ? null : until }
          : { state: "due", since: frozen ? null : until };
    } else {
      payment = m.paidPeriods >= 1 ? { state: "paid", until: null } : { state: "due", since: frozen ? null : m.startsOn };
    }
  }
  const facts: HeldMembershipFacts = {
    status: upcoming ? "upcoming" : m.status,
    endsOn: frozen ? null : lastDay(m),
    renewsOn: renewalOn(m, today, frozen),
    payment,
  };
  return { facts, frozen, asOf, upcoming, recurring, until };
}

/** The next renewal: none while frozen, for one that will not renew, and none past a contract that ends. */
function renewalOn(m: HeldMembership, today: string, frozen: boolean): string | null {
  if (frozen || m.kind !== "recurring" || !m.renews) return null;
  const next = periodIndex(m, today) + 1;
  const after = endsAfter(m);
  return after !== null && next >= after ? null : periodStart(m, next);
}

/** What a held membership is on `today`, the gym's own day, without what staff can do. */
export function heldMembershipFacts(stored: HeldMembership, today: string): HeldMembershipFacts {
  return settled(settle(stored, today), today).facts;
}

/** Whether two memberships of ONE type would run at once for one person: both still in
 *  use on `today`, and neither over before the other starts. A frozen one, and a
 *  repeating one that renews, have no last day. Two class packs are never asked here: a
 *  second pack bought before the first runs out is an ordinary sale. */
export function sameTypeTwice(a: HeldMembership, b: HeldMembership, today: string): boolean {
  if (a.kind === "pack" || b.kind === "pack") return false;
  const [fa, fb] = [heldMembershipFacts(a, today), heldMembershipFacts(b, today)];
  const over = (status: string): boolean => status === "ended" || status === "cancelled";
  if (over(fa.status) || over(fb.status)) return false;
  return (fa.endsOn === null || fa.endsOn >= b.startsOn) && (fb.endsOn === null || fb.endsOn >= a.startsOn);
}

/** What a held membership is on `today`, the gym's own day. */
export function heldMembershipView(stored: HeldMembership, today: string): HeldMembershipView {
  const m = settle(stored, today);
  const { facts, frozen, asOf, upcoming, recurring, until } = settled(m, today);
  if (m.status === "ended" || m.status === "cancelled") {
    return {
      ...facts,
      contract: null,
      notice: null,
      can: {
        freeze: false,
        unfreeze: false,
        cancel: false,
        cancelAtPeriodEnd: null,
        cancelAtContractEnd: null,
        releaseNeeded: false,
        cancelAfterNotice: null,
        noticeEnds: null,
        noticePaid: false,
        leaveEarly: null,
        coolingOff: null,
        markPaid: null,
        undoPaid: null,
      },
    };
  }
  // A contract lasts until so many periods have begun; a member is held to it once the
  // membership has started, and while it still renews (one set to stop is let out already).
  const c = contractOf(m);
  const contractUntil = c === null ? null : addDays(periodStart(m, c.periods), -1);
  const contract =
    c === null || contractUntil === null || contractUntil < asOf || !m.renews || m.leftEarly === true ? null : { until: contractUntil, then: c.then };
  const inContract = contract !== null && !upcoming;
  // Paid past the minimum term already, ending with it would throw away months paid for: the end of
  // what is paid is the later end, and that is what Cancel offers (round one, H1).
  const paidPast = c !== null && m.paidPeriods > c.periods;
  // Its notice (18v-ii-a): given, it ends where the notice set it to; not given, giving it today ends it
  // at `willEnd`. A membership still to start cancels as before, with no notice.
  const noticeDays = recurring && m.renews ? (m.noticeDays ?? null) : null;
  const given = noticeDays !== null && (m.stopsAfter ?? null) !== null;
  const willEnd = upcoming ? null : noticeOf(m, today);
  const frozenSoFar = frozen && m.frozenOn !== null ? Math.max(0, daysBetween(m.frozenOn, today)) : 0;
  const givenEnds = given && !upcoming ? lastDay({ ...m, frozenDays: m.frozenDays + frozenSoFar }) : null;
  const noticeEnds = givenEnds ?? willEnd?.lastDay ?? null;
  const paidTo = m.status === "active" && recurring && m.renews && m.paidPeriods > 0 && until !== null && until > today ? addDays(until, -1) : null;

  let markPaid: HeldMembershipView["can"]["markPaid"] = null;
  let undoPaid: HeldMembershipView["can"]["undoPaid"] = null;
  if (!m.free) {
    if (recurring) {
      // One that will not renew takes no further payment, and its end day stands on
      // what is paid, so a mark is not taken back either.
      if (m.renews) {
        const next = m.paidPeriods + 1;
        // A contract that ends takes no payment for a period after it.
        const cap = endsAfter(m);
        if (next <= periodIndex(m, asOf) + 1 + HELD_PAID_AHEAD_MAX && (cap === null || next <= cap)) {
          markPaid = { paidPeriods: next, until: frozen ? null : periodStart(m, next) };
        }
        if (m.paidPeriods > m.paidFloor) undoPaid = { paidPeriods: m.paidPeriods - 1 };
      }
    } else if (m.paidPeriods === 0) {
      markPaid = { paidPeriods: 1, until: null };
    } else {
      undoPaid = { paidPeriods: 0 };
    }
  }

  return {
    ...facts,
    contract,
    // Not on one a minimum term ends by itself: no notice applies to it (round one, H2).
    notice: noticeDays === null || (!given && endsAfter(m) !== null) ? null : { days: noticeDays, given },
    can: {
      freeze: m.status === "active" && !upcoming,
      unfreeze: frozen,
      cancel: true,
      cancelAtPeriodEnd: paidTo,
      // Ending with the minimum term where the notice runs past it would cut the notice short.
      cancelAtContractEnd:
        contract !== null && contract.then === "renews" && !paidPast && (noticeEnds === null || noticeEnds <= contract.until) ? contract.until : null,
      releaseNeeded: inContract,
      // Offered where it ends on a day no other way does: later than what is paid, and than the term's end.
      cancelAfterNotice:
        willEnd !== null && (willEnd.periods > m.paidPeriods || paidTo === null) && !(contract !== null && !paidPast && willEnd.lastDay === contract.until) ? willEnd.lastDay : null,
      noticeEnds,
      noticePaid: willEnd !== null && willEnd.periods <= m.paidPeriods,
      leaveEarly: ((leave) => (leave === null || !inContract ? null : { feeMinor: m.leaveFeeMinor ?? 0, endsOn: leave.lastDay }))(leaveOf(m, today)),
      coolingOff: coolingOffOf(m, today),
      markPaid,
      undoPaid,
    },
  };
}

export type HeldMembershipEvent =
  | { type: "freeze" }
  | { type: "unfreeze" }
  /** `period_end`: a repeating membership runs to the end of what is paid, then stops.
   *  `contract_end`: it runs, and is paid for, to the end of its contract, then stops
   *  (18v-i). Today or at the end of what is paid, while a contract runs, lets the member
   *  out of it: `release` says why, and without it the cancel is refused. */
  | { type: "cancel"; when: CancelWhen; release?: ContractRelease; change?: true }
  /** Keep my membership (18l-ii-a): a cancel that left it running to a last day, undone before that day passes. `when`
   *  is the way it was cancelled, so exactly what that cancel changed is put back. */
  | { type: "keep"; when: KeepWhen }
  /** Undo cancellation (18l-ii-b): every front desk cancel that left it running to a last day (`ways`: staff may end it
   *  sooner after giving notice, or leave early after ending it with the minimum term), undone together, each by its own
   *  `keep`, in the order those need. */
  | { type: "undo_cancel"; ways: readonly KeepWhen[] }
  /** The count of paid periods to move to: one more, or one fewer. */
  | { type: "paid"; paidPeriods: number };

/** The ways of cancelling that leave a membership running to a last day, and so can be kept. Today and inside a
 *  cooling-off period end it at once. */
export const KEEP_WHENS = ["period_end", "notice", "contract_end", "leave_early"] as const satisfies readonly CancelWhen[];
export type KeepWhen = (typeof KEEP_WHENS)[number];
/** The order `undo_cancel` undoes them in: leaving early first (the others refuse one that left early), then the end of
 *  what is paid (the notice and the minimum term ask for one that renews). */
export const UNDO_CANCEL_ORDER = ["leave_early", "period_end", "notice", "contract_end"] as const satisfies readonly KeepWhen[];
export const isKeepWhen = (when: CancelWhen): when is KeepWhen => when === "period_end" || when === "notice" || when === "contract_end" || when === "leave_early";

/** `notice`: it runs, and is paid for, to the end of the period its notice ends in, then stops (18v-ii-a).
 *  `leave_early`: it leaves a running minimum term with its early cancellation fee, ending as `leaveOf` says (18v-ii-b).
 *  `cooling_off`: inside its cooling-off period it is cancelled today, held to no minimum term, notice or fee, and what
 *  was paid for it is to be given back in full (18v-iii). */
export type CancelWhen = "today" | "period_end" | "contract_end" | "notice" | "leave_early" | "cooling_off";

export type HeldMembershipMove =
  /** `changed` false: it was already so, and nothing is to be written. */
  | { ok: true; membership: HeldMembership; changed: boolean }
  | { ok: false; reason: "not_allowed" | "release_needed" };

/** THE ONE TRANSITION (CLAUDE.md §4, Money). The clock is applied first, so an
 *  event meets the membership as it is today; an event that asks for what is already
 *  so answers `changed: false`, so the same request arriving twice changes it once. */
export function moveHeldMembership(stored: HeldMembership, event: HeldMembershipEvent, today: string): HeldMembershipMove {
  const m = settle(stored, today);
  const settled = m !== stored;
  const same: HeldMembershipMove = { ok: true, membership: m, changed: settled };
  const refused: HeldMembershipMove = { ok: false, reason: "not_allowed" };
  const view = heldMembershipView(m, today);

  switch (event.type) {
    case "freeze":
      if (m.status === "frozen") return same;
      if (!view.can.freeze) return refused;
      return { ok: true, membership: { ...m, status: "frozen", frozenOn: today }, changed: true };

    case "unfreeze": {
      if (m.status === "active") return same;
      if (m.status !== "frozen" || m.frozenOn === null) return refused;
      // Every day frozen is given back: each later date moves by exactly that many days.
      const days = Math.max(0, daysBetween(m.frozenOn, today));
      return {
        ok: true,
        membership: { ...m, status: "active", frozenOn: null, frozenDays: m.frozenDays + days },
        changed: true,
      };
    }

    case "cancel":
      if (event.when === "cooling_off") {
        // The same press twice is one: cancelled so already, it is answered as done.
        if (m.changedMind === true) return same;
        if (view.can.coolingOff === null) return refused;
        return { ok: true, membership: { ...m, status: "cancelled", frozenOn: null, cancelledOn: today, changedMind: true }, changed: true };
      }
      if (event.when === "leave_early") {
        if (m.leftEarly === true) return same;
        const leave = view.can.leaveEarly === null ? null : leaveOf(m, today);
        if (leave === null) return refused;
        return { ok: true, membership: { ...m, ...leave.patch, leftEarly: true }, changed: true };
      }
      if (event.when === "notice") {
        if (view.notice?.given === true) return same;
        const notice = view.can.cancelAfterNotice === null ? null : noticeOf(m, today);
        if (notice === null) return refused;
        return { ok: true, membership: { ...m, stopsAfter: notice.periods }, changed: true };
      }
      if (event.when === "contract_end") {
        if (view.contract?.then === "ends") return same;
        if (view.can.cancelAtContractEnd === null) return refused;
        return { ok: true, membership: { ...m, contractThen: "ends" }, changed: true };
      }
      // What is already so is answered before the contract is asked about: a request sent twice is one.
      if (event.when === "period_end" && m.status === "active" && m.kind === "recurring" && !m.renews) return same;
      if (event.when === "today" && m.status === "cancelled") return same;
      // Change membership stops the old one with `change`: it is not held to a minimum term or a notice,
      // as the member stays, on another membership (18v-i; 18v-ii-a, round one, C1).
      if (event.change !== true && (releaseAsked(view, event.when) || noticeAsked(view, event.when)) && event.release === undefined) return { ok: false, reason: "release_needed" };
      if (event.when === "period_end") {
        if (m.status === "active" && m.kind === "recurring" && !m.renews) return same;
        if (view.can.cancelAtPeriodEnd === null) return refused;
        return { ok: true, membership: { ...m, renews: false, stopsAfter: null }, changed: true };
      }
      if (m.status === "cancelled") return same;
      if (!view.can.cancel) return refused;
      return { ok: true, membership: { ...m, status: "cancelled", frozenOn: null, cancelledOn: today }, changed: true };

    case "keep": {
      // Only while it still runs: the clock has ended one whose last day passed, and a cancel today ended it already.
      if (m.kind !== "recurring" || (m.status !== "active" && m.status !== "frozen")) return refused;
      const stops = m.stopsAfter ?? null;
      const left = m.leftEarly === true;
      switch (event.when) {
        case "period_end":
          if (left) return refused;
          if (m.renews) return same;
          return { ok: true, membership: { ...m, renews: true, stopsAfter: null }, changed: true };
        case "notice":
          if (left || !m.renews) return refused;
          if (stops === null) return same;
          return { ok: true, membership: { ...m, stopsAfter: null }, changed: true };
        case "contract_end":
          if (left || !m.renews) return refused;
          if (m.contractThen === "renews") return same;
          if (m.contractThen !== "ends" || contractOf(m) === null) return refused;
          return { ok: true, membership: { ...m, contractThen: "renews" }, changed: true };
        case "leave_early":
          if (!left) return m.renews && stops === null ? same : refused;
          return { ok: true, membership: { ...m, leftEarly: false, renews: true, stopsAfter: null }, changed: true };
      }
    }

    case "undo_cancel": {
      const ways = UNDO_CANCEL_ORDER.filter((w) => event.ways.includes(w));
      if (ways.length === 0) return refused;
      let at = m;
      let moved = settled;
      for (const when of ways) {
        const step = moveHeldMembership(at, { type: "keep", when }, today);
        if (!step.ok) return refused;
        at = step.membership;
        moved = moved || step.changed;
      }
      return { ok: true, membership: at, changed: moved };
    }

    case "paid":
      if (event.paidPeriods === m.paidPeriods && (m.status === "active" || m.status === "frozen")) return same;
      if (view.can.markPaid?.paidPeriods === event.paidPeriods || view.can.undoPaid?.paidPeriods === event.paidPeriods) {
        return { ok: true, membership: { ...m, paidPeriods: event.paidPeriods }, changed: true };
      }
      return refused;
  }
}

/** Whether a cancel `when` lets the member out of a running minimum term early, and so asks why:
 *  today, or at the end of what is paid where that is before the term's last day. Ending with the
 *  term, or on or after its last day, is no release (round one, L2). */
export function releaseAsked(view: Pick<HeldMembershipView, "contract" | "can">, when: CancelWhen): boolean {
  if (!view.can.releaseNeeded || view.contract === null || when === "contract_end" || when === "notice" || when === "leave_early" || when === "cooling_off") return false;
  if (when === "today") return true;
  const paidTo = view.can.cancelAtPeriodEnd;
  return paidTo !== null && paidTo < view.contract.until;
}

/** Whether a cancel `when` ends a membership before its notice allows, and so asks why (18v-ii-a):
 *  today, or at the end of what is paid where that is before the notice's end. Giving the notice,
 *  or ending with a minimum term the notice does not run past, is not. */
export function noticeAsked(view: Pick<HeldMembershipView, "can">, when: CancelWhen): boolean {
  const ends = view.can.noticeEnds;
  if (ends === null || when === "contract_end" || when === "notice" || when === "leave_early" || when === "cooling_off") return false;
  if (when === "today") return true;
  const paidTo = view.can.cancelAtPeriodEnd;
  return paidTo !== null && paidTo < ends;
}

/** What a type has to hold for a membership to be worked out from it. */
export interface HeldMembershipTerms {
  kind: MembershipKind;
  termCount: number | null;
  termUnit: MembershipTermUnit | null;
  packClasses: number | null;
  packDays: number | null;
  priceMinor: number;
  /** Its contract (18v-i); left out is none. */
  contractPeriods?: number | null;
  contractThen?: ContractThen | null;
  /** Its notice to cancel (18v-ii-a); left out is none. */
  noticeDays?: number | null;
  /** Its minimum term's early cancellation fee (18v-ii-b); left out is none. */
  leaveFeeMinor?: number | null;
  /** Its cooling-off period in days (18v-iii); left out is none. */
  coolingOffDays?: number | null;
}

/** The contract a membership given from `type` holds: a repeating one's only. */
function contractFrom(type: HeldMembershipTerms): { contractPeriods: number | null; contractThen: ContractThen | null; leaveFeeMinor: number | null } {
  const periods = type.contractPeriods ?? null;
  const then = type.contractThen ?? null;
  const fee = type.leaveFeeMinor ?? null;
  return type.kind === "recurring" && periods !== null && then !== null
    ? { contractPeriods: periods, contractThen: then, leaveFeeMinor: fee !== null && fee > 0 ? fee : null }
    : { contractPeriods: null, contractThen: null, leaveFeeMinor: null };
}

export type GiveHeldMembership =
  | { ok: true; membership: HeldMembership }
  | { ok: false; reason: "start_out_of_range" | "already_over" };

/** A membership as it is when staff give it: the type's term, a start day, and whether
 *  it is paid. `paid` on a repeating membership that started earlier means paid up to
 *  the end of the period today falls in; unpaid, that period is the one owed. `billDay` is
 *  the day of the month the gym bills everyone on (18y), null for none. */
export function giveHeldMembership(type: HeldMembershipTerms, startsOn: string, paid: boolean, today: string, billDay: number | null = null): GiveHeldMembership {
  if (!isCalendarDay(startsOn) || startsOn < HELD_START_MIN || startsOn > addDays(today, HELD_START_AHEAD_DAYS)) {
    return { ok: false, reason: "start_out_of_range" };
  }
  const base: HeldMembership = {
    kind: type.kind,
    termCount: type.termCount,
    termUnit: type.termUnit,
    packClasses: type.packClasses,
    packDays: type.packDays,
    free: type.priceMinor === 0,
    startsOn,
    frozenDays: 0,
    giftDays: 0,
    giftFrom: 0,
    status: "active",
    frozenOn: null,
    cancelledOn: null,
    paidPeriods: 0,
    paidFloor: 0,
    renews: type.kind === "recurring",
    classesLeft: type.kind === "pack" ? type.packClasses : null,
    fullFrom: fullFromOf(type, startsOn, billDay),
    ...contractFrom(type),
    noticeDays: type.kind === "recurring" && type.priceMinor > 0 ? (type.noticeDays ?? null) : null,
    stopsAfter: null,
    leftEarly: false,
    // Its cooling-off days count from today, the day it is added, or its start where earlier (18v-iii).
    coolingOffDays: type.priceMinor > 0 ? (type.coolingOffDays ?? null) : null,
    coolingOffAdded: today,
    coolingOffSigned: null,
    changedMind: false,
  };
  const free = base.free;
  const current = type.kind === "recurring" ? periodIndex(base, today) : 0;
  // The periods before it was given are not this app's to ask about: they count as paid,
  // and no mark is taken back into them.
  const paidFloor = free ? 0 : current;
  const membership = { ...base, paidFloor, paidPeriods: free ? 0 : current + (paid ? 1 : 0) };
  if (settle(membership, today).status === "ended") return { ok: false, reason: "already_over" };
  return { ok: true, membership };
}

// ── A membership taken from the gym's own list (§13.2; ROADMAP 17a-iii) ─────────

/** What a gym's list says about a person's membership: its end-or-renewal day, and
 *  which of the two the gym's own heading called it. */
export interface ListMembershipDates {
  endsOn: string | null;
  endsOnKind: "ends" | "renews" | null;
}

/** A list's day further ahead than this is not taken. */
export const LINK_DAY_AHEAD_DAYS = 5 * 366;
/** How many periods back a start is looked for. Weekly, five years ahead, is 261. */
const LINK_PERIODS_MAX = 600;

/** Whether the list's day settles what is paid: `settled` (paid up, or nothing to
 *  pay), `due` (its renewal day has passed), or `ask` (the list does not say, so
 *  staff do). */
export type LinkGroup = "settled" | "due" | "ask";

export type LinkedHeldMembership =
  | { ok: true; membership: HeldMembership; group: LinkGroup }
  | { ok: false; reason: "ended_in_list" | "day_out_of_range" };

/** A membership as it is when a list's word is linked to a type: THE LIST'S DAY IS
 *  KEPT. "Renews 14 Nov" is the first day not paid for; "Ends 31 Dec" is the last
 *  day covered, so the first day not covered is the day after.
 *
 *  A repeating membership is paid up to that day; where that day has passed it owes
 *  from the period today falls in, never for the periods before it. Any other kind runs through that day, and whether it is paid is staff's
 *  answer (`paid`), as it is where the list has no day at all: such a membership
 *  starts today. A start day is worked back from the list's day and is never after
 *  today, so nobody on the list is given a membership that has not started. */
export function linkHeldMembership(
  type: HeldMembershipTerms,
  dates: ListMembershipDates,
  paid: boolean,
  today: string,
): LinkedHeldMembership {
  const free = type.priceMinor === 0;
  if (dates.endsOn === null) {
    // A contract signed in the gym's old software is not known here: none is invented (18v-i).
    const made = giveHeldMembership({ ...type, contractPeriods: null, contractThen: null, noticeDays: null, leaveFeeMinor: null }, today, paid, today);
    if (!made.ok) return { ok: false, reason: "day_out_of_range" };
    return { ok: true, membership: made.membership, group: free ? "settled" : "ask" };
  }
  if (!isCalendarDay(dates.endsOn)) return { ok: false, reason: "day_out_of_range" };
  // The first day the list does not cover.
  const edge = dates.endsOnKind === "renews" ? dates.endsOn : addDays(dates.endsOn, 1);
  if (edge <= HELD_START_MIN || edge > addDays(today, LINK_DAY_AHEAD_DAYS)) return { ok: false, reason: "day_out_of_range" };

  const base: HeldMembership = {
    kind: type.kind,
    termCount: type.termCount,
    termUnit: type.termUnit,
    packClasses: type.packClasses,
    packDays: type.packDays,
    free,
    startsOn: today,
    frozenDays: 0,
    giftDays: 0,
    giftFrom: 0,
    status: "active",
    frozenOn: null,
    cancelledOn: null,
    paidPeriods: 0,
    paidFloor: 0,
    renews: type.kind === "recurring",
    classesLeft: type.kind === "pack" ? type.packClasses : null,
    // The list's own day is kept: never billed from the gym's day.
    fullFrom: null,
  };
  const t = term(base);

  if (type.kind !== "recurring") {
    if (edge <= today) return { ok: false, reason: "ended_in_list" };
    // One term back from the list's day, and no later than today. Where the type's
    // own term does not reach the list's day from there, the days between are added
    // after it, as frozen days are.
    const back = addTerms(edge, t.count, t.unit, -1);
    const startsOn = back > today ? today : back;
    if (startsOn < HELD_START_MIN) return { ok: false, reason: "day_out_of_range" };
    const frozenDays = daysBetween(addTerms(startsOn, t.count, t.unit, 1), edge);
    const membership = { ...base, startsOn, frozenDays, paidPeriods: !free && paid ? 1 : 0 };
    return { ok: true, membership, group: free ? "settled" : "ask" };
  }

  // Repeating: a start day so many whole periods before the list's day, so each
  // renewal after it falls on the list's day of the month (31 Mar, 30 Apr, 31 May).
  // A month's end can cut the way back short (one month before 31 Mar is 28 Feb, and
  // one month on from that is 28 Mar), so the first start that comes back to the
  // list's day exactly is the one taken.
  let found: { startsOn: string; periods: number; frozenDays: number } | null = null;
  let nearest: { startsOn: string; periods: number; frozenDays: number } | null = null;
  for (let periods = 1; periods <= LINK_PERIODS_MAX && found === null; periods += 1) {
    const startsOn = addTerms(edge, t.count, t.unit, -periods);
    if (startsOn > today) continue;
    const short = daysBetween(addTerms(startsOn, t.count, t.unit, periods), edge);
    if (short === 0) found = { startsOn, periods, frozenDays: 0 };
    else nearest ??= { startsOn, periods, frozenDays: short };
  }
  const at = found ?? nearest;
  // No start a hand-given membership could not have either.
  if (at === null || at.startsOn < HELD_START_MIN) return { ok: false, reason: "day_out_of_range" };
  const listed = {
    ...base,
    startsOn: at.startsOn,
    frozenDays: at.frozenDays,
    paidPeriods: free ? 0 : at.periods,
    // Every period up to the list's day is the list's own fact, not a mark staff made:
    // none of them can be taken back.
    paidFloor: free ? 0 : at.periods,
  };
  // Where the list's day has passed, the periods between it and the one today falls in
  // were the gym's other software's to ask about, not this app's (Kd, RULINGS 2026-10-10):
  // the person owes from the period they are in now, as one given by hand does.
  const current = free ? 0 : periodIndex(listed, today);
  const membership = current > listed.paidPeriods ? { ...listed, paidPeriods: current, paidFloor: current } : listed;
  return { ok: true, membership, group: free || edge > today ? "settled" : "due" };
}

/** The renewal day a screen prints for a repeating membership taken from the list: the
 *  LIST's day. A person paid further ahead than one period (a year paid on a type set up
 *  as monthly) renews in the rule every period, and owes nothing until the list's day,
 *  which is the day they are paid up to: that is the day shown while it is the later. */
export function shownRenewal(view: Pick<HeldMembershipView, "renewsOn" | "payment">): string | null {
  const until = view.payment !== null && view.payment.state === "paid" ? view.payment.until : null;
  return until !== null && view.renewsOn !== null && until > view.renewsOn ? until : view.renewsOn;
}

// ── Refer a friend's free days (§16.3; ROADMAP 20e-ii-b-ii-b) ────────────────


// ── A fee while frozen (ROADMAP 18z) ─────────────────────────────────────────

/** Whether a gym's freeze fee is charged on this membership: one that renews by itself and has a
 *  price. One paid once, a pack, a trial and a free one freeze with no fee. */
export function freezeFeeApplies(m: Pick<HeldMembership, "kind" | "renews" | "free">): boolean {
  return m.kind === "recurring" && m.renews && !m.free;
}

/** THE MONTH OF A FREEZE THAT `today` FALLS IN, the gym's own day, which the freeze fee is
 *  charged for: the first from the day it was frozen, then one each month on that day while it
 *  stays frozen. Each is counted from the freeze day (31 Jan, 28 Feb, 31 Mar), never from the month
 *  before, and each ends the day before the next begins, so no day is charged twice or missed.
 *  Only this month is ever opened: one that began before the month today falls in with no fee was
 *  never asked for (the person was a past member then) and is never charged afterwards, as a
 *  period's bill is not (`countAfterGap`); the month today falls in is, even where it began while
 *  they were away. Null before the freeze. */
export function freezeFeeMonth(frozenOn: string, today: string): { from: string; to: string } | null {
  const p = parts(frozenOn);
  const q = parts(today);
  if (p === null || q === null) throw new Error(`not a day: ${frozenOn} or ${today}`);
  if (today < frozenOn) return null;
  // The months between them, or one fewer where today is before the freeze day in its month.
  const months = (q[0] - p[0]) * 12 + (q[1] - p[1]);
  const k = addMonths(frozenOn, months) > today ? months - 1 : months;
  return { from: addMonths(frozenOn, k), to: addDays(addMonths(frozenOn, k + 1), -1) };
}

/** The day a membership's dates are read on: a frozen one's stand still at its freeze. */
const asOfDay = (m: HeldMembership, today: string): string => (m.status === "frozen" && m.frozenOn !== null ? m.frozenOn : today);

/** FREE DAYS ADDED to a membership the person pays for and still has: at the end of the
 *  period they are in now, or of what they have paid where that is further on, so the next
 *  renewal (or the last day) moves later by `days` and nothing already begun moves. Days
 *  given earlier whose period has not begun take these with them. Days given earlier whose
 *  period has begun are folded into `frozenDays`, which moves only periods already over and
 *  paid for. `from` is the period the days go before. Null where none can be given: a free
 *  one, one that is over, or one whose earlier free days and what is paid no longer meet
 *  (paid on past where those days wait, or still owed for a period from before them), where
 *  one place for both would move a period paid for or owed. */
export function addGiftDays(stored: HeldMembership, days: number, today: string): { membership: HeldMembership; from: number } | null {
  if (!Number.isInteger(days) || days < 1 || days > GIFT_DAYS_MAX) return null;
  const m = settle(stored, today);
  if (m.free || m.status === "ended" || m.status === "cancelled") return null;
  const now = periodIndex(m, asOfDay(m, today));
  const from = m.kind === "recurring" ? Math.max(now + 1, m.paidPeriods) : 1;
  if (m.giftDays > 0 && m.giftFrom > now) {
    // Earlier days not begun take these only where both belong: what is paid may have moved
    // since, either way (round one, H1).
    return m.giftFrom === from ? { membership: { ...m, giftDays: m.giftDays + days }, from } : null;
  }
  if (m.giftDays > 0 && m.paidPeriods < m.giftFrom) return null;
  return { membership: { ...m, frozenDays: m.frozenDays + m.giftDays, giftDays: days, giftFrom: from }, from };
}

/** FREE DAYS TAKEN BACK (the friend's payment voided or refunded in full): only while the
 *  person has not reached the first of them, and only where they still go before `from`.
 *  Once they are in them, or the membership is over, they stay: null. */
export function takeBackGiftDays(stored: HeldMembership, days: number, from: number, today: string): HeldMembership | null {
  const m = settle(stored, today);
  if (m.status === "ended" || m.status === "cancelled") return null;
  if (m.giftFrom !== from || m.giftDays < days) return null;
  if (asOfDay(m, today) >= addDays(periodStart(m, from), -m.giftDays)) return null;
  return { ...m, giftDays: m.giftDays - days };
}

/** Free days on a membership cancelled before the first of them: nobody had any of them, so
 *  the gift can be taken back with the membership left as it is (the data-integrity pass
 *  over item 20, L3). */
export function giftDaysNeverReached(stored: HeldMembership, days: number, from: number, today: string): boolean {
  const m = settle(stored, today);
  if (m.status !== "cancelled" || m.cancelledOn === null) return false;
  if (m.giftFrom !== from || m.giftDays < days) return false;
  return m.cancelledOn < addDays(periodStart(m, from), -m.giftDays);
}

/** The day a membership given free days next renews on, or ends on, as the member is told;
 *  null while it is frozen, whose dates move when it is unfrozen. */
export function giftDaysNextDay(m: HeldMembership, from: number): { renews: boolean; day: string } | null {
  if (m.status === "frozen") return null;
  // Where a notice given or a minimum term ends it, a period from `from` on may never come (round one, H1).
  const cap = endsAfter(m);
  if (m.kind === "recurring" && m.renews && (cap === null || from < cap)) return { renews: true, day: periodStart(m, from) };
  const last = lastDay(m);
  return last === null ? null : { renews: false, day: last };
}

/** Which of a person's memberships free days go on: of those that can take them, the one
 *  whose next date (its renewal, else its last day) comes first; a frozen one after those;
 *  then the one that started first. Null where none can. */
export function giftDaysTarget<T extends { id: string; membership: HeldMembership }>(rows: readonly T[], today: string): T | null {
  const next = (m: HeldMembership): string => {
    const facts = heldMembershipFacts(m, today);
    return facts.renewsOn ?? facts.endsOn ?? "9999-12-31";
  };
  const can = rows.filter((r) => addGiftDays(r.membership, 1, today) !== null);
  can.sort(
    (a, b) =>
      (next(a.membership) < next(b.membership) ? -1 : next(a.membership) > next(b.membership) ? 1 : 0) ||
      (a.membership.startsOn < b.membership.startsOn ? -1 : a.membership.startsOn > b.membership.startsOn ? 1 : 0) ||
      (a.id < b.id ? -1 : 1),
  );
  return can[0] ?? null;
}

// ── The wire ────────────────────────────────────────────────────────────────

const daySchema = z.string().regex(DAY);

/** A tax rate as a membership charges it: its name and percentage. */
export const heldTaxSchema = z.object({ name: z.string(), pcm: z.number().int().min(1).max(SALES_TAX_PCM_MAX) }).strict();
export type HeldTax = z.infer<typeof heldTaxSchema>;
/** The rates a membership charges, in order (18b-v-b); empty for no tax. */
export const heldTaxesSchema = z.array(heldTaxSchema).max(TAX_RATES_MAX);

/** One held membership, as the console reads it. `typeName` is the type's name now;
 *  the price and the term are the type's as they were when it was given. */
export const heldMembershipSchema = z
  .object({
    id: z.uuid(),
    typeId: z.uuid(),
    typeName: z.string(),
    kind: membershipKindSchema,
    priceMinor: z.number().int().min(0),
    currency: z.string().regex(/^[A-Z]{3}$/),
    termCount: z.number().int().nullable(),
    termUnit: membershipTermUnitSchema.nullable(),
    packClasses: z.number().int().nullable(),
    packDays: z.number().int().nullable(),
    startsOn: daySchema,
    /** Billed from the gym's day (18y): the day its full periods start; its first bill is the part month before it. */
    fullFrom: daySchema.nullable().default(null),
    frozenOn: daySchema.nullable(),
    /** The freeze fee a month (18z): while it is frozen, what this freeze charges (0 where it was
     *  frozen with none); else what a freeze today would charge, 0 where the gym has no fee or it
     *  does not apply (`freezeFeeApplies`). */
    freezeFeeMinor: z.number().int().min(0).default(0),
    /** Where a freeze today would charge a fee: the day its first fee falls due, today, or a month on
     *  where a fee of an earlier freeze still covers today (18z). Null where none would be charged. */
    freezeFeeFirstOn: daySchema.nullable().default(null),
    classesLeft: z.number().int().min(0).nullable(),
    /** Its contract's length in payments (18v-i), as it was given; null for none. */
    contractPeriods: z.number().int().min(1).nullable().default(null),
    /** Why the member was let out of their contract, where staff cancelled it inside one (18v-i). */
    release: contractReleaseSchema.nullable().default(null),
    /** Why it was ended before its notice allowed, where staff did so outside a minimum term (18v-ii-a). */
    noticeWaived: contractReleaseSchema.nullable().default(null),
    /** Its minimum term's early cancellation fee as it was given (18v-ii-b); null for none. */
    leaveFeeMinor: z.number().int().min(1).nullable().default(null),
    /** Staff ended it inside its minimum term with that fee (18v-ii-b). */
    leftEarly: z.boolean().default(false),
    /** Its cooling-off period in days as it was given (18v-iii); null for none. */
    coolingOffDays: z.number().int().min(1).nullable().default(null),
    /** Staff cancelled it inside its cooling-off period, with a full refund (18v-iii). */
    changedMind: z.boolean().default(false),
    /** Taken from the gym's own list (17a-iii): its start day was worked back from the
     *  list's day, so a screen does not print it as the day the person started. */
    fromList: z.boolean(),
    /** The newest period counted as paid was settled by a bill staff cancelled, not by a
     *  payment (18a-ii): the page says nothing is owed for it, never that it was paid. */
    notCharged: z.boolean(),
    /** Everything paid for the newest period counted as paid was given back (18a-ii): the
     *  page says "Refunded" for it, never "Paid". The days are kept (RULINGS 2026-10-10). */
    refundedInFull: z.boolean(),
    /** That money is still with Square: the line says Refund pending until it has finished (18d-iv-b-i). */
    refundPending: z.boolean().default(false),
    /** The discount it was given with (18b-ii-b), as it was then: what came off each
     *  discounted payment and which those are. With "every", `priceMinor` is already the
     *  price after it; with "first", `priceMinor` is the full price of every later period. */
    discount: z
      .object({ name: z.string(), offMinor: z.number().int().min(1), payments: z.enum(MEMBERSHIP_PAYMENTS) })
      .strict()
      .nullable(),
    /** Refer a friend's free days added to it (20e-ii-b-ii-b), and the friend each was for
     *  inviting (by the gym's list; null where that record is gone). Its dates already hold them. */
    freeDays: z
      .array(z.object({ days: z.number().int().min(1).max(GIFT_DAYS_MAX), friendName: z.string().min(1).nullable() }).strict())
      .default([]),
    /** The tax rates it was sold with, in order, as each rate is now (18b-iii; 18b-v-b): every
     *  bill opened from here on charges them. Empty for no tax. */
    taxes: heldTaxesSchema,
    view: heldMembershipViewSchema,
    /** Change membership (18x): the one it was changed from, by its type's name now. */
    changedFrom: z.object({ typeName: z.string(), stopped: z.boolean().default(false) }).strict().nullable().default(null),
    /** The one it was changed to, while that one stands, and the day it starts. */
    changedTo: z.object({ typeName: z.string(), startsOn: daySchema }).strict().nullable().default(null),
    /** Its bills and payments (18a-i); null for a reader without the `billing.members` tick. */
    billing: memberBillingSchema.nullable(),
    /** Its membership agreement, where it was signed (18u-i): when. */
    agreement: z.object({ at: z.string() }).strict().nullable().default(null),
    /** The business asks for an agreement to be signed for it (18u-ii-a): the one its line of the
     *  price list uses is in use. */
    agreementAsked: z.boolean().default(false),
    /** The emailed link to sign its agreement (18u-ii-b), while it works: unused, not expired,
     *  and sent to the address the record has now. */
    agreementLink: z.object({ sentAt: z.string(), expiresAt: z.string() }).strict().nullable().default(null),
    /** Cancelled by the member, or whoever pays for them, in the app (18l): when, by whom and why. */
    appCancel: appCancelSchema.nullable().default(null),
    /** Cancelled at the front desk to end on a later day, still running, and not cancelled in the app (18l-ii-b):
     *  staff see Undo cancellation. */
    undoCancel: z.boolean().default(false),
  })
  .strict();
export type HeldMembershipItem = z.infer<typeof heldMembershipSchema>;

/** A type on the price list that can be given, with what the Add form works its dates
 *  out from. */
export const heldMembershipTypeChoiceSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    kind: membershipKindSchema,
    priceMinor: z.number().int().min(0),
    currency: z.string().regex(/^[A-Z]{3}$/),
    termCount: z.number().int().nullable(),
    termUnit: membershipTermUnitSchema.nullable(),
    packClasses: z.number().int().nullable(),
    packDays: z.number().int().nullable(),
    /** The tax rates its bills charge, in order (18b-iii; 18b-v-b); empty for no tax. */
    taxes: heldTaxesSchema,
    /** Charged on the first bill (18t); 0 for none. */
    joiningFeeMinor: z.number().int().min(0).default(0),
    /** Its contract (18v-i), which a membership given from it holds; both null for none. */
    contractPeriods: z.number().int().min(1).nullable().default(null),
    contractThen: contractThenSchema.nullable().default(null),
    /** Its notice to cancel in days (18v-ii-a), which a membership given from it holds; null for none. */
    noticeDays: z.number().int().min(1).nullable().default(null),
    /** Its minimum term's early cancellation fee (18v-ii-b), which a membership given from it holds; null for none. */
    leaveFeeMinor: z.number().int().min(1).nullable().default(null),
    /** Its cooling-off period in days (18v-iii), which a membership given from it holds; null for none. */
    coolingOffDays: z.number().int().min(1).nullable().default(null),
  })
  .strict();
export type HeldMembershipTypeChoice = z.infer<typeof heldMembershipTypeChoiceSchema>;

/** What the gym's own member list says this person's membership is (17a-iii): the name
 *  as the list wrote it, its end-or-renewal day, and how that name stands with the price
 *  list. `type` is the live type the name is (one staff said it is, or a type of that
 *  very name), null where it is not set up; `held` is whether this person has, or has
 *  had, that type. A person's page says it in the Memberships box, so the box never
 *  reads "No membership yet" beside a list that names one. */
export const listedMembershipSchema = z
  .object({
    word: z.string().min(1),
    endsOn: daySchema.nullable(),
    endsOnKind: z.enum(["ends", "renews"]).nullable(),
    type: z.object({ id: z.uuid(), name: z.string() }).strict().nullable(),
    /** The list's name is that type's own name, as the server folds both. */
    ownName: z.boolean(),
    held: z.boolean(),
  })
  .strict();
export type ListedMembership = z.infer<typeof listedMembershipSchema>;

/** A record's memberships. `today` is the gym's own day, the one every date here was
 *  worked out on; `past` is true for a past member, whose memberships are not in use.
 *  `memberships` holds every one in use and the newest of the ones that are over;
 *  `earlierNotShown` counts the older ones left out. `types` are the gym's live types.
 *  `listed` is what the member list says their membership is, null where it says
 *  nothing or the person is a past member. */
export const heldMembershipsResponseSchema = z
  .object({
    today: daySchema,
    past: z.boolean(),
    memberships: z.array(heldMembershipSchema),
    earlierNotShown: z.number().int().min(0),
    types: z.array(heldMembershipTypeChoiceSchema),
    listed: listedMembershipSchema.nullable(),
    /** Whether this reader may record payments (`billing.members`). */
    canBill: z.boolean(),
    /** The gym's discounts in use that are for memberships (18b-ii-b), for the Add form. */
    discounts: z.array(gymDiscountSchema),
    /** Refer a friend's gift where this person is a friend a member invited and has not had
     *  it (20e-ii-b-i): filled in on the Add form, with Remove. Null otherwise. */
    friendGift: friendGiftSchema.nullable().default(null),
    /** This person's own Refer a friend gift, for inviting a friend who joined and paid, where
     *  it is waiting (20e-ii-b-ii-a): filled in on the Add form, with Remove. Null otherwise. */
    memberGift: memberGiftSchema.nullable().default(null),
    /** Their gift off products waiting at Sell, said beside the one above (20e-ii-b-ii-b,
     *  round one L3): Add membership never fills it in. Null otherwise. */
    memberGiftAtSell: memberGiftSchema.nullable().default(null),
    /** A member buying a line in the app for this record right now (18k-iii-a), for a reader who takes payments. */
    appBuying: appPurchaseOpenSchema.nullable().default(null),
    /** Purchases in the app that gave nothing though Square may have taken money, until staff mark them checked. */
    appBuyChecks: z.array(appPurchaseCheckSchema).default([]),
    /** Whether the gym's prices already hold the tax, or it is added on top (18b-iii). */
    taxIncluded: z.boolean(),
    /** The day of the month the gym bills everyone on (18y); null where each is billed from its start. */
    billDay: z.number().int().min(1).max(BILL_DAY_MAX).nullable().default(null),
    /** The gym stops this person's new bookings in the app while their payment is overdue,
     *  and it is (17i): said beside the overdue bill, to a reader who takes payments. */
    bookingsStopped: z.boolean().default(false),
    /** The gym stops this person's new bookings in the app until a membership agreement of
     *  theirs is signed (18u-iv), and they are not its staff: said under each membership that
     *  reads "Agreement not signed". */
    unsignedStopsBookings: z.boolean().default(false),
    /** The business asks for any of its agreements to be signed (18u-i); each membership says
     *  whether its own is asked (`agreementAsked`). */
    agreementInUse: z.boolean().default(false),
    /** Where this person may sign it besides the front desk (33e): in the app now, once they join it, or nowhere
     *  else. It never says why not. */
    agreementInApp: z.enum(["now", "after_joining", "no"]).default("no"),
    /** Each membership in use whose line asks for a renewal reminder (18v-iv), and what happens to it. */
    renewalReminders: z.array(z.object({ membershipId: z.uuid(), when: renewalReminderWhenSchema, status: renewalReminderStatusSchema }).strict()).default([]),
    /** Each membership in use whose price staff raised and that is not yet charged at it (18w): what happens to it,
     *  and whether staff who change the price list may keep its old price. */
    priceRaises: z.array(z.object({ membershipId: z.uuid(), status: priceRaiseStatusSchema, canKeep: z.boolean() }).strict()).default([]),
  })
  .strict();
export type HeldMembershipsResponse = z.infer<typeof heldMembershipsResponseSchema>;

/** Give a membership. `requestKey` is made by the screen once a form: the same key
 *  arriving twice gives one membership, and one payment where it was paid. */
export const giveHeldMembershipRequestSchema = z
  .object({
    requestKey: z.uuid(),
    typeId: z.uuid(),
    startsOn: daySchema,
    paid: z.boolean(),
    /** How they paid, where `paid` is true and the type has a price (18a-i). */
    method: memberPaymentByHandSchema.optional(),
    /** The price the screen showed, where it showed one (the Sell page, 18b-i): a type
     *  whose price is now anything else is not given. */
    priceMinor: z.number().int().min(0).max(99_999_999).optional(),
    /** The gym's discount it is given with (18b-ii-b), and what the screen showed coming
     *  off: worked out again on the server, and nothing is given where it comes to
     *  anything else. Sent with `priceMinor`. */
    discountId: z.uuid().optional(),
    discountMinor: z.number().int().min(1).max(99_999_999).optional(),
    /** What the screen showed the first bill comes to, tax and discount in (18b-iii): a
     *  membership whose first bill now comes to anything else is not given. Sent with
     *  `priceMinor`. */
    totalMinor: z.number().int().min(0).max(99_999_999).optional(),
    /** The person's own Refer a friend gift filled in (20e-ii-b-ii-a), and what the screen
     *  showed it takes off the first bill: worked out again on the server. Sent with
     *  `priceMinor`. */
    memberGiftId: z.uuid().optional(),
    memberGiftMinor: z.number().int().min(1).max(99_999_999).optional(),
    /** The type's joining fee the screen showed and charges on the first bill (18t): a type
     *  whose fee is now anything else is not given. 0 is the fee left off, which only
     *  somebody who records payments may choose. Sent with `priceMinor` wherever the type
     *  has a fee; left out, the screen showed none, and a type with one is not given. */
    joiningFeeMinor: z.number().int().min(0).max(99_999_999).optional(),
    /** The day the screen said its full payments start, the part month before it (18y); null
     *  where it said none. Nothing is given where the gym's billing day now says otherwise. */
    fullFrom: daySchema.nullable().optional(),
    /** The minimum term the screen showed for the line (18v-i), null for none: nothing is given
     *  where the line's is now another. Left out, the screen showed no word of it. */
    minimumTerm: z
      .object({
        periods: z.number().int().min(1).max(156),
        then: contractThenSchema,
        /** Its early cancellation fee the screen showed (18v-ii-b), null for none; left out, it showed no word of it. */
        leaveFeeMinor: z.number().int().min(1).nullable().optional(),
      })
      .strict()
      .nullable()
      .optional(),
    /** The notice to cancel the screen showed for the line (18v-ii-a), null for none: nothing is given
     *  where the line's is now another. Left out, the screen showed no word of it. */
    noticeDays: z.number().int().min(1).max(90).nullable().optional(),
    /** The cooling-off period the screen showed for the line (18v-iii), null for none: checked the same way. */
    coolingOffDays: z.number().int().min(1).max(30).nullable().optional(),
  })
  .strict()
  .refine((v) => (v.discountId === undefined) === (v.discountMinor === undefined) && (v.discountId === undefined || v.priceMinor !== undefined), {
    message: "discount_needs_price",
  })
  .refine((v) => (v.memberGiftId === undefined) === (v.memberGiftMinor === undefined) && (v.memberGiftId === undefined || v.priceMinor !== undefined), {
    message: "member_gift_needs_price",
  })
  .refine((v) => v.totalMinor === undefined || v.priceMinor !== undefined, { message: "total_needs_price" })
  .refine((v) => v.joiningFeeMinor === undefined || v.priceMinor !== undefined, { message: "joining_fee_needs_price" });
export type GiveHeldMembershipRequest = z.infer<typeof giveHeldMembershipRequestSchema>;

/** `confirmBookings`: the number of bookings the screen was told the cancel would end
 *  (409 `membership_has_bookings`), counted again under the gym's lock.
 *  `confirmPtSessions`: the `mark` of the personal training sessions it was told would end. */
export const cancelHeldMembershipRequestSchema = z
  .object({
    /** `contract_end`: runs to the end of its contract, then stops (18v-i). `notice`: runs to the end of
     *  the period its notice ends in, then stops (18v-ii-a). */
    when: z.enum(["today", "period_end", "contract_end", "notice", "leave_early", "cooling_off"]),
    /** Why a member is let out of a running minimum term early: asked only then, and refused without it. */
    release: contractReleaseSchema.optional(),
    /** `leave_early` (18v-ii-b): the early cancellation fee the screen showed; refused where it is not the membership's. */
    leaveFeeMinor: z.number().int().min(1).max(99_999_999).optional(),
    confirmBookings: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    confirmPtSessions: confirmPtSessionsField.optional(),
  })
  .strict()
  // Ending with the minimum term lets nobody out early: a reason sent with it is refused (round one, L1).
  .refine((v) => (v.when !== "contract_end" && v.when !== "notice" && v.when !== "leave_early" && v.when !== "cooling_off") || v.release === undefined, { path: ["release"] })
  // The fee goes with leaving early alone, and leaving early always says it (18v-ii-b).
  .refine((v) => (v.when === "leave_early") === (v.leaveFeeMinor !== undefined), { path: ["leaveFeeMinor"] });
export type CancelHeldMembershipRequest = z.infer<typeof cancelHeldMembershipRequestSchema>;

/** Freeze (18z): `feeMinor` is the freeze fee a month the screen showed and staff left ticked, or 0
 *  to freeze it with no fee. A fee that is no longer the gym's is refused, never charged. */
export const freezeHeldMembershipRequestSchema = z.object({ feeMinor: z.number().int().min(0).max(99_999_999).default(0) }).strict();
export type FreezeHeldMembershipRequest = z.infer<typeof freezeHeldMembershipRequestSchema>;

export const paidHeldMembershipRequestSchema = z
  .object({ paidPeriods: z.number().int().min(0).max(100_000) })
  .strict();
export type PaidHeldMembershipRequest = z.infer<typeof paidHeldMembershipRequestSchema>;

/** Change a membership for another type (18x): today, with the credit off the new first bill,
 *  or on the next payment date. `priceMinor`, `creditMinor` and `totalMinor` are what the
 *  screen showed, worked out again on the server: nothing is changed at any other amount.
 *  `requestKey` is the new membership's, and its payment's where `paid`. */
export const changeHeldMembershipRequestSchema = z
  .object({
    requestKey: z.uuid(),
    typeId: z.uuid(),
    when: z.enum(["today", "next_payment"]),
    /** The day the screen said the new one starts: a change on any other day is refused. */
    startsOn: daySchema,
    /** The day the screen said the new one's full payments start (18y); null where it said none. */
    fullFrom: daySchema.nullable().optional(),
    /** The minimum term the screen showed for the new line (18v-i), null for none; left out, it showed no word of it. */
    minimumTerm: z
      .object({
        periods: z.number().int().min(1).max(156),
        then: contractThenSchema,
        /** Its early cancellation fee the screen showed (18v-ii-b), null for none; left out, it showed no word of it. */
        leaveFeeMinor: z.number().int().min(1).nullable().optional(),
      })
      .strict()
      .nullable()
      .optional(),
    /** The notice to cancel the screen showed for the new line (18v-ii-a), null for none; left out, it showed no word of it. */
    noticeDays: z.number().int().min(1).max(90).nullable().optional(),
    priceMinor: z.number().int().min(0).max(99_999_999),
    creditMinor: z.number().int().min(0).max(99_999_999),
    totalMinor: z.number().int().min(0).max(99_999_999),
    paid: z.boolean(),
    method: memberPaymentByHandSchema.optional(),
    confirmBookings: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    confirmPtSessions: confirmPtSessionsField.optional(),
  })
  .strict()
  .refine((v) => v.when === "today" || v.creditMinor === 0, { message: "credit_only_today" });
export type ChangeHeldMembershipRequest = z.infer<typeof changeHeldMembershipRequestSchema>;
