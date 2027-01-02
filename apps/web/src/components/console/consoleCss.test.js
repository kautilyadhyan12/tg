// WHAT EACH SCREEN WIDTH SHOWS lives in console.css, which jsdom never applies: the render
// tests find the computer menu, the phone's bars and More in the page at once. This reads
// the stylesheet itself, so deleting the rule that shows the menu from 768 px, or hiding
// the phone's tabs, turns a test red.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import postcss from 'postcss';

// Read from disk: vitest hands a test an empty string for a stylesheet, `?raw` included.
const root = postcss.parse(readFileSync(fileURLToPath(new URL('./console.css', import.meta.url)), 'utf8'));

it('reads the stylesheet at all (the control)', () => {
  let rules = 0;
  root.walkRules(() => {
    rules += 1;
  });
  expect(rules).toBeGreaterThan(40);
});

/** The declarations for `selector` at the top level, or inside the @media rule whose
 *  params are `media`. A rule listing several selectors counts for each of them. */
function declarations(selector, media = null) {
  const found = {};
  root.walkRules((rule) => {
    const parent = rule.parent;
    const inMedia = parent.type === 'atrule' && parent.name === 'media' ? parent.params : null;
    if (inMedia !== media) return;
    if (!rule.selectors.includes(selector)) return;
    rule.walkDecls((d) => {
      found[d.prop] = d.value;
    });
  });
  return found;
}

const COMPUTER = '(min-width: 768px)';
const PHONE = '(max-width: 767px)';

describe('what each width shows', () => {
  it('a phone: no menu on the left; the top bar and the tabs are not hidden', () => {
    expect(declarations('.c-rail').display).toBe('none');
    expect(declarations('.c-tabbar').display).not.toBe('none');
    expect(declarations('.c-topbar').display).not.toBe('none');
    expect(declarations('.c-tabbar').position).toBe('fixed');
  });

  it('a computer, from 768 px: the menu on the left, no top bar and no tabs', () => {
    expect(declarations('.c-rail', COMPUTER).display).toBe('flex');
    expect(declarations('.c-topbar', COMPUTER).display).toBe('none');
    expect(declarations('.c-tabbar', COMPUTER).display).toBe('none');
    expect(declarations('.c-main', COMPUTER)['margin-left']).toBe(declarations('.c-rail', COMPUTER).width);
  });

  it('the collapsed menu: the page starts where it ends, and everything in it is centred on one line', () => {
    const slim = declarations('.c-slim .c-rail', COMPUTER);
    expect(slim.width).toBe('var(--rail-w)');
    expect(declarations('.c-slim .c-main', COMPUTER)['margin-left']).toBe('var(--rail-w)');
    expect(parseInt(declarations('.c-slim', COMPUTER)['--rail-w'], 10)).toBeLessThanOrEqual(80);
    expect(parseInt(declarations('.c-slim-named', COMPUTER)['--rail-w'], 10)).toBeLessThanOrEqual(120);
    // The menu, its list and its foot each centre what they hold, with the same room on both sides.
    for (const box of ['.c-slim .c-rail', '.c-slim .c-rail-nav', '.c-slim .c-rail-group', '.c-slim .c-rail-list', '.c-slim .c-rail-foot']) {
      expect(declarations(box, COMPUTER)['align-items'], box).toBe('center');
    }
    expect(slim.padding).toMatch(/^\d+px 0 \d+px$/);
    expect(declarations('.c-slim .c-rail-nav', COMPUTER)).toMatchObject({ margin: '0', padding: '0', 'scrollbar-width': 'none' });
    for (const tile of ['.c-slim .c-rail .c-nav', '.c-slim .c-rail-more', '.c-slim .c-rail .c-rail-me']) {
      expect(declarations(tile, COMPUTER), tile).toMatchObject({ width: 'var(--rail-tile)', 'justify-content': 'center' });
    }
  });

  it('collapsed, a page’s name is under its picture by touch and still read out where only the picture shows', () => {
    expect(declarations('.c-slim-named .c-rail .c-nav', COMPUTER)).toMatchObject({ 'flex-direction': 'column', height: 'auto' });
    expect(parseInt(declarations('.c-slim-named .c-rail .c-nav', COMPUTER)['min-height'], 10)).toBeGreaterThanOrEqual(44);
    expect(declarations('.c-slim-named .c-rail .c-nav > .c-ell', COMPUTER)).toMatchObject({ 'white-space': 'normal' });
    root.walkRules(/\.c-slim.*(\.c-nav > \.c-ell|c-switcher-arrows|c-rail-you$)/, (rule) => rule.walkDecls('display', (d) => expect(d.value, rule.selector).not.toBe('none')));
  });

  it('a page’s title has its one line beside it, on a block that holds the two and nothing after', () => {
    const block = '.c-page :is(header, div):has(> .c-h1 + .c-sub:last-child):not(:has(> a))';
    expect(declarations(block)).toMatchObject({ display: 'flex', 'flex-flow': 'row wrap', 'align-items': 'baseline' });
    // The small label keeps a line of its own, and a long line under the title may take the next.
    expect(declarations(`${block} > .c-eyebrow`)).toMatchObject({ flex: '0 0 100%' });
    expect(declarations(`${block} > .c-sub`)).toMatchObject({ flex: '0 1 auto', 'min-width': '0' });
  });

  it('in the open menu a line is as wide as Settings under the list, its scroll bar in the menu’s own edge', () => {
    const rail = declarations('.c-rail', COMPUTER);
    const [, right, , left] = rail.padding.split(' ');
    expect(declarations('.c-rail-nav')).toMatchObject({ margin: `0 -${right} 0 -6px`, 'scrollbar-gutter': 'stable' });
    // A touch screen's scroll bar is thinner: the lines keep their width all the same.
    const line = `${String(parseInt(rail.width, 10) - 1 - parseInt(left, 10) - parseInt(right, 10))}px`;
    expect(declarations('.c-rail > *')['max-width']).toBe(line);
    expect(declarations('.c-rail-nav > *')['max-width']).toBe(line);
  });

  it('the menu’s foot, with Settings, stays in sight: beside the list, and over it in a window under 600 px tall', () => {
    expect(declarations('.c-rail-foot')['flex-shrink']).toBe('0');
    expect(declarations('.c-rail-nav').overflow).toBe('hidden auto');
    expect(declarations('.c-rail-foot', '(min-width: 768px) and (max-height: 599px)')).toMatchObject({ position: 'sticky', bottom: '0', background: 'var(--rail-bg)' });
    // The keyboard's line stops above the foot that lies over the list there.
    expect(parseInt(declarations('.c-rail', '(min-width: 768px) and (max-height: 599px)')['scroll-padding-bottom'], 10)).toBeGreaterThanOrEqual(140);
  });
});

describe('the banner above every page reads in both looks', () => {
  // Its colours are the looks' named ones, so the light look's pale page cannot swallow
  // pale text (the finding of R1's review).
  it.each([
    ['.c-banner-danger', 'var(--bad-bg)', 'var(--bad)'],
    ['.c-banner-warn', 'var(--warn-bg)', 'var(--warn)'],
    ['.c-banner-info', 'var(--raise)', 'var(--t2)'],
  ])('%s', (selector, background, color) => {
    expect(declarations(selector)).toMatchObject({ background, color });
  });
});

describe('the plan prompt a gym on no plan cannot skip (V5-c)', () => {
  it('its cover is the page colour, nearly solid, and outranks the see-through cover every other box has', () => {
    // `.c-scrim` comes later in the file: a cover named by one class alone loses to it and lets the page show through.
    expect(declarations('.c-scrim-shut')).toEqual({});
    expect(declarations('.c-scrim.c-scrim-shut')).toEqual({ background: 'var(--page)', opacity: '0.96' });
  });
});

describe('what a person must press stays in sight and big enough (V5-c)', () => {
  const TOUCH = '(pointer: coarse), (max-width: 767px)';
  it("a box's foot is pinned to its bottom edge, so Confirm and the price beside it never scroll away", () => {
    expect(declarations('.c-ask-foot')).toMatchObject({ position: 'sticky' });
    expect(declarations('.c-ask-foot').bottom.startsWith('calc(-20px')).toBe(true);
    expect(declarations('.c-ask-foot', '(min-width: 768px)').bottom).toBe('-28px');
  });
  it("the banner's Dismiss and Open Plan are 44 px on a touch screen or a phone", () => {
    expect(declarations('.c-banner .c-icon-btn', TOUCH)).toMatchObject({ width: '44px', height: '44px' });
    expect(declarations('.c-banner .c-btn', TOUCH)).toMatchObject({ 'min-height': '44px' });
  });
});

