// The bench press (ROADMAP 54n-i) under every replay that must hold (scripts/replays.ts): nearer, farther, tilted, fewer and
// uneven pictures, shaky points, the phone's own chip gap, a passer-by, the reps done faster or slower. Kd's bench sets of his
// six folders and his two bench clips count what a person counts by eye (the fewest a passer-by leaves), with every person's
// numbers and with their own left out; every other movement Kd's folders hold counts 0 and is told nothing. One of the proof
// files (vitest.config.ts).
import { underEveryHeldReplay } from "./helpers/kindsReplays.js";

// Its fourteen judged sets under the 14 held replays: exactly these rows are left untried, "nearer" on a body that already fills
// its picture (measured 2026-12-12), and every other row is tried.
const UNTRIED: string[] = ["nearer: bench_incline_barbell_2", "nearer: bench_decline_barbell_3_side"];
underEveryHeldReplay("bench-press", 14, ["slower: triceps_incline_dumbbell_4", "twice as slow: triceps_incline_dumbbell_4"], UNTRIED, [], true);
