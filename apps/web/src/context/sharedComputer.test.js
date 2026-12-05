// The shared computer's clock and what the computer keeps (Kd, 2026-12-04). The minutes are written here as literal
// time, never read from SHARED_COMPUTER_RULES, so a change to the rule turns these red.
import { describe, expect, it } from 'vitest';
import {
  SIGNED_OUT_UNUSED,
  forgetSignedOutUnused,
  forgetUse,
  heardFromAnotherTab,
  lastReport,
  lastUse,
  lockLine,
  lockPhase,
  markOpenedAs,
  markSignedIn,
  markSignedOut,
  noteReport,
  noteSignedOutUnused,
  noteUse,
  readSharedTick,
  readSignedOutUnused,
  rememberSharedTick,
  reportDue,
} from './sharedComputer';

const MIN = 60_000;
const used = 1_800_000_000_000;

function memoryStore() {
  const kept = new Map();
  return {
    getItem: (k) => (kept.has(k) ? kept.get(k) : null),
    setItem: (k, v) => kept.set(k, String(v)),
    removeItem: (k) => kept.delete(k),
  };
}
const refusingStore = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

describe('where the 30 minutes stand', () => {
  it.each([
    ['just used', 0, { phase: 'in_use', secondsLeft: null }],
    ['28 minutes 59 seconds', 28 * MIN + 59_000, { phase: 'in_use', secondsLeft: null }],
    ['29 minutes: the box, a minute left', 29 * MIN, { phase: 'warn', secondsLeft: 60 }],
    ['29 minutes 30 seconds', 29 * MIN + 30_000, { phase: 'warn', secondsLeft: 30 }],
    ['29 minutes 59.001 seconds: one second left', 29 * MIN + 59_001, { phase: 'warn', secondsLeft: 1 }],
    ['30 minutes: signed out', 30 * MIN, { phase: 'out', secondsLeft: 0 }],
    ['hours later (a computer woken from sleep)', 300 * MIN, { phase: 'out', secondsLeft: 0 }],
    ['a clock set back: used "in the future" counts as used now', -5 * MIN, { phase: 'in_use', secondsLeft: null }],
  ])('%s', (_label, since, expected) => {
    expect(lockPhase(used + since, used)).toEqual(expected);
  });
});

describe('telling the server somebody is using it', () => {
  it('once they used it since it was last told, and a minute has passed', () => {
    expect(reportDue(used + MIN, used + 30_000, used)).toBe(true);
  });
  it('never twice inside the minute, however much they use it', () => {
    expect(reportDue(used + MIN - 1, used + 50_000, used)).toBe(false);
  });
  it('never when nobody used it since it was last told', () => {
    expect(reportDue(used + 10 * MIN, used, used)).toBe(false);
  });
});

describe('every tab of the browser shares the last use', () => {
  it('takes the later of this tab and the others', () => {
    const store = memoryStore();
    expect(lastUse(used, store)).toBe(used);
    noteUse(used + 5 * MIN, store);
    expect(lastUse(used, store)).toBe(used + 5 * MIN);
    expect(lastUse(used + 9 * MIN, store)).toBe(used + 9 * MIN);
    noteReport(used + 2 * MIN, store);
    expect(lastReport(0, store)).toBe(used + 2 * MIN);
  });
  it('a sign-in or sign-out forgets the last person’s times', () => {
    const store = memoryStore();
    noteUse(used + 5 * MIN, store);
    noteReport(used + 5 * MIN, store);
    forgetUse(store);
    expect(lastUse(used, store)).toBe(used);
    expect(lastReport(0, store)).toBe(0);
  });
  it('ignores what is not a time', () => {
    const store = memoryStore();
    store.setItem('aihg.sharedComputer.lastUse', 'soon');
    expect(lastUse(used, store)).toBe(used);
  });
  it('a browser that keeps nothing still has its own tab’s clock', () => {
    noteUse(used + 5 * MIN, refusingStore);
    expect(lastUse(used, refusingStore)).toBe(used);
    expect(lastUse(used, null)).toBe(used);
  });
});

describe('the tick, kept on this computer', () => {
  it('starts unticked, and keeps what the last person left', () => {
    const store = memoryStore();
    expect(readSharedTick(store)).toBe(false);
    rememberSharedTick(true, store);
    expect(readSharedTick(store)).toBe(true);
    rememberSharedTick(false, store);
    expect(readSharedTick(store)).toBe(false);
  });
  it('a browser that keeps nothing starts unticked, and never throws', () => {
    expect(() => rememberSharedTick(true, refusingStore)).not.toThrow();
    expect(readSharedTick(refusingStore)).toBe(false);
    expect(readSharedTick(null)).toBe(false);
  });
});

