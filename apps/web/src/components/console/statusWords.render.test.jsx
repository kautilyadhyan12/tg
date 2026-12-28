// THE WORST THING THE NEW LOOK COULD DO TO A PERSON (33b): "Overdue" said by a colour alone, or in words nobody
// can read. Every status the Members list can give is drawn here with its word, and every pill's colours are
// measured in both looks.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { cwd } from 'node:process';
import { cleanup, render } from '@testing-library/react';
import postcss from 'postcss';
import { afterEach, describe, expect, it } from 'vitest';
import { HELD_PAYMENT_WORDS, HELD_STATUS_WORDS, MEMBER_LIST_OVERDUE_WORD } from '@app/shared';
import StatusPill from './StatusPill';
import { memberStatus } from '../../pages/console/memberStatus';

afterEach(cleanup);

const css = postcss.parse(readFileSync(resolve(cwd(), 'src/components/console/console.css'), 'utf8'));

function own(selector) {
  const found = {};
  css.walkRules((rule) => {
    if (rule.parent.type === 'root' && rule.selectors.includes(selector)) rule.walkDecls((d) => (found[d.prop] = d.value));
  });
  return found;
}

const channel = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("a member's status is always a word", () => {
  const statuses = [null, ...Object.values(HELD_STATUS_WORDS), 'Paused until June', 'OVERDUE (3 mths)'];
  const payments = [
    { payment: null, owes: false, overdue: false },
    { payment: HELD_PAYMENT_WORDS.paid, owes: false, overdue: false },
    { payment: HELD_PAYMENT_WORDS.free, owes: false, overdue: false },
    { payment: HELD_PAYMENT_WORDS.later, owes: false, overdue: false },
    { payment: HELD_PAYMENT_WORDS.due, owes: true, overdue: false },
    { payment: MEMBER_LIST_OVERDUE_WORD, owes: true, overdue: true },
    // The gym's own words, from its file.
    { payment: 'Defaulter', owes: false, overdue: false },
  ];
  const every = statuses.flatMap((status) => payments.map((p) => ({ status, ...p })));

  it.each(every)('$status with $payment', (cells) => {
    const { status, pay } = memberStatus(cells, false);
    // Whatever the row says, both words are on it.
    const said = [status?.words, pay?.words].filter(Boolean).join(' · ');
    for (const word of [cells.status, cells.payment]) if (word !== null) expect(said).toContain(word);
    for (const pill of [status, pay]) {
      if (pill === null) continue;
      const { container } = render(<StatusPill tone={pill.tone}>{pill.words}</StatusPill>);
      expect(container.textContent).toBe(pill.words);
      cleanup();
    }
    // Money owed is never on a calm colour, and never folded into the status beside it.
    if (cells.owes) expect(pay?.tone).toBe(cells.overdue ? 'bad' : 'warn');
    // A word the app does not know is said plainly: no colour is guessed for it.
    if (cells.status !== null && !Object.values(HELD_STATUS_WORDS).includes(cells.status)) expect(status?.tone).toBe('plain');
  });

  it.each([null, undefined, '', '   ', false])('a pill with no word (%j) is not drawn at all, rather than a dot alone', (nothing) => {
    const { container } = render(<StatusPill tone="bad">{nothing}</StatusPill>);
    expect(container.innerHTML).toBe('');
  });

  it('no page draws a tag with nothing in it', () => {
    const empty = [];
    for (const rel of ['components/console', 'pages/console', 'pages/checkin', 'pages/admin']) {
      const dir = `${resolve(cwd(), 'src', rel)}/`;
      for (const name of readdirSync(dir).filter((n) => n.endsWith('.jsx') && !n.includes('.test.'))) {
        const text = readFileSync(dir + name, 'utf8');
        for (const m of text.matchAll(/<(\w+)[^<>]*className=(?:"|\{`)c-tag[^<>]*?(\/>|>\s*<\/\1>)/g)) empty.push(`${name}: ${m[0]}`);
      }
    }
    expect(empty).toEqual([]);
  });
});

describe.each(['.t-dark', '.t-light'])('the words on a status can be read, %s', (look) => {
  const name = (value) => /^var\((--[\w-]+)\)$/.exec(value ?? '')?.[1];
  it.each(['good', 'warn', 'bad', 'info', 'plain', 'soft'])('%s', (tone) => {
    const pill = own(`.c-tag-${tone}`);
    const colours = own(look);
    const words = colours[name(pill.color)];
    const under = colours[name(pill.background)];
    expect(words, 'its words have a colour of the look').toMatch(/^#[0-9A-F]{6}$/i);
    expect(under, 'its fill has one too').toMatch(/^#[0-9A-F]{6}$/i);
    expect(ratio(words, under)).toBeGreaterThanOrEqual(7);
  });

  it('the size and the dot: 14 px words, and the dot is beside the word, never in its place', () => {
    expect(own('.c-tag')['font-size']).toBe('14px');
    const dots = [];
    css.walkRules((rule) => {
      if (rule.selectors.some((s) => /c-tag-good.*c-tag-bad.*::before$/.test(s))) rule.walkDecls('content', (d) => dots.push(d.value));
    });
    // Drawn by the stylesheet beside what the page wrote, so it says nothing to a screen reader.
    expect(new Set(dots)).toEqual(new Set(["''"]));
  });
});
