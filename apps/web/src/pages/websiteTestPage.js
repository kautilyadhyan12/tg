// One website with every part filled in, and what a visitor is given of it: what the moving designs' tests draw and compare
// (ROADMAP Stage 2 item 29, Q13 and Q14-b). For the tests alone: no page imports it.

export const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const D = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const E = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const F = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
export const G = '99999999-9999-4999-8999-999999999999';
export const KIDS = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const SAM = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

export const GOLD = { typeId: '33333333-cccc-4ccc-8ccc-cccccccccccc', name: 'Gold Monthly', description: 'Everything, every day.', ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: ['All classes'] };
export const TRIAL = { typeId: '44444444-dddd-4ddd-8ddd-dddddddddddd', name: 'Free week', description: null, ask: 'trial', free: true, price: 'Free', amount: 'Free', per: '', details: [] };
export const placed = (list) => list.map(([id, place]) => ({ id, width: 2000, height: 1500, place }));

/** Open every day, 6 in the morning to 10 at night. */
export const WEEK = {
  mode: 'scheduled',
  timezone: 'Europe/London',
  clockFormat: '24h',
  week: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, sessions: [{ opensMinute: 360, closesMinute: 1320 }] })),
  savedWeek: [],
  closures: [],
};

/** A website with every part filled in: its words, photos in each place, two memberships, a coach, classes and an offer. */
export const WHOLE = {
  name: 'Canal Street Gym',
  city: 'Leeds',
  orgType: 'gym',
  headline: 'Strong starts here',
  about: 'Friendly gym by the canal.',
  facilities: ['free_weights', 'showers'],
  ownFacilities: ['Boxing ring'],
  memberships: [GOLD, TRIAL],
  highlights: [{ title: 'Open late', line: 'Until 11 every night' }],
  questions: [{ question: 'Can I visit first?', answer: 'Yes, ask at the desk.' }],
  offer: { title: 'No joining fee in January', line: 'Join before the end of the month.', ends: '2027-01-31' },
  sections: [{ id: KIDS, title: 'Kids classes', words: 'Saturday mornings.' }],
  coaches: [{ id: SAM, name: 'Sam O.', role: 'Head coach', words: 'Spin and strength since 2015.' }],
  timetable: {
    today: '2027-01-11',
    clockFormat: '24h',
    cutDays: [],
    kinds: [{ name: 'Spin', description: 'Forty-five minutes on the bike.' }],
    classes: [{ day: '2027-01-11', startMinute: 420, minutes: 45, name: 'Spin', cancelled: false, online: false, coach: 'Sam O.' }],
  },
  reach: { address: '1 Canal St, Leeds LS1 4AB', phone: '0113 496 0000', whatsapp: null, email: 'desk@canalstreet.co.uk' },
  links: { instagram: 'https://www.instagram.com/canalstreetgym/', facebook: null, tiktok: null, youtube: null, website: null },
  parts: ['about', 'highlights', 'memberships', 'classes', 'facilities', 'coaches', KIDS, 'faq', 'hours'],
  photos: placed([
    [A, 'main'],
    [B, 'about'],
    [C, 'memberships'],
    [D, 'facilities'],
    [E, KIDS],
    [F, `coach:${SAM}`],
    [G, 'faq'],
  ]),
  hours: WEEK,
  robotCheckKey: 'site-key',
};

/** What a visitor is given, in any order: the words, a line at a time; the photos, by their words and address; the links and
 *  the buttons. The comic's own additions are left out (`data-story`), and counted apart (`story`). */
export function given() {
  const page = document.querySelector('.pg').cloneNode(true);
  const story = [...page.querySelectorAll('[data-story]')];
  for (const el of story) el.remove();
  const said = [];
  const walk = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) for (const line of walk.currentNode.textContent.split('\n')) if (line.trim() !== '') said.push(line.replace(/\s+/g, ' ').trim());
  const all = (at, what) => [...page.querySelectorAll(at)].map(what).sort();
  return {
    words: said.sort(),
    parts: all('section[id^="pg-"]', (el) => el.id),
    photos: all('img:not([alt=""])', (el) => `${el.getAttribute('alt')} ${el.getAttribute('src')}`),
    links: all('a', (el) => `${el.textContent.replace(/\s+/g, ' ')} ${el.getAttribute('href')}`),
    buttons: all('button', (el) => el.textContent || el.getAttribute('aria-label')),
  };
}
