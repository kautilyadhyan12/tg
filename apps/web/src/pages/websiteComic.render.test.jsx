// The comic look on a business's website (ROADMAP Stage 2 item 29, Q13-a): KWAZO's drawings for the business's kind, the
// first across the top, the next four beside the first four parts visitors see, the last beside Get in touch.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: the comic shows a visitor something the business hid or never
// published (a hidden part, a coach not agreed to be shown, a photo of a hidden part), or loses the prices or Join, so
// nobody can join. So the first test draws one whole website in Clean and in Comic and asks that a visitor is given exactly
// the same in both: every word, every photo, every link and every button, no more and no less. That no drawing lies over a
// price or a Join is measured in the browser (`apps/api/.cost/q13a/comic-walk.mts`): this file cannot lay out a page.
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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
const KIDS = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SAM = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const GOLD = { typeId: '33333333-cccc-4ccc-8ccc-cccccccccccc', name: 'Gold Monthly', description: 'Everything, every day.', ask: 'join', free: false, price: '£45.00 every month', amount: '£45.00', per: 'every month', details: ['All classes'] };
const TRIAL = { typeId: '44444444-dddd-4ddd-8ddd-dddddddddddd', name: 'Free week', description: null, ask: 'trial', free: true, price: 'Free', amount: 'Free', per: '', details: [] };
const placed = (list) => list.map(([id, place]) => ({ id, width: 2000, height: 1500, place }));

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
  ]),
  hours: { mode: 'open_24h', timezone: 'Europe/London', clockFormat: '24h', week: [], savedWeek: [], closures: [] },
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

/** Everything a visitor is given: the words, the parts, the photos (each by its words and address), the links and buttons. */
const seen = () => ({
  words: document.querySelector('.pg').textContent.replace(/\s+/g, ' ').trim(),
  parts: [...document.querySelectorAll('section[id^="pg-"]')].map((s) => s.id),
  photos: screen.queryAllByRole('img').map((img) => [img.getAttribute('alt'), img.getAttribute('src')]),
  links: screen.queryAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]),
  buttons: screen.queryAllByRole('button').map((b) => b.textContent || b.getAttribute('aria-label')),
});
const drawings = () => screen.queryAllByTestId('comic-panel');
/** Which part each drawing sits beside, by the part's own id, the top's and Get in touch's included. */
const besides = () =>
  drawings().map((figure) => {
    const story = figure.closest('.pg-story');
    if (story !== null) return [story.querySelector('section[id^="pg-"]').id, story.dataset.side];
    return [figure.closest('[id^="pg-"]').id, null];
  });

describe('the worst thing: a Comic website gives a visitor exactly what the same website gives in Clean', () => {
  it('every word, part, photo, link and button the same, no more and no less, and only the six drawings added', async () => {
    await draw({ ...WHOLE, look: 'clean' });
    const clean = seen();
    expect(drawings()).toEqual([]);
    cleanup();
    await draw({ ...WHOLE, look: 'comic' });
    const comic = seen();
    expect(comic).toEqual(clean);
    // The page has what was asked of it: the prices, each Join, the coach, the offer and the form.
    expect(comic.words).toContain('£45.00');
    expect(comic.buttons.filter((b) => b === 'Join')).toHaveLength(1);
    expect(comic.buttons).toContain('Book a free trial');
    expect(comic.words).toContain('Sam O.');
    expect(comic.parts).toEqual(['pg-offer', 'pg-about', 'pg-highlights', 'pg-memberships', 'pg-classes', 'pg-facilities', 'pg-coaches', `pg-${KIDS}`, 'pg-faq', 'pg-contact']);
    // The drawings are KWAZO's, never the business's place: nobody is told of them, and none opens full size.
    expect(drawings()).toHaveLength(6);
    for (const figure of drawings()) {
      expect(figure.getAttribute('aria-hidden')).toBe('true');
      expect(figure.querySelector('img').getAttribute('alt')).toBe('');
      expect(figure.closest('button')).toBeNull();
    }
  });

  it('a part the business hid, a coach not sent and their photos are drawn nowhere, and no drawing stands in for them', async () => {
    // Every part hidden but the opening hours (which have nothing to show), the words and photos sent anyway, and a coach
    // photo for a coach the server did not send.
    await draw({ ...WHOLE, look: 'comic', coaches: [], parts: ['hours'] });
    const comic = seen();
    for (const words of ['Friendly gym by the canal.', 'Gold Monthly', 'Open late', 'Boxing ring', 'Kids classes', 'Sam O.', 'Spin', 'Can I visit first?']) {
      expect(comic.words, words).not.toContain(words);
    }
    expect(comic.photos.map(([alt]) => alt)).toEqual(['Canal Street Gym']);
    expect(document.body.innerHTML).not.toContain(F);
    expect(comic.parts).toEqual(['pg-offer', 'pg-contact']);
    // The top's drawing and Get in touch's: nothing beside a part that is not there.
    expect(besides()).toEqual([
      ['pg-top', null],
      ['pg-contact', null],
    ]);
  });

  it('Join opens its box in Comic as in Clean, under the membership pressed', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    const gold = screen.getAllByTestId('page-membership').find((li) => within(li).queryByText('Gold Monthly') !== null);
    fireEvent.click(within(gold).getByRole('button', { name: 'Join' }));
    expect(within(gold).getByTestId('join-box')).toBeTruthy();
  });
});

