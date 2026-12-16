import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MEAL_PHOTO_KEPT_MOST, MEAL_SCAN_SAVE_SECONDS, MEAL_SCAN_TTL_SECONDS, type MealPhotoAnalysis, type WaitingMeal } from "@app/shared";
import { saveBody } from "../src/screens/food/outbox";
import {
  RETAKE_KEPT_MS,
  againWords,
  atScan,
  fitWithin,
  freshRetake,
  fromBase64,
  newSheet,
  onSheet,
  photoToSend,
  readSheetFile,
  saveWords,
  scanTrouble,
  sheetFileText,
  sheetItems,
  sheetLeftMs,
  sheetRows,
  toBase64,
  totalsWords,
  withExtra,
  withRowAmount,
  withRowFood,
} from "../src/screens/food/photo";

// A meal photo on the phone (ROADMAP Stage 5 33b-i).

/** Real phones' photos, each carrying the GPS position it was taken at (apps/api/test/fixtures/photos/README.md). */
const PHOTOS = ["iphone16.jpg", "samsung-a56-meta.jpg", "pixel7-meta.jpg", "progressive-exif-between-scans.jpg"] as const;
const photo = (name: string): Uint8Array => new Uint8Array(readFileSync(join(__dirname, "..", "..", "api", "test", "fixtures", "photos", name)));
const latin = (b: Uint8Array): string => Buffer.from(b).toString("latin1");

/** Every block of a JPEG, between and after its passes too, and what follows its end: read here, not
 *  by the cleaner. */
function blocksOf(b: Uint8Array): { blocks: { marker: number; body: Uint8Array }[]; afterEnd: number } {
  const blocks: { marker: number; body: Uint8Array }[] = [];
  let at = 2;
  for (;;) {
    const marker = b[at + 1] ?? -1;
    if (marker === 0xd9) return { blocks, afterEnd: b.length - (at + 2) };
    const length = ((b[at + 2] ?? 0) << 8) | (b[at + 3] ?? 0);
    if (marker !== 0xda) blocks.push({ marker, body: b.subarray(at + 4, at + 2 + length) });
    at += 2 + length;
    if (marker === 0xda) {
      while (!(b[at] === 0xff && ![0x00, 0xff, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7].includes(b[at + 1] ?? 0))) at += 1;
    }
  }
}

describe("the worst thing: a meal photo never leaves the phone with where or when it was taken", () => {
  it.each(PHOTOS)("%s goes with none of its tags, nothing after its end, and only what draws it", (name) => {
    const original = photo(name);
    // The photo carries the tags this guards against.
    expect(latin(original)).toContain("Exif\0\0");
    const sent = fromBase64(photoToSend(toBase64(original)) ?? "");
    expect(sent).not.toBeNull();
    const bytes = sent ?? new Uint8Array();
    const { blocks, afterEnd } = blocksOf(bytes);
    expect(afterEnd).toBe(0);
    for (const block of blocks) {
      // Tables, frames and JFIF; a colour profile; and at most the one fact of which way up it is.
      if (block.marker === 0xe1) {
        // "Exif", a TIFF header and ONE entry, the orientation (tag 0x0112): 32 bytes, nothing else.
        expect(latin(block.body.subarray(0, 6))).toBe("Exif\0\0");
        expect(block.body.length).toBe(32);
        expect(Array.from(block.body.subarray(14, 18))).toEqual([0x00, 0x01, 0x01, 0x12]);
      } else if (block.marker === 0xe2) {
        expect(latin(block.body.subarray(0, 12))).toBe("ICC_PROFILE\0");
      } else if (block.marker === 0xee) {
        // Adobe's block says how the colours are stored: the picture is drawn wrong without it.
        expect(latin(block.body.subarray(0, 5))).toBe("Adobe");
        expect(block.body.length).toBe(12);
      } else {
        expect([0xe0, 0xdb, 0xc4, 0xc0, 0xc1, 0xc2, 0xdd]).toContain(block.marker);
      }
    }
    // Read in the blocks, where tags live: the compressed picture can hold any three letters.
    const header = blocks.map((b) => latin(b.body)).join("");
    for (const words of ["http://ns.adobe.com/xap", "Photoshop", "GPS", "SEFT", "Image_UTC_Data", "MPF"]) expect(header).not.toContain(words);
  });

  it("sends nothing for what is no picture", () => {
    expect(photoToSend("not base64!")).toBeNull();
    expect(photoToSend(toBase64(new Uint8Array(2000).fill(7)))).toBeNull();
    const damaged = photo("pixel7-meta.jpg").subarray(0, 900);
    expect(photoToSend(toBase64(damaged))).toBeNull();
  });

  it("reads and writes base64 as the server does", () => {
    for (const n of [0, 1, 2, 3, 4, 5, 300]) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37) % 256);
      const text = toBase64(bytes);
      expect(text).toBe(Buffer.from(bytes).toString("base64"));
      expect(Array.from(fromBase64(text) ?? [])).toEqual(Array.from(bytes));
    }
    expect(fromBase64("abc")).toBeNull();
  });

  it("makes a photo no longer than 768 px on its longest side, never larger", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 768, height: 576 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 576, height: 768 });
    expect(fitWithin(600, 400)).toEqual({ width: 600, height: 400 });
  });
});

