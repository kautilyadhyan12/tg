// Auto-pause while paused (ROADMAP Stage 5 item 37t, the second running hunt of 2026-11-29: A2 and A3), a rule that
// decides when a person has moved off again, so every class of case is here before review: how the phone felt (still,
// moving, not known) by how sure the point is, at each edge a phone reports (5, 15, 20, 21, 25, 30, 31 m); the row of
// far points the position rule counts; and a phone that is not known to feel still is never taken for a pram.
import { describe, expect, it } from "vitest";
import { AUTO_START, STILL_M, metresApart, nextAutoPause, type AutoPauseState, type Feel, type Fix } from "../src/screens/running/autoPause";

const LAT = 26.1445;
const LNG = 91.7362;
const north = (m: number): number => LAT + m / 111_132;
const STOP: Fix = { at: 0, lat: LAT, lng: LNG, accuracyM: 5, speed: null };

/** Paused at 0 s where the person stopped, one far point already counted by the position rule. */
const PAUSED: AutoPauseState = { ...AUTO_START, paused: true, pausedAt: 0, anchor: STOP, anchorN: 5, nearAt: 0, stillNearAt: 0, goCount: 1, farAt: 18_000 };

const fix = (at: number, m: number, accuracyM: number, feel: Feel | null): Fix => ({ at, lat: north(m), lng: LNG, accuracyM, speed: null, feel });

/** Which rule answered a point 25 m from the stop, read from what it changed. */
function ruleOf(before: AutoPauseState, after: AutoPauseState): string {
  if (after === before) return "nothing";
  if (after.rise !== null) return "travel";
  if (after.goCount === 0 && after.leaveRun === null) return "travel, no place";
  if (after.goCount === 2 && after.leaveRun !== null) return "place, then feel";
  if (after.goCount === 2) return "place";
  if (after.leaveRun !== null) return "feel";
  return "unknown";
}

describe("paused: which rule answers, by the phone's feel and how sure the point is", () => {
  it.each<[Feel | null, number, string]>([
    ["still", 5, "travel"],
    ["still", 15, "travel"],
    ["still", 20, "travel"],
    ["still", 21, "travel"],
    ["still", 25, "travel"],
    ["still", 30, "travel"],
    ["still", 31, "travel, no place"],
    ["moving", 5, "place, then feel"],
    ["moving", 15, "place, then feel"],
    ["moving", 20, "place, then feel"],
    ["moving", 21, "feel"],
    ["moving", 25, "feel"],
    ["moving", 30, "feel"],
    ["moving", 31, "feel"],
    [null, 5, "place"],
    [null, 15, "place"],
    [null, 20, "place"],
    // Not known and unsure: judged by its travel since A3 (before, nothing, and a walk stayed paused).
    [null, 21, "travel"],
    [null, 25, "travel"],
    [null, 30, "travel"],
    // No usable place and no feel: nothing to judge.
    [null, 31, "nothing"],
  ])("feel %s, sure to %d m: %s", (feel, accuracyM, rule) => {
    const step = nextAutoPause(PAUSED, fix(20_000, 25, accuracyM, feel));
    expect(step.change).toBeNull();
    expect(ruleOf(PAUSED, step.state)).toBe(rule);
    expect(step.state.wheels).toBe(false);
  });

  it("the not known point keeps the points that felt moving within 3 s, and lets them go after", () => {
    const moving = nextAutoPause(PAUSED, fix(20_000, 3, 5, "moving")).state;
    expect(moving.leaveRun).not.toBeNull();
    expect(nextAutoPause(moving, fix(21_000, 3, 25, null)).state.leaveRun).toEqual(moving.leaveRun);
    expect(nextAutoPause(moving, fix(23_500, 3, 25, null)).state.leaveRun).toBeNull();
    // Felt still, they go at once, as before.
    expect(nextAutoPause(moving, fix(21_000, 3, 25, "still")).state.leaveRun).toBeNull();
  });
});

/** Paused at 0 s, then a walk at `mps` from 10 s, one point a second, sure to `accuracyM`; the change that starts the
 *  clock and the state after it. */
