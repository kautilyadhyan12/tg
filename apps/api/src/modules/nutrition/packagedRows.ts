// What one row of the packaged-food lists becomes (ROADMAP Stage 5 33b-iii-a), and what a person is
// told about a code both lists may hold. Pure: the importer, the nightly update and the lookup share it.
import { MOST_KCAL_PER_100G, classifyBarcode, isCountMeasure, isPackagedCanonical, offProductSchema, type MoreNutrients, type NutritionSource, type OffDailyLine, type OffProduct, type PackagedCheck } from "@app/shared";
import { NO_LABEL, labelMore, servingOf, withBrand, type FoodReference } from "./openfoodfacts.adapter.js";
import { packSize, type PackSize } from "./packSize.js";
import { usdaWords } from "./usdaWords.js";

export interface PackagedRow {
  code: string;
  name: string;
  kcal: number;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  more: MoreNutrients;
  servingSize: string | null;
  quantity: string | null;
  numbersFit: boolean;
}
export interface OffRow extends PackagedRow {
  /** Words of Open Food Facts' own list of allergens. Empty says nothing about the food. */
  allergens: string[];
  traces: string[];
  /** Anything else in those two fields: what somebody typed, in their words. "gluten free" and
   *  "de:Weizeneiweiß" alike, so it is shown as typed, never under Contains, and never dropped. */
  listedAsTyped: string[];
}
export type RowRefusal = "bad_code" | "store_only" | "not_a_food" | "no_name" | "no_calories" | "out_of_bounds";
/** A row as the importer and the nightly update write it. */
export interface WrittenRow extends OffRow {
  scans: number;
  searchText: string;
}
/** A product whose numbers cannot be kept, though it is still the product it was: its allergens go with
 *  the refusal, so an edit that takes the calories away never takes the allergens (the food hunt's E1). */
export interface NumbersRefused {
  refused: "no_calories" | "out_of_bounds";
  code: string;
  /** The name as the edit now has it, so a demoted row is never half old and half new. */
  name: string;
  searchText: string;
  allergens: string[];
  traces: string[];
  listedAsTyped: string[];
}
export type RowResult = { row: WrittenRow } | NumbersRefused | { refused: Exclude<RowRefusal, NumbersRefused["refused"]>; code: string | null };

/** A product's name as the food search reads it, by the one rule the search reads what is typed
 *  (`usdaWords`), its brand kept apart so that "Milk · Amul" can rank as the food named "milk". */
export function packagedSearchText(name: string): string {
  const at = name.lastIndexOf(" · ");
  const words = (text: string): string => usdaWords(text).join(" ");
  return at < 0 ? words(name) : `${words(name.slice(0, at))} · ${words(name.slice(at + 3))}`;
}

/** What the file's text may hold and a database or a screen may not: control characters (one real row
 *  has a NUL in the middle of its ingredients) and the line separators. */
const clean = (text: string): string => text.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));
const round = (value: number, places: number): number => Number(value.toFixed(places));
const figure = (figures: Record<string, number>, name: string): number | null => figures[name] ?? null;

/** Open Food Facts' own closed list of allergens (data/taxonomies/allergens.json, read 2026-10-30), the
 *  rule that needs no word list of ours: a word on it is an allergen; "gluten free", "non", "sin gluten"
 *  and every other thing somebody typed is not, however it reads. */
const THEIR_ALLERGENS: ReadonlySet<string> = new Set(["apple", "banana", "beef", "celery", "chicken", "crustaceans", "eggs", "fish", "gelatin", "gluten", "kiwi", "lupin", "matsutake", "milk", "molluscs", "mustard", "nuts", "orange", "peach", "peanuts", "pork", "red caviar", "sesame seeds", "soybeans", "sulphur dioxide and sulphites", "yamaimo"]);

/** A tag or a word in plain words: "en:milk" and "milk" are "milk". Marks are the vowels of Indian and
 *  Thai words: without them दूध (milk) reads दध. Nothing a database's array or COPY needs escaped is left. */
