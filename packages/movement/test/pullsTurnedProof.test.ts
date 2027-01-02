// The pulls' proof, seen from further round (ROADMAP 54o-ii, round one, H1, H2 and T1): every other movement's video with the phone 10 and 20
// degrees further round, either way, counted 0 under the three pulls. As filmed they all count 0 (pullsOthersProof.test.ts), and a machine
// chest press and an incline fly still counted 1 to 4 from 8 to 20 degrees round. A file of its own, minutes long: each video is read four times.
import { describe, expect, it } from "vitest";
import { proofVideos, readMovement, runMovement } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS, isOther } from "../scripts/movementVideos.js";
import { phoneFrames, turnedBy } from "./helpers/shakenAndTurned.js";

const PULLS = ["lat-pulldown", "straight-arm-pulldown", "face-pull"].map(readMovement);
const OTHERS = MOVEMENT_VIDEOS.filter((e) => PULLS.every((m) => isOther(e, m.name)));
/** Counted once at one of these angles, and left so. Each line that would refuse it lies where a real member's pull could:
 *    - the Sots press (a wide grip pressed overhead in a deep squat): at 18 to 20 degrees his straighter knee reads 58 to 61, a sitter's least 64.
 *    - the overhead triceps extension filmed from behind: at 8 to 14 degrees, on the laptop's reading alone, his hands and forearms are not
 *      read at the bottom, as a proper puller's far arm is not. */
const ONCE = ["lat-pulldown: sots_press_barbell_2 4.6-12.03 s, 20 degrees: 1", "straight-arm-pulldown: triceps_overhead_dumbbell_1, -10 degrees: 1"];
const PARTS = 6;

describe("every other movement's video, 10 and 20 degrees further round either way", () => {
  it("every one of them is tried", () => {
    expect(OTHERS.length).toBeGreaterThan(350);
  });

  it.each(Array.from({ length: PARTS }, (_, k) => [k + 1] as const))(`part %i of ${String(PARTS)}: 0 under the three pulls, but the two written`, (part) => {
    const counted = OTHERS.filter((_, i) => i % PARTS === part - 1).flatMap((entry) =>
      // Read one at a time, so that no more than one video's pictures are held.
      proofVideos([entry]).flatMap((v) =>
        [-20, -10, 10, 20].flatMap((degrees) => {
          const frames = turnedBy(v.video.frames, degrees);
          return PULLS.flatMap((m) => {
            const { count } = runMovement(m, { ...v.video, frames });
            return count === 0 ? [] : [`${m.name}: ${v.video.label}, ${String(degrees)} degrees: ${String(count)}`];
          });
        }),
      ),
    );
    expect(counted.filter((c) => !ONCE.includes(c))).toEqual([]);
  });

  // The two that counted in round one, at the very angles, on the phone's reading too.
  it.each([
    ["chest_press_machine_2", [-28, -26, -22, -18, -16, -14, -12, -8]],
    ["chest_press_machine_3", [8, 14, 18, 22, 26, 28]],
    ["fly_incline_2", [-18, -16, -14, -12]],
  ] as const)("%s, at each angle it counted from: 0 under the three pulls, on both readings", (name, angles) => {
    const entry = MOVEMENT_VIDEOS.find((e) => e.file.endsWith(`/${name}`));
    if (entry === undefined) throw new Error(name);
    const [v] = proofVideos([entry]);
    const phone = phoneFrames(entry);
    if (v === undefined || phone === null) throw new Error(name);
    const counts = [v.video.frames, phone].flatMap((frames) =>
      angles.flatMap((d) => {
        const turned = turnedBy(frames, d);
        return PULLS.map((m) => runMovement(m, { ...v.video, frames: turned }).count);
      }),
    );
    expect(counts).toEqual(counts.map(() => 0));
  });
});
