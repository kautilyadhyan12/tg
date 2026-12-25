// The looks and colours of a business's own page (ROADMAP Stage 2 item 29, Q3; spec Part 3 §16.11). Every colour the page
// draws comes from here, as a CSS variable on the page's root: gymPage.css only names them, so the test that measures this
// data measures what visitors see. The lists themselves are the server's (`GYM_PAGE_LOOKS`, `GYM_PAGE_COLOURS`).
import {
  GYM_PAGE_COLOURS,
  GYM_PAGE_COLOUR_WORDS,
  GYM_PAGE_DEFAULT_COLOUR,
  GYM_PAGE_DEFAULT_LOOK,
  GYM_PAGE_LOOKS,
  GYM_PAGE_LOOK_WORDS,
  GYM_PAGE_PARTS,
} from '@app/shared';

/** Each colour in two shades: `light` for the light looks, `dark` for the dark ones (`shade`). `fill` is a button's colour and `on` its
 *  words; `ink` is the colour used for words and icons on the page itself. */
export const PAGE_COLOURS = {
  orange: { light: { fill: '#F97316', on: '#000000', ink: '#8A3306' }, dark: { fill: '#FB923C', on: '#0E0E10', ink: '#FB923C' } },
  red: { light: { fill: '#9C151E', on: '#FFFFFF', ink: '#9C151E' }, dark: { fill: '#F98E8E', on: '#0E0E10', ink: '#F98E8E' } },
  pink: { light: { fill: '#98154F', on: '#FFFFFF', ink: '#98154F' }, dark: { fill: '#F68AB9', on: '#0E0E10', ink: '#F68AB9' } },
  purple: { light: { fill: '#6D2AA7', on: '#FFFFFF', ink: '#6D2AA7' }, dark: { fill: '#C59BED', on: '#0E0E10', ink: '#C59BED' } },
  blue: { light: { fill: '#1A46AE', on: '#FFFFFF', ink: '#1A46AE' }, dark: { fill: '#8BABF6', on: '#0E0E10', ink: '#8BABF6' } },
  teal: { light: { fill: '#0B5856', on: '#FFFFFF', ink: '#0B5856' }, dark: { fill: '#2DD4BF', on: '#0E0E10', ink: '#2DD4BF' } },
  green: { light: { fill: '#145A32', on: '#FFFFFF', ink: '#145A32' }, dark: { fill: '#4ADE80', on: '#0E0E10', ink: '#4ADE80' } },
  yellow: { light: { fill: '#FACC15', on: '#000000', ink: '#654B00' }, dark: { fill: '#FACC15', on: '#0E0E10', ink: '#FACC15' } },
  black: { light: { fill: '#1C1B19', on: '#FFFFFF', ink: '#1C1B19' }, dark: { fill: '#F2F1ED', on: '#0E0E10', ink: '#F2F1ED' } },
};

/** Each look's own colours. `bg` the page, `surface` a box on it, `plan` a membership's card, `field` a box to type in, with
 *  `fieldLine` its edge, `footer` the foot of the page; `ink` and `muted` the words, `bad` what went wrong in a form. */
