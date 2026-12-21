// The UK table's workbook (McCance and Widdowson's Composition of Foods Integrated
// Dataset, 2021), read for `check-food-sources.ts` and, since ROADMAP 43d, for
// `import-usda.ts`, which loads its foods beside USDA's as the release `cofid`.
//
// Published by the UK government under the Open Government Licence v3.0, which lets an app
// "copy, publish, distribute and transmit the Information" and "exploit the Information
// commercially and non-commercially ... by including it in your own product or application",
// on condition that the app shows "Contains public sector information licensed under the Open
// Government Licence v3.0." (read 2026-12-21; the phone's credit line says it).
import { download, fail, unzip, type UsdaEntry, type UsdaNutrient } from "./usda-files.js";

export const COFID_URL =
  "https://assets.publishing.service.gov.uk/media/60538b91e90e07527df82ae4/McCance_Widdowsons_Composition_of_Foods_Integrated_Dataset_2021..xlsx";

/** The file's name in the cache, the checker's and the importer's alike. */
export const COFID_FILE = "uk-cofid-2021.xlsx";

/** Measured 2026-12-21 on the file as downloaded that day; the government publishes none. The
 *  importer checks it, as it checks USDA's two (`usda-files.ts`), since it writes production. */
export const COFID_SHA256 = "436e9445ef2adb2a75f3d7edd51302de3adad25385f9795fc94ba58bd030e97d";

export interface CofidEntry {
  /** CoFID's food name. */
  description: string;
  /** CoFID's own note on what the food is and how it was sampled or made. */
  note: string;
  figures: Map<UsdaNutrient, number | null>;
}

const decodeXml = (s: string): string =>
  s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&");

/** One sheet of the workbook: its first row (the titles) and every row, as column letter → text. */
interface Sheet {
  rows: Map<string, string>[];
  /** The column whose title passes `title`. */
  column: (title: string | ((title: string) => boolean)) => string;
}

function workbook(archive: Buffer): (name: string) => Sheet {
  const files = unzip(archive, (name) => name.startsWith("xl/"));
  const xml = (name: string): string => files.get(name)?.toString("utf8") ?? fail(`no ${name} in the workbook`);
  const shared = [...xml("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((si) =>
    decodeXml([...(si[1] ?? "").matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1] ?? "").join("")),
  );
  const rels = xml("xl/_rels/workbook.xml.rels");
  return (name: string): Sheet => {
    const sheets = [...xml("xl/workbook.xml").matchAll(/<sheet [^>]*>/g)].map((m) => m[0]);
    const sheetRel = /r:id="([^"]+)"/.exec(sheets.find((s) => s.includes(`name="${name}"`)) ?? "")?.[1] ?? fail(`no ${name} sheet`);
    const target = [...rels.matchAll(/<Relationship [^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${sheetRel}"`));
    const sheetPath = /Target="([^"]+)"/.exec(target ?? "")?.[1] ?? fail(`no ${name} sheet file`);
    const rows: Map<string, string>[] = [];
    for (const rowXml of xml(`xl/${sheetPath}`).matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = new Map<string, string>();
      for (const cell of (rowXml[1] ?? "").matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const column = cell[1] ?? "";
        const attributes = cell[2] ?? "";
        const inner = cell[3] ?? "";
        const value = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
        if (attributes.includes('t="s"')) cells.set(column, shared[Number(value)] ?? "");
        else if (attributes.includes('t="inlineStr"')) cells.set(column, decodeXml(/<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)?.[1] ?? ""));
        else cells.set(column, decodeXml(value ?? ""));
      }
      rows.push(cells);
    }
    const header = rows[0] ?? fail(`an empty ${name} sheet`);
    const column = (title: string | ((title: string) => boolean)): string =>
      [...header].find(([, v]) => (typeof title === "string" ? v === title : title(v)))?.[0] ?? fail(`no "${String(title)}" column in ${name}`);
    return { rows, column };
  };
}