const NOW = new Date(2026, 9, 29, 13, 5);
const refused = (status: number, error: string, more: object = {}) => ({
  kind: "refused" as const,
  status,
  error,
  message: "The server's own words.",
  retryAfterSeconds: null,
  robotCheckKey: null,
  body: { error, message: "The server's own words.", requestId: "r", ...more },
});
const TOKEN = "t".repeat(40);

describe("the worst thing (33d): a scanner that will not come back never tells a member to try again later", () => {
  // OpenAI refusing the key answers nutrition_unavailable, and so does a pause a refusal brought on (round one,
  // H2); a 503 a later server may send is read the same. None promises a wait, for a meal or a label.
  it.each([
    ["the key or the model refused, or scanning switched off", refused(503, "nutrition_unavailable")],
    ["a 503 this phone has never heard of", refused(503, "something_new")],
  ] as const)("%s: no \"later\", no minutes, and the food search offered", (_, answer) => {
    for (const what of ["meal", "label"] as const) {
      const said = scanTrouble(answer, NOW, what);
      expect(said.words).not.toMatch(/later|minute/i);
      expect(said.search).toBe(true);
    }
  });

  it("only an outage's pause (scanner_paused) speaks of minutes", () => {
    expect(scanTrouble(refused(503, "scanner_paused", { retryAfterSeconds: 300 }), NOW).words).toMatch(/a few minutes/);
  });
});

