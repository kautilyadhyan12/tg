// ROADMAP 43c: a typed word the food list does not know, read as the word it nearly is.
// The list's words are the food list's own (`fixtures/usda-words.csv`: every word of
// `search_text` in this folder's loaded table, 2026-12-21, with how many foods use it). The
// spellings are NOT from the list: they are how menus, packs and people write these foods,
// and the foods the list lacks are real dishes it has never heard of.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { candidateBand, mayBeRespelt, nearestListWord, slips, type ListWord } from "../src/modules/nutrition/usdaSpelling.js";

const LIST: ListWord[] = readFileSync(join(import.meta.dirname, "fixtures", "usda-words.csv"), "utf8")
  .trim().split(/\r?\n/).map((line) => {
    const [word = "", foods = "0"] = line.split(",");
    return { word, foods: Number(foods) };
  });
const KNOWN = new Set(LIST.map((w) => w.word));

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
    ["idly", "idli"], ["parantha", "paratha"], ["dosai", "dosa"], ["upama", "upma"],
    ["yoghurt", "yogurt"], ["omelette", "omelet"], ["chilli", "chili"], ["hummous", "hummus"],
    ["donut", "doughnut"], ["kebab", "kabob"],
    ["chiken", "chicken"], ["chikken", "chicken"], ["brocoli", "broccoli"], ["spagetti", "spaghetti"],
    ["sandwhich", "sandwich"], ["tortila", "tortilla"], ["quesadila", "quesadilla"], ["pizzza", "pizza"],
    ["banan", "banana"], ["aple", "apple"],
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
  it("counts a left-out letter, an added one, swapped neighbours and y for i as one slip each", () => {
    expect(slips("daal", "dal")).toBe(1);
    expect(slips("chiken", "chicken")).toBe(1);
    expect(slips("briyani", "biryani")).toBe(1);
    expect(slips("idly", "idli")).toBe(1);
    expect(slips("omelette", "omelet")).toBe(2);
  });

  it("refuses any other letter in place of one under 7 letters, and allows it from 7", () => {
    expect(slips("chole", "chile")).toBeGreaterThan(1);
    expect(slips("aloo", "aloe")).toBeGreaterThan(1);
    expect(slips("chickem", "chicken")).toBe(1);
  });

  it("of two words as near, takes the one ending as the typed word does", () => {
    expect(nearestListWord("dhal", [{ word: "dha", foods: 58 }, { word: "dal", foods: 1 }])).toBe("dal");
  });

  it("of two words as near ending alike, takes the one more foods use, then the alphabet", () => {
    expect(nearestListWord("bakd", [{ word: "baked", foods: 5 }, { word: "bad", foods: 9 }])).toBe("bad");
    expect(nearestListWord("bakd", [{ word: "baked", foods: 5 }, { word: "bad", foods: 5 }])).toBe("bad");
  });

  it("is asked only of a word of letters, 4 or more", () => {
    expect(mayBeRespelt("biriyani")).toBe(true);
    expect(mayBeRespelt("ham")).toBe(false);
    expect(mayBeRespelt("3.25")).toBe(false);
    expect(mayBeRespelt("b12x")).toBe(false);
  });

  it("compares only words of the same first letter, within the slips' length", () => {
    expect(candidateBand("dhal")).toEqual({ first: "d", shortest: 3, longest: 5, other: null });
    expect(candidateBand("omelette")).toEqual({ first: "o", shortest: 6, longest: 10, other: null });
    expect(candidateBand("donut")).toEqual({ first: "d", shortest: 4, longest: 6, other: "doughnut" });
  });
});