/** A figure of the table. "Tr" (trace) is 0; "N" (not measured) and an empty cell are null,
 *  never a zero; anything else that is not a number stops the run. */
function figure(sheet: Sheet, row: Map<string, string> | undefined, title: string | ((title: string) => boolean)): number | null {
  const raw = (row?.get(sheet.column(title)) ?? "").trim();
  if (raw === "Tr") return 0;
  if (raw === "N" || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : fail(`"${raw}" in ${String(title)}`);
}

const FOOD_CODE = /^\d{2}-\d+$/;

/** CoFID's "1.3 Proximates" sheet, by food code. "Tr" (trace) is 0; "N" (not
 *  measured) and an empty cell are null. Fibre is AOAC, or NSP where AOAC is null. */
export function cofidTable(archive: Buffer): Map<string, CofidEntry> {
  const sheet = workbook(archive)("1.3 Proximates");
  const code = sheet.column("Food Code");
  const name = sheet.column("Food Name");
  const note = sheet.column("Description");
  const table = new Map<string, CofidEntry>();
  for (const row of sheet.rows.slice(1)) {
    const id = row.get(code);
    if (id === undefined || !FOOD_CODE.test(id)) continue;
    const figures = new Map<UsdaNutrient, number | null>([
      ["kcal", figure(sheet, row, "Energy (kcal) (kcal)")],
      ["proteinG", figure(sheet, row, "Protein (g)")],
      ["carbsG", figure(sheet, row, "Carbohydrate (g)")],
      ["fatG", figure(sheet, row, "Fat (g)")],
      ["fiberG", figure(sheet, row, "AOAC fibre (g)") ?? figure(sheet, row, "NSP (g)")],
    ]);
    table.set(id, { description: row.get(name) ?? "", note: row.get(note) ?? "", figures });
  }
  return table;
}

/** A food code ("15-641": food group 15, food 641) as an id of `usda_foods`, far above both
 *  USDA releases (the survey release ends near 2,800,000) and the tests' fixtures (from
 *  90,000,000), and below the column's integer limit. Null for any other code. */
export function cofidId(code: string): number | null {
  const parts = /^(\d{2})-(\d{1,5})$/.exec(code);
  return parts === null ? null : 1_100_000_000 + Number(parts[1]) * 100_000 + Number(parts[2]);
}

/** Every figure of the food table the importer writes, by sheet and title, per 100 g in USDA's
 *  units. The five the curated list cites are read as `cofidTable` reads them. */
const FIGURES: readonly (readonly [sheet: string, key: UsdaNutrient, title: string | ((title: string) => boolean)])[] = [
  ["1.3 Proximates", "kcal", "Energy (kcal) (kcal)"],
  ["1.3 Proximates", "proteinG", "Protein (g)"],
  ["1.3 Proximates", "carbsG", "Carbohydrate (g)"],
  ["1.3 Proximates", "fatG", "Fat (g)"],
  ["1.3 Proximates", "sugarsG", "Total sugars (g)"],
  ["1.3 Proximates", "satFatG", "Satd FA /100g fd (g)"],
  ["1.3 Proximates", "monoFatG", "Mono FA /100g food (g)"],
  ["1.3 Proximates", "polyFatG", "Poly FA /100g food (g)"],
  ["1.3 Proximates", "cholesterolMg", "Cholesterol (mg)"],
  ["1.4 Inorganics", "sodiumMg", "Sodium (mg)"],
  ["1.4 Inorganics", "potassiumMg", "Potassium (mg)"],
  ["1.4 Inorganics", "calciumMg", "Calcium (mg)"],
  ["1.4 Inorganics", "ironMg", "Iron (mg)"],
  ["1.4 Inorganics", "magnesiumMg", "Magnesium (mg)"],
  // Its title carries the micro sign, which the workbook may write either way.
  ["1.5 Vitamins", "vitaminDUg", (title) => title.startsWith("Vitamin D (")],
  ["1.5 Vitamins", "vitaminCMg", "Vitamin C (mg)"],
];

export interface CofidFoods {
  foods: Map<number, UsdaEntry>;
  /** Codes the curated list already cites: that food is not loaded twice. */
  alreadyListed: number;
  /** Codes the table gives to two different foods: neither is loaded, since the code names neither. */
  doubled: string[];
}

/** The table's foods as the importer's entries, by id. A food the curated list already cites
 *  (`listed`: the codes of its `uk-cofid:` citations) is left out, so a dish is never in the
 *  search twice, once by our name and once by the table's. The table gives no household measure,
 *  so a food is served by the gram (`usdaServing`). */
export function cofidFoods(archive: Buffer, listed: ReadonlySet<string>): CofidFoods {
  const sheet = workbook(archive);
  const proximates = sheet("1.3 Proximates");
  const sheets = new Map(["1.3 Proximates", "1.4 Inorganics", "1.5 Vitamins"].map((name) => [name, name === "1.3 Proximates" ? proximates : sheet(name)]));
  const byCode = new Map<string, Map<string, Map<string, string>>>();
  const code = proximates.column("Food Code");
  const name = proximates.column("Food Name");
  const nameOf = new Map<string, string>();
  for (const [sheetName, s] of sheets) {
    // The Inorganics sheet leaves its code column untitled (" "); it is the same column.
    const title = s.rows[0]?.get(code)?.trim();
    if (title !== "Food Code" && title !== "") fail(`no food codes in ${sheetName}`);
    const foodName = s.column("Food Name");
    const rows = new Map<string, Map<string, string>>();
    for (const row of s.rows.slice(1)) {
      const id = row.get(code) ?? "";
      if (!FOOD_CODE.test(id) || rows.has(id)) continue;
      rows.set(id, row);
      // Each sheet must name each code's food as Proximates does, or a figure would be another food's.
      const named = (row.get(foodName) ?? "").trim();
      const first = nameOf.get(id);
      if (first === undefined) nameOf.set(id, named);
      else if (first !== named) fail(`${id} is "${named}" in ${sheetName} and "${first}" in 1.3 Proximates`);
    }
    byCode.set(sheetName, rows);
  }
  const times = new Map<string, number>();
  for (const row of proximates.rows.slice(1)) {
    const id = row.get(code) ?? "";
    if (FOOD_CODE.test(id) && (row.get(name) ?? "").trim() !== "") times.set(id, (times.get(id) ?? 0) + 1);
  }
  const out: CofidFoods = { foods: new Map(), alreadyListed: 0, doubled: [] };
  for (const [id, count] of times) {
    const fdcId = cofidId(id);
    if (count > 1) out.doubled.push(id);
    else if (listed.has(id)) out.alreadyListed += 1;
    else if (fdcId !== null) {
      const figures = new Map<UsdaNutrient, number | null>();
      for (const [sheetName, key, title] of FIGURES) {
        const s = sheets.get(sheetName) ?? fail(`no ${sheetName} sheet`);
        figures.set(key, figure(s, byCode.get(sheetName)?.get(id), title));
      }
      const row = byCode.get("1.3 Proximates")?.get(id);
      figures.set("fiberG", figure(proximates, row, "AOAC fibre (g)") ?? figure(proximates, row, "NSP (g)"));
      out.foods.set(fdcId, { fdcId, description: (row?.get(name) ?? "").trim(), figures, portions: [] });
    }
  }
  return out;
}

/** The codes our own list cites from the UK's table (`uk-cofid:<code>`): those foods the list
 *  shows by its own name, so the importer leaves them out. */
export const curatedCofidCodes = (foods: readonly { citation: string }[]): Set<string> =>
  new Set(foods.flatMap((food) => (food.citation.startsWith("uk-cofid:") ? [food.citation.slice("uk-cofid:".length)] : [])));

/** The table, downloaded (once) into `cache`, checked against its digest and read. */
export async function loadCofid(cache: string, listed: ReadonlySet<string>): Promise<CofidFoods> {
  return cofidFoods(await download(COFID_URL, COFID_FILE, cache, COFID_SHA256), listed);
}
