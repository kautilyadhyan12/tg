// The website's own client's visit (ROADMAP Stage 2 item 29, Q4 with Q5): what actually leaves the visitor's browser.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { websiteApi } from './publicPageApi';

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
