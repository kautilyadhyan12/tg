// ONE WORD FOR THE BUSINESS (ROADMAP 33f-i): the console, the shared words and the server's own replies called it an
// "organisation" on some pages and a business, or its own kind's word, on the rest. Whatever a person can read is looked for in
// the source itself, so a new sentence is caught too: everything but the comments, which nobody using the app reads.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));
const SOURCES = ['apps/web/src', 'packages/shared/src', 'apps/api/src'];
/** The legal documents use the word as the law does, of any organisation; the maps' height data comes with a notice to be
 *  shown word for word. */
const LEFT_ALONE = /^packages\/shared\/src\/(legal[A-Za-z]*|runClimb)\.ts$/;
const WORD = /\borgani[sz]ations?\b/i;

const sources = SOURCES.flatMap((from) =>
  readdirSync(join(ROOT, from), { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile() && /\.(jsx?|ts)$/.test(one.name) && !/\.test\./.test(one.name))
    .map((one) => relative(ROOT, join(one.parentPath, one.name)).replaceAll('\\', '/')),
);

/** A file's lines with its comments taken out: a line that is one, a block, and what follows " // ". */
const readable = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ''))
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|\s)\/\/ .*$/, ''));

describe('the business is never called an organisation', () => {
  it('reads the console, the shared words and the server', () => {
    for (const from of SOURCES) expect(sources.filter((one) => one.startsWith(`${from}/`)).length, from).toBeGreaterThan(100);
    expect(readable("a('Your organisations'); // an organisation\r\n/* organisation */\r\n  // organisation").filter((line) => WORD.test(line))).toHaveLength(1);
  });

  it('in no sentence', () => {
    const found = sources
      .filter((one) => !LEFT_ALONE.test(one))
      .flatMap((one) => readable(readFileSync(join(ROOT, one), 'utf8')).flatMap((line, i) => (WORD.test(line) ? [`${one}:${i + 1} ${line.trim()}`] : [])));
    expect(found).toEqual([]);
  });
});

// The word table's other old words (spec Part 3 §17.11), each with a sentence it was in. A word that still has a use of its own is
// looked for only where it named the old thing: "How many" as a sale's own label, never "How many classes".
const OLD = [
  ['Getting started', /Start here/, "'Hid Start here'"],
  ['Check in', /Check someone in/, "'Check someone in'"],
  ['Needs attention', /Needs you\b/, '<h2>Needs you</h2>'],
  ['Revenue today', /Taken today|Nothing taken yet/, "'Nothing taken yet today.'"],
  ["Today's check-ins", /Who came today/, "'Who came today'"],
  ['Attendance · unique visitors', /Who(&apos;|['’])s turning up|visits and different people|[Uu]nique members/, "'Unique members'"],
  ['Streaks', /On a roll/, "'On a roll'"],
  ['due', /\bleft to pay\b/, "'£5.00 left to pay'"],
  ['Change payer', /Choose who pays/, "'Choose who pays'"],
  ['Purchases', /Bought at the desk/, "'Bought at the desk'"],
  ['Enter card manually', /Type card instead/, "'Type card instead'"],
  ['Pause autopay', /automatic payments (are )?paused|Pause automatic payments/, "'Pause automatic payments'"],
  ['Assign meal plan', /Give a meal plan/, "'Give a meal plan'"],
  ['Quick filters', /Quick picks/, "'Quick picks'"],
  ['Business console', /Organisation console|Gym console/, "'Gym console'"],
  ['Type of business', /What is it\?/, 'aria-label="What is it?"'],
  ['Business details', /['">]About it['"<]/, "title: 'About it'"],
  ['automatically', /\b(ticked|turns?|done|sent|stops?|starts?|ends?) by itself\b/, "'ticked by itself'"],
  ['Opening hours', /When we(&apos;|['’])re open/, "'When we’re open'"],
  ['Contact details', /How members reach you/, "'How members reach you'"],
  ['Price list', /['">]What you sell['"<]/, '<h2>What you sell</h2>'],
  ['Quantity', /['">]How many['"<]/, 'label="How many"'],
  ['Record a refund', /[Nn]ote (a|the|that|this) refund/, "'then note the refund here.'"],
  ['Source', /Heard of (you|us) from/, "'Heard of you from'"],
  ['Add a video link', /Make it online/, "'Make it online'"],
  ['Sign in or create an account', /Get started\./, '<h1>Get started.</h1>'],
  ['Time zone', /\bTimezone\b/, "'Timezone'"],
  ['right away', /straight away/, "'sees it straight away.'"],
  ['your list', /\byour Members list\b/, "'on your Members list'"],
  ['a recurring membership', /repeating memberships?\b/, "'a repeating membership'"],
];

describe('an old word of the table never comes back', () => {
  const lines = sources.filter((one) => !LEFT_ALONE.test(one)).map((one) => [one, readable(readFileSync(join(ROOT, one), 'utf8'))]);
  it.each(OLD)('it is "%s" now', (_is, was, example) => {
    // The pattern finds the sentence it is there for, so an empty answer below means what it says.
    expect(was.test(example)).toBe(true);
    expect(lines.flatMap(([one, text]) => text.flatMap((line, i) => (was.test(line) ? [`${one}:${i + 1} ${line.trim()}`] : [])))).toEqual([]);
  });
});