const plainWord = (tag: string): string =>
  clean(tag.replace(/^[a-z]{2}:/i, "").replace(/&[a-z]+;/gi, " "))
    .replace(/[^\p{L}\p{M}\p{N} -]+/gu, " ")
    .replaceAll("-", " ")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .trim();

/** One field's words, sorted by whose list they are on. "none" is on neither: the list is simply empty.
 *  A word somebody typed may be a sentence, so it is given more room, and never cut mid-letter. */
export function allergenLists(tags: readonly string[]): { listed: string[]; typed: string[] } {
  const words = [...new Set(tags.map(plainWord))].filter((word) => word !== "" && word !== "none");
  return {
    listed: words.filter((word) => THEIR_ALLERGENS.has(word)),
    typed: words.filter((word) => !THEIR_ALLERGENS.has(word)).slice(0, 30).map((word) => clean(word.slice(0, 120))),
  };
}

/** How far a label's calories may be from what its protein, carbs, fat and alcohol come to (4, 4, 9
 *  and 7 kcal a gram) before it says to check the pack. Measured on the real lists, 2026-10-30: 3.2%
 *  of Open Food Facts' and 1.9% of USDA's are further apart than this. */
const FIT_KCAL = 15;
const FIT_SHARE = 0.3;
export function numbersFit(kcal: number, protein: number | null, carbs: number | null, fat: number | null, alcohol: number | null): boolean {
  if (protein === null || carbs === null || fat === null) return true; // missing, which is said apart
  const worked = 4 * protein + 4 * carbs + 9 * fat + 7 * (alcohol ?? 0);
  const apart = Math.abs(kcal - worked);
  return apart <= FIT_KCAL || apart / Math.max(kcal, worked, 1) <= FIT_SHARE;
}

/** The kJ figure typed into the kcal box (the food hunt's E5). Over 1,000 kcal no food holds, so a kJ figure
 *  beside it is the one to read. The same number in both boxes is one figure typed twice, and which it is
 *  the protein, carbs and fat say: it is read as kJ only where they fit kJ / 4.184 and do not fit the kcal
 *  figure (a smoked trout's "707 kcal, 704.6 kJ" is 168, as its macros are; a sauce's "152.72 and 152.72"
 *  stays 152.72, as its macros are). With no macros to tell, the kcal figure stays, as it always has. */
function joulesInKcalBox(kcal: number, joules: number | null, macros: { protein: number | null; carbs: number | null; fat: number | null; alcohol: number | null }): boolean {
  if (joules === null || joules <= 0) return false;
  if (kcal > 1000) return true;
  if (Math.abs(kcal - joules) > 0.01 * Math.max(kcal, joules)) return false;
  const { protein, carbs, fat, alcohol } = macros;
  if (protein === null || carbs === null || fat === null) return false;
  return numbersFit(joules / 4.184, protein, carbs, fat, alcohol) && !numbersFit(kcal, protein, carbs, fat, alcohol);
}

/** One product of either file, or why it is not kept. Blank is never a zero: a stated 0 kcal is
 *  Coca-Cola Zero, kept; no figure at all is not a food we can price. */
