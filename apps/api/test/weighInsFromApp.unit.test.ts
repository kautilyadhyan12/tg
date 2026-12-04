// Which weighings from another app are kept (ROADMAP Stage 5 40c): `decideWeighIns`, over every class of case. The
// worst thing it could do is keep a weighing that is not the person's as their weight (their day's calories follow it),
// so the range and the "same weighing" edges come first; then the person's own removals, ids already kept, and the order
// within one send. The cases are a real scale's: the same weighing saved by Renpho and copied by a second app a few
// seconds later and rounded differently (pounds to kilograms), a second step on the scale a minute later, and the next
// morning's.
import { describe, expect, it } from "vitest";
import { SAME_WEIGHING_KG, SAME_WEIGHING_MS, WEIGH_IN_KG_LEAST, WEIGH_IN_KG_MOST, sameWeighing, weighInInRange } from "@app/shared";
import { WEIGH_IN_AHEAD_MOST_MS, decideWeighIns, keptKg, type IncomingWeighIn, type WeighInsSeen } from "../src/modules/nutrition/weighInsFromApp.js";

const NOW = Date.UTC(2026, 11, 4, 9, 0, 0);
const MIN = 60_000;
const LB = 0.45359237;
const nothing: WeighInsSeen = { kept: new Map(), removedIds: new Set(), weighings: [], removedWeighings: [] };
const w = (id: string, atMs: number, kg: number): IncomingWeighIn => ({ id, atMs, kg });
const decide = (incoming: IncomingWeighIn[], seen: Partial<WeighInsSeen> = {}) => Object.fromEntries(decideWeighIns(incoming, { ...nothing, ...seen }, NOW));

describe("the range a weighing may be", () => {
  it.each<[string, number, boolean]>([
    ["a cat or a bag (4.2 kg)", 4.2, false],
    ["just under the least (19.99 kg)", 19.99, false],
    ["the least (20 kg)", WEIGH_IN_KG_LEAST, true],
    ["a light adult (41.3 kg)", 41.3, true],
    ["an ordinary weighing (80.15 kg)", 80.15, true],
    ["the most (400 kg)", WEIGH_IN_KG_MOST, true],
    ["just over the most (400.01 kg)", 400.01, false],
    ["a scale's error value (6553.5 kg)", 6553.5, false],
    ["zero", 0, false],
    ["not a number", Number.NaN, false],
    ["infinity", Number.POSITIVE_INFINITY, false],
  ])("%s: kept %s", (_name, kg, kept) => {
    expect(weighInInRange(kg)).toBe(kept);
    expect(decide([w("a", NOW - 60 * MIN, kg)])).toEqual({ a: kept ? "added" : "refused" });
  });
});

describe("one weighing told twice", () => {
  const at = NOW - 120 * MIN;
  it.each<[string, { atMs: number; kg: number }, boolean]>([
    ["the same moment and weight", { atMs: at, kg: 80.15 }, true],
    ["copied by a second app 4 seconds later", { atMs: at + 4000, kg: 80.15 }, true],
    ["the same weighing in pounds (176.7 lb), rounded to kilograms", { atMs: at, kg: 176.7 * LB }, true],
    ["10 minutes apart exactly, 0.2 kg apart exactly", { atMs: at + SAME_WEIGHING_MS, kg: 80.15 + SAME_WEIGHING_KG }, true],
    ["10 minutes earlier exactly", { atMs: at - SAME_WEIGHING_MS, kg: 80.15 }, true],
    ["a second step on the scale a minute later, 0.1 kg lighter", { atMs: at + MIN, kg: 80.05 }, true],
    ["10 minutes and a second apart", { atMs: at + SAME_WEIGHING_MS + 1000, kg: 80.15 }, false],
    ["0.21 kg apart", { atMs: at, kg: 80.36 }, false],
    ["another person on the scale a minute later", { atMs: at + MIN, kg: 61.4 }, false],
    ["the next morning, the same weight", { atMs: at + 24 * 60 * MIN, kg: 80.15 }, false],
  ])("%s: the same weighing %s", (_name, other, same) => {
    expect(sameWeighing({ atMs: at, kg: 80.15 }, other)).toBe(same);
    expect(sameWeighing(other, { atMs: at, kg: 80.15 })).toBe(same);
    // Kept already (from KWAZO, typed, or another app): the second is not kept again.
    expect(decide([w("b", other.atMs, other.kg)], { weighings: [{ atMs: at, kg: 80.15 }] })).toEqual({ b: same ? "same" : "added" });
    // Removed by the person: the same weighing from another app never comes back.
    expect(decide([w("b", other.atMs, other.kg)], { removedWeighings: [{ atMs: at, kg: 80.15 }] })).toEqual({ b: same ? "removed" : "added" });
  });

  it("two apps' copies in one send: the first in time is kept, whatever order they were sent in", () => {
    expect(decide([w("late", NOW - 59 * MIN, 80.1), w("early", NOW - 60 * MIN, 80.15)])).toEqual({ early: "added", late: "same" });
  });

  it("a morning's weighings a day apart in one send are each kept", () => {
    const days = [0, 1, 2, 3].map((d) => w(`d${String(d)}`, NOW - d * 24 * 60 * MIN, 80 - d * 0.1));
    expect(Object.values(decide(days))).toEqual(["added", "added", "added", "added"]);
  });

  it("a weighing near one that is not the same (another person's, 61.4 kg) is kept beside it", () => {
    expect(decide([w("her", NOW - 30 * MIN, 61.4)], { weighings: [{ atMs: NOW - 31 * MIN, kg: 80.15 }] })).toEqual({ her: "added" });
  });
});

describe("ids already seen", () => {
  it("an id the person has is 'had'; one somebody else has is 'refused'; a removed one is 'removed', whoever's", () => {
    const seen: Partial<WeighInsSeen> = { kept: new Map([["mine", "mine"], ["theirs", "other"]]), removedIds: new Set(["gone"]) };
    expect(decide([w("mine", NOW - 60 * MIN, 80), w("theirs", NOW - 50 * MIN, 70), w("gone", NOW - 40 * MIN, 75)], seen)).toEqual({
      mine: "had",
      theirs: "refused",
      gone: "removed",
    });
  });

  it("an id somebody else has is refused even with a weight out of range: nothing tells the caller more", () => {
    expect(decide([w("theirs", NOW, 5)], { kept: new Map([["theirs", "other"]]) })).toEqual({ theirs: "refused" });
  });
});

describe("the time of a weighing", () => {
  it.each<[string, number, string]>([
    ["30 days ago", NOW - 30 * 24 * 60 * MIN, "added"],
    ["now", NOW, "added"],
    ["a day ahead exactly (a phone's clock wrong)", NOW + WEIGH_IN_AHEAD_MOST_MS, "added"],
    ["a day and a second ahead", NOW + WEIGH_IN_AHEAD_MOST_MS + 1000, "refused"],
    ["years ahead", NOW + 3 * 365 * 24 * 60 * MIN, "refused"],
  ])("%s: %s", (_name, atMs, status) => {
    expect(decide([w("t", atMs, 80)])).toEqual({ t: status });
  });
});

it("a weight is kept to the hundredth of a kilogram", () => {
  expect(keptKg(80.123)).toBe(80.12);
  expect(keptKg(176.7 * LB)).toBe(80.15);
  expect(keptKg(80.005)).toBe(80.01);
});
