import { setFormScore, type SavedSet, type WorkoutRun } from "@app/shared";
import { setOf } from "../../library/workoutRun";
import type { Units } from "../../library/records";
import { setLine } from "./words";

// The camera's words in a workout (ROADMAP Stage 5 64b-ii; Kd's own words for the question, 2026-11-28). Pure.

/** Under it, where the camera counts another exercise of this workout: the answer holds for them all (53j; Kd, 2026-12-17). */
export const ASK_ONCE = "Your choice is kept for this whole workout.";
/** What the camera does for this exercise (Kd's words, 2026-12-17): the form check said first where it gives a form score, and never
 *  where it only counts; it gives every one feedback, a rep's reason ("Go lower to count.") where it checks no mistake. */
export const ASK_LINE = "Your camera checks your form, counts your reps and gives feedback.";
export const ASK_COUNT_LINE = "Your camera counts your reps and gives feedback.";
/** A hold's, in the same words: the camera times a hold, it never counts it. */
export const ASK_HOLD_LINE = "Your camera times your hold and gives feedback.";
export const ASK_HOLD_FORM_LINE = "Your camera checks your form, times your hold and gives feedback.";
export const START_WITH_CAMERA = "Start with camera";
export const COUNT_MANUALLY = "Count manually";
export const OPEN_SETTINGS = "Open settings";
/** The rest after a camera set, where the next set is the camera's too. */
export const RESUMES_WORDS = "The camera starts again when the rest ends.";
/** The same where no set of this workout was the camera's yet (Start with camera pressed on an exercise it did not count). */
export const STARTS_WORDS = "The camera starts when the rest ends.";
/** The same where the next set is followed with the clip, as the one before it was (`complete` in workoutRun.ts). */
export const FOLLOWS_WORDS = "Follow along starts again when the rest ends.";
/** The button that opens the rest's box. */
export const REST_BOX_WORDS = "Rest, reps, pause";
export const REST_BOX_HOLD_WORDS = "Rest, pause";

/** What the question says the camera does for the exercise it heads (Kd, 2026-12-17: "the headline shoud simplyy be the exercoise
 *  name not live form check"): the form check only where the camera gives the exercise a form score (`coaches`). */
export function askLine(measuredIn: "reps" | "time", judged: boolean): string {
  if (measuredIn === "time") return judged ? ASK_HOLD_FORM_LINE : ASK_HOLD_LINE;
  return judged ? ASK_LINE : ASK_COUNT_LINE;
}

/** The number of the set just done, within its exercise. */
export function lastSetNumber(r: WorkoutRun): number {
  const last = r.done[r.done.length - 1];
  if (last === undefined) return 1;
  let n = 0;
  for (let i = r.done.length - 1; i >= 0 && r.done[i]?.exercise === last.exercise; i--) n += 1;
  return n;
}

/** The set just done, where the camera counted it: the rest after it is the camera's (Kd's drawing, board 4). */
export function lastCameraSet(r: WorkoutRun): SavedSet | null {
  const last = r.done[r.done.length - 1];
  return r.phase === "rest" && last?.counted === "camera" ? last : null;
}

/** A rest whose next set the camera counts, or is followed with the clip: the phone stands, or is being stood, where it is read from a
 *  distance (53q-ii). */
export const inRestBeforeCamera = (r: WorkoutRun): boolean => r.phase === "rest" && r.way === "camera";

/** What the rest after a camera set says of it: "SET 2 COMPLETE", the reps (or seconds held) kept, and its form score where
 *  the camera judged its reps; and what comes next, with its exercise's name where it is another. */
export function restWords(r: WorkoutRun, last: SavedSet, units: Units): { eyebrow: string; done: string; doneLabel: string; form: number | null; next: string; resumes: string | null } {
  const { exercise } = setOf(r);
  const line = setLine(r, units);
  return {
    eyebrow: `Set ${String(lastSetNumber(r))} complete`,
    done: String(last.done),
    doneLabel: last.measuredIn === "time" ? "Seconds" : "Reps",
    form: last.measuredIn === "reps" ? setFormScore(last.camera?.summary?.repScores ?? []) : null,
    next: exercise.exercise === last.exercise ? line : `${exercise.name} · ${line}`,
    resumes: r.way !== "camera" ? null : r.follow === true ? FOLLOWS_WORDS : r.done.some((s) => s.counted === "camera") ? RESUMES_WORDS : STARTS_WORDS,
  };
}
