import { orgWords } from '@app/shared';

/** THE CONSOLE'S SENTENCES IN THE BUSINESS'S OWN WORD (33f-ii). A gym's people are members and a studio's are clients
 *  (`orgWords`), so every console sentence that names them is written once, for members, and goes through `say`, as a
 *  translation library's `t` does: "Members sign it in the app" is "Clients sign it in the app" at a studio.
 *
 *  Two ways to use it: say('Add a member'), and say`${name} was a member` for a sentence with something put into it.
 *  Only the sentence's own words are changed, never what is put in: a person's name, a membership called "Member Gold".
 *  So it is given the sentence itself, never one already put together.
 *
 *  The console's shell says whose words they are (`speakAs`) before it draws a page. Until it does, they are a gym's. */
let person = 'member';

export function speakAs(orgType) {
  person = orgWords(orgType).person;
}

/** "Staff member" and "a member of staff" are staff in every kind of business, and "the member app" is the app's name. */
const PEOPLE = /\b(staff |team )?(m)ember(s?)\b( of staff\b| app\b)?/gi;
const inClients = (text) =>
  text.replace(PEOPLE, (whole, before, m, s, after) => (before !== undefined || after !== undefined ? whole : `${m === 'M' ? 'Client' : 'client'}${s}`));

export function say(text, ...values) {
  const own = person === 'client' ? inClients : (part) => part;
  if (typeof text === 'string') return own(text);
  return text.map((part, i) => (i === 0 ? own(part) : String(values[i - 1]) + own(part))).join('');
}

/** What the server's replies call a business's people, word for word. A reply (or a shared line with a name put into it) is
 *  already put together, and may hold a name somebody typed, anywhere in it: a discount called "Member Monday", a business
 *  called "Members Only Fitness". So these words alone are changed in one, and nothing else that says "member". A new
 *  refusal's own words are added here: `ownWords.replies.test.js` reads the server's whole sentences and is red for one that
 *  is missing. A few words put into a sentence, as a count is, it cannot see: they need a test of their own. */
const IN_REPLIES = [
  // A permission, as Settings names it.
  "Record members' payments",
  'Keep the member list and invite',
  // The list, a file of it, and its numbers.
  'your member list',
  'your whole member list',
  'The member list has to be',
  'A member list may hold',
  'Save just the member sheet',
  'Member number ',
  'That member number',
  'the same member number as',
  // One person, or the people here.
  'This is a past member.',
  'past members at a time',
  'This member is under',
  'This member has already used',
  'limited to one use per member',
  'is kept for a member who is paying',
  'A member is paying or buying in the app',
  'A member is buying this in the app',
  "on the member's page, which needs",
  "on a member's payment need",
  'a friend a member invited, and only once',
  'Refer a friend: a member invited them.',
  'Already a member',
  "That person isn't a member here",
  "This person isn't one of your members",
  'hidden from your members, so a reply',
  'The members you selected have changed',
  'the signed forms of deleted members',
  "They're still members first",
  'Your list or your members changed',
  'more of your members than we do',
  'Your leads or members changed',
  'one of your leads or members',
  'Members can only be moved',
  "Members can't add a card in the app",
  "Members can't post here",
  'Members press it to call you',
  'Members pay at your front desk or through KWAZO',
  // Counted, in the middle of a sentence: after its number only.
  "(?<=\\d )member's membership",
  "(?<=\\d )members' memberships",
  // A plan's size.
  "members, more than this plan's",
  'members, and that size is for up to',
  'You have more members than that size allows',
];
const REPLY = new RegExp(IN_REPLIES.join('|'), 'g');
export const sayReply = (text) => text.replace(REPLY, (words) => say(words));
