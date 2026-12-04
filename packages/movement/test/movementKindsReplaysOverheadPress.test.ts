// The overhead press (ROADMAP 54d) under every replay that must hold (scripts/replays.ts): nearer, farther, tilted, fewer and
// uneven pictures, shaky points, the phone's own chip gap, a passer-by, the reps done faster or slower. Kd's three plate
// press videos and its two twins (a kettlebell and a barbell press) count what a person counts by eye (the fewest a
// passer-by leaves), with every person's numbers and with their own left out; every other movement Kd's folders hold counts
// 0 and is told nothing, the front raise and the halos among them. One of the proof files (vitest.config.ts).
// All six of its videos are tried under 13 of the 14 replays, and three under "nearer": the other three, filmed facing the
// phone, the arms overhead, already fill the picture, so drawing them nearer changes nothing and proves nothing (81 of 84
// rows), named here so no other row can stop being tried unseen. The Smith machine calf raise's reference (54h), done twice
// as slowly, his hands at the bar at the top of the picture, is told to straighten his arms (its video's `told`).
import { underEveryHeldReplay } from "./helpers/kindsReplays.js";

underEveryHeldReplay(
  "overhead-press",
  6,
  [],
  ["nearer: overhead_press_plate_2", "nearer: overhead_press_kettlebell", "nearer: fresh_overhead_press_barbell"],
  ["twice as slow: calf_raise_smith_2 0-11.5 s"],
);
