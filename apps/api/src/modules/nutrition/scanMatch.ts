// ROADMAP 7a-iii-b — what each food a scan sees is priced by. The model names
// every food it sees with its own grams, kcal and macros; the app prices each one
// from a food table where a table has it, and from the model's own figures,
// marked "estimate", where none does — never a wrong food and never a blank
// (RULINGS 2026-09-15, as amended; the plan, RULINGS 2026-09-16).
//
// The table lookups are handed in, so the order below is tested on its own; the
// service gives it our list, the USDA table and packaged products.
import { DIET_LADDER, MAX_MATCH_ENTRIES, MEAL_CLOSE_FOODS_MOST, MOST_KCAL_PER_100G, isNoValueWord, saysNotIdentified, shownFoodName, type Diet, type Per100g, type VisionItem } from "@app/shared";
import { NOISE_WORDS, slug } from "./foods.js";
import type { FoodReference } from "./openfoodfacts.adapter.js";

/** The most energy an estimate may carry per 100 g: pure fat is 900 kcal, and
 *  USDA's highest foods, beef tallow and lard, 902 (measured 2026-09-16). */
export const MAX_ESTIMATE_KCAL_PER_100G = MOST_KCAL_PER_100G;

/** How far an estimate's macros may put its energy from its kcal: 30 % either way
 *  (the plan's 0.7–1.3), or 10 kcal where that is more. The 10 kcal is rounding,
 *  not leniency: the model writes whole grams, so each macro can be half a gram
 *  out — up to 8.5 kcal between them — and on a lemon or a few asparagus spears
 *  that alone is more than 30 %. */
export const ENERGY_TOLERANCE = 0.3;
export const ENERGY_SLACK_KCAL = 10;

/** The model's own figures for one food, per 100 g, or null where they are no
 *  number: a slot left empty, protein, carbohydrate and fat that together weigh
 *  more than the food they are part of, energy past what food carries, or macros
 *  whose energy (4 kcal a gram of protein and carbohydrate, 9 of fat) is not the
 *  kcal it gave. An estimate that contradicts itself is not shown as one. */
export function estimatePer100g(item: Pick<VisionItem, "grams" | "kcal" | "protein_g" | "carbs_g" | "fat_g">): Per100g | null {
  const { grams, kcal, protein_g: protein, carbs_g: carbs, fat_g: fat } = item;
  if (grams === null || kcal === null || protein === null || carbs === null || fat === null) return null;
  // One weight, not three: 60 g of protein and 60 g of carbohydrate are no 100 g
  // food, though neither is heavier than it alone.
  if (protein + carbs + fat > grams) return null;
  const energy = 4 * protein + 4 * carbs + 9 * fat;
  if (Math.abs(energy - kcal) > Math.max(ENERGY_TOLERANCE * kcal, ENERGY_SLACK_KCAL)) return null;
  // Divided before it is multiplied, so a macro no heavier than the food is never
  // read past 100 g per 100 g by the rounding of its last digit.
  const per100 = (v: number): number => (v / grams) * 100;
  const figures = { kcal: per100(kcal), proteinG: per100(protein), carbsG: per100(carbs), fatG: per100(fat) };
  if (figures.kcal > MAX_ESTIMATE_KCAL_PER_100G) return null;
  return figures;
}

/** What the model saw a food's energy as, per 100 g, and how far off that estimate
 *  can be: 30 %, or 10 kcal — the same tolerance the model's own macros are held
 *  to against its kcal (above). Every USDA entry that close to the estimate is as
 *  near as any other; so is one within `USDA_TIE_KCAL` of the nearest entry
 *  (`repo.usdaFoodForScan`). */
export interface EnergySeen { kcal: number; slack: number }

/** How close, in kcal per 100 g, a USDA entry must be to the nearest entry of its
 *  name to be as near, wherever the estimate's error ends: a gap this small is two
 *  ways of making one food, not a photo telling them apart — "Pumpkin, cooked"
 *  (52) and "Pumpkin, canned, cooked" (56). Its own rule, not the macros' rounding
 *  above, though both are 10 today. */
export const USDA_TIE_KCAL = 10;

