// The bell's note (ROADMAP 32a-ii; Kd, 2027-01-02). What must never happen: it nags, saying the same thing on every page,
// or it says something of another business.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { NOTE_AFTER_MS, NOTE_FOLDS_MS, NOTE_STAYS_MS, noteOf, useBellNote } from './useBellNote';

const line = (key, title, over = {}) => ({ key, title, note: null, tone: 'warn', button: 'View', to: `/${key}`, count: 1, money: null, ...over });
const HOURS = line('staff-hours', "3 people's hours to approve", { note: 'Mon 21 to Sun 27 Dec' });
const FAILED = line('failed-payments', '2 failed card payments', { tone: 'bad' });
const RISK = line('at-risk', '4 members at risk');

const pass = (ms) => act(() => void vi.advanceTimersByTime(ms));
let hidden = false;
const draw = (lines, { gym = 'g1', user = 'u1', ready = true } = {}) =>
  renderHook((p) => useBellNote(p.lines, p.gym, p.user, p.ready), { initialProps: { lines, gym, user, ready } });
const said = (hook) => hook.result.current.note?.title ?? null;
/** A page opened now, and what its bell says once it has settled. */
const opened = (lines, who) => {
  const hook = draw(lines, who);
  pass(NOTE_AFTER_MS);
  return hook;
};

beforeEach(() => {
  vi.useFakeTimers();
  window.sessionStorage.clear();
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('what it says', () => {
  it.each([
    ['one new thing: its own words, button and place', [FAILED, HOURS], ['staff-hours'], { title: HOURS.title, note: HOURS.note, tone: 'warn', button: 'View', to: '/staff-hours' }],
    ['several: how many, the most urgent named, and the list', [FAILED, HOURS, RISK], ['staff-hours', 'failed-payments', 'at-risk'], { title: '3 items need attention', note: '2 failed card payments, and 2 more', tone: 'bad', button: 'View', to: null }],
    ['a thing dealt with meanwhile: nothing', [FAILED], ['staff-hours'], null],
  ])('%s', (_, lines, keys, note) => {
    expect(noteOf(lines, keys)).toEqual(note);
  });
});

describe('when it says it', () => {
  it('slides out once the page has settled, stays eight seconds, and folds back in', () => {
    const hook = draw([HOURS]);
    expect(said(hook)).toBeNull();
    pass(NOTE_AFTER_MS);
    expect(said(hook)).toBe(HOURS.title);
    pass(NOTE_STAYS_MS - 1);
    expect(hook.result.current.folding).toBe(false);
    pass(1);
    expect([said(hook), hook.result.current.folding]).toEqual([HOURS.title, true]);
    pass(NOTE_FOLDS_MS);
    expect([said(hook), hook.result.current.folding]).toEqual([null, false]);
  });

  it('the bell opened before the note came out: its list was read, so the note never comes, here or on the next page', () => {
    const hook = draw([HOURS]);
    pass(NOTE_AFTER_MS - 1);
    act(() => hook.result.current.drop());
    pass(NOTE_AFTER_MS * 3);
    expect(said(hook)).toBeNull();
    hook.unmount();
    expect(said(opened([HOURS]))).toBeNull();
    // Something else that comes later is still said.
    expect(said(opened([HOURS, FAILED]))).toBe(FAILED.title);
  });

  it('says a thing once a visit: not on the next page, not when its number changes; and again after it was dealt with', () => {
    opened([HOURS]).unmount();
    const next = opened([HOURS]);
    expect(said(next)).toBeNull();
    next.rerender({ lines: [{ ...HOURS, title: "4 people's hours to approve" }], gym: 'g1', user: 'u1', ready: true });
    pass(NOTE_AFTER_MS);
    expect(said(next)).toBeNull();
    next.rerender({ lines: [], gym: 'g1', user: 'u1', ready: true });
    next.rerender({ lines: [HOURS], gym: 'g1', user: 'u1', ready: true });
    pass(NOTE_AFTER_MS);
    expect(said(next)).toBe(HOURS.title);
  });

  it('something new beside what was said is said alone', () => {
    const hook = opened([HOURS]);
    pass(NOTE_STAYS_MS + NOTE_FOLDS_MS);
    hook.rerender({ lines: [FAILED, HOURS], gym: 'g1', user: 'u1', ready: true });
    pass(NOTE_AFTER_MS);
    expect(said(hook)).toBe(FAILED.title);
  });

  it('each business and each person is told for themselves, and nothing is said before the answer', () => {
    const hook = opened([HOURS]);
    // Another business chosen while the note is out: the first one's note is not drawn over it.
    hook.rerender({ lines: [], gym: 'g2', user: 'u1', ready: false });
    expect(said(hook)).toBeNull();
    pass(NOTE_AFTER_MS);
    hook.rerender({ lines: [HOURS], gym: 'g2', user: 'u1', ready: true });
    expect(said(hook)).toBeNull();
    pass(NOTE_AFTER_MS);
    expect(said(hook)).toBe(HOURS.title);
    hook.unmount();
    expect(said(opened([HOURS], { gym: 'g1' }))).toBeNull();
    expect(said(opened([HOURS], { gym: 'g1', user: 'u2' }))).toBe(HOURS.title);
  });

  it('waits while somebody is reading it, and for somebody in another tab to come back', () => {
    const hook = opened([HOURS]);
    act(() => hook.result.current.hold(true));
    pass(NOTE_STAYS_MS * 3);
    expect([said(hook), hook.result.current.folding]).toEqual([HOURS.title, false]);
    hidden = true;
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    act(() => hook.result.current.hold(false));
    pass(NOTE_STAYS_MS * 3);
    expect(hook.result.current.folding).toBe(false);
    hidden = false;
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    pass(NOTE_STAYS_MS);
    expect(hook.result.current.folding).toBe(true);
  });

  it('a browser that keeps nothing is still told once, by the page itself', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('refused');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });
    const hook = opened([HOURS], { gym: 'g-none' });
    expect(said(hook)).toBe(HOURS.title);
    hook.unmount();
    expect(said(opened([HOURS], { gym: 'g-none' }))).toBeNull();
  });

  it('goes at once when the bell is opened, and with what it was about', () => {
    const hook = opened([HOURS]);
    act(() => hook.result.current.drop());
    expect(said(hook)).toBeNull();
    const other = opened([RISK], { gym: 'g3' });
    other.rerender({ lines: [], gym: 'g3', user: 'u1', ready: true });
    expect(said(other)).toBeNull();
  });
});
