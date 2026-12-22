// A business's website as a visitor's browser starts it (`websiteMain.jsx`), from the page the server sent (ROADMAP Stage 2
// item 29, Q14-a).
//
// THE WORST THING: words a business typed running as code on a visitor's phone, on the page where they pay; or another
// business's page drawn at this one's address. The block here is this test's own copy of what the server writes; the
// server's is held to its attacks in `apps/api/test/website.head.unit.test.ts`. What is checked here is what the page makes
// of the words once they are read: text, and no element. Nothing runs in this test's browser, attack or not, so whether one
// ran is never the check.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import { WEBSITE_PAGE_DATA_ID } from '@app/shared';
import { returnWords } from './pages/websiteJoinView';

const ATTACK = '"></script><script>alert(1)</script><img src=x onerror="alert(2)">';
const PAGE = {
  name: 'Iron House',
  city: 'Leeds',
  orgType: 'gym',
  headline: '',
  about: ATTACK,
  facilities: [],
  ownFacilities: [],
  photos: [],
  hours: { mode: 'open_24h', timezone: 'Europe/London', clockFormat: '24h', week: [], savedWeek: [], closures: [] },
  robotCheckKey: 'site-key',
  memberships: [],
};

/** As the server writes a block (`websiteHead.ts`): no "<", ">" or "&" of a business's is left in it. */
const block = (data) =>
  `<script type="application/json" id="${WEBSITE_PAGE_DATA_ID}">${JSON.stringify(data).replace(/[<>&]/g, (ch) => `\\u00${ch.charCodeAt(0).toString(16)}`)}</script>`;

/** Every address asked for, but the visit's own count; and each visit sent, as it left. */
const asked = () => globalThis.fetch.mock.calls.map(([url]) => String(url)).filter((url) => !url.endsWith('/visits'));
const visits = () => globalThis.fetch.mock.calls.filter(([url]) => String(url).endsWith('/visits')).map(([url, init]) => [String(url).replace(/^.*(?=\/v1\/)/, ''), JSON.parse(init.body)]);
const answer = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function open(inside, path = '/iron-house') {
  window.history.replaceState(null, '', path);
  document.body.innerHTML = `<div id="root"></div>${inside}`;
  vi.resetModules();
  await act(async () => {
    await import('./websiteMain.jsx');
  });
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.turnstile = { render: () => 'widget-1', reset: () => {}, remove: () => {} };
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(answer(200, { page: { ...PAGE, name: 'Asked For' } }))));
});
afterEach(() => {
  document.body.innerHTML = '';
  delete window.turnstile;
  vi.unstubAllGlobals();
});

describe('a website opened from the page the server sent', () => {
  it('the worst thing: a business’s words are words on the page, never code; nothing is asked for a second time, and the visit is counted once', async () => {
    await open(block({ slug: 'iron-house', page: PAGE }), '/iron-house?from=print');
    expect(screen.getByRole('heading', { level: 1, name: 'Iron House' })).toBeTruthy();
    expect(screen.getByText(ATTACK)).toBeTruthy();
    // In the whole document: the block itself, and no element of the business's, in it or after it.
    expect([...document.querySelectorAll('script, img')].map((el) => el.id)).toEqual([WEBSITE_PAGE_DATA_ID]);
    expect(asked()).toEqual([]);
    // Where the visit came from, sent once, and off the address bar (Q5).
    expect(visits()).toEqual([['/v1/public/gyms/iron-house/visits', { from: 'print' }]]);
    expect(window.location.search).toBe('');
  });

  it('back from paying on Square’s page: the payment is asked about, and said', async () => {
    const id = '6f1c1c8e-6f0a-4f3a-9a52-2a4a6d8f0009';
    globalThis.fetch.mockImplementation(() => Promise.resolve(answer(200, { payment: { id, state: 'paid', url: null, name: 'Gold', gymName: 'Iron House', invited: true } })));
    await open(block({ slug: 'iron-house', page: PAGE }), `/iron-house?paid=${id}`);
    const box = await screen.findByRole('dialog');
    await waitFor(() => expect(box.textContent).toContain(returnWords({ state: 'paid', name: 'Gold', gymName: 'Iron House', invited: true }).title));
    expect([...new Set(asked())].map((url) => url.replace(/^.*(?=\/v1\/)/, ''))).toEqual([`/v1/public/gyms/iron-house/join/payments/${id}`]);
  });

  it('a website nobody sees says so at once, with nothing asked', async () => {
    await open(block({ slug: 'iron-house', page: null }));
    expect(screen.getByText('This page isn’t available.', { normalizer: (text) => text.replace(/'/g, '’') })).toBeTruthy();
    expect(asked()).toEqual([]);
  });

  it('the form alone, in the business’s own website, opens from it too', async () => {
    await open(block({ slug: 'iron-house', page: PAGE }), '/iron-house?embed=1');
    expect(screen.getByRole('heading', { name: 'Get in touch with Iron House' })).toBeTruthy();
    expect(asked()).toEqual([]);
    // Inside the business's own website it is no visit to this one (Q5).
    expect(visits()).toEqual([]);
  });

  it.each([
    ['the server that writes it was away: the built page as it is', '<!--website-page-->'],
    ['it was cut short', `<script type="application/json" id="${WEBSITE_PAGE_DATA_ID}">{"slug":"iron-house","pa</script>`],
    ['it is another business’s', block({ slug: 'zen-yoga', page: { ...PAGE, name: 'Zen Yoga' } })],
  ])('with nothing to read inside, the website asks for its page, as before: %s', async (_why, inside) => {
    await open(inside);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Asked For' })).toBeTruthy());
    // Its own page's address and no other (React runs this twice while developing; the built page asks once).
    const addresses = [...new Set(asked())];
    expect(addresses).toHaveLength(1);
    expect(addresses[0]).toMatch(/\/v1\/public\/gyms\/iron-house$/);
    expect(screen.queryByText('Zen Yoga')).toBeNull();
  });

  it('a tab the visitor comes back to later still reads the page again', async () => {
    const now = vi.spyOn(Date, 'now');
    try {
      await open(block({ slug: 'iron-house', page: PAGE }));
      const opened = Date.now();
      now.mockReturnValue(opened + 61_000);
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      act(() => document.dispatchEvent(new Event('visibilitychange')));
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Asked For' })).toBeTruthy());
    } finally {
      delete document.visibilityState;
      now.mockRestore();
    }
  });
});
