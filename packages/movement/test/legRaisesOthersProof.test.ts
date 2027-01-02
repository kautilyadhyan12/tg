// The leg raises' and the reverse crunch's proof, every other movement's video with the phone 10 and 20 degrees further round, either way (ROADMAP
// 54q-i): counted 0 and told nothing, but the rows written here. As filmed and under every held replay they are in the replay tables
// (test/helpers/replayProofs.ts). A file of its own, minutes long: each video is read four times.
import { describe, expect, it } from "vitest";
import { proofVideos, runMovement } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS, isOther, labelOf } from "../scripts/movementVideos.js";
import { MOVES, NAMES, told } from "./helpers/legRaiseSets.js";
import { turnedBy } from "./helpers/shakenAndTurned.js";

/** Never counted, and told something at one of these angles, each left so:
 *    - the two reverse crunches whose hips stay on the bench: that is what they are to be told, from anywhere.
 *    - a decline sit-up with the reverse crunch chosen: from further round his hips are read to close nearly as far as a curl's. */
const TOLD: readonly string[] = [
  "reverse-crunch: decline_reverse_crunch_wrong 0.9-6 s, -20 degrees: 0",
  "reverse-crunch: decline_reverse_crunch_wrong 0.9-6 s, -10 degrees: 0",
  "reverse-crunch: decline_reverse_crunch_wrong 0.9-6 s, 10 degrees: 0",
  "reverse-crunch: decline_reverse_crunch_wrong 0.9-6 s, 20 degrees: 0",
  "reverse-crunch: decline_reverse_crunch_2 0-2.97 s, -20 degrees: 0",
  "reverse-crunch: decline_reverse_crunch_2 0-2.97 s, -10 degrees: 0",
  "reverse-crunch: decline_reverse_crunch_2 0-2.97 s, 10 degrees: 0",
  "reverse-crunch: decline_reverse_crunch_2 0-2.97 s, 20 degrees: 0",
  "reverse-crunch: decline_sit_up_2, 10 degrees: 0",
  "reverse-crunch: decline_sit_up_2, 20 degrees: 0",
];
const PARTS = 6;

describe("every other movement's video, 10 and 20 degrees further round either way", () => {
  const others = MOVEMENT_VIDEOS.filter((e) => NAMES.some((n) => isOther(e, n)));

  it.each(Array.from({ length: PARTS }, (_, k) => [k + 1] as const))(`part %i of ${String(PARTS)}: counted 0 and told nothing, but the rows written`, (part) => {
    const mine = others.filter((_, i) => i % PARTS === part - 1);
    const labels = mine.map((e) => labelOf(e, e.file.split("/").pop() ?? ""));
    const got = mine.flatMap((entry) =>
        // Read one at a time, so that no more than one video's pictures are held.
        proofVideos([entry]).flatMap((v) =>
          [-20, -10, 10, 20].flatMap((degrees) => {
            const frames = turnedBy(v.video.frames, degrees);
            return NAMES.filter((n) => isOther(entry, n)).flatMap((n) => {
              const { count, reps } = runMovement(MOVES[n], { ...v.video, frames });
              return count === 0 && told(reps).length === 0 ? [] : [`${n}: ${v.video.label}, ${String(degrees)} degrees: ${String(count)}`];
            });
          }),
        ),
      );
    // Each written row is still told, too: the whole list, not only what is left of it (round one, T4).
    expect(got.sort()).toEqual(TOLD.filter((row) => labels.some((l) => row.includes(`: ${l}, `))).sort());
  });

  it("every one of them is tried", () => {
    expect(others.length).toBeGreaterThan(360);
  });
});