describe('every text colour is readable on every surface, in both looks', () => {
  // WCAG 2's contrast ratio. Every word is 7:1 or more on what it sits on (WCAG's AAA bar), so
  // nobody leans in to read it (Kd, 2026-11-19, V1-f's click-through); a disabled control's
  // words, which nobody needs to read to act, keep the ordinary 4.5:1.
  const BAR = 7;
  const channel = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const TEXT = ['--t1', '--t2', '--t3', '--link', '--good', '--warn', '--bad', '--info'];
  const SURFACE = ['--page', '--card', '--raise', '--sheet', '--inner'];
  const PAIRS = [
    ['--good', '--good-bg'],
    ['--warn', '--warn-bg'],
    ['--bad', '--bad-bg'],
    ['--soft-t', '--soft'],
    ['--soft-t', '--card'],
    // Your card's box (Q4): its words on the soft orange.
    ['--t1', '--soft'],
    ['--t2', '--soft'],
    ['--on-accent', '--accent'],
    ['--on-sel', '--sel'],
    ['--info', '--info-bg'],
    ['--on-bad', '--bad'],
    ['--dis-t', '--dis-bg'],
    // A line switched off inside a card, a panel or an open form.
    ['--dis-t', '--card'],
    ['--dis-t', '--sheet'],
    ['--dis-t', '--inner'],
    ['--dis-t', '--raise'],
    // 33b. A person's initials, a page's picture, and the words on a coloured callout.
    ['--violet', '--violet-bg'],
    ['--pink', '--pink-bg'],
    ...['--good-bg', '--warn-bg', '--bad-bg', '--info-bg'].flatMap((bg) => [['--t1', bg], ['--t2', bg]]),
    // The everyday grey button, a row of tabs, and the orange button under the mouse.
    ...['--btn', '--btn-on', '--btn-in', '--btn-in-on', '--seg'].flatMap((bg) => [['--t1', bg], ['--t2', bg]]),
    ['--t1', '--seg-on'],
    ['--on-accent', '--accent-on'],
  ];

  it.each(['.t-dark', '.t-light'])('%s', (look) => {
    // `.t-dark` alone is its own rule; the menu's names sit in the rule shared by both.
    const own = {};
    root.walkRules((rule) => {
      if (rule.parent.type === 'root' && rule.selectors.length === 1 && rule.selectors[0] === look) {
        rule.walkDecls((d) => {
          own[d.prop] = d.value;
        });
      }
    });
    const failing = [];
    const check = (fg, bg) => {
      if (ratio(own[fg], own[bg]) < (fg === '--dis-t' ? 4.5 : BAR)) failing.push(`${fg} on ${bg}: ${ratio(own[fg], own[bg]).toFixed(2)}`);
    };
    for (const fg of TEXT) for (const bg of SURFACE) check(fg, bg);
    for (const [fg, bg] of PAIRS) check(fg, bg);
    expect(Object.keys(own).length).toBeGreaterThan(30);
    expect(failing).toEqual([]);
    // The menu takes the look too (spec §17.11: light in the light look).
    for (const fg of ['--rail-t1', '--rail-t2', '--rail-t3', '--rail-tab', '--rail-grp']) {
      expect(ratio(own[fg], own['--rail-bg']), fg).toBeGreaterThanOrEqual(BAR);
      expect(ratio(own[fg], own['--rail-hover']), `${fg} on hover`).toBeGreaterThanOrEqual(BAR);
    }
    expect(ratio(own['--rail-on-t'], own['--rail-on'])).toBeGreaterThanOrEqual(BAR);
    // The group names on More, on a phone, sit on the page.
    expect(ratio(own['--grp'], own['--page'])).toBeGreaterThanOrEqual(BAR);
    // A membership's name sits in its box (33e-ii).
    expect(ratio(own['--grp'], own['--card'])).toBeGreaterThanOrEqual(BAR);
    expect(ratio(own['--rail-on-gym'], own['--rail-gym'])).toBeGreaterThanOrEqual(BAR);
    // A field's edge is a thing to see, not words: 3 to 1 on the page and in a box.
    expect(ratio(own['--input-line'], own['--page'])).toBeGreaterThanOrEqual(3);
    expect(ratio(own['--input-line'], own['--card'])).toBeGreaterThanOrEqual(3);
    // So is a tick box's edge in a box, the scroll bar on the page, and the edge of the one chosen.
    expect(ratio(own['--input-line'], own['--inner'])).toBeGreaterThanOrEqual(3);
    expect(ratio(own['--scroll'], own['--page'])).toBeGreaterThanOrEqual(3);
    expect(ratio(own['--scroll'], own['--card'])).toBeGreaterThanOrEqual(3);
    expect(ratio(own['--choice-on'], own['--card'])).toBeGreaterThanOrEqual(3);
    // Each part of the menu's own colour, in words over its lines, on its lit line and in its picture (33b).
    for (const part of ['home', 'today', 'people', 'money', 'community', 'manage']) {
      const names = declarations(`.c-part-${part}`);
      const [words, fill] = [names['--part'], names['--part-bg']].map((v) => own[/^var\((--[\w-]+)\)$/.exec(v)?.[1]]);
      expect(ratio(words, fill), `${part} on its own fill`).toBeGreaterThanOrEqual(BAR);
      for (const under of ['--rail-bg', '--page', '--card']) expect(ratio(words, own[under]), `${part} on ${under}`).toBeGreaterThanOrEqual(BAR);
    }
  });

  it('the light look has a light menu, the dark look a dark one', () => {
    const railOf = (look) => {
      let found = null;
      root.walkRules((rule) => {
        if (rule.parent.type === 'root' && rule.selectors.length === 1 && rule.selectors[0] === look) {
          rule.walkDecls('--rail-bg', (d) => {
            found = d.value;
          });
        }
      });
      return found;
    };
    expect(luminance(railOf('.t-light'))).toBeGreaterThan(0.9);
    expect(luminance(railOf('.t-dark'))).toBeLessThan(0.01);
  });
});

describe('big enough for a thumb (rule 8)', () => {
  it.each(['.c-btn', '.c-icon-btn', '.c-chip'])('%s is at least 44 px tall on a phone', (selector) => {
    expect(declarations(selector, PHONE)['min-height']).toBe('44px');
  });

  it('an icon button is at least 44 px wide on a phone', () => {
    expect(declarations('.c-icon-btn', PHONE)['min-width']).toBe('44px');
  });

  it.each(['.c-nav', '.c-row', '.c-input', '.c-utab'])('%s is 44 px or more everywhere', (selector) => {
    const d = declarations(selector);
    expect(parseInt(d.height ?? d['min-height'], 10)).toBeGreaterThanOrEqual(44);
  });
});

describe("Payments' lists never stretch the page (V11-b)", () => {
  it.each(['.c-setpay-list', '.c-setpay-locs'])('%s is never taller than the window and scrolls in its own box', (sel) => {
    const d = declarations(sel);
    expect(d['max-height']).toMatch(/^min\(\d+px, \d+vh\)$/);
    expect(d['overflow-y']).toBe('auto');
  });
});

// 33a: a sale was recorded as cash in one press, its payment method out of sight under a button held at the foot of the
// window. Only a small bar is held there now, which records nothing. Kd, 2026-12-27, of the payment part held there whole:
// "sale box on right colpases with scroll".
describe('Sell: the payment method is met before Take payment (33a)', () => {
  it('with a product in the sale, the methods and the button lie in the sale and are held over nothing', () => {
    for (const media of [null, '(max-width: 1100px)', PHONE]) expect(declarations('.c-sale-pay-on', media).position).toBeUndefined();
    expect(declarations('.c-sale-pay-on .c-sale-take').position).toBe('static');
  });

  // Kd, 2026-12-27: "main page scroling and the side page scroling should be different".
  it('beside the products the sale is as tall as the window and scrolls by itself; under them it scrolls with the page', () => {
    expect(declarations('.c-till-sale')).toMatchObject({ position: 'sticky', top: '16px', 'max-height': 'calc(100vh - 32px)', 'overflow-y': 'auto' });
    expect(declarations('.c-till-sale-own')).toEqual({ 'overscroll-behavior': 'contain' });
    expect(declarations('.c-till-sale-later')).toEqual({ 'overflow-y': 'hidden' });
    for (const box of ['.c-till-sale', '.c-till-sale-later']) {
      expect(declarations(box, '(max-width: 1100px)')).toMatchObject({ position: 'static', 'max-height': 'none', overflow: 'visible' });
    }
  });

  it('the button that waits after the bar’s press looks off, as any button not ready does', () => {
    expect(declarations(".c-btn-take[aria-disabled='true']")).toEqual(declarations('.c-btn:disabled'));
  });

  it('what has the keys in the sale is brought out from behind the bar, above a phone’s tabs too', () => {
    const fields = ':where(.c-till-sale) :is(input, select, button, a)';
    expect(Number.parseInt(declarations(fields)['scroll-margin-bottom'], 10)).toBeGreaterThanOrEqual(80);
    expect(Number.parseInt(declarations(fields, PHONE)['scroll-margin-bottom'], 10)).toBeGreaterThanOrEqual(150);
  });

  it('in Windows high contrast the chosen payment method is still marked', () => {
    expect(declarations('.c-way input:checked + .c-way-face', '(forced-colors: active)')).toEqual({ 'forced-color-adjust': 'none', color: 'HighlightText', background: 'Highlight', 'border-color': 'Highlight' });
  });

  it('a long name and email found for the sale wraps inside the sale box, never past the window', () => {
    expect(declarations('.c-buyer')).toEqual({ 'min-width': '0' });
    expect(declarations('.c-btn.c-person-found')).toMatchObject({ 'white-space': 'normal', 'overflow-wrap': 'anywhere', 'justify-content': 'flex-start', height: 'auto' });
  });

  it('the bar is held at the foot of the window at every size, above a phone’s tabs, and keeps its place while it is hidden', () => {
    expect(declarations('.c-till-bar')).toMatchObject({ display: 'flex', position: 'sticky', bottom: '0' });
    expect(Number.parseInt(declarations('.c-till-bar', PHONE).bottom, 10)).toBeGreaterThanOrEqual(64);
    expect(declarations('.c-till-bar-off')).toEqual({ visibility: 'hidden' });
    // Beside the products it lies over the sale's foot and takes no room under it, or the page's end pushes the sale off the top.
    expect(declarations('.c-till-bar')).toMatchObject({ 'min-height': '73px', margin: '-73px 0 0 auto' });
    expect(declarations('.c-till-bar', '(max-width: 1100px)').margin).toBe('12px 0 0');
    // The box a member is found in is brought into sight above it, with room for the names it finds.
    expect(Number.parseInt(declarations('.c-find-buyer')['scroll-margin-bottom'], 10)).toBeGreaterThanOrEqual(200);
  });

  it('a payment method is a full-size press', () => {
    expect(Number.parseInt(declarations('.c-way-face')['min-height'], 10)).toBeGreaterThanOrEqual(44);
  });
});

