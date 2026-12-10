// The overhead press (ROADMAP 54d and 54k-ii) under every replay that must hold (scripts/replays.ts): nearer, farther, tilted,
// fewer and uneven pictures, shaky points, the phone's own chip gap, a passer-by, the reps done faster or slower. Its 18 judged
// sets (Kd's plate, barbell, kettlebell and dumbbell presses) count what a person counts by eye (the fewest a passer-by leaves),
// with every person's numbers and with their own left out, but the case written on one (a facing dumbbell take, pictures
// dropped unevenly); every other movement Kd's folders hold counts 0 and is told nothing, the front raise, the halos, the push
// presses and the push jerk among them, but the facing push press at 8 pictures a second, written on its video. One of the
// proof files (vitest.config.ts).
// Every set is tried under 13 of the 14 replays, and ten under "nearer": the other eight, the arms overhead, already fill the
// picture, so drawing them nearer changes nothing and proves nothing (244 of 252 rows), named here so no other row can stop
// being tried unseen. The Smith machine calf raise's reference (54h), done 1.5 times and twice as slowly, his hands at the bar
// at the top of the picture, is told to straighten his arms (its video's `told`).
import { underEveryHeldReplay } from "./helpers/kindsReplays.js";

underEveryHeldReplay(
  "overhead-press",
  18,
  ["8 a second: push_press_barbell_3"],
  [
    "nearer: overhead_press_plate_2",
    "nearer: overhead_press_kettlebell",
    "nearer: fresh_overhead_press_barbell",
    "nearer: strict_press_barbell_3 0-11 s",
    "nearer: strict_press_barbell_4_front",
    "nearer: strict_press_barbell_4_side 1.5-7.83 s",
    "nearer: overhead_press_kettlebell_2",
    "nearer: shoulder_press_dumbbell_4 0-6.5 s",
  ],
  ["slower: calf_raise_smith_2 0-11.5 s", "twice as slow: calf_raise_smith_2 0-11.5 s"],
);
