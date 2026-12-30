// What a gym's own page says (ROADMAP 20c-iv-a).
import { SUPPORTED_COUNTRIES } from '@app/shared';
import { describe, expect, it } from 'vitest';
import {
  EMPTY_ENQUIRY,
  classTime,
  dayWords,
  embedCode,
  enquiryBody,
  enquiryProblem,
  facilityLines,
  gymPageUrl,
  hoursView,
  lengthWords,
  offerEndsWords,
  hoursPieces,
  shortDayWords,
  weekView,
} from './gymPublicView';

// Wednesday 30 September 2026, 10:00 in London.
const NOW = new Date('2026-09-30T09:00:00.000Z');
const WEEK = [
  { weekday: 1, sessions: [{ opensMinute: 360, closesMinute: 1320 }] },
  { weekday: 3, sessions: [{ opensMinute: 360, closesMinute: 720 }, { opensMinute: 960, closesMinute: 1320 }] },
];
const hours = (over = {}) => ({ mode: 'scheduled', timezone: 'Europe/London', clockFormat: '24h', week: WEEK, savedWeek: [], closures: [], ...over });

describe('the facilities', () => {
  it('lists the ticked ones in words, then the ones the gym added itself, as one list', () => {
    expect(facilityLines({ facilities: ['showers', 'free_weights'], ownFacilities: ['Boxing ring', 'Rooftop track'] })).toEqual([
      'Showers',
      'Free weights',
      'Boxing ring',
      'Rooftop track',
    ]);
    expect(facilityLines({ facilities: [], ownFacilities: [] })).toEqual([]);
  });
});

describe('the opening hours, on the gym\'s own clock', () => {
  it('says today\'s hours and marks today in the week', () => {
    const view = hoursView(hours(), NOW);
    expect(view.headline).toBe('Open today 06:00 – 12:00, 16:00 – 22:00');
    expect(view.week.find((d) => d.today)).toEqual({ label: 'Wednesday', today: true, line: '06:00 – 12:00, 16:00 – 22:00' });
    expect(view.week.find((d) => d.label === 'Tuesday').line).toBe('Closed');
  });

  it('a day’s hours break after a dash and between two openings, and nowhere else', () => {
    const drawn = (over) => hoursView(hours(over), NOW).week.map((d) => hoursPieces(d.line));
    const breaks = (piece) => piece.split(' ');
    const [monday, tuesday, wednesday] = drawn({ clockFormat: '12h' });
    expect(monday.map(breaks)).toEqual([['6:00\u00a0AM\u00a0–', '10:00\u00a0PM']]);
    expect(tuesday).toEqual(['Closed']);
    expect(wednesday.map(breaks)).toEqual([['6:00\u00a0AM\u00a0–', '12:00\u00a0PM'], ['4:00\u00a0PM\u00a0–', '10:00\u00a0PM']]);
    expect(drawn({})[2].map(breaks)).toEqual([['06:00\u00a0–', '12:00'], ['16:00\u00a0–', '22:00']]);
    // Words are words.
    expect(hoursPieces('Closed today').map(breaks)).toEqual([['Closed', 'today']]);
    expect(hoursPieces('6:00 PM – 12:00 AM (midnight)').map(breaks)).toEqual([['6:00\u00a0PM\u00a0–', '12:00\u00a0AM', '(midnight)']]);
  });

  it('says closed today on a weekday with no hours', () => {
    expect(hoursView(hours({ week: [WEEK[0]] }), NOW).headline).toBe('Closed today');
  });

  it('a day the gym closed wins over the week, with its reason', () => {
    const view = hoursView(hours({ closures: [{ day: '2026-09-30', note: 'Deep clean' }] }), NOW);
    expect(view.headline).toBe('Closed today · Deep clean');
    expect(view.week.find((d) => d.today).line).toBe('Closed today');
  });

  it('uses the gym\'s day, not the visitor\'s: 23:30 in London is already Thursday in Kolkata', () => {
    const late = new Date('2026-09-30T22:30:00.000Z');
    expect(hoursView(hours({ timezone: 'Europe/London' }), late).week.find((d) => d.today).label).toBe('Wednesday');
    expect(hoursView(hours({ timezone: 'Asia/Kolkata' }), late).week.find((d) => d.today).label).toBe('Thursday');
  });

  it('a 24-hour gym lists no week; a gym that never said lists nothing at all', () => {
    expect(hoursView(hours({ mode: 'open_24h' }), NOW)).toEqual({ headline: 'Open 24 hours', week: [] });
    expect(hoursView(hours({ mode: 'unset' }), NOW)).toBeNull();
  });

  it('twelve-hour gyms read as twelve-hour', () => {
    expect(hoursView(hours({ clockFormat: '12h' }), NOW).headline).toBe('Open today 6:00 AM – 12:00 PM, 4:00 PM – 10:00 PM');
  });
});