// 33e: every rule written for a selector, in the file's order, with the width it is for.
describe("a person's page (33e)", () => {
  const found = (match) => {
    const list = [];
    root.walkRules((rule) => {
      if (!match(rule.selector)) return;
      const at = rule.parent.type === 'atrule' ? `${rule.parent.name} ${rule.parent.params}` : '';
      const says = {};
      rule.walkDecls((d) => {
        says[d.prop] = d.important ? `${d.value} !important` : d.value;
      });
      list.push({ at, says });
    });
    return list;
  };
  const only = (selector) => found((s) => s === selector);

  it('while a member signs, everything but the paper is hidden, whatever its own style says, and the paper fills the window', () => {
    expect(only('[data-signing] > :not(.c-handed)')).toEqual([{ at: '', says: { visibility: 'hidden !important' } }]);
    expect(only('.c-handed')[0].says).toMatchObject({ position: 'fixed', inset: '0', background: 'var(--page)', 'overflow-y': 'auto' });
    // Sign and Cancel stay in sight under a long paper.
    expect(only('.c-handed-f')[0].says).toMatchObject({ position: 'sticky', bottom: '0', background: 'var(--page)' });
    expect(only('.c-handed .c-chip')[0].says).toMatchObject({ 'max-width': '100%', 'white-space': 'normal', height: 'auto', 'min-height': '44px' });
    // Done is at the other end from Sign, so a double press on Sign never opens the console to the member.
    expect(only('.c-handed-done')).toEqual([{ at: '', says: { 'margin-left': 'auto' } }]);
    // Read like paper: one page that scrolls, never a small box that scrolls inside it.
    for (const { says } of only('.c-handed-paper')) {
      expect(says).not.toHaveProperty('max-height');
      expect(says).not.toHaveProperty('overflow-y');
    }
  });

  it('stands in two columns at the most, and what they have is the wide one', () => {
    const cols = only('.c-person-cols').filter((r) => r.says['grid-template-columns'] !== undefined);
    expect(cols.map((r) => [r.at, r.says['grid-template-columns']])).toEqual([
      ['', 'minmax(0, 1fr)'],
      ['container (min-width: 700px)', 'minmax(0, 2fr) minmax(0, 3fr)'],
      ['container (min-width: 960px)', '360px minmax(0, 1fr)'],
    ]);
  });

  it('every button is 44 px or more, but the small More and icon ones', () => {
    expect(only('.c-person .c-btn')[0].says['min-height']).toBe('44px');
    expect(only('.c-person .c-btn-sm')).toEqual([]);
  });

  it("Record payment's own buttons stay in sight, over a phone's tabs, and the strip's waits while its form is open", () => {
    const foot = only('.c-paying .c-inbox-a');
    expect(foot[0].says).toMatchObject({ position: 'sticky', bottom: '0', background: 'var(--raise)' });
    expect(foot[1]).toEqual({ at: 'media (max-width: 767px)', says: { bottom: 'calc(64px + env(safe-area-inset-bottom, 0px))' } });
    expect(only('.c-strip:has(+ .c-strip-box > [data-open]) > .c-btn')[0].says).toEqual({ display: 'none' });
    expect(only('.c-strip-box:empty')[0].says).toEqual({ display: 'none' });
  });

  it('a year of bills is six months across, four on a phone and fewer where that is too narrow; each month and arrow is a full-size press', () => {
    expect(only('.c-bills-months').map((r) => [r.at, r.says['grid-template-columns']])).toEqual([
      ['', 'repeat(4, minmax(0, 1fr))'],
      ['container (max-width: 321px)', 'repeat(3, minmax(0, 1fr))'],
      ['container (max-width: 245px)', 'repeat(2, minmax(0, 1fr))'],
      ['container (min-width: 520px)', 'repeat(6, minmax(0, 1fr))'],
    ]);
    // It grows with its words, in the phone's largest text too.
    expect(only('.c-bills-m')[0].says).toMatchObject({ 'min-height': '60px' });
    expect(only('.c-bills-m')[0].says).not.toHaveProperty('height');
    expect(only('.c-icon-btn.c-bills-step')[0].says).toMatchObject({ width: '44px', height: '44px' });
    // Each month's words are in the colour made to be read on its fill, and the one on view has an edge as well as a fill.
    for (const [tone, words, fill] of [['green', '--good', '--good-bg'], ['orange', '--warn', '--warn-bg'], ['red', '--bad', '--bad-bg'], ['soft', '--soft-t', '--soft']]) {
      expect(only(`.c-bills-m-${tone}`)).toEqual([{ at: '', says: { background: `var(${fill})`, color: `var(${words})` } }]);
    }
    expect(only(".c-bills-m[aria-pressed='true']")[0].says).toEqual({ 'border-color': 'var(--t1)' });
    // A membership's name is the largest thing in its box, and nothing is drawn behind it (Kd, 2026-12-30).
    expect(only('.c-held-name')[0].says).toMatchObject({ 'font-size': '22px', 'font-weight': '700', color: 'var(--grp)' });
    expect(only('.c-held-top')[0].says).not.toHaveProperty('background');
  });

  it('a phone number is never broken over two lines, on the page or when it is copied', () => {
    expect(only('.c-phone')[0].says['white-space']).toBe('nowrap');
    // Plain words on a line: a flex or a grid makes each group a line of its own to the clipboard.
    expect(only('.c-phone')[0].says).not.toHaveProperty('display');
    expect(only('.c-phone > span + span')).toEqual([{ at: '', says: { 'margin-left': '0.3em' } }]);
  });

  it('"Still there?" on a shared computer is over everything, the page to sign included', () => {
    const signing = Number(only('.c-handed')[0].says['z-index']);
    const over = found((s) => s.includes('.c-lock .c-scrim') && s.includes('.c-lock .c-ask'));
    expect(over).toHaveLength(1);
    expect(Number(over[0].says['z-index'])).toBeGreaterThan(signing);
  });
});

describe('the Review needed dot (5b-v-d-iv)', () => {
  it("is drawn in the looks' named amber, the menu's own on the menu, and keeps still", () => {
    expect(declarations('.c-glow-dot').color).toBe('var(--warn)');
    expect(declarations('.c-glow-dot').background).toBe('currentColor');
    expect(declarations('.c-rail .c-glow-dot').color).toBe('var(--rail-warn)');
    expect(declarations('.c-tabbar .c-glow-dot').color).toBe('var(--rail-warn)');
    expect(declarations('.c-glow-dot').animation).toBeUndefined();
  });
});