function walkOff(feel: Feel | null, accuracyM: number, mps: number, seconds = 300) {
  let state: AutoPauseState = { ...PAUSED, goCount: 0, farAt: null };
  for (let s = 1; s <= seconds; s++) {
    const step = nextAutoPause(state, fix(s * 1000, s <= 10 ? 0 : (s - 10) * mps, accuracyM, feel));
    state = step.state;
    if (step.change !== null) return { change: step.change, state, s };
  }
  return { change: null, state, s: seconds };
}

describe("paused: a walk away under a weak signal, the feel not known (A3)", () => {
  it.each([21, 25, 30])("sure to %d m: the clock starts again, dated back to the stop, never on wheels", (accuracyM) => {
    const { change, state, s } = walkOff(null, accuracyM, 1.4);
    expect(change?.kind).toBe("resume");
    // Four times how sure the point is, 40 m at least, at 1.4 m/s, and judged every 5 s.
    expect(s).toBeLessThanOrEqual(10 + Math.ceil(Math.max(40, 4 * accuracyM) / 1.4) + 15);
    // From the last point near the stop (STILL_M, or a quarter of how sure the point is), so the walk's metres count.
    const nearM = Math.max(STILL_M, accuracyM / 4);
    expect(change?.at).toBeLessThanOrEqual(10_000 + Math.ceil(nearM / 1.4) * 1000);
    expect(state.wheels).toBe(false);
  });

  it("felt still, the same travel is a pram: on wheels from then", () => {
    const { change, state } = walkOff("still", 25, 1.4);
    expect(change?.kind).toBe("resume");
    expect(state.wheels).toBe(true);
  });

  it("a phone on wheels already stays so after a resume by an unsure point", () => {
    let state: AutoPauseState = { ...PAUSED, goCount: 0, farAt: null, wheels: true };
    let resumed = false;
    for (let s = 1; s <= 300 && !resumed; s++) {
      const step = nextAutoPause(state, fix(s * 1000, s <= 10 ? 0 : (s - 10) * 1.4, 25, null));
      state = step.state;
      resumed = step.change !== null;
    }
    expect(resumed).toBe(true);
    expect(state.wheels).toBe(true);
  });

  it("standing, the unsure point's wander never starts the clock", () => {
    // Wandering 12 m either side of the stop, sure to 25 m, for five minutes.
    let state: AutoPauseState = { ...PAUSED, goCount: 0, farAt: null };
    for (let s = 1; s <= 300; s++) {
      const step = nextAutoPause(state, fix(s * 1000, s % 2 === 0 ? 12 : -12, 25, null));
      state = step.state;
      expect(step.change).toBeNull();
    }
  });
});

describe("paused: the row of far points the position rule counts (A2)", () => {
  const far = (at: number, feel: Feel | null = null): Fix => fix(at, 25, 5, feel);
  const start: AutoPauseState = { ...PAUSED, goCount: 0, farAt: null };
  expect(metresApart(STOP, far(0))).toBeGreaterThan(20);

  it("three far points in a row start the clock", () => {
    let state = start;
    const changes = [1000, 2000, 3000].map((at) => {
      const step = nextAutoPause(state, far(at));
      state = step.state;
      return step.change?.kind ?? null;
    });
    expect(changes).toEqual([null, null, "resume"]);
  });

  it("three far points with a second that feels still between each are no walk: the clock stays stopped", () => {
    let state = start;
    const changes: (string | null)[] = [];
    for (const [at, feel] of [[60_000, null], [61_000, "still"], [120_000, null], [121_000, "still"], [180_000, null]] as const) {
      const step = nextAutoPause(state, feel === "still" ? fix(at, 0, 5, "still") : far(at));
      state = step.state;
      changes.push(step.change?.kind ?? null);
    }
    expect(changes).toEqual([null, null, null, null, null]);
    expect(state.goCount).toBe(1);
  });

  it("a still second that is far from the stop ends the row too", () => {
    let state = start;
    for (const at of [1000, 2000]) state = nextAutoPause(state, far(at)).state;
    expect(state.goCount).toBe(2);
    state = nextAutoPause(state, far(3000, "still")).state;
    expect(state.goCount).toBe(0);
    expect(state.farAt).toBeNull();
  });
});