describe('the form', () => {
  const form = (over = {}) => ({ ...EMPTY_ENQUIRY, fullName: 'Asha Rao', email: 'asha@example.com', ...over });

  it('asks for a name, and an email or a phone, and an email for the tick', () => {
    expect(enquiryProblem(form())).toBeNull();
    expect(enquiryProblem(form({ fullName: '  ' }))).toBe('Add your name.');
    expect(enquiryProblem(form({ email: '' }))).toBe('Add your email address or phone number, so they can reach you.');
    expect(enquiryProblem(form({ email: '', phone: '07700 900456' }))).toBeNull();
    expect(enquiryProblem(form({ email: '', phone: '07700 900456', mayEmail: true }))).toBe('Add your email address to hear from them by email.');
  });

  it('sends only what was filled in', () => {
    expect(enquiryBody(form({ fullName: ' Asha Rao ', message: '  ' }), 'tok')).toEqual({ fullName: 'Asha Rao', email: 'asha@example.com', robotToken: 'tok' });
    expect(
      enquiryBody(form({ phone: '07700 900456', source: 'social', message: 'Evening classes?', mayEmail: true }), 'tok'),
    ).toEqual({
      fullName: 'Asha Rao',
      email: 'asha@example.com',
      phone: '07700 900456',
      source: 'social',
      message: 'Evening classes?',
      mayEmail: true,
      robotToken: 'tok',
    });
  });

  it('passes on the hidden field when a robot filled it, so the server can drop it', () => {
    expect(enquiryBody(form({ trap: '555' }), 'tok').trap).toBe('555');
  });
});

