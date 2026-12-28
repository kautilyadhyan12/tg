// The month grid behind `DatePick`. Dates are `YYYY-MM-DD` strings, worked in
// UTC so no time zone enters the arithmetic; they sort in calendar order.

const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** The first of the month `day` is in. */
export function monthOf(day) {
  return isDay(day) ? `${day.slice(0, 7)}-01` : '';
}

/** The first of the month `count` months after `monthStart`. */
export function shiftMonth(monthStart, count) {
  const d = new Date(`${monthStart}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return monthStart;
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + count);
  return d.toISOString().slice(0, 10);
}

/** "October 2026". */
export function monthTitle(monthStart) {
  const d = new Date(`${monthStart}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** The month as weeks, Monday first: each cell a date, or null outside it. */
export function monthGrid(monthStart) {
  const first = new Date(`${monthStart}T00:00:00Z`);
  if (Number.isNaN(first.getTime())) return [];
  const lead = (first.getUTCDay() + 6) % 7;
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const length = Math.round((next.getTime() - first.getTime()) / 86_400_000);
  const cells = Array.from({ length: lead }, () => null);
  for (let n = 0; n < length; n += 1) {
    const d = new Date(first);
    d.setUTCDate(n + 1);
    cells.push(d.toISOString().slice(0, 10));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Can `day` be picked between `min` and `max` (either may be blank)? */
export function dayAllowed(day, min, max) {
  if (!isDay(day)) return false;
  if (isDay(min) && day < min) return false;
  if (isDay(max) && day > max) return false;
  return true;
}

/** The years between `min` and `max`, newest first, for the year list; empty
 *  unless both are dates. */
export function yearsBetween(min, max) {
  if (!isDay(min) || !isDay(max)) return [];
  const years = [];
  for (let y = Number(max.slice(0, 4)); y >= Number(min.slice(0, 4)); y -= 1) years.push(y);
  return years;
}

const YEARS_BACK = 20;
const YEARS_AHEAD = 5;

/** The years the calendar's list offers. Where a side has no end (a day the business was closed may be any day), it runs
 *  from twenty years back to five ahead, and the arrows still go past them: a list never stops a day being picked. */
export function yearsToPick(min, max, today, month) {
  const year = Number((isDay(today) ? today : month).slice(0, 4));
  const years = yearsBetween(isDay(min) ? min : `${String(year - YEARS_BACK)}-01-01`, isDay(max) ? max : `${String(year + YEARS_AHEAD)}-12-31`);
  const shown = Number(month.slice(0, 4));
  return years.includes(shown) ? years : [...years, shown].sort((a, b) => b - a);
}

/** The same month in another year. */
export function withYear(monthStart, year) {
  return isDay(monthStart) ? `${String(year).padStart(4, '0')}${monthStart.slice(4)}` : monthStart;
}

/** The month the calendar opens on: the picked date's; else `today`'s where today
 *  can be picked (a range reaching back, such as a challenge's first day, still opens
 *  on today); else the first date that can be picked. A picked date in a month before the
 *  first that can be picked (a join code that ended months ago, V11-f) opens where a day can be
 *  picked, never on a month of greyed days. */
export function openingMonth(value, min, today, max = '') {
  if (isDay(value) && (!isDay(min) || monthOf(value) >= monthOf(min))) return monthOf(value);
  if (isDay(today) && (!isDay(min) || today >= min) && (!isDay(max) || today <= max)) return monthOf(today);
  return monthOf([min, today].find(isDay) ?? '');
}