describe("a scan that did not read the photo says why, what next, and keeps the free try", () => {
  it.each([
    ["a photo it could not read, with a free try", refused(422, "retake_required", { retakeToken: TOKEN }), "Couldn’t read that photo. Try again in better light. This try is free.", { token: TOKEN }, false, false],
    ["a photo it could not read, the free try used", refused(422, "retake_required"), "Couldn’t read that photo. Try another one.", "keep", false, false],
    ["a label with no weight for its serving, a free try given", refused(422, "label_no_weight", { retakeToken: TOKEN }), "This label gives no weight for one serving, so it can’t be read. Add your own numbers instead.", { token: TOKEN }, false, true],
    ["a label with no weight for its serving", refused(422, "label_no_weight"), "This label gives no weight for one serving, so it can’t be read. Add your own numbers instead.", "keep", false, true],
    ["the scanner busy, a free try given", refused(503, "scanner_unavailable", { retakeToken: TOKEN }), "Photo scanning is busy. Try again in a minute. This try is free.", { token: TOKEN }, false, false],
    ["the scanner busy", refused(503, "scanner_unavailable"), "Photo scanning is busy. Try again in a minute.", "keep", false, false],
    ["the person's scans paused", refused(503, "scanner_paused", { retryAfterSeconds: 300 }), "Photo scanning isn’t working right now. Try again in a few minutes, or search for the food.", "keep", true, false],
    ["the key refused, or scanning switched off", refused(503, "nutrition_unavailable"), "Photo scanning isn’t working right now. Search for the food or scan its barcode instead.", "keep", true, false],
    ["the key refused, a free try given back", refused(503, "nutrition_unavailable", { retakeToken: TOKEN }), "Photo scanning isn’t working right now. Search for the food or scan its barcode instead.", { token: TOKEN }, true, false],
    ["no scans left this month", refused(429, "quota_exceeded", { resetsAt: "2026-11-01T00:00:00.000Z" }), "You’ve used all your photo scans. More on 1 November.", "keep", true, false],
    ["no scans left today", refused(429, "quota_exceeded", { resetsAt: new Date(2026, 9, 30, 0, 0).toISOString() }), "You’ve used all your photo scans. More tomorrow.", "keep", true, false],
    ["no scans left, more later on the phone's own day (west of Greenwich)", refused(429, "quota_exceeded", { resetsAt: new Date(2026, 9, 29, 19, 0).toISOString() }), "You’ve used all your photo scans. More later today.", "keep", true, false],
    ["no scans left, no date sent", refused(429, "quota_exceeded"), "You’ve used all your photo scans for now.", "keep", true, false],
    // A business's free trial (4a-i): its scans are the trial's whole, so never "more on" a date.
    ["a business's free trial, its 5 used", refused(429, "quota_exceeded", { resetsAt: "2026-12-31T10:00:00.000Z", window: "trial", limit: 5, gymName: "Iron Temple" }), "You’ve used the 5 photo scans in Iron Temple’s free trial.", "keep", true, false],
    ["a business's free trial with no name sent: as any limit", refused(429, "quota_exceeded", { resetsAt: "2026-11-01T00:00:00.000Z", window: "trial", limit: 5 }), "You’ve used all your photo scans. More on 1 November.", "keep", true, false],
    ["too many tries, or a photo that took too long to send", refused(429, "rate_limited"), "Too many tries. Wait a few minutes, then try again.", "keep", false, false],
    ["the free try ran out", refused(400, "invalid_retake"), "That free try ran out. Take the photo again.", "clear", false, false],
    ["a picture it would not take", refused(400, "invalid_image"), "That photo couldn’t be read. Try another one.", "keep", false, false],
    ["a request it would not read", refused(400, "validation_error"), "That photo couldn’t be read. Try another one.", "keep", false, false],
    ["a fault of the server's", refused(500, "internal"), "Photo scanning didn’t work. Try again.", "keep", false, false],
    ["no answer", { kind: "no_answer" as const }, "No connection. Try again.", "keep", false, false],
  ] as const)("%s", (_, answer, words, retake, search, own) => {
    expect(scanTrouble(answer, NOW)).toEqual({ words, retake, search, own });
  });

  it.each([
    // A label's barcode was just found not to be listed: the person's own numbers, never the barcode again (round one, L1).
    ["the key refused, for a label", refused(503, "nutrition_unavailable"), "Photo scanning isn’t working right now. Search for the food or add your own numbers instead.", true, true],
    ["a 503 never heard of, for a label", refused(503, "something_new"), "Photo scanning isn’t working right now. Search for the food or add your own numbers instead.", true, true],
    ["busy, for a label: as a meal's", refused(503, "scanner_unavailable"), "Photo scanning is busy. Try again in a minute.", false, false],
    ["paused after an outage, for a label: as a meal's", refused(503, "scanner_paused", { retryAfterSeconds: 300 }), "Photo scanning isn’t working right now. Try again in a few minutes, or search for the food.", true, false],
  ] as const)("%s", (_, answer, words, search, own) => {
    expect(scanTrouble(answer, NOW, "label")).toMatchObject({ words, search, own });
  });

  it("a free try is sent only while the server still keeps it, less a minute", () => {
    const at = NOW.getTime();
    expect(RETAKE_KEPT_MS).toBe((MEAL_SCAN_TTL_SECONDS - 60) * 1000);
    expect(freshRetake({ token: TOKEN, at }, at)).toBe(TOKEN);
    expect(freshRetake({ token: TOKEN, at }, at + RETAKE_KEPT_MS - 1)).toBe(TOKEN);
    expect(freshRetake({ token: TOKEN, at }, at + RETAKE_KEPT_MS)).toBeNull();
    expect(freshRetake(null, at)).toBeNull();
  });

  it("never shows the server's own words for a refusal", () => {
    for (const status of [400, 422, 429, 500, 503]) expect(scanTrouble(refused(status, "x"), NOW).words).not.toContain("server's own");
  });

  it("reads a date it cannot read as none", () => {
    expect(againWords("soon", NOW)).toBeNull();
    expect(againWords(null, NOW)).toBeNull();
  });
});

