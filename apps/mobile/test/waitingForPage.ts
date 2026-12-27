// The camera exercises whose Library page is not made yet (Kd, 2026-12-28, `rulings/2026-12-28-camera-and-page-jobs.md`; spec
// Part 2 §12.4). A camera job names each of its exercises here, by its camera file's id; the page job that makes its page,
// pictures and clip takes it off. `finishedExercise.test.ts` holds the list to what is on the disk: a camera file with no page
// is red unless it is named here, and one named here that has a page is red.
export const WAITING_FOR_PAGE: readonly string[] = [];

/** The exercise the camera counts on the free plan, for a movement brought since that day: the movement's file name, then the
 *  exercise's id, as the camera job's plan named it and Kd said go. It stays after the page is made: the page marks this
 *  exercise `starter`. */
export const FREE_EXERCISE: Readonly<Record<string, string>> = {};
