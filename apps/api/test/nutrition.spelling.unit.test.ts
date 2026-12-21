// ROADMAP 43c: a typed word the food list does not know, read as the word it nearly is.
// The list's words are the food list's own (`fixtures/usda-words.csv`: every word of
// `search_text` in this folder's loaded table, 2026-12-21, with how many foods use it). The
// spellings are NOT from the list: they are how menus, packs and people write these foods,
// and the foods the list lacks are real dishes it has never heard of. The widest check is
// `fixtures/packaged-words.csv`: the commonest words of the names of 3% of this folder's
// Open Food Facts products (2.9 million) that the food list's index finds no food for
// (round one's reviewer drew two samples, 2026-12-21: 9,046 words), each either left as typed
// or read as the one word checked by eye below.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { candidateBand, isSlip, mayBeRespelt, nearestListWord, type ListWord } from "../src/modules/nutrition/usdaSpelling.js";
import { usdaWords } from "../src/modules/nutrition/usdaWords.js";

const LIST: ListWord[] = readFileSync(join(import.meta.dirname, "fixtures", "usda-words.csv"), "utf8")
  .trim().split(/\r?\n/).map((line) => {
    const [word = "", foods = "0"] = line.split(",");
    return { word, foods: Number(foods) };
  });
const KNOWN = new Set(LIST.map((w) => w.word));
const PACKAGED: string[] = readFileSync(join(import.meta.dirname, "fixtures", "packaged-words.csv"), "utf8")
  .trim().split(/\r?\n/).flatMap((line) => usdaWords(line.split(",")[0] ?? "").slice(0, 1));

/** Every word of `PACKAGED` the rule reads as another, each checked by eye to be the same food,
 *  or the same word misspelt (2026-12-21). Any other swap of a packaged word is a fault. */
const PACKAGED_SWAPS: Readonly<Record<string, string>> = {
  flavour: "flavor", flavoured: "flavored", yoghurt: "yogurt", yogourt: "yogurt", chilli: "chili",
  tomates: "tomatoes", pistacchio: "pistachio", pistacho: "pistachio", donut: "doughnut", donuts: "doughnut",
  funghi: "fungi", vainilla: "vanilla", kebab: "kabob", kebabs: "kabob", dattes: "dates", protien: "protein",
  peperoni: "pepperoni", chocolatey: "chocolate", smokey: "smoke", caramelo: "caramello", serano: "serrano",
  munster: "muenster", whisky: "whiskey", rhum: "rum", abbot: "abbott", mozarella: "mozzarella", burguer: "burger",
  mortadela: "mortadella", polleo: "pollo", humus: "hummus", wafle: "waffle", chana: "channa",
  mayonaise: "mayonnaise", fudgee: "fudge", desert: "dessert",
  // Folded from pêches, spätzle and clásico, as the search folds what is typed.
  peches: "peaches", spatzle: "spaetzle", clasico: "classico",
  // The re-check's second sample, as the first.
  celeri: "celery", truffel: "truffle", viena: "vienna", hamburguer: "hamburger", cappucino: "cappuccino",
  capuccino: "cappuccino", omelette: "omelet", puding: "pudding", flavours: "flavors", peper: "pepper",
  unflavoured: "unflavored", massala: "masala", yougurt: "yogurt", sandwhich: "sandwich", choy: "choi",
  foccacia: "focaccia", hummous: "hummus", jerkey: "jerky", mulet: "mullet", waffers: "wafers", brocoli: "broccoli",
  pickels: "pickles",
};

/** As the search asks: only for a word the list does not know, over the words in its band. */
const respell = (typed: string): string | null => {
  if (KNOWN.has(typed)) return typed;
  const band = candidateBand(typed);
  const words = LIST.filter((w) => w.word === band.other || (w.word.startsWith(band.first) && w.word.length >= band.shortest && w.word.length <= band.longest));
  return nearestListWord(typed, words) ?? typed;
};

