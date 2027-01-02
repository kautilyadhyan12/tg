import { HOURS_PERIODS, STAFF_HOURS_DAYS_MAX, STAFF_HOURS_FIRST_DAY, daysInPeriod, hoursWords, isLongShift, openClockState, orgWords, reasonFault, weeksOfPeriod } from '@app/shared';
import { visitTimeLabel } from '../../components/gym/attendanceView';
import { MONTH_SHORT, WEEKDAYS, addDays, gymToday, isoWeekdayOfDay } from './hoursView';
import { staffRoleText, viewerPrivileges } from './consoleView';

// STAFF HOURS (ROADMAP 32a-i, 32a-ii): the words and rules of the clock under the top bar and of the
// hours on the Staff hours page, away from the screens. Hiding is never the enforcement: every route refuses.

/** Everybody's hours, to see, approve, correct and export: the owner's, co-owners' and whoever the owner gives "Manage staff hours". */
export function canSeeAllHours(privileges) {
  return Array.isArray(privileges) && privileges.includes('hours.manage');
}

/** Whether the page is in this person's menu: the owner's, and whoever has hours, classes or sessions of their own. */
export function seesHoursPage(privileges, ownHours, ownWork = false) {
  return canSeeAllHours(privileges) || ownHours === 'clocks' || ownHours === 'kept' || ownWork === true;
}

/** What the page is called: everybody's for whoever looks after the hours, their own for anybody else. `ownWork`: they teach
 *  here, so the page holds their classes and sessions too. */
export const hoursPageName = (privileges, ownWork = false) => (canSeeAllHours(privileges) ? 'Staff hours' : ownWork === true ? 'Your hours and classes' : 'Your hours');

/** Whether the page on the screen is already this person's own. */
export const onOwnHours = (org, pathname) => !canSeeAllHours(viewerPrivileges(org)) && pathname === `/console/${org.slug}/hours`;

/** Where somebody's own hours are: the page itself, opened on them for whoever sees everybody there. */
export function ownHoursTo(org, userId) {
  const page = `/console/${org.slug}/hours`;
  return canSeeAllHours(viewerPrivileges(org)) && typeof userId === 'string' ? `${page}?person=${encodeURIComponent(userId)}&show=hours` : `${page}?show=hours`;
}

/** "Wed 23 Dec". */
export function dayWords(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof day === 'string' ? day : '');
  const weekday = m === null ? null : WEEKDAYS.find((w) => w.iso === isoWeekdayOfDay(day));
  if (m === null || weekday === undefined) return '';
  return `${weekday.short} ${String(Number(m[3]))} ${MONTH_SHORT[Number(m[2]) - 1]}`;
}

/** "Mon 21 to Sun 27 Dec", "Mon 28 Dec to Sun 3 Jan"; one day alone is itself. */
export function spanWords(from, to) {
  if (from === to) return dayWords(from);
  const short = from.slice(0, 7) === to.slice(0, 7) ? dayWords(from).replace(/ [A-Z][a-z]{2}$/, '') : dayWords(from);
  return `${short} to ${dayWords(to)}`;
}

export const PERIOD_CHOICES = [
  { value: 'this-week', label: 'This week' },
  { value: 'last-week', label: 'Last week' },
  { value: 'this-month', label: 'This month' },
  { value: 'last-month', label: 'Last month' },
  { value: 'dates', label: 'Choose dates' },
];

const isDay = (text) => typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text) && text >= STAFF_HOURS_FIRST_DAY && !Number.isNaN(Date.parse(`${text}T00:00:00Z`));

/** The period in the page's address, as the server is asked for it. `query` is null while two dates are still being
 *  picked, and `problem` says why two picked dates cannot be read. */
export function periodAsked(params) {
  const when = params.get('when');
  if (when === 'dates') {
    const from = isDay(params.get('from')) ? params.get('from') : '';
    const to = isDay(params.get('to')) ? params.get('to') : '';
    if (from === '' || to === '') return { when, from, to, query: null, problem: null };
    if (to < from) return { when, from, to, query: null, problem: 'The last day is before the first day.' };
    if (daysInPeriod(from, to) > STAFF_HOURS_DAYS_MAX) return { when, from, to, query: null, problem: `Choose ${String(STAFF_HOURS_DAYS_MAX)} days or fewer.` };
    return { when, from, to, query: { from, to }, problem: null };
  }
  const period = HOURS_PERIODS.includes(when) ? when : 'this-week';
  return { when: period, from: '', to: '', query: { period }, problem: null };
}

