import { describe, expect, it } from 'vitest';
import { LOOK_KEY, LOOKS, consoleLook, readLook, writeLook } from './consoleLook';

describe('the look a console page is drawn in', () => {
  // Every choice on a device set to dark and to light, in the build people use.
  it.each([
    ['light', false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    ['dark', true, 'dark'],
    ['auto', false, 'dark'],
    ['auto', true, 'light'],
    // Nobody has chosen, or the choice is not one the app knows: Dark, as it always was, whatever the device says.
    [null, true, 'dark'],
    [undefined, true, 'dark'],
    ['blue', true, 'dark'],
  ])('%s on a device set to light: %s is drawn %s', (choice, deviceIsLight, look) => {
    expect(consoleLook(choice, deviceIsLight, '', false)).toBe(look);
  });

  it('an address with ?look= changes nothing in the build people use, and draws that look on a local copy', () => {
    expect(consoleLook('dark', false, '?look=light', false)).toBe('dark');
    expect(consoleLook('light', false, '?look=dark', false)).toBe('light');
    expect(consoleLook('dark', false, '?look=light', true)).toBe('light');
    expect(consoleLook('light', false, '?look=dark&x=1', true)).toBe('dark');
    expect(consoleLook('light', false, '?look=pink', true)).toBe('light');
  });
});

describe('the choice is kept on this device', () => {
  const store = (kept = {}) => ({ kept, getItem: (k) => kept[k] ?? null, setItem: (k, v) => (kept[k] = v) });

  it('what was chosen is read back, each of the three', () => {
    for (const { key } of LOOKS) {
      const s = store();
      writeLook(s, key);
      expect(s.kept).toEqual({ [LOOK_KEY]: key });
      expect(readLook(s)).toBe(key);
    }
  });

  it('nothing kept, something unknown kept, no store, or a store that refuses: no choice, and no error', () => {
    expect(readLook(store())).toBeNull();
    expect(readLook(store({ [LOOK_KEY]: 'pink' }))).toBeNull();
    expect(readLook(null)).toBeNull();
    const refuses = { getItem: () => { throw new Error('refused'); }, setItem: () => { throw new Error('refused'); } };
    expect(readLook(refuses)).toBeNull();
    expect(writeLook(refuses, 'light')).toBe(false);
    expect(writeLook(null, 'light')).toBe(false);
    expect(writeLook(store(), 'light')).toBe(true);
  });
});
