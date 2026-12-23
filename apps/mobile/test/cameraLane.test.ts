import { describe, expect, it } from "vitest";
import { laneOf } from "../src/camera/lane";
import { CAMERA_DIGITS, CARVED, FOLLOW_TAB, MOST_TEXT_GROWTH, cameraSizes, carvedSize, followTabWide } from "../src/look/sizing";

// The torch's lane and the carved count's size (53p). The lane follows the count the screen shows; it decides nothing.

describe("the torch's lane", () => {
  it.each([
    ["ten reps, none done", 0, 10, false, 0, 10, 0, false],
    ["ten reps, seven done", 7, 10, false, 0.7, 10, 7, false],
    ["the target reached", 10, 10, false, 1, 10, 10, true],
    ["past the target, by hand", 12, 10, false, 1, 10, 10, true],
    ["one rep", 0, 1, false, 0, 1, 0, false],
    ["twenty reps, a notch each", 5, 20, false, 0.25, 20, 5, false],
    ["more than twenty: a plain lane", 21, 42, false, 0.5, 0, 0, false],
    ["a hold of 30 s: every 5 s, as drawn", 18, 30, true, 0.6, 6, 3, false],
    ["a hold of 5 s", 4, 5, true, 0.8, 1, 0, false],
    ["a hold of 47 s, not a whole number of fives", 47, 47, true, 1, 9, 9, true],
    ["a hold of two minutes: every 10 s", 60, 120, true, 0.5, 12, 6, false],
    ["a hold of ten minutes: every 30 s", 300, 600, true, 0.5, 20, 10, false],
    ["a target that is none", 3, 0, false, 0, 0, 0, false],
    ["a count that is no number", Number.NaN, 10, false, 0, 10, 0, false],
    ["a count below none", -1, 10, false, 0, 10, 0, false],
  ])("%s", (_, done, target, timed, share, notches, lit, reached) => {
    const lane = laneOf(done, target, timed);
    expect(lane.share).toBeCloseTo(share, 6);
    expect([lane.notches.length, lane.notches.filter((n) => n.lit).length, lane.reached]).toEqual([notches, lit, reached]);
    for (const n of lane.notches) expect(n.at > 0 && n.at <= 1).toBe(true);
  });
});

describe("the count in carved numerals", () => {
  const across = (text: string, size: number) => Array.from(text).reduce((w, ch) => w + (ch === ":" ? CARVED.colon : CARVED.digit), 0) * size;

  it("is as tall as the lit digits were where there is room, and keeps its size as it goes up", () => {
    const size = carvedSize("07", CAMERA_DIGITS, 400);
    expect(size * CARVED.tall).toBeGreaterThan(CAMERA_DIGITS - 1);
    expect(size * CARVED.tall).toBeLessThanOrEqual(CAMERA_DIGITS);
    expect(carvedSize("11", CAMERA_DIGITS, 200)).toBe(carvedSize("08", CAMERA_DIGITS, 200));
  });

  it.each(["07", "100", "1:05", "10:00"])("%s never runs past its room", (text) => {
    for (const room of [120, 180, 224, 300]) expect(across(text, carvedSize(text, CAMERA_DIGITS, room))).toBeLessThanOrEqual(room);
  });

  it.each([
    ["Kd's phone", 960, 1.15],
    ["a small phone", 760, 1],
    ["a small phone, the largest text", 760, 1.5],
    ["an opened folding phone", 829, 1],
  ])("%s: \"Follow along\" under the clip is never under 12 points, and grows with the largest text", (_, height, scale) => {
    const clip = cameraSizes(height).tile.width;
    const wide = followTabWide(clip, scale);
    const size = (wide - FOLLOW_TAB.beside) / FOLLOW_TAB.words;
    expect(wide).toBeGreaterThanOrEqual(clip);
    expect(size).toBeGreaterThanOrEqual(12 * Math.max(1, Math.min(scale, MOST_TEXT_GROWTH) / 1.15));
  });

  it("on Kd's phone the tab is as wide as the clip, as he passed it", () => {
    expect(followTabWide(cameraSizes(960).tile.width, 1.15)).toBe(108);
  });

  it("the lane ends clear of the line at the foot, less of a short phone's height", () => {
    expect(cameraSizes(960).laneFoot).toBe(236);
    expect(cameraSizes(2000).laneFoot).toBe(236);
    expect(cameraSizes(480).laneFoot).toBe(118);
  });
});