export function offRowOf(product: OffProduct): RowResult {
  const kind = classifyBarcode(product.code);
  if (kind.kind === "bad") return { refused: "bad_code", code: null };
  if (kind.kind === "store_only" || kind.kind === "not_a_food") return { refused: kind.kind, code: null };
  const code = kind.code;
  const rawName = clean(first(product.name)) || clean(first(product.genericName));
  if (rawName === "") return { refused: "no_name", code };
  // Read before the numbers: a product whose numbers are refused keeps these.
  const name = clean(withBrand(rawName, clean(first(product.brands))));
  const allergens = allergenLists(product.allergens);
  const traces = allergenLists(product.traces);
  const kept = { name, searchText: packagedSearchText(name), allergens: allergens.listed, traces: traces.listed, listedAsTyped: [...new Set([...allergens.typed, ...traces.typed])] };
  const f = product.figures;
  const protein = figure(f, "proteins_100g");
  const carbs = figure(f, "carbohydrates_100g");
  const fat = figure(f, "fat_100g");
  const fiber = figure(f, "fiber_100g");
  const alcohol = figure(f, "alcohol_100g");
  const stated = figure(f, "energy-kcal_100g");
  const joules = figure(f, "energy_100g");
  const kcalRaw = stated !== null && stated !== 0 && !joulesInKcalBox(stated, joules, { protein, carbs, fat, alcohol }) ? stated : joules !== null ? joules / 4.184 : stated;
  if (kcalRaw === null) return { refused: "no_calories", code, ...kept };
  const kcal = round(kcalRaw, 1);
  // Physical bounds: pure fat is 884 kcal per 100 g, and nothing holds more than 100 g of anything in 100 g.
  if (kcal < 0 || kcal > 1000 || [protein, carbs, fat, fiber].some((v) => v !== null && (v < 0 || v > 100))) return { refused: "out_of_bounds", code, ...kept };
  // Cleaned again after each cut: a cut can leave half an emoji, which Postgres' JSON refuses.
  const quantity = clean(clean(product.quantity ?? "").slice(0, 40));
  const serving = clean(clean(product.servingSize ?? "").slice(0, 60));
  return {
    row: {
      code,
      scans: product.scans ?? 0,
      kcal,
      proteinG: protein === null ? null : round(protein, 3),
      carbsG: carbs === null ? null : round(carbs, 3),
      fatG: fat === null ? null : round(fat, 3),
      more: labelMore(f),
      servingSize: serving === "" ? null : serving,
      quantity: quantity === "" ? null : quantity,
      numbersFit: numbersFit(kcal, protein, carbs, fat, alcohol),
      ...kept,
    },
  };
}

/** The files give alcohol in % by volume (756 of 756 figures on a real day), and alcohol weighs 0.789 g a ml. */
const GRAMS_PER_VOL = 0.789;

/** The CSV's columns the importer reads. A file without them has changed its shape, and is refused.
 *  The CSV mixes their estimates in with the labels' figures and cannot tell them apart (49 of a real
 *  day's 6,010 products), so a real server's list is loaded from the JSONL export, which marks them. */
export const OFF_CSV_COLUMNS = ["code", "product_name", "generic_name", "brands", "serving_size", "quantity", "allergens_en", "traces_en", "energy-kcal_100g", "energy_100g", "proteins_100g", "carbohydrates_100g", "fat_100g", "unique_scans_n"] as const;
const CSV_FIGURES = ["energy-kcal_100g", "energy_100g", "proteins_100g", "carbohydrates_100g", "fat_100g", "fiber_100g", "sugars_100g", "saturated-fat_100g", "monounsaturated-fat_100g", "polyunsaturated-fat_100g", "salt_100g", "sodium_100g", "alcohol_100g", "potassium_100g", "calcium_100g", "iron_100g", "magnesium_100g", "vitamin-d_100g"] as const;

/** The most the column holds. The real most today is 1,683. */
const MOST_SCANS = 2_147_483_647;
/** A scan count from either file; anything but a whole count that fits is none. */
const scansOf = (value: unknown): number => (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MOST_SCANS ? value : 0);

