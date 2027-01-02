// The camera exercises whose Library page is not made yet (Kd, 2026-12-28, `rulings/2026-12-28-camera-and-page-jobs.md`; spec
// Part 2 §12.4). A camera job names each of its exercises here: by its camera file's id, or, for a hold, which has no camera
// file, by the `key` of its line in `CAMERA_EXERCISES`. The page job that makes its page, pictures and clip takes it off.
// `finishedExercise.test.ts` holds the list to what is on the disk: an exercise with no page is red unless it is named here, and
// one named here that has a page is red.
export const WAITING_FOR_PAGE: readonly string[] = [
  // 54r, the leg machines (2027-01-01). The leg extension's clip is `generated_raw_gen1.mp4` in its folder, the drawn man: `final.mp4`
  // beside it shows the real man of the video (Kd, `rulings/2027-01-01-54r.md`).
  "leg_extension",
  "lying_leg_curl",
  "standing_leg_curl",
  "horizontal_leg_press",
  // The pulls from above (54o-ii).
  "lat_pulldown",
  "reverse_grip_lat_pulldown",
  "straight_arm_lat_pulldown",
  "cable_face_pull",
  // 54p, straight arms (2027-01-02). The reverse fly has no `final` folder: its clip is `reverse_fly_final.mp4` and its picture
  // `Modest racerback workout portrait.png` in `D:\vidoe referene\chest supported reverse fly`. The pass-through's clip begins with the
  // arms behind: begun from its 2.0 s, the loop starts in front, where a set does.
  "weight_plate_halo",
  "kettlebell_halo",
  "pvc_shoulder_pass_through",
  "chest_supported_dumbbell_reverse_fly",
  // 54q-ii, the dips and the L-Sit (2027-01-02). The L-Sit's clip is in the folder named `parallel-bar tuck l-sit1`: it shows the legs
  // straight, as both of Kd's videos in his Tuck L-Sit folder do (`rulings/2027-01-02-54q-ii.md`). The Support Hold, a plain timer with
  // no line in the app, needs a page too.
  "parallel_bar_dip",
  "band_assisted_parallel_bar_dip",
  "weighted_parallel_bar_dip",
  "l-sit",
  // 54q-i, the leg raises and the reverse crunch (2027-01-02). Each one's clip is in its own `final` folder, right as it is.
  "captains_chair_knee_raise",
  "captains_chair_oblique_knee_raise",
  "captains_chair_straight_leg_raise",
  "parallel_bar_knee_raise",
  "parallel_bar_leg_raise",
  "decline_bench_reverse_crunch",
];