export function energySeen(estimate: Per100g | null): EnergySeen | null {
  if (estimate === null) return null;
  return { kcal: estimate.kcal, slack: Math.max(ENERGY_TOLERANCE * estimate.kcal, ENERGY_SLACK_KCAL) };
}

/** A table food more than three times from the model's own energy per 100 g,
 *  either way, is another food than the one on the plate ("juice" read as a
 *  concentrate), and gives way to the estimate — where the two also differ by
 *  more than 10 kcal per 100 g. Below that the gap is rounding on a food with
 *  next to no energy (black coffee at 1 kcal per 100 g against 4), not a
 *  different food; a diet cola read for a cola (0 against 42) is still one. */
export const WRONG_FOOD_RATIO = 3;
export const WRONG_FOOD_MIN_GAP_KCAL = 10;

export function isWrongFood(tableKcalPer100g: number, estimate: Per100g | null): boolean {
  if (estimate === null) return false;
  const high = Math.max(tableKcalPer100g, estimate.kcal);
  const low = Math.min(tableKcalPer100g, estimate.kcal);
  return high > WRONG_FOOD_RATIO * low && high - low > WRONG_FOOD_MIN_GAP_KCAL;
}

/** What the USDA table answers a name with, and how: by the food of that name
 *  (the whole description, or its head), or by every word of it. */
export interface UsdaScanAnswer { food: FoodReference; byEveryWord: boolean }

/** A food of our own list, with the lowest diet that eats it. */
export interface OurListFood { food: FoodReference; diet: Diet }

/** Where a scanned food's numbers can come from. */
export interface ScanLookups {
  /** Our own list, by the whole name (`findCurated`). */
  ourList(hint: string): FoodReference | null;
  /** Our own list, by a shorter name: the food the name alone means, then the other
   *  versions of that food on the list, in the list's order (`findCuratedVersions`),
   *  each with the diet it carries, which says whether its name holds a meat or an
   *  egg the scanned name never said (`saysAnotherKind`). */
  ourListVersions(name: string): readonly OurListFood[];
  /** The USDA table: the food itself by name, then every word; among the entries
   *  a name finds equally, the plainest of those as near to what the model saw as
   *  its estimate can tell. */
  usda(hint: string, seen: EnergySeen | null): Promise<UsdaScanAnswer | null>;
  /** A packaged product whose name holds every word. */
  packaged(hint: string): Promise<FoodReference | null>;
}

export type ScanPrice =
  /** A table has the food, and its energy agrees with what the model saw. */
  | { kind: "table"; food: FoodReference }
  /** No table has it, or the one that answered is another food (`overruled`). */
  | { kind: "estimate"; per100g: Per100g; grams: number; overruled: FoodReference | null }
  /** Nothing has it and the model gave no usable number: left out of the total, and named. */
  | { kind: "none" };

/** A name of more words than this is never shortened: ten words is far past a
 *  food's name, and the USDA lookup reads no more of one (`repo.usdaSearchWords`). */
export const MAX_SHORTENED_NAME_WORDS = 10;

/** How much nearer, in kcal per 100 g, USDA's food holding every word of a name
 *  must be to the model's energy than our list's food of a shorter name, to be
 *  taken over it. Ours dropped only words of how the food was cooked, cut or served
 *  (`PREPARATION_WORDS`), so within that the two are one food, and our list's is
 *  the one checked by hand: "roasted almonds" seen at 600 are our almonds (579),
 *  not USDA's honey roasted ones (579). Past it, the way of cooking ours drops is
 *  what the plate shows: "grilled shrimp" seen at 110 is USDA's grilled shrimp
 *  (110), not our cooked shrimp (99). Its own rule, though 10 as `USDA_TIE_KCAL` is. */
export const SHORTER_NAME_TIE_KCAL = 10;

/** Whether a food carries, at the grams the model saw, the kcal it saw: within
 *  the model's own error, the 30 % or 10 kcal its macros are held to against its
 *  kcal (`estimatePer100g`). A food found by a shorter name is a broader food than
 *  the one the model named, so it must agree with the plate this closely, not
 *  only be within three times of it. */
export function agreesWithScan(tableKcalPer100g: number, grams: number, kcal: number): boolean {
  return Math.abs((tableKcalPer100g * grams) / 100 - kcal) <= Math.max(ENERGY_TOLERANCE * kcal, ENERGY_SLACK_KCAL);
}