const measures = [
  { id: "g" as const, name: "g", grams: 1 },
  { id: "serving" as const, name: "slice", grams: 30 },
];
const scanned = (name: string, canonical: string, start: { measure: "g" | "serving"; amount: number }, estimated = false): MealPhotoAnalysis["items"][number] => ({
  name,
  canonical,
  gramsPoint: 60,
  gramsRange: [50, 70],
  portionSource: "default",
  nutritionSource: "curated",
  kcalPoint: 160,
  kcalLow: 140,
  kcalHigh: 180,
  proteinG: 5,
  carbsG: 30,
  fatG: 2,
  measures,
  startsAt: start,
  portionEstimated: estimated,
  closeFoods: [],
});
const ANALYSIS: MealPhotoAnalysis = {
  scanToken: "s".repeat(40),
  mealName: "Toast and eggs",
  items: [scanned("Toast", "toast", { measure: "serving", amount: 2 }), scanned("Eggs (scrambled)", "eggs_scrambled", { measure: "g", amount: 120 }, true)],
  unknownItems: ["green sauce"],
  photoQuality: "good",
  totals: { kcalPoint: 320, kcalLow: 280, kcalHigh: 360, proteinG: 10, carbsG: 60, fatG: 4 },
  confirmed: false,
};
const MILK = { canonical: "milk_whole", name: "Milk, whole", source: "usda" as const, measures, startsAt: { measure: "g" as const, amount: 240 } };
/** Kd's chicken taco, the photo having seen beef: 150 g, 18 g protein, 20 g carbs, 9 g fat. */
const TACO = { name: "Chicken taco", grams: 150, own: { proteinG: 18, carbsG: 20, fatG: 9 } };

