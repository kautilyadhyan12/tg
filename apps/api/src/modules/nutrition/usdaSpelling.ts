// A typed word the food list does not know, read as the word it nearly is (ROADMAP 43c;
// `rulings/2026-12-20-43-testers-plan.md`, "a food is found however it is commonly spelt").
// A tester typed "biriyani"; the list keeps the dish as "biryani", and the search, which
// matches whole words, found no cooked dish at all.
//
// Pure: the words come in, one word or none goes out. The search asks it only for a word
// that finds no food alone (`searchUsdaFoods`), so a word the list uses is never changed.
//
// THE WORST THING IT COULD DO is send a person to another food, with other allergens, for a
// word that was a real food the list lacks. A distance between words cannot tell a slip from
// another word: measured over the 4,000 commonest words of packaged products' names the list
// does not hold (2026-12-21), "any letter, one or two" made cannellini (beans) cannelloni,
// munster (cheese) the energy drink Monster, mylk (plant milk) milk, tout trout, salat salt.
// So a slip is one of the few people really make, each named, and nothing else:
//   - A letter typed twice, from 6 letters ("chilli" → chili), or a consonant typed once that
//     the list writes twice ("aple" → apple, "brocoli" → broccoli).
//   - An "h" typed after a consonant, as words are written from other alphabets: "dhal" →
//     dal, "chapathi" → chapati, "yoghurt" → yogurt; and "gh" for g, "spagetti".
//   - A vowel beside a vowel, in a word of 6 letters or more: "biriyani" → biryani,
//     "hummous" → hummus, "flavour" → flavor.
//   - Two neighbours swapped, in a word of 7 letters or more: "briyani" → biryani (in a short
//     word that is another word: "nori", seaweed, is "noir"), never "re" for "er".
//   - A last y for i: "idly" → idli (never inside a word: "mylk" is not milk).
//   - Under 4 letters a word is never changed ("ham" one letter from jam), the first letter
//     stays, and one slip only.
// A spelling further than that is the short list below, from outside the code. Of the words
// as near, the one ending as the typed word does ("dhal" → dal, never dha), then the one more
// foods use, then the alphabet, so a word reads the same every time.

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
  biriani: "biryani",
  daal: "dal",
  parantha: "paratha",
  omelette: "omelet",
  omelettes: "omelet",
};

/** Real words, from outside the code, that one named slip would still turn into another
 *  food: the backstop, never the rule. Each from a sample of packaged products' names
 *  (2026-12-21): "boules" (bread rolls) is one vowel from DE BOLES, a gluten-free pasta;
 *  "gardein" (plant-based meat) from garden (shrimp salads); "polo" (mints) from pollo
 *  (chicken soup); "fritto" (fried seafood) from Fritos; "steack" (steak) from a burger's
 *  Double Stack; "tourte" (a savoury pie) from torte (a cake); "banania" (a chocolate drink)
 *  from banana; "chay" (vegetarian, in Vietnamese) from chai (a soy milk); "fruites" (fruity)
 *  from a cereal; "primae" from prime beef; "tierra" from Terra chips. */
const NEVER_RESPELT: ReadonlySet<string> = new Set([
  "boules", "gardein", "polo", "fritto", "steack", "tourte", "banania", "chay", "fruites", "primae", "tierra",
]);

const SHORTEST = 4;

/** A word's letters. The words are folded first (`usdaWords.ts`): an accent is never a
 *  letter of its own, so one code point is one letter. */
const letters = (word: string): string[] => Array.from(word);
const LETTERS = /^\p{L}+$/u;

/** Whether the search may try to read this typed word as another: letters only, 4 or more. */
export const mayBeRespelt = (typed: string): boolean => typed.length >= SHORTEST && LETTERS.test(typed) && !NEVER_RESPELT.has(typed);

/** The list words worth comparing: same first letter, one letter longer or shorter at most,
 *  and the list's own spelling where people write it another way. */
export function candidateBand(typed: string): { first: string; shortest: number; longest: number; other: string | null } {
  const length = letters(typed).length;
  return { first: letters(typed)[0] ?? "", shortest: length - 1, longest: length + 1, other: OTHER_SPELLINGS[typed] ?? null };
}

