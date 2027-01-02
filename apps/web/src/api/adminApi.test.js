// The admin page's sign-in runs out every 15 minutes, and its addresses then answer "no such address", as they answer every
// stranger, never 401: the page renews the sign-in itself and asks again (found at 14d's click-through, 2026-12-29).
import { afterEach, describe, expect, it, vi } from 'vitest';
import authApi from './authApi';
import { adminService } from './adminApi';

/** `answers(url, n)` is asked for each call, the `n`th to that url; every call is kept. */
function installAdapter(answers) {
  const calls = [];
  authApi.defaults.adapter = async (config) => {
    const n = calls.filter((c) => c.url === config.url).length + 1;
    calls.push({ method: config.method, url: config.url, body: config.data });
    const r = answers(config.url, n);
    if (r.status < 300) return { data: r.data ?? null, status: r.status, statusText: '', headers: {}, config, request: {} };
    throw Object.assign(new Error(`status ${r.status}`), { config, response: { status: r.status, data: r.data ?? {}, headers: {}, config } });
  };
  return calls;
}
const noAddress = (url) => ({ status: 404, data: { error: 'not_found', message: `Route GET:${url} not found`, requestId: 'r' } });
const REFRESH = '/v1/auth/refresh';

afterEach(() => {
  authApi.defaults.adapter = undefined;
  vi.unstubAllGlobals();
});

describe("the admin page's sign-in, run out", () => {
  it('is renewed once and the same thing asked again, a change with the same words', async () => {
    const usableUntil = '2027-01-28T18:29:59.000Z';
    const calls = installAdapter((url, n) => (url === REFRESH ? { status: 204 } : n === 1 ? noAddress(url) : { status: 200, data: { code: 'ABCDE-FGHJK', usableUntil, hasAccount: true } }));
    const body = { pressId: 'p1', email: 'raj@example.com', note: '' };
    expect((await adminService.makeSecondTrialCode(body)).code).toBe('ABCDE-FGHJK');
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual(['post /v1/admin/trial-codes/second', `post ${REFRESH}`, 'post /v1/admin/trial-codes/second']);
    expect(calls[2].body).toBe(calls[0].body);
  });

  it('is renewed for everything the page asks, whichever it is', async () => {
    const zone = 'UTC';
    const args = { makePassword: ['pw'], openDoor: ['pw'], reportDone: ['id'], takeDown: ['id'], putBack: ['id'], setTrialDay: ['id', { lastDay: '2027-01-01', seen: null }], cancelTrialCode: ['id'], peopleSummary: [{ zone }], personDays: ['id', { zone }], blockPerson: ['id', { reason: 'abuse', note: '' }], unblockPerson: ['id'], liftKeptBlock: ['a@example.com'], closeBusiness: ['id', { reason: 'fraud', note: '' }], openBusiness: ['id'], clearLook: ['id', []], day: ['2027-01-01', { zone }], makeTrialCodes: [{}], makeSecondTrialCode: [{}] };
    for (const name of Object.keys(adminService)) {
      const calls = installAdapter((url, n) => (url === REFRESH ? { status: 204 } : n === 1 ? noAddress(url) : { status: 500 }));
      await adminService[name](...(args[name] ?? [])).catch(() => undefined);
      expect({ name, asked: calls.map((c) => (c.url === REFRESH ? 'renew' : 'ask')) }).toEqual({ name, asked: ['ask', 'renew', 'ask'] });
    }
  });

  it('over for good: the page is loaded again, which asks for a new sign-in code', async () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { pathname: '/admin', reload } });
    installAdapter((url) => (url === REFRESH ? { status: 401 } : noAddress(url)));
    await expect(adminService.businesses()).rejects.toBeTruthy();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('somebody who is not the admin is told the page is not there, and it is never loaded again and again', async () => {
    const reload = vi.fn();
    vi.stubGlobal('window', { location: { pathname: '/admin', reload } });
    for (const renewed of [204, 401]) {
      const calls = installAdapter((url) => (url === REFRESH ? { status: renewed } : noAddress(url)));
      expect(await adminService.door()).toBeNull();
      expect(calls.filter((c) => c.url === REFRESH)).toHaveLength(1);
    }
    expect(reload).not.toHaveBeenCalled();
  });

  it('a business or a person that is not there is said as it is, and nothing is asked twice', async () => {
    const calls = installAdapter(() => ({ status: 404, data: { error: 'not_found', message: 'Business not found' } }));
    await expect(adminService.setTrialDay('id', { lastDay: '2027-01-01', seen: null })).rejects.toMatchObject({ response: { status: 404 } });
    expect(calls).toHaveLength(1);
  });
});