describe("the photo's meal while it is reviewed", () => {
  it("starts each food where the server started it, in the meal the time of day says", () => {
    const sheet = newSheet(ANALYSIS, NOW);
    expect(sheet.mealType).toBe("lunch");
    expect(newSheet(ANALYSIS, new Date(2026, 9, 29, 8, 0)).mealType).toBe("breakfast");
    expect(sheetItems(sheet)).toEqual([
      { canonical: "toast", measure: "serving", amount: 2 },
      { canonical: "eggs_scrambled", measure: "g", amount: 120 },
    ]);
    expect(sheetRows(sheet).map((r) => [r.name, r.estimated])).toEqual([["Toast", false], ["Eggs (scrambled)", true]]);
    expect(atScan(sheet)).toBe(true);
  });

  it("sends a food changed, taken off or added; the scan's own numbers stand only while it is as scanned", () => {
    const sheet = newSheet(ANALYSIS, NOW);
    const more = withRowAmount(sheet, "s1", { measure: "g", amount: "150" });
    expect(sheetRows(more)[1]?.estimated).toBe(false);
    expect(atScan(more)).toBe(false);
    const off = withRowAmount(sheet, "s0", null);
    expect(sheetItems(off)).toEqual([{ canonical: "eggs_scrambled", measure: "g", amount: 120 }]);
    expect(atScan(off)).toBe(false);
    const milk = withExtra(off, { food: MILK, amount: { measure: "g", amount: "240" } });
    expect(sheetItems(milk)).toEqual([{ canonical: "eggs_scrambled", measure: "g", amount: 120 }, { canonical: "milk_whole", measure: "g", amount: 240 }]);
    expect(atScan(milk)).toBe(false);
    expect([...onSheet(milk)].sort()).toEqual(["eggs_scrambled", "milk_whole", "toast"]);
    expect(sheetItems(withRowAmount(milk, "x0", null))).toEqual([{ canonical: "eggs_scrambled", measure: "g", amount: 120 }]);
  });

  it("changes a food the photo got wrong to another, sends that one in its place, and goes back to what the photo saw", () => {
    const sheet = newSheet(ANALYSIS, NOW);
    const milk = withRowFood(sheet, "s0", { food: MILK, amount: { measure: "g", amount: "60" } });
    expect(sheetRows(milk).map((r) => [r.key, r.name, r.wasSeen, r.added])).toEqual([
      ["s0", "Milk, whole", "Toast", false],
      ["s1", "Eggs (scrambled)", null, false],
    ]);
    expect(sheetItems(milk)).toEqual([{ canonical: "milk_whole", measure: "g", amount: 60 }, { canonical: "eggs_scrambled", measure: "g", amount: 120 }]);
    expect(atScan(milk)).toBe(false);
    // The scan's toast stays off the search's list, and the food in its place is not offered twice.
    expect([...onSheet(milk)].sort()).toEqual(["eggs_scrambled", "milk_whole", "toast"]);
    // Its amount changes the food in its place; Undo is the toast at its own amount again.
    const more = withRowAmount(milk, "s0", { measure: "g", amount: "90" });
    expect(sheetItems(more)?.[0]).toEqual({ canonical: "milk_whole", measure: "g", amount: 90 });
    expect(sheetItems(withRowFood(more, "s0", null))?.[0]).toEqual({ canonical: "toast", measure: "serving", amount: 2 });
    expect(atScan(withRowFood(more, "s0", null))).toBe(true);
    // Taken off, the place goes with it, and a later Undo has nothing to bring back.
    const off = withRowAmount(more, "s0", null);
    expect(sheetItems(off)).toEqual([{ canonical: "eggs_scrambled", measure: "g", amount: 120 }]);
    expect(off.replaced[0]).toBeNull();
  });

  it("sends the person's own food as their numbers, in a row's place or added", () => {
    const sheet = withExtra(withRowFood(newSheet(ANALYSIS, NOW), "s0", { own: TACO }), { own: { ...TACO, name: "Salsa", grams: 30, own: { proteinG: 0, carbsG: 3, fatG: 0 } } });
    expect(sheetRows(sheet).map((r) => [r.name, r.source, r.canonical, r.amount.amount, r.wasSeen])).toEqual([
      ["Chicken taco", "own", null, "150", "Toast"],
      ["Eggs (scrambled)", "curated", "eggs_scrambled", "120", null],
      ["Salsa", "own", null, "30", null],
    ]);
    expect(sheetItems(sheet)).toEqual([TACO, { canonical: "eggs_scrambled", measure: "g", amount: 120 }, { name: "Salsa", grams: 30, own: { proteinG: 0, carbsG: 3, fatG: 0 } }]);
    // Changed in its own form, it is the new numbers.
    const changed = withRowFood(sheet, "x0", { own: { ...TACO, name: "Salsa", grams: 40, own: { proteinG: 0, carbsG: 4, fatG: 0 } } });
    expect(sheetItems(changed)?.[2]).toEqual({ name: "Salsa", grams: 40, own: { proteinG: 0, carbsG: 4, fatG: 0 } });
  });

  it("sends nothing while a food has no amount or no food is left", () => {
    const sheet = newSheet(ANALYSIS, NOW);
    expect(sheetItems(withRowAmount(sheet, "s0", { measure: "", amount: "2" }))).toBeNull();
    expect(sheetItems(withRowAmount(sheet, "s0", { measure: "g", amount: "" }))).toBeNull();
    expect(sheetItems(withRowAmount(withRowAmount(sheet, "s0", null), "s1", null))).toBeNull();
  });

  it("is kept and read back whole while it can still be saved, and never after", () => {
    const sheet = withExtra(withExtra(newSheet(ANALYSIS, NOW), { food: MILK, amount: { measure: "g", amount: "240" } }), { own: TACO });
    const text = sheetFileText(sheet);
    expect(readSheetFile(text, NOW)).toEqual(sheet);
    expect(sheetLeftMs(sheet, NOW)).toBe(MEAL_SCAN_SAVE_SECONDS * 1000);
    const nearlyGone = new Date(NOW.getTime() + MEAL_SCAN_SAVE_SECONDS * 1000 - 30_000);
    expect(readSheetFile(text, nearlyGone)).toBeNull();
    expect(readSheetFile(text, new Date(NOW.getTime() + 23 * 3600 * 1000))).toEqual(sheet);
    expect(readSheetFile("", NOW)).toBeNull();
    expect(readSheetFile("{", NOW)).toBeNull();
    expect(readSheetFile(JSON.stringify({ ...JSON.parse(text), amounts: [null] }), NOW)).toBeNull();
    expect(readSheetFile(JSON.stringify({ ...JSON.parse(text), replaced: [null] }), NOW)).toBeNull();
    expect(readSheetFile(JSON.stringify({ ...JSON.parse(text), version: 2 }), NOW)).toBeNull();
  });

  it("keeps the photo as it was sent, so it is shown when the meal is reopened; never one too large to keep", () => {
    const photo = toBase64(new Uint8Array(3000).fill(9));
    const sheet = newSheet(ANALYSIS, NOW, photo);
    expect(sheet.photo).toBe(photo);
    expect(readSheetFile(sheetFileText(sheet), NOW)?.photo).toBe(photo);
    expect(newSheet(ANALYSIS, NOW, "A".repeat(MEAL_PHOTO_KEPT_MOST + 4)).photo).toBeUndefined();
    expect(newSheet(ANALYSIS, NOW).photo).toBeUndefined();
    // A file whose photo is not base64 is not read.
    expect(readSheetFile(JSON.stringify({ ...JSON.parse(sheetFileText(sheet)), photo: "<script>" }), NOW)).toBeNull();
  });

  it("names the meal it saves to, and the meal's numbers in one line", () => {
    expect(saveWords("lunch")).toBe("Save to Lunch");
    expect(saveWords("snack")).toBe("Save to Snack");
    // Each number stays with its unit where the line wraps on a small phone.
    expect(totalsWords({ kcalPoint: 1846, kcalLow: 1800, kcalHigh: 1900, proteinG: 56.4, carbsG: 51, fatG: 47 })).toBe(
      "1,846 kcal · Protein 56 g · Carbs 51 g · Fat 47 g",
    );
  });
});

describe("a photo's meal kept on the phone is sent as the scan's save", () => {
  const body = { id: "0b5a5b1e-1d6a-4c1e-9b1a-2f5c3d4e5f60", mealName: "Toast and eggs", takenAt: "2026-10-29T12:05:00.000Z", mealType: "lunch" as const, items: [{ canonical: "toast", measure: "serving", amount: 2 }] };
  const waiting: WaitingMeal = { id: body.id, body, items: null, totals: null, tried: false };
  it("with its scan and without its name, which the server keeps from the scan", () => {
    expect(saveBody({ ...waiting, scanToken: TOKEN })).toEqual({ id: body.id, takenAt: body.takenAt, mealType: "lunch", items: body.items, scanToken: TOKEN });
  });
  it("and a typed meal as typed", () => {
    expect(saveBody(waiting)).toBe(body);
  });
});