describe('where the drawings go', () => {
  it('the first four parts visitors see, but Memberships and Classes, which take the whole width; sides take turns', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    expect(besides()).toEqual([
      ['pg-top', null],
      ['pg-about', 'left'],
      ['pg-highlights', 'right'],
      ['pg-facilities', 'left'],
      ['pg-coaches', 'right'],
      ['pg-contact', null],
    ]);
    for (const id of ['pg-memberships', 'pg-classes', `pg-${KIDS}`, 'pg-faq']) expect(document.getElementById(id).closest('.pg-story'), id).toBeNull();
  });

  it('a part with nothing to show is skipped: the drawing goes to the next part visitors see', async () => {
    await draw({ ...WHOLE, look: 'comic', about: '', photos: WHOLE.photos.filter((p) => p.place !== 'about'), highlights: [] });
    expect(besides().map(([id]) => id)).toEqual(['pg-top', 'pg-facilities', 'pg-coaches', `pg-${KIDS}`, 'pg-faq', 'pg-contact']);
  });

  it('in the order the business gave its parts', async () => {
    await draw({ ...WHOLE, look: 'comic', parts: ['faq', 'memberships', KIDS, 'about'] });
    expect(besides().map(([id]) => id)).toEqual(['pg-top', 'pg-faq', `pg-${KIDS}`, 'pg-about', 'pg-contact']);
  });
});

describe('each kind of business’s own drawings', () => {
  const sources = () => drawings().map((figure) => figure.querySelector('img').getAttribute('src'));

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
  ])('a %s is drawn with the %s drawings, in the story’s order', async (orgType, kind) => {
    await draw({ ...WHOLE, look: 'comic', orgType });
    expect(sources()).toEqual([1, 2, 3, 4, 5, 6].map((n) => expect.stringContaining(`/website/comic/${kind}/${n}-720.webp`)));
  });

  it('a phone is sent the smaller drawing; a computer picks by width; the first is asked for at once, the rest as they come near', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    const [first, ...rest] = drawings();
    for (const figure of [first, ...rest]) {
      const source = figure.querySelector('source');
      expect(source.getAttribute('media')).toBe('(max-width: 759px)');
      expect(source.getAttribute('srcset')).toMatch(/\/comic\/gym\/\d-720\.webp$/);
      expect(figure.querySelector('img').getAttribute('srcset')).toMatch(/-720\.webp 720w, .*-1100\.webp 1100w$/);
    }
    expect(first.querySelector('img').getAttribute('loading')).toBe('eager');
    expect(rest.map((figure) => figure.querySelector('img').getAttribute('loading'))).toEqual(['lazy', 'lazy', 'lazy', 'lazy', 'lazy']);
  });

  it('no box round a drawing hides what spills out: one that hides is a scroll box of its own, the drawing would follow that box, which never scrolls, and never move', async () => {
    await draw({ ...WHOLE, look: 'comic' });
    // Every class on a drawing and on each box it sits in, up to the website's own root.
    const round = new Set();
    for (const figure of drawings()) for (let el = figure; el !== null; el = el.parentElement) for (const name of el.classList) round.add(name);
    expect([...round]).toEqual(expect.arrayContaining(['pg-panel', 'pg-story', 'pg-top', 'pg-comic', 'pg']));
    const strip = (file) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = (css) => [...css.matchAll(/([^{};@]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
    const hiding = /overflow(-[xy])?:\s*(hidden|auto|scroll)/;
    // A rule whose last part names only classes some box round a drawing has, and that hides.
    const onRound = (at) => at.split(',').some((one) => { const last = one.trim().split(/[\s>+~]+/).at(-1); const names = [...last.matchAll(/\.([\w-]+)/g)].map((m) => m[1]); return names.length > 0 && names.every((n) => round.has(n)); });
    expect(rules(strip('./gymPage.css')).filter(([at, body]) => onRound(at) && hiding.test(body)).map(([at]) => at)).toEqual([]);
    // Your website's frame round the website, too: clipped.
    const frame = rules(strip('../components/console/console.css')).filter(([at]) => at === '.c-pged-frame').map(([, body]) => body).join(' ');
    expect(frame).toMatch(/overflow: clip/);
    expect(frame).not.toMatch(hiding);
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
    expect(drawings()).toEqual([]);
  });
});
