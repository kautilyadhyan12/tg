// A moving design is let onto businesses' websites only once it has been measured and passed (ROADMAP Stage 2 item 29, Q14-b):
// `tools/website-speed.mjs --write` runs the built website in a real browser and keeps what it measured in
// `tools/website-speed.json`. GitHub's machines have no graphics card and share their processors, so the frames are measured on
// the laptop and only read here; what a design weighs is read from its files on every push (`websiteArt.test.js`).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPEED_LIMITS, SPEED_OWED, designFiles, designMark, passes, stillPasses } from '../../tools/website-speed-limits.mjs';
import { MOVING_LOOKS } from './gymPageLooks';

const kept = JSON.parse(readFileSync(new URL('../../tools/website-speed.json', import.meta.url), 'utf8'));

/** Every design but those Kd let in before their speed test. */
const MEASURED = MOVING_LOOKS.filter((look) => !SPEED_OWED.includes(look));

describe('every design that moves has been measured', () => {
  it('a speed test is owed only by the designs Kd let in without one, and only until they are measured: then they come off the list', () => {
    expect(['comic', 'xray', 'cutouts', 'liquid', 'pull', 'flyover', 'gallery', 'dots', 'showroom', 'drive']).toEqual(expect.arrayContaining(SPEED_OWED));
    expect(SPEED_OWED.filter((look) => !MOVING_LOOKS.includes(look))).toEqual([]);
    expect(SPEED_OWED.filter((look) => kept[look]?.mark === designMark(look)), 'measured now: take them out of SPEED_OWED').toEqual([]);
  });

  it.each(MEASURED)('%s: smooth on an ordinary phone and on a computer, smooth or still on a weak phone, and light enough', (look) => {
    expect(kept, `run: node apps/web/tools/website-speed.mjs ${look} --write`).toHaveProperty(look);
    for (const where of ['phone', 'weak', 'computer']) expect([where, kept[look][where] !== undefined && passes(where, kept[look][where])]).toEqual([where, true]);
  });

  it.each(MEASURED)('%s on a real phone: it passed, and says which design it was, since the phone is not measured at every change', (look) => {
    const { real } = kept[look];
    if (real === undefined) return;
    expect(passes('real', real)).toBe(true);
    expect(real.mark).toMatch(/^[0-9a-f]{12}$/);
  });

  it.each(MEASURED)('%s: on its still page every price and Join can be seen and pressed, on a phone and on a computer', (look) => {
    expect(stillPasses(kept[look].stillPage)).toBe(true);
  });

  it.each(MEASURED)('%s has not changed since it was measured; if it has, it is measured again (a minute): website-speed.mjs --write', (look) => {
    expect(kept[look].mark).toBe(designMark(look));
  });

  it('what counts as a change: how the designs move and are painted, in every file that does', () => {
    expect(designFiles()).toEqual(expect.arrayContaining(['websiteComic.jsx', 'websiteComicBook.js', 'websiteMotion.js', 'websiteMoving.css']));
    // Words and photos are not: a business's page is worded without measuring anything.
    expect(designFiles()).not.toContain('websiteStory.js');
    expect(designMark('comic')).not.toBe(designMark('another'));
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

  it.each([
    ['all there on both, and long prices whole', { phone: { seen: 15, of: 15 }, computer: { seen: 15, of: 15 }, prices: { seen: 16, of: 16 } }, true],
    ['one under a picture on a phone', { phone: { seen: 14, of: 15 }, computer: { seen: 15, of: 15 }, prices: { seen: 16, of: 16 } }, false],
    ['a long price cut at its end', { phone: { seen: 15, of: 15 }, computer: { seen: 15, of: 15 }, prices: { seen: 15, of: 16 } }, false],
    ['long prices never looked at', { phone: { seen: 15, of: 15 }, computer: { seen: 15, of: 15 } }, false],
    ['none found at all', { phone: { seen: 0, of: 0 }, computer: { seen: 0, of: 0 }, prices: { seen: 0, of: 0 } }, false],
    ['a phone alone', { phone: { seen: 15, of: 15 } }, false],
    ['never looked at', undefined, false],
  ])('the still page, %s', (_, got, want) => expect(stillPasses(got)).toBe(want));

  it('a real phone is held to an ordinary one’s line', () => {
    expect([SPEED_LIMITS.real.fps, SPEED_LIMITS.real.late, SPEED_LIMITS.real.kb]).toEqual([SPEED_LIMITS.phone.fps, SPEED_LIMITS.phone.late, SPEED_LIMITS.phone.kb]);
  });
});
