// A STUDIO'S PEOPLE ARE CLIENTS (ROADMAP 33f-ii): every console sentence that says "member" goes through `say`
// (utils/ownWords.js), so a studio, a trainer and a clinic read their own word. The sentences are read out of the source
// itself, so a new one is caught too.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import * as shared from '@app/shared';

const SRC = fileURLToPath(new URL('../../', import.meta.url));
/** The words a business can start its own public page with: they are about its visitors, and its own to change. */
const LEFT_ALONE = ['pages/console/pageWords.js'];
/** Sentences kept as a constant, read before anybody's business is known: each is passed through `say` where it is drawn. By
 *  file, so another constant of the same name is not excused with it. */
const SAID_WHERE_DRAWN = {
  'agreementView.js': ['UNSIGNED_BOOKING_INTRO', 'AGREEMENTS_ABOUT'],
  'bookingsEndView.js': ['OVERDUE_BOOKING_HINT'],
  'checkinRulesView.js': ['WHO_CHOICES'],
  'classOnlineView.js': ['ONLINE_HELP', 'ONLINE_IPHONE'],
  'memberBillsView.js': ['NO_PAYMENTS_LINE'],
  'memberListDeleteView.js': ['DELETE_WHAT_HAPPENS'],
  'MemberListImportLeavers.jsx': ['STAY_WHY'],
  'memberListPeople.js': ['TEXT_FIELDS', 'MESSAGE_KIND_CHOICES', 'MESSAGE_KIND_LINES'],
  'memberListView.js': ['FIELD_LABELS'],
  'messageSettingsView.js': ['NAME_PLACE'],
  'paymentsView.js': ['SQUARE_HEADING', 'SQUARE_INTRO', 'TERMINALS_HOW', 'PRACTICE_TERMINAL_WORDS', 'RECONNECT_FOR', 'ASK_CARDS_WORDS'],
  'priceRaiseView.js': ['GROUPS'],
  'renewalReminderView.js': ['GROUPS'],
  'sellView.js': ['NO_SELLING_LINE'],
  'TaxRates.jsx': ['CHARGE_GROUPS'],
  'terminalPayView.js': ['PRACTICE_PAYMENT_WORDS'],
};
/** Constants no page draws as the business's own: what each kind of business is, on the page that makes one, and what
 *  search answers to. */
const NOT_ITS_OWN = { 'consoleView.js': ['ORG_TYPE_CHOICES'], 'searchPlaces.js': ['PAGE_WORDS', 'NEW_WORDS'] };
/** What the shared package says that is not the console speaking to the business: another company's own screens, a file's
 *  column names, the legal documents, and the words a member is sent, shown here as they are sent. */
const SHARED_AS_IT_IS = ['BUSINESS_DOCUMENTS', 'businessAgreedNow', 'MEMBER_LIST_SOFTWARE', 'MEMBER_LIST_OTHER_SOFTWARE_STEPS', 'MEMBER_LIST_SAMPLE_CSV', 'inviteLines', 'automaticMessage'];
/** The business's own word itself. */
const SHARED_NOT_WORDS = ['orgWords'];
/** Shared lists whose sentences are said one by one, where they are read. */
const SHARED_SAID_IN_PIECES = { readyMadeMessagesFor: 'words: say(message.words)' };

const isSentence = (text) => {
  const words = text.replace(/\s+/g, ' ').trim();
  const about = words.replace(/\b(staff|team) members?\b|\bmembers? of staff\b/gi, '');
  return /(?<![\w-])members?(?![\w-])/i.test(about) && (/\s/.test(words) || /^[A-Z][a-z]+$/.test(words)) && !/^[a-z0-9_\-./:?=&]+$/.test(words);
};

/** "member" or "members" alone is a key as often as a word: it is a word beside a count, `n === 1 ? 'member' : 'members'`. */
const isBare = (text) => /^\s*members?\s*$/i.test(text);
const isBareNode = (node) => node?.type === 'Literal' && typeof node.value === 'string' && isBare(node.value);
const isCounted = (node) => {
  const up = node.parent;
  if (node.type === 'JSXText') return true;
  if (up.type === 'ConditionalExpression') return up.test !== node && isBareNode(up.consequent) && isBareNode(up.alternate);
  return up.type === 'CallExpression' && up.arguments.filter(isBareNode).length === 2;
};

