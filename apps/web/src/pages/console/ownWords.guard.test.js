// A STUDIO'S PEOPLE ARE CLIENTS (ROADMAP 33f-ii): every console sentence that says "member" goes through `say`
// (utils/ownWords.js), so a studio, a trainer and a clinic read their own word. The sentences are read out of the source
// itself, so a new one is caught too.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../', import.meta.url));
/** The words a business can start its own public page with: they are about its visitors, and its own to change. */
const LEFT_ALONE = ['pages/console/pageWords.js'];
/** Sentences kept as a constant, read before anybody's business is known: each is passed through `say` where it is drawn. */
const SAID_WHERE_DRAWN = [
  'UNSIGNED_BOOKING_INTRO', 'AGREEMENTS_ABOUT', 'OVERDUE_BOOKING_HINT', 'WHO_CHOICES', 'ONLINE_HELP', 'ONLINE_IPHONE', 'NO_PAYMENTS_LINE', 'DELETE_WHAT_HAPPENS', 'STAY_WHY',
  'TEXT_FIELDS', 'MESSAGE_KIND_CHOICES', 'MESSAGE_KIND_LINES', 'NAME_PLACE', 'SQUARE_HEADING', 'SQUARE_INTRO', 'TERMINALS_HOW', 'PRACTICE_TERMINAL_WORDS', 'RECONNECT_FOR',
  'ASK_CARDS_WORDS', 'GROUPS', 'NO_SELLING_LINE', 'CHARGE_GROUPS', 'PRACTICE_PAYMENT_WORDS',
];
/** Constants no page draws as the business's own: what each kind of business is, on the page that makes one, and what
 *  search answers to. */
const NOT_ITS_OWN = ['ORG_TYPE_CHOICES', 'PAGE_WORDS', 'NEW_WORDS'];

const isSentence = (text) => {
  const words = text.replace(/\s+/g, ' ').trim();
  const about = words.replace(/\b(staff|team) members?\b|\bmembers? of staff\b/gi, '');
  return /(?<![\w-])members?(?![\w-])/i.test(about) && (/\s/.test(words) || /^[A-Z][a-z]+$/.test(words)) && !/^[a-z0-9_\-./:?=&]+$/.test(words);
};

const FUNCTIONS = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'];
const rule = {
  create(context) {
    const check = (node, text) => {
      if (!isSentence(text)) return;
      const up = node.parent;
      if (up.type === 'CallExpression' && up.callee.name === 'say') return;
      if (up.type === 'TaggedTemplateExpression' && up.tag.name === 'say') return;
      // The gym's own word as a function's default, for a caller that gives none.
      if (/^members?$/i.test(text) && context.sourceCode.getAncestors(node).some((at) => at.type === 'AssignmentPattern')) return;
      if (up.type === 'ImportDeclaration' || (up.type === 'Property' && up.key === node && up.value !== node)) return;
      let constant = null;
      for (let at = up; at; at = at.parent) {
        if (FUNCTIONS.includes(at.type)) constant = undefined;
        else if (at.type === 'VariableDeclarator' && constant === null) constant = at.id.name;
      }
      if (constant && [...SAID_WHERE_DRAWN, ...NOT_ITS_OWN].includes(constant)) return;
      context.report({ node, message: text.replace(/\s+/g, ' ').trim() });
    };
    return {
      Literal: (node) => (typeof node.value === 'string' ? check(node, node.value) : undefined),
      JSXText: (node) => check(node, node.value),
      TemplateLiteral: (node) => check(node, node.quasis.map((part) => part.value.cooked).join('…')),
    };
  },
};
const linter = new Linter();
const unsaid = (code, file) =>
  linter
    .verify(code, [{ files: ['**/*.js', '**/*.jsx'], languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } }, linterOptions: { reportUnusedDisableDirectives: 'off' }, plugins: { own: { rules: { words: rule } } }, rules: { 'own/words': 'error' } }], { filename: file.split('/').at(-1), allowInlineConfig: false })
    .map((found) => `${file}:${found.line} ${found.message}`);

const sources = ['pages/console', 'components/console'].flatMap((from) =>
  readdirSync(join(SRC, from), { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile() && /\.jsx?$/.test(one.name) && !/\.test\.|[fF]ixture/.test(one.name))
    .map((one) => relative(SRC, join(one.parentPath, one.name)).replaceAll('\\', '/')),
);

describe('the console’s sentences are in the business’s own word', () => {
  it('finds a sentence that is not, however it is written', () => {
    const found = [
      "const Line = () => <p>Open the member&apos;s page</p>;",
      "const line = (n) => `${n} members signed`;",
      "const Tag = () => <Tag title=\"Past member\" />;",
      "const Tag = () => <b>{'Members'}</b>;",
      "const NEW_LINE = 'Members sign it once.';",
    ];
    for (const code of found) expect(unsaid(code, 'a.jsx'), code).toHaveLength(1);
    const fine = [
      "const Line = () => <p>{say('Open the page of a member')}</p>;",
      "const line = (n) => say`${n} members signed`;",
      "const who = (kind) => kind === 'member';",
      "const Tag = () => <b>Staff member</b>;",
      "const to = () => placeFor('members');",
      "// members sign it\nconst a = 1;",
    ];
    for (const code of fine) expect(unsaid(code, 'a.jsx'), code).toEqual([]);
  });

  it('every page and box of the console', () => {
    expect(sources.length).toBeGreaterThan(200);
    expect(sources.filter((one) => !LEFT_ALONE.includes(one)).flatMap((one) => unsaid(readFileSync(join(SRC, one), 'utf8'), one))).toEqual([]);
  }, 60_000);

  it('a constant’s sentence is said where it is drawn', () => {
    const all = sources.map((one) => readFileSync(join(SRC, one), 'utf8')).join('\n');
    // Some are lists, so the piece is what is said.
    const PIECES = { WHO_CHOICES: 'say(choice.hint)', TEXT_FIELDS: 'say(f.label)', MESSAGE_KIND_CHOICES: 'say(choice.hint)', GROUPS: 'say(title)', CHARGE_GROUPS: 'say(g.note)', RECONNECT_FOR: 'say(andList(' };
    for (const name of SAID_WHERE_DRAWN) expect(all.includes(PIECES[name] ?? `say(${name}`), name).toBe(true);
  });
});
