// Sections of a business's own on its website (Q10): the rules both the browser and the server read.
import { describe, expect, it } from "vitest";
import {
  GYM_PAGE_MAX_PHOTOS,
  GYM_PAGE_MAX_PLACE_PHOTOS,
  GYM_PAGE_MAX_SECTIONS,
  addGymPagePhotoRequestSchema,
  fitsPlaces,
  gymPagePartsSchema,
  gymPageSectionsSchema,
  isPhotoPlace,
  isSectionPart,
  photoPlaceFullWords,
  photosPerSpot,
  sectionProblem,
  setGymPageRequestSchema,
  tidySection,
} from "../src/gymPage.js";

const KIDS = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LADIES = "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const one = (id: string, title = "Kids classes", words = "") => ({ id, title, words });

describe("the worst thing: a section's id is only ever one the browser made, so no part or photo names anything else", () => {
  it.each([
    ["a section's id", KIDS, true],
    ["a part of the website", "about", true],
    ["the old Photos part", "photos", false],
    ["a word", "kids", false],
    ["an id in capitals", KIDS.toUpperCase(), false],
    ["an id with its ends cut", KIDS.slice(1), false],
    ["an id with something after it", `${KIDS}x`, false],
    ["SQL", `${KIDS}'; DROP TABLE gym_page_sections; --`, false],
    ["nothing", "", false],
  ])("%s, in the parts: %s", (_name, part, kept) => {
    expect(gymPagePartsSchema.safeParse([part]).success).toBe(kept);
  });

  it.each([
    ["a part's place", "about", true],
    ["the big photo", "main", true],
    ["a section's id", KIDS, true],
    ["an id in capitals", KIDS.toUpperCase(), false],
    ["a part with no photos", "hours", false],
    ["the old place for sections", "own", false],
  ])("a photo put in %s: %s", (_name, place, kept) => {
    expect(addGymPagePhotoRequestSchema.safeParse({ contentBase64: "aGVsbG8=", uploadKey: KIDS, place }).success).toBe(kept);
  });
});

describe("the sections a Save sends", () => {
  it("up to six, each id once", () => {
    const six = Array.from({ length: GYM_PAGE_MAX_SECTIONS }, (_, i) => one(`${String(i)}1111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa`, `Section ${String(i + 1)}`));
    expect(gymPageSectionsSchema.safeParse(six).success).toBe(true);
    expect(gymPageSectionsSchema.safeParse([...six, one("71111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa")]).success).toBe(false);
    expect(gymPageSectionsSchema.safeParse([one(KIDS), one(KIDS, "Again")]).success).toBe(false);
    expect(gymPageSectionsSchema.safeParse([]).success).toBe(true);
  });

  it.each([
    ["a title of 40", "x".repeat(40), "", true],
    ["a title of 41", "x".repeat(41), "", false],
    ["words of 1,000", "Kids", "x".repeat(1000), true],
    ["words of 1,001", "Kids", "x".repeat(1001), false],
  ])("%s", (_name, title, words, kept) => {
    expect(gymPageSectionsSchema.safeParse([one(KIDS, title, words)]).success).toBe(kept);
  });

  it("nothing else in a section", () => {
    expect(gymPageSectionsSchema.safeParse([{ ...one(KIDS), photos: [] }]).success).toBe(false);
    expect(gymPageSectionsSchema.safeParse([{ ...one(KIDS), gymId: LADIES }]).success).toBe(false);
  });

  it("a Save may leave them out", () => {
    const request = setGymPageRequestSchema.parse({ shown: false, headline: "", about: "", facilities: [], ownFacilities: [] });
    expect(request.sections).toBeUndefined();
  });

  // Round one, High: a Save names what it removes, so one added in another window is never removed unseen.
  it.each([
    ["none named", undefined, true],
    ["one removed", [KIDS], true],
    ["six removed", Array.from({ length: GYM_PAGE_MAX_SECTIONS }, (_, i) => `${String(i)}1111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa`), true],
    ["seven", Array.from({ length: GYM_PAGE_MAX_SECTIONS + 1 }, (_, i) => `${String(i)}1111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa`), false],
    ["an id in capitals", [KIDS.toUpperCase()], false],
    ["a part's name", ["about"], false],
  ])("the sections removed or added: %s", (_name, sectionsRemoved, kept) => {
    const base = { shown: false, headline: "", about: "", facilities: [], ownFacilities: [], sections: [] };
    expect(setGymPageRequestSchema.safeParse(sectionsRemoved === undefined ? base : { ...base, sectionsRemoved }).success).toBe(kept);
    // The re-check's High: so are those added, so one removed in another window is never put back.
    expect(setGymPageRequestSchema.safeParse(sectionsRemoved === undefined ? base : { ...base, sectionsAdded: sectionsRemoved }).success).toBe(kept);
  });

  it.each([
    ["no title", "", "needs_title"],
    ["spaces", "   ", "needs_title"],
    ["lines only", "\n\r\n", "needs_title"],
    ["a title", "Kids classes", null],
  ])("%s: %s", (_name, title, problem) => {
    expect(sectionProblem(one(KIDS, title))).toBe(problem);
  });

  it("tidied as the server keeps it: the title on one line, the words with their lines and no runs of empty ones", () => {
    expect(tidySection(one(KIDS, "  Kids \n  classes ", "Saturdays   9 till 11.\r\n\r\n\r\n\r\nAges 6 to 12.  "))).toEqual(
      one(KIDS, "Kids classes", "Saturdays 9 till 11.\n\nAges 6 to 12."),
    );
  });
});

describe("photos in a section", () => {
  it("three in each, beside the parts' own; the most a page holds counts every section", () => {
    expect(photosPerSpot(KIDS)).toBe(3);
    expect(photosPerSpot("main")).toBe(1);
    expect(fitsPlaces([KIDS, KIDS, KIDS, LADIES])).toBe(true);
    expect(fitsPlaces([KIDS, KIDS, KIDS, KIDS])).toBe(false);
    // And one for each coach (Q11).
    expect(GYM_PAGE_MAX_PHOTOS).toBe(GYM_PAGE_MAX_PLACE_PHOTOS + GYM_PAGE_MAX_SECTIONS * 3 + 12);
    expect(isPhotoPlace(KIDS)).toBe(false);
    expect(isPhotoPlace("about")).toBe(true);
    expect(isSectionPart(KIDS)).toBe(true);
    expect(isSectionPart("faq")).toBe(false);
  });

  it("a full section is named by its title", () => {
    expect(photoPlaceFullWords(KIDS, "Kids classes")).toBe("Kids classes shows up to 3 photos. Remove one to add another.");
    expect(photoPlaceFullWords(KIDS)).toBe("This section shows up to 3 photos. Remove one to add another.");
  });
});
