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

/** A reply of the server's, already put together. The two that name a person or a membership name it after these words, so
 *  nothing from there on is changed. */
const NAMES_ONE = /\b(belongs to|counts as)\b/;
export function sayReply(text) {
  const at = text.search(NAMES_ONE);
  return at === -1 ? say(text) : say(text.slice(0, at)) + text.slice(at);
}