describe("the second look's building blocks (V1-b)", () => {
  // The worst thing: a red button that takes something away looking like an everyday one.
  it('a red button is red words on a red fill, the everyday one a grey fill (33b); solid red only in the question', () => {
    expect(declarations('.c-btn-s')).toEqual({ background: 'var(--btn)' });
    for (const red of ['.c-btn-d', '.c-btn-danger']) expect(declarations(red), red).toMatchObject({ color: 'var(--bad)', background: 'var(--bad-bg)' });
    expect(declarations('.c-btn-away').color).toBe('var(--bad)');
    expect(declarations('.c-btn-ds')).toMatchObject({ background: 'var(--bad)', color: 'var(--on-bad)' });
  });

  it('a button not ready yet is grey, not faded', () => {
    const d = declarations('.c-btn:disabled');
    expect(d).toMatchObject({ background: 'var(--dis-bg)', color: 'var(--dis-t)' });
    expect(d.opacity).toBeUndefined();
  });

  it("the text sizes are the third look's: title 28 and the figure 32 on every screen, a box's title 17, the label 12 (Kd, 2026-11-19: nothing smaller)", () => {
    expect(declarations('.c-h1')['font-size']).toBe('28px');
    expect(declarations('.c-h1', COMPUTER)['font-size']).toBeUndefined();
    expect(declarations('.c-big')['font-size']).toBe('32px');
    expect(declarations('.c-big', COMPUTER)['font-size']).toBeUndefined();
    expect(declarations('.c-h2')['font-size']).toBe('17px');
    expect(declarations('.c-eyebrow')).toMatchObject({ 'font-size': '12px', 'text-transform': 'uppercase', color: 'var(--part, var(--link))' });
    expect(declarations('.c-field').gap).toBe('8px');
  });

  it('on a phone the panel fills the screen and the other boxes rise from the bottom', () => {
    expect(declarations('.c-panel').width).toBe('100%');
    for (const box of ['.c-pop', '.c-ask']) {
      expect(declarations(box)).toMatchObject({ position: 'fixed', left: '0', right: '0', bottom: '0' });
    }
  });

  it('every box fits the window, however short, and scrolls inside itself', () => {
    for (const box of ['.c-pop', '.c-ask', '.c-panel']) {
      expect(declarations(box)['overflow-y']).toBe('auto');
    }
    expect(declarations('.c-pop')['max-height']).toBe('calc(100dvh - 48px)');
    expect(declarations('.c-ask', COMPUTER)['max-height']).toBe('calc(100dvh - 32px)');
    expect(declarations('.c-ask', COMPUTER).width).toBe('min(520px, calc(100vw - 32px))');
    expect(declarations('.c-pop', COMPUTER).width).toBe('min(380px, calc(100vw - 32px))');
    expect(declarations('.c-panel', COMPUTER).width).toBe('min(600px, 100%)');
  });

  it("a member's page (V2b-iii): Merge duplicate's box is wider on a computer; a box under its button has full-width 44 px buttons on a phone, stopping above the menu at the foot", () => {
    expect(declarations('.c-ask-wide', COMPUTER).width).toBe('min(760px, calc(100vw - 32px))');
    expect(declarations('.c-person .c-inbox-a .c-btn', PHONE)).toMatchObject({ width: '100%', 'min-height': '44px' });
    expect(declarations('.c-person .c-inbox-a', PHONE)['flex-direction']).toBe('column');
    expect(declarations('.c-person .c-inbox .c-btn', PHONE)['scroll-margin-bottom']).toBe('80px');
    expect(declarations('.c-input.c-input-icon')['padding-left']).toBe('36px');
  });

  it("the panel's Save stays at its foot, above a phone's home bar", () => {
    expect(declarations('.c-panel-f')).toMatchObject({ position: 'sticky', bottom: '0' });
    expect(declarations('.c-panel-f')['padding-bottom']).toMatch(/safe-area-inset-bottom/);
  });

  it('the side list scrolls on its own row on a narrow screen, never the page, and is thumb-sized', () => {
    expect(declarations('.c-snav')['overflow-x']).toBe('auto');
    expect(declarations('.c-snav a')['min-height']).toBe('44px');
    expect(declarations('.c-snav a', '(pointer: coarse)')['min-height']).toBe('44px');
  });

  // V3b-i: on a touch tablet or an opened folding phone, Waiting to join's buttons are 44 px too.
  it("Waiting to join's buttons are 44 px on a touch screen", () => {
    expect(declarations('.c-waiting .c-btn', '(pointer: coarse)')['min-height']).toBe('44px');
  });

  // V3b-ii: the same for every button on Staff and Staff activity (Cancel invitation, Back to staff, Show more).
  // V3b-ii round one: initials beside a name are drawn from 768 px only, by a rule that wins over
  // .c-avatar's own display (Tailwind's .hidden did not: it comes first in the built stylesheet).
  it('initials marked c-avatar-md are hidden on a phone and drawn from 768 px', () => {
    expect(declarations('.c-avatar.c-avatar-md').display).toBe('none');
    expect(declarations('.c-avatar.c-avatar-md', '(min-width: 768px)').display).toBe('inline-flex');
  });

  it("Staff's buttons are 44 px on a touch screen", () => {
    expect(declarations('.c-staff .c-btn', '(pointer: coarse)')['min-height']).toBe('44px');
  });
});

// The third look (V1-c; spec Part 3 §17.11): one family with the member app, flat colour.
describe('the third look', () => {
  const MOUSE = '(hover: hover) and (pointer: fine)';

  it('is flat: no gradient, no glow, no moving light anywhere in the console', () => {
    const found = [];
    root.walkDecls((d) => {
      if (/gradient|drop-shadow/.test(d.value) || d.prop === 'animation' || d.prop === 'filter') found.push(`${d.prop}: ${d.value}`);
    });
    root.walkAtRules('keyframes', (at) => found.push(`@keyframes ${at.params}`));
    expect(found).toEqual([]);
  });

  it('is drawn in Inter', () => {
    expect(declarations('.c-console')['font-family']).toMatch(/^'Inter'/);
  });

  it('every button has round ends, the small ones too', () => {
    expect(declarations('.c-btn')['border-radius']).toBe('999px');
    for (const size of ['.c-btn-sm', '.c-btn-xs', '.c-btn-lg']) expect(declarations(size)['border-radius'], size).toBeUndefined();
    expect(declarations('.c-icon-btn')['border-radius']).toBe('999px');
  });

  it('a menu line is 32 px with a mouse and 44 on touch or when the screen cannot tell', () => {
    expect(declarations('.c-nav').height).toBe('44px');
    expect(declarations('.c-nav', MOUSE).height).toBe('32px');
    expect(declarations('.c-rail-grp-btn')['min-height']).toBe('44px');
    expect(declarations('.c-rail-grp-btn', MOUSE)['min-height']).toBe('26px');
    expect(declarations('.c-rail-more')['min-height']).toBe('44px');
    expect(declarations('.c-utab').height).toBe('44px');
    expect(declarations('.c-utab', MOUSE).height).toBe('36px');
    expect(declarations('.c-menu-row')['min-height']).toBe('44px');
    expect(declarations('.c-rail-me')['min-height']).toBe('52px');
  });

  it('a folded group hides its pages, and only its pages', () => {
    expect(declarations('.c-rail-list[hidden]').display).toBe('none');
    expect(declarations('.c-rail-group[hidden]').display).toBeUndefined();
  });

  it('the bar across the top shows from 768 px only: a phone has its own top bar', () => {
    expect(declarations('.c-pagebar').display).toBe('none');
    expect(declarations('.c-pagebar', COMPUTER).display).toBe('flex');
  });
});