describe('the link and the code for a gym\'s website', () => {
  it('points at the page, and the form alone for the website', () => {
    expect(gymPageUrl('https://app.example', 'canal-gym')).toBe('https://app.example/gyms/canal-gym');
    // The website's own address, as the server sends it (Q6).
    expect(embedCode('https://kwazo.fyi/canal-gym', 'Canal Gym')).toBe(
      '<iframe src="https://kwazo.fyi/canal-gym?embed=1" title="Get in touch with Canal Gym" width="100%" height="900" style="border:0;max-width:560px" loading="lazy"></iframe>',
    );
  });

  it('a gym name with quotes or a bracket cannot break out of the code', () => {
    const code = embedCode('https://kwazo.fyi/joes', 'Joe\'s "Best" <Gym> & Co');
    expect(code).toContain('title="Get in touch with Joe\'s &quot;Best&quot; &lt;Gym> &amp; Co"');
    // Six attributes, two quote marks each: the name adds none.
    expect(code.match(/"/g)).toHaveLength(12);
  });
});

describe('the offer’s last day, as the business’s country writes dates (Q9-b, 33f-i)', () => {
  const NOW = new Date('2027-01-10T12:00:00Z');
  it.each([
    ['this year: no year', '2027-01-31', '31 January', 'January 31'],
    ['next year: with its year', '2028-01-04', '4 January 2028', 'January 4, 2028'],
    ['the last day of a leap February', '2028-02-29', '29 February 2028', 'February 29, 2028'],
  ])('%s', (_name, day, dayFirst, monthFirst) => {
    expect(dayWords(day, NOW, { country: 'IN' })).toBe(dayFirst);
    expect(offerEndsWords(day, NOW, { country: 'IN' })).toBe(`Ends ${dayFirst}`);
    expect(dayWords(day, NOW, { country: 'US' })).toBe(monthFirst);
    expect(offerEndsWords(day, NOW, { country: 'US' })).toBe(`Ends ${monthFirst}`);
    // A business with no country set: the day first, as the console writes it.
    expect(dayWords(day, NOW)).toBe(dayFirst);
  });

  // Every country a business can be in, held against the browser's own English dates for it.
  it.each(SUPPORTED_COUNTRIES.map((country) => [country]))('%s: in its own order, and the short day in the same one', (country) => {
    const own = new Intl.DateTimeFormat(`en-${country}`, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date('2027-09-27T00:00:00Z'));
    expect(['27 September', 'September 27']).toContain(own);
    expect(dayWords('2027-09-27', NOW, { country })).toBe(own);
    expect(shortDayWords('2027-09-27', { country })).toBe(own.replace('September', 'Sep'));
  });

  it.each([[''], [null], [undefined], ['31/01/2027'], ['2027-1-31']])('%s is no day, and no words', (day) => {
    expect(dayWords(day, NOW)).toBe('');
    expect(offerEndsWords(day, NOW)).toBe('');
  });
});

describe('the next seven days of classes (Q11)', () => {
  // Sunday 31 January 2027 is the business's today; a year the reader is in, so no year is written.
  const READ_AT = new Date('2027-01-31T12:00:00.000Z');
  const one = (over) => ({ day: '2027-01-31', startMinute: 420, minutes: 45, name: 'Spin', cancelled: false, online: false, coach: null, ...over });
  const TABLE = {
    today: '2027-01-31',
    clockFormat: '24h',
    cutDays: ['2027-02-02'],
    kinds: [],
    classes: [one({}), one({ startMinute: 1410, minutes: 60, name: 'Late spin', coach: 'Sam O.' }), one({ day: '2027-02-02', name: 'Yoga', cancelled: true, online: true })],
  };

  it('seven days from the business’s today, across a month’s end: Today, Tomorrow, then the weekday over the date', () => {
    const week = weekView(TABLE, READ_AT, { country: 'GB' });
    expect(week[0].full).toBe('Today, Sunday 31 January');
    // The month first in the US, the button's the same as the heading's.
    const inTheUs = weekView(TABLE, READ_AT, { country: 'US' })[0];
    expect([inTheUs.full, inTheUs.date]).toEqual(['Today, Sunday January 31', 'Jan 31']);
    const short = (d, mon) => `${d} ${mon}`;
    expect(week.map((d) => [d.day, d.label, d.date])).toEqual([
      ['2027-01-31', 'Today', short(31, 'Jan')],
      ['2027-02-01', 'Tomorrow', short(1, 'Feb')],
      ['2027-02-02', 'Tue', short(2, 'Feb')],
      ['2027-02-03', 'Wed', short(3, 'Feb')],
      ['2027-02-04', 'Thu', short(4, 'Feb')],
      ['2027-02-05', 'Fri', short(5, 'Feb')],
      ['2027-02-06', 'Sat', short(6, 'Feb')],
    ]);
    expect(week.map((d) => d.cut)).toEqual([false, false, true, false, false, false, false]);
  });

  it('each day’s classes, each with its time on the business’s clock, its length, its coach where shown, cancelled and online', () => {
    const [today, , tuesday] = weekView(TABLE, READ_AT);
    expect(today.classes.map((c) => [c.time, c.name, c.length, c.coach])).toEqual([
      ['07:00 – 07:45', 'Spin', '45 min', null],
      // One past midnight ends on the next day's clock.
      ['23:30 – 00:30', 'Late spin', '1 hr', 'Sam O.'],
    ]);
    expect(tuesday.classes).toMatchObject([{ name: 'Yoga', cancelled: true, online: true }]);
    expect(weekView({ ...TABLE, clockFormat: '12h' }, READ_AT)[0].classes.map((c) => c.time)).toEqual(['7:00 AM – 7:45 AM', '11:30 PM – 12:30 AM']);
    expect(weekView(null)).toBeNull();
  });

  it.each([
    [45, '45 min'],
    [60, '1 hr'],
    [90, '1 hr 30 min'],
    [600, '10 hr'],
    [0, ''],
  ])('%i minutes read %s', (minutes, words) => {
    expect(lengthWords(minutes)).toBe(words);
  });

  it('a class’s time is its start alone when it has no length', () => {
    expect(classTime(600, 0, '24h')).toBe('10:00');
  });
});

describe('a website on its own address (Q6)', () => {
  it('reads the business from the address: one name, with the form alone for ?embed=1; anything else is no business', async () => {
    const { websiteAt } = await import('./gymPublicView');
    expect(websiteAt({ pathname: '/iron-house', search: '' })).toEqual({ slug: 'iron-house', embedded: false });
    expect(websiteAt({ pathname: '/iron-house/', search: '?embed=1&from=poster' })).toEqual({ slug: 'iron-house', embedded: true });
    // A business named "Gyms" is /gyms; an address of two parts, or none, names no business.
    expect(websiteAt({ pathname: '/gyms', search: '' }).slug).toBe('gyms');
    expect(websiteAt({ pathname: '/gyms/iron-house', search: '' }).slug).toBe('');
    expect(websiteAt({ pathname: '/', search: '' }).slug).toBe('');
    expect(websiteAt({ pathname: '/%E0%A4', search: '' }).slug).toBe('');
  });

});
