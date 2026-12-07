// The front desk reads the pass members show on their phone (ROADMAP 16c and 16f). The pass is the phone app's
// own code (apps/mobile/src/screens/gym/passView.ts); it is read back here the way the desk's camera reads it
// (`jsqr`, the reader the desk page uses), so a pass that is drawn but cannot be scanned fails here and not at a
// gym's front desk. Moved from the website's own pass, which left with the member pages (ROADMAP Stage 4 item 29).
import { describe, expect, it } from 'vitest';
import jsQR from 'jsqr';
import { passCells, passPath, PASS_QUIET_CELLS } from '../../../../mobile/src/screens/gym/passView.ts';

/** The cells as the picture a camera sees: black on white, `scale` pixels a cell. A
 *  `patch` is a square of cells a lamp's glare has turned white. */
function picture(cells, scale = 4, patch = null) {
  const side = (cells.length + PASS_QUIET_CELLS * 2) * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);
  cells.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (!dark) return;
      if (patch !== null && x >= patch.x && x < patch.x + patch.size && y >= patch.y && y < patch.y + patch.size) return;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const at = (((y + PASS_QUIET_CELLS) * scale + dy) * side + (x + PASS_QUIET_CELLS) * scale + dx) * 4;
          pixels[at] = 0;
          pixels[at + 1] = 0;
          pixels[at + 2] = 0;
        }
      }
    });
  });
  return { pixels, side };
}

const read = (cells, patch = null) => {
  const { pixels, side } = picture(cells, 4, patch);
  return jsQR(pixels, side, side)?.data ?? null;
};

// Passes made by the server's own `makePass` (apps/api, 2026-10-03) for random people
// and a throwaway key, not by this file.
const REAL_PASSES = [
  'AHGPLG763ESHTVB2ZAG44DJVO6OZTIBY55AU7C4WIZRMWOB6SNIWULCDANFKYI',
  'AHGPRB32WCZWQNH5DPF72VQT4RBYDABY55AVGD2T7324JFIASG2F7CA45QCLBQ',
  'AHGPLIQVH3B3TFBQRGYIT4QBSLEYBABY55AWLYH5DPJHU5IYRWH74YHME353JM',
];

/** Every letter a pass can hold (base32: A–Z and 2–7), so no character goes undrawn. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const madeUp = (shift) =>
  `AHGP${Array.from({ length: 58 }, (_, i) => ALPHABET[(i * 7 + shift) % ALPHABET.length]).join('')}`;

describe('the desk reads the pass the phone shows', () => {
  it.each(REAL_PASSES)('a real pass from the server is read back letter for letter: %s', (pass) => {
    expect(pass).toHaveLength(62);
    const cells = passCells(pass);
    expect(cells).not.toBeNull();
    expect(read(cells)).toBe(pass);
  });

  it.each([0, 1, 5, 13, 31])('a pass using every letter is read back (shift %i)', (shift) => {
    const pass = madeUp(shift);
    expect(read(passCells(pass))).toBe(pass);
  });

  it('two passes one letter apart are two different codes, and each reads as itself', () => {
    const a = madeUp(0);
    const b = `${a.slice(0, 61)}${a.endsWith('A') ? 'B' : 'A'}`;
    expect(passPath(passCells(a))).not.toBe(passPath(passCells(b)));
    expect(read(passCells(b))).toBe(b);
  });

  it('is square, and small enough for a cheap scanner to read off a phone', () => {
    const cells = passCells(madeUp(3));
    expect(cells.every((row) => row.length === cells.length)).toBe(true);
    // 62 letters fit a version-4 code (33 cells a side) at this error correction.
    expect(cells.length).toBeLessThanOrEqual(37);
  });

  // ROADMAP 16f: a lamp on the phone's glass turns part of the code white. The pass is
  // drawn so a quarter of it may be lost; the pass before 16f read in fewer than 5 of these.
  it('still reads with a patch of glare 11 cells wide on it', () => {
    const SIZE = 11;
    const spots = [9, 12, 15, 18].flatMap((x) => [9, 12, 15, 18].map((y) => ({ x, y, size: SIZE })));
    const reads = REAL_PASSES.flatMap((pass) => spots.map((patch) => read(passCells(pass), patch) === pass)).filter(Boolean).length;
    expect(reads).toBeGreaterThan(30);
  });

  it('a patch of glare never turns one pass into another: it reads as itself or not at all', () => {
    for (const pass of REAL_PASSES) {
      for (const size of [8, 11, 13, 16]) {
        const got = read(passCells(pass), { x: 10, y: 14, size });
        expect([pass, null]).toContain(got);
      }
    }
  });
});
