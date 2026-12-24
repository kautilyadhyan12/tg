// What a gym's own page says (ROADMAP 20c-iv-a; spec Part 3 §16.3), worked out apart
// from the screen so each line can be tested. Every day and time is the gym's own,
// never the visitor's browser's.
import { ENQUIRY_WORDS, GYM_FACILITY_WORDS, GYM_PAGE_LINKS, shownPageLink } from '@app/shared';
import { WEEKDAYS, addDays, clockLabel, dayLine, gymToday, isoWeekdayOfDay } from './console/hoursView';

/** The business's links the page draws: only those the link rule reads back unchanged, in the boxes' order. */
export const pageLinkList = (page) =>
  GYM_PAGE_LINKS.map((link) => [link, shownPageLink(link, page.links?.[link] ?? null)]).filter(([, href]) => href !== null);

/** The public page's own background and words' colour: light, whatever the console's look. Your page shows the logo on
 *  them, as visitors will see it (Q2). */
export const PUBLIC_PAGE_BACKGROUND = '#F6F5F2';
export const PUBLIC_PAGE_INK = '#1A1916';

/** The facilities the gym ticked, as words, then the ones it added itself: one list. */
export function facilityLines(page) {
  const lines = (page?.facilities ?? []).map((facility) => GYM_FACILITY_WORDS[facility]).filter(Boolean);
  return [...lines, ...(page?.ownFacilities ?? [])];
}

/** The opening hours: a headline for today and, for a gym with a weekly pattern, the
 *  week with today marked. Null when the gym has not said when it is open. */
export function hoursView(hours, now = new Date()) {
  if (hours?.mode !== 'open_24h' && hours?.mode !== 'scheduled') return null;
  const today = gymToday(hours.timezone, now);
  const todayIso = isoWeekdayOfDay(today);
  const clockFormat = hours.clockFormat ?? '24h';
  const closedToday = (hours.closures ?? []).find((closure) => closure.day === today) ?? null;
  const note = closedToday?.note?.trim() ?? '';
  const todaySessions = hours.week?.find((d) => d.weekday === todayIso)?.sessions ?? [];
  let headline;
  if (closedToday !== null) headline = note === '' ? 'Closed today' : `Closed today · ${note}`;
  else if (hours.mode === 'open_24h') headline = 'Open 24 hours';
  else if (todaySessions.length === 0) headline = 'Closed today';
  else headline = `Open today ${dayLine(todaySessions, clockFormat)}`;
  const week =
    hours.mode === 'scheduled'
      ? WEEKDAYS.map((day) => ({
          label: day.label,
          today: day.iso === todayIso,
          line:
            day.iso === todayIso && closedToday !== null
              ? 'Closed today'
              : dayLine(hours.week?.find((d) => d.weekday === day.iso)?.sessions, clockFormat),
        }))
      : [];
  return { headline, week };
}

const NO_BREAK = '\u00a0';
/** A day's hours as they are drawn: each opening on its own, whole ("6:00 AM – 10:00 PM"), or, where there is no room, on two lines
 *  after its dash; never "PM" alone under its time. */
export const hoursPieces = (line) => line.split(', ').map((one) => one.replace(/ (?=AM\b|PM\b|–)/g, NO_BREAK));

export const EMPTY_ENQUIRY = { fullName: '', email: '', phone: '', source: '', message: '', mayEmail: false, trap: '' };

/** What stops the form being sent, in the words the server would use; null when it
 *  may go. The server checks it all again. */
export function enquiryProblem(form, { requireEmail = false } = {}) {
  if (form.fullName.trim() === '') return ENQUIRY_WORDS.needs_name;
  const email = form.email.trim();
  // A member's invite page asks for an email address (Kd, 2026-10-15).
  if (requireEmail && email === '') return 'Add your email address.';
  if (email === '' && form.phone.trim() === '') return ENQUIRY_WORDS.needs_contact;
  if (form.mayEmail && email === '') return ENQUIRY_WORDS.needs_email;
  return null;
}

/** The request for the form, with empty fields left out. */
export function enquiryBody(form, robotToken) {
  const body = { fullName: form.fullName.trim(), robotToken };
  const email = form.email.trim();
  const phone = form.phone.trim();
  const message = form.message.trim();
  if (email !== '') body.email = email;
  if (phone !== '') body.phone = phone;
  if (form.source !== '') body.source = form.source;
  if (message !== '') body.message = message;
  if (form.mayEmail) body.mayEmail = true;
  if (form.trap !== '') body.trap = form.trap;
  return body;
}