/** How a word says a food was cooked, in the groups of LanguaL, the food description
 *  thesaurus food composition tables index their foods by (its facet G, cooking
 *  method: "cooked by dry or moist heat; cooked with fat; cooked by microwave"). Two
 *  words of one group are one way of cooking a food — "roasted" potatoes are the
 *  baked ones — and two of different groups are not: "steamed" dumplings are no
 *  fried ones. */
export type CookingGroup = "dry heat" | "moist heat" | "with fat" | "microwave";
export const COOKING_WORDS: ReadonlyMap<string, CookingGroup> = new Map([
  ["baked", "dry heat"], ["roasted", "dry heat"], ["roast", "dry heat"], ["toasted", "dry heat"],
  ["grilled", "dry heat"], ["broiled", "dry heat"], ["barbecued", "dry heat"], ["charred", "dry heat"],
  ["boiled", "moist heat"], ["steamed", "moist heat"], ["poached", "moist heat"], ["simmered", "moist heat"],
  ["blanched", "moist heat"], ["stewed", "moist heat"], ["braised", "moist heat"],
  ["fried", "with fat"], ["sauteed", "with fat"], ["seared", "with fat"], ["scrambled", "with fat"],
  ["microwaved", "microwave"],
]);

/** The words that say how a food was kept (LanguaL's facet J, preservation method),
 *  which a food just cooked, or raw, or fresh, is not. */
export const KEPT_WORDS: ReadonlySet<string> = new Set(["canned", "pickled", "smoked", "dried", "cured"]);

/** The words a scanned name is shortened past: words that say only how a food was
 *  cooked, cut or served, never what it is. They are LanguaL's cooking methods, its
 *  heat treatment (cooked, raw) and the forms a food is cut or mashed into (facets
 *  G, F and E), with "fresh", a food's size, how warm it is served, the first half
 *  of a two-word way of cooking ("pan fried", "slow cooked") and the list's own
 *  noise words (`NOISE_WORDS`). What a food is made of, what it has taken out or
 *  put in, its kind, its brand and who it is for are LanguaL's other facets (food
 *  source, treatment applied, dietary use), and a word of any of them can make it
 *  another food at the same calories: "vegan" butter, "soy" yogurt, "lactose free"
 *  milk, "vegetable" lasagna, "veg" biryani, "brown" basmati rice. So a name is
 *  never shortened past any word not here: it is USDA's food of every word, a
 *  packaged product, or the model's own estimate, never the food a substitute is
 *  made to stand in for. A word missing here costs a table's number, never a wrong
 *  food.
 *
 *  A word one market reads another way does not belong here, whatever it says in
 *  ours: "iced" is over ice in the US and frosted on a British bake, so an iced bun
 *  read as a bread roll (the re-check of PR #81), and an iced latte is a name of
 *  our latte instead. */
export const PREPARATION_WORDS: ReadonlySet<string> = new Set([
  ...COOKING_WORDS.keys(), "cooked", "raw", "fresh",
  "mashed", "smashed", "scored", "whole", "baby",
  "chilled", "cold", "warm", "hot",
  "pan", "deep", "air", "oven", "stir", "slow",
  ...NOISE_WORDS,
]);

/** What some words say of how a food was made: cooked (by a way of cooking, or
 *  plainly), raw, fresh, kept. */
function madeAs(words: readonly string[]): { cooked: boolean; raw: boolean; fresh: boolean; kept: boolean; cooking: ReadonlySet<CookingGroup> } {
  const cooking = new Set(words.flatMap((word) => { const group = COOKING_WORDS.get(word); return group === undefined ? [] : [group]; }));
  return {
    cooked: cooking.size > 0 || words.includes("cooked"),
    raw: words.includes("raw"),
    fresh: words.includes("fresh"),
    kept: words.some((word) => KEPT_WORDS.has(word)),
    cooking,
  };
}