// The new look (33b; Kd, 2026-12-27, docs/design/console-sweep/approved-look.html).
describe('the new look', () => {
  const MOUSE = '(hover: hover) and (pointer: fine)';
  const size = (d) => Number.parseInt(d.height ?? d['min-height'], 10);

  it('a button is 44 px, the main one 48, and none is under 36', () => {
    expect(size(declarations('.c-btn'))).toBe(44);
    expect(size(declarations('.c-btn-p'))).toBe(48);
    expect(size(declarations('.c-btn-lg'))).toBe(48);
    const small = [];
    root.walkRules((rule) => {
      if (rule.parent.type === 'atrule' && /keyframes/.test(rule.parent.name)) return;
      if (!rule.selectors.some((s) => /\.c-btn(-[a-z]+)?$/.test(s))) return;
      rule.walkDecls(/^(min-)?height$/, (d) => {
        const px = /^(\d+)px$/.exec(d.value);
        if (px !== null && Number(px[1]) < 36) small.push(`${rule.selector}: ${d.value}`);
      });
    });
    expect(small).toEqual([]);
  });

  it('a button dips when pressed, and a press at its very edge is still a press on it', () => {
    let dip = null;
    let edge = null;
    root.walkRules((rule) => {
      const pressed = rule.selectors.length === 1 && rule.selectors[0].includes('.c-btn:not(.c-btn-link, .c-btn-quiet)');
      if (pressed && rule.selectors[0].endsWith(':active')) dip = declarations(rule.selectors[0]);
      if (pressed && rule.selectors[0].endsWith(':active::after')) edge = declarations(rule.selectors[0]);
    });
    const kept = Number(/^scale\((0\.\d+)\)$/.exec(dip?.transform)?.[1]);
    expect(kept).toBeGreaterThan(0.9);
    expect(edge).toMatchObject({ content: "''", position: 'absolute', inset: '-8px' });
    // 8 px a side covers what the dip takes from a button up to this wide, the widest a phone or a side box has.
    expect((8 * 2) / (1 - kept)).toBeGreaterThanOrEqual(500);
    expect(declarations('.c-btn', '(prefers-reduced-motion: reduce)').transition).toBe('none');
  });

  // 33b's round one: a role the business made is a chip that holds two buttons, and the dip covered both, so the mouse
  // could press neither. Only a thing that is itself pressed may dip or grow.
  it('only what is itself pressed dips: a box holding buttons never covers them', () => {
    const loose = [];
    root.walkRules((rule) => {
      const grows = rule.selectors.some((s) => /:active::after$/.test(s));
      let dips = false;
      rule.walkDecls('transform', (d) => (dips ||= d.value.startsWith('scale')));
      if (!grows && !dips) return;
      for (const s of rule.selectors) if (s.includes(':active') && !s.startsWith(':is(button, a, label, summary)')) loose.push(s);
    });
    expect(loose).toEqual([]);
    const nested = [];
    for (const rel of ['./', '../../pages/console/', '../../pages/checkin/', '../../pages/admin/']) {
      const dir = new URL(rel, import.meta.url);
      for (const name of readdirSync(dir).filter((n) => n.endsWith('.jsx') && !n.includes('.test.'))) {
        for (const m of readFileSync(new URL(name, dir), 'utf8').matchAll(/<label\b(?:[^>]|=>)*c-(?:btn|chip|icon-btn)\b[\s\S]*?<\/label>/g)) if (m[0].includes('<button')) nested.push(name);
      }
    }
    expect(nested).toEqual([]);
  });

  it('Windows high contrast takes every colour away, so what is chosen has the system’s own edge', () => {
    for (const chosen of ['.c-chip-on', '.c-pickcard-on', '.c-tile-on', '.c-plan-row-on', '.c-choice-on', '.c-wb-idea-on', '.c-card-thumb-on', ".c-seg2 button[aria-checked='true']", ".c-pt-day-tab[aria-pressed='true']", ".c-bills-m[aria-pressed='true']"]) {
      expect(declarations(chosen, '(forced-colors: active)').outline, chosen).toBe('3px solid Highlight');
    }
  });

  it('boxes are told apart by a fill: a card and what sits in it have no outline of their own in the dark look', () => {
    const own = {};
    root.walkRules((rule) => {
      if (rule.parent.type === 'root' && rule.selectors.length === 1 && rule.selectors[0] === '.t-dark') rule.walkDecls((d) => (own[d.prop] = d.value));
    });
    expect(own['--card-line']).toBe(own['--card']);
    expect(own['--inner-line']).toBe(own['--inner']);
    expect(declarations('.c-card')['border-radius']).toBe('22px');
  });

  it('every box that scrolls, and the page, has the slim bar: no arrows, wider under the mouse, and none drawn another way', () => {
    const bar = (part) => {
      const found = {};
      root.walkRules((rule) => {
        if (rule.parent.type === 'root' && rule.selectors.includes(`:is(.c-console, .c-lock) ::-webkit-scrollbar${part}`)) {
          // Chrome draws the page's own bar from <body>, where the app's old thin orange one is set too.
          for (const page of ['html[data-console-look]', 'html[data-console-look] body']) expect(rule.selectors, part).toContain(`${page}::-webkit-scrollbar${part}`);
          rule.walkDecls((d) => (found[d.prop] = d.value));
        }
      });
      return found;
    };
    expect(bar('')).toEqual({ width: '14px', height: '10px' });
    expect(bar('-button')).toMatchObject({ display: 'none' });
    expect(bar('-track').background).toBe('transparent');
    const edgeOf = (d) => Number.parseInt(d['border-width'] ?? d.border, 10);
    expect(bar('-thumb')['border-radius']).toBe('999px');
    expect(edgeOf(bar('-thumb'))).toBeGreaterThan(edgeOf(bar('-thumb:hover')));
    // One box setting `scrollbar-width` or `scrollbar-color` would switch the bar above off for itself. Your website's
    // three panes do on purpose: theirs is the wide one (Kd's Q13).
    const others = [];
    root.walkDecls(/^scrollbar-(width|color)$/, (d) => {
      if (d.parent.parent.type === 'atrule' && d.parent.parent.name === 'supports') return;
      if (d.value !== 'none') others.push(d.parent.selector);
    });
    expect([...new Set(others)]).toEqual(['.c-wb-body, .c-wb-scroll, .c-wb-view']);
  });

  it('a grey button keeps its own edge on every box: its fill is never the box’s', () => {
    for (const look of ['.t-dark', '.t-light']) {
      const own = {};
      root.walkRules((rule) => {
        if (rule.parent.type === 'root' && rule.selectors.length === 1 && rule.selectors[0] === look) rule.walkDecls((d) => (own[d.prop] = d.value));
      });
      const apart = (a, b) => [1, 3, 5].reduce((sum, i) => sum + Math.abs(parseInt(own[a].slice(i, i + 2), 16) - parseInt(own[b].slice(i, i + 2), 16)), 0);
      for (const box of ['--page', '--card', '--sheet', '--inner']) expect(apart('--btn', box), `${look}: on ${box}`).toBeGreaterThanOrEqual(24);
      for (const box of ['--raise', '--warn-bg', '--bad-bg', '--good-bg', '--info-bg']) expect(apart('--btn-in', box), `${look}: on ${box}`).toBeGreaterThanOrEqual(24);
    }
  });

  it('a line that opens something is lit under a mouse only: a finger leaves no line lit behind it', () => {
    expect(declarations('.c-lit:hover::before')).toEqual({});
    expect(declarations('.c-lit:hover::before', MOUSE).background).toBe('var(--raise)');
  });

  it('the new controls are full size: a list line 44, its field 48, a tick line 48, a minus and a plus 44', () => {
    expect(size(declarations('.c-pickline'))).toBe(44);
    expect(size(declarations('.c-sel'))).toBe(48);
    expect(size(declarations('.c-tickline'))).toBe(48);
    expect(size(declarations('.c-pickcard'))).toBe(48);
    expect(declarations('.c-count-btn')).toMatchObject({ width: '44px', height: '44px' });
    expect(declarations('.c-seg2 button').height).toBe('44px');
  });
});