/** The slug in the address, `/{slug}` (a business named "Gyms" is `/gyms`). */
export function websiteAt(location) {
  const parts = location.pathname.split('/').filter((part) => part !== '');
  const slug = parts.length === 1 ? (parts[0] ?? '') : '';
  let name = '';
  try {
    name = decodeURIComponent(slug);
  } catch {
    // An address no browser makes: no page, said as for one that is not there.
  }
  return { slug: name, embedded: new URLSearchParams(location.search).get('embed') === '1' };
}

/** A photo as the website draws it (Q6): its small copy where it has one, chosen by the browser for the screen with the
 *  photo itself beside it, and the photo itself when opened full size. `api`: `publicPageApi.js`'s. */
export function drawnPhoto(api, slug, photo) {
  const full = api.photoUrl(slug, photo.id);
  if (photo.small === null || photo.small === undefined) return { src: full, full };
  const small = api.photoUrl(slug, photo.id, true);
  return { src: small, full, srcSet: `${small} ${photo.small.width}w, ${full} ${photo.width}w` };
}

/** The page's own address on this console, `/gyms/{slug}`: where the server has no websites' address of its own. */
export function gymPageUrl(origin, slug) {
  return `${origin}/gyms/${encodeURIComponent(slug)}`;
}

/** The code a gym pastes into its own website: the form alone, in a frame. `address`: the website's own (Q6). */
export function embedCode(address, gymName) {
  const title = `Get in touch with ${gymName}`.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const src = address.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<iframe src="${src}?embed=1" title="${title}" width="100%" height="900" style="border:0;max-width:560px" loading="lazy"></iframe>`;
}

// ── The special offer (Q9-b) ──

/** The language days are written in where none is given: undefined, the browser's own. */
let daysIn = undefined;
/** Days on this page are written in `locale` from here on (Q14-a): the one the server drew it in, which the visitor's browser
 *  asked for, so no date turns round under the reader and the payment box writes them the same way. */
export function writeDaysIn(locale) {
  daysIn = locale;
}

/** A day as the visitor reads dates ("31 January"), with its year when it is not this year's. `as`: the `year` and `locale`
 *  a page drawn by the server was written with (Q14-a); the visitor's own without. */
export function dayWords(day, now = new Date(), as = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (m === null) return '';
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const sameYear = Number(m[1]) === (as.year ?? now.getFullYear());
  return new Intl.DateTimeFormat(as.locale ?? daysIn, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' }).format(date);
}

/** A day short, as the visitor reads dates ("31 Jan", or "Jan 31" where the month comes first): the order `dayWords` uses,
 *  so a day's button and its heading never read the other way round from each other. */
export function shortDayWords(day, as = {}) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (m === null) return '';
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return new Intl.DateTimeFormat(as.locale ?? daysIn, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
}

/** The offer's last day, as its band says it ("Ends 31 January"). */
export function offerEndsWords(ends, now = new Date(), as = {}) {
  const words = dayWords(ends, now, as);
  return words === '' ? '' : `Ends ${words}`;
}

// ── The timetable (Q11) ──

/** How long a class runs, as a timetable prints it: "45 min", "1 hr", "1 hr 30 min". */
export function lengthWords(minutes) {
  if (!Number.isInteger(minutes) || minutes < 1) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

/** When a class runs on the business's own clock: "18:00–18:45", or "6:00 PM–6:45 PM". One past midnight ends on the next
 *  day's clock. */
export function classTime(startMinute, minutes, clockFormat) {
  const start = clockLabel(startMinute, clockFormat);
  if (start === '' || !Number.isInteger(minutes) || minutes < 1) return start;
  return `${start}–${clockLabel((startMinute + minutes) % 1440, clockFormat)}`;
}

/** The next seven days of a timetable as the page draws them, from the business's own today: each day's button ("Today",
 *  "Tomorrow", then "Sat" over "13 Dec"), its whole name for the list's heading, whether it has more classes than the page
 *  lists, and its classes in time order. Null when the page has no timetable. */
export function weekView(timetable, now = new Date(), as = {}) {
  if (timetable === null || timetable === undefined) return null;
  const clock = timetable.clockFormat ?? '24h';
  const cut = new Set(timetable.cutDays ?? []);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(timetable.today, i);
    const weekday = WEEKDAYS[(isoWeekdayOfDay(day) ?? 1) - 1];
    const name = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : weekday.label;
    return {
      day,
      label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : weekday.short,
      date: shortDayWords(day, as),
      full: `${name}, ${i < 2 ? `${weekday.label} ` : ''}${dayWords(day, now, as)}`,
      cut: cut.has(day),
      classes: timetable.classes
        .filter((c) => c.day === day)
        .map((c, n) => ({
          key: `${day}:${n}`,
          time: classTime(c.startMinute, c.minutes, clock),
          length: lengthWords(c.minutes),
          name: c.name,
          coach: c.coach ?? null,
          cancelled: c.cancelled === true,
          online: c.online === true,
        })),
    };
  });
}
