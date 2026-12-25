// KWAZO's drawings on a business's website (ROADMAP Stage 2 item 29, Q13): every kind of business has its own, each style's
// set within its size limit per visit (Kd, 2026-12-12, `rulings/2026-12-12-q6-plan.md`: each style "under a size limit per
// visit, tested, and no videos"; "these images and assets etc need to be compacted optimized"). The drawings are made by
// `apps/web/tools/website-art.mjs`; this reads the files the website is built with.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { orgTypeSchema } from '@app/shared';
import { MOVING_LOOKS } from './gymPageLooks';
import { ART_KINDS, ART_WIDTHS, COMIC_PANELS, artKind, comicPanels, dotPictures, fieldPictures, flyoverPlace, galleryCards, paperPieces, pullSteps, showroomPlace, styleThumb, townPlace, xrayRoom } from './websiteArt';
import { FIELDS } from './websiteDotGrids';
import { GRIDS } from './websiteFlow';
import { CARDS } from './websiteRing';
import { SHOTS } from './websiteWorldStills';

const ART = fileURLToPath(new URL('../assets/website/', import.meta.url));
const FONTS = fileURLToPath(new URL('../assets/fonts/', import.meta.url));

/** A moving design's limit per visit, in bytes: what a visitor's browser fetches for the design alone, scrolled to the end. On a
 *  phone, every drawing at the width a phone is sent; on a computer, every drawing at the larger width, the most it may
 *  pick; and the design's own lettering (the Latin letters a page in English needs), named here for each. */
const LIMITS = { phone: 450_000, computer: 900_000 };
const INTER = ['inter/inter-latin.woff2'];
const LETTERING = { comic: ['website/patrick-hand-400-latin.woff2', 'website/plus-jakarta-sans-400-800-latin.woff2'], xray: INTER, cutouts: INTER, liquid: INTER, pull: INTER, flyover: INTER, gallery: INTER, dots: INTER, showroom: INTER, drive: INTER };
/** The files of a design that only a computer, or only a phone, is sent; a file that neither names is sent to both. The small one
 *  beside the look's name is the console's. Liquid's and Dots' last picture is the computer's grid on a phone too; the drawings over
 *  Flyover's stops are a computer's alone. */
const SENT = {
  comic: { phone: /-720\.webp$/, computer: /-1100\.webp$/ },
  xray: { phone: /-phone\.webp$/, computer: /-wide\.webp$/ },
  pull: { phone: /-phone\.webp$/, computer: /-wide\.webp$/ },
  cutouts: { phone: /^$/, computer: /^$/ },
  liquid: { phone: /^(phone|rowphone)-/, computer: /^row-/ },
  flyover: { phone: /-phone\.webp$/, computer: /-wide\.webp$|^(about|memberships|facilities|visit)\.webp$/ },
  gallery: { phone: /-phone\.webp$/, computer: /-wide\.webp$/ },
  dots: { phone: /^(phone|rowphone)-/, computer: /^row-/ },
  showroom: { phone: /-phone\.webp$|^wall\d+\.webp$/, computer: /-wide\.webp$/ },
  drive: { phone: /-phone\.webp$/, computer: /-wide\.webp$/ },
};
/** What a design is sent from another's folder: KWAZO's pictures hang in the two 3D places, a phone's small copies from Showroom's own. */
const BORROWED = {
  showroom: { phone: [], computer: ['gallery', /^\d+-wide\.webp$/] },
  drive: { phone: ['showroom', /^wall\d+\.webp$/], computer: ['gallery', /^\d+-wide\.webp$/] },
};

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