/** One tab-separated row of the download, under its header. */
export function offProductOfCsv(index: ReadonlyMap<string, number>, cells: readonly string[]): OffProduct {
  const cell = (name: string): string => cells[index.get(name) ?? -1] ?? "";
  const figures: Record<string, number> = {};
  for (const name of CSV_FIGURES) {
    const text = cell(name).trim();
    const value = text === "" ? Number.NaN : Number(text);
    if (Number.isFinite(value)) figures[name] = name === "alcohol_100g" ? value * GRAMS_PER_VOL : value;
  }
  return offProductSchema.parse({
    code: cell("code").trim(),
    name: cell("product_name"),
    genericName: cell("generic_name"),
    brands: cell("brands"),
    servingSize: cell("serving_size"),
    quantity: cell("quantity"),
    allergens: cell("allergens_en").split(","),
    traces: cell("traces_en").split(","),
    figures,
    scans: scansOf(cell("unique_scans_n").trim() === "" ? undefined : Number(cell("unique_scans_n"))),
  });
}

const GRAMS_PER: Readonly<Record<string, number>> = { g: 1, mg: 1e-3, "µg": 1e-6, "μg": 1e-6, mcg: 1e-6, kg: 1000 };

/** One line of the daily file or the full JSONL export, in the download's shape: grams under the same
 *  `_100g` names. Its figures marked `estimate` are Open Food Facts' own guess from the ingredients and
 *  are never read. Where a label gives the food as prepared, that is the set they choose, as the CSV
 *  does (0.5% of a real day). */
export function offProductOfDaily(line: OffDailyLine): OffProduct {
  const set = line.nutrition?.aggregated_set;
  const figures: Record<string, number> = {};
  const per100 = set?.per === "100g" || set?.per === "100ml";
  if (set !== undefined && per100) {
    for (const [name, one] of Object.entries(set.nutrients ?? {})) {
      if (one.source === "estimate" || one.value === undefined) continue;
      if (name === "energy-kcal") figures["energy-kcal_100g"] = one.value;
      else if (name === "energy-kj") figures["energy_100g"] = one.value;
      else if (name === "alcohol") figures["alcohol_100g"] = one.value * (one.unit === "g" ? 1 : GRAMS_PER_VOL);
      else {
        const toGrams = GRAMS_PER[one.unit ?? ""];
        if (toGrams !== undefined) figures[`${name}_100g`] = one.value * toGrams;
      }
    }
  }
  // A real day's 153 products have no plain name and one in a language: English, else the first there
  // is. One or two Latin letters ("x", "m", both real) name nothing; 牛奶 does.
  const inLanguage = Object.entries(line).filter((entry): entry is [string, string] => /^product_name_[a-z]{2}$/.test(entry[0]) && typeof entry[1] === "string" && entry[1].trim() !== "" && !/^\p{Script=Latin}{1,2}$/u.test(entry[1].trim()));
  const namedInLanguage = inLanguage.find(([key]) => key === "product_name_en")?.[1] ?? inLanguage[0]?.[1];
  const plainName = clean(first(line.product_name ?? undefined)) || clean(first(line.generic_name ?? undefined));
  return offProductSchema.parse({
    code: String(line.code).trim(),
    name: plainName === "" ? namedInLanguage : plainName,
    brands: line.brands ?? undefined,
    servingSize: line.serving_size ?? undefined,
    quantity: line.quantity ?? undefined,
    allergens: line.allergens_tags ?? [],
    traces: line.traces_tags ?? [],
    figures,
    scans: scansOf(line["unique_scans_n"]),
  });
}

