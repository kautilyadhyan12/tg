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
import { styleRules, styleSaid } from './websiteTestPage';
import { COLOUR_CHOICES, FLOW_COLOURS, LOOK_CHOICES, PAGE_COLOURS, PAGE_LOOKS, colourName, contrast, fieldEdges, lookOf, menuPlan, pageColours, pageParts, robotCheckTheme, wordPairs } from './gymPageLooks';

/** The looks on a dark page. */
const DARK = ['bold', 'xray', 'liquid', 'pull', 'gallery', 'dots'];

describe('the worst thing: words a visitor cannot read', () => {
  it('every word on the page is 7 to 1 or more on what it sits on, in every look and every colour', () => {
    const pairs = wordPairs();
    // Fourteen looks: words and grey words on 5 backgrounds, a problem on 3, and per colour 1 button and 3 page pairs; in Comic the
    // strip over each drawing: words, grey words and each of the nine colours; and those and a problem on the eleven looks' own band.
    expect(pairs).toHaveLength(14 * (10 + 3 + 9 * 4) + (2 + 9) + (DARK.length + 5) * (2 + 1 + 9));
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
      ...Object.values(PAGE_LOOKS).flatMap((l) => [l.bg, l.surface, l.plan, l.field, l.footer, l.edge, l.fieldLine, l.ink, l.muted, l.bad, l.plate, l.shadow, ...[l.note, l.band].filter((one) => one !== undefined), ...Object.values(l.own ?? {})]),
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
    expect(LOOK_CHOICES.map((c) => c.name)).toEqual(['Clean', 'Bold', 'Big photo', 'Calm', 'Comic', 'X-ray', 'Paper cutouts', 'Liquid', 'Pull-back', 'Flyover', '3D gallery', 'Dots', 'Showroom', 'Drive']);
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
    // A heading's size is times its look's own (`--pg-h`): measured in the look that makes it the smallest.
    const smallest = Math.min(1, ...[...css.matchAll(/--pg-h:\s*([\d.]+)/g)].map((m) => Number(m[1])));
    expect(smallest).toBeGreaterThan(0.5);
    const least = (size) => {
      const times = /^calc\(var\(--pg-h, 1\) \* (.+)\)$/.exec(size)?.[1];
      const px = /^(?:(\d+)px|clamp\((\d+)px, .+\))$/.exec(times ?? size);
      return px === null ? 0 : Number(px[1] ?? px[2]) * (times === undefined ? 1 : smallest);
    };
    expect([least('13px'), least('clamp(12px, 2cqw, 20px)'), least('2vw'), least('calc(var(--pg-h, 1) * 14px)') < 14, least('1em')]).toEqual([13, 12, 0, true, 0]);
    expect(own.length).toBeGreaterThan(10);
    expect(sizes.length).toBeGreaterThan(60);
    expect(sizes.filter((size) => least(size) < 14)).toEqual([]);
    expect(markup.match(/fontSize|\btext-(xs|sm)\b|\bc-s1[23]\b/g) ?? []).toEqual([]);
  });

  it('a business’s name of one very long word breaks where it must, in every line of the page and the form, and never widens a phone’s page', () => {
    const said = styleSaid(styleRules(css));
    expect(said('.pg-in', 'overflow-wrap')).toBe('break-word');
    // A word in a row of its own takes the row's room only where it may be narrower than the word.
    const tick = markup.slice(0, markup.indexOf('Happy to hear from {page.name}')).lastIndexOf('<span');
    expect(markup.slice(tick).split('>')[0]).toMatch(/\bmin-w-0\b/);
    expect(said('.pg-footer-base > p', 'min-width')).toBe('0');
    // These hold up the part they stand in, so the word may not set how narrow that part can be.
    for (const line of ['.pg-contact-line', '.pg-kicker', '.pg-name', '.pg-h3', '.pg-text', '.pg-footer-name']) expect(said(line, 'overflow-wrap'), line).toBe('anywhere');
  });

  it('the coloured band has one measured pair in it: a button’s words on the business’s colour, or, in Big photo, the page’s own turned round', () => {
    const said = styleSaid(styleRules(css));
    expect(['--pg-strong', '--pg-on-strong'].map((name) => said('.pg-in', name))).toEqual(['var(--pg-fill)', 'var(--pg-on-fill)']);
    expect(['--pg-strong', '--pg-on-strong'].map((name) => said('.pg-in.pg-photo', name))).toEqual(['var(--pg-ink)', 'var(--pg-bg)']);
    const band = (name) => said(".pg-in [data-tone='colour']", name);
    for (const behind of ['--pg-bg', '--pg-surface', '--pg-plan', '--pg-on-fill']) expect(band(behind), behind).toBe('var(--pg-strong)');
    for (const words of ['--pg-ink', '--pg-muted', '--pg-accent', '--pg-fill']) expect(band(words), words).toBe('var(--pg-on-strong)');
    // Paper cutouts' strip there stays the page's own paper, with the page's own words on it.
    expect([said(".pg-in.pg-cutouts [data-tone='colour']", '--pg-surface'), said('.pg-in.pg-cutouts', '--pg-paper'), said(".pg-in.pg-cutouts [data-tone='colour'] .pg-h2", 'color'), said('.pg-in', '--pg-words-ink')]).toEqual(['var(--pg-paper)', 'var(--pg-surface)', 'var(--pg-words-ink)', 'var(--pg-ink)']);
  });

  it('one part runs into the next, and no box has a line round it (Kd, 2026-12-24: "hard cuted with visible strct outline")', () => {
    const said = styleSaid(styleRules(css));
    // A part on the look's other background comes out of the page's own and goes back into it; the coloured one is a panel.
    expect(said(".pg-in [data-tone='other']", 'background')).toMatch(/^linear-gradient\(var\(--pg-page\), .+, var\(--pg-page\)\)$/);
    expect(said('.pg-footer', 'background')).toMatch(/^linear-gradient\(var\(--pg-page\), /);
    expect(['margin-inline', 'border-radius'].map((name) => said(".pg-in [data-tone='colour']", name))).toEqual(['var(--pg-rim)', 'calc(var(--pg-r) + 12px)']);
    // What may have a line: a button, a tag, a box to type in, the keyboard's mark, the foot's last row; Comic's ink and the paper's own edge.
    const lined = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)]
      .filter(([, , body]) => /(?<![-\w])border(-(top|bottom|left|right|block|inline))?:(?!\s*(0|none)\b)/.test(body))
      .map(([, at]) => at.trim())
      .filter((at) => !/pg-comic|::after$|\.pg-lens$/.test(at));
    expect([...new Set(lined)].sort()).toEqual(['.pg-btn', '.pg-cutouts .pg-coach-one', '.pg-cutouts .pg-frames .pg-frame', '.pg-day', '.pg-footer-base', '.pg-offer-tag', '.pg-report-box', '.pg-report-text', '.pg-tag']);
  });

  it('Calm has every heading in the middle, on a phone too', () => {
    const said = styleSaid(styleRules(css));
    const phone = '@container (max-width: 759.98px)';
    expect(said('.pg-in.pg-calm', '--in')).toBe('center');
    expect(['align-self', 'text-align'].map((name) => said('.pg-calm :is(.pg-col, .pg-split .pg-sec) > .pg-h2', name, phone))).toEqual(['center', 'center']);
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
    const shaped = rules.filter(([at, body]) => /pg-photo-main/.test(at) && /aspect-ratio|object-fit|(?<![-\w])height:\s*\d|(?<![-\w])width:\s*(?!100%)\d/.test(body));
    // As wide as its column at the most, and as tall as that makes it.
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
  const NAMED = Object.entries(GYM_PAGE_PART_WORDS).map(([part, words]) => [part, part === 'memberships' ? JOIN_WORDS.heading : part === 'coaches' ? 'Instructors' : words]);
  const TOUCH = ['Get in touch'];
  const ROOM = { 760: 38, 840: 47, 880: 55, 1000: 74, 1240: 91 };
  const long = (names) => names.reduce((sum, name) => sum + name.length + 3, 0);
  /** What a visitor comes for, first: the order the names are taken in. */
  const FIRST = ['memberships', 'classes', 'about', 'coaches', 'facilities'];
  const rank = (part) => (FIRST.includes(part) ? FIRST.indexOf(part) : FIRST.length);

  it('every set of the named parts, at every width: they fit, no more would, and one asked for more is left out only for a shorter one', () => {
    expect(NAMED).toHaveLength(8);
    for (let mask = 0; mask < 1 << NAMED.length; mask++) {
      const parts = NAMED.filter((_, i) => mask & (1 << i));
      const marks = menuPlan(parts, TOUCH);
      for (const [width, room] of Object.entries(ROOM)) {
        const said = `${parts.map(([, name]) => name).join(', ')} at ${width}`;
        const there = parts.filter((_, i) => marks[i] !== null && marks[i] <= Number(width));
        const left = parts.filter((one) => !there.includes(one));
        const used = long([...TOUCH, ...there.map(([, name]) => name)]);
        expect(used, said).toBeLessThanOrEqual(room);
        for (const [part, name] of left) {
          expect(used + long([name]), said).toBeGreaterThan(room);
          for (const [other, named] of there) if (rank(part) < rank(other)) expect(name.length, `${said}: ${name}, ${named}`).toBeGreaterThan(named.length);
        }
      }
      // Whoever sells memberships has them in the bar wherever it names anything.
      const at = parts.findIndex(([part]) => part === 'memberships');
      if (at >= 0) expect(marks[at], parts.join()).toBe(760);
    }
  });

  it('a whole website: Memberships first, and all but its longest names from 1,240 px', () => {
    const names = { about: 'About us', highlights: 'Why choose us', memberships: 'Memberships', classes: 'Classes', facilities: 'Facilities', coaches: 'Trainers', faq: 'FAQ', hours: 'Opening hours' };
    const plan = (parts) => Object.fromEntries(menuPlan(parts.map((part) => [part, names[part]]), TOUCH).map((width, i) => [parts[i], width]));
    expect(plan(Object.keys(names))).toEqual({ memberships: 760, faq: 760, classes: 840, about: 1000, coaches: 1000, facilities: 1240, highlights: null, hours: null });
    // Kd's own website, in Your website and on his laptop.
    expect(plan(['about', 'memberships', 'faq', 'hours'])).toEqual({ about: 840, memberships: 760, faq: 760, hours: 1000 });
    // Before Q11, this page named all seven of its parts from 1,240 px; it still does.
    expect(Object.values(plan(['about', 'highlights', 'memberships', 'facilities', 'faq', 'hours'])).every((width) => width !== null)).toBe(true);
  });

  it('a section’s own title counts by its length: a short one like a named part, a long one is left out for the others', () => {
    const of = (...titles) => titles.map((title, i) => [title === 'About us' ? 'about' : title === 'Facilities' ? 'facilities' : `section ${i}`, title]);
    const CHILDREN = 'Saturday morning gymnastics for children';
    expect(menuPlan(of('About us', 'Kids classes', 'Facilities'), TOUCH)).toEqual([760, 880, 840]);
    expect(menuPlan(of('About us', CHILDREN, 'Facilities'), TOUCH)).toEqual([760, 1240, 840]);
    expect(menuPlan(of('About us', CHILDREN, 'Women-only hours every weekday morning'), TOUCH)).toEqual([760, 1000, null]);
    // Six sections of the most a title holds: one fits, then none.
    expect(menuPlan(of(...Array.from({ length: 6 }, () => 'x'.repeat(40))), TOUCH)).toEqual([1000, null, null, null, null, null]);
    expect(menuPlan([], TOUCH)).toEqual([]);
    // With no Get in touch in the bar (no membership: the bar's own button is Get in touch), the room is the parts'.
    expect(menuPlan(of('About us', CHILDREN, 'Facilities'))).toEqual([760, 1000, 760]);
  });

  it('the parts are the named ones and the business’s own sections the page has, each once', () => {
    const KIDS = '11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const GONE = '22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    expect(pageParts({ parts: ['about', KIDS, GONE, 'kids', KIDS, 'hours'], sections: [{ id: KIDS, title: 'Kids classes', words: '' }] })).toEqual(['about', KIDS, 'hours']);
    expect(pageParts({ parts: [KIDS] })).toEqual([]);
  });
});
