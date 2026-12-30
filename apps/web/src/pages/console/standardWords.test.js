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
