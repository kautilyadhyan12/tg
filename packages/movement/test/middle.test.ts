// The one middle every tool sets numbers with (scripts/middle.ts; the engine's bug hunt, 2026-11-29, C1).
import { describe, expect, it } from "vitest";
import { median } from "../scripts/middle.js";

describe("the middle value every tool uses", () => {
  it("of an even count is the mean of the two in the middle, never the upper one", () => {
    expect(median([3, 1])).toBe(2);
    expect(median([10, 40, 20, 30])).toBe(25);
  });

  it("of an odd count is the one in the middle, in any order; of none, 0", () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([7])).toBe(7);
    expect(median([])).toBe(0);
  });
});
