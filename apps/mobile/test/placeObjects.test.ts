// The Places tab's objects (44a): what is written on paper is read easily, a sticker stands on its shelf, the badge hangs
// where its words stay on screen.
import { describe, expect, it } from "vitest";
import { colours, foils, shopObject } from "../src/look/colours";
import { stickerStands } from "../src/look/pictures";
import { BADGE_HANGS, SHELF, STICKER_WIDEST, TOP_ROW, badgeHangs, printedName, printedSize, shopThingWide, stickerOnShelf } from "../src/look/sizing";
import { PASS_GOOD_MS, passLeft } from "../src/screens/gym/passView";

const channel = (value: number) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => channel(parseInt(hex.slice(at, at + 2), 16)));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
};
const ratio = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

describe("words on paper", () => {
  it.each(["ink", "inkSoft", "inkFaint", "inkHead", "inkPen", "inkOrange", "inkGood", "inkBad"] as const)("%s is 7 to 1 or more on the paper's darkest, its foot", (name) => {
    expect(ratio(colours[name], colours.paperFoot)).toBeGreaterThanOrEqual(7);
  });
  it("the words waiting on the signing line, ink not at its full strength, are 7 to 1 or more there too", () => {
    const [r, g, b, a] = (/^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(colours.inkHint) ?? []).slice(1).map(Number);
    const foot = [1, 3, 5].map((at) => parseInt(colours.paperFoot.slice(at, at + 2), 16));
    const seen = [r, g, b].map((ink, at) => Math.round((ink ?? NaN) * (a ?? NaN) + (foot[at] ?? NaN) * (1 - (a ?? NaN))));
    expect(ratio(`#${seen.map((one) => one.toString(16).padStart(2, "0")).join("")}`, colours.paperFoot)).toBeGreaterThanOrEqual(7);
  });
  it.each([colours.orange, colours.orangeLight])("the month and the count of messages are 7 to 1 or more on orange %s", (orange) => {
    expect(ratio(colours.onStrip, orange)).toBeGreaterThanOrEqual(7);
  });
});

describe("a page's sticker, in one line with Back and the title", () => {
  it.each(Object.entries(stickerStands))("%s stands on the shelf, within the line's height, and leaves the title its room", (_name, stands) => {
    const at = stickerOnShelf(stands);
    const foot = at.bottom + stands.foot * at.side;
    expect(foot).toBeGreaterThan(SHELF - 4);
    expect(foot).toBeLessThanOrEqual(SHELF);
    expect(foot + stands.height * at.side).toBeLessThanOrEqual(SHELF + TOP_ROW);
    expect(at.wide).toBeLessThanOrEqual(STICKER_WIDEST);
    expect(Math.abs(at.right + stands.right * at.side - 12)).toBeLessThanOrEqual(0.5);
  });
});

describe("the badge", () => {
  it("hangs as drawn on Kd's phone and a taller one, and less on a short phone", () => {
    expect(badgeHangs(960)).toBe(BADGE_HANGS);
    expect(badgeHangs(1100)).toBe(BADGE_HANGS);
    expect(badgeHangs(720)).toBe(126);
    expect(badgeHangs(400)).toBe(110);
  });

  const now = Date.parse("2026-12-23T10:00:00.000Z");
  it.each([
    ["the whole 30 seconds", now + PASS_GOOD_MS, 1],
    ["ten seconds to go", now + 10_000, 1 / 3],
    ["the moment it changes", now, 0],
    ["past it, the next still on its way", now - 4_000, 0],
    ["longer than a pass lasts", now + 90_000, 1],
    ["a time that cannot be read", Number.NaN, 0],
  ])("its bar: %s", (_name, changesAt, share) => {
    expect(passLeft(changesAt, now)).toBeCloseTo(share, 5);
  });
});

describe("the things for sale (44b)", () => {
  it("a price is as large as drawn, and smaller only where it would run off the card, never past its room", () => {
    expect(printedSize("$129.00", 25, 150)).toBe(25);
    expect(printedSize("£50.00", 25, 150)).toBe(25);
    for (const price of ["$1,290.00", "₹1,29,999.00", "AED 12,500.00", "CHF 1’250.00", "$99,999.99"]) {
      const size = printedSize(price, 25, 150);
      expect(size).toBeLessThanOrEqual(25);
      expect(size).toBeGreaterThan(12);
      // No digit of the carved font is wider than this share of its size.
      expect((price.match(/[0-9]/g)?.length ?? 0) * 0.672 * size).toBeLessThanOrEqual(150);
    }
  });

  it("a long name is cut with …, a short one never", () => {
    expect(printedName("Asana Studio Austin", 28)).toBe("Asana Studio Austin");
    expect(printedName("The Women's Strength and Conditioning Collective", 28)).toBe("The Women's Strength and Co…");
    expect(Array.from(printedName("The Women's Strength and Conditioning Collective", 18)).length).toBeLessThanOrEqual(18);
  });

  it("stands as drawn on Kd's phone, and leaves the words more than half of a small phone's shelf", () => {
    expect(shopThingWide(432)).toBe(168);
    expect(shopThingWide(360)).toBe(138);
    expect((360 - 32 - 14 - shopThingWide(360)) / (360 - 32)).toBeGreaterThan(0.5);
    expect(shopThingWide(690)).toBe(168);
    expect(shopThingWide(432, true)).toBe(290);
  });

  it("five foils, none like the next", () => {
    expect(new Set(foils.map((f) => f.deep)).size).toBe(5);
  });

  it("a price reads 7 to 1 or more on the paper and on the ticket's own gold where it lies", () => {
    expect(ratio(shopObject.punchInk, shopObject.punchFoot)).toBeGreaterThanOrEqual(7);
    expect(ratio(shopObject.ticketInk, shopObject.ticketStops[3])).toBeGreaterThanOrEqual(7);
  });

  it.each([
    ["onPlainMark", "#DADADA"],
    ["onWarnMark", colours.orange],
    ["onBadMark", colours.badText],
    ["onGoodMark", colours.goodText],
  ] as const)("the mark of a band, %s, is 5 to 1 or more on its round", (ink, round) => {
    expect(ratio(colours[ink], round)).toBeGreaterThanOrEqual(5);
  });
});
