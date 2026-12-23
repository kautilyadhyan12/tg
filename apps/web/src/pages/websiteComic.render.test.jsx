// The comic look on a business's website (ROADMAP Stage 2 item 29, Q13-a): the moving design Kd approved on 2026-12-18.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: the comic shows a visitor something the business hid or never
// published (a hidden part, a coach not agreed to be shown, a photo of a hidden part), or loses the prices or Join, so
// nobody can join. So the first tests draw one website in Clean and in Comic, whole and with each part hidden in turn, and
// ask that a visitor is given exactly the same in both: every word, every photo, every link and every button. What Comic
// adds for its story is marked (`data-story`), taken out for that comparison, and held to the words visitors see anyway.
// That a price and a Join are on the screen and pressable is measured in the browser: this file cannot lay out a page.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { closingWords, comicSay, comicWords } from './websiteStory';

const api = { getPublicGymPage: vi.fn(), sendGymEnquiry: vi.fn(), reportPage: vi.fn() };
vi.mock('../api/publicPageApi', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    websiteApi: (base) => ({
      ...actual.websiteApi(base),
      getPage: (slug) => api.getPublicGymPage(slug),
      sendEnquiry: (slug, body) => api.sendGymEnquiry(slug, body),
      report: (slug, body) => api.reportPage(slug, body),
    }),
  };
});

const GymPublicPage = (await import('./GymPublicPage')).default;

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const D = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const E = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const F = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const G = '99999999-9999-4999-8999-999999999999';
const KIDS = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SAM = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const GOLD = { typeId: '33333333-cccc-4ccc-8ccc-cccccccccccc', name: 'Gold Monthly', description: 'Everything, every day.', ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: ['All classes'] };
const TRIAL = { typeId: '44444444-dddd-4ddd-8ddd-dddddddddddd', name: 'Free week', description: null, ask: 'trial', free: true, price: 'Free', amount: 'Free', per: '', details: [] };
const placed = (list) => list.map(([id, place]) => ({ id, width: 2000, height: 1500, place }));

/** Open every day, 6 in the morning to 10 at night. */
const WEEK = {
  mode: 'scheduled',
  timezone: 'Europe/London',
  clockFormat: '24h',
  week: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, sessions: [{ opensMinute: 360, closesMinute: 1320 }] })),
  savedWeek: [],
  closures: [],
};