/** Whether a food's own name says it was made otherwise than the words dropped
 *  from a scanned name say: cooked against raw or kept ("steamed carrots" are no
 *  "Carrots (raw)", "grilled tuna" no canned tuna), raw against cooked or kept, fresh
 *  against kept, and a way of cooking against one of another group ("steamed
 *  potatoes" are no "Potato (baked)"). A plain "cooked" names no way, so
 *  "grilled broccoli" is "Broccoli (cooked)". */
export function contradicts(dropped: readonly string[], foodName: string): boolean {
  const scanned = madeAs(dropped);
  const named = madeAs(slug(foodName).split("_"));
  if (scanned.cooked && (named.raw || named.kept)) return true;
  if (scanned.raw && (named.cooked || named.kept)) return true;
  if (scanned.fresh && named.kept) return true;
  return named.cooking.size > 0 && [...scanned.cooking].some((group) => !named.cooking.has(group));
}

/** Whether a MEAT OR EGG food's own name says which kind it is where the scanned name
 *  did not. Our list holds one "Sandwich (turkey)", one "Burrito (chicken)" and one
 *  "Lasagna (meat)", so a shortened "grilled sandwich" would read as the turkey one and
 *  "baked lasagna" as the meat one — the same falseness as a vegan lasagna reading as
 *  ours, over the same line of the diet ladder (the re-check of PR #81). Brackets that
 *  say only how a food was cooked, cut or served are no kind of it ("Chicken breast
 *  (cooked)" answers "pan fried chicken breast"), and a kind the name itself says is no
 *  surprise. A food no rung above vegetarian is left alone: our one "Pizza (cheese)" is
 *  the plain pizza a shortened "grilled pizza" means, and our one white rice the rice. */
export function saysAnotherKind(food: OurListFood, kept: readonly string[]): boolean {
  if (DIET_LADDER[food.diet] < DIET_LADDER.vegetarian_eggs) return false;
  const brackets = [...food.food.name.matchAll(/\(([^)]*)\)/g)].flatMap((found) => slug(found[1] ?? "").split("_")).filter((word) => word !== "");
  return brackets.some((word) => !PREPARATION_WORDS.has(word) && !kept.includes(word));
}

/** Our list's food for a SHORTER NAME — the name with its first words dropped, the
 *  longest our list holds ("scored pork sausage" is our pork sausage, "steamed
 *  broccoli" our cooked broccoli) — or null. Only words that say how a food was
 *  cooked, cut or served are dropped (`PREPARATION_WORDS`), so the shorter name is
 *  the same food, and reads as that name alone would: "toasted bread" is the white
 *  bread "bread" is (RULINGS 2026-09-17). Of the food and its other versions on the
 *  list, the first whose own name the dropped words do not contradict
 *  (`contradicts`): "steamed carrots" are "Carrots (cooked)", not the list's first
 *  carrots, "Carrots (raw)"; and whose own name holds no meat or egg the scanned
 *  name never said (`saysAnotherKind`); none, and the name finds no food. The food
 *  must carry the kcal the model saw (`agreesWithScan`), so it needs the model's own
 *  figures: without them no name is shortened. */
function shorterNameFood(item: VisionItem, estimate: Per100g | null, lookups: ScanLookups): FoodReference | null {
  if (estimate === null || item.grams === null || item.kcal === null) return null;
  const words = slug(item.canonical_hint).split("_").filter((word) => word !== "");
  if (words.length > MAX_SHORTENED_NAME_WORDS) return null;
  for (let drop = 1; drop < words.length; drop++) {
    if (!PREPARATION_WORDS.has(words[drop - 1] ?? "")) return null;
    const kept = words.slice(drop);
    const versions = lookups.ourListVersions(kept.join(" "));
    if (versions.length === 0) continue;
    const dropped = words.slice(0, drop);
    const found = versions.find((version) => !contradicts(dropped, version.food.name) && !saysAnotherKind(version, kept));
    return found !== undefined && agreesWithScan(found.food.kcal, item.grams, item.kcal) ? found.food : null;
  }
  return null;
}