/** The sentences inside something the shared package exports: a line, a list of them, or the strings in a function. One that
 *  takes the business's word (`person = "member"`) has to be given it. */
const codeOf = (fn) => String(fn).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
const stringsIn = (code) => [...code.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
const speaks = (value, seen = new Set()) => {
  if (typeof value === 'string') return isSentence(value);
  if (typeof value === 'function') {
    const code = codeOf(value);
    return /=\s*["']member["']/.test(code) || stringsIn(code).some((text) => isSentence(text) || /^the member$/i.test(text)) || SHARED_LINES.some((name) => new RegExp(`\\b${name}\\b`).test(code));
  }
  if (typeof value !== 'object' || value === null || seen.has(value) || '_zod' in value || value instanceof Set || value instanceof Map) return false;
  seen.add(value);
  return Object.values(value).some((one) => speaks(one, seen));
};
/** The shared package's own lines and lists of them, which its functions may put in their sentences. */
let SHARED_LINES = [];
SHARED_LINES = Object.keys(shared).filter((name) => /^[A-Z_]+$/.test(name) && !SHARED_AS_IT_IS.includes(name) && typeof shared[name] !== 'function' && speaks(shared[name]));

const FUNCTIONS = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'];
const rule = {
  create(context) {
    /** The helper itself, not a function of the file's own that happens to be called `say`. */
    const isOwn = (callee, names) => {
      if (callee.type !== 'Identifier' || !names.includes(callee.name)) return false;
      for (let scope = context.sourceCode.getScope(callee); scope; scope = scope.upper) {
        const found = scope.set.get(callee.name);
        if (found && found.defs.length > 0) return found.defs.every((def) => def.type === 'ImportBinding');
      }
      return true;
    };
    const isSaid = (node, names) => context.sourceCode.getAncestors(node).some((at) => at.type === 'CallExpression' && isOwn(at.callee, names) && at.callee !== node);
    const givenTheWord = (call) => call.type === 'CallExpression' && call.arguments.some((arg) => /\bsay\(/.test(context.sourceCode.getText(arg)));
    const fromShared = new Map();
    /** A line of the shared package's, drawn: `APP_CANCELS_WORDS.intro`, `invitedByWords(by)`. */
    const checkShared = (node) => {
      const name = fromShared.get(node.name);
      if (name === undefined || node.parent.type === 'ImportSpecifier' || (node.parent.type === 'MemberExpression' && node.parent.property === node && !node.parent.computed)) return;
      if (node.parent.type === 'Property' && node.parent.key === node && node.parent.value !== node) return;
      let value = shared[name];
      let at = node;
      while (at.parent.type === 'MemberExpression' && at.parent.object === at && !at.parent.computed && typeof value === 'object' && value !== null && at.parent.property.name in value) {
        value = value[at.parent.property.name];
        at = at.parent;
      }
      if (!speaks(value) || isSaid(node, ['say', 'sayReply']) || (at.parent.callee === at && givenTheWord(at.parent)) || excused(node)) return;
      context.report({ node, message: `from the shared package: ${context.sourceCode.getText(at)}` });
    };
    const excused = (node) => {
      let constant = null;
      for (let at = node.parent; at; at = at.parent) {
        if (FUNCTIONS.includes(at.type)) constant = undefined;
        else if (at.type === 'VariableDeclarator' && constant === null) constant = at.id.name;
      }
      const file = context.filename.split(/[\\/]/).at(-1);
      return Boolean(constant) && [...(SAID_WHERE_DRAWN[file] ?? []), ...(NOT_ITS_OWN[file] ?? [])].includes(constant);
    };
    const check = (node, text) => {
      if (!isSentence(text) && !(isBare(text) && isCounted(node))) return;
      const up = node.parent;
      // A name joined on inside say(...) would be changed with the sentence: it goes in as a value, say\`…\`.
      if (up.type === 'CallExpression' && isOwn(up.callee, ['say']) && !(node.type === 'TemplateLiteral' && node.expressions.length > 0)) return;
      if (up.type === 'TaggedTemplateExpression' && isOwn(up.tag, ['say'])) return;
      // Compared with, never drawn.
      if (up.type === 'BinaryExpression' && ['===', '!=='].includes(up.operator)) return;
      // The gym's own word as a function's default, for a caller that gives none.
      if (/^members?$/i.test(text) && context.sourceCode.getAncestors(node).some((at) => at.type === 'AssignmentPattern')) return;
      if (up.type === 'ImportDeclaration' || (up.type === 'Property' && up.key === node && up.value !== node)) return;
      if (excused(node)) return;
      context.report({ node, message: text.replace(/\s+/g, ' ').trim() });
    };
    return {
      ImportDeclaration: (node) => {
        if (node.source.value !== '@app/shared') return;
        for (const one of node.specifiers) if (one.type === 'ImportSpecifier' && ![...SHARED_AS_IT_IS, ...SHARED_NOT_WORDS, ...Object.keys(SHARED_SAID_IN_PIECES)].includes(one.imported.name)) fromShared.set(one.local.name, one.imported.name);
      },
      Identifier: checkShared,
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
      // One small word beside a count.
      "const Line = ({ n }) => <p>{n} members</p>;",
      // A name joined on inside the helper, where it would be changed too.
      "const line = (name) => say(`${name} is a member`);",
      // A function of the file's own called say.
      "const Page = () => { const say = (x) => x; return say('Members sign it'); };",
      // A constant excused in another file.
      "const GROUPS = ['Past members'];",
      // A sentence kept in the shared package.
      "import { APP_CANCELS_WORDS } from '@app/shared';\nconst Intro = () => <p>{APP_CANCELS_WORDS.intro}</p>;",
      "import { invitedByWords } from '@app/shared';\nconst line = (by) => invitedByWords(by);",
      "import { MEMBER_LIST_SELECTION_CHANGED_WORDS as GONE } from '@app/shared';\nconst line = () => setNote(GONE);",
    ];
    for (const code of found) expect(unsaid(code, 'a.jsx'), code).toHaveLength(1);
    for (const pair of ["const word = (n) => (n === 1 ? 'member' : 'members');", "const word = (n) => plural(n, 'member', 'members');"]) expect(unsaid(pair, 'a.jsx'), pair).toHaveLength(2);
    const fine = [
      "const Line = () => <p>{say('Open the page of a member')}</p>;",
      "const line = (n) => say`${n} members signed`;",
      "const who = (kind) => kind === 'member';",
      "const Tag = () => <b>Staff member</b>;",
      "const to = () => placeFor('members');",
      "// members sign it\nconst a = 1;",
      "import { say } from '../../utils/ownWords';\nconst a = () => say('Members sign it');",
      "const tab = (on) => (on ? 'members' : 'staff');",
      "import { APP_CANCELS_WORDS } from '@app/shared';\nconst Title = () => <h2>{APP_CANCELS_WORDS.title}</h2>;",
      "import { APP_CANCELS_WORDS } from '@app/shared';\nconst Intro = () => <p>{say(APP_CANCELS_WORDS.intro)}</p>;",
      "import { invitedByWords } from '@app/shared';\nconst line = (by) => invitedByWords(by, say('member'));",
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
    const PIECES = { FIELD_LABELS: 'say(FIELD_LABELS[', WHO_CHOICES: 'say(choice.hint)', TEXT_FIELDS: 'say(f.label)', MESSAGE_KIND_CHOICES: 'say(choice.hint)', GROUPS: 'say(title)', CHARGE_GROUPS: 'say(g.note)', RECONNECT_FOR: 'say(andList(' };
    for (const [name, piece] of Object.entries(SHARED_SAID_IN_PIECES)) expect(all.includes(piece), name).toBe(true);
    for (const name of Object.values(SAID_WHERE_DRAWN).flat()) expect(all.includes(PIECES[name] ?? `say(${name}`), name).toBe(true);
  });
});