/** The days on the screen once one end of them is picked on its calendar. The other end stays where it is while the two still
 *  make a period that can be read; otherwise it moves along with the day picked, so many days as there were, and is never
 *  past today or before `min`. An end not picked yet stays empty. */
export function daysPicked(end, day, shown, min, today) {
  const other = end === 'from' ? shown.to : shown.from;
  if (other === '') return { from: shown.from, to: shown.to, [end]: day };
  const within = (d) => (d > today ? today : d < min ? min : d);
  const held = end === 'from' ? { from: day, to: within(shown.to) } : { from: shown.from, to: day };
  if (held.from <= held.to && daysInPeriod(held.from, held.to) <= STAFF_HOURS_DAYS_MAX) return held;
  const long = shown.from === '' || shown.to < shown.from ? 1 : Math.min(daysInPeriod(shown.from, shown.to), STAFF_HOURS_DAYS_MAX);
  return end === 'from' ? { from: day, to: within(addDays(day, long - 1)) } : { from: within(addDays(day, 1 - long)), to: day };
}

export const totalOf = (minutes) => minutes.reduce((sum, m) => sum + m, 0);

/** A person's own line of the list: their role, or that they left. */
export function rowRole(person, orgType) {
  if (!person.onStaff || person.role === null) return 'No longer on staff';
  return staffRoleText(person.role, person.roleName, orgWords(orgType), person.coOwner);
}

/** An entry with no clock-out: since when, or the day it was missed. */
export function openWords(open, today, { timezone, clockFormat }) {
  if (open === null) return null;
  if (open.missed) return { missed: true, text: `No clock-out on ${dayWords(open.workDay)}` };
  return { missed: false, text: `Clocked in since ${sinceWords(open, today, { timezone, clockFormat })}` };
}

/** "9:02 AM", with its day where that is not today. */
export function sinceWords(open, today, { timezone, clockFormat }) {
  const time = visitTimeLabel(open.clockedInAt, timezone, clockFormat);
  return open.workDay === today ? time : `${time} on ${dayWords(open.workDay)}`;
}

/** One entry's line: its times (the finish with its day where the shift passed midnight) and its hours. */
export function entryWords(entry, day, open, { timezone, clockFormat }) {
  const from = visitTimeLabel(entry.clockedInAt, timezone, clockFormat);
  if (entry.clockedOutAt === null) return { times: from, hours: open !== null && open.missed ? 'No clock-out' : 'Clocked in now', counts: false };
  const to = visitTimeLabel(entry.clockedOutAt, timezone, clockFormat);
  const outDay = gymToday(timezone, new Date(entry.clockedOutAt));
  return { times: `${from} to ${to}${outDay === day ? '' : ` on ${dayWords(outDay)}`}`, hours: hoursWords(entry.minutes), counts: true };
}

/** A person's weeks that hold an entry, each with its days and its total. */
export function weeksWorked(person) {
  const byDay = new Map(person.days.map((d) => [d.day, d]));
  return weeksOfPeriod(person.from, person.to, person.weekStart)
    .map((week) => {
      const days = week.days.map((d) => byDay.get(d)).filter((d) => d !== undefined);
      return { key: week.from, label: spanWords(week.from, week.to), days, minutes: totalOf(days.map((d) => d.minutes)) };
    })
    .filter((week) => week.days.length > 0);
}

/** Where the open entry stands this moment, on the business's own clock: the page may have been open for hours. */
export function openStateNow(open, timezone, now = new Date()) {
  return openClockState({ clockedInAt: new Date(open.clockedInAt), now, workDay: open.workDay, today: gymToday(timezone, now) });
}

/** The days a finish can be on: the day they clocked in and the day after, never one to come. */
export function finishDays(workDay, today) {
  const next = addDays(workDay, 1);
  return [workDay, next].filter((d) => d <= today).map((d) => ({ value: d, label: dayWords(d) }));
}

// ── Approving and correcting (32a-ii) ───────────────────────────────────────

const counted = (n, one, many) => (n === 1 ? `1 ${one}` : `${n.toLocaleString('en')} ${many}`);