export const PAGE_LOOKS = {
  clean: {
    shade: 'light',
    line: 'Light and simple: your words first, your main photo beside them.',
    bg: '#F7F6F3',
    surface: '#FFFFFF',
    plan: '#FFFFFF',
    field: '#FFFFFF',
    footer: '#FFFFFF',
    edge: '#E4E1DA',
    fieldLine: '#8C877D',
    ink: '#1A1916',
    muted: '#4A463F',
    bad: '#9B1C14',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(60, 40, 10, 0.06)',
  },
  bold: {
    shade: 'dark',
    line: 'A dark page with big capital letters.',
    bg: '#0E0E10',
    surface: '#202024',
    // Every other part of the page lies on this (`websiteLayout.css`), between the page's own black and a box.
    band: '#151518',
    plan: '#202024',
    field: '#0E0E10',
    footer: '#000000',
    edge: '#2C2C31',
    fieldLine: '#77737E',
    ink: '#F4F3EF',
    muted: '#C2BFB7',
    bad: '#FF9B8F',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(60, 40, 10, 0.06)',
  },
  photo: {
    shade: 'light',
    line: 'Your main photo big at the top, your name on your colour beside it.',
    bg: '#FFFFFF',
    surface: '#F4F3F0',
    plan: '#F4F3F0',
    field: '#FFFFFF',
    footer: '#F4F3F0',
    edge: '#E2E0DB',
    fieldLine: '#8C877D',
    ink: '#17171A',
    muted: '#46464D',
    bad: '#9B1C14',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(60, 40, 10, 0.06)',
  },
  calm: {
    shade: 'light',
    line: 'Soft cream with round corners and centred words.',
    bg: '#F6EFE4',
    surface: '#FFFCF7',
    plan: '#FFFCF7',
    field: '#FFFFFF',
    footer: '#FFFCF7',
    edge: '#E6DCCB',
    fieldLine: '#8C877D',
    ink: '#2A231B',
    muted: '#574C3F',
    bad: '#9B1C14',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(60, 40, 10, 0.06)',
  },
  // The first moving design of Kd's video (Q13-a), in the colours of the demo he approved (2026-12-18): the paper and ink of
  // the drawings; `note` the strip over each. The colour the business picks is its buttons, its headings and its offer.
  comic: {
    shade: 'light',
    line: 'A hand-drawn comic of a first visit. It moves as visitors scroll.',
    bg: '#F6EEDF',
    surface: '#FFFBF4',
    // The comic is one sheet of paper, from the top of the page to its foot.
    band: '#F6EEDF',
    plan: '#FFFBF4',
    field: '#F6EEDF',
    footer: '#F6EEDF',
    note: '#FFF6C7',
    edge: '#1A1612',
    fieldLine: '#1A1612',
    ink: '#1A1612',
    muted: '#3A3026',
    bad: '#8E1A12',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(60, 40, 10, 0.06)',
  },
  // The next four (Q13-b), in the same demo's colours. `own`: colours only that design has.
  xray: {
    shade: 'dark',
    line: 'A line of light shows the plan under a drawn room. It moves as visitors scroll.',
    bg: '#0B0B0D',
    surface: '#1D1C1A',
    // Every other part of the page lies on this (`websiteLayout.css`), between the page's own black and a box.
    band: '#121211',
    plan: '#1D1C1A',
    field: '#0B0B0D',
    footer: '#0B0B0D',
    edge: '#324456',
    fieldLine: '#77737E',
    ink: '#F4F3F1',
    muted: '#D2D0CB',
    bad: '#FF9B8F',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(0, 0, 0, 0.4)',
    // The line of light, and the corners of a box under it.
    own: { '--pg-glow': '#CFE9FF', '--pg-beam': '#82C8FF' },
  },
  cutouts: {
    shade: 'light',
    line: 'Drawings and cut-outs taped onto paper. It moves as visitors scroll.',
    bg: '#F5EEE7',
    surface: '#FFFFFF',
    // The board is one sheet, from the top of the page to its foot.
    band: '#F5EEE7',
    plan: '#FFFFFF',
    field: '#FFFFFF',
    footer: '#F5EEE7',
    edge: '#D6D1C6',
    fieldLine: '#8C877D',
    ink: '#1A1916',
    muted: '#3E3A33',
    bad: '#8E1A12',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(50, 35, 10, 0.18)',
    // The sticky tape.
    own: { '--pg-tape': 'rgba(240, 220, 160, 0.86)' },
  },
  liquid: {
    shade: 'dark',
    line: 'Flowing dots of colour that gather into a figure. It moves as visitors scroll.',
    bg: '#0B0B0D',
    surface: '#1D1C1A',
    // Every other part of the page lies on this (`websiteLayout.css`), between the page's own black and a box.
    band: '#121211',
    plan: '#1D1C1A',
    field: '#0B0B0D',
    footer: '#0B0B0D',
    edge: '#33312F',
    fieldLine: '#77737E',
    ink: '#F4F3F1',
    muted: '#D2D0CB',
    bad: '#FF9B8F',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(0, 0, 0, 0.4)',
  },
  pull: {
    shade: 'dark',
    line: 'Starts close up, then pulls back to the whole room. It moves as visitors scroll.',
    bg: '#0B0B0D',
    surface: '#1D1C1A',
    // Every other part of the page lies on this (`websiteLayout.css`), between the page's own black and a box.
    band: '#121211',
    plan: '#1D1C1A',
    field: '#0B0B0D',
    footer: '#0B0B0D',
    edge: '#33312F',
    fieldLine: '#77737E',
    ink: '#F4F3F1',
    muted: '#D2D0CB',
    bad: '#FF9B8F',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(0, 0, 0, 0.4)',
  },
  // The three with depth (Q13-c), in the same demo's colours.
  flyover: {
    shade: 'light',
    line: 'A view from above that glides over the whole place. It moves as visitors scroll.',
    bg: '#F5EEE7',
    surface: '#FFFFFF',
    // The place stands on one sheet of paper, from the top of the page to its foot.
    band: '#F5EEE7',
    plan: '#FFFFFF',
    field: '#FFFFFF',
    footer: '#F5EEE7',
    edge: '#D6D1C6',
    fieldLine: '#8C877D',
    ink: '#1A1916',
    muted: '#3E3A33',
    bad: '#8E1A12',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(50, 35, 10, 0.12)',
  },
  gallery: {
    shade: 'dark',
    line: 'A ring of pictures that turns, and can be dragged round. It moves as visitors scroll.',
    bg: '#0B0B0D',
    surface: '#1D1C1A',
    // Every other part of the page lies on this (`websiteLayout.css`), between the page's own black and a box.
    band: '#121211',
    plan: '#1D1C1A',
    field: '#0B0B0D',
    footer: '#0B0B0D',
    edge: '#33312F',
    fieldLine: '#77737E',
    ink: '#F4F3F1',
    muted: '#D2D0CB',
    bad: '#FF9B8F',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(0, 0, 0, 0.4)',
  },
  dots: {
    shade: 'dark',
    line: 'A figure made of dots that fly apart and come back together. It moves as visitors scroll.',
    bg: '#0B0B0D',
    surface: '#1D1C1A',
    // Every other part of the page lies on this (`websiteLayout.css`), between the page's own black and a box.
    band: '#121211',
    plan: '#1D1C1A',
    field: '#0B0B0D',
    footer: '#0B0B0D',
    edge: '#33312F',
    fieldLine: '#77737E',
    ink: '#F4F3F1',
    muted: '#D2D0CB',
    bad: '#FF9B8F',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(0, 0, 0, 0.4)',
  },
  // The two 3D places (Q13-d), in the colours of the demo Kd passed on 2026-12-25.
  showroom: {
    shade: 'light',
    line: 'A 3D place to walk through, from the front door to the last room. It moves as visitors scroll.',
    bg: '#F5EEE7',
    surface: '#FFFFFF',
    // One sheet of paper, from the top of the page to its foot.
    band: '#F5EEE7',
    plan: '#FFFFFF',
    field: '#FFFFFF',
    footer: '#F5EEE7',
    edge: '#D6D1C6',
    fieldLine: '#8C877D',
    ink: '#1A1916',
    muted: '#3E3A33',
    bad: '#8E1A12',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(50, 35, 10, 0.12)',
  },
  drive: {
    shade: 'light',
    line: 'A 3D town where people train, and a small car that goes round its track. It moves as visitors scroll.',
    bg: '#E8EFEB',
    surface: '#FFFFFF',
    // The town stands on one sheet of paper, from the top of the page to its foot.
    band: '#E8EFEB',
    plan: '#FFFFFF',
    field: '#FFFFFF',
    footer: '#E8EFEB',
    edge: '#C6D1CB',
    fieldLine: '#7F8983',
    ink: '#1A1916',
    muted: '#3E3A33',
    bad: '#8E1A12',
    // The plate behind a logo on a dark look, and a box's soft shadow on Calm: never written into the styles.
    plate: '#FFFFFF',
    shadow: 'rgba(20, 40, 30, 0.14)',
  },
};

