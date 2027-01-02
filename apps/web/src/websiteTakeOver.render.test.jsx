// A business's website that arrives already drawn, and the page's code taking it over (`websiteMain.jsx`; ROADMAP Stage 2
// item 29, Q14-a).
//
// THE WORST THING: the page changing under the visitor. A price that reads one way as it arrives and another once the code
// has come, an email address typed on a slow phone and lost, a Join pressed early that does nothing, or the whole page drawn
// a second time over the first. So the page here is the one the server's own drawing makes, and everything is looked at
// before and after the code runs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { WEBSITE_PAGE_DATA_ID } from '@app/shared';
import { drawWebsite } from './websiteDraw';

const id = (n) => `eeeeeeee-eeee-4eee-8eee-${String(n).padStart(12, '0')}`;
const PHOTO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COACH = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const LOGO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DRAWN = { at: '2026-12-22T10:00:00.000Z', embedded: false };
const line = (n, name, amount, per, over = {}) => ({ typeId: id(n), name, description: null, ask: 'join', free: false, price: `${amount} ${per}`, amount, per, details: ['Unlimited classes'], ...over });
const PAGE = {
  name: 'Iron House',
  city: 'Leeds',
  orgType: 'gym',
  headline: 'Strength for everyone',
  about: 'A friendly gym by the canal.',
  facilities: ['showers'],
  ownFacilities: ['Boxing ring'],
  photos: [
    { id: PHOTO, width: 2000, height: 1500, place: 'main', small: { width: 1200, height: 900 } },
    { id: LOGO, width: 900, height: 1200, place: 'about', small: null },
  ],
  logo: { id: LOGO, small: true },
  hours: {
    mode: 'scheduled',
    timezone: 'Europe/London',
    clockFormat: '12h',
    week: [{ weekday: 2, sessions: [{ opensMinute: 360, closesMinute: 1320 }] }],
    savedWeek: [],
    closures: [],
  },
  robotCheckKey: 'site-key',
  memberships: [line(1, 'Gold', '$45.00', 'every month'), line(2, 'Ten classes', '$120.00', 'for 10 classes')],
  reach: { address: '1 Canal Street', phone: '+44 113 496 0000', whatsapp: null, email: 'hello@example.com' },
  highlights: [{ title: 'Open early', line: 'From 6 AM' }],
  questions: [{ question: 'Is there parking?', answer: 'Yes, behind the gym.' }],
  offer: { title: 'First month half price', line: '', ends: '2027-01-31' },
  coaches: [{ id: COACH, name: 'Sam Lee', role: 'Head coach', words: '' }],
  parts: ['about', 'highlights', 'memberships', 'classes', 'coaches', 'facilities', 'faq', 'hours'],
  timetable: {
    today: '2026-12-22',
    clockFormat: '12h',
    cutDays: [],
    kinds: [],
    classes: [{ day: '2026-12-23', startMinute: 1080, minutes: 45, name: 'Spin', coach: 'Sam Lee', cancelled: false, online: false }],
  },
};

/** The page as the server sends it: drawn, with its data after it. */
function arrive({ page = PAGE, drawn = DRAWN, path = '/iron-house', carries = drawn } = {}) {
  window.history.replaceState(null, '', path);
  const data = JSON.stringify({ slug: 'iron-house', page, drawn: carries }).replace(/[<>&]/g, (ch) => `\\u00${ch.charCodeAt(0).toString(16)}`);
  document.body.innerHTML = `<div id="root">${drawWebsite({ slug: 'iron-house', page, drawn })}</div><script type="application/json" id="${WEBSITE_PAGE_DATA_ID}">${data}</script>`;
}
/** The page's code comes and runs. */
async function codeComes() {
  vi.resetModules();
  await act(async () => {
    await import('./websiteMain.jsx');
  });
}
const root = () => document.getElementById('root');
const card = (name) => screen.getByRole('heading', { level: 3, name }).closest('li');
/** What React says when its first drawing is not what is on the screen: in the console, and as an error of the page's. */
let said = [];
/** The photos fetched aside, in the order they were asked for: `here()` when one has come. */
let fetched = [];
class Aside {
  constructor() {
    fetched.push(this);
  }
  here() {
    act(() => this.onload());
  }
}
const heard = (e) => said.push(String(e.error ?? e.message));

