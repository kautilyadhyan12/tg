// The lunge (ROADMAP 52c-i) under every replay that must hold, on every other movement's video, the first of two halves (alternate
// videos; its own videos are movementKindsReplaysLunge.test.ts, the second half movementKindsReplaysLungeOthers2.test.ts): each counts
// 0 and is told nothing, with every set of numbers. One of the proof files (vitest.config.ts).
import { underEveryHeldReplay } from "./helpers/kindsReplays.js";

// A split jerk's landing (54s-i): the front knee bent and the back leg long, a lunge to it, which reads no arms. Told "Go lower to
// count." under every replay that tries it, and counted 1 under five, each written on its video for 54t-ii. A thruster's squat (54s-ii),
// its shins read up to 25.2 degrees apart beside a caption on the floor, set "legs split" at 31, and counts 0 under all of them.
underEveryHeldReplay(
  "lunge",
  4,
  [
    "15 a second: split_jerk_barbell_5",
    "8 a second: split_jerk_barbell_5",
    "uneven: split_jerk_barbell_5",
    "passer-by: split_jerk_barbell_5",
    "passer-by at the bottom: split_jerk_barbell_5",
  ],
  undefined,
  ["farther: split_jerk_barbell_5", "tilted left: split_jerk_barbell_5", "tilted right: split_jerk_barbell_5", "15 a second: split_jerk_barbell_5", "8 a second: split_jerk_barbell_5", "uneven: split_jerk_barbell_5", "shaky: split_jerk_barbell_5", "chip's gap: split_jerk_barbell_5", "passer-by: split_jerk_barbell_5", "passer-by at the bottom: split_jerk_barbell_5", "faster: split_jerk_barbell_5", "slower: split_jerk_barbell_5", "twice as slow: split_jerk_barbell_5"],
  false,
  "others 1 of 2",
);