describe('why the sign-in page opened', () => {
  it('kept until the sign-in page has said it', () => {
    const tab = memoryStore();
    expect(readSignedOutUnused(tab)).toBe(false);
    noteSignedOutUnused(tab);
    expect(readSignedOutUnused(tab)).toBe(true);
    forgetSignedOutUnused(tab);
    expect(readSignedOutUnused(tab)).toBe(false);
  });
  it('a browser that keeps nothing says nothing, and never throws', () => {
    expect(() => noteSignedOutUnused(refusingStore)).not.toThrow();
    expect(readSignedOutUnused(refusingStore)).toBe(false);
    expect(readSignedOutUnused(null)).toBe(false);
  });
});

describe('a sign-in or sign-out in another tab of the browser', () => {
  const KEY = 'aihg.signIn';
  const mark = (m) => JSON.stringify(m);
  it.each([
    ['signed out there, this tab shows somebody', KEY, mark({ who: null, unused: false, at: 1 }), 'u1', { signedOut: true, unused: false }],
    ['the 30 minutes ran out there', KEY, mark({ who: null, unused: true, at: 1 }), 'u1', { signedOut: true, unused: true }],
    ['somebody else signed in there', KEY, mark({ who: 'u2', unused: false, at: 1 }), 'u1', { signedOut: false, unused: false }],
    ['somebody signed in there, this tab on the sign-in page', KEY, mark({ who: 'u2', unused: false, at: 1 }), null, { signedOut: false, unused: false }],
    ['a reason never rides on a sign-in', KEY, mark({ who: 'u2', unused: true, at: 1 }), 'u1', { signedOut: false, unused: false }],
    ['the same person signed in again there', KEY, mark({ who: 'u1', unused: false, at: 2 }), 'u1', null],
    ['signed out there, nobody here either', KEY, mark({ who: null, unused: true, at: 2 }), null, null],
    ['another key of the store', 'aihg.sharedComputer.lastUse', mark({ who: null }), 'u1', null],
    ['the mark cleared', KEY, null, 'u1', null],
    ['not a mark', KEY, 'soon', 'u1', null],
    ['a mark of another shape', KEY, mark({ who: 7 }), 'u1', null],
    ['a mark that is no object', KEY, mark('u2'), 'u1', null],
  ])('%s', (_label, key, raw, shownId, expected) => {
    expect(heardFromAnotherTab(key, raw, shownId)).toEqual(expected);
  });
  it.each([
    ['the browser already names this person: nothing new', JSON.stringify({ who: 'u1', unused: false, at: 7 }), 7],
    ['the browser names nobody', JSON.stringify({ who: null, unused: false, at: 7 }), 9],
    ['the browser names somebody else', JSON.stringify({ who: 'u2', unused: false, at: 7 }), 9],
    ['no mark yet', null, 9],
    ['not a mark', 'soon', 9],
  ])('a page opened as u1, %s', (_label, before, at) => {
    const store = memoryStore();
    if (before !== null) store.setItem(KEY, before);
    markOpenedAs('u1', store, 9);
    expect(JSON.parse(store.getItem(KEY))).toMatchObject({ who: 'u1', at });
  });
  it('a page opened in a browser that keeps nothing does not fail', () => {
    expect(() => markOpenedAs('u1', refusingStore)).not.toThrow();
  });
  it('what this tab writes, the others read', () => {
    const store = memoryStore();
    markSignedIn('u2', store, 5);
    expect(heardFromAnotherTab(KEY, store.getItem(KEY), 'u1')).toEqual({ signedOut: false, unused: false });
    markSignedOut(true, store, 6);
    expect(heardFromAnotherTab(KEY, store.getItem(KEY), 'u2')).toEqual({ signedOut: true, unused: true });
    expect(() => markSignedOut(false, refusingStore)).not.toThrow();
  });
});

describe('the words', () => {
  it('the box counts down in whole seconds', () => {
    expect(lockLine(60)).toBe('This is a shared computer. KWAZO signs you out in 60 seconds.');
    expect(lockLine(1)).toBe('This is a shared computer. KWAZO signs you out in 1 second.');
  });
  it('the sign-in page says why', () => {
    expect(SIGNED_OUT_UNUSED).toBe('You were signed out because nobody used KWAZO for 30 minutes.');
  });
});
