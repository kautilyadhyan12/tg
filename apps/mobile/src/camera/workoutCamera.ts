import type { SetNumbers } from "@app/movement";
import { cameraSummarySchema, type CameraSummary, type EngineSetSummary, type SetQualityNumbers, type WorkoutRun } from "@app/shared";
import type { CameraEnd } from "../library/workoutRun";

// The camera in a workout (ROADMAP Stage 5 64b-ii): what a set keeps of the camera's judgement, in the save's own shape
// (spec Part 2 §13.5, "As built in 64b-i"). Pure.

/** The movement engine's set summary (§2.4) as a workout keeps it: the camera's own facts less the set's own fields, checked
 *  whole by the save's schema, with each rep's numbers for the form report (`numbers`; 65i-b). THE WORST THING HERE: a
 *  finished workout the server refuses, and so lost. Numbers the save would refuse are left out, and the set keeps its score;
 *  a summary it would refuse is no judgement at all, and the set has no form score. Null for an exercise with no form rules. */
export function cameraSummaryOf(s: EngineSetSummary | null, numbers: SetNumbers | null): CameraSummary | null {
  if (s === null) return null;
  const quality: SetQualityNumbers | null = numbers;
  const own = {
    definitionVersion: s.definitionVersion,
    repScores: s.repScores,
    faultCounts: s.faultCounts,
    watchedMs: s.watchedMs ?? 0,
    tempoMsAvg: s.tempoMsAvg,
    romStats: s.romStats,
    view: s.view,
  };
  const whole = quality === null ? null : cameraSummarySchema.safeParse({ ...own, quality });
  if (whole?.success === true) return whole.data;
  const kept = cameraSummarySchema.safeParse(own);
  return kept.success ? kept.data : null;
}

/** Whether the set the camera is about to count is the first of its exercise the camera counts in this workout, where the
 *  coach says the exercise's how-to (54a): no set of that exercise done before it was the camera's. A member who counted
 *  the first set by hand and turns the camera on for the second hears it then (round one, L2). */
export function firstCameraSet(run: WorkoutRun, exercise: string): boolean {
  return !run.done.some((d) => d.exercise === exercise && d.counted === "camera");
}

/** Whether the coach says where the phone goes (53l) and the exercise's how-to as this camera set's counter starts: on its first camera set in the workout,
 *  and never in a set the app was closed in (53g), which is under way whatever its count says (a hold's count is always 0;
 *  a set begun by hand has one before the camera counts anything). */
export function sayHowTo(run: WorkoutRun, exercise: string): boolean {
  return firstCameraSet(run, exercise) && run.cam?.again !== true;
}

/** What `LiveSet.end` says of a set, as the workout takes it: the camera's count in all, a hold's time (its summary's, where
 *  it has one; the workout keeps the most the camera said), and its judgement. */
export function cameraEndOf(end: { readonly reps: number; readonly summary: EngineSetSummary | null; readonly numbers: SetNumbers | null }): CameraEnd {
  return { reps: end.reps, heldMs: end.summary?.holdMs ?? 0, summary: cameraSummaryOf(end.summary, end.numbers) };
}
