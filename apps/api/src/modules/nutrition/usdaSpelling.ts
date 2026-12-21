// A typed word the food list does not know, read as the word it nearly is (ROADMAP 43c;
// `rulings/2026-12-20-43-testers-plan.md`, "a food is found however it is commonly spelt").
// A tester typed "biriyani"; the list keeps the dish as "biryani", and the search, which
// matches whole words, found no cooked dish at all.
//
// Pure: the words come in, one word or none goes out. The search asks it only for a word
// that finds nothing alone (`searchUsdaFoods`), so a word the list knows is never changed.
//
// THE WORST THING IT COULD DO is send a person to another food, with other allergens, for a
// word that was a real food the list lacks. So the rule is a slip of the hand or of the
// spelling, never a likeness: measured on the list's 3,252 words (2026-12-21), a likeness
// rule makes "chole" (a chickpea curry) chile, "aloo" (potato) aloe, "kheer" beer, and
// "dhal" DHA (an omega-3) before dal.
//   - Under 4 letters a word is never changed: "ham" one letter from jam.
//   - The first letter stays: people misspell the middle of a word, not its start, and
//     "chole" is one letter from "whole".
//   - A slip is a letter left out or added ("chapathi" → chapati, "daal" → dal), two
//     neighbours swapped ("briyani" → biryani), or y for i ("idly" → idli). Any other letter
//     in place of one only from 7 letters: in a short word that is another word ("gobi",
//     cauliflower, is one letter from goji, "aloo" from aloe).
//   - One slip up to 7 letters; two from 8 ("omelette" → omelet).
//   - Of the words as near, the one ending as the typed word does ("dhal" → dal, never dha),
//     then the one more foods use, then the alphabet, so a word reads the same every time.

/** A word of the food list, and how many foods use it. */
export interface ListWord {
  word: string;
  foods: number;
}

/** Spellings people use that are more than a slip from the list's own, from outside the
 *  list: the backstop for what the slip rule cannot reach, never the rule itself. */
const OTHER_SPELLINGS: Readonly<Record<string, string>> = {
  donut: "doughnut",
  donuts: "doughnut",
  kebab: "kabob",
  kebabs: "kabob",
  kebob: "kabob",
};

const SHORTEST = 4;

/** A word's letters. The words are folded first (`usdaWords.ts`): an accent is never a
 *  letter of its own, so one code point is one letter. */
const letters = (word: string): string[] => Array.from(word);
const LETTERS = /^\p{L}+$/u;

/** How many slips a word of this length may carry. */
const slipsAllowed = (length: number): number => (length >= 8 ? 2 : 1);

/** Whether the search may try to read this typed word as another: letters only, 4 or more. */
export const mayBeRespelt = (typed: string): boolean => typed.length >= SHORTEST && LETTERS.test(typed);

/** The list words worth comparing: same first letter, a length within the slips allowed,
 *  and the list's own spelling where people write it another way. */
export function candidateBand(typed: string): { first: string; shortest: number; longest: number; other: string | null } {
  const slips = slipsAllowed(typed.length);
  return { first: letters(typed)[0] ?? "", shortest: Math.max(1, typed.length - slips), longest: typed.length + slips, other: OTHER_SPELLINGS[typed] ?? null };
}

/** Slips between two words (insertions, deletions, neighbours swapped, y for i, and any
 *  other letter only from 7 letters), or Infinity when they are not a slip apart. Three rows
 *  of numbers, reused: the widest band of the loaded list (268 words of 8 letters starting
 *  "s") takes 0.5 ms of the server's time (measured 2026-12-21). */
export function slips(typed: string, word: string): number {
  const a = letters(typed);
  const b = letters(word);
  const anyLetter = a.length >= 7;
  let before = new Float64Array(b.length + 1);
  let last = Float64Array.from({ length: b.length + 1 }, (_, j) => j);
  let row = new Float64Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    row[0] = i;
    const x = a[i - 1] ?? "";
    for (let j = 1; j <= b.length; j++) {
      const y = b[j - 1] ?? "";
      const swap = x === y ? 0 : (x === "y" && y === "i") || (x === "i" && y === "y") || anyLetter ? 1 : Infinity;
      let best = Math.min((last[j] ?? Infinity) + 1, (row[j - 1] ?? Infinity) + 1, (last[j - 1] ?? Infinity) + swap);
      if (i > 1 && j > 1 && x !== y && x === b[j - 2] && a[i - 2] === y) best = Math.min(best, (before[j - 2] ?? Infinity) + 1);
      row[j] = best;
    }
    [before, last, row] = [last, row, before];
  }
  return last[b.length] ?? Infinity;
}

/** The list word this typed word nearly is, or null. `known` is every list word the search
 *  might offer; the caller passes only words in `candidateBand`, but any list is safe. */
export function nearestListWord(typed: string, known: readonly ListWord[]): string | null {
  if (!mayBeRespelt(typed)) return null;
  const other = OTHER_SPELLINGS[typed];
  if (other !== undefined) return known.some((k) => k.word === other) ? other : null;
  const first = letters(typed)[0];
  const last = letters(typed).at(-1);
  const allowed = slipsAllowed(typed.length);
  const near = known
    .filter((k) => k.word !== typed && letters(k.word)[0] === first)
    .map((k) => ({ ...k, slips: slips(typed, k.word) }))
    .filter((k) => k.slips <= allowed);
  near.sort((x, y) =>
    x.slips - y.slips
    || Number(letters(y.word).at(-1) === last) - Number(letters(x.word).at(-1) === last)
    || y.foods - x.foods
    || (x.word < y.word ? -1 : x.word > y.word ? 1 : 0));
  return near[0]?.word ?? null;
}