const VOWELS = new Set(["a", "e", "i", "o", "u", "y"]);
const vowel = (letter: string | undefined): boolean => letter !== undefined && VOWELS.has(letter);

/** The consonants an "h" is written after when a word comes from another alphabet: dh, gh,
 *  bh, kh, jh, th, and rh and wh as typed. Never c, s or p: ch, sh and ph are sounds of their
 *  own ("choco" is not coco, "chan" not can), and never a first th ("three" is not tree). */
const H_AFTER = new Set(["d", "g", "b", "k", "j", "t", "r", "w"]);

/** Whether the letter at `at` of `longer`, which the other word lacks, is a named slip.
 *  `typedLonger` says whether the typed word is the longer one. */
function letterSlip(longer: readonly string[], at: number, typedLonger: boolean, typedLength: number): boolean {
  const letter = longer[at];
  const before = longer[at - 1];
  const after = longer[at + 1];
  if (letter === undefined) return false;
  if (letter === before || letter === after) {
    // A letter typed twice, only from 6 letters: "alle" is not ale, "pinne" not pine (nuts).
    if (typedLonger) return typedLength >= 6;
    // A consonant the list writes twice; never a vowel: "macaron" (almond) is not macaroon
    // (coconut).
    return !vowel(letter);
  }
  if (letter === "h" && before !== undefined) {
    return typedLonger ? H_AFTER.has(before) && !(before === "t" && at === 1) : before === "g";
  }
  // A vowel beside a vowel, from 6 letters ("leite", milk, is not lite; "cuore" not cure),
  // and at the end only a y or an e ("anchoa", anchovy, is not ancho, a chilli).
  const atEnd = at === longer.length - 1;
  return typedLength >= 6 && vowel(letter) && (vowel(before) || vowel(after)) && (!atEnd || letter === "y" || letter === "e");
}

/** Whether one named slip turns the typed word into the list's word (the rules above). */
export function isSlip(typed: string, word: string): boolean {
  const a = letters(typed);
  const b = letters(word);
  if (a.length < SHORTEST || a[0] !== b[0] || typed === word) return false;
  if (Math.abs(a.length - b.length) === 1) {
    const [longer, shorter] = a.length > b.length ? [a, b] : [b, a];
    for (let at = 0; at < longer.length; at++) {
      if (longer.slice(0, at).join("") + longer.slice(at + 1).join("") !== shorter.join("")) continue;
      if (letterSlip(longer, at, longer === a, a.length)) return true;
    }
    return false;
  }
  if (a.length !== b.length) return false;
  const differ = a.flatMap((letter, at) => (letter === b[at] ? [] : [at]));
  if (differ.length === 1) {
    const at = differ[0] ?? -1;
    const x = a[at];
    const y = b[at];
    return at === a.length - 1 && ((x === "y" && y === "i") || (x === "i" && y === "y"));
  }
  const [first, second] = differ;
  if (differ.length !== 2 || a.length < 7 || first === undefined || second !== first + 1) return false;
  const x = a[first];
  const y = a[second];
  // Never "re" for "er": that is French spelling, not a slip ("tendres" is not tenders,
  // "alexandre" not Brandy Alexander).
  return x === b[second] && y === b[first] && !((x === "r" && y === "e") || (x === "e" && y === "r"));
}

/** The list word this typed word nearly is, or null. `known` is every list word the search
 *  might offer; the caller passes only words in `candidateBand`, but any list is safe. */
export function nearestListWord(typed: string, known: readonly ListWord[]): string | null {
  if (!mayBeRespelt(typed)) return null;
  const other = OTHER_SPELLINGS[typed];
  if (other !== undefined) return known.some((k) => k.word === other) ? other : null;
  const last = letters(typed).at(-1);
  const near = known.filter((k) => isSlip(typed, k.word));
  near.sort((x, y) =>
    Number(letters(y.word).at(-1) === last) - Number(letters(x.word).at(-1) === last)
    || y.foods - x.foods
    || (x.word < y.word ? -1 : x.word > y.word ? 1 : 0));
  return near[0]?.word ?? null;
}
