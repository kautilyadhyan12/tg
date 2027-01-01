// Where a signed-in person lands, and the poster code an older visit may have left.
//
// Runs under NODE (no `sessionStorage`), which is deliberate: every helper takes
// its store as an argument, so the fakes below exercise the real branches
// without dragging the module into jsdom. The "no store at all" case is not a
// fixture here — it is the environment these tests run in.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import {
  CONSOLE_HOME,
  JUST_SIGNED_IN,
  afterSignIn,
  businessToOpen,
  forgetJoinCode,
  hasJustSignedIn,
  readJoinCode,
  rememberJoinCode,
  rememberReturn,
} from './landingRoute';

const read = (name) => readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8');

/** A stand-in for `sessionStorage`: same three methods, string values only. */
const fakeStore = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    size: () => map.size,
  };
};

/** A browser in private mode: the property is there and every use throws. */
const throwingStore = () => ({
  getItem: () => {
    throw new Error('storage denied');
  },
  setItem: () => {
    throw new Error('storage denied');
  },
  removeItem: () => {
    throw new Error('storage denied');
  },
});

// ── Where a person lands ────────────────────────────────────────────────────

describe('afterSignIn: the console, always (Kd, 2026-12-07: members use the phone app)', () => {
  const NOW = 1_800_000_000_000;

  it('is the console front page when no business page was asked for', () => {
    expect(CONSOLE_HOME).toBe('/console');
    expect(afterSignIn(fakeStore(), NOW)).toBe('/console');
  });

  it('is the business page that was being opened when sign-in was asked for (19b-ii)', () => {
    const store = fakeStore();
    rememberReturn('/console/iron-house/members?view=staff', store, NOW);
    expect(afterSignIn(store, NOW + 1000)).toBe('/console/iron-house/members?view=staff');
  });

  it('never a member page, whatever an older visit left in this browser', () => {
    // The old door's key and a member page kept by hand are both ignored.
    const store = fakeStore({
      aihg_login_door: 'member',
      'aihg.signInReturn': JSON.stringify({ path: '/dashboard', at: NOW }),
    });
    expect(afterSignIn(store, NOW)).toBe('/console');
    rememberReturn('/settings', store, NOW);
    expect(afterSignIn(store, NOW)).toBe('/console');
  });

  it('is the console with no usable storage at all', () => {
    expect(afterSignIn()).toBe('/console');
    expect(afterSignIn(throwingStore(), NOW)).toBe('/console');
  });

  it('is what every step of signing in asks: the form, the page guard and Google\'s landing', () => {
    for (const file of ['./Login.jsx', './googleSuccessRoute.js', '../components/common/ProtectedRoute.jsx']) {
      expect(read(file), file).toMatch(/afterSignIn\(/);
      expect(read(file), file).not.toMatch(/['"`]\/(dashboard|onboarding)['"`]/);
    }
  });

  // Without the mark the console's front page cannot tell signing in from "Your businesses" pressed in the console.
  it('goes on with the mark of having just signed in, from every step of signing in', () => {
    for (const file of ['./Login.jsx', './GoogleAuthSuccess.jsx', '../components/common/ProtectedRoute.jsx']) {
      expect(read(file), file).toMatch(/state[:=]\s*\{?\s*JUST_SIGNED_IN/);
    }
    expect(hasJustSignedIn({ state: JUST_SIGNED_IN })).toBe(true);
    for (const other of [undefined, null, {}, { state: null }, { state: {} }, { state: { justSignedIn: 'yes' } }]) {
      expect(hasJustSignedIn(other)).toBe(false);
    }
  });

  // Join codes are switched off (ROADMAP 3c; spec Part 3 §10.6): a code an older visit left in this
  // browser steers nobody anywhere.
  it('is not handed the kept poster code by any step of signing in', () => {
    for (const file of ['./Login.jsx', './googleSuccessRoute.js', '../components/common/ProtectedRoute.jsx']) {
      expect(read(file), file).not.toMatch(/readJoinCode|joinPageFor|rememberJoinCode/);
    }
  });
});

describe('businessToOpen: only the one business they have, with nothing else to decide (33g)', () => {
  const iron = { slug: 'iron-house' };
  const lotus = { slug: 'lotus-yoga' };
  const waiting = { state: 'pending' };
  const declined = { state: 'declined' };
  it.each([
    ['one', [iron], [], iron],
    ['one, an invitation declined', [iron], [declined], iron],
    ['one, an invitation waiting', [iron], [waiting], null],
    ['one, one declined and one waiting', [iron], [declined, waiting], null],
    ['one, an invitation in a state this page does not know', [iron], [{}], null],
    ['two', [iron, lotus], [], null],
    ['two, an invitation declined', [iron, lotus], [declined], null],
    ['none', [], [], null],
    ['none, an invitation waiting', [], [waiting], null],
  ])('%s', (_who, orgs, invitations, opens) => {
    expect(businessToOpen(orgs, invitations)).toBe(opens);
  });
});

describe('the poster code survives the trip through sign-in', () => {
  it('keeps a code in capitals and reads it back', () => {
    const store = fakeStore();
    expect(rememberJoinCode(' k7q-m2x ', store)).toBe(true);
    expect(readJoinCode(store)).toBe('K7QM2X');
  });

  it('lets a newer poster replace an older one', () => {
    const store = fakeStore();
    rememberJoinCode('AAAAAA', store);
    rememberJoinCode('K7QM2X', store);
    expect(readJoinCode(store)).toBe('K7QM2X');
  });

  it('keeps nothing that is not a code', () => {
    const store = fakeStore();
    for (const bad of [null, undefined, '', 'K7QM2', 'CALL US NOW', 'K7QM2I', 42]) {
      expect(rememberJoinCode(bad, store)).toBe(false);
    }
    expect(store.size()).toBe(0);
  });

  // The newest link is the one the person means. An older code left behind
  // would be named on the sign-in page and land them on it.
  it('drops an earlier code when a newer link carries no code, or none that is a code', () => {
    for (const bad of [null, undefined, '', 'not a code', 'K7QM2I']) {
      const store = fakeStore();
      rememberJoinCode('AAAAAA', store);
      expect(rememberJoinCode(bad, store)).toBe(false);
      expect(readJoinCode(store)).toBeNull();
      expect(store.size()).toBe(0);
    }
  });

  it('drops an earlier code when this browser will not store the newer one', () => {
    const store = fakeStore({ aihg_join_code: 'AAAAAA' });
    const full = { ...store, setItem: () => { throw new Error('quota'); } };
    expect(rememberJoinCode('K7QM2X', full)).toBe(false);
    expect(readJoinCode(store)).toBeNull();
  });

  it('reads a stored value that is not a code as no code', () => {
    expect(readJoinCode(fakeStore({ aihg_join_code: 'Call 555 0100' }))).toBeNull();
    expect(readJoinCode(fakeStore({ aihg_join_code: '' }))).toBeNull();
    expect(readJoinCode(fakeStore())).toBeNull();
  });

  it('forgets the code when asked', () => {
    const store = fakeStore();
    rememberJoinCode('K7QM2X', store);
    expect(forgetJoinCode(store)).toBe(true);
    expect(readJoinCode(store)).toBeNull();
  });

  it('reports rather than throws when the browser has no usable storage', () => {
    expect(readJoinCode()).toBeNull();
    expect(rememberJoinCode('K7QM2X')).toBe(false);
    expect(forgetJoinCode()).toBe(false);

    const denied = throwingStore();
    expect(rememberJoinCode('K7QM2X', denied)).toBe(false);
    expect(readJoinCode(denied)).toBeNull();
    expect(forgetJoinCode(denied)).toBe(false);
  });
});

// ── Sign-out ─────────────────────────────────────────────────────────────────
//
// A SOURCE ASSERTION, the weaker kind on purpose: `AuthContext` is drawn whole in
// `context/authSignOut.render.test.jsx`; this stops a later edit quietly dropping the line.

describe('sign-out', () => {
  it('forgets a poster code an older visit kept, so a shared browser does not hand it on', () => {
    expect(read('../context/AuthContext.jsx')).toMatch(/forgetJoinCode\(\)/);
  });
});
