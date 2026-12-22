import type { Movement } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { runOf } from "../scripts/measureCheck.js";
import { proofVideos, readMovement, withLeadIn, type ProofVideo } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { MATCH_LIMITS, MovementMatcher, type MatchFrame, type MatchLimits } from "../src/index.js";

// Somebody who begins their reps before the camera has read them standing still (ROADMAP 53o; Kd, 2026-12-22): the matcher counts
// none of them, and says as each one ends that it could not judge it (`MatchFrame.early`), so that the coach can ask them to hold
// still. On real people's kept videos.
//
// THE WORST THING THIS COULD DO TO A REAL PERSON: tell somebody whose reps count to stop and hold still. That comes first.

const HOLDS = ["l-sit", "support-hold"];
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => v.movement !== null && !HOLDS.includes(v.movement) && (v.reps ?? 0) > 0));
const movements = new Map<string, Movement>();
const movementOf = (v: ProofVideo): Movement => {
  const name = v.entry.movement ?? "";
  const known = movements.get(name) ?? readMovement(name);
  movements.set(name, known);
  return known;
};
/** Every frame the matcher gives for the set, somebody standing still for a second first. */
function framesOf(v: ProofVideo, limits: MatchLimits = MATCH_LIMITS): MatchFrame[] {
  const { steady, measured } = runOf(withLeadIn(v.video));
  const matcher = new MovementMatcher(movementOf(v), limits);
  return steady.flatMap((body, i) => {
    const m = measured[i];
    return m === undefined ? [] : [matcher.next(body, m)];
  });
}
/** The same person never still long enough to be read standing, however they move: nobody holds still for a minute. */
const NEVER_STILL: MatchLimits = { ...MATCH_LIMITS, stillFor: 60_000 };

describe("the worst thing: nobody whose reps count is asked to hold still", () => {
  it("every kept set of every movement, standing still first: never once the camera has read them standing, nor while a rep is under way", () => {
    expect(VIDEOS.length).toBeGreaterThan(220);
    const wrong = VIDEOS.flatMap((v) => (framesOf(v).some((f) => f.early && f.state !== "waiting") ? [v.video.label] : []));
    expect(wrong).toEqual([]);
  }, 180_000);

  it("and of those sets, only one is told: a man lying down, of whose reps the camera counts none however he begins", () => {
    const told = VIDEOS.flatMap((v) => {
      const frames = framesOf(v);
      return frames.some((f) => f.early) ? [`${v.video.label}: ${String(frames[frames.length - 1]?.count ?? 0)} of ${String(v.entry.reps)}`] : [];
    });
    expect(told).toEqual(["triceps_extension_lying_ez: 0 of 2"]);
  }, 180_000);
});

describe("begun at once: said as their first rep ends", () => {
  // A movement counted in a fast rhythm or as a jump reads where they stand on the move: it has no such wait.
  const WAITS = VIDEOS.filter((v) => !["fast rhythm", "jump"].includes(movementOf(v).counting ?? ""));

  it("every kept set whose reps count, had they never stood still: none counts, and it is said by the end of their first rep", () => {
    const late: string[] = [];
    for (const v of WAITS) {
      const first = framesOf(v).find((f) => f.rep?.verdict === "counted")?.rep;
      if (first === undefined || first === null) continue;
      const frames = framesOf(v, NEVER_STILL);
      expect([v.video.label, frames[frames.length - 1]?.count]).toEqual([v.video.label, 0]);
      const at = frames.find((f) => f.early)?.t;
      if (at === undefined || at > first.end + 500) late.push(`${v.video.label}: ${at === undefined ? "never" : `${((at - first.end) / 1000).toFixed(1)} s after it`}`);
    }
    // Their first rep ends outside the start position as the camera sees them: told at their next.
    expect(late).toEqual(["push_press_barbell_2 1.63-9.3 s: 3.1 s after it", "fresh_swing_one_hand 0-4.4 s: 0.6 s after it", "fresh_split_squat_smith_2: 4.5 s after it"]);
  }, 180_000);
});