beforeEach(() => {
  said = [];
  fetched = [];
  vi.stubGlobal('Image', Aside);
  // As built: the page asks its own address for everything (Vite's own server, which this test's is, asks the api's).
  vi.stubEnv('DEV', false);
  window.sessionStorage.clear();
  window.turnstile = { render: () => 'widget-1', reset: () => {}, remove: () => {} };
  window.addEventListener('error', heard);
  vi.spyOn(console, 'error').mockImplementation((...args) => said.push(args.map(String).join(' ')));
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
});
afterEach(() => {
  window.removeEventListener('error', heard);
  document.body.innerHTML = '';
  delete window.turnstile;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the page’s code takes over what is on the screen', () => {
  it.each(['clean', 'bold', 'photo', 'calm', 'comic', 'xray', 'cutouts', 'liquid', 'pull', 'flyover', 'gallery', 'dots', 'showroom', 'drive'])('the worst thing: nothing is drawn again and no price changes, in the look %s', async (look) => {
    arrive({ page: { ...PAGE, look } });
    const prices = () => [...document.querySelectorAll('.pg-price')].map((el) => el.textContent);
    const before = { prices: prices(), heading: screen.getByRole('heading', { level: 1 }), card: card('Gold'), field: document.getElementById('enq-email') };
    expect(before.prices).toEqual(['$45.00 every month', '$120.00 for 10 classes']);
    await codeComes();
    expect(said).toEqual([]);
    expect(prices()).toEqual(before.prices);
    // The very same elements, not others like them.
    expect(screen.getByRole('heading', { level: 1 })).toBe(before.heading);
    expect(card('Gold')).toBe(before.card);
    expect(document.getElementById('enq-email')).toBe(before.field);
    // And nothing of the page asked for a second time: a 3D place's own file is no more of it than a picture is.
    expect(globalThis.fetch.mock.calls.map(([url]) => String(url)).filter((url) => !url.endsWith('/visits') && !/\/assets\/website\/(showroom|drive)\/\w+\/place\.world$/.test(url))).toEqual([]);
  });

  // The review of Q13-a: with more than four, the rest had no price and no Join until the code came, and a press was lost.
  it('Comic’s See all works with no code, and one pressed before the code came is kept: every price and Join is there', async () => {
    const memberships = Array.from({ length: 7 }, (_, i) => line(i + 1, `Plan ${String(i + 1)}`, `$${String(i + 1)}0.00`, 'every month'));
    arrive({ page: { ...PAGE, look: 'comic', memberships } });
    // In the page as it is sent: all seven, and a tick box the styles read (`websiteMovingStyles.test.js`), named as the button.
    expect(document.querySelectorAll('.pg-price')).toHaveLength(7);
    const all = screen.getByRole('checkbox', { name: 'See all 7 memberships' });
    expect([all.disabled, all.checked, all.closest('label').parentElement.id]).toEqual([false, false, 'pg-memberships']);
    fireEvent.click(all.closest('label'));
    expect(all.checked).toBe(true);
    await codeComes();
    expect(said).toEqual([]);
    expect(document.querySelector('.pg-plans').dataset.all).toBe('yes');
    expect(screen.queryByText(/See all/)).toBeNull();
    fireEvent.click(within(card('Plan 7')).getByRole('button', { name: 'Join' }));
    expect(within(card('Plan 7')).getByTestId('join-box')).toBeTruthy();
  });

  it('what was typed before the code came is still there, and is what is sent', async () => {
    let pass = null;
    window.turnstile.render = (_el, options) => {
      pass = options.callback;
      return 'widget-1';
    };
    arrive();
    const box = (name) => document.getElementById(`enq-${name}`);
    // As a browser leaves them with no code listening.
    box('name').value = 'Asha Rao';
    box('email').value = 'asha@example.com';
    box('phone').value = '+91 98765 43210';
    box('message').value = 'Do you open on Sundays?';
    box('may-email').checked = true;
    box('source').value = box('source').options[1].value;
    const send = within(document.getElementById('pg-contact')).getByRole('button', { name: 'Send' });
    expect(send.disabled).toBe(true);
    await codeComes();
    expect(said).toEqual([]);
    expect([box('name').value, box('email').value, box('phone').value, box('message').value, box('may-email').checked]).toEqual(['Asha Rao', 'asha@example.com', '+91 98765 43210', 'Do you open on Sundays?', true]);
    expect(send.disabled).toBe(false);
    act(() => pass('tok-1'));
    fireEvent.click(send);
    await waitFor(() => expect(globalThis.fetch.mock.calls.some(([url]) => String(url).endsWith('/enquiries'))).toBe(true));
    const [, init] = globalThis.fetch.mock.calls.find(([url]) => String(url).endsWith('/enquiries'));
    expect(JSON.parse(init.body)).toMatchObject({ fullName: 'Asha Rao', email: 'asha@example.com', phone: '+91 98765 43210', message: 'Do you open on Sundays?', mayEmail: true, source: box('source').value });
  });

  it('a membership’s Join pressed before the code came: its own form opens once it has, no other, and the address is clean', async () => {
    arrive();
    // What the browser does by itself when the link is pressed.
    const href = within(card('Ten classes')).getByRole('button', { name: 'Join' }).getAttribute('href');
    window.history.replaceState(null, '', `/iron-house${href}`);
    await codeComes();
    expect(said).toEqual([]);
    expect(within(card('Ten classes')).getByLabelText('Email *')).toBeTruthy();
    expect(within(card('Gold')).queryByLabelText('Email *')).toBeNull();
    expect(window.location.hash).toBe('');
    // It closes as any other does, and stays closed.
    fireEvent.click(within(card('Ten classes')).getByRole('button', { name: 'Cancel' }));
    expect(within(card('Ten classes')).queryByLabelText('Email *')).toBeNull();
  });

  it('the address is tidied only once the page has finished loading: sooner, the browser throws a visitor who pressed Join back to the top', async () => {
    // Edge scrolls to the top when a page still loading loses its place from its address; this test's browser does not
    // scroll, so what is held to here is the moment. The scrolling itself is walked in Edge (round one of this half, H1).
    Object.defineProperty(document, 'readyState', { configurable: true, get: () => 'interactive' });
    try {
      const address = `/iron-house?from=print#pg-join-${id(2)}`;
      arrive({ path: address });
      await codeComes();
      expect(said).toEqual([]);
      expect(within(card('Ten classes')).getByLabelText('Email *')).toBeTruthy();
      expect(window.location.pathname + window.location.search + window.location.hash).toBe(address);
      delete document.readyState;
      window.dispatchEvent(new Event('load'));
      await waitFor(() => expect(window.location.pathname + window.location.search + window.location.hash).toBe('/iron-house'));
      // The visit was counted at once, with the word it came with.
      expect(globalThis.fetch.mock.calls.filter(([url]) => String(url).endsWith('/visits')).map(([, init]) => JSON.parse(init.body))).toEqual([{ from: 'print' }]);
      expect(within(card('Ten classes')).getByLabelText('Email *')).toBeTruthy();
    } finally {
      delete document.readyState;
    }
  });

  it('the menu’s Join pressed early opens no form, and an address naming a membership that is not there opens none either', async () => {
    for (const hash of ['#pg-memberships', `#pg-join-${id(77)}`]) {
      arrive({ path: `/iron-house${hash}` });
      await codeComes();
      expect(said).toEqual([]);
      expect(screen.queryByTestId('join-box')).toBeNull();
      expect(window.location.hash).toBe('');
      document.body.innerHTML = '';
    }
  });

  it('once the code is there a membership’s Join is a button: a press or the space bar opens its form and leaves the address alone', async () => {
    arrive();
    await codeComes();
    fireEvent.click(within(card('Gold')).getByRole('button', { name: 'Join' }));
    expect(within(card('Gold')).getByLabelText('Email *')).toBeTruthy();
    fireEvent.keyDown(within(card('Ten classes')).getByRole('button', { name: 'Join' }), { key: ' ' });
    expect(within(card('Ten classes')).getByLabelText('Email *')).toBeTruthy();
    expect(window.location.hash).toBe('');
  });

  it('the photos come with the code, each into the place kept for it', async () => {
    arrive();
    const photos = () => [...document.querySelectorAll('.pg-photo-main img, .pg-frames img')];
    const before = photos();
    expect(before.map((img) => img.getAttribute('src').slice(0, 19))).toEqual(['data:image/svg+xml,', 'data:image/svg+xml,']);
    expect(before.every((img) => img.className === 'pg-wait')).toBe(true);
    expect(fetched).toEqual([]);
    await codeComes();
    // Asked for, the small copy offered; the place stays as it was until the photo is here.
    expect(fetched.map((one) => one.src)).toEqual([`/v1/public/gyms/iron-house/photos/${PHOTO}/small`, `/v1/public/gyms/iron-house/photos/${LOGO}`]);
    expect(fetched[0].srcset).toBe(`/v1/public/gyms/iron-house/photos/${PHOTO}/small 1200w, /v1/public/gyms/iron-house/photos/${PHOTO} 2000w`);
    expect(before[0].getAttribute('src')).toMatch(/^data:image/);
    fetched[0].here();
    expect(photos()).toEqual(before);
    expect([before[0].getAttribute('src'), before[0].getAttribute('srcset'), before[0].className]).toEqual([fetched[0].src, fetched[0].srcset, '']);
    expect(before[1].className).toBe('pg-wait');
    // One that never comes: its place says what it was, in its words.
    act(() => fetched[1].onerror());
    expect([before[1].getAttribute('src'), before[1].getAttribute('alt')]).toEqual([fetched[1].src, 'Iron House, About us photo 1 of 1']);
  });

  it('a photo further down comes as the visitor nears it, not with the top’s', async () => {
    let near = null;
    vi.stubGlobal('IntersectionObserver', class {
      constructor(tell) {
        near = tell;
      }
      observe() {}
      disconnect() {}
    });
    arrive();
    await codeComes();
    expect(said).toEqual([]);
    const asked = () => fetched.map((one) => one.src.replace(/^.*photos\//, ''));
    expect(asked()).toEqual([`${PHOTO}/small`]);
    act(() => near([{ isIntersecting: false }]));
    expect(asked()).toEqual([`${PHOTO}/small`]);
    act(() => near([{ isIntersecting: true }]));
    expect(asked()).toEqual([`${PHOTO}/small`, LOGO]);
  });

  it('no date turns round under the reader: days stay as the business’s country writes them, in the payment box too', async () => {
    // A day carries its year only when it is not this one, so today is fixed (the clock alone; the timers are real).
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00Z') });
    for (const [country, words] of [['IN', '31 January'], ['US', 'January 31'], ['GB', '31 January']]) {
      arrive({ page: { ...PAGE, country } });
      const ends = () => document.querySelector('.pg-offer-ends').textContent;
      const before = ends();
      expect(before).toContain(words);
      await codeComes();
      expect(said).toEqual([]);
      expect(ends()).toBe(before);
      // The very code the page runs, and what the payment box writes its days with.
      const { dueToday } = await import('./pages/websiteJoinView');
      const due = dueToday({ currency: 'USD', firstPayment: { part: true, covers: { from: '2027-01-18', to: '2027-01-31' }, joiningFeeMinor: 0, amountMinor: 3000 } }, country);
      expect(due.detail).toContain(words);
      document.body.innerHTML = '';
    }
  });

  it('a page drawn yesterday, a tab opened again say, tells today’s hours once the code has come', async () => {
    // Each day opens a minute later than the one before: Monday at 6:01, Sunday at 6:07.
    const week = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, sessions: [{ opensMinute: 360 + weekday, closesMinute: 1320 }] }));
    const opens = (at) => `Open today 6:0${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/London' }).format(at)) + 1} AM`;
    const now = new Date();
    const yesterday = new Date(now.getTime() - 86_400_000);
    arrive({ page: { ...PAGE, hours: { ...PAGE.hours, week } }, drawn: { ...DRAWN, at: yesterday.toISOString() } });
    const said_ = () => document.querySelector('.pg-meta').textContent;
    expect(said_()).toContain(opens(yesterday));
    await codeComes();
    expect(said).toEqual([]);
    expect(said_()).toContain(opens(now));
  });

  it('New Year’s Eve: drawn while it is still the old year on the server and already the new one where the visitor is', async () => {
    // The tests' own zone is 5½ hours ahead: 1 January there.
    const at = '2026-12-31T20:00:00.000Z';
    expect([new Date(at).getUTCFullYear(), new Date(at).getFullYear()]).toEqual([2026, 2027]);
    arrive({ drawn: { ...DRAWN, at } });
    expect(root().textContent).toContain('© 2026 Iron House');
    await codeComes();
    expect(said).toEqual([]);
  });

  it('back from paying on Square’s page, the form alone, and a website nobody sees are taken over the same way', async () => {
    arrive({ path: '/iron-house?paid=6f1c1c8e-6f0a-4f3a-9a52-2a4a6d8f0009' });
    await codeComes();
    expect(said).toEqual([]);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    document.body.innerHTML = '';

    arrive({ path: '/iron-house?embed=1', drawn: { ...DRAWN, embedded: true } });
    await codeComes();
    expect(said).toEqual([]);
    expect(screen.getByRole('heading', { level: 1, name: 'Get in touch with Iron House' })).toBeTruthy();
    document.body.innerHTML = '';

    arrive({ page: null });
    await codeComes();
    expect(said).toEqual([]);
    expect(root().textContent).toMatch(/This page isn.t available\./);
  });

  it('drawn for another address than this one (the form alone, or not): drawn afresh, never taken over', async () => {
    arrive({ path: '/iron-house', drawn: { ...DRAWN, embedded: true } });
    await codeComes();
    expect(said).toEqual([]);
    expect(screen.getByRole('heading', { level: 1, name: 'Strength for everyone' })).toBeTruthy();
    // Nothing waits on a page drawn here: its photos are asked for at once.
    expect(document.querySelector('.pg-wait')).toBeNull();
  });
});
