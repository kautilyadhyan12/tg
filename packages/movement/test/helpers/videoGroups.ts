// Which proof file plays which videos (ROADMAP 54x; helpers/replayProofs.ts): a group is the videos of the movements named
// for it; every other video, a new movement's too, is in "rest", so no video is ever in no group. All of one movement's own
// videos lie in one group, where its numbers with each person left out are set once.
import type { MovementVideo } from "../../scripts/movementVideos.js";

/** The movements whose videos make each group. The squat's are alone: 49 judged sets. Its kin are set from the squat's
 *  people as well as their own (`Movement.alsoFrom`). "everyday" is every clip of no movement; "rest" every video not named here. */
export const VIDEO_GROUPS: Readonly<Record<string, readonly string[]>> = {
  squat: ["squat"],
  "squat-kin": ["lunge", "squat-jack", "squat-jump", "thruster"],
  presses: ["overhead-press", "push-press", "sots-press", "front-raise"],
  hinges: ["deadlift", "good-morning", "hip-extension"],
  arms: ["curl", "triceps-extension", "halo", "pass-through", "reverse-fly"],
  // Out of "rest" since the rows (54o-i): its file alone took the best part of its machine's 21.9 minutes, of 25.
  "chest-and-back": ["bench-press", "chest-fly", "machine-fly", "machine-press", "bent-over-row", "seated-row", "lat-pulldown", "straight-arm-pulldown", "face-pull"],
};
export const GROUPS: readonly string[] = [...Object.keys(VIDEO_GROUPS), "everyday", "rest"];

export function groupOf(entry: MovementVideo): string {
  if (entry.movement === null) return "everyday";
  const movement = entry.movement;
  return Object.keys(VIDEO_GROUPS).find((g) => VIDEO_GROUPS[g]?.includes(movement) === true) ?? "rest";
}