/** The table food a scanned name finds, or none, and the food a table answered
 *  that the model's energy says is another (`overruled`). In this order:
 *   1. our list by the whole name;
 *   2. the USDA food of that name, its whole description or its head;
 *   3. our list by a shorter name, only words of how it was cooked, cut or served
 *      dropped (`shorterNameFood`), set against
 *   4. USDA's food holding every word of the name, which is taken over ours only
 *      where it is clearly nearer to the model's energy (`SHORTER_NAME_TIE_KCAL`);
 *   5. a packaged product.
 *  Every table's answer is checked against the model's own energy (`isWrongFood`).
 *  An answer to the whole name that fails it named another food, and no other
 *  table is asked that name — its answer to the same name is the same guess made
 *  worse — but our list is still asked a shorter name, whose food must agree with
 *  the plate more closely still. */
async function tableFood(item: VisionItem, estimate: Per100g | null, lookups: ScanLookups): Promise<{ food: FoodReference | null; overruled: FoodReference | null }> {
  const hint = item.canonical_hint;
  let named = lookups.ourList(hint);
  let everyWord: FoodReference | null = null;
  if (named === null) {
    const usda = await lookups.usda(hint, energySeen(estimate));
    if (usda?.byEveryWord === true) everyWord = usda.food;
    else named = usda?.food ?? null;
  }
  if (named !== null && !isWrongFood(named.kcal, estimate)) return { food: named, overruled: null };
  const shorter = shorterNameFood(item, estimate, lookups);
  if (named !== null) return { food: shorter, overruled: named };
  if (everyWord !== null) {
    if (isWrongFood(everyWord.kcal, estimate)) return { food: shorter, overruled: everyWord };
    if (shorter === null || estimate === null) return { food: everyWord, overruled: null };
    const nearer = Math.abs(everyWord.kcal - estimate.kcal) + SHORTER_NAME_TIE_KCAL < Math.abs(shorter.kcal - estimate.kcal);
    return { food: nearer ? everyWord : shorter, overruled: null };
  }
  if (shorter !== null) return { food: shorter, overruled: null };
  const product = await lookups.packaged(hint);
  if (product === null || !isWrongFood(product.kcal, estimate)) return { food: product, overruled: null };
  return { food: null, overruled: product };
}

/** A table's food where one has it (`tableFood`), else the model's estimate.
 *
 *  A table is asked by a name only. A canonical_hint that says there is none
 *  ("unknown", "N/A") would find whatever a table happens to call by that word, so
 *  no table is asked: the model's own figures price the food, shown by its name.
 *  An item with no name either is no food anyone can be shown, and nothing prices
 *  it, nor one whose name says the model could not tell what it is
 *  (`saysNotIdentified`): those are named under "Not in the total". */
export async function priceScannedFood(item: VisionItem, lookups: ScanLookups): Promise<ScanPrice> {
  const estimate = estimatePer100g(item);
  const hinted = !isNoValueWord(item.canonical_hint) && !saysNotIdentified(item.canonical_hint);
  if (saysNotIdentified(shownFoodName(item)) || (!hinted && isNoValueWord(item.name))) return { kind: "none" };
  const { food, overruled } = hinted ? await tableFood(item, estimate, lookups) : { food: null, overruled: null };
  if (food !== null) return { kind: "table", food };
  if (estimate !== null && item.grams !== null) return { kind: "estimate", per100g: estimate, grams: item.grams, overruled };
  return { kind: "none" };
}

/** The prefix no other canonical has: our list's are words, USDA's `usda_…` and
 *  packaged products' `off_…`. */
export const ESTIMATE_CANONICAL_PREFIX = "est_";

/** An estimate row as the rest of the pipeline reads a food: its own figures per
 *  100 g, served by the grams the model saw. `taken` holds the canonicals the
 *  scan already uses, so two foods of one name ("toast" twice) never share one —
 *  a meal's items are told apart by canonical. */
export function estimateFood(name: string, per100g: Per100g, grams: number, taken: ReadonlySet<string>): FoodReference {
  const base = `${ESTIMATE_CANONICAL_PREFIX}${slug(name).slice(0, 100) || "food"}`;
  let canonical = base;
  for (let n = 2; taken.has(canonical); n++) canonical = `${base}_${String(n)}`;
  return { canonical, name: capitalFirst(name), ...per100g, fiberG: null, serving: grams, unit: "g", source: "estimate" };
}

/** A food's name as a list shows it: the model writes some in small letters ("toast", "iced coffee"),
 *  beside our list's "Avocado" (33b-i's walk on the phone). */