/** The looks that move (Q13): their own first screen, and the layout under it they share (`websiteMoving.css`). */
export const MOVING_LOOKS = ['comic', 'xray', 'cutouts', 'liquid', 'pull', 'flyover', 'gallery', 'dots', 'showroom', 'drive'];
export const movingLook = (look) => MOVING_LOOKS.includes(look);

/** What each look that shows the wheel's photos (`GYM_PAGE_WHEEL_LOOKS`) calls the place they are in. */
export const WHEEL_WORDS = {
  gallery: { name: 'the wheel', at: 'The wheel at the top shows', do: 'go round', change: 'Change the wheel’s photos' },
  showroom: { name: 'the walls', at: 'The walls show', do: 'hang on the walls', change: 'Change the photos on the walls' },
  drive: { name: 'the boards', at: 'The boards along the track show', do: 'stand on the boards', change: 'Change the photos on the boards' },
};
export const wheelWords = (look) => WHEEL_WORDS[look] ?? WHEEL_WORDS.gallery;

/** The looks and colours in the order the business picks from, with their names. */
export const LOOK_CHOICES = GYM_PAGE_LOOKS.map((key) => ({ key, name: GYM_PAGE_LOOK_WORDS[key], line: PAGE_LOOKS[key].line }));
export const COLOUR_CHOICES = GYM_PAGE_COLOURS.map((key) => ({ key, name: GYM_PAGE_COLOUR_WORDS[key], swatch: PAGE_COLOURS[key].light.fill }));