describe('read without leaning in (Kd, 2026-11-19, V1-f): no words under 14 px', () => {
  // Only these are smaller, never under 12 px: a label in small capitals, the number in a count or
  // a tag's word, initials, the names under the phone's tab icons, and Ctrl K. `.c-s12` and
  // `.c-s13` stay for pages not yet redesigned (V2a to V11 each move theirs to 14), and the
  // Leaderboard's day letters until V9b.
  const SMALLER = {
    '.c-rail-grp': 12, // the menu's group names, small capitals
    '.c-more-grp': 12,
    '.c-eyebrow': 12,
    '.c-th': 12,
    '.c-snav-t': 12,
    '.c-count': 12,
    '.c-bell-pip': 12,
    '.c-setup-tag': 12,
    '.c-rail-av': 12,
    '.c-tab': 11, // five tab names on a folding phone's 280 px cover
    '.c-findbar-keys': 12,
    '.c-s12': 12,
    '.c-s13': 13,
    '.c-flame-head': 12, // a weekday's initial over the flames on the Leaderboard
    '.c-ov-val': 12, // the number over each week's bar on Overview
    '.c-ev-mon': 12, // an event's month in small capitals on its calendar leaf
    '.c-set-grp-t': 12, // a group's name in small capitals in Settings' side list
    '.c-grp-t': 12, // a group's name in small capitals inside a box (the Taxes box)
  };
  it('every font size in the stylesheet is 14 px or more, but the named few', () => {
    const under = [];
    root.walkDecls('font-size', (d) => {
      const px = /^(\d+(?:\.\d+)?)px$/.exec(d.value);
      if (px === null || Number(px[1]) >= 14) return;
      const allowed = d.parent.selectors.every((s) => Object.hasOwn(SMALLER, s) && Number(px[1]) >= SMALLER[s]);
      if (!allowed) under.push(`${d.parent.selector}: ${d.value}`);
    });
    expect(under).toEqual([]);
  });

  // The pages already in the third look use no size under 14 for words. Each redesign job adds its
  // own files here.
  const REDESIGNED = [
    './ChoiceCards.jsx',
    './CountInput.jsx',
    './EmptyPage.jsx',
    './LookChoice.jsx',
    './PickList.jsx',
    './StatusPill.jsx',
    './TickLine.jsx',
    '../../dev/ConsoleKit.jsx',
    '../../pages/console/PaymentsOverview.jsx',
    // 32a-i: the clock under the bar, and Staff hours.
    './StaffClock.jsx',
    '../../pages/console/StaffHours.jsx',
    // 32b-i: its Summary, the items to review, one person's classes and sessions, and who taught a class.
    '../../pages/console/StaffWork.jsx',
    '../../pages/console/StaffWorkReview.jsx',
    '../../pages/console/StaffWorkLists.jsx',
    '../../pages/console/TaughtBox.jsx',
    './ConsoleLayout.jsx',
    './ConsolePageGuard.jsx',
    './ConsoleSearch.jsx',
    '../../pages/console/More.jsx',
    './MenuCount.jsx',
    './SetupTag.jsx',
    // V2a-i: a member's page, and the boxes of its first and third columns.
    '../../pages/console/MemberListPerson.jsx',
    '../../pages/console/MemberNotes.jsx',
    '../../pages/console/DeskWaiver.jsx',
    '../../pages/console/MemberPurchases.jsx',
    '../../pages/console/MemberPayer.jsx',
    '../../pages/console/MemberCard.jsx',
    '../../pages/console/MealPlanGiving.jsx',
    // 24c: Fitness plans, its Meal plans and Run plans tabs.
    '../../pages/console/MealPlans.jsx',
    '../../pages/console/MealPlanMealBox.jsx',
    '../../pages/console/RunPlans.jsx',
    '../../pages/console/PlanTabs.jsx',
    // V2a-ii: Memberships and bills, and the boxes drawn inside them.
    '../../pages/console/MemberMemberships.jsx',
    '../../pages/console/BillsYear.jsx',
    '../../pages/console/MembershipAgreement.jsx',
    '../../pages/console/SignParts.jsx',
    '../../pages/console/ContactText.jsx',
    '../../pages/console/MembershipChoice.jsx',
    '../../pages/console/MembershipDiscount.jsx',
    '../../pages/console/AppBuying.jsx',
    '../../pages/console/FriendGift.jsx',
    '../../pages/console/TerminalPayBox.jsx',
    '../../pages/console/CardRefundBox.jsx',
    '../../pages/console/ChargebackLines.jsx',
    './PtSessionsEnding.jsx',
    './ReceiptBox.jsx',
    './MoreMenu.jsx',
    // V2b-i: the panel from the right that Add member, Edit, Add and Change membership open in.
    './ConsoleBoxes.jsx',
    // V2b-ii: Refund to card's wait on the Terminal, now in the middle.
    '../../pages/console/TerminalRefundWait.jsx',
    // V3a-i: Members, Your list, its quick filters and the Filter from the right.
    '../../pages/console/MemberListPanel.jsx',
    // V3a-ii: the boxes the Members bar opens, in the middle.
    '../../pages/console/MemberListRemove.jsx',
    '../../pages/console/MemberListDelete.jsx',
    '../../pages/console/MemberListTags.jsx',
    '../../pages/console/MemberListMessage.jsx',
    // 28b: the ready-made messages the Send message box opens.
    '../../pages/console/MessageReadyMade.jsx',
    '../../pages/console/MemberListCardAsk.jsx',
    '../../pages/console/MemberListInvite.jsx',
    // V3b-i: In the app, a person opened from it, Waiting to join, and Sent messages' own page.
    '../../pages/console/Members.jsx',
    '../../pages/console/ApplicationsQueue.jsx',
    '../../pages/console/MembersSentMessages.jsx',
    // V3b-ii: Staff, a staff member's panel, Invite staff, and Staff activity.
    '../../pages/console/MembersStaffTab.jsx',
    '../../pages/console/MembersStaffPanels.jsx',
    '../../pages/console/StaffActivity.jsx',
    // V4a-i: Sell's tabs, the Register's till, Sell a membership and Today's sales.
    '../../pages/console/Sell.jsx',
    '../../pages/console/SaleRefunds.jsx',
    '../../pages/console/SellProducts.jsx',
    '../../pages/console/TaxRates.jsx',
    '../../pages/console/SellDiscounts.jsx',
    // V4b-i: Memberships' price list, its tabs, who gets a membership and Billing rules.
    '../../pages/console/Memberships.jsx',
    '../../pages/console/MembershipDiscounts.jsx',
    './MembershipTypesPanel.jsx',
    './MembershipFromList.jsx',
    './BillSettingsCard.jsx',
    // V5-a: Overview, Getting started, today's check-ins, the chart, Streaks, Last 7 days.
    '../../pages/console/Overview.jsx',
    './OverviewNumbers.jsx',
    './StartHereCard.jsx',
    './OnARollPanel.jsx',
    './LastSevenDays.jsx',
    './CoOwnerRequest.jsx',
    './BringMembersInCard.jsx',
    // V5-b: Overview's money boxes and the plan box.
    './OverviewMoneyBox.jsx',
    './FailedPaymentsCard.jsx',
    './RefundsToReviewCard.jsx',
    './AppPaymentChecksCard.jsx',
    './AppCancelsCard.jsx',
    './ChargebacksCard.jsx',
    './TrialCard.jsx',
    // V5-c: the banner above every page, the plan prompt, Choose a plan and Change size, the size question.
    './ConsoleBanner.jsx',
    './PlanModal.jsx',
    './PlanChoiceDialog.jsx',
    './SizeDecisionPrompt.jsx',
    './ManagePaymentButton.jsx',
    './RazorpayPlanActions.jsx',
    './ListDownload.jsx',
    './PaymentsDownloadAll.jsx',
    // V5-d: getting in — your organisations, a staff invitation, creating a business, signing in.
    '../../pages/console/ConsoleHome.jsx',
    './StaffInvitations.jsx',
    '../../pages/console/NewGym.jsx',
    '../../pages/Login.jsx',
    '../../pages/StaffInvitationLink.jsx',
    // A member's invitation link, drawn as the staff one is (the member web taken out, 2026-12-07).
    '../../pages/InvitationLink.jsx',
    // V6: Leads, a lead's panel, Delete leads, Import leads, Your gym page, At risk.
    '../../pages/console/Leads.jsx',
    '../../pages/console/LeadSheet.jsx',
    '../../pages/console/LeadsDelete.jsx',
    '../../pages/console/LeadFileImport.jsx',
    // Q3: Your website, built full screen a question at a time, its look and colour, and what its parts are changed with.
    '../../pages/console/GymPageEditor.jsx',
    '../../pages/console/GymPageParts.jsx',
    '../../pages/console/GymPageLook.jsx',
    '../../pages/console/AtRisk.jsx',
    // V7: Attendance and the front desk.
    '../../pages/console/Attendance.jsx',
    '../../pages/console/AttendanceCheckIn.jsx',
    '../../pages/checkin/CheckinDesk.jsx',
    '../../pages/checkin/DeskCamera.jsx',
    // V8: Classes, the Calendar, personal training, and the boxes they open.
    '../../pages/console/Classes.jsx',
    '../../pages/console/ClassWeek.jsx',
    '../../pages/console/ClassFields.jsx',
    '../../pages/console/ClassOnline.jsx',
    '../../pages/console/PersonalTraining.jsx',
    './ClassBookingsList.jsx',
    './BookingsEndBox.jsx',
    './TrainerSessionsBox.jsx',
    './BookingRulesLine.jsx',
    './TimePick.jsx',
    './DatePick.jsx',
    // V9a: Updates, a post's comments and reactions, a person's posts, Events and who's coming.
    '../../pages/console/Updates.jsx',
    '../../pages/console/UpdatesPostCard.jsx',
    '../../pages/console/UpdatesComments.jsx',
    '../../pages/console/PostReactions.jsx',
    '../../pages/console/PersonPosts.jsx',
    '../../pages/console/UpdatesPhotos.jsx',
    '../../pages/console/UpdatesAskedPhotos.jsx',
    '../../pages/console/CoveredPhoto.jsx',
    '../../pages/console/Events.jsx',
    './EventPeople.jsx',
    // V9b: Challenges, a challenge's form and board, the Leaderboard and one person on it.
    '../../pages/console/Challenges.jsx',
    '../../pages/console/Leaderboard.jsx',
    '../../pages/console/LeaderboardPerson.jsx',
    // V10: Reports, its charts and Export payments.
    '../../pages/console/Reports.jsx',
    '../../pages/console/ReportCharts.jsx',
    '../../pages/console/ReportAttendanceCharts.jsx',
    '../../pages/console/PaymentsDownload.jsx',
    // V11-a: Settings, its side list, Gym details, Opening hours and How members reach you.
    '../../pages/console/Settings.jsx',
    './SettingsSection.jsx',
    './settingsSectionState.js',
    './GymDetailsPanel.jsx',
    './OpeningHoursPanel.jsx',
    './MemberContactPanel.jsx',
    // V11-b: Payments and its Square Terminals.
    './PaymentsPanel.jsx',
    './SquareTerminals.jsx',
    // V11-c: Automatic messages, Refer a friend and Follow-up emails to leads.
    './MessageSettingsPanel.jsx',
    './ReferralPanel.jsx',
    './LeadEmailsPanel.jsx',
    // V11-d: Booking rules, Check-in devices, Who can check in and Waiver.
    './BookingSettingsPanel.jsx',
    './CheckinDevicesPanel.jsx',
    './CheckinRulesPanel.jsx',
    './WaiverPanel.jsx',
    './SettingsNames.jsx',
    // V11-e: Membership agreements, Signed forms of deleted members and Your account.
    './AgreementPanel.jsx',
    './OtherAgreementForm.jsx',
    './AgreementBookingsPart.jsx',
    './DeletedFormsPanel.jsx',
    '../../pages/console/Account.jsx',
    // V11-f: the last of the old look: Share the invitation, the page after Connect Square, Overview's join codes.
    '../../pages/console/ShareInvite.jsx',
    '../../pages/console/SquareReturn.jsx',
    // Confirm it's you and the page an owner alert email opens (owner alerts).
    './FreshCode.jsx',
    '../../pages/OwnerAlert.jsx',
    // The page a new sign-in alert email opens (2026-12-06).
    '../../pages/SignInAlert.jsx',
    './JoinCodeCard.jsx',
    './JoinCodesPanel.jsx',
  ];
  // V3a-ii: a member's page opened from Invite to app dims the box in the middle under it too.
  it("a cover drawn after a box in the middle is over that box, and a panel after it is over the cover", () => {
    const z = (sel) => {
      let found = null;
      root.walkRules((r) => {
        if (r.parent.type === 'root' && r.selectors.includes(sel)) r.walkDecls('z-index', (d) => (found = Number(d.value)));
      });
      return found;
    };
    expect(z('.c-ask ~ .c-scrim')).toBeGreaterThanOrEqual(z('.c-ask'));
    expect(z('.c-panel')).toBeGreaterThanOrEqual(z('.c-ask ~ .c-scrim'));
  });

  // Kd at V7's click-through: a busy day never stretches the page (CLAUDE.md §4). jsdom draws no CSS, so the
  // rules that keep Today's check-ins to the window are checked here, under their own screen widths.
  it("Today's check-ins scrolls inside its box beside Check in, and shows the latest few one under the other", () => {
    const under = (params, selector) => {
      const found = {};
      root.walkAtRules('media', (at) => {
        if (at.params.replace(/\s+/g, ' ') !== params) return;
        at.walkRules((r) => {
          if (r.selectors.includes(selector)) r.walkDecls((d) => (found[d.prop] = d.value));
        });
      });
      return found;
    };
    const beside = under('(min-width: 1180px)', '.c-attend-today');
    expect(beside['overflow-y']).toBe('auto');
    expect(beside['max-height']).toMatch(/100vh/);
    expect(under('(min-width: 1180px)', '.c-attend-all').display).toBe('none');
    expect(under('(max-width: 1179px)', '.c-attend-later').display).toBe('none');
  });

  // V8: the Calendar's week, a class's time slots and archived classes, and a day of personal training never
  // stretch the page: beside something else they scroll inside their box, never taller than the window; one under
  // the other, the first few show until View all.
  it('the Calendar, Classes and personal training keep a busy list inside its box', () => {
    const under = (params, selector) => {
      const found = {};
      root.walkAtRules('media', (at) => {
        if (at.params.replace(/\s+/g, ' ') !== params) return;
        at.walkRules((r) => {
          if (r.selectors.includes(selector)) r.walkDecls((d) => (found[d.prop] = d.value));
        });
      });
      return found;
    };
    for (const [wide, narrow, box, all, later] of [
      ['(min-width: 1024px)', '(max-width: 1023px)', '.c-week-scroll', '.c-week-all', '.c-week-later'],
      ['(min-width: 1280px)', '(max-width: 1279px)', '.c-cls-many', '.c-cls-all', '.c-cls-later'],
      ['(min-width: 1024px)', '(max-width: 1023px)', '.c-pt-many', '.c-pt-all', '.c-pt-later'],
    ]) {
      expect(under(wide, box)['overflow-y'], box).toBe('auto');
      expect(under(wide, box)['max-height'], box).toMatch(/100vh/);
      expect(under(wide, all).display, all).toBe('none');
      expect(under(narrow, later).display, later).toBe('none');
    }
  });

  // V9a: who is stopped from posting beside the posts, and who's coming beside the waitlist, never stretch the page;
  // who reacted scrolls inside its box at every width.
  it('Updates, Events and the Leaderboard keep a busy list inside its box', () => {
    const under = (params, selector) => {
      const found = {};
      root.walkAtRules('media', (at) => {
        if (at.params.replace(/\s+/g, ' ') !== params) return;
        at.walkRules((r) => {
          if (r.selectors.includes(selector)) r.walkDecls((d) => (found[d.prop] = d.value));
        });
      });
      return found;
    };
    for (const [wide, narrow, box, all, later] of [
      ['(min-width: 1180px)', '(max-width: 1179px)', '.c-upd-many', '.c-upd-all', '.c-upd-later'],
      ['(min-width: 1024px)', '(max-width: 1023px)', '.c-ev-many', '.c-ev-all', '.c-ev-later'],
      ['(min-width: 1280px)', '(max-width: 1279px)', '.c-lb-many', '.c-lb-all', '.c-lb-later'],
    ]) {
      expect(under(wide, box)['overflow-y'], box).toBe('auto');
      expect(under(wide, box)['max-height'], box).toMatch(/100vh/);
      expect(under(wide, all).display, all).toBe('none');
      expect(under(narrow, later).display, later).toBe('none');
    }
    expect(declarations('.c-upd-who')['overflow-y']).toBe('auto');
    // V9b: a form's or a board's buttons at the end of the page stay at the foot of the window; the Leaderboard's
    // column names are read at 14 px.
    expect(declarations('.c-save-stuck').position).toBe('sticky');
    expect(declarations('.c-chl-slot:empty').display).toBe('none');
    expect(declarations('.c-com .c-th')['font-size']).toBe('14px');
  });

  // V10: a Reports table opened with View all scrolls inside its box under its column names, never taller than the
  // window, at every width; the row On this page stays at the top of a phone or tablet, wherever on the page.
  it('Reports keeps a long table inside its box, and its side list in reach', () => {
    expect(declarations('.c-rep-many')['overflow-y']).toBe('auto');
    expect(declarations('.c-rep-many')['max-height']).toMatch(/100vh/);
    expect(declarations('.c-rep-many thead th').position).toBe('sticky');
    expect(declarations('.c-rep-side .c-snav-wrap', '(max-width: 1023px)').position).toBe('sticky');
    expect(declarations('.c-rep-side .c-th')['font-size']).toBe('14px');
  });

  // V11-c: a switch in Settings is 44 px to press, its track drawn 26 px inside it; a visits chip 44 on a touch screen.
  it('a switch in Settings is 44 px to press', () => {
    expect(declarations('.c-set-card .c-switch')).toMatchObject({ height: '44px', background: 'transparent' });
    expect(declarations('.c-set-card .c-switch::before')).toMatchObject({ height: '26px', background: 'var(--raise-line)' });
    expect(declarations('.c-set-card .c-switch-on::before').background).toBe('var(--accent)');
    expect(declarations('.c-set-card .c-chip', '(pointer: coarse), (max-width: 767px)')['min-height']).toBe('44px');
  });

  // V11-d: a part's heading in a Settings section (Classes, Overdue payments) is orange small capitals, apart from its rules (Kd, 2026-11-29).
  it('a part heading in Settings is orange small capitals', () => {
    expect(declarations('.c-setbk-h')).toMatchObject({ color: 'var(--link)', 'text-transform': 'uppercase', 'font-weight': '700' });
  });

  // V11-d: up to 20 devices and up to 500 names scroll inside their own box, never taller than the window; Save stays at
  // the window's foot.
  it('the devices and the names scroll in their own box, and Save stays pinned', () => {
    expect(declarations('.c-setdev-list')).toMatchObject({ 'max-height': 'min(560px, 65vh)', 'overflow-y': 'auto' });
    expect(declarations('.c-setnames-all')).toMatchObject({ 'max-height': 'min(420px, 60vh)', 'overflow-y': 'auto' });
    expect(declarations('.c-box-foot')).toMatchObject({ position: 'sticky', bottom: '64px' });
  });

  // Q9-a: a tick on Your website that cannot be pressed yet keeps words a person can read, in the switched-off colour
  // (4.5 to 1, measured above); only its square is greyed.
  it('a website tick that cannot be pressed yet keeps its words readable: only its square is greyed', () => {
    expect(declarations('.c-wb-tick:disabled').opacity).toBeUndefined();
    expect(declarations('.c-wb-tick:disabled .c-check').opacity).toBe('0.5');
    expect(declarations('.c-wb-tick:disabled .c-t1').color).toBe('var(--dis-t)');
    expect(declarations('.c-wb-tick:disabled .c-hint').color).toBe('var(--dis-t)');
  });

  // V11-e: the other agreements, the memberships to tick (up to 60) and the kept forms (50 a page, Show more) each
  // scroll inside their own box, never taller than the window; with an agreement open its list grows to nearly the
  // window's height and the form's Save is pinned at the box's foot; a signed form's terms scroll inside it.
  it('the agreements, the memberships to tick and the kept forms scroll in their own box', () => {
    expect(declarations('.c-setag-list')).toMatchObject({ 'max-height': 'min(560px, 65vh)', 'overflow-y': 'auto' });
    expect(declarations('.c-setag-list:has(.c-setag-form)')['max-height']).toBe('calc(100dvh - 120px)');
    expect(declarations('.c-setag-list .c-box-foot').bottom).toBe('0');
    expect(declarations('.c-setag-ticks')).toMatchObject({ 'max-height': 'min(360px, 45vh)', 'overflow-y': 'auto' });
    expect(declarations('.c-setdf-list')).toMatchObject({ 'max-height': 'min(620px, 70vh)', 'overflow-y': 'auto' });
    expect(declarations('.c-setdf-terms')).toMatchObject({ 'max-height': 'min(320px, 40vh)', 'overflow-y': 'auto' });
    expect(declarations('.c-acct-owned')).toMatchObject({ 'max-height': 'min(480px, 60vh)', 'overflow-y': 'auto' });
  });

  // V11-f: up to 100 join codes scroll inside their own box, never taller than the window; on a tablet or a phone
  // the first 3 show until View all, which a laptop does not need; every button is 44 px on a touch screen.
  it('the join codes scroll in their own box, the first few on a tablet or a phone until View all', () => {
    expect(declarations('.c-jcodes-list')).toMatchObject({ 'max-height': 'min(560px, 65vh)', 'overflow-y': 'auto' });
    expect(declarations('.c-jcodes-more', '(min-width: 1024px)').display).toBe('none');
    expect(declarations('.c-jcodes-later', '(max-width: 1023px)').display).toBe('none');
    expect(declarations('.c-jcodes .c-btn', '(pointer: coarse)')['min-height']).toBe('44px');
    expect(declarations('.c-jcodes .c-btn-sm', '(pointer: coarse)').height).toBe('44px');
  });

  // V11-f: a long email address in a question on a member's page (Share the invitation, Invite again) breaks
  // inside the box rather than running past its edge on a narrow phone. `break-word`, not `anywhere`, which would
  // shrink every question box sized by its words.
  it("a question's long words break inside it, without changing any box's size", () => {
    expect(declarations('.c-inbox')['overflow-wrap']).toBe('break-word');
  });

  // V11-f, found by the walk: a join code's Limits or New code, opened, comes into the window clear of a phone's tabs
  // (it stopped under them at 430x932 and 540x720); Share's words shrink in a short window so Copy and Back stay in it.
  it('an opened join code form clears the phone tabs, and Share fits a short window', () => {
    expect(declarations('.c-jcodes-edit', '(max-width: 767px)')['scroll-margin']).toBe('72px 0 84px');
    expect(declarations('.c-share-words')['max-height']).toBe('max(66px, calc(100dvh - 320px))');
    // A day is as big for a mouse as for a thumb (33c), and seven of them fit the calendar: 7 of 44, 6 gaps of 4, its edges.
    expect(declarations('.c-dp-day').height).toBe('44px');
    expect(declarations('.c-dp-nav')).toMatchObject({ width: '44px', height: '44px' });
    expect(Number.parseInt(declarations('.c-dp-cal').width, 10)).toBeGreaterThanOrEqual(7 * 44 + 6 * 4 + 2 * 12 + 2);
    // A year is one word in its list, and on a 280 px cover it goes under the month, so both arrows stay in the calendar.
    expect(declarations('.c-dp-year .c-pickline')['white-space']).toBe('nowrap');
    expect(declarations('.c-dp-title', '(max-width: 319px)')['flex-direction']).toBe('column');
  });

  it.each(REDESIGNED)('%s has no 12 or 13 px words', (file) => {
    const text = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8');
    expect(text.match(/\bc-s1[23]\b|fontSize: '?1[0-3](px)?'?\b/g) ?? []).toEqual([]);
  });

  // 33c: the browser's own list, dots, ticks, number arrows, date box and clock are drawn by nobody but the shared pieces.
  it("no console screen draws the browser's own controls", () => {
    const dir = (rel) => fileURLToPath(new URL(rel, import.meta.url));
    const shared = ['./ChoiceCards.jsx', './PayWays.jsx', './PickList.jsx', './TickBox.jsx', './TickLine.jsx', './TimePick.jsx'];
    const found = [
      ...readdirSync(dir('./')).map((n) => `./${n}`),
      ...readdirSync(dir('../../pages/console/')).map((n) => `../../pages/console/${n}`),
    ]
      .filter((n) => /\.jsx$/.test(n) && !/\.test\./.test(n) && !shared.includes(n))
      .filter((n) => /<select\b|\btype=["'{]+(radio|checkbox|number|date|time|datetime-local|month|week)["'}]/.test(readFileSync(dir(n), 'utf8')));
    expect(found).toEqual([]);
  });

  // 33c: a question that opens in the page (no `aria-modal`: it is not over the page) brings its answer buttons into sight.
  it('a question that opens in the page comes into sight', () => {
    // The whole tag, also where an arrow function or a comparison in it has a ">" of its own.
    const tagAt = (text, start) => {
      let depth = 0;
      let quote = '';
      for (let i = start; i < text.length; i += 1) {
        const c = text[i];
        if (quote !== '') quote = c === quote ? '' : quote;
        else if (c === '"' || c === '`' || (c === "'" && depth > 0)) quote = c;
        else if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        else if (c === '>' && depth === 0) return text.slice(start, i + 1);
      }
      return text.slice(start);
    };
    const unseen = (text) =>
      [...text.matchAll(/<(?:div|section|form)\b/g)]
        .map((at) => tagAt(text, at.index))
        .filter((tag) => /role="(?:dialog|alertdialog)"|aria-label=\{(?:box|stop)\.title\}/.test(tag))
        .filter((tag) => !/aria-modal|ref=\{intoView\}/.test(tag));
    // The check itself: an arrow function before the role hides nothing, and another ref is not enough.
    expect(unseen('<div onClick={() => close()} role="dialog">')).toHaveLength(1);
    expect(unseen('<div ref={box} role="alertdialog">')).toHaveLength(1);
    expect(unseen('<div onClick={() => close()} ref={intoView} role="dialog">')).toEqual([]);
    const dir = (rel) => fileURLToPath(new URL(rel, import.meta.url));
    const files = [
      ...readdirSync(dir('./')).map((n) => `./${n}`),
      ...readdirSync(dir('../../pages/console/')).map((n) => `../../pages/console/${n}`),
    ].filter((n) => /\.jsx$/.test(n) && !/\.test\./.test(n) && !['./DatePick.jsx', './ConsoleBoxes.jsx'].includes(n));
    const hidden = files.flatMap((n) => unseen(readFileSync(dir(n), 'utf8')).map((tag) => `${n}: ${tag}`));
    expect(hidden).toEqual([]);
  });

  // 33c-ii: Square's ways can come while a payment's form is open. Places as wide as the box allows, however many ways there
  // are (`auto-fill`), leave Cash where it was; `auto-fit`, or a column for each way, would move it under the finger.
  it("a payment form's ways keep their width and place when another comes, and are two to a line at the least", () => {
    const columns = [];
    root.walkRules('.c-ways-kept', (rule) => rule.walkDecls('grid-template-columns', (d) => columns.push(d.value)));
    expect(columns).toHaveLength(1);
    expect(columns[0]).toMatch(/^repeat\(auto-fill, minmax\(min\(calc\(50% - 4px\), \d+px\), 1fr\)\)$/);
    expect(columns[0]).not.toContain('--ways');
  });

  // V11-f: no console screen writes the old look's fixed white or orange. Only the shared loading and failed lines, which
  // keep the old look for a caller outside the console, may.
  it("no console screen writes the old look's fixed white or orange", () => {
    const dir = (rel) => fileURLToPath(new URL(rel, import.meta.url));
    const files = [
      ...readdirSync(dir('./')).map((n) => `./${n}`),
      ...readdirSync(dir('../../pages/console/')).map((n) => `../../pages/console/${n}`),
    ].filter((n) => /\.jsx$/.test(n) && !/\.test\./.test(n));
    const kept = ['./ConsoleStates.jsx'];
    const found = files
      .filter((n) => !kept.includes(n))
      .filter((n) => /rgba\(255, ?255, ?255|#FF8A1F|#121110|#0A0908/i.test(readFileSync(dir(n), 'utf8')));
    expect(found).toEqual([]);
  });
});
