// A DAY AND A TIME, WRITTEN ONE WAY ON EVERY CONSOLE PAGE (ROADMAP 33f-i): the day first, "3 Jan 2027", and the time on the
// 12-hour or 24-hour clock the business chose. Never the browser's own language: one set to American English wrote "Dec 27, 2026"
// on two pages beside "27 Dec 2026" on the rest. An instant is read in the zone given; with none, or one this browser does not
// know, in the reader's own.
import { clockLabel } from '../pages/console/hoursView';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2027-01-03" → "3 Jan 2027", or "3 Jan" without its year. */
export function writtenDay(day, withYear = true) {
  const [y, m, d] = day.split('-').map(Number);
  return `${String(d)} ${MONTHS[m - 1]}${withYear ? ` ${String(y)}` : ''}`;
}

/** What the clock on the wall shows at an instant: `{ day: '2027-01-03', minute: 1080 }`; null for one that cannot be read. */
export function wallClock(iso, timeZone) {
  const at = new Date(iso ?? '');
  if (Number.isNaN(at.getTime())) return null;
  const read = (zone) => {
    const parts = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', ...zone }).formatToParts(at);
    const of = (type) => parts.find((p) => p.type === type)?.value ?? '';
    return { day: `${of('year')}-${of('month')}-${of('day')}`, minute: Number(of('hour')) * 60 + Number(of('minute')) };
  };
  try {
    return read(timeZone ? { timeZone } : {});
  } catch {
    return read({});
  }
}

/** An instant's day: "3 Jan 2027", or "3 Jan" without its year; '' for one that cannot be read. */
export function dayOf(iso, timeZone, withYear = true) {
  const wall = wallClock(iso, timeZone);
  return wall === null ? '' : writtenDay(wall.day, withYear);
}

/** An instant's time: "18:00", or "6:00 PM" on a 12-hour clock; '' for one that cannot be read. */
export function timeOf(iso, timeZone, clockFormat) {
  const wall = wallClock(iso, timeZone);
  return wall === null ? '' : clockLabel(wall.minute, clockFormat);
}
