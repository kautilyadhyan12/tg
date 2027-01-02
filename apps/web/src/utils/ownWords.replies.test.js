// EVERY SENTENCE THE SERVER CAN ANSWER THE CONSOLE WITH (ROADMAP 33f-ii). A reply may hold a name somebody typed, so `sayReply`
// changes only the words it knows (`IN_REPLIES`, utils/ownWords.js). Here the server's own sentences are read out of its source:
// one that says "member" and is not known would be read as it is at a studio, and is found here.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sayReply, speakAs } from './ownWords';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const MEMBER = /(?<!staff |team )\bmembers?\b(?! of staff\b| app\b)/i;
/** Files no reply to the console comes from: the legal documents, emails, Join on a business's website, and the steps in other
 *  companies' software. */
const NOT_REPLIES = ['packages/shared/src/legal', 'apps/api/src/email/', 'packages/shared/src/websiteJoin.ts', 'packages/shared/src/memberListSoftware.ts'];
const LEFT = [
  // Read by a member, in the app or on a page of their own.
  'Not a member of §?', 'You aren’t a member here.', 'I authorize § to save this card', 'Your photo is hidden from other members while', 'Hidden from other members while', 'A member of § has invited you.',
  'ask the front desk to add you to their member list first.',
  // Drawn by a console page of its own, through `say` (`ownWords.guard.test.js` holds that it is).
  'Members who cancelled in the app in the last', 'Your front desk lets in everyone on your list', 'Square may have charged these members', 'Showing the § most recent members.', 'Refer a friend: a member invited them.',
  'Join it in the app and see how you do alongside other members.', 'its members no longer see it in the app.', 'KWAZO charges neither you nor your members while it is closed.',
  // The log, and KWAZO's own email to a business.
  'This Node.js build cannot decode', "A business's old plan opened again", 'Your memberships, members and everything else in KWAZO',
];

const files = ['apps/api/src', 'packages/shared/src'].flatMap((from) =>
  readdirSync(join(ROOT, from), { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile() && one.name.endsWith('.ts'))
    .map((one) => relative(ROOT, join(one.parentPath, one.name)).replaceAll('\\', '/')),
);
/** Every whole sentence in a file's strings, with a blank where something is put in. */
const sentencesOf = (source) =>
  source
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .flatMap((line) => [...line.matchAll(/"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2].replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '§')))
    .map((text) => text.replaceAll('\\"', '"'))
    .filter((text) => MEMBER.test(text) && /\s/.test(text) && /^[^a-z]/.test(text) && /[.?!]$/.test(text));

describe('the server’s replies in the business’s own word', () => {
  beforeAll(() => speakAs('studio'));
  afterAll(() => speakAs('gym'));

  it('none the console can be answered with still says "member" at a studio', () => {
    expect(files.length).toBeGreaterThan(300);
    const said = files.filter((file) => !NOT_REPLIES.some((one) => file.startsWith(one))).flatMap((file) => sentencesOf(readFileSync(join(ROOT, file), 'utf8')).map((text) => [file, text]));
    expect(said.length).toBeGreaterThan(40);
    expect(said.filter(([, text]) => !LEFT.some((left) => text.includes(left)) && MEMBER.test(sayReply(text))).map(([file, text]) => `${file}: ${text}`)).toEqual([]);
  });
});