/** "1 shift", "12 shifts". */
export const shiftsWords = (n) => counted(n, 'shift', 'shifts');
/** "1 person's hours", "3 people's hours". */
export const peopleHours = (n) => counted(n, "person's hours", "people's hours");
/** "2 to check first": a long shift, a finish added later or a correction among those waiting; null with none. */
export const toCheckWords = (n) => (n > 0 ? `${n.toLocaleString('en')} to check first` : null);
/** What an approval of everybody did. */
export const approvedWords = (done) => `Approved ${peopleHours(done.people)}: ${shiftsWords(done.entries)}, ${hoursWords(done.minutes)}.`;

/** What a person's line says of their finished shifts in the period; null where they have none. */
export function approvalOf(person) {
  if (person.waiting.entries > 0) return { tone: 'plain', text: 'Not approved yet' };
  return totalOf(person.minutes) > 0 ? { tone: 'good', text: 'Approved' } : null;
}

/** Who an approval of everybody takes, and who it leaves out and why: a shift of theirs on these days with no clock-out,
 *  or hours only an owner approves. Somebody can be in both: their finished shifts, and one that is not. */
export function approveLists(page) {
  const inIt = page.people.filter((p) => p.waiting.entries > 0 && !p.ownerApproves);
  const notIn = [];
  for (const p of page.people) {
    if (p.ownerApproves && p.waiting.entries > 0) notIn.push({ userId: p.userId, name: p.name, own: p.own, why: p.own ? 'An owner approves your own hours' : 'An owner approves their hours' });
    if (p.open !== null && p.open.workDay >= page.from && p.open.workDay <= page.to) {
      notIn.push({ userId: p.userId, name: p.name, why: p.open.missed ? `No clock-out on ${dayWords(p.open.workDay)}` : `Still clocked in on ${dayWords(p.open.workDay)}` });
    }
  }
  return { inIt, notIn };
}

/** What the page says once nothing waits that this person may approve: whether that is all of it, or an owner has some left. */
export function leftTitle(page) {
  const owners = page.people.filter((p) => p.ownerApproves && p.waiting.entries > 0);
  if (owners.length === 0) return { done: true, text: 'All finished shifts approved' };
  return { done: false, text: owners.every((p) => p.own) ? 'Your own hours are not approved yet' : 'The rest are for an owner to approve' };
}

/** Who is left once nothing waits that this person may approve, in one line; null with nobody. */
export function leftWords(notIn) {
  if (notIn.length === 0) return null;
  const said = notIn.slice(0, 3).map((p) => (p.own ? `${p.why}.` : `${p.name}: ${p.why}.`));
  return `${said.join(' ')}${notIn.length > 3 ? ` And ${String(notIn.length - 3)} more in the list.` : ''}`;
}

const NAMES_FIRST = 4;
/** A few names and how many more; all of them once asked. One left over is shown, never counted. */
export function namesShown(rows, all) {
  const shown = all || rows.length <= NAMES_FIRST + 1 ? rows : rows.slice(0, NAMES_FIRST);
  return { shown, more: rows.length - shown.length };
}

/** A shift's tags: whether it is approved and by whom (one with no clock-out cannot be), and what is worth a look first. */
export function entryTags(entry) {
  const finished = entry.clockedOutAt !== null;
  return [
    ...(finished && isLongShift(entry.minutes) ? [{ tone: 'warn', text: 'Long shift' }] : []),
    ...(entry.addedLater ? [{ tone: 'warn', text: 'Added later' }] : []),
    ...(finished ? [entry.approved ? { tone: 'good', text: entry.approvedBy ? `Approved by ${entry.approvedBy}` : 'Approved' } : { tone: 'plain', text: 'Not approved yet' }] : []),
  ];
}

/** "9:00 AM to 5:30 PM", with its day where that is not `day`. */
function timesOn(times, day, shape) {
  const from = gymToday(shape.timezone, new Date(times.clockedInAt));
  const said = entryWords({ ...times, minutes: 0 }, from, null, shape).times;
  return `${from === day ? '' : `${dayWords(from)}, `}${said}${times.clockedOutAt === null ? ' with no clock-out' : ''}`;
}

export const CHANGES_FIRST = 3;
/** A shift's corrections, oldest first. Of more than three, the first, which has the times that were clocked, and the last,
 *  until all are asked for. */
export const changesShown = (changes, all) => (all || changes.length <= CHANGES_FIRST ? changes : [changes[0], changes[changes.length - 1]]);