/** A website with every part filled in: its words, photos in each place, two memberships, a coach, classes and an offer. */
const WHOLE = {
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

beforeEach(() => {
  window.turnstile = { render: vi.fn(() => 'widget-1'), reset: vi.fn(), remove: vi.fn() };
  for (const fn of Object.values(api)) fn.mockClear();
  api.sendGymEnquiry.mockResolvedValue({ data: { received: true } });
});
afterEach(() => {
  cleanup();
  delete window.turnstile;
});

const draw = async (page) => {
  api.getPublicGymPage.mockResolvedValue({ data: { page } });
  render(
    <MemoryRouter initialEntries={['/gyms/canal-street-gym']}>
      <Routes>
        <Route path="/gyms/:slug" element={<GymPublicPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('navigation', { name: `${page.name} menu` });
};

/** What a visitor is given, in any order: the words, a line at a time; the photos, by their words and address; the links and
 *  the buttons. The comic's own additions are left out (`data-story`), and counted apart (`story`). */
function given() {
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
const both = async (page) => {
  await draw({ ...page, look: 'clean' });
  const clean = given();
  cleanup();
  await draw({ ...page, look: 'comic' });
  return { clean, comic: given() };
};
const without = (part) => ({ ...WHOLE, parts: WHOLE.parts.filter((one) => one !== part) });

/** Words found in one part of WHOLE and nowhere else, and the photo of it. */
const ONLY_IN = {
  about: ['Friendly gym by the canal.', B],
  highlights: ['Open late', 'Until 11 every night'],
  memberships: ['Gold Monthly', '£45.00', C],
  classes: ['Forty-five minutes on the bike.'],
  facilities: ['Boxing ring', D],
  coaches: ['Sam O.', 'Head coach', F],
  [KIDS]: ['Saturday mornings.', E],
  faq: ['Can I visit first?', 'Yes, ask at the desk.', G],
};

describe('the worst thing: a Comic website gives a visitor exactly what the same website gives in Clean', () => {
  it('the whole website: every word, part, photo, link and button, no more and no less', async () => {
    const { clean, comic } = await both(WHOLE);
    expect(comic).toEqual(clean);
    // The page has what was asked of it: the prices, each Join, the coach, the offer, the hours and the form.
    expect(comic.words).toEqual(expect.arrayContaining(['£45.00', 'Sam O.', 'No joining fee in January', 'Opening hours']));
    expect(comic.links).toEqual(expect.arrayContaining([`Join #pg-join-${GOLD.typeId}`, `Book a free trial #pg-join-${TRIAL.typeId}`]));
    expect(comic.buttons).toContain('Send');
    expect(comic.parts).toEqual(['pg-offer', 'pg-about', 'pg-highlights', 'pg-memberships', 'pg-classes', 'pg-facilities', 'pg-coaches', `pg-${KIDS}`, 'pg-faq', 'pg-hours', 'pg-contact'].sort());
  });

  it.each(Object.keys(ONLY_IN))('with %s hidden: the same as Clean, and nothing of that part anywhere on the page, the story included', async (part) => {
    const { clean, comic } = await both(without(part));
    expect(comic).toEqual(clean);
    const html = document.body.innerHTML;
    for (const words of ONLY_IN[part]) expect(html, words).not.toContain(words);
  });

  // The top says today's hours in every look; the drawings may say them only while Opening hours is on the page.
  it('with Opening hours hidden: the same as Clean, and no drawing says the hours', async () => {
    const strips = () => [...document.querySelectorAll('figure[data-story] .pg-strip, .pg-close .pg-strip')].map((el) => el.textContent).join(' | ');
    await draw({ ...WHOLE, look: 'comic' });
    expect(strips()).toContain('06:00');
    cleanup();
    const { clean, comic } = await both(without('hours'));
    expect(comic).toEqual(clean);
    expect(strips()).not.toMatch(/06:00|22:00|Open today/);
  });

  it('with every part hidden, and a coach’s photo sent for a coach who is not shown: the name, the offer and the form alone', async () => {
    const { clean, comic } = await both({ ...WHOLE, coaches: [], parts: [] });
    expect(comic).toEqual(clean);
    expect(comic.parts).toEqual(['pg-contact', 'pg-offer']);
    expect(document.body.innerHTML).not.toContain(F);
    for (const list of Object.values(ONLY_IN)) for (const words of list) expect(document.body.innerHTML, words).not.toContain(words);
  });

  it.each([
    ['a new business with its name and nothing more', { headline: null, about: '', city: null, facilities: [], ownFacilities: [], memberships: [], highlights: [], questions: [], offer: null, sections: [], coaches: [], timetable: null, photos: [], hours: null, reach: null, links: {} }],
    ['no memberships', { memberships: [] }],
    ['FAQ with a photo and no question', { questions: [] }],
    ['About us with no photo', { photos: WHOLE.photos.filter((p) => p.place !== 'about') }],
    ['About us a photo and no words', { about: '' }],
    ['the hours not last', { parts: ['hours', ...WHOLE.parts.filter((p) => p !== 'hours')] }],
    ['the parts the other way round', { parts: [...WHOLE.parts].reverse() }],
    ['seven memberships', { memberships: Array.from({ length: 7 }, (_, i) => ({ ...GOLD, typeId: `3333333${String(i)}-cccc-4ccc-8ccc-cccccccccccc`, name: `Plan ${String(i)}`, price: `£${String(i)}5.00`, amount: `£${String(i)}5.00` })) }],
    ['a long About us in paragraphs', { about: 'First words.\n\nSecond words.\nThird words.' }],
    ['open 24 hours', { hours: { ...WEEK, mode: 'open_24h', week: [] } }],
  ])('%s: the same as Clean', async (_, change) => {
    const { clean, comic } = await both({ ...WHOLE, ...change });
    expect(comic).toEqual(clean);
  });

  it('what the story adds is the business’s words visitors see anyway, or KWAZO’s own for the drawings', async () => {
    await draw({ ...WHOLE, look: 'clean' });
    const page = document.querySelector('.pg').textContent;
    cleanup();
    await draw({ ...WHOLE, look: 'comic' });
    const notes = [...document.querySelectorAll('.pg-note b')].map((b) => b.textContent.replace(/\.$/, ''));
    expect(notes).toEqual(['Open late', expect.stringMatching(/^Open today 06:00/), 'Facilities', 'No joining fee in January']);
    for (const words of notes) expect(page, words).toContain(words);
    expect([...document.querySelectorAll('.pg-say')].map((p) => p.textContent)).toEqual([...comicSay('gym'), 'See you tomorrow!']);
    // The panels are for the eye: read aloud, the page says each thing once.
    for (const figure of document.querySelectorAll('figure[data-story]')) expect(figure.getAttribute('aria-hidden')).toBe('true');
  });

  // Kd, at the click-through: "when uploading a photo it gets cuted in the website ... it should adjust it self to sizes".
  it('every photo’s frame has that photo’s own shape: the big one’s, a part’s and a coach’s', async () => {
    const sizes = { [A]: [1400, 1050], [B]: [1080, 1920], [C]: [1414, 2000], [D]: [1600, 680], [E]: [1000, 1000], [F]: [900, 1200], [G]: [1920, 1080] };
    const photos = WHOLE.photos.map((p) => ({ ...p, width: sizes[p.id][0], height: sizes[p.id][1] }));
    await draw({ ...WHOLE, look: 'comic', photos: [...photos, { id: '88888888-8888-4888-8888-888888888888', width: 1000, height: 1000, place: 'memberships' }] });
    for (const [id, [width, height]] of Object.entries(sizes)) {
      const framed = document.querySelector(`img[src*="${id}"]`).closest('[style*="--r"]');
      expect(Number(framed.style.getPropertyValue('--r')), id).toBeCloseTo(width / height, 6);
    }
    // The two of Memberships share a line: each is told the line's shapes together, so their heights are one.
    const row = [...document.querySelectorAll('#pg-memberships .pg-frames li')];
    expect(row.map((li) => Number(li.style.getPropertyValue('--line')))).toEqual([1414 / 2000 + 1, 1414 / 2000 + 1]);
  });

  it('a photo is never drawn larger than it is: each frame is told its photo’s own width', async () => {
    const small = WHOLE.photos.map((p) => ({ ...p, width: 300, height: 200 }));
    await draw({ ...WHOLE, look: 'comic', photos: small });
    const frames = [...document.querySelectorAll('.pg-frame')];
    expect(frames).toHaveLength(6);
    for (const frame of frames) expect(frame.closest('[style*="--own"]').style.getPropertyValue('--own')).toBe('300px');
  });

  /** The comic scrolled part way through its held screen; `to` is where. */
  const partWay = async () => {
    await draw({ ...WHOLE, look: 'comic' });
    const at = { to: 1750 };
    const tall = document.querySelector('.pg-tall');
    const pin = document.querySelector('.pg-pin');
    Object.defineProperty(tall, 'offsetHeight', { value: 4200 });
    Object.defineProperty(pin, 'offsetHeight', { value: 700 });
    tall.getBoundingClientRect = () => ({ top: 67 - at.to });
    pin.getBoundingClientRect = () => ({ top: 67 });
    tall.scrollIntoView = vi.fn();
    return { at, tall, button: within(pin).getByRole('link', { name: 'See memberships' }) };
  };

  it('the keyboard on a button of the first picture, part way through: back to where that button can be seen', async () => {
    const { at, tall, button } = await partWay();
    // A mouse or a finger on it: it is in sight already, and the page must not move from under the press.
    const seen = vi.spyOn(button, 'matches').mockReturnValue(false);
    fireEvent.focus(button);
    expect(tall.scrollIntoView).not.toHaveBeenCalled();
    seen.mockReturnValue(true);
    fireEvent.focus(button);
    expect(tall.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
    // At the start already: nothing to do.
    tall.scrollIntoView.mockClear();
    at.to = 0;
    fireEvent.focus(button);
    expect(tall.scrollIntoView).not.toHaveBeenCalled();
  });

  // The review of Q13-a: a browser tells the button again that it has the focus when its window or tab is come back to.
  it('gone to another tab and come back, the page stays where it was; the keyboard arriving afresh still goes to the button', async () => {
    const { tall, button } = await partWay();
    vi.spyOn(button, 'matches').mockReturnValue(true);
    act(() => button.focus({ preventScroll: true }));
    tall.scrollIntoView.mockClear();
    for (let i = 0; i < 2; i += 1) {
      fireEvent.blur(button);
      fireEvent.blur(window);
      fireEvent.focus(window);
      fireEvent.focus(button);
      expect(tall.scrollIntoView).not.toHaveBeenCalled();
    }
    act(() => button.blur());
    act(() => button.focus({ preventScroll: true }));
    expect(tall.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it('the first screen has the way to join, and its button goes to the memberships', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    const first = document.querySelector('.pg-panel-a');
    expect(within(first).getByRole('heading', { level: 1 }).textContent).toBe('Strong starts here');
    expect(within(first).getByText('Canal Street Gym')).toBeTruthy();
    expect(within(first).getByRole('link', { name: 'See memberships' }).getAttribute('href')).toBe('#pg-memberships');
    expect(within(first).getByRole('link', { name: 'Get in touch' }).getAttribute('href')).toBe('#pg-contact');
  });
});

describe('memberships in the comic', () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ ...GOLD, typeId: `3333333${String(i)}-cccc-4ccc-8ccc-cccccccccccc`, name: `Plan ${String(i)}` }));

  it('Join opens its box under the membership pressed', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    const gold = screen.getAllByTestId('page-membership').find((li) => within(li).queryByText('Gold Monthly') !== null);
    fireEvent.click(within(gold).getByRole('button', { name: 'Join' }));
    expect(within(gold).getByTestId('join-box')).toBeTruthy();
  });

  it('more than four: a button says how many there are and shows them all; four or fewer: no button', async () => {
    await draw({ ...WHOLE, look: 'comic', memberships: many });
    const list = document.querySelector('.pg-plans');
    expect(list.dataset.all).toBe('no');
    fireEvent.click(screen.getByText('See all 7 memberships'));
    expect(list.dataset.all).toBe('yes');
    expect(screen.queryByText(/See all/)).toBeNull();
    cleanup();
    // By the keyboard, as a button is pressed: Enter too, not only the space bar a tick box takes.
    await draw({ ...WHOLE, look: 'comic', memberships: many });
    fireEvent.keyDown(screen.getByRole('checkbox', { name: 'See all 7 memberships' }), { key: 'Enter' });
    expect(document.querySelector('.pg-plans').dataset.all).toBe('yes');
    cleanup();
    await draw({ ...WHOLE, look: 'comic', memberships: many.slice(0, 4) });
    expect(document.querySelector('.pg-plans').dataset.all).toBe('yes');
    expect(screen.queryByText(/See all/)).toBeNull();
  });

  it('only a free one has the star, and no other look has one', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    expect([...document.querySelectorAll('.pg-burst')].map((el) => el.closest('li').querySelector('h3').textContent)).toEqual(['Free week']);
    cleanup();
    await draw({ ...WHOLE, look: 'calm' });
    expect(document.querySelector('.pg-burst')).toBeNull();
  });
});

describe('the words over the drawings', () => {
  const open = 'Open today 06:00 – 22:00';
  const late = { title: 'Open late', line: 'Until 11 every night' };
  const say = comicSay('gym');
  const facts = (page) => comicWords({ orgType: 'gym', highlights: [], offer: null, facilities: [], today: null, ...page }).map((p) => p.note?.title ?? p.offer?.title ?? null);

  it.each([
    ['nothing to say', {}, [null, null, null, null]],
    ['one reason', { highlights: [late] }, ['Open late', null, null, null]],
    ['four reasons, no offer', { highlights: [1, 2, 3, 4].map((n) => ({ title: `R${String(n)}`, line: '' })) }, ['R1', 'R3', 'R2', 'R4']],
    ['an offer is always the last drawing’s', { highlights: [late], offer: { title: 'Half price', line: '' } }, ['Open late', null, null, 'Half price']],
    ['facilities, then today’s hours, after the reasons', { highlights: [late], facilities: ['Pool', 'Sauna'], today: open }, ['Open late', open, 'Facilities', null]],
  ])('%s', (_, page, want) => expect(facts(page)).toEqual(want));

  it('the desk speaks in the second drawing and the coach in the fourth, whatever else is over them', () => {
    expect(comicWords({ orgType: 'gym', highlights: [], offer: null, facilities: [], today: null }).map((p) => p.say)).toEqual([say[0], null, say[1], null]);
  });

  it('many facilities: the first three and how many more', () => {
    const [second] = comicWords({ orgType: 'gym', highlights: [], offer: null, facilities: ['A', 'B', 'C', 'D', 'E'], today: null });
    expect(second.note.line).toBe('A, B, C and 2 more');
  });

  it('a first visit is "on us" only where the business has a free trial', () => {
    const name = 'Canal Street Gym';
    expect(closingWords({ name, memberships: [GOLD, TRIAL] }).title).toBe('Your first visit is on us.');
    expect(closingWords({ name, memberships: [GOLD] }).title).toBe('Ready to start?');
    expect(closingWords({ name, memberships: [GOLD, { ...TRIAL, free: false }] }).title).toBe('Ready to start?');
    expect(closingWords({ name, memberships: [GOLD, { ...GOLD, free: true }] }).title).toBe('Ready to start?');
    expect(closingWords({ name, memberships: [] })).toEqual({ title: 'See you soon.', line: null, button: null, to: null });
  });
});

describe('each kind of business’s own drawings', () => {
  const drawings = (at) => [...document.querySelectorAll(`${at} .pg-panel`)];
  const sources = (at) => drawings(at).map((panel) => panel.querySelector('img').getAttribute('src'));
  const files = (kind, order) => order.map((n) => expect.stringContaining(`/website/comic/${kind}/${String(n)}-1100.webp`));

  it.each([
    ['gym', 'gym'],
    ['studio', 'studio'],
    ['crossfit_box', 'crossfit_box'],
    ['yoga_studio', 'yoga_studio'],
    ['pilates_studio', 'pilates_studio'],
    ['personal_trainer', 'personal_trainer'],
    // A clinic has none of its own: it works one to one, as a personal trainer does.
    ['clinic', 'personal_trainer'],
    // A kind this web does not know yet is drawn as a gym.
    ['climbing_wall', 'gym'],
  ])('a %s is drawn with the %s drawings: the story, the strip and the last picture', async (orgType, kind) => {
    await draw({ ...WHOLE, look: 'comic', orgType });
    expect(sources('.pg-book')).toEqual(files(kind, [1, 2, 3, 4, 5]));
    expect(sources('.pg-band')).toEqual(files(kind, [1, 2, 5, 4, 3, 6]));
    expect(sources('.pg-close')).toEqual(files(kind, [6]));
  });

  it('they are KWAZO’s, never the business’s place: nobody is told of them, and none opens full size', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    for (const img of document.querySelectorAll('.pg-art img')) {
      expect(img.getAttribute('alt')).toBe('');
      expect(img.closest('button')).toBeNull();
    }
  });

  it('one file for a phone and one for a computer, wherever a drawing comes again; all but the first give way to the business’s photos', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    for (const panel of drawings('.pg')) {
      const [phone, ...more] = [...panel.querySelectorAll('source')].map((el) => `${el.getAttribute('media')} ${el.getAttribute('srcset')}`);
      expect(phone).toMatch(/^\(max-width: 759px\) .*\/comic\/gym\/\d-720\.webp$/);
      for (const other of more) expect(other).toBe(phone);
      for (const img of panel.querySelectorAll('img')) expect(img.getAttribute('srcset')).toBeNull();
    }
    // None waits to be near: the strip's boxes would be seen empty first.
    for (const img of document.querySelectorAll('.pg-art img')) {
      expect(img.getAttribute('loading')).toBeNull();
      expect(img.getAttribute('fetchpriority')).toBe(img.closest('.pg-panel-a') ? null : 'low');
    }
  });

  it('the strip goes after the memberships, or after the first part where there are none', async () => {
    const before = () => document.querySelector('.pg-band').previousElementSibling;
    await draw({ ...WHOLE, look: 'comic' });
    expect(before().id).toBe('pg-memberships');
    cleanup();
    await draw({ ...WHOLE, look: 'comic', memberships: [], parts: ['faq', 'facilities'] });
    expect(before().id).toBe('pg-faq');
  });

  it('a form put in the business’s own website (?embed=1) is the form alone: no drawing', async () => {
    api.getPublicGymPage.mockResolvedValue({ data: { page: { ...WHOLE, look: 'comic' } } });
    render(
      <MemoryRouter initialEntries={['/gyms/canal-street-gym?embed=1']}>
        <Routes>
          <Route path="/gyms/:slug" element={<GymPublicPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByRole('heading', { name: 'Get in touch with Canal Street Gym' });
    expect(document.querySelector('.pg-art')).toBeNull();
  });
});
