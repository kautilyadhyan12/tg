// The looks and colours of a business's own page (ROADMAP Stage 2 item 29, Q3).
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a business picks a look and a colour, and its visitors cannot read
// the price, the Join button or the form's words. So the first test measures every pair of words and background the page
// draws, in every look and every colour, at 7 to 1 or more (Kd, 2026-11-19: never needing a magnifying glass).
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GYM_PAGE_COLOURS, GYM_PAGE_LOOKS } from '@app/shared';
import { GYM_PAGE_PART_WORDS, JOIN_WORDS } from '@app/shared';
import { COLOUR_CHOICES, FLOW_COLOURS, LOOK_CHOICES, PAGE_COLOURS, PAGE_LOOKS, colourName, contrast, fieldEdges, lookOf, menuPlan, pageColours, pageParts, robotCheckTheme, wordPairs } from './gymPageLooks';

/** The looks on a dark page. */
const DARK = ['bold', 'xray', 'liquid', 'pull'];

describe('the worst thing: words a visitor cannot read', () => {
  it('every word on the page is 7 to 1 or more on what it sits on, in every look and every colour', () => {
    const pairs = wordPairs();
    // Nine looks: words and grey words on 5 backgrounds, a problem on 3, and per colour 1 button and 3 page pairs; and in
    // Comic the strip over each drawing: words, grey words and each of the nine colours.
    expect(pairs).toHaveLength(9 * (10 + 3 + 9 * 4) + 2 + 9);
    const low = pairs.filter(([, words, behind]) => contrast(words, behind) < 7).map(([what, words, behind]) => `${what}: ${contrast(words, behind).toFixed(2)}`);
    expect(low).toEqual([]);
  });

  it('every box to type in has an edge a visitor can see, 3 to 1 or more inside and around it', () => {
    const low = fieldEdges().filter(([, edge, behind]) => contrast(edge, behind) < 3).map(([what]) => what);
    expect(low).toEqual([]);
  });

  it('measures as WCAG does: black on white is 21, a colour on itself is 1, the known grey is 4.54', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#1A46AE', '#1A46AE')).toBe(1);
    expect(contrast('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
  });

  it('the page draws its colours only from the measured lists: each variable is one of them', () => {
    const measured = new Set([
      ...Object.values(PAGE_LOOKS).flatMap((l) => [l.bg, l.surface, l.plan, l.field, l.footer, l.edge, l.fieldLine, l.ink, l.muted, l.bad, l.plate, l.shadow, ...(l.note === undefined ? [] : [l.note]), ...Object.values(l.own ?? {})]),
      ...Object.values(FLOW_COLOURS),
      ...Object.values(PAGE_COLOURS).flatMap((c) => [c.light.fill, c.light.on, c.light.ink, c.dark.fill, c.dark.on, c.dark.ink]),
    ]);
    for (const look of GYM_PAGE_LOOKS) {
      for (const colour of GYM_PAGE_COLOURS) {
        for (const value of Object.values(pageColours(look, colour))) expect(measured.has(value), `${look} ${colour} ${value}`).toBe(true);
      }
    }
  });
});

describe('the lists', () => {
  it("has a look and a colour for every one the server keeps, and none it does not", () => {
    expect(Object.keys(PAGE_LOOKS).sort()).toEqual([...GYM_PAGE_LOOKS].sort());
    expect(Object.keys(PAGE_COLOURS).sort()).toEqual([...GYM_PAGE_COLOURS].sort());
    expect(LOOK_CHOICES.map((c) => c.name)).toEqual(['Clean', 'Bold', 'Big photo', 'Calm', 'Comic', 'X-ray', 'Paper cutouts', 'Liquid', 'Pull-back']);
    expect(COLOUR_CHOICES.map((c) => c.name)).toEqual(['Orange', 'Red', 'Pink', 'Purple', 'Blue', 'Teal', 'Green', 'Yellow', 'Black']);
  });

  it('Black is called White on a dark look, which draws it white; every other name is the same on every look (Kd, 2026-12-23)', () => {
    for (const look of GYM_PAGE_LOOKS) {
      const names = COLOUR_CHOICES.map((c) => colourName(c.key, look));
      expect(names, look).toEqual(COLOUR_CHOICES.map((c) => (c.key === 'black' && DARK.includes(look) ? 'White' : c.name)));
    }
  });

  it('a dark look draws the dark shade of a colour, a light one the light shade', () => {
    for (const look of GYM_PAGE_LOOKS) {
      const shade = DARK.includes(look) ? 'dark' : 'light';
      expect(pageColours(look, 'blue')['--pg-fill'], look).toBe(PAGE_COLOURS.blue[shade].fill);
      expect(robotCheckTheme(look), look).toBe(shade);
    }
  });

  it('Liquid flows in every colour, seen on its dark page and never as bright as the figure in it', () => {
    expect(Object.keys(FLOW_COLOURS).sort()).toEqual([...GYM_PAGE_COLOURS].sort());
    for (const { key } of COLOUR_CHOICES) {
      const page = pageColours('liquid', key);
      expect(page['--pg-deep'], key).toMatch(/^#[0-9A-F]{6}$/);
      expect(contrast(page['--pg-deep'], page['--pg-bg']), key).toBeGreaterThanOrEqual(4);
      // The figure is three parts white to one of the colour's words.
      expect(contrast(page['--pg-deep'], '#FFFFFF'), key).toBeGreaterThanOrEqual(2);
    }
  });

  it('a page with no look, or one this web does not know yet, is drawn as every page was before: Clean, orange', () => {
    expect(lookOf({})).toEqual({ look: 'clean', colour: 'orange' });
    expect(lookOf(null)).toEqual({ look: 'clean', colour: 'orange' });
    expect(lookOf({ look: 'neon', colour: 'gold' })).toEqual({ look: 'clean', colour: 'orange' });
    expect(lookOf({ look: 'toString', colour: 'constructor' })).toEqual({ look: 'clean', colour: 'orange' });
    expect(lookOf({ look: 'calm', colour: 'teal' })).toEqual({ look: 'calm', colour: 'teal' });
  });
});

describe('the page\'s styles (Q3 round one\'s test gaps)', () => {
  const read = (file) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // Every look's styles, where things sit, and the moving designs' own (Q13): a new design's are among them the day they are made.
  const own = readdirSync(new URL('.', import.meta.url)).filter((name) => /^website.*\.(css|jsx)$/.test(name) && !/\.test\./.test(name));
  const css = ['gymPage.css', ...own.filter((name) => name.endsWith('.css'))].map((name) => read(`./${name}`)).join('\n');
  const markup = ['GymPublicPage.jsx', ...own.filter((name) => name.endsWith('.jsx'))].map((name) => read(`./${name}`)).join('\n');

  it('no words under 14 px (Kd, 2026-11-19): every size in pixels, or never under so many, 14 or more, and none set in the page\'s own markup', () => {
    const sizes = [...css.matchAll(/font-size:\s*([^;}]+)/g)].map((m) => m[1].trim());
    expect(own.length).toBeGreaterThan(10);
    expect(sizes.length).toBeGreaterThan(60);
    expect(sizes.filter((size) => !/^(\d+px|clamp\(\d+px, .+\))$/.test(size) || Number.parseInt(size.replace('clamp(', ''), 10) < 14)).toEqual([]);
    expect(markup.match(/fontSize|\btext-(xs|sm)\b|\bc-s1[23]\b/g) ?? []).toEqual([]);
  });

  it('no colour written into the styles: every one comes from the measured lists, through a variable', () => {
    expect(css.match(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?)\(|:\s*(white|black)\b/gi) ?? []).toEqual([]);
  });
});

// The top's photo in a look that stands still; the photos on rows are in `websiteFrames.test.js`.
describe('no photo is cut or boxed (Kd, 2026-12-10, at the click-through: "it should adjust to pic ... not leave boxes like that")', () => {
  const css = readFileSync(fileURLToPath(new URL('./gymPage.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);

  it('each photo keeps its own shape: sized by itself, never stretched, trimmed or set in a shape of the page\'s', () => {
    expect(rules.find(([at]) => at === '.pg-photo-main img')?.[1]).toMatch(/width: auto; height: auto; max-width: 100%; max-height: var\(--pg-pic-h\)/);
    const shaped = rules.filter(([at, body]) => /pg-photo-main/.test(at) && /aspect-ratio|object-fit|(?<![-\w])(width|height):\s*\d/.test(body));
    expect(shaped.map(([at]) => at)).toEqual([]);
    expect(css).not.toMatch(/object-fit/);
  });

  it('its frame is the photo itself, and nothing lies over it: no fill behind it, no band pulled up over its foot', () => {
    expect(rules.find(([at]) => at === '.pg-photo-main')?.[1]).toMatch(/width: fit-content; max-width: 100%/);
    expect(rules.filter(([at, body]) => /pg-photo-main/.test(at) && /background:(?!\s*none)/.test(body)).map(([at]) => at)).toEqual([]);
    expect(rules.filter(([at, body]) => /pg-hero-text/.test(at) && /margin:\s*-/.test(body)).map(([at]) => at)).toEqual([]);
  });
});

describe('the menu’s room for its names (Q10, Q11)', () => {
  // The menu's names as the page says them: the named parts, Memberships as Join's heading, the coaches by the longest of the
  // kinds' words (Instructors); and Get in touch, always there.
  const NAMED = Object.entries(GYM_PAGE_PART_WORDS).map(([part, words]) => (part === 'memberships' ? JOIN_WORDS.heading : part === 'coaches' ? 'Instructors' : words));
  const TOUCH = ['Get in touch'];
  const room = (names) => names.reduce((sum, name) => sum + name.length + 3, 0);

  /** The page width each name is in the bar from: the first of four with the room for it and those before it. */
  const from = (used) => [[38, 760], [55, 880], [74, 1000], [91, 1240]].find(([most]) => used <= most)?.[1] ?? null;

  it('every set of the named parts: as many as fit, in the page’s order, from 760 px, more on a wider page, Get in touch always', () => {
    expect(NAMED).toHaveLength(8);
    for (let mask = 0; mask < 1 << NAMED.length; mask++) {
      const names = NAMED.filter((_, i) => mask & (1 << i));
      const marks = menuPlan(names, TOUCH);
      const said = names.join(', ');
      names.forEach((_, i) => {
        expect(marks[i], said).toBe(from(room([...TOUCH, ...names.slice(0, i + 1)])));
      });
      // Never a part left out with a later one named: the names stay in the page's order.
      const widths = marks.map((m) => m ?? 9999);
      expect([...widths].sort((a, b) => a - b), said).toEqual(widths);
      // The sets Q10 named whole still are: five from 1,000 px, seven from 1,240 px.
      if (names.length + 1 <= 5 && !names.includes('Classes') && !names.includes('Instructors')) expect(marks.every((m) => m !== null && m <= 1000), said).toBe(true);
    }
  });

  it('a whole website: one name from 760 px, two from 880, four from 1,000, six from 1,240, the last two in the foot of the page', () => {
    const full = ['About us', 'Why choose us', 'Memberships', 'Classes', 'Facilities', 'Trainers', 'FAQ', 'Opening hours'];
    expect(menuPlan(full, TOUCH)).toEqual([760, 880, 1000, 1000, 1240, 1240, null, null]);
    // Before Q11, this page named all seven of its parts from 1,240 px; it still does.
    const before = ['About us', 'Why choose us', 'Memberships', 'Facilities', 'FAQ', 'Opening hours'];
    expect(menuPlan(before, TOUCH).every((m) => m !== null)).toBe(true);
  });

  it('a section’s own title counts by its length: a short one like a named part, a long one leaves the names after it out', () => {
    expect(menuPlan(['About us', 'Kids classes', 'Facilities'], TOUCH)).toEqual([760, 880, 880]);
    expect(menuPlan(['About us', 'Saturday morning gymnastics for children', 'Facilities'], TOUCH)).toEqual([760, 1000, 1240]);
    expect(menuPlan(['About us', 'Saturday morning gymnastics for children', 'Women-only hours every weekday morning'], TOUCH)).toEqual([760, 1000, null]);
    // Six sections of the most a title holds: one fits, then none.
    expect(menuPlan(Array.from({ length: 6 }, () => 'x'.repeat(40)), TOUCH)).toEqual([1000, null, null, null, null, null]);
    expect(menuPlan([], TOUCH)).toEqual([]);
    // With no Get in touch in the bar (no membership: the bar's own button is Get in touch), the room is the parts'.
    expect(menuPlan(['About us', 'Saturday morning gymnastics for children', 'Facilities'])).toEqual([760, 880, 1000]);
  });

  it('the parts are the named ones and the business’s own sections the page has, each once', () => {
    const KIDS = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const GONE = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    expect(pageParts({ parts: ['about', KIDS, GONE, 'kids', KIDS, 'hours'], sections: [{ id: KIDS, title: 'Kids classes', words: '' }] })).toEqual(['about', KIDS, 'hours']);
    expect(pageParts({ parts: [KIDS] })).toEqual([]);
  });
});