describe("the worst thing: a food typed is never read as another food", () => {
  it("a word the list knows is never changed, whatever is near it", () => {
    for (const word of ["ham", "jam", "rice", "bean", "beans", "lamb", "dal", "dosa", "puri", "poha", "roti", "naan", "upma", "kale", "egg", "eggs", "omelet", "chili", "whole", "pork", "beef"]) {
      expect(KNOWN.has(word), word).toBe(true);
      expect(respell(word), word).toBe(word);
    }
  });

  it("a word under 4 letters is never changed, even one a letter from a known word", () => {
    for (const typed of ["ham", "hm", "jm", "pav", "dhl", "ric"]) {
      expect(nearestListWord(typed, LIST), typed).toBeNull();
    }
  });

  it("a real food the list lacks is never read as another food", () => {
    // Indian dishes, and others, written as menus write them; none is in the list.
    const lacking = [
      "chole", "aloo", "gobi", "kheer", "lassi", "bhaji", "sabzi", "dhokla", "khichdi", "rajma", "bhindi", "halwa",
      "jalebi", "korma", "tandoori", "vindaloo", "uttapam", "rasam", "pongal", "appam", "puttu", "thepla", "kachori",
      "kulcha", "momos", "tikki", "kadhi", "sabji", "baati", "litti", "paya", "nihari", "haleem", "kofta", "phirni",
      "bulgogi", "jollof", "shakshuka", "tteok", "dabeli", "misal", "bisibele", "pesarattu", "sevai",
    ];
    for (const typed of lacking) {
      expect(KNOWN.has(typed), typed).toBe(false);
      expect(respell(typed), typed).toBe(typed);
    }
  });

  it("a word from packaged products' names is left as typed, or read as the same food", () => {
    expect(PACKAGED.length).toBeGreaterThan(9000);
    const wrong = PACKAGED.flatMap((typed) => {
      const read = respell(typed);
      return read === typed || read === PACKAGED_SWAPS[typed] ? [] : [`${typed} → ${String(read)}`];
    });
    expect(wrong).toEqual([]);
  });

  it("never reads the review's real foods as the foods they are near", () => {
    // Each was read as another food, most with other allergens, by a rule of any letter.
    for (const typed of [
      "cannellini", "margherita", "margarina", "mylk", "kalamata", "escalope", "pinda", "tout", "triple", "reis",
      "pere", "pera", "colza", "edel", "rote", "rode", "misto", "sauvage", "parmigiano", "semillas", "campagne",
      "salat", "brasil", "china", "mano", "nori", "bere", "unsmoked", "salam", "char", "melo", "alla", "pana", "maxi",
      "maki", "mahi", "peri", "peru", "cono", "choco", "three", "pinne", "anchoa", "macaron", "boules", "tendres",
      "alexandre", "leite", "cuore", "boite", "bonne", "reed", "chan", "chups",
      // and the re-check's
      "gardein", "polo", "fritto", "steack", "tourte", "banania", "chay", "fruites", "primae", "tierra",
    ]) {
      expect(respell(typed), typed).toBe(typed);
    }
  });

  it("a made-up word changes to nothing", () => {
    expect(nearestListWord("xqzvbn", LIST)).toBeNull();
    expect(nearestListWord("zqxnone", LIST)).toBeNull();
  });
});

