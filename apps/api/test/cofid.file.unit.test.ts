// ROADMAP 43d — the UK's food table read for the importer: every figure from its own column, per
// 100 g; a number the table does not give is null, never guessed; a food our list already shows, or
// a code that names two foods, is left out. The workbook is built here, a few rows in the table's
// own layout (three sheets, its own titles, the Inorganics sheet's untitled code column).
import { describe, expect, it } from "vitest";
import { CURATED_FOODS } from "../src/modules/nutrition/foods.js";
import { cofidFoods, cofidId, cofidTable, curatedCofidCodes } from "../tools/cofid-file.js";
import { usdaFoodRow } from "../tools/usda-table.js";

/** A zip of stored (uncompressed) files, as `unzip` reads one. */
function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, "utf8");
    const data = Buffer.from(text, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

const COLUMNS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** A workbook whose sheets are rows of cells: a string goes into the shared strings, as the
 *  table's words do, and a number is written as a value. */
function workbook(sheets: Record<string, (string | number | null)[][]>): Buffer {
  const shared: string[] = [];
  const cell = (value: string | number | null, ref: string): string => {
    if (value === null) return "";
    if (typeof value === "number") return `<c r="${ref}"><v>${String(value)}</v></c>`;
    shared.push(value);
    return `<c r="${ref}" t="s"><v>${String(shared.length - 1)}</v></c>`;
  };
  const files: Record<string, string> = {};
  const names = Object.keys(sheets);
  names.forEach((name, at) => {
    const rows = (sheets[name] ?? []).map((row, r) =>
      `<row r="${String(r + 1)}">${row.map((v, c) => cell(v, `${COLUMNS.charAt(c)}${String(r + 1)}`)).join("")}</row>`).join("");
    files[`xl/worksheets/sheet${String(at + 1)}.xml`] = `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
  });
  const escape = (s: string): string => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  files["xl/workbook.xml"] = `<workbook xmlns:r="r"><sheets>${names.map((n, at) => `<sheet name="${escape(n)}" sheetId="${String(at + 1)}" r:id="rId${String(at + 1)}"/>`).join("")}</sheets></workbook>`;
  files["xl/_rels/workbook.xml.rels"] = `<Relationships>${names.map((_, at) => `<Relationship Id="rId${String(at + 1)}" Type="ws" Target="worksheets/sheet${String(at + 1)}.xml"/>`).join("")}</Relationships>`;
  files["xl/sharedStrings.xml"] = `<sst>${shared.map((s) => `<si><t>${escape(s)}</t></si>`).join("")}</sst>`;
  return zip(files);
}

const PROXIMATE_TITLES = [
  "Food Code", "Food Name", "Description", "Energy (kcal) (kcal)", "Protein (g)", "Carbohydrate (g)", "Fat (g)",
  "AOAC fibre (g)", "NSP (g)", "Total sugars (g)", "Satd FA /100g fd (g)", "Mono FA /100g food (g)", "Poly FA /100g food (g)", "Cholesterol (mg)",
];
const INORGANIC_TITLES = [" ", "Food Name", "Sodium (mg)", "Potassium (mg)", "Calcium (mg)", "Magnesium (mg)", "Iron (mg)"];
const VITAMIN_TITLES = ["Food Code", "Food Name", "Vitamin D (µg)", "Vitamin C (mg)"];

/** One food in all three sheets. Each figure its own value, so a column read from another fails. */
interface Food { code: string; name: string; proximates?: (string | number | null)[]; inorganics?: (string | number | null)[]; vitamins?: (string | number | null)[] }
const RAITA: Food = {
  code: "17-832", name: "Raita, homemade",
  proximates: [57, 4.4, 5.8, 2.4, 0.6, 0.5, 5.1, 1.5, 0.6, 0.2, 9],
  inorganics: [48, 210, 150, 16, 0.2],
  vitamins: [0.1, 3],
};

function table(foods: readonly Food[], { inorganicName }: { inorganicName?: (food: Food) => string } = {}): Buffer {
  return workbook({
    "1.3 Proximates": [PROXIMATE_TITLES, [null, null, null, "KCALS", "PROT"], ...foods.map((f) => [f.code, f.name, "Recipe", ...(f.proximates ?? [])])],
    "1.4 Inorganics": [INORGANIC_TITLES, ...foods.map((f) => [f.code, inorganicName?.(f) ?? f.name, ...(f.inorganics ?? [])])],
    "1.5 Vitamins": [VITAMIN_TITLES, ...foods.map((f) => [f.code, f.name, ...(f.vitamins ?? [])])],
  });
}

describe("the UK's food table, read for the importer (ROADMAP 43d)", () => {
  it("reads every figure from its own column, per 100 g, in the table's units", () => {
    const { foods } = cofidFoods(table([RAITA]), new Set());
    const raita = foods.get(1_101_700_832);
    expect(raita?.description).toBe("Raita, homemade");
    expect(Object.fromEntries(raita?.figures ?? [])).toEqual({
      kcal: 57, proteinG: 4.4, carbsG: 5.8, fatG: 2.4, fiberG: 0.6, sugarsG: 5.1, satFatG: 1.5, monoFatG: 0.6, polyFatG: 0.2,
      cholesterolMg: 9, sodiumMg: 48, potassiumMg: 210, calciumMg: 150, magnesiumMg: 16, ironMg: 0.2, vitaminDUg: 0.1, vitaminCMg: 3,
    });
    // No household measure: the table gives none, so it is served by the gram.
    expect(raita?.portions).toEqual([]);
    const row = raita === undefined ? null : usdaFoodRow("cofid", raita);
    expect(row).toMatchObject({ release: "cofid", fdc_id: 1_101_700_832, kcal: 57, serving_grams: 100, serving_unit: "g" });
  });

  it("refuses a number the table does not give, never guessing it; a trace is none, as the list reads one", () => {
    const { foods } = cofidFoods(table([{ code: "12-373", name: "Lassi, sweetened", proximates: ["N", 2.6, "", "Tr", "N", "N"] }]), new Set());
    const lassi = foods.get(1_101_200_373);
    expect(lassi?.figures.get("kcal")).toBeNull();
    expect(lassi?.figures.get("carbsG")).toBeNull();
    expect(lassi?.figures.get("fatG")).toBe(0);
    expect(lassi?.figures.get("fiberG")).toBeNull();
    expect(lassi?.figures.get("sodiumMg")).toBeNull();
    // A food without its calories is kept, as USDA's are, and the search never offers it.
    expect(lassi === undefined ? null : usdaFoodRow("cofid", lassi)?.kcal).toBeNull();
  });

  it("falls back to the older fibre figure only where AOAC fibre is not given, as the list's check does", () => {
    const archive = table([{ code: "15-641", name: "Curry, chick pea dhal, homemade", proximates: [152, 7.9, 17.8, 6.1, "N", 3.2] }]);
    expect(cofidFoods(archive, new Set()).foods.get(1_101_500_641)?.figures.get("fiberG")).toBe(3.2);
    expect(cofidTable(archive).get("15-641")?.figures.get("fiberG")).toBe(3.2);
  });

  it("leaves out a food our list already shows, and a code the table gives to two foods", () => {
    const read = cofidFoods(table([
      RAITA,
      { code: "13-669", name: "Aubergine, flesh and skin, roasted in rapeseed oil", proximates: [62] },
      { code: "13-669", name: "Watercress, raw", proximates: [10] },
      { code: "11-459", name: "Chapatis, made without fat", proximates: [202] },
    ]), new Set(["11-459"]));
    expect([...read.foods.keys()]).toEqual([1_101_700_832]);
    expect(read.alreadyListed).toBe(1);
    expect(read.doubled).toEqual(["13-669"]);
  });

  it("leaves out every code our own list cites, read from the list itself", () => {
    const codes = curatedCofidCodes(CURATED_FOODS);
    expect(codes.size).toBe(51);
    for (const code of codes) expect(code).toMatch(/^\d{2}-\d{3,4}$/);
    expect(codes.has("11-459")).toBe(true); // Roti / Chapati
    expect(codes.has("12-495")).toBe(true); // Paneer
    expect(curatedCofidCodes([{ citation: "usda-sr:174076" }, { citation: "uk-cofid:17-832" }])).toEqual(new Set(["17-832"]));
  });

  it("stops when a sheet names a code's food as another, rather than give one food another's figures", () => {
    expect(() => cofidFoods(table([RAITA], { inorganicName: () => "Rice pudding" }), new Set())).toThrow(/17-832/);
  });

  it("keeps every code's id apart from USDA's and the tests', inside the column's range", () => {
    expect(cofidId("15-641")).toBe(1_101_500_641);
    expect(cofidId("50-1173")).toBe(1_105_001_173);
    expect(cofidId("99-99999")).toBeLessThan(2_147_483_647);
    expect(cofidId("1-641")).toBeNull();
    expect(cofidId("15-641a")).toBeNull();
  });
});
