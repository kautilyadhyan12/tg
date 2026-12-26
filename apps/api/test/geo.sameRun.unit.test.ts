// When two of a person's runs are one run told twice, and which of the two may stand for the other (ROADMAP Stage 5 40a and
// 40f): every kind of case, with no database.
import { describe, expect, it } from "vitest";
import { sameRun, standsFor, type RunTime } from "../src/modules/geo/repo.js";

const MIN = 60_000;
/** A run by minutes: begun as its phone sent it, kept at (moved back where that phone's clock was ahead), and its length. */
const run = (sent: number, len: number, kept = sent): RunTime => ({ sentMs: sent * MIN, keptMs: kept * MIN, lenMs: len * MIN, counts: true });

describe("one run told twice", () => {
  it.each<[string, RunTime, RunTime, boolean]>([
    ["two apps' copies, a few seconds apart", run(0, 30), run(0.1, 29.9), true],
    ["half of the longer one's time shared", run(0, 60), run(30, 60), true],
    ["a little under half", run(0, 60), run(31, 60), false],
    ["a short run inside a long one", run(0, 60), run(20, 3), false],
    ["one straight after the other", run(0, 30), run(30, 30), false],
    ["hours apart", run(0, 30), run(300, 30), false],
    ["both from a phone an hour fast, only one moved back", run(60, 30, 0), run(60, 30), true],
    ["a phone an hour fast, and a watch that is right", run(60, 30, 0), run(0, 30), true],
    ["two runs ninety minutes apart, both moved back to end now", run(60, 30, -30), run(150, 30, -30), false],
    ["two copies of one run, both moved back", run(60, 30, -30), run(60.1, 30, -30), true],
    ["one moved back, the other a different run hours before", run(60, 30, 0), run(-200, 30), false],
  ])("%s", (_name, a, b, same) => {
    expect(sameRun(a, b)).toBe(same);
    expect(sameRun(b, a)).toBe(same);
  });
});

describe("which of two that are one may stand for the other", () => {
  it.each<[string, boolean, boolean, boolean]>([
    ["a run that counts, for one that counts", true, true, true],
    ["a run that counts, for one that went nowhere", true, false, true],
    ["a run that went nowhere, for one that went nowhere", false, false, true],
    ["a run that went nowhere, for one that counts: never", false, true, false],
  ])("%s", (_name, one, other, stands) => {
    expect(standsFor({ counts: one }, { counts: other })).toBe(stands);
  });
});
