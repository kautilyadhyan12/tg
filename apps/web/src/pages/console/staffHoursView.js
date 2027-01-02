import { HOURS_PERIODS, STAFF_HOURS_DAYS_MAX, STAFF_HOURS_FIRST_DAY, daysInPeriod, hoursWords, openClockState, orgWords, weeksOfPeriod } from '@app/shared';
import { visitTimeLabel } from '../../components/gym/attendanceView';
import { MONTH_SHORT, WEEKDAYS, addDays, gymToday, isoWeekdayOfDay } from './hoursView';
import { staffRoleText, viewerPrivileges } from './consoleView';
import { canManageStaff } from './staffView';

// STAFF HOURS (ROADMAP 32a-i): the words and rules of the clock under the top bar and of the
// Hours and pay page, away from the screens. Hiding is never the enforcement: every route refuses.

/** Everybody's hours: the owner's and co-owners'. */
export const canSeeAllHours = canManageStaff;

/** Whether Hours and pay is in this person's menu: the owner's, and whoever has hours of their own. */
export function seesHoursPage(privileges, ownHours) {
  return canSeeAllHours(privileges) || ownHours === 'clocks' || ownHours === 'kept';
}

/** Where somebody's own hours are: the page itself, opened on them for whoever sees everybody there. */
export function ownHoursTo(org, userId) {
  const page = `/console/${org.slug}/hours`;
  return canSeeAllHours(viewerPrivileges(org)) && typeof userId === 'string' ? `${page}?person=${encodeURIComponent(userId)}` : page;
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