describe("a food is found however it is commonly spelt", () => {
  it.each([
    ["biriyani", "biryani"], ["briyani", "biryani"], ["biriani", "biryani"],
    ["daal", "dal"], ["dhal", "dal"],
    ["chapathi", "chapati"], ["chappati", "chapati"],
    ["idly", "idli"], ["parantha", "paratha"],
    ["yoghurt", "yogurt"], ["omelette", "omelet"], ["chilli", "chili"], ["hummous", "hummus"],
    ["donut", "doughnut"], ["kebab", "kabob"],
    ["brocoli", "broccoli"], ["spagetti", "spaghetti"], ["funghi", "fungi"], ["flavour", "flavor"],
    ["sandwhich", "sandwich"], ["tortila", "tortilla"], ["quesadila", "quesadilla"], ["pizzza", "pizza"],
    ["aple", "apple"], ["mozarella", "mozzarella"], ["protien", "protein"], ["munster", "muenster"],
  ])("%s finds %s", (typed, word) => {
    expect(KNOWN.has(word), word).toBe(true);
    expect(respell(typed)).toBe(word);
  });

  it("a spelling outside the slips is offered only when the list has its word", () => {
    expect(nearestListWord("donut", [{ word: "doughnut", foods: 13 }])).toBe("doughnut");
    expect(nearestListWord("donut", [{ word: "nut", foods: 18 }])).toBeNull();
  });
});

describe("the slip rule", () => {
  it.each([
    ["a letter typed twice, from 6 letters", "chilli", "chili", true],
    ["a letter typed twice, under 6", "pinne", "pine", false],
    ["a consonant the list writes twice", "aple", "apple", true],
    ["a vowel the list writes twice", "macaron", "macaroon", false],
    ["an h typed after d, g, t or w", "dhal", "dal", true],
    ["an h after c", "choco", "coco", false],
    ["a first th", "three", "tree", false],
    ["gh for g", "spagetti", "spaghetti", true],
    ["an h the typed word lacks, after c", "campagne", "champagne", false],
    ["a vowel beside a vowel, from 6 letters", "hummous", "hummus", true],
    ["a vowel beside a vowel, under 6", "leite", "lite", false],
    ["a last vowel other than y or e", "anchoa", "ancho", false],
    ["a last y", "smokey", "smoke", true],
    ["a consonant left out", "salat", "salt", false],
    ["a consonant added", "tout", "trout", false],
    ["neighbours swapped, from 7 letters", "briyani", "biryani", true],
    ["neighbours swapped, under 7", "nori", "noir", false],
    ["re for er", "tendres", "tenders", false],
    ["a last y for i", "idly", "idli", true],
    ["y for i inside a word", "mylk", "milk", false],
    ["another letter in place of one", "munstar", "monster", false],
    ["another first letter", "chole", "whole", false],
    ["two slips", "omelette", "omelet", false],
  ])("%s: %s → %s is %s", (_, typed, word, slip) => {
    expect(isSlip(typed, word)).toBe(slip);
  });

  it("of two words as near, takes the one ending as the typed word does", () => {
    expect(nearestListWord("dhal", [{ word: "dha", foods: 58 }, { word: "dal", foods: 1 }])).toBe("dal");
  });

  it("of two words as near ending alike, takes the one more foods use, then the alphabet", () => {
    expect(nearestListWord("mozarella", [{ word: "mozzarella", foods: 9 }, { word: "mozarrella", foods: 5 }])).toBe("mozzarella");
    expect(nearestListWord("mozarella", [{ word: "mozzarella", foods: 5 }, { word: "mozarrella", foods: 5 }])).toBe("mozarrella");
  });

  it("is asked only of a word of letters, 4 or more", () => {
    expect(mayBeRespelt("biriyani")).toBe(true);
    expect(mayBeRespelt("ham")).toBe(false);
    expect(mayBeRespelt("3.25")).toBe(false);
    expect(mayBeRespelt("b12x")).toBe(false);
    expect(mayBeRespelt("boules")).toBe(false);
  });

  it("compares only words of the same first letter, a letter longer or shorter at most", () => {
    expect(candidateBand("dhal")).toEqual({ first: "d", shortest: 3, longest: 5, other: null });
    expect(candidateBand("omelette")).toEqual({ first: "o", shortest: 7, longest: 9, other: "omelet" });
    expect(candidateBand("donut")).toEqual({ first: "d", shortest: 4, longest: 6, other: "doughnut" });
  });
});