// Q14-b: a design is held to this the day it is in MOVING_LOOKS.
describe('what a visit to a moving design weighs', () => {
  it('every design that moves names its lettering here, and every folder of drawings is a design’s that moves', () => {
    expect(Object.keys(LETTERING).sort()).toEqual([...MOVING_LOOKS].sort());
    for (const folder of readdirSync(ART)) expect(MOVING_LOOKS, folder).toContain(folder);
  });

  it.each(MOVING_LOOKS)('%s: within the limit for every kind, 450 KB on a phone and 900 KB on a computer, its lettering included', (look) => {
    const font = LETTERING[look].reduce((sum, name) => sum + bytes(`${FONTS}${name}`), 0);
    const over = [];
    const kinds = existsSync(`${ART}${look}`) ? readdirSync(`${ART}${look}`) : [];
    expect(kinds.sort()).toEqual([...ART_KINDS].sort());
    for (const kind of kinds) {
      const files = readdirSync(`${ART}${look}/${kind}`);
      // The other screen's copies are not fetched, nor the small one beside the look's name; any other file is.
      const weighs = (other) => files.filter((f) => !other.test(f) && f !== 'thumb.webp').reduce((sum, f) => sum + bytes(`${ART}${look}/${kind}/${f}`), font);
      const borrowed = ([from, which] = []) => (from === undefined ? 0 : readdirSync(`${ART}${from}/${kind}`).filter((f) => which.test(f)).reduce((sum, f) => sum + bytes(`${ART}${from}/${kind}/${f}`), 0));
      const [phone, computer] = [weighs(SENT[look].computer) + borrowed(BORROWED[look]?.phone), weighs(SENT[look].phone) + borrowed(BORROWED[look]?.computer)];
      if (phone > LIMITS.phone) over.push(`${kind} on a phone: ${phone} bytes`);
      if (computer > LIMITS.computer) over.push(`${kind} on a computer: ${computer} bytes`);
      if (files.includes('thumb.webp') && bytes(`${ART}${look}/${kind}/thumb.webp`) > 15_000) over.push(`${kind}'s small one`);
    }
    expect(over).toEqual([]);
  });
});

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

  it('the website finds each kind’s drawings, every panel at both widths, and its small one', () => {
    for (const kind of ART_KINDS) {
      const panels = comicPanels(kind);
      expect(panels).toHaveLength(COMIC_PANELS);
      panels.forEach((p, i) => {
        expect(p.phone, `${kind} ${i + 1}`).toMatch(new RegExp(`/comic/${kind}/${i + 1}-720\\.webp$`));
        expect(p.src, `${kind} ${i + 1}`).toMatch(new RegExp(`/comic/${kind}/${i + 1}-1100\\.webp$`));
      });
      expect(styleThumb('comic', kind)).toMatch(new RegExp(`/comic/${kind}/thumb\\.webp$`));
    }
  });
});

