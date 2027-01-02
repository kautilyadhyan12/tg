// The straight arms' proof, seen from further round (ROADMAP 54p): every other movement's video with the phone 10 and 20 degrees further round,
// either way, counted 0 under the three. As filmed they all count 0 (straightArmsOthersProof.test.ts); while the halo was being made, two
// presses and a lat pulldown still counted from 10 and 20 degrees round. A file of its own, minutes long: each video is read four times.
import { describe, expect, it } from "vitest";
import { proofVideos, readMovement, runMovement } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS, isOther } from "../scripts/movementVideos.js";
import { turnedBy } from "./helpers/shakenAndTurned.js";

const MINE = ["halo", "pass-through", "reverse-fly"].map(readMovement);
const OTHERS = MOVEMENT_VIDEOS.filter((e) => MINE.every((m) => isOther(e, m.name)));
/** The words said, each once. */
const told = (reps: readonly { reason: string | null }[]): string[] => [...new Set(reps.flatMap((r) => (r.reason === null ? [] : [r.reason])))];
const PARTS = 6;

describe("every other movement's video, 10 and 20 degrees further round either way", () => {
  it("every one of them is tried", () => {
    expect(OTHERS.length).toBeGreaterThan(350);
  });

  it.each(Array.from({ length: PARTS }, (_, k) => [k + 1] as const))(`part %i of ${String(PARTS)}: 0 under the three and told nothing`, (part) => {
    const counted = OTHERS.filter((_, i) => i % PARTS === part - 1).flatMap((entry) =>
      // Read one at a time, so that no more than one video's pictures are held.
      proofVideos([entry]).flatMap((v) =>
        [-20, -10, 10, 20].flatMap((degrees) => {
          const frames = turnedBy(v.video.frames, degrees);
          return MINE.flatMap((m) => {
            const { count, reps } = runMovement(m, { ...v.video, frames });
            const words = told(reps);
            return count === 0 && words.length === 0 ? [] : [`${m.name}: ${v.video.label}, ${String(degrees)} degrees: ${String(count)}${words.length > 0 ? `, told ${words.join(" / ")}` : ""}`];
          });
        }),
      ),
    );
    expect(counted).toEqual([]);
  });
});
