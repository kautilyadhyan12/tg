// How wide an exercise's body lies on the picture (ROADMAP 53q-ii; Kd, 2026-12-30), worked out from its real videos and never typed
// by hand. A phone's picture is 3 to 4: stood upright it holds a body from the least distance when the body is taller than it is wide,
// laid on its side when it is wider than it is tall, and exactly then. So an exercise whose body is clearly wider than it is tall is
// one for which a phone turned on its side holds more of somebody it cuts off at the sides; the camera screen says so to nobody else.
// The answer is kept in `wide-exercises.json`, which the app reads; `body-shape` writes it, and bodyShape.test.ts holds it to the videos.
// Nor to somebody who stands up within the rep (a burpee): turned, the picture is lower, and they would run out of it each time.
import { KP, type MovementFrame, type SeenPoint } from "@app/shared/movement";
import { LIMITS } from "../src/index.js";
import type { ProofVideo } from "./movementCheck.js";
import { median } from "./middle.js";

/** Each exercise by its camera file's id (a hold, which has none, by its line's key), and its own videos: the names their files begin
 *  with. A camera job names its new exercise's here. */
export const VIDEOS_OF: Readonly<Record<string, readonly string[]>> = {
  squat: ["squat_reference", "squat_normal", "floor_phone_test"],
  prisoner_squat: ["prisoner_squat"],
  sumo_squat: ["sumo_squat"],
  squat_jump: ["squat_jump"],
  squat_jack: ["squat_jack"],
  barbell_back_squat: ["back_squat", "fresh_back_squat"],
  barbell_front_squat: ["front_squat_barbell", "fresh_front_squat_barbell"],
  kettlebell_front_squat: ["front_squat_kettlebell", "fresh_front_squat_kettlebell"],
  pvc_front_squat: ["front_squat_pvc"],
  kettlebell_goblet_squat: ["goblet_squat_kettlebell"],
  weight_plate_goblet_squat: ["goblet_squat_plate", "fresh_goblet_squat_plate"],
  barbell_zercher_squat: ["zercher_squat"],
  barbell_overhead_squat: ["overhead_squat_barbell"],
  pvc_overhead_squat: ["overhead_squat_pvc"],
  smith_machine_squat: ["smith_squat", "fresh_squat_smith"],
  weight_plate_forward_lunge: ["fresh_lunge_forward_plate"],
  kettlebell_forward_lunge: ["lunge_forward_kettlebell", "fresh_lunge_forward_kettlebell"],
  barbell_forward_lunge: ["lunge_forward_barbell", "fresh_lunge_forward_barbell"],
  dumbbell_reverse_lunge: ["lunge_reverse_dumbbell", "fresh_lunge_reverse_dumbbell"],
  smith_machine_split_squat: ["split_squat_smith", "fresh_split_squat_smith"],
  dumbbell_step_up: ["step_up_dumbbell", "fresh_step_up_dumbbell"],
  weight_plate_sit_up: ["sit_up_plate"],
  decline_sit_up: ["decline_sit_up"],
  barbell_hip_thrust: ["hip_thrust_barbell"],
  dumbbell_hip_thrust: ["hip_thrust_dumbbell"],
  smith_machine_hip_thrust: ["hip_thrust_smith"],
  hip_extension_45_degree: ["hip_extension"],
  barbell_good_morning: ["good_morning", "fresh_good_morning"],
  bar_facing_burpee: ["burpee_bar_facing"],
  leg_extension: ["leg_extension"],
  lying_leg_curl: ["leg_curl_lying"],
  standing_leg_curl: ["leg_curl_standing"],
  horizontal_leg_press: ["leg_press"],
  parallel_bar_dip: ["parallel_bar_dip"],
  band_assisted_parallel_bar_dip: ["band_assisted_dip"],
  weighted_parallel_bar_dip: ["weighted_dip"],
  // 54q-i. Two of Kd's Parallel-Bar Knee Raise videos and one Leg Raise are done on a captain's chair.
  captains_chair_knee_raise: ["captains_chair_knee_raise", "parallel_bar_knee_raise_3", "parallel_bar_knee_raise_4"],
  captains_chair_oblique_knee_raise: ["captains_chair_oblique_knee_raise"],
  captains_chair_straight_leg_raise: ["straight_leg_raise_chair", "captains_chair_straight_leg_raise", "parallel_bar_leg_raise_3"],
  parallel_bar_knee_raise: ["knee_raise_bars", "parallel_bar_knee_raise_2"],
  parallel_bar_leg_raise: ["leg_raise_bars", "parallel_bar_leg_raise_2"],
  decline_bench_reverse_crunch: ["reverse_crunch_decline", "decline_reverse_crunch_variation"],
  calf_raise: ["calf_raise", "fresh_calf_raise_2"],
  smith_machine_standing_calf_raise: ["calf_raise_smith"],
  standing_dumbbell_calf_raise: ["calf_raise_dumbbell", "fresh_calf_raise_dumbbell"],
  conventional_barbell_deadlift: ["deadlift_barbell", "fresh_deadlift_barbell"],
  sumo_barbell_deadlift: ["deadlift_sumo"],
  kettlebell_deadlift: ["deadlift_kettlebell", "fresh_deadlift_kettlebell"],
  barbell_rack_pull: ["rack_pull", "fresh_rack_pull"],
  pvc_snatch_grip_deadlift: ["deadlift_snatch_grip"],
  barbell_romanian_deadlift: ["romanian_deadlift_barbell", "fresh_romanian_deadlift_barbell"],
  dumbbell_romanian_deadlift: ["romanian_deadlift_dumbbell", "fresh_romanian_deadlift_dumbbell"],
  weight_plate_front_raise: ["front_raise_plate"],
  weight_plate_overhead_press: ["overhead_press_plate", "fresh_overhead_press_plate"],
  barbell_overhead_press: ["overhead_press_barbell", "fresh_overhead_press_barbell", "strict_press_barbell"],
  kettlebell_overhead_press: ["overhead_press_kettlebell"],
  dumbbell_shoulder_press: ["shoulder_press_dumbbell", "strict_press_dumbbell"],
  barbell_push_press: ["push_press_barbell"],
  // One file named for an overhead press shows a push press (movementVideos.ts).
  kettlebell_push_press: ["push_press_kettlebell", "fresh_push_press_kettlebell", "overhead_press_kettlebell_1"],
  barbell_push_jerk: ["push_jerk"],
  barbell_split_jerk: ["split_jerk"],
  barbell_thruster: ["thruster_barbell"],
  kettlebell_thruster: ["thruster_kettlebell"],
  barbell_sots_press: ["sots_press"],
  two_handed_kettlebell_swing: ["swing_kettlebell", "fresh_swing_kettlebell"],
  one_handed_kettlebell_swing: ["swing_one_hand", "fresh_swing_one_hand"],
  kettlebell_snatch: ["snatch_kettlebell", "fresh_snatch_kettlebell"],
  barbell_hang_power_clean: ["hang_power_clean"],
  dumbbell_power_clean: ["power_clean_dumbbell"],
  barbell_sumo_deadlift_high_pull: ["sumo_deadlift_high_pull"],
  barbell_clean_and_jerk: ["clean_and_jerk"],
  barbell_power_snatch: ["snatch_power"],
  barbell_squat_snatch: ["snatch_squat_barbell"],
  dumbbell_squat_snatch: ["snatch_squat_dumbbell"],
  barbell_snatch_balance: ["snatch_balance"],
  barbell_curl: ["curl_barbell", "fresh_curl_barbell", "bicep_curl_reference"],
  standing_ez_bar_curl: ["curl_ez_bar", "fresh_curl_ez_bar"],
  seated_dumbbell_curl: ["curl_seated_dumbbell"],
  incline_dumbbell_curl: ["curl_incline_dumbbell"],
  ez_bar_preacher_curl: ["preacher_curl_ez_bar"],
  dumbbell_preacher_curl: ["preacher_curl_dumbbell"],
  dumbbell_hammer_preacher_curl: ["preacher_curl_hammer"],
  cable_preacher_curl: ["preacher_curl_cable"],
  dumbbell_overhead_triceps_extension: ["triceps_overhead"],
  incline_dumbbell_triceps_extension: ["triceps_incline"],
  lying_ez_bar_triceps_extension: ["triceps_lying", "triceps_extension_lying"],
  // One video holds the three grips, one after another.
  flat_bench_press_close_grip: ["bench_flat_barbell", "barbell_bench_press_reference"],
  flat_bench_press_medium_grip: ["bench_flat_barbell", "barbell_bench_press_reference"],
  flat_bench_press_wide_grip: ["bench_flat_barbell", "barbell_bench_press_reference"],
  incline_barbell_bench_press: ["bench_incline_barbell"],
  decline_barbell_bench_press: ["bench_decline_barbell"],
  decline_dumbbell_bench_press: ["bench_decline_dumbbell"],
  close_grip_kettlebell_floor_press: ["floor_press_kettlebell"],
  decline_dumbbell_chest_fly: ["fly_decline"],
  incline_dumbbell_chest_fly: ["fly_incline"],
  machine_chest_fly: ["fly_machine"],
  machine_chest_press: ["chest_press_machine"],
  bent_over_barbell_row: ["row_barbell"],
  one_arm_kettlebell_row: ["row_kettlebell", "fresh_row_kettlebell"],
  seated_cable_row: ["row_cable"],
  plate_loaded_low_row: ["row_plate"],
  lat_pulldown: ["lat_pulldown"],
  reverse_grip_lat_pulldown: ["reverse_pulldown"],
  straight_arm_lat_pulldown: ["straight_arm_pulldown"],
  cable_face_pull: ["face_pull"],
  weight_plate_halo: ["halo_plate"],
  kettlebell_halo: ["halo_kettlebell"],
  pvc_shoulder_pass_through: ["pass_through"],
  chest_supported_dumbbell_reverse_fly: ["reverse_fly"],
  "l-sit": ["l_sit_bars"],
};

