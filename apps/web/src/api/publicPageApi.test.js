// The website's own client's visit (ROADMAP Stage 2 item 29, Q4 with Q5): what actually leaves the visitor's browser.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { WEBSITE_PAGE_DATA_ID } from '@app/shared';
import { websiteApi, writtenPage } from './publicPageApi';

afterEach(() => vi.restoreAllMocks());

describe('a visit, as the website sends it', () => {
  it('to its own business’s address, with no cookie, kept going if the page closes, with the word it came with', () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    websiteApi('https://api.example').visit('iron-house', 'print');
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api.example/v1/public/gyms/iron-house/visits');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', keepalive: true, headers: { 'content-type': 'application/json' } });
    expect(JSON.parse(init.body)).toEqual({ from: 'print' });
  });

  it('with no word, an empty body; an address with odd letters is sent as one address; a failure is never thrown at the page', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const site = websiteApi('');
    expect(() => site.visit('iron-house', null)).not.toThrow();
    site.visit('a/b?c', 'post');
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({});
    expect(fetch.mock.calls[1][0]).toBe('/v1/public/gyms/a%2Fb%3Fc/visits');
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

describe('the page’s data inside the page (Q14-a)', () => {
  const PAGE = {
    name: 'Iron House',
    city: 'Leeds',
    orgType: 'gym',
    about: '',
    facilities: [],
    ownFacilities: [],
    photos: [],
    hours: { mode: 'open_24h', timezone: 'Europe/London', week: [], closures: [] },
    robotCheckKey: 'k',
  };
  /** A page holding `text` in the block the server writes, or no block. */
  const holding = (text) => ({ getElementById: (id) => (id === WEBSITE_PAGE_DATA_ID && text !== null ? { textContent: text } : null) });

  it('is read for this business’s own address, a page nobody sees as null', () => {
    expect(writtenPage('iron-house', holding(JSON.stringify({ slug: 'iron-house', page: PAGE }))).page).toMatchObject({ name: 'Iron House', city: 'Leeds' });
    expect(writtenPage('iron-house', holding('{"slug":"iron-house","page":null}'))).toEqual({ page: null, drawn: null });
    const drawn = { at: '2026-12-22T10:00:00.000Z', locale: 'en-GB', embedded: false };
    expect(writtenPage('iron-house', holding(JSON.stringify({ slug: 'iron-house', page: null, drawn })))).toEqual({ page: null, drawn });
  });

  it.each([
    ['no block: the server that writes it was away, or older than the page', null],
    ['an empty block', ''],
    ['a block cut short', '{"slug":"iron-house","page":{"name":"Iro'],
    ['another business’s', JSON.stringify({ slug: 'zen-yoga', page: { ...PAGE, name: 'Zen Yoga' } })],
    ['another business’s that is off', '{"slug":"zen-yoga","page":null}'],
    ['a page without its name', JSON.stringify({ slug: 'iron-house', page: { ...PAGE, name: undefined } })],
    ['words, not a page', '"iron-house"'],
  ])('is not used, so the website asks for it: %s', (_why, text) => {
    expect(writtenPage('iron-house', holding(text))).toBeNull();
  });

  it('the built page keeps the places the server writes into, each once', () => {
    const html = readFileSync(new URL('../../gym.html', import.meta.url), 'utf8');
    for (const place of ['<!--website-head-->', '<!--website-page-->', '<div id="root"><!--website-drawn--></div>']) expect(html.split(place), place).toHaveLength(2);
    expect(html.indexOf('<!--website-page-->')).toBeGreaterThan(html.indexOf('<div id="root">'));
  });
});
