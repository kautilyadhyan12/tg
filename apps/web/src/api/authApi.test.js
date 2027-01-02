// P2.8 web repoint (Card 1) — authApi refresh-retry interceptor (v1 §6.1).
// Node env (vitest.config.js): we swap axios's adapter for a mock, so there is
// no network and no jsdom needed. redirectToLogin is window-guarded, so the
// redirect cases stub a minimal `window`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import authApi, { authService, refreshSession } from './authApi';
import { readBlockedNotice } from '../context/blockedNotice';

// Mock adapter driven by a per-url handler map. Each handler receives the axios
// config and the 1-based call count for that url, and returns { status, data }.
function installAdapter(handlers) {
  const calls = {};
  authApi.defaults.adapter = async (config) => {
    const key = Object.keys(handlers).find((k) => (config.url || '').includes(k));
    if (!key) throw new Error(`no mock handler for ${config.url}`);
    calls[key] = (calls[key] || 0) + 1;
    const r = handlers[key](config, calls[key]);
    if (r.status >= 200 && r.status < 300) {
      return { data: r.data ?? null, status: r.status, statusText: '', headers: {}, config, request: {} };
    }
    const err = new Error(`Request failed with status code ${r.status}`);
    err.config = config;
    err.response = { status: r.status, data: r.data ?? {}, headers: {}, config };
    throw err;
  };
  return calls;
}

afterEach(() => {
  authApi.defaults.adapter = undefined;
  vi.unstubAllGlobals();
});

describe('authApi refresh-retry interceptor (v1 §6.1)', () => {
  it('on 401, rotates via /v1/auth/refresh and retries the original request once', async () => {
    const calls = installAdapter({
      '/v1/auth/me': (_c, n) => (n === 1 ? { status: 401 } : { status: 200, data: { user: { id: 'u1' } } }),
      '/v1/auth/refresh': () => ({ status: 204 }),
    });
    const res = await authService.getMe();
    expect(res.status).toBe(200);
    expect(res.data.user.id).toBe('u1');
    expect(calls['/v1/auth/refresh']).toBe(1);
    expect(calls['/v1/auth/me']).toBe(2); // original + exactly one retry
  });

  it('when refresh fails, rejects the original 401 AND redirects to /login', async () => {
    vi.stubGlobal('window', { location: { pathname: '/dashboard', href: '' } });
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': () => ({ status: 401 }),
    });
    await expect(authService.getMe()).rejects.toMatchObject({ response: { status: 401 } });
    expect(window.location.href).toBe('/login');
  });

  it('does NOT redirect when already on an auth page (loop guard)', async () => {
    vi.stubGlobal('window', { location: { pathname: '/login', href: '' } });
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': () => ({ status: 401 }),
    });
    await expect(authService.getMe()).rejects.toMatchObject({ response: { status: 401 } });
    expect(window.location.href).toBe(''); // unchanged
  });

  it('does NOT send a signed-out person away from the invitation email\'s link, which tells them how to sign in', async () => {
    vi.stubGlobal('window', { location: { pathname: '/join/iron-house', href: '' } });
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': () => ({ status: 401 }),
    });
    await expect(authService.getMe()).rejects.toMatchObject({ response: { status: 401 } });
    expect(window.location.href).toBe('');
  });

  it('does NOT send a signed-out visitor away from the admin page, which has its own sign-in (14a-i)', async () => {
    vi.stubGlobal('window', { location: { pathname: '/admin', href: '' } });
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': () => ({ status: 401 }),
    });
    await expect(authService.getMe()).rejects.toMatchObject({ response: { status: 401 } });
    expect(window.location.href).toBe('');
  });

  it("does NOT send a signed-out visitor away from a gym's own page, where they send the gym a message", async () => {
    vi.stubGlobal('window', { location: { pathname: '/gyms/iron-house', href: '' } });
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': () => ({ status: 401 }),
    });
    await expect(authService.getMe()).rejects.toMatchObject({ response: { status: 401 } });
    expect(window.location.href).toBe('');
  });

  it("does NOT send a signed-out friend away from a member's invite link (20e-ii-a)", async () => {
    vi.stubGlobal('window', { location: { pathname: '/invite/abcdefghijklmnop', href: '' } });
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': () => ({ status: 401 }),
    });
    await expect(authService.getMe()).rejects.toMatchObject({ response: { status: 401 } });
    expect(window.location.href).toBe('');
  });

  it('does NOT send a signed-out member away from the page an emailed link to sign opens (18u-ii-b)', async () => {
    vi.stubGlobal('window', { location: { pathname: '/sign-agreement', href: '' } });
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': () => ({ status: 401 }),
    });
    await expect(authService.getMe()).rejects.toMatchObject({ response: { status: 401 } });
    expect(window.location.href).toBe('');
  });

  it('does NOT send a signed-out person away from the page a new sign-in alert email opens (2026-12-06)', async () => {
    vi.stubGlobal('window', { location: { pathname: '/sign-in-alert', href: '' } });
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': () => ({ status: 401 }),
    });
    await expect(authService.getMe()).rejects.toMatchObject({ response: { status: 401 } });
    expect(window.location.href).toBe('');
  });

  it('concurrent 401s trigger a SINGLE refresh, then both retry', async () => {
    const calls = installAdapter({
      '/v1/auth/me': (_c, n) => (n <= 2 ? { status: 401 } : { status: 200, data: { ok: true } }),
      '/v1/auth/refresh': () => ({ status: 204 }),
    });
    const [a, b] = await Promise.all([authService.getMe(), authService.getMe()]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(calls['/v1/auth/refresh']).toBe(1); // one shared refresh, not two
  });

  it('a 401 from the sign-in itself is NOT retried (no refresh recursion)', async () => {
    const calls = installAdapter({
      '/v1/auth/code/verify': () => ({ status: 401, data: { error: 'wrong_code' } }),
      '/v1/auth/refresh': () => ({ status: 204 }),
    });
    await expect(authService.verifyCode('x@y.z', '000000'))
      .rejects.toMatchObject({ response: { status: 401 } });
    expect(calls['/v1/auth/refresh']).toBeUndefined(); // never attempted
  });
});

