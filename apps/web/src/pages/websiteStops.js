// WHAT IS SAID OVER THE PICTURES of X-ray, Paper cutouts, Liquid and Pull-back (ROADMAP Stage 2 item 29, Q13-b; spec Part 3
// §16.11): the business's name first, then a stop for each thing a visitor comes to find, one at a time as they scroll. Given
// only what visitors may see, it can say nothing else: a part the business hid is never handed to it (`GymPageView`).
import { ease } from './websiteMotion';

/** A stop at the end of the letters before a full stop that ends no sentence: a title, a place, an initial. */
const SHORTENED = /(?:^|[\s(])(?:St|Dr|Mr|Mrs|Ms|Prof|No|Rd|Ave|Mt|Jr|Sr|vs|approx|e\.g|i\.e|[A-Z])$/i;

/** The first sentence of the business's words about itself, or its first line where that ends in no stop. */
export function firstSentence(text) {
  const line = text.trim().split('\n')[0].trim();
  for (const end of line.matchAll(/[.!?…]+(?=\s)/g)) if (!SHORTENED.test(line.slice(0, end.index))) return line.slice(0, end.index + end[0].length);
  return line;
}

const PLANS = 3;
const CHIPS = 6;
/** About six chips of usual words, in letters. */
const CHIP_LETTERS = 90;
/** From here on a membership's name or price takes two lines or more. */
const LONG_PLAN = 30;

/** The facilities there is room for: the first few, fewer of long ones, one at the least. */
function chipsOf(facilities) {
  let letters = 0;
  return facilities.slice(0, CHIPS).filter((name, i) => {
    letters += name.length;
    return i === 0 || letters <= CHIP_LETTERS;
  });
}

/** The stops, in the order they are said. `address` and `today` are null where the business gives none or hides its hours. */
export function stageStops({ name, about, memberships, facilities, address, today }) {
  const stops = [];
  if (about.trim() !== '') stops.push({ key: 'about', title: 'About us', words: firstSentence(about), button: { words: 'More about us', to: 'pg-about', quiet: true } });
  if (memberships.length > 0) {
    const all = memberships.length > PLANS ? `See all ${String(memberships.length)} memberships` : 'See memberships';
    const plans = memberships.slice(0, PLANS);
    const long = plans.some((m) => m.name.length > LONG_PLAN || m.amount.length + m.per.length > LONG_PLAN);
    stops.push({ key: 'memberships', title: 'Memberships', plans, long, button: { words: all, to: 'pg-memberships' } });
  }
  const chips = chipsOf(facilities);
  if (chips.length > 0) stops.push({ key: 'facilities', title: 'Facilities', chips, more: facilities.length - chips.length });
  const button = { words: 'Get in touch', to: 'pg-contact' };
  if (address !== null || today !== null) stops.push({ key: 'visit', title: 'Visit us', address, today, button });
  else stops.push({ key: 'touch', title: 'Get in touch', words: `Have a question? Send a message and ${name} will get back to you.`, button });
  return stops;
}

/** How much of each is to be seen when the first screen has been scrolled `p` of the way, 0 to 1: the name and its buttons, then
 *  each of the `n` stops, whole at its own place and gone before the next begins. */
export function stopsAt(p, n) {
  const at = p * n;
  const nearest = Math.min(n, Math.round(at));
  const shown = at < 0.6 ? 0 : ease((1 - Math.abs(at - nearest) * 2) * 1.8);
  return { opening: 1 - ease(at * 2.2), stops: Array.from({ length: n }, (_, j) => (j === nearest - 1 ? shown : 0)) };
}
