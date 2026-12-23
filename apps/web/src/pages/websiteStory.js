// WHAT THE COMIC SAYS (ROADMAP Stage 2 item 29, Q13-a; spec Part 3 §16.11). Its first screen tells a first visit in five
// panels, each with a line from the business's own website in the strip over its drawing. Given only what visitors may see,
// it can say nothing else: a part the business hid is never handed to it (`GymPageView`).
import { artKind } from './websiteArt';

/** What the people in the drawings say, by kind of business: the one at the desk, then the coach. */
const SAY = {
  gym: ['Welcome in! First time? I’ll show you round.', 'Chest up. Nice and steady.'],
  studio: ['Hi! First class? Grab a spot anywhere.', 'Great energy. Keep it going!'],
  crossfit_box: ['Welcome to the box! Today’s workout is on the board.', 'Hips back. Drive through your heels.'],
  yoga_studio: ['Welcome. Take any mat you like.', 'Breathe in, and lengthen through the spine.'],
  pilates_studio: ['Welcome! Your reformer is ready.', 'Long spine. Shoulders soft.'],
  personal_trainer: ['Good to meet you. Tell me what you want to work on.', 'Two more. You’ve got this.'],
};
export const SEE_YOU = 'See you tomorrow!';
export const comicSay = (orgType) => SAY[artKind(orgType)];

/** The business's own words with a full stop after them, unless they end in a mark of their own. */
export const withStop = (words) => (/[.!?…:]$/.test(words) ? words : `${words}.`);

/** The words over the four drawings after the first, `{ say, note, offer }` each: the special offer over the last; the
 *  business's own reasons to choose it, in its order, over the others; then its facilities, then today's hours. A drawing
 *  nothing is left for, and nobody speaks in, has no strip. */
export function comicWords({ orgType, highlights, offer, facilities, today }) {
  const [desk, coach] = comicSay(orgType);
  const facts = highlights.map((h) => ({ title: h.title, line: h.line }));
  if (facilities.length > 0) {
    const first = facilities.slice(0, 3);
    const more = facilities.length - first.length;
    facts.push({ title: 'Facilities', line: `${first.join(', ')}${more > 0 ? ` and ${more} more` : ''}` });
  }
  if (today) facts.push({ title: today, line: '' });
  const next = () => facts.shift() ?? null;
  const second = { say: desk, note: next(), offer: null };
  const fourth = { say: coach, note: next(), offer: null };
  const third = { say: null, note: next(), offer: null };
  const fifth = offer ? { say: null, note: null, offer: { title: offer.title, line: offer.line } } : { say: null, note: next(), offer: null };
  return [second, third, fourth, fifth];
}

/** The last picture's words, and where its button goes. A first visit is "on us" only where the business has a free trial. */
export function closingWords({ name, memberships }) {
  if (memberships.some((m) => m.ask === 'trial' && m.free)) {
    return { title: 'Your first visit is on us.', line: `Book a free trial and ${name} will be in touch to arrange it.`, button: 'Book a free trial', to: 'pg-memberships' };
  }
  if (memberships.length > 0) return { title: 'Ready to start?', line: `Choose a membership and join ${name}.`, button: 'See memberships', to: 'pg-memberships' };
  return { title: 'See you soon.', line: null, button: null, to: null };
}