describe('the pictures of the other styles (Q13-b and Q13-c)', () => {
  const files = (look, kind) => readdirSync(`${ART}${look}/${kind}`).sort();
  const size = (look, kind, name) => {
    const { width, height } = webpSize(`${ART}${look}/${kind}/${name}.webp`);
    return [width, height];
  };
  /** The file a page is given, as its folder names it. */
  const named = (src) => decodeURIComponent(src).split('/').slice(-3).join('/');

  it.each(ART_KINDS)('Pull-back, %s: two or three steps, close up first, each at a phone’s size and a computer’s', (kind) => {
    const steps = pullSteps(kind);
    expect(steps.length).toBe(['studio', 'yoga_studio'].includes(kind) ? 2 : 3);
    expect(steps.map((s) => [named(s.phone), named(s.src)])).toEqual(steps.map((_, i) => [`pull/${kind}/${i + 1}-phone.webp`, `pull/${kind}/${i + 1}-wide.webp`]));
    expect(files('pull', kind)).toEqual([...steps.flatMap((_, i) => [`${i + 1}-phone.webp`, `${i + 1}-wide.webp`]), 'thumb.webp'].sort());
    steps.forEach((_, i) => {
      const [[w, h], [W, H]] = [size('pull', kind, `${i + 1}-phone`), size('pull', kind, `${i + 1}-wide`)];
      expect(w / h).toBeCloseTo(6 / 5, 1);
      expect(W / H).toBeCloseTo(16 / 9, 1);
    });
  });

  it.each(ART_KINDS)('X-ray, %s: a room and its plan, the two the very same shape, or the plan would not lie on the room', (kind) => {
    const { room, plan } = xrayRoom(kind);
    expect([room.phone, room.src, plan.phone, plan.src].map(named)).toEqual(['1-phone', '1-wide', '2-phone', '2-wide'].map((name) => `xray/${kind}/${name}.webp`));
    expect(files('xray', kind)).toEqual(['1-phone.webp', '1-wide.webp', '2-phone.webp', '2-wide.webp', 'thumb.webp']);
    for (const at of ['phone', 'wide']) expect(size('xray', kind, `1-${at}`)).toEqual(size('xray', kind, `2-${at}`));
  });

  it.each(ART_KINDS)('Paper cutouts, %s: six drawings and six things cut out of paper, some twice where a kind has fewer', (kind) => {
    const { drawn, cuts } = paperPieces(kind);
    expect(drawn.map(named)).toEqual([1, 2, 3, 4, 5, 6].map((n) => `cutouts/${kind}/${n}.webp`));
    expect(cuts).toHaveLength(6);
    const own = files('cutouts', kind).filter((name) => name.startsWith('cut'));
    expect(own.length).toBeGreaterThanOrEqual(3);
    expect(new Set(cuts.map(named))).toEqual(new Set(own.map((name) => `cutouts/${kind}/${name}`)));
    for (const n of [1, 2, 3, 4, 5, 6]) expect(size('cutouts', kind, String(n)), String(n)).toEqual([640, 426]);
  });

  it.each(ART_KINDS)('Liquid, %s: each grid is a point a dot, as many as the flow counts on, with its two still pictures', (kind) => {
    const art = dotPictures(kind);
    expect(Object.keys(art).sort()).toEqual(['phone', 'row', 'rowphone', 'wide']);
    for (const [name, pictures] of Object.entries(art)) {
      expect(size('liquid', kind, `${name}-grid`), name).toEqual([GRIDS[name].w, GRIDS[name].h]);
      for (const layer of ['grid', 'shape', 'flow']) expect(named(pictures[layer])).toBe(`liquid/${kind}/${name}-${layer}.webp`);
      const [w, h] = size('liquid', kind, `${name}-shape`);
      expect(size('liquid', kind, `${name}-flow`), name).toEqual([w, h]);
      expect(Math.abs(w / h - GRIDS[name].w / GRIDS[name].h), name).toBeLessThan(0.02);
    }
    expect(files('liquid', kind)).toHaveLength(12);
    // The last picture is the computer's grid, in the middle of its box.
    expect([GRIDS.close.w, GRIDS.close.h, GRIDS.close.foot]).toEqual([GRIDS.wide.w, GRIDS.wide.h, GRIDS.wide.foot]);
  });

  it.each(ART_KINDS)('Flyover, %s: the place seen from above, the same shape at both sizes, and a drawing for each stop', (kind) => {
    const { place, stops } = flyoverPlace(kind);
    expect([place.phone, place.src].map(named)).toEqual([`flyover/${kind}/place-phone.webp`, `flyover/${kind}/place-wide.webp`]);
    // The styles lay it out at 16 by 9.
    for (const at of ['phone', 'wide']) expect(size('flyover', kind, `place-${at}`).reduce((w, h) => w / h), at).toBeCloseTo(16 / 9, 2);
    expect(Object.entries(stops).map(([stop, src]) => [stop, named(src)])).toEqual(['about', 'memberships', 'facilities', 'visit'].map((stop) => [stop, `flyover/${kind}/${stop}.webp`]));
    expect(files('flyover', kind)).toHaveLength(7);
  });

  it.each(ART_KINDS)('3D gallery, %s: ten cards of one shape, no two of them the same picture, and the last picture', (kind) => {
    const { cards, close } = galleryCards(kind);
    expect(cards.map((card) => [named(card.phone), named(card.src)])).toEqual(Array.from({ length: CARDS }, (_, i) => [`gallery/${kind}/${i + 1}-phone.webp`, `gallery/${kind}/${i + 1}-wide.webp`]));
    expect([close.phone, close.src].map(named)).toEqual([`gallery/${kind}/close-phone.webp`, `gallery/${kind}/close-wide.webp`]);
    expect(files('gallery', kind)).toHaveLength(CARDS * 2 + 3);
    for (const at of ['phone', 'wide']) {
      for (let n = 1; n <= CARDS; n += 1) expect(size('gallery', kind, `${n}-${at}`).reduce((w, h) => w / h), `${n}-${at}`).toBeCloseTo(3 / 4, 2);
      expect(size('gallery', kind, `close-${at}`).reduce((w, h) => w / h), at).toBeCloseTo(3 / 2, 2);
      expect(new Set(Array.from({ length: CARDS }, (_, i) => readFileSync(`${ART}gallery/${kind}/${i + 1}-${at}.webp`).toString('base64'))).size, at).toBe(CARDS);
    }
  });

  it.each(ART_KINDS)('Dots, %s: each poster is a point a dot, as many as the page’s code counts on, with its two still pictures', (kind) => {
    const { low, ...art } = fieldPictures(kind);
    expect(low).toBe(kind === 'pilates_studio');
    expect(Object.keys(art).sort()).toEqual(['phone', 'row', 'rowphone', 'wide']);
    for (const [name, pictures] of Object.entries(art)) {
      expect(size('dots', kind, `${name}-light`), name).toEqual([FIELDS[name].w, FIELDS[name].h]);
      for (const layer of ['light', 'figure', 'sun']) expect(named(pictures[layer])).toBe(`dots/${kind}/${name}-${layer}.webp`);
      const [w, h] = size('dots', kind, `${name}-figure`);
      expect(size('dots', kind, `${name}-sun`), name).toEqual([w, h]);
      expect(Math.abs(w / h - FIELDS[name].w / FIELDS[name].h), name).toBeLessThan(0.02);
    }
    expect(files('dots', kind)).toHaveLength(12);
    // The last picture is the computer's poster, in the middle of its box.
    expect([FIELDS.close.w, FIELDS.close.h, FIELDS.close.foot]).toEqual([FIELDS.wide.w, FIELDS.wide.h, FIELDS.wide.foot]);
  });

  it.each(ART_KINDS.flatMap((kind) => [['showroom', kind], ['drive', kind]]))('%s, %s: the place, its light and its three still pictures at both sizes, each in the shape the page lays it out in', (look, kind) => {
    const walls = look === 'showroom' ? Array.from({ length: 10 }, (_, i) => `wall${String(i + 1)}.webp`) : [];
    const shots = Object.keys(SHOTS).flatMap((of) => ['', '-own'].flatMap((own) => ['phone', 'wide'].map((screen) => [`${of}${own}-${screen}.webp`, SHOTS[of][screen]])));
    expect(readdirSync(`${ART}${look}/${kind}`).sort()).toEqual([...shots.map(([file]) => file), ...walls, 'light.webp', 'place.world', 'thumb.webp'].sort());
    for (const [file, [w, h]] of shots) {
      const { width, height } = webpSize(`${ART}${look}/${kind}/${file}`);
      expect(Math.abs(width / height - w / h), file).toBeLessThan(0.02);
    }
    // The files the page asks for are those, and KWAZO's own ten pictures hang there, each once.
    const place = { showroom: showroomPlace, drive: townPlace }[look](kind);
    for (const src of [place.world, place.light, ...Object.values(place.stills).flatMap((still) => Object.values(still))]) expect(src).toContain(`/website/${look}/${kind}/`);
    for (const size of ['phone', 'src']) expect(new Set(place.photos.map((one) => one[size])).size).toBe(10);
    for (const one of place.photos) {
      expect(one.src).toContain(`/website/gallery/${kind}/`);
      expect(one.phone).toContain(`/website/showroom/${kind}/wall`);
    }
  });

  it('the small one beside a look’s name is 240 wide, and Liquid and Dots have none: the console draws their dots', () => {
    for (const kind of ART_KINDS) {
      for (const look of ['xray', 'cutouts', 'pull', 'flyover', 'gallery', 'showroom', 'drive']) {
        expect(named(styleThumb(look, kind))).toBe(`${look}/${kind}/thumb.webp`);
        expect(size(look, kind, 'thumb')[0]).toBe(240);
      }
      for (const look of ['liquid', 'dots']) expect(styleThumb(look, kind)).toBeUndefined();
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