// Two console windows are two copies of this file sharing one cookie jar (18-i's review, C1).
describe('a person KWAZO has blocked (14e)', () => {
  const kept = new Map();
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v), removeItem: (k) => void kept.delete(k) };
  const words = 'Your account is blocked for spam or being a fake account.';

  // The server says it once and clears the cookies, so whoever asked first must keep it: the console's live line asks by itself.
  it.each([
    ["the live line's own renewal", () => refreshSession()],
    ['a read that met a 401', () => authService.getMe()],
  ])('the reason is kept for the sign-in page, whoever asked first: %s', async (_who, ask) => {
    kept.clear();
    vi.stubGlobal('sessionStorage', store);
    installAdapter({
      '/v1/auth/me': () => ({ status: 401 }),
      '/v1/auth/refresh': (_c, n) => ({ status: 401, data: n === 1 ? { error: 'account_blocked', message: words } : { error: 'invalid_refresh', message: 'Invalid refresh token' } }),
    });
    await expect(ask()).rejects.toMatchObject({ response: { status: 401 } });
    expect(readBlockedNotice()).toBe(words);
    // The next read finds no cookie, and does not take the words away.
    await expect(authService.getMe()).rejects.toBeTruthy();
    expect(readBlockedNotice()).toBe(words);
  });
});

describe('refreshes from two tabs of one browser', () => {
  /** The server's rule: a refresh cookie presented after it was rotated ends the whole sign-in. */
  function sessionServer() {
    const server = { jar: 'r1', current: 'r1', seq: 1, ended: false, refreshes: 0 };
    server.adapter = async (config) => {
      const presented = server.jar;
      await new Promise((r) => setTimeout(r, 20));
      if (!(config.url || '').includes('/v1/auth/refresh')) throw new Error(`no mock handler for ${config.url}`);
      server.refreshes += 1;
      if (server.ended || presented !== server.current) {
        server.ended = true;
        const err = new Error('Request failed with status code 401');
        err.config = config;
        err.response = { status: 401, data: {}, headers: {}, config };
        throw err;
      }
      server.seq += 1;
      server.current = `r${server.seq}`;
      server.jar = server.current;
      return { data: null, status: 204, statusText: '', headers: {}, config, request: {} };
    };
    return server;
  }
  function browserLocks() {
    let tail = Promise.resolve();
    return {
      request(_name, task) {
        const run = tail.then(() => task());
        tail = run.catch(() => undefined);
        return run;
      },
    };
  }
  async function twoTabs(server) {
    const tabs = [];
    for (let i = 0; i < 2; i += 1) {
      vi.resetModules();
      const tab = await import('./authApi');
      tab.default.defaults.adapter = server.adapter;
      tabs.push(tab);
    }
    return tabs;
  }

  it('take turns behind the browser lock, so the sign-in survives both', async () => {
    vi.stubGlobal('navigator', { locks: browserLocks() });
    const server = sessionServer();
    const [one, two] = await twoTabs(server);
    const results = await Promise.allSettled([one.refreshSession(), two.refreshSession()]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
    expect([server.ended, server.refreshes]).toEqual([false, 2]);
  });

  it('without the lock, two at once end the sign-in (what the lock is for)', async () => {
    vi.stubGlobal('navigator', {});
    const server = sessionServer();
    const [one, two] = await twoTabs(server);
    const results = await Promise.allSettled([one.refreshSession(), two.refreshSession()]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(server.ended).toBe(true);
  });
});
