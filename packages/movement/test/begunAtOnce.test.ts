import type { Movement } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { runOf } from "../scripts/measureCheck.js";
import { proofVideos, readMovement, withLeadIn, type ProofVideo } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { MATCH_LIMITS, MovementMatcher, type MatchFrame, type MatchLimits } from "../src/index.js";

// Somebody who begins their reps before the camera has read them standing still (ROADMAP 53o; Kd, 2026-12-22): the matcher counts
// none of them, and says as they begin the next with no pause that it cannot judge that one either (`MatchFrame.early`), so that the
// coach can ask them to hold still. Never as the first one ends: most people pause there, and it reads them by itself (round one, H1).
// On real people's kept videos.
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

  it("and of those sets, none is told: read standing before their first rep, or never beginning a second unread", () => {
    const told = VIDEOS.flatMap((v) => {
      const frames = framesOf(v);
      return frames.some((f) => f.early) ? [`${v.video.label}: ${String(frames[frames.length - 1]?.count ?? 0)} of ${String(v.entry.reps)}`] : [];
    });
    // The face puller filmed from straight behind (54o-ii), whose reps the camera cannot count from there: he is asked, rightly, and the coach
    // sends the phone to the side.
    expect(told).toEqual(["face_pull_3 0-8.3 s: 0 of 2"]);
  }, 180_000);
});

describe("begun at once: said as their second rep begins", () => {
  // A movement counted in a fast rhythm or as a jump reads where they stand on the move: it has no such wait.
  const WAITS = VIDEOS.filter((v) => !["fast rhythm", "jump"].includes(movementOf(v).counting));

  it("every kept set of two reps or more that count, had they never stood still: none counts, and it is said within a second of the second beginning, but in two", () => {
    const late: string[] = [];
    const early: string[] = [];
    for (const v of WAITS) {
      const [first, second] = framesOf(v).flatMap((f) => (f.rep?.verdict === "counted" ? [f.rep] : []));
      if (first === undefined || second === undefined) continue;
      const frames = framesOf(v, NEVER_STILL);
      expect([v.video.label, frames[frames.length - 1]?.count]).toEqual([v.video.label, 0]);
      const at = frames.find((f) => f.early)?.t;
      if (at === undefined || at > second.start + 1_050) late.push(`${v.video.label}: ${at === undefined ? "never" : `${((at - second.start) / 1000).toFixed(1)} s after it`}`);
      else if (at < first.end - 300) early.push(v.video.label);
    }
    // They moved as they set up (a dumbbell brought to its place, a weight shifted from foot to foot), so their first counted rep was
    // already their second. The machine presser (54n-iii) rests as his video begins, his far arm hidden and his near elbow's reading, in 3D
    // alone, falling from 144 degrees to 81 and rising again: a rep to it. The side-on face puller (54o-ii) lets a pull out as his video begins.
    expect(early).toEqual(["curl_incline_dumbbell_5", "chest_press_machine_2", "strict_press_barbell_4_side 1.5-7.83 s", "shoulder_press_dumbbell_3 1.65-7.96 s", "face_pull_1 0.5-10.6 s", "calf_raise_smith_2 0-11.5 s", "fresh_calf_raise_2 0-10.8 s"]);
    // His second rep ends outside the start position as the camera sees it: told at his third. A man in his split stance, never seen to stand.
    expect(late).toEqual(["push_press_barbell_2 1.63-9.3 s: 2.5 s after it", "fresh_split_squat_smith_2: never"]);
  }, 180_000);
});
