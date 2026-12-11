// The push press (ROADMAP 54s-i) under every replay that must hold (scripts/replays.ts): nearer, farther, tilted, fewer and
// uneven pictures, shaky points, the phone's own chip gap, a passer-by, the reps done faster or slower. Kd's push presses and
// jerks of his four folders count what a person counts by eye (the fewest a passer-by leaves), with every person's numbers and
// with their own left out; every other movement Kd's folders hold counts 0 and is told nothing. One of the proof files
// (vitest.config.ts).
import { underEveryHeldReplay } from "./helpers/kindsReplays.js";

// Seven of its videos fill the picture already: the nearer replay cannot bring them nearer, and leaves them as filmed.
underEveryHeldReplay("push-press", 16, [], [
  "nearer: push_press_barbell_1 2.1-8.73 s",
  "nearer: push_press_barbell_3",
  "nearer: push_press_barbell_4",
  "nearer: push_press_barbell_5 2.3-8.6 s",
  "nearer: overhead_press_kettlebell_1",
  "nearer: split_jerk_barbell_1",
  "nearer: split_jerk_barbell_5",
]);