export const capitalFirst = (name: string): string => name.charAt(0).toLocaleUpperCase("en") + name.slice(1);

/** Two names that read alike: the same words in any order, whatever their case and punctuation
 *  ("scrambled eggs" is "Eggs (scrambled)"). */
const sameWords = (a: string, b: string): boolean => {
  const words = (v: string): string => [...new Set(slug(v).split("_"))].sort().join(" ");
  return words(a) === words(b);
};

/** What a scanned food is titled by, where it is not the name of the food its numbers are from
 *  (ROADMAP Stage 5 33b-ii): what the model saw ("Roasted potatoes" over "Roast potatoes"). An
 *  estimate is already named by it, and a name that reads as the food's is not said twice. */
export function seenNameOf(item: Pick<VisionItem, "name" | "canonical_hint">, food: Pick<FoodReference, "name" | "source">): string | undefined {
  if (food.source === "estimate") return undefined;
  const seen = shownFoodName(item).replaceAll(/\s+/g, " ").trim();
  return seen === "" || sameWords(seen, food.name) ? undefined : capitalFirst(seen).slice(0, 200).replace(/[\ud800-\udbff]$/, "");
}

/** The foods offered first when a scanned food is not what the photo shows (ROADMAP Stage 5
 *  33b-ii): the food the words found, where the check put another in its place, then the close
 *  foods in their order; never the food it is now, each once, at most `MEAL_CLOSE_FOODS_MOST`. */
export function offeredFoodsOf(now: string, wordsFound: FoodReference | null, around: readonly FoodReference[]): FoodReference[] {
  const offered: FoodReference[] = [];
  for (const food of [...(wordsFound === null ? [] : [wordsFound]), ...around]) {
    if (offered.length < MEAL_CLOSE_FOODS_MOST && food.canonical !== now && !offered.some((o) => o.canonical === food.canonical)) offered.push(food);
  }
  return offered;
}

// ── The match check (ROADMAP 33a-ii) ─────────────────────────────────────────

/** Whether a table food is the plain answer to a scanned food, which the model is
 *  not asked about again: our list's food for the model's whole canonical_hint,
 *  where its name, read alone, finds no other food on the list. Any other table
 *  answer — USDA's, a packaged product's, our list's by a shorter name, or a hint
 *  whose name says more ("roasted potatoes" named, "potatoes" hinted, our baked
 *  potato found) — was found by words, and words cannot tell "milk" from
 *  "non-dairy milk": the model checks it (`checkedPrice`). */
export function isPlainMatch(item: VisionItem, food: FoodReference, lookups: Pick<ScanLookups, "ourList">): boolean {
  if (lookups.ourList(item.canonical_hint)?.canonical !== food.canonical) return false;
  const byName = isNoValueWord(item.name) ? null : lookups.ourList(item.name);
  return byName === null || byName.canonical === food.canonical;
}

/** The close foods a checked food is put against: the food the tables found first,
 *  then the others in the order given, each once, at most `MAX_MATCH_ENTRIES`. */
export function closeFoodsOf(found: FoodReference, others: readonly FoodReference[]): FoodReference[] {
  const close: FoodReference[] = [];
  for (const food of [found, ...others]) {
    if (close.length < MAX_MATCH_ENTRIES && !close.some((c) => c.canonical === food.canonical)) close.push(food);
  }
  return close;
}

/** What a checked food is priced by: the close food the model named as the same
 *  food, where its energy agrees with the plate (`isWrongFood`, still the safety
 *  net); otherwise — the model said none, named no food it was offered, or the
 *  check failed — the model's own estimate, never the food words found. With no
 *  usable estimate either, nothing prices it, and it is named. */
export function checkedPrice(item: VisionItem, found: FoodReference, close: readonly FoodReference[], pick: number | null): ScanPrice {
  const estimate = estimatePer100g(item);
  const picked = pick === null ? undefined : close[pick];
  if (picked !== undefined && !isWrongFood(picked.kcal, estimate)) return { kind: "table", food: picked };
  if (estimate !== null && item.grams !== null) return { kind: "estimate", per100g: estimate, grams: item.grams, overruled: picked ?? found };
  return { kind: "none" };
}