/** A body this many times wider than it is tall is wide: a phone turned on its side then holds all of it from a tenth nearer or more.
 *  Under it either way holds it from about as near, and turning would mend nothing. */
export const WIDE = 1.1;
/** On their feet in more of the set than this, they stand up within the rep. A burpee is, in 27 to 49 of 100 pictures; every other wide
 *  exercise in none, or 3 where the video begins before he lies down (measured 2026-12-30). */
export const STANDS = 0.1;
/** Running off the picture in more of its frames than this, a video shows too little of the body to measure it by. */
const OFF_MOST = 0.5;
/** The body's extent leaves out this share of its points at each end: one frame's wrong guess is no part of it. */
const ENDS = 0.02;

const at = (sorted: readonly number[], share: number): number => sorted[Math.round(share * (sorted.length - 1))] ?? Number.NaN;

/** How wide the body lies for how tall, over every frame of a set: what a phone that stands still must hold. The parts the model says
 *  are there, hidden behind a bench or the body itself or not. Null where the body runs off the picture (`OFF_MOST`), or nobody is there. */
export function widthForHeight(frames: readonly MovementFrame[]): number | null {
  const xs: number[] = [];
  const ys: number[] = [];
  let read = 0;
  let off = 0;
  for (const f of frames) {
    const there = (f.people[0]?.points ?? []).filter((p) => p[4] >= LIMITS.sure);
    if (there.length === 0) continue;
    read += 1;
    if (there.some((p) => p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1)) off += 1;
    const across = there.map((p) => p[0] * f.aspect);
    const down = there.map((p) => p[1]);
    xs.push(Math.min(...across), Math.max(...across));
    ys.push(Math.min(...down), Math.max(...down));
  }
  if (read === 0 || off / read > OFF_MOST) return null;
  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  const tall = at(ys, 1 - ENDS) - at(ys, ENDS);
  return tall > 0 ? (at(xs, 1 - ENDS) - at(xs, ENDS)) / tall : null;
}