/** A name written all in capitals, as USDA's often are, in ordinary letters. */
const readableName = (name: string): string =>
  /\p{Ll}/u.test(name) ? name : name.toLowerCase().replace(/(^|[\s(-])(\p{L})/gu, (_all, before: string, letter: string) => `${before}${letter.toUpperCase()}`);

/** USDA's serving, as a label would print it: its household words where they hold a weight
 *  ("1 Tbsp (15 ml)"), else its grams or millilitres. */
export function usdaServing(size: string, unit: string, household: string): string | null {
  const words = clean(household);
  const read = servingOf(words);
  if (read.grams !== 100 || read.unit !== "g") return words;
  const amount = Number(size);
  return Number.isFinite(amount) && amount > 0 && (unit === "g" || unit === "ml") ? `${String(amount)} ${unit}` : null;
}

/** One USDA branded product, its figures per 100 g in USDA's own units, or why it is not kept. */
export function usdaRowOf(product: { code: string; name: string; brand: string; size: string; unit: string; household: string; figures: Readonly<Record<string, number>> }): RowResult {
  const f = product.figures;
  const inGrams: Record<string, number> = { ...f };
  // labelMore reads every figure in grams, as Open Food Facts keeps them.
  for (const name of ["sodium_100g", "potassium_100g", "calcium_100g", "iron_100g", "magnesium_100g"]) if (f[name] !== undefined) inGrams[name] = f[name] / 1000;
  if (f["vitamin-d_100g"] !== undefined) inGrams["vitamin-d_100g"] = f["vitamin-d_100g"] / 1_000_000;
  return offRowOf(
    offProductSchema.parse({
      code: product.code,
      name: readableName(product.name),
      brands: readableName(product.brand),
      servingSize: usdaServing(product.size, product.unit, product.household) ?? "",
      allergens: [],
      traces: [],
      figures: inGrams,
    }),
  );
}

/** The canonical of a packaged product by its barcode: `off_` is what the food search has always
 *  named one, `pack_` what a scanned barcode names it; both read the lists below. */
const PACKAGED_CANONICAL = /^(?:off|pack)_(\d{8,14})$/;
export const packagedCode = (canonical: string): string | null => PACKAGED_CANONICAL.exec(canonical)?.[1] ?? null;
export { isPackagedCanonical };

/** Figures the search does not put forward: numbers that do not add up (Parle-G at 3.4 kcal), or 0 kcal
 *  on a blank panel, which is how a chicken fillet reads as nothing. */
export const isDoubtful = (found: { food: { kcal: number }; check: PackagedCheck }): boolean =>
  found.check === "doesnt_add_up" || (found.check === "part_missing" && found.food.kcal === 0);

/** Two lists more than this apart on a product's calories: one is wrong, and nothing says which. Real
 *  shares, 2026-10-30: 7.0% of the 324,580 products both hold. */
const LISTS_APART = 0.2;

export interface PackagedFood {
  food: FoodReference;
  allergens: string[];
  mayContain: string[];
  listedAsTyped: string[];
  /** Open Food Facts' licence asks for its notice where its words show, whoever gave the numbers. */
  allergensFrom: "openfoodfacts" | null;
  check: PackagedCheck;
}

/** The share of a whole pack that a serving's printed words say it is ("0.167 pizza", "half package",
 *  "1/6th of pack/60g"), or null. A share of a cup or a spoon says nothing about the pack. */
function shareOfWhole(printed: string): number | null {
  const read = /^(half|quarter|\d*\.\d+|\d+\/\d+)(?:th|rd|nd|st)?\s+(?:of\s+)?(\p{L}+)/u.exec(printed.trim().toLowerCase());
  const amount = read?.[1];
  const word = read?.[2];
  if (amount === undefined || word === undefined || !isCountMeasure(word)) return null;
  const [top, bottom] = amount.split("/");
  const value = amount === "half" ? 0.5 : amount === "quarter" ? 0.25 : bottom === undefined ? Number(top) : Number(top) / Number(bottom);
  return value > 0 && value < 1 ? value : null;
}
/** Two figures of one pack, as two lists round them. */
const SAME_WITHIN = 0.02;
/** Over this per 100, a food is an oil or a fat, whose millilitre weighs a tenth less than a gram. */
const OIL_KCAL = 880;
/** What a millilitre of a cooking oil weighs, in grams (sunflower, olive and soybean oil are 0.91 to 0.93). */
const OIL_GRAMS_PER_ML = 0.92;

/** The whole pack, or null where the list's size can't be taken for it. Open Food Facts' size is often
 *  USDA's serving copied in ("Pizza · Pep's": 160 g, and a serving is 0.167 pizza), so it is checked
 *  against what else is known. A product on one list has nothing to check it by: the grams on the
 *  choice let the person compare it with the pack in their hand. */
function wholePack(off: OffRow | null, usda: PackagedRow | null, numbers: PackagedRow, apart: boolean): PackSize | null {
  const size = packSize(off?.quantity);
  if (size === null || apart) return null;
  if (size.volume && numbers.kcal >= OIL_KCAL) return null;
  if (usda?.servingSize != null && servingOf(usda.servingSize) !== NO_LABEL && Math.abs(servingOf(usda.servingSize).grams - size.grams) <= size.grams * SAME_WITHIN) return null;
  for (const printed of [off?.servingSize, usda?.servingSize]) {
    const serving = servingOf(printed ?? undefined);
    if (serving === NO_LABEL) continue;
    const share = shareOfWhole(printed ?? "");
    if (share !== null && size.grams < (serving.grams / share) * 0.9) return null;
    // A whole pack lighter than one serving of it: one of the two is wrong.
    if (size.grams < serving.grams) return null;
  }
  return size;
}

/** What a person is told about a code the lists hold. The rule is structural, never a list of words:
 *  - the lists agree: Open Food Facts' row, which has the allergens, unless its numbers do not add up
 *    and USDA's do;
 *  - they disagree: USDA's, which comes from the maker's own label (Open Food Facts' is typed by
 *    volunteers), and the person is told to check the pack;
 *  - allergens are Open Food Facts' whichever list gave the numbers. USDA keeps none. */
export function packagedFoodOf(off: OffRow | null, usda: PackagedRow | null): PackagedFood | null {
  const only = off ?? usda;
  if (only === null) return null;
  const apart = off !== null && usda !== null && Math.abs(off.kcal - usda.kcal) > LISTS_APART * Math.max(off.kcal, usda.kcal);
  const numbers: PackagedRow = off === null || usda === null ? only : apart || (!off.numbersFit && usda.numbersFit) ? usda : off;
  const source: NutritionSource = numbers === off ? "openfoodfacts" : "usda";
  // The list that gave the numbers may print no serving where the other does.
  const ownServing = servingOf(numbers.servingSize ?? undefined);
  const printed = ownServing === NO_LABEL ? servingOf((numbers === off ? usda : off)?.servingSize ?? undefined) : ownServing;
  // A spoon of oil printed in millilitres weighs a tenth less than as many grams (the food hunt's E4).
  const serving = printed.volume && numbers.kcal >= OIL_KCAL ? { ...printed, grams: Math.round(printed.grams * OIL_GRAMS_PER_ML * 10) / 10 } : printed;
  const pack = wholePack(off, usda, numbers, apart);
  // At 0 kcal too: a blank panel is how a chicken fillet reads as 0. Water is told to check the pack,
  // which does no harm.
  const missing = numbers.proteinG === null || numbers.carbsG === null || numbers.fatG === null;
  return {
    food: {
      canonical: `pack_${numbers.code}`,
      name: numbers.name,
      // A label worked out above what any food holds (a 14 g spoon of oil printed "130 kcal" is 928.6) is held
      // to it, so the search row, the price and the saved meal say one number (the food hunt's A4).
      kcal: Math.min(MOST_KCAL_PER_100G, numbers.kcal),
      proteinG: numbers.proteinG ?? 0,
      carbsG: numbers.carbsG ?? 0,
      fatG: numbers.fatG ?? 0,
      fiberG: numbers.more.fiberG,
      serving: serving.grams,
      unit: serving.unit,
      source,
      more: numbers.more,
      ...(pack === null ? {} : { pack }),
    },
    allergens: off?.allergens ?? [],
    mayContain: off?.traces ?? [],
    listedAsTyped: off?.listedAsTyped ?? [],
    allergensFrom: off === null ? null : "openfoodfacts",
    check: apart ? "lists_differ" : !numbers.numbersFit ? "doesnt_add_up" : missing ? "part_missing" : "fine",
  };
}
