// A moving design is let onto businesses' websites only once it has been measured and passed (ROADMAP Stage 2 item 29, Q14-b):
// `tools/website-speed.mjs --write` runs the built website in a real browser and keeps what it measured in
// `tools/website-speed.json`. GitHub's machines have no graphics card and share their processors, so the frames are measured on
// the laptop and only read here; what a design weighs is read from its files on every push (`websiteArt.test.js`).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPEED_LIMITS, passes } from '../../tools/website-speed-limits.mjs';
import { MOVING_LOOKS } from './gymPageLooks';

const kept = JSON.parse(readFileSync(new URL('../../tools/website-speed.json', import.meta.url), 'utf8'));

describe('every design that moves has been measured', () => {
  it.each(MOVING_LOOKS)('%s: smooth on an ordinary phone and on a computer, smooth or still on a weak phone, and light enough', (look) => {
    expect(kept, `run: node apps/web/tools/website-speed.mjs ${look} --write`).toHaveProperty(look);
    for (const where of ['phone', 'weak', 'computer']) expect([where, kept[look][where] !== undefined && passes(where, kept[look][where])]).toEqual([where, true]);
    if (kept[look].real !== undefined) expect(passes('real', kept[look].real)).toBe(true);
  });

  it('nothing is kept of a design there is no more', () => {
    for (const look of Object.keys(kept)) expect(MOVING_LOOKS).toContain(look);
  });
});

describe('what passes', () => {
  const GOOD = { fps: 53, late: 1, kb: 415, began: 'on', still: false, foot: 0 };
  it.each([
    ['smooth all the way', {}, [true, true, true]],
    ['a phone’s 47 is enough on a phone, not on a computer', { fps: 47 }, [true, true, false]],
    ['stutter', { fps: 38, late: 15 }, [false, false, false]],
    ['fast on the whole, and one frame in eight late', { late: 12 }, [false, false, false]],
    ['turned into its still picture: right on a weak phone alone', { fps: 30, late: 25, still: true }, [false, true, false]],
    ['too heavy for a phone', { kb: 600 }, [false, false, true]],
    // Each of these measured nothing, and would look perfect.
    ['a page that never scrolled', { fps: 60, late: 0, foot: 12040 }, [false, false, false]],
    ['a page that never began to move', { fps: 60, late: 0, began: 'off', still: true }, [false, false, false]],
    ['a page whose drawings never came', { kb: 0 }, [false, false, false]],
    ['nothing at all', { fps: undefined, late: undefined, kb: undefined, foot: undefined }, [false, false, false]],
  ])('%s', (_, change, want) => {
    expect(['phone', 'weak', 'computer'].map((where) => passes(where, { ...GOOD, ...change }))).toEqual(want);
  });

  it('a real phone is held to an ordinary one’s line', () => {
    expect([SPEED_LIMITS.real.fps, SPEED_LIMITS.real.late, SPEED_LIMITS.real.kb]).toEqual([SPEED_LIMITS.phone.fps, SPEED_LIMITS.phone.late, SPEED_LIMITS.phone.kb]);
  });
});