/** A colour's name as this look draws it: Black is drawn white on a dark page, where black could not be seen, so it is called
 *  what it is (Kd, 2026-12-23: "in white color choosing everything becomes white"). */
export const colourName = (key, look) => (key === 'black' && PAGE_LOOKS[look].shade === 'dark' ? 'White' : GYM_PAGE_COLOUR_WORDS[key]);

/** The page's look and colour; one this web does not know yet is the first page's. */
export function lookOf(page) {
  return {
    look: Object.hasOwn(PAGE_LOOKS, page?.look ?? '') ? page.look : GYM_PAGE_DEFAULT_LOOK,
    colour: Object.hasOwn(PAGE_COLOURS, page?.colour ?? '') ? page.colour : GYM_PAGE_DEFAULT_COLOUR,
  };
}

/** The page's parts in the business's order: the ones the list knows and the business's own sections the page has (Q10),
 *  each once; a page never given an order shows every part (Q3). */
export function pageParts(page) {
  const stored = Array.isArray(page?.parts) ? page.parts : GYM_PAGE_PARTS;
  const sections = Array.isArray(page?.sections) ? page.sections : [];
  const known = (part) => GYM_PAGE_PARTS.includes(part) || sections.some((one) => one.id === part);
  return stored.filter((part, i) => known(part) && stored.indexOf(part) === i);
}

/** The widths of page the menu bar names more parts from, and the room its names have there beside the widest logo and the longest
 *  button, in letters. */
const MENU_ROOM = [
  [760, 38],
  [840, 47],
  [880, 55],
  [1000, 74],
  [1240, 91],
];
/** What people come to a business's website for, first: these are named in the menu bar before the rest. */
const MENU_FIRST = ['memberships', 'classes', 'about', 'coaches', 'facilities'];
/** From how wide a page the menu bar names each of its parts (`[part, name]`), from how long the names are: as many as fit, the most asked for first, after
 *  the names that are always there (`last`: Get in touch); null: not in the bar at any width (the page scrolls to it, and the foot of the
 *  page links it). Each name counts its letters and three for the space around it (Q9-b's walk). Narrower than 760 px the bar is
 *  the logo and Join, as on a phone. A section's own title counts the same way (Q10). Before Q11 the bar named all the parts or none;
 *  with Classes and the coaches a full page would have named none. */
export function menuPlan(parts, last = []) {
  const rank = ([part]) => (MENU_FIRST.includes(part) ? MENU_FIRST.indexOf(part) : MENU_FIRST.length);
  const wanted = [...parts].sort((a, b) => rank(a) - rank(b));
  const from = new Map();
  let used = last.reduce((sum, name) => sum + name.length + 3, 0);
  for (const [width, room] of MENU_ROOM) {
    for (const one of wanted) {
      if (from.has(one) || used + one[1].length + 3 > room) continue;
      from.set(one, width);
      used += one[1].length + 3;
    }
  }
  return parts.map((one) => from.get(one) ?? null);
}