/** Who corrected a shift and why, and what it was before. */
export function changeWords(change, day, shape) {
  if (change.was === null) return { what: `Added by ${change.by}: “${change.reason}”`, was: null };
  return { what: `Changed by ${change.by}: “${change.reason}”`, was: `Before: ${timesOn(change.was, day, shape)}` };
}

/** A shift somebody removed: its times, by whom and why. */
export function removedWords(gone, day, shape) {
  return { times: timesOn(gone, day, shape), what: `Removed by ${gone.by}: “${gone.reason}”` };
}

const SAID = { added: 'Hours added', changed: 'Saved', removed: 'Shift removed' };
/** What is said once a shift is put right, and the day it is said on: where the shift now is, or where it was when it has
 *  gone to a day that is not on the screen. */
export function correctedWords(what, workDay, from, page) {
  const onScreen = workDay >= page.from && workDay <= page.to;
  if (onScreen) return { day: workDay, text: `${SAID[what]}.` };
  return { day: from ?? workDay, text: `${SAID[what]}. ${what === 'added' ? 'They are' : 'It is'} on ${dayWords(workDay)}, which is not in the days shown.` };
}

// ── The form of one shift ───────────────────────────────────────────────────

/** The reason that is typed instead of picked. */
export const OTHER_REASON = 'Other reason';
const REASONS = {
  add: ['Forgot to clock in', "Couldn't clock in", OTHER_REASON],
  change: ['Forgot to clock in', 'Forgot to clock out', 'Wrong time', OTHER_REASON],
  finish: ['Forgot to clock out', OTHER_REASON],
  remove: ['Clocked in by mistake', "Didn't work this shift", OTHER_REASON],
};
export const reasonsFor = (kind) => REASONS[kind];

/** A moment as the business's own clock shows it: `{ day, time: "17:00" }`. */
export function wallOf(iso, timezone) {
  return { day: gymToday(timezone, new Date(iso)), time: visitTimeLabel(iso, timezone, '24h') };
}

/** What the form opens with: the shift as it is, or no times picked. A new one's day is today only where today is one of
 *  the days on the screen: on a week gone by it is asked for, never filled in wrong. */
export function timesDraft(entry, timezone, kind, page, now = new Date()) {
  if (entry === null) {
    const today = gymToday(timezone, now);
    return { day: today >= page.from && today <= page.to ? today : '', from: '', to: '', reason: '', other: '' };
  }
  const start = wallOf(entry.clockedInAt, timezone);
  return { day: start.day, from: start.time, to: entry.clockedOutAt === null ? '' : wallOf(entry.clockedOutAt, timezone).time, reason: kind === 'finish' ? 'Forgot to clock out' : '', other: '' };
}

/** The finish as a day and a time: a time before the start is the next day's. Null until both are picked and differ. */
export function finishOf(draft) {
  if (draft.day === '' || draft.from === '' || draft.to === '' || draft.to === draft.from) return null;
  return { day: draft.to < draft.from ? addDays(draft.day, 1) : draft.day, time: draft.to };
}

/** What a reason still waits for, in words; null once there is one. */
export function reasonNeeds(draft) {
  if (draft.reason === '') return 'Choose a reason.';
  const fault = draft.reason === OTHER_REASON ? reasonFault(draft.other) : null;
  if (fault === null) return null;
  return fault === 'empty' ? 'Type the reason.' : 'The reason has hidden characters. Type it again instead of copying it.';
}

const HALF_PICKED = { hour: 'Pick the hour for', minute: 'Pick the minutes for', meridiem: 'Pick AM or PM for' };

/** What Save still waits for, in words, the first thing first; null once it can be pressed. `half`: for each time begun and
 *  not finished, the part it still lacks (`TimePick`). */
export function saveNeeds(draft, first, half = { from: null, to: null }) {
  if (draft.day === '') return 'Choose the day.';
  for (const [key, name] of [['from', 'start time'], ['to', 'finish time']]) {
    if (half[key] !== null) return `${HALF_PICKED[half[key]]} the ${name}.`;
    if (draft[key] === '') return `Pick the ${name}.`;
  }
  if (draft.from === draft.to) return 'The finish time must be different from the start time.';
  if (draft.day === first.day && draft.from === first.from && draft.to === first.to) return 'Change the day or a time.';
  return reasonNeeds(draft);
}
