// A business's website as a visitor's browser starts it (`websiteMain.jsx`), from the page the server sent (ROADMAP Stage 2
// item 29, Q14-a).
//
// THE WORST THING: words a business typed running as code on a visitor's phone, on the page where they pay; or another
// business's page drawn at this one's address. So the page here is the server's own block with an attack in it, and what is
// checked is what the browser made of it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import { WEBSITE_PAGE_DATA_ID } from '@app/shared';

const ATTACK = '"></script><script>window.ran = 1</script><img src=x onerror="window.ran = 2">';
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

/** Every address asked for, but the visit's own count. */
const asked = () => globalThis.fetch.mock.calls.map(([url]) => String(url)).filter((url) => !url.endsWith('/visits'));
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
  delete window.ran;
  window.turnstile = { render: () => 'widget-1', reset: () => {}, remove: () => {} };
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(answer(200, { page: { ...PAGE, name: 'Asked For' } }))));
});
afterEach(() => {
  document.body.innerHTML = '';
  delete window.turnstile;
  vi.unstubAllGlobals();
});

describe('a website opened from the page the server sent', () => {
  it('the worst thing: a business’s words are words on the page, never code, and nothing is asked for a second time', async () => {
    await open(block({ slug: 'iron-house', page: PAGE }));
    expect(screen.getByRole('heading', { level: 1, name: 'Iron House' })).toBeTruthy();
    expect(screen.getByText(ATTACK)).toBeTruthy();
    expect(window.ran).toBeUndefined();
    expect(document.querySelector('#root script, #root img')).toBeNull();
    expect(asked()).toEqual([]);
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