/** Liquid's flowing colour and Dots' sun, for no words: bright enough to be seen on the dark page, 4 to 1 or more, and deeper than the
 *  figure in it. */
export const FLOW_COLOURS = {
  orange: '#F97316',
  red: '#E5484D',
  pink: '#E0458B',
  purple: '#9F62E3',
  blue: '#4F7FF0',
  teal: '#14A08D',
  green: '#2FA35A',
  yellow: '#D9A908',
  black: '#85827B',
};

/** The page root's colours, as CSS variables. */
export function pageColours(look, colour) {
  const l = PAGE_LOOKS[look] ?? PAGE_LOOKS[GYM_PAGE_DEFAULT_LOOK];
  const c = (PAGE_COLOURS[colour] ?? PAGE_COLOURS[GYM_PAGE_DEFAULT_COLOUR])[l.shade];
  return {
    '--pg-bg': l.bg,
    '--pg-surface': l.surface,
    '--pg-page': l.bg,
    '--pg-tone': l.band ?? l.surface,
    '--pg-tone-card': l.band === undefined ? l.bg : l.plan,
    '--pg-plan': l.plan,
    '--pg-field': l.field,
    '--pg-footer': l.footer,
    '--pg-line': l.edge,
    '--pg-field-line': l.fieldLine,
    '--pg-ink': l.ink,
    '--pg-muted': l.muted,
    '--pg-bad': l.bad,
    '--pg-fill': c.fill,
    '--pg-on-fill': c.on,
    '--pg-accent': c.ink,
    '--pg-plate': l.plate,
    '--pg-shadow': l.shadow,
    ...(l.note === undefined ? {} : { '--pg-note': l.note }),
    ...(l.own ?? {}),
    ...(look === 'liquid' || look === 'dots' ? { '--pg-deep': FLOW_COLOURS[colour] ?? FLOW_COLOURS[GYM_PAGE_DEFAULT_COLOUR] } : {}),
  };
}

/** Cloudflare's robot check, drawn to match the look: dark or light. */
export const robotCheckTheme = (look) => ((PAGE_LOOKS[look] ?? PAGE_LOOKS[GYM_PAGE_DEFAULT_LOOK]).shade === 'dark' ? 'dark' : 'light');

const channel = (c) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG's contrast between two colours, 1 to 21. */
export function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Every pair the page draws words with, in every look and colour: `[what, words, behind]`. */
export function wordPairs() {
  const out = [];
  for (const [lookKey, l] of Object.entries(PAGE_LOOKS)) {
    const extra = ['note', 'band'].filter((one) => l[one] !== undefined);
    for (const behind of ['bg', 'surface', 'plan', 'field', 'footer', ...extra]) {
      for (const words of ['ink', 'muted']) out.push([`${lookKey}: ${words} on ${behind}`, l[words], l[behind]]);
    }
    for (const behind of ['bg', 'surface', 'field', ...(l.band === undefined ? [] : ['band'])]) out.push([`${lookKey}: a form's problem on ${behind}`, l.bad, l[behind]]);
    for (const [colourKey, colour] of Object.entries(PAGE_COLOURS)) {
      const c = colour[l.shade];
      out.push([`${lookKey} ${colourKey}: a button's words`, c.on, c.fill]);
      for (const behind of ['bg', 'surface', 'plan', ...extra]) out.push([`${lookKey} ${colourKey}: the colour's words on ${behind}`, c.ink, l[behind]]);
    }
  }
  return out;
}

/** The edge of every box to type in, against what is inside and around it: `[what, edge, behind]`. */
export function fieldEdges() {
  const out = [];
  for (const [lookKey, l] of Object.entries(PAGE_LOOKS)) {
    for (const behind of ['field', 'bg', 'surface', 'plan']) out.push([`${lookKey}: a field's edge on ${behind}`, l.fieldLine, l[behind]]);
  }
  return out;
}