/** The share of the set they are on their feet: the ankles under the shoulders, at least twice as far down as aside. Null where the model
 *  never has both. */
export function onFeet(frames: readonly MovementFrame[]): number | null {
  let read = 0;
  let on = 0;
  for (const f of frames) {
    const p = f.people[0]?.points ?? [];
    const middle = (a: SeenPoint | undefined, b: SeenPoint | undefined): { x: number; y: number } | null =>
      a === undefined || b === undefined || a[4] < LIMITS.sure || b[4] < LIMITS.sure ? null : { x: ((a[0] + b[0]) / 2) * f.aspect, y: (a[1] + b[1]) / 2 };
    const shoulders = middle(p[KP.left_shoulder], p[KP.right_shoulder]);
    const ankles = middle(p[KP.left_ankle], p[KP.right_ankle]);
    if (shoulders === null || ankles === null) continue;
    read += 1;
    if (ankles.y - shoulders.y > 2 * Math.abs(ankles.x - shoulders.x)) on += 1;
  }
  return read === 0 ? null : on / read;
}

export interface BodyShape {
  readonly exercise: string;
  /** The middle of its people's, each the middle of their own videos; null where no video holds the whole body. */
  readonly ratio: number | null;
  /** How much of the set they are on their feet, the middle of its people's as the ratio is; null where no video says. */
  readonly onFeet: number | null;
  readonly people: number;
  readonly videos: readonly string[];
}

