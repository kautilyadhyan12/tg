// The camera exercises whose Library page is not made yet (Kd, 2026-12-28, `rulings/2026-12-28-camera-and-page-jobs.md`; spec
// Part 2 §12.4). A camera job names each of its exercises here: by its camera file's id, or, for a hold, which has no camera
// file, by the `key` of its line in `CAMERA_EXERCISES`. The page job that makes its page, pictures and clip takes it off.
// `finishedExercise.test.ts` holds the list to what is on the disk: an exercise with no page is red unless it is named here, and
// one named here that has a page is red.
export const WAITING_FOR_PAGE: readonly string[] = [
  // The pulls from above (54o-ii).
  "lat_pulldown",
  "reverse_grip_lat_pulldown",
  "straight_arm_lat_pulldown",
  "cable_face_pull",
];
