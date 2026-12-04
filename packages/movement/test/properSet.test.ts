// The lock's and the turn's numbers are set from proper sets only (52e; scripts/lockCheck.ts `properSet`; the engine's bug
// hunt of 2026-11-29, C2): the movement's own video (a twin listed under its name), judged by eye, with no known wrong count
// under it. As filmed the five videos this drops move neither number, so only this table holds the rule.
import { describe, expect, it } from "vitest";
import { properSet } from "../scripts/lockCheck.js";
import type { ProofVideo } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS, type MovementVideo } from "../scripts/movementVideos.js";

const entry = (file: string): MovementVideo => {
  const e = MOVEMENT_VIDEOS.find((x) => x.file === file);
  if (e === undefined) throw new Error(`no ${file}`);
  return e;
};
const proof = (e: MovementVideo): ProofVideo => ({ entry: e, video: { label: e.file, frames: [], sets: e.sets, why: "a test" } });
/** The entry with no held time: a hold not judged by eye. */
const notHeld = (e: MovementVideo): MovementVideo => {
  const { held, ...rest } = e;
  void held;
  return rest;
};

describe("a proper set of a movement: its own, judged by eye, with no known wrong count", () => {
  it.each([
    ["the squat's own video, counted by eye", entry("body-points/squat_reference"), "squat", "other", true],
    ["a twin listed under the squat's name (the chair squat)", entry("body-points/chair_squat_reference"), "squat", "other", true],
    ["another movement's video", entry("movement-points/lunge_forward_barbell"), "squat", "other", false],
    ["a squat video only reported, never counted by eye", entry("movement-points/sumo_squat_1"), "squat", "other", false],
    // The Smith machine split squats were the lunge's known wrong counts until 54g; none is left, so one is made here.
    ["a lunge video whose count under the lunge is a known wrong one (open)", { ...entry("movement-points/split_squat_smith"), under: { lunge: { open: "a test" } } }, "lunge", "other", false],
    ["a Smith machine split squat, judged on the lunge since 54g", entry("movement-points/split_squat_smith"), "lunge", "other", true],
    ["an L-sit held by eye", entry("movement-points/l_sit_bars_1"), "l-sit", "hold", true],
    ["an L-sit with no time held by eye", notHeld(entry("movement-points/l_sit_bars_1")), "l-sit", "hold", false],
  ] as const)("%s", (_what, e, name, counting, proper) => {
    expect(properSet(proof(e), name, counting)).toBe(proper);
  });
});
