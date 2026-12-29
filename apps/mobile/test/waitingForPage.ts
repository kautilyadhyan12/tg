// The camera exercises whose Library page is not made yet (Kd, 2026-12-28, `rulings/2026-12-28-camera-and-page-jobs.md`; spec
// Part 2 §12.4). A camera job names each of its exercises here: by its camera file's id, or, for a hold, which has no camera
// file, by the `key` of its line in `CAMERA_EXERCISES`. The page job that makes its page, pictures and clip takes it off.
// `finishedExercise.test.ts` holds the list to what is on the disk: an exercise with no page is red unless it is named here, and
// one named here that has a page is red.
export const WAITING_FOR_PAGE: readonly string[] = [
  // 54u, 2026-12-28.
  "bar_facing_burpee",
  // 54o-i, the rows (2026-12-28).
  "bent_over_barbell_row",
  "one_arm_kettlebell_row",
  "seated_cable_row",
  "plate_loaded_low_row",
];

/** The exercise the camera counts on the free plan, for a movement brought since that day: the movement's file name, then the
 *  exercise's id, as the camera job's plan named it and Kd said go. A line is never taken out: once the page is made, it is this
 *  exercise's page that is marked `starter`, and no other of its movement. */
export const FREE_EXERCISE: Readonly<Record<string, string>> = {
  // 54u, 2026-12-28.
  burpee: "bar_facing_burpee",
  "bent-over-row": "one_arm_kettlebell_row",
  "seated-row": "seated_cable_row",
};
