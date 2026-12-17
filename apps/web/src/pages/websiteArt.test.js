// KWAZO's drawings on a business's website (ROADMAP Stage 2 item 29, Q13): every kind of business has its own, each style's
// set within its size limit per visit (Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`: each style "under a size limit per
// visit, tested, and no videos"; "these images and assets etc need to be compacted optimized"). The drawings are made by
// `apps/web/tools/website-art.mjs`; this reads the files the website is built with.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { orgTypeSchema } from '@app/shared';
import { ART_KINDS, ART_WIDTHS, COMIC_PANELS, artKind, comicPanels, comicThumb } from './websiteArt';

const ART = fileURLToPath(new URL('../assets/website/', import.meta.url));
const FONTS = fileURLToPath(new URL('../assets/fonts/website/', import.meta.url));

/** Each style's limit per visit, in bytes: what a visitor's browser fetches for the style alone, scrolled to the end. On a
 *  phone, every drawing at the width a phone is sent; on a computer, every drawing at the larger width, the most it may
 *  pick; and the style's own lettering (the Latin letters a page in English needs). */
const LIMITS = { comic: { phone: 450_000, computer: 900_000, font: ['patrick-hand-400-latin.woff2'] } };

/** A WebP picture's width and height, from its header: the plain lossy kind (`VP8 `), lossless (`VP8L`) or extended (`VP8X`). */
function webpSize(file) {
  const b = readFileSync(file);
  expect(b.toString('ascii', 0, 4) + b.toString('ascii', 8, 12), file).toBe('RIFFWEBP');
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
}
const bytes = (file) => statSync(file).size;

describe('the comic’s drawings (Q13-a)', () => {
  it('every kind of business has its six, at both widths, and a small one: nothing missing and nothing else', () => {
    expect(readdirSync(`${ART}comic`).sort()).toEqual([...ART_KINDS].sort());
    const want = [...Array.from({ length: COMIC_PANELS }, (_, i) => ART_WIDTHS.map((w) => `${i + 1}-${w}.webp`)).flat(), 'thumb.webp'].sort();
    for (const kind of ART_KINDS) expect(readdirSync(`${ART}comic/${kind}`).sort(), kind).toEqual(want);
  });

  it('each drawing is the width it is named for and keeps its 3 by 2 shape; the small one is 240 wide', () => {
    for (const kind of ART_KINDS) {
      for (let n = 1; n <= COMIC_PANELS; n++) {
        for (const w of ART_WIDTHS) {
          const { width, height } = webpSize(`${ART}comic/${kind}/${n}-${w}.webp`);
          expect(width, `${kind} ${n}-${w}`).toBe(w);
          expect(Math.abs(height - (w * 2) / 3), `${kind} ${n}-${w}: ${height} high`).toBeLessThanOrEqual(1);
        }
      }
      expect(webpSize(`${ART}comic/${kind}/thumb.webp`).width, kind).toBe(240);
    }
  });

  it('a visit stays within the limit for every kind: 450 KB on a phone, 900 KB on a computer, its lettering included', () => {
    const font = LIMITS.comic.font.reduce((sum, name) => sum + bytes(`${FONTS}${name}`), 0);
    const over = [];
    for (const kind of ART_KINDS) {
      for (const [where, w] of [
        ['phone', ART_WIDTHS[0]],
        ['computer', ART_WIDTHS[1]],
      ]) {
        let total = font;
        for (let n = 1; n <= COMIC_PANELS; n++) total += bytes(`${ART}comic/${kind}/${n}-${w}.webp`);
        if (total > LIMITS.comic[where]) over.push(`${kind} on a ${where}: ${total} bytes`);
      }
      if (bytes(`${ART}comic/${kind}/thumb.webp`) > 15_000) over.push(`${kind}'s small one`);
    }
    expect(over).toEqual([]);
  });

  it('the website finds each kind’s drawings, every panel at both widths, and its small one', () => {
    for (const kind of ART_KINDS) {
      const panels = comicPanels(kind);
      expect(panels).toHaveLength(COMIC_PANELS);
      panels.forEach((p, i) => {
        expect(p.phone, `${kind} ${i + 1}`).toMatch(new RegExp(`/comic/${kind}/${i + 1}-720\\.webp$`));
        expect(p.srcSet).toBe(`${p.src} 720w, ${p.src.replace('-720.webp', '-1100.webp')} 1100w`);
      });
      expect(comicThumb(kind)).toMatch(new RegExp(`/comic/${kind}/thumb\\.webp$`));
    }
  });
});

describe('whose drawings a business is drawn with', () => {
  it('every kind of business the app keeps is drawn with drawings that exist: its own, or the nearest kind’s', () => {
    const drawnWith = Object.fromEntries(orgTypeSchema.options.map((kind) => [kind, artKind(kind)]));
    expect(drawnWith).toEqual({
      gym: 'gym',
      studio: 'studio',
      crossfit_box: 'crossfit_box',
      yoga_studio: 'yoga_studio',
      pilates_studio: 'pilates_studio',
      personal_trainer: 'personal_trainer',
      clinic: 'personal_trainer',
    });
  });

  it('a kind this web does not know, none at all, or a word an object already has, is drawn as a gym', () => {
    for (const kind of ['climbing_wall', '', null, undefined, 'toString', 'constructor', '__proto__']) expect(artKind(kind), String(kind)).toBe('gym');
  });
});

describe('the drawings move with the scroll, for whoever has not asked for less motion', () => {
  const css = readFileSync(fileURLToPath(new URL('./gymPage.css', import.meta.url)), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');

  it('they move only inside the rules for a visitor who has not asked for less motion, in a browser that moves them with the scroll', () => {
    const [before, after] = css.split('@media (prefers-reduced-motion: no-preference) {\n  @supports (animation-timeline: view()) {');
    expect(after, 'the motion rules').toBeDefined();
    expect(before).not.toMatch(/animation(-timeline|-range)?:/);
    expect(after).toMatch(/animation-timeline: view\(\)/);
    for (const name of ['pg-lay', 'pg-ink', 'pg-drift']) expect(after).toMatch(new RegExp(`animation: ${name} `));
  });
});