/** The exercises a video shows: those whose name for it is the longest ("calf_raise_smith_1" is the Smith machine's, not the plain
 *  one's). None for a video of no exercise here. */
export function exercisesOf(file: string): string[] {
  const name = file.split("/").at(-1) ?? "";
  const fits = Object.entries(VIDEOS_OF).flatMap(([exercise, names]) => names.filter((n) => name.startsWith(n)).map((n) => ({ exercise, long: n.length })));
  const longest = Math.max(0, ...fits.map((f) => f.long));
  return fits.filter((f) => f.long === longest).map((f) => f.exercise);
}

/** The exercise's own videos among these. */
export const videosOf = (exercise: string, videos: readonly ProofVideo[]): ProofVideo[] => videos.filter((v) => exercisesOf(v.entry.file).includes(exercise));

export function shapeOf(exercise: string, videos: readonly ProofVideo[]): BodyShape {
  const people = new Map<string, number[]>();
  const feet = new Map<string, number[]>();
  const read: string[] = [];
  for (const v of videosOf(exercise, videos)) {
    const ratio = widthForHeight(v.video.frames);
    if (ratio === null) continue;
    const stood = onFeet(v.video.frames);
    if (stood !== null) feet.set(v.entry.person, [...(feet.get(v.entry.person) ?? []), stood]);
    read.push(v.video.label);
    people.set(v.entry.person, [...(people.get(v.entry.person) ?? []), ratio]);
  }
  const middle = (of: ReadonlyMap<string, number[]>): number | null => (of.size === 0 ? null : median([...of.values()].map((r) => median(r))));
  return { exercise, ratio: middle(people), onFeet: middle(feet), people: people.size, videos: read };
}

/** Clearly wider than tall, and never on their feet in it. Unsure is never wide: nothing is then said of turning the phone. */
export const isWide = (s: BodyShape): boolean => s.ratio !== null && s.ratio >= WIDE && s.onFeet !== null && s.onFeet <= STANDS;
