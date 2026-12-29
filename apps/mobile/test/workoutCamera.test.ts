import { describe, expect, it } from "vitest";
import { MOVEMENT_ENGINE_VERSION, type SetNumbers } from "@app/movement";
import { setFormScore, WORKOUT_SAVE_LIMITS, workoutRunSchema, workoutSaveSchema, type CameraSummary, type EngineSetSummary, type RunExercise, type SavedSet, type WorkoutRun } from "@app/shared";
import { CAMERA_EXERCISES, cameraFor, coaches } from "../src/camera/cameraExercises";
import { cameraEndOf, cameraSummaryOf, firstCameraSet, sayHowTo } from "../src/camera/workoutCamera";
import { asking, cameraReached, cameraSetOf, endsAt, following, notBegun, press, proOnly, reopened, shownAt, startRun, toSave, tracking, type CameraEnd, type Press } from "../src/library/workoutRun";
import { askLine } from "../src/screens/workout/cameraWords";

// The camera in a workout (ROADMAP Stage 5 64b-ii; spec Part 2 §11.8 steps 3 to 6, §13.5): the workout's steps for a set the
// camera counts, as a table. Each row is a workout, presses at seconds from Start, and what it must then be.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a form score kept for a set no camera watched (a set counted by hand,
// by a timer, or followed with the clip), shown on their history and paid in XP as if the camera had judged it. That comes
// first, every way a set can be done without the camera, with the camera saying all the while that it counted.

const T0 = Date.parse("2026-11-28T10:00:00.000Z");
const ID = "22222222-2222-4222-8222-222222222222";
const L = WORKOUT_SAVE_LIMITS;

const sets = (n: number, target: number, rest: number | null = 60): RunExercise["sets"] => Array.from({ length: n }, () => ({ target, weightGrams: null, restSeconds: rest }));
/** The squat, which the camera counts and judges (its own camera file), three sets of 10 with a minute's rest. */
const squat: RunExercise = { exercise: "squat", name: "Squat", kind: "strength", measuredIn: "reps", barbell: false, sets: sets(3, 10), camera: true };
/** A hold the camera times (the workout's steps take any exercise as data). */
const hold: RunExercise = { exercise: "l_sit", name: "L-sit", kind: "core", measuredIn: "time", barbell: false, sets: sets(2, 20, 30), camera: true };
/** An exercise the camera does not count. */
const curl: RunExercise = { exercise: "barbell_curl", name: "Barbell Curl", kind: "strength", measuredIn: "reps", barbell: true, sets: sets(2, 8) };

/** A squat set's judgement as the engine makes it: a score for each rep, a mistake seen in two. */
const judged = (scores: number[]): CameraSummary => ({ definitionVersion: 3, repScores: scores, faultCounts: { knees_cave_in: 2 }, watchedMs: 30_000, tempoMsAvg: 2400, romStats: { depth: 92.5 }, view: "front" });
const end = (reps: number, summary: CameraSummary | null = judged(Array.from({ length: reps }, () => 80)), heldMs = 0): CameraEnd => ({ reps, heldMs, summary });

/** A message of the camera's about the set on the screen as it is sent, as the screen's own always is: `play` names that set. A
 *  message that names another set (one still on its way from the set before) carries that set's own name. */
const NOW = "the set on screen";

/** The camera saying its count at each of `at` seconds: 1, 2, … */
const counts = (from: number, n: number, every = 3, first = 1): [number, Press][] => Array.from({ length: n }, (_, i): [number, Press] => [from + i * every, { kind: "camera", of: NOW, reps: first + i, heldMs: 0 }]);

function play(exercises: RunExercise[], presses: [number, Press][], free = false): WorkoutRun {
  const start = startRun({ workoutId: ID, name: "Legs", now: T0, timeZone: "Asia/Kolkata", exercises });
  if (start === null) throw new Error("no run");
  return more(start, presses, free);
}

/** The same workout going on: more presses, at seconds from its Start. `free`: on the free plan as each is made. */
function more(from: WorkoutRun, presses: [number, Press][], free = false): WorkoutRun {
  let run = from;
  for (const [at, p] of presses) {
    const sent: Press = "of" in p && p.of === NOW ? { ...p, of: cameraSetOf(run) ?? "no camera set" } : p;
    const out = press(run, sent, T0 + at * 1000, free);
    if (out.kind === "gone") throw new Error("gone");
    run = out.run;
    // Every step is a workout the phone's file can hold.
    const kept = workoutRunSchema.safeParse(JSON.parse(JSON.stringify(run)));
    expect(kept.success, JSON.stringify(kept.error?.issues)).toBe(true);
  }
  return run;
}

/** The sets the workout keeps, as the server takes them: checked whole by the save's own schema. */
function saved(run: WorkoutRun): SavedSet[] {
  const ended = press(run, { kind: "end" }, T0 + 3_600_000);
  if (ended.kind === "gone") return [];
  const save = toSave(ended.run, "android", "phone 1.0.0");
  const checked = workoutSaveSchema.safeParse(save);
  expect(checked.success, JSON.stringify(checked.error?.issues)).toBe(true);
  return save?.sets ?? [];
}

const score = (s: SavedSet | undefined): number | null => setFormScore(s?.camera?.summary?.repScores ?? []);

describe("the worst thing first: a form score only for a set the camera counted", () => {
  // Every row: the camera says 10 reps all through, and its set's end says a whole judged set. None of it may be kept.
  const cameraAllAlong: [number, Press][] = [...counts(30, 10), [70, { kind: "cameraDone", of: NOW, end: end(10) }], [71, { kind: "leave", of: NOW, why: "chosen", end: end(10) }]];
  it.each<[string, RunExercise[], [number, Press][], SavedSet["counted"], number]>([
    ["Count manually, then the set by hand", [squat], [[5, { kind: "way", way: "hand" }], ...cameraAllAlong, [80, { kind: "count", by: 1 }], [81, { kind: "main" }]], "hand", 1],
    ["an exercise the camera does not count", [curl], [...cameraAllAlong, [90, { kind: "main" }]], "hand", 8],
    ["the camera's answer before the question is answered, then Count manually", [squat], [...counts(1, 3), [5, { kind: "cameraDone", of: NOW, end: end(3) }], [6, { kind: "way", way: "hand" }], [30, { kind: "main" }]], "hand", 10],
    ["Follow along after the camera had counted, the person's own count after it", [squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 4), [20, { kind: "follow" }], ...counts(25, 6, 3, 5), [60, { kind: "cameraDone", of: NOW, end: end(10) }], [61, { kind: "followed", done: 9 }]], "hand", 9],
    ["Follow along, then its own Count this set myself, then Set done", [squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 4), [20, { kind: "follow" }], [30, { kind: "handSet" }], ...counts(31, 5, 1, 5), [40, { kind: "leave", of: NOW, why: "chosen", end: end(9) }], [45, { kind: "main" }]], "hand", 10],
    ["a hold followed with the clip is the timer's", [hold], [[2, { kind: "way", way: "camera" }], [5, { kind: "camera", of: NOW, reps: 0, heldMs: 4000 }], [10, { kind: "follow" }], [32, { kind: "followed", done: 20 }]], "timer", 20],
    ["a hold, Count manually, the timer to its end", [hold], [[1, { kind: "way", way: "hand" }], [5, { kind: "camera", of: NOW, reps: 0, heldMs: 30_000 }], [12, { kind: "tick" }], [33, { kind: "tick" }]], "timer", 20],
  ])("%s: no camera facts, no form score", (_, exercises, presses, counted, done) => {
    const first = saved(play(exercises, presses))[0];
    expect(first?.counted).toBe(counted);
    expect(first?.done).toBe(done);
    expect(first?.camera).toBeUndefined();
    expect(score(first)).toBeNull();
  });

  it("the camera's facts are on a camera set alone, set by set: the camera's, then an exercise it does not count", () => {
    const run = play(
      [{ ...squat, sets: sets(1, 10, 0) }, { ...curl, sets: sets(1, 5, 0) }],
      [[2, { kind: "way", way: "camera" }], ...counts(5, 10), [40, { kind: "cameraDone", of: NOW, end: end(10) }], ...counts(42, 5), [50, { kind: "main" }]],
    );
    expect(run.phase).toBe("done");
    const [a, b] = saved(run);
    expect([a?.counted, b?.counted]).toEqual(["camera", "hand"]);
    expect(score(a)).toBe(80);
    expect(b?.camera).toBeUndefined();
  });
});

// 53g (the camera hunt's A1): the app closed by the phone in a camera set and opened again. The counter that judged the set's
// first part is gone; a new one counts from 1. THE WORST THING HERE: a form score kept for reps no camera judged (the new
// counter's score covers only the later reps), or the new counter's first reps lost to the old one's count.
describe("the app closed in a camera set, and opened again", () => {
  /** What the store does as it reads the workout back from its file. */
  const closed = (run: WorkoutRun): WorkoutRun => {
    const back = reopened(run);
    expect(workoutRunSchema.safeParse(JSON.parse(JSON.stringify(back))).success).toBe(true);
    return back;
  };
  const camera: [number, Press] = [2, { kind: "way", way: "camera" }];
  const threeReps = play([squat], [camera, ...counts(5, 3)]);

  it("the worst thing first: 3 reps, closed and opened, 3 more, ended with a judgement of 3: the set keeps 6 and no form score", () => {
    expect(threeReps.count).toBe(3);
    const run = more(closed(threeReps), [...counts(20, 3), [40, { kind: "cameraDone", of: NOW, end: end(3, judged([80, 80, 80])) }]]);
    const kept = saved(run)[0];
    expect(kept?.done).toBe(6);
    expect(kept?.counted).toBe("camera");
    expect(kept?.camera?.done).toBe(6);
    expect(kept?.camera?.summary).toBeNull();
    expect(score(kept)).toBeNull();
  });

  it.each<[string, () => WorkoutRun, number]>([
    ["closed at none", () => more(closed(play([squat], [camera])), [...counts(10, 4), [30, { kind: "cameraDone", of: NOW, end: end(4) }]]), 4],
    ["closed at 3", () => more(closed(threeReps), [...counts(20, 2), [30, { kind: "cameraDone", of: NOW, end: end(2) }]]), 5],
    ["closed twice: 3, 2 more, closed, 2 more", () => more(closed(more(closed(threeReps), counts(20, 2))), [...counts(40, 2), [50, { kind: "cameraDone", of: NOW, end: end(2) }]]), 7],
  ])("%s: the count goes on from the kept number, with no form score", (_, made, done) => {
    const kept = saved(made())[0];
    expect([kept?.done, kept?.counted, kept?.camera?.done]).toEqual([done, "camera", done]);
    expect(kept?.camera?.summary).toBeNull();
  });

  it("the next rep the new counter sees is the next on the screen: 4", () => {
    expect(more(closed(threeReps), counts(20, 1)).count).toBe(4);
  });

  it("closed while paused: the new counter's reps are not taken until Resume, as before", () => {
    const paused = closed(more(threeReps, [[15, { kind: "pause" }]]));
    const still = more(paused, counts(20, 2));
    expect(still.count).toBe(3);
    const resumed = more(still, [[30, { kind: "resume" }], [33, { kind: "camera", of: NOW, reps: 3, heldMs: 0 }]]);
    expect(resumed.count).toBe(4);
  });

  it("a hold: held 5 s, closed, 3 s more: 8 s", () => {
    const held = play([hold], [camera, [8, { kind: "camera", of: NOW, reps: 0, heldMs: 5000 }]]);
    const run = more(closed(held), [1000, 2000, 3000].map((ms, i): [number, Press] => [20 + i, { kind: "camera", of: NOW, reps: 0, heldMs: ms }]));
    expect(run.cam?.heldMs).toBe(8000);
    const kept = saved(more(run, [[30, { kind: "cameraDone", of: NOW, end: end(0, null, 3000) }]]))[0];
    expect([kept?.done, kept?.counted]).toEqual([8, "camera"]);
  });

  it("Reset set after it: the set is whole again, and keeps its judgement", () => {
    const reset = more(closed(threeReps), [[20, { kind: "reset" }]]);
    expect(reset.cam?.again).toBeUndefined();
    const kept = saved(more(reset, [...counts(25, 10), [60, { kind: "cameraDone", of: NOW, end: end(10) }]]))[0];
    expect(kept?.done).toBe(10);
    expect(score(kept)).toBe(80);
  });

  it("Count this set myself after it: left by choice, still no form score", () => {
    const run = more(closed(threeReps), [...counts(20, 2), [30, { kind: "leave", of: NOW, why: "chosen", end: end(2) }], [40, { kind: "main" }]]);
    const kept = saved(run)[0];
    expect([kept?.done, kept?.counted, kept?.camera?.left]).toEqual([5, "camera", "chosen"]);
    expect(kept?.camera?.summary).toBeNull();
  });

  it("it is the same set: its name, its count, its time held and its place stay", () => {
    const back = reopened(threeReps);
    expect(cameraSetOf(back)).toBe(cameraSetOf(threeReps));
    expect([back.count, back.cam?.done, back.cam?.heldMs, back.cam?.left, back.cam?.at, back.ex, back.set]).toEqual([3, 3, 0, null, threeReps.cam?.at, 0, 0]);
    expect([back.cam?.seenReps, back.cam?.seenHeldMs, back.cam?.again]).toEqual([0, 0, true]);
  });

  // Round one, L1: the set's count could not tell (a hold's is always 0; a set begun by hand has one before the camera starts).
  it.each<[string, () => WorkoutRun, boolean]>([
    ["the exercise's first camera set, just begun", () => play([squat], [camera]), true],
    ["closed at 3 reps", () => closed(threeReps), false],
    ["closed just after it began, at none", () => closed(play([squat], [camera])), false],
    ["a hold closed at 5 s (its count is 0)", () => closed(play([hold], [camera, [8, { kind: "camera", of: NOW, reps: 0, heldMs: 5000 }]])), false],
    ["closed with 3 reps put in by hand, none by the camera", () => closed(play([squat], [camera, [3, { kind: "count", by: 1 }], [4, { kind: "count", by: 1 }], [5, { kind: "count", by: 1 }]])), false],
    ["2 reps counted by hand, then Start with camera", () => play([squat], [[2, { kind: "way", way: "hand" }], [3, { kind: "count", by: 1 }], [4, { kind: "count", by: 1 }], [5, { kind: "way", way: "camera" }]]), true],
    ["Reset set after it was closed", () => more(closed(threeReps), [[20, { kind: "reset" }]]), true],
    ["the exercise's second camera set", () => play([squat], [camera, [40, { kind: "cameraDone", of: NOW, end: end(10) }], [101, { kind: "tick" }]]), false],
  ])("the how-to: %s", (_, made, says) => {
    const run = made();
    expect(run.cam).toBeDefined();
    expect(sayHowTo(run, run.exercises[run.ex]?.exercise ?? "none")).toBe(says);
  });

  it("a workout with no camera set comes back the very same", () => {
    const byHand = play([curl], [[5, { kind: "count", by: 1 }]]);
    expect(reopened(byHand)).toBe(byHand);
  });
});

// 54a, round one's L2: the coach says an exercise's how-to on the first set of it the camera counts in the workout.
describe("the first set of an exercise the camera counts, where its how-to is said", () => {
  const two = { ...squat, sets: sets(2, 10, 0) };
  it("at the workout's first set: yes", () => {
    expect(firstCameraSet(play([two], []), "squat")).toBe(true);
  });

  it("its first set counted by hand, the camera turned on for the second: yes, the how-to comes then", () => {
    const run = play([two], [[5, { kind: "way", way: "hand" }], [40, { kind: "main" }]]);
    expect(run.done.map((d) => d.counted)).toEqual(["hand"]);
    expect(firstCameraSet(run, "squat")).toBe(true);
  });

  it("its first set counted by the camera: no, it was said then; another exercise's first: yes", () => {
    const run = play([two], [[2, { kind: "way", way: "camera" }], ...counts(5, 10), [40, { kind: "cameraDone", of: NOW, end: end(10) }]]);
    expect(run.done.map((d) => d.counted)).toEqual(["camera"]);
    expect(firstCameraSet(run, "squat")).toBe(false);
    expect(firstCameraSet(run, "kettlebell_goblet_squat")).toBe(true);
  });
});

describe("the question, as each exercise the camera counts starts", () => {
  it.each<[string, RunExercise[], [number, Press][], boolean, string | undefined]>([
    ["asked at the first set", [squat], [], true, undefined],
    ["not asked for an exercise the camera does not count", [curl], [], false, undefined],
    ["Start with camera", [squat], [[3, { kind: "way", way: "camera" }]], false, "camera"],
    ["Count manually", [squat], [[3, { kind: "way", way: "hand" }]], false, "hand"],
    ["not asked again at the next exercise the camera counts (53j)", [{ ...squat, sets: sets(1, 10, 0) }, squat], [[3, { kind: "way", way: "hand" }], [20, { kind: "main" }]], false, "hand"],
    ["not asked again for the same exercise's next set", [squat], [[3, { kind: "way", way: "hand" }], [20, { kind: "main" }], [81, { kind: "tick" }]], false, "hand"],
    ["Skip exercise answers nothing: the next one asks for itself", [squat, { ...squat, exercise: "kettlebell_goblet_squat" }], [[3, { kind: "skipExercise" }]], true, undefined],
  ])("%s", (_, exercises, presses, asks, way) => {
    const run = play(exercises, presses);
    expect(asking(run)).toBe(asks);
    expect(run.way).toBe(way);
  });

  // Kd's click-through of 63e: back from the first question, nothing picked, left a workout in progress. Leaving the first
  // question before anything was done undoes the start (`notBegun`); leaving any later one puts the workout away.
  it.each<[string, RunExercise[], [number, Press][], boolean]>([
    ["the first question, nothing picked: not begun", [squat], [], true],
    ["the first question while time goes by: still not begun", [squat], [[40, { kind: "tick" }], [41, { kind: "count", by: 1 }]], true],
    ["a hold's first question, in its get-ready: not begun", [hold], [], true],
    ["Count manually: begun", [squat], [[3, { kind: "way", way: "hand" }]], false],
    ["Start with camera: begun", [squat], [[3, { kind: "way", way: "camera" }]], false],
    ["no question (the camera does not count it): begun at its first set", [curl], [], false],
    ["the next exercise's question, a set done: begun", [{ ...squat, sets: sets(1, 10, 0) }, squat], [[3, { kind: "way", way: "hand" }], [20, { kind: "main" }]], false],
    ["Skip exercise from the first question: the next one's question is not the start", [squat, { ...squat, exercise: "kettlebell_goblet_squat" }], [[3, { kind: "skipExercise" }]], false],
  ])("%s", (_, exercises, presses, fresh) => {
    expect(notBegun(play(exercises, presses))).toBe(fresh);
  });

  it("while it asks, the set waits: a hold's get-ready does not run out, nothing is counted, and the set's time starts at the answer", () => {
    const waiting = play([hold], [[30, { kind: "tick" }], [31, { kind: "count", by: 1 }], [32, { kind: "main" }], [33, { kind: "target", by: 1 }]]);
    expect([waiting.phase, waiting.done.length, asking(waiting), endsAt(waiting)]).toEqual(["ready", 0, true, null]);
    expect(waiting.exercises[0]?.sets[0]?.target).toBe(20);
    const byHand = play([squat], [[40, { kind: "way", way: "hand" }], [55, { kind: "main" }]]);
    expect(byHand.done[0]?.durationMs).toBe(15_000);
  });
});

describe("a set the camera counts", () => {
  it("ends at its target only with what the camera judged: the screen sends it, the workout keeps it, and its rest starts", () => {
    const counting = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 10)]);
    expect([tracking(counting), cameraReached(counting), counting.phase, counting.count, counting.cam?.done]).toEqual([true, true, "set", 10, 10]);
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 10), [33, { kind: "cameraDone", of: NOW, end: end(10, judged([90, 80, 70, 100, 90, 80, 70, 100, 90, 80])) }]]);
    expect([run.phase, run.set, run.cam, tracking(run)]).toEqual(["rest", 1, undefined, false]);
    const set = run.done[0];
    expect(set).toMatchObject({ counted: "camera", done: 10, durationMs: 31_000, camera: { done: 10, left: null, engineVersion: MOVEMENT_ENGINE_VERSION } });
    expect(score(set)).toBe(85);
  });

  it("the rest over, the next set is the camera's again, with nothing asked and a judgement of its own", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 10), [33, { kind: "cameraDone", of: NOW, end: end(10) }], [94, { kind: "tick" }]]);
    expect([run.phase, run.set, asking(run), tracking(run), run.count, run.cam?.done, run.cam?.summary]).toEqual(["set", 1, false, true, 0, 0, null]);
  });

  it.each<[string, [number, Press][], number, number]>([
    ["the person's own + adds to the set, never to the camera's count", [...counts(5, 4), [20, { kind: "count", by: 1 }], [21, { kind: "count", by: 1 }]], 6, 4],
    ["a − takes one off the set; never below none", [...counts(5, 1), [9, { kind: "count", by: -1 }], [10, { kind: "count", by: -1 }]], 0, 1],
    ["while paused nothing the camera counts is the set's", [...counts(5, 2), [12, { kind: "pause" }], ...counts(13, 3, 1, 3), [20, { kind: "resume" }], [22, { kind: "camera", of: NOW, reps: 6, heldMs: 0 }]], 3, 3],
    ["a count that goes back takes nothing", [[5, { kind: "camera", of: NOW, reps: 4, heldMs: 0 }], [6, { kind: "camera", of: NOW, reps: 2, heldMs: 0 }]], 4, 4],
    ["a broken count takes nothing", [[5, { kind: "camera", of: NOW, reps: Number.NaN, heldMs: 0 }], [6, { kind: "camera", of: NOW, reps: -3, heldMs: 0 }], [7, { kind: "camera", of: NOW, reps: 1e9, heldMs: 0 }]], L.repsMost, L.repsMost],
    ["Reset set: from none again, and the camera's own count with it", [...counts(5, 4), [20, { kind: "reset" }], [25, { kind: "camera", of: NOW, reps: 2, heldMs: 0 }]], 2, 2],
  ])("%s", (_, presses, count, cameraDone) => {
    const run = play([{ ...squat, sets: sets(1, L.repsMost) }], [[2, { kind: "way", way: "camera" }], ...presses]);
    expect([run.count, run.cam?.done]).toEqual([count, cameraDone]);
  });

  it("a lower target the count reaches waits for the camera's judgement; the screen then ends the set with it", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 6), ...Array.from({ length: 4 }, (_, i): [number, Press] => [30 + i, { kind: "target", by: -1 }])]);
    expect([run.phase, cameraReached(run), run.exercises[0]?.sets[0]?.target]).toEqual(["set", true, 6]);
  });

  it("Set done (in its box) before the target keeps what was counted, never the target", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 3), [20, { kind: "main" }], [21, { kind: "cameraDone", of: NOW, end: end(3) }]]);
    expect(run.done[0]).toMatchObject({ counted: "camera", done: 3, target: 10, camera: { done: 3 } });
  });

  it("the camera's last rep, judged only as the set ends, is the set's", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 3), [20, { kind: "cameraDone", of: NOW, end: end(4) }]]);
    expect(run.done[0]).toMatchObject({ done: 4, camera: { done: 4 } });
  });

  it.each<[string, (summary: CameraSummary) => CameraSummary | null, number, number | null]>([
    ["a score for each rep: kept", (s) => s, 10, 80],
    ["more scores than reps the camera counted: none kept, never a score the save refuses", (s) => ({ ...s, repScores: [...s.repScores, 100] }), 10, null],
    ["an exercise with no form rules: counted by the camera, with no form score", () => null, 10, null],
  ])("%s", (_, change, reps, want) => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, reps), [40, { kind: "cameraDone", of: NOW, end: end(reps, change(judged(Array.from({ length: reps }, () => 80)))) }]]);
    const set = saved(run)[0];
    expect(set?.counted).toBe("camera");
    expect(score(set)).toBe(want);
  });

  it("past the rep scores a workout may send, a set keeps no judgement rather than a save the server refuses", () => {
    // Ten sets of 1,000 reps: 10,000 scores, every one a save takes; then one set more.
    const big: RunExercise = { ...squat, sets: Array.from({ length: 10 }, () => ({ target: 1000, weightGrams: null, restSeconds: null })) };
    const presses: [number, Press][] = [[1, { kind: "way", way: "camera" }]];
    for (let i = 0; i < 10; i++) presses.push([2 + i * 2, { kind: "camera", of: NOW, reps: 1000, heldMs: 0 }], [3 + i * 2, { kind: "cameraDone", of: NOW, end: end(1000) }]);
    presses.push([30, { kind: "way", way: "camera" }], [31, { kind: "camera", of: NOW, reps: 1000, heldMs: 0 }], [32, { kind: "cameraDone", of: NOW, end: end(1000) }]);
    const all = saved(play([big, { ...squat, sets: sets(1, 1000, null) }], presses));
    expect(all.map((s) => s.counted)).toEqual(Array.from({ length: 11 }, () => "camera"));
    expect(all.map((s) => s.camera?.summary === null)).toEqual([...Array.from({ length: 10 }, () => false), true]);
  });
});

describe("what the camera says is one set's alone (round one, H1)", () => {
  // THE WORST THING AGAIN: with no rest between two sets, the next set is the camera's at once. An end, a leave or a count of
  // the set just ended, still on its way, must not become the next set's: it would save a set no camera watched, with the
  // set before's reps and form score.
  const after = (run: WorkoutRun, p: Press, at: number): WorkoutRun => {
    const out = press(run, p, T0 + at * 1000);
    if (out.kind === "gone") throw new Error("gone");
    return out.run;
  };
  it.each<[string, number | null]>([
    ["no rest (0)", 0],
    ["no rest set", null],
    ["a minute's rest", 60],
  ])("%s: an end, a leave and a count of the set just ended change nothing", (_, rest) => {
    const two: RunExercise = { ...squat, sets: sets(2, 3, rest) };
    const first: [number, Press][] = [[2, { kind: "way", way: "camera" }], ...counts(5, 3)];
    const of = cameraSetOf(play([two], first)) ?? "";
    const ended = play([two], [...first, [12, { kind: "cameraDone", of: NOW, end: end(3) }]]);
    const untouched = after(ended, { kind: "tick" }, 12.05);
    for (const late of [
      { kind: "cameraDone", of, end: end(3) },
      { kind: "leave", of, why: "chosen", end: end(3) },
      { kind: "leave", of, why: "camera_stopped", end: end(3) },
      { kind: "camera", of, reps: 3, heldMs: 0 },
    ] satisfies Press[]) {
      expect(after(ended, late, 12.05)).toEqual(untouched);
    }
    expect([untouched.done.length, untouched.count, untouched.cam?.done ?? 0, untouched.cam?.summary ?? null]).toEqual([1, 0, 0, null]);
    // The whole workout as saved: set 2 is its own, never set 1's again.
    const all = saved(after(after(ended, { kind: "cameraDone", of, end: end(3) }, 12.05), { kind: "tick" }, 13));
    expect(all).toHaveLength(1);
  });

  it("a count from before Reset set is not the set's after it", () => {
    const counted: [number, Press][] = [[2, { kind: "way", way: "camera" }], ...counts(5, 4)];
    const of = cameraSetOf(play([squat], counted)) ?? "";
    const run = play([squat], [...counted, [20, { kind: "reset" }], [21, { kind: "camera", of, reps: 5, heldMs: 0 }], [22, { kind: "cameraDone", of, end: end(5) }]]);
    expect([run.phase, run.count, run.cam?.done, run.done.length]).toEqual(["set", 0, 0, 0]);
  });

  it("a message naming no set, or a set that never was, is nobody's", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], [5, { kind: "camera", of: "", reps: 9, heldMs: 0 }], [6, { kind: "cameraDone", of: "7/123", end: end(9) }]]);
    expect([run.phase, run.count, run.done.length]).toEqual(["set", 0, 0]);
  });
});

describe("ended while paused, the workout stays paused (round one, L2)", () => {
  it("a camera set ended by its box's Set done while paused: its rest waits, paused", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 3), [15, { kind: "pause" }], [40, { kind: "cameraDone", of: NOW, end: end(3) }], [70, { kind: "tick" }]]);
    expect([run.phase, run.paused, run.done[0]?.done, run.done[0]?.durationMs]).toEqual(["rest", true, 3, 13_000]);
  });
  it("a target lowered to the count while paused: the same", () => {
    const run = play([{ ...squat, sets: sets(2, 4) }], [[2, { kind: "way", way: "camera" }], ...counts(5, 3), [15, { kind: "pause" }], [16, { kind: "target", by: -1 }]]);
    expect([run.phase, run.paused, cameraReached(run)]).toEqual(["set", true, true]);
  });
  it("a set followed, ended while paused: the same", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], [10, { kind: "follow" }], [30, { kind: "pause" }], [50, { kind: "followed", done: 6 }]]);
    expect([run.phase, run.paused, run.done[0]?.counted, run.done[0]?.done]).toEqual(["rest", true, "hand", 6]);
  });
});

describe("leaving the camera in a set", () => {
  it.each<["chosen" | "camera_stopped"]>([["chosen"], ["camera_stopped"]])("%s: the rest by hand, kept as the camera's set with what it had judged", (why) => {
    const left = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 4), [20, { kind: "leave", of: NOW, why, end: end(5, judged([90, 80, 70, 60, 50])) }], ...counts(21, 3, 1, 6)]);
    expect([tracking(left), left.count, left.cam?.done, left.cam?.left]).toEqual([false, 5, 5, why]);
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 4), [20, { kind: "leave", of: NOW, why, end: end(5, judged([90, 80, 70, 60, 50])) }], [25, { kind: "count", by: 1 }], [30, { kind: "main" }]]);
    const set = saved(run)[0];
    expect(set).toMatchObject({ counted: "camera", done: 6, camera: { done: 5, left: why } });
    expect(score(set)).toBe(70);
    // The next set is the camera's again.
    expect([run.phase, run.way]).toEqual(["rest", "camera"]);
  });

  it("a hold left goes on as the workout's own timer, from the time the camera saw it held", () => {
    const run = play([hold], [[2, { kind: "way", way: "camera" }], [10, { kind: "camera", of: NOW, reps: 0, heldMs: 8000 }], [30, { kind: "leave", of: NOW, why: "chosen", end: end(0, null, 8000) }], [41, { kind: "tick" }], [43, { kind: "tick" }]]);
    const set = saved(run)[0];
    expect(set).toMatchObject({ counted: "camera", measuredIn: "time", done: 20, camera: { done: 8, left: "chosen", summary: null } });
  });

  it("Start with camera on a set counted by hand: the reps already counted are kept, the camera counts on from them", () => {
    const run = play([squat], [[2, { kind: "way", way: "hand" }], [5, { kind: "count", by: 1 }], [6, { kind: "count", by: 1 }], [8, { kind: "way", way: "camera" }], ...counts(10, 8)]);
    expect([run.way, tracking(run), run.count, run.cam?.done, cameraReached(run)]).toEqual(["camera", true, 10, 8, true]);
  });

  it("a set already left to the person is not taken back by the camera", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], [10, { kind: "leave", of: NOW, why: "camera_stopped", end: end(0, null) }], [12, { kind: "way", way: "camera" }]]);
    expect([tracking(run), run.cam?.left]).toEqual([false, "camera_stopped"]);
  });

  it("a set followed: the same exercise's next sets are followed too, the camera still off, until it is turned on again", () => {
    const followed: [number, Press][] = [[2, { kind: "way", way: "camera" }], [20, { kind: "follow" }], [50, { kind: "followed", done: 9 }]];
    const resting = play([squat], followed);
    expect([resting.phase, following(resting), tracking(resting), resting.cam]).toEqual(["rest", false, false, undefined]);
    // The rest over: set 2 is followed, with no camera.
    const next = play([squat], [...followed, [111, { kind: "tick" }], ...counts(112, 3)]);
    expect([next.phase, next.set, following(next), tracking(next), next.cam, next.count]).toEqual(["set", 1, true, false, undefined, 0]);
    expect(saved(play([squat], [...followed, [111, { kind: "tick" }], [140, { kind: "followed", done: 8 }]])).map((x) => [x.counted, x.done, x.camera])).toEqual([["hand", 9, undefined], ["hand", 8, undefined]]);
    // Camera off, tap to turn on: that set and the ones after it are the camera's.
    const back = play([squat], [...followed, [111, { kind: "tick" }], [115, { kind: "way", way: "camera" }], ...counts(120, 10), [160, { kind: "cameraDone", of: NOW, end: end(10) }], [221, { kind: "tick" }]]);
    expect([back.set, tracking(back), following(back)]).toEqual([2, true, false]);
    // The next exercise is the camera's, as chosen for the workout (53j): Follow along is the one exercise's.
    const other = play([{ ...squat, sets: sets(1, 10, 0) }, squat], followed);
    expect([asking(other), other.way, other.follow, tracking(other)]).toEqual([false, "camera", undefined, true]);
  });
  it("Follow along's own Count this set myself is for that set: by hand on the workout's screen, the next set followed again", () => {
    const own: [number, Press][] = [[2, { kind: "way", way: "camera" }], [20, { kind: "follow" }], [30, { kind: "handSet" }]];
    const hand = play([squat], own);
    expect([following(hand), tracking(hand), hand.cam, hand.phaseAt]).toEqual([false, false, undefined, 30_000]);
    const next = play([squat], [...own, [40, { kind: "count", by: 1 }], [45, { kind: "main" }], [106, { kind: "tick" }]]);
    expect([next.set, following(next), tracking(next), next.done[0]?.counted, next.done[0]?.done]).toEqual([1, true, false, "hand", 1]);
  });

  it("Follow along, then back to the camera: the set starts again, the camera's", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 4), [20, { kind: "follow" }], [30, { kind: "way", way: "camera" }]]);
    expect([following(run), tracking(run), run.count, run.cam?.done, run.phaseAt]).toEqual([false, true, 0, 0, 30_000]);
  });
});

// 53j, Kd 2026-12-17: "if user sets manual count or camera count after a exercise ends for the next exercies i think it should not
// ask again ... what the user choosed at start that should continue"; a new workout asks again.
describe("the choice is kept for the whole workout", () => {
  const one = (e: RunExercise, rest: number | null = 0): RunExercise => ({ ...e, sets: sets(1, e.measuredIn === "time" ? 20 : 10, rest) });
  const jump: RunExercise = { ...squat, exercise: "squat_jump", name: "Squat Jump" };
  /** On the free plan: one of the 20 free exercises, and one that is not. */
  const starter: RunExercise = { ...one(squat), starter: true };
  const locked: RunExercise = { ...one(jump), starter: false };
  const way = (w: "camera" | "hand", more: object = {}): Press => ({ kind: "way", way: w, ...more });
  const cameraSet = (at: number): [number, Press] => [at, { kind: "cameraDone", of: NOW, end: end(10) }];
  const state = (r: WorkoutRun) => [r.ex, asking(r), r.way, tracking(r)];

  it("the worst thing first: Count manually, and the camera never comes on by itself in any exercise after it", () => {
    let run = play([one(squat), one(jump), one(hold), one(squat)], [[2, way("hand")]]);
    expect(state(run)).toEqual([0, false, "hand", false]);
    run = more(run, [[20, { kind: "main" }]]);
    expect(state(run)).toEqual([1, false, "hand", false]);
    run = more(run, [[40, { kind: "main" }]]);
    // A hold by hand with no rest before it gets ready first, as ever.
    expect([...state(run), run.phase]).toEqual([2, false, "hand", false, "ready"]);
    run = more(run, [[51, { kind: "tick" }], [72, { kind: "tick" }]]);
    expect(state(run)).toEqual([3, false, "hand", false]);
    expect(run.done.map((d) => d.counted)).toEqual(["hand", "hand", "timer"]);
  });

  it("Start with camera: the next exercises the camera counts start with it, unasked, after a rest or none", () => {
    const none = play([one(squat), one(jump)], [[2, way("camera")], cameraSet(20)]);
    expect(state(none)).toEqual([1, false, "camera", true]);
    const resting = play([one(squat, 60), one(jump)], [[2, way("camera")], cameraSet(20)]);
    expect([...state(resting), resting.phase]).toEqual([1, false, "camera", false, "rest"]);
    expect(state(more(resting, [[81, { kind: "tick" }]]))).toEqual([1, false, "camera", true]);
  });

  it("an exercise the camera does not count is by hand, with nothing of the camera, and the one after it is as chosen again", () => {
    let run = play([one(squat), one(curl), one(jump)], [[2, way("camera")], cameraSet(20)]);
    expect([...state(run), run.cam]).toEqual([1, false, undefined, false, undefined]);
    run = more(run, [[40, { kind: "main" }]]);
    expect(state(run)).toEqual([2, false, "camera", true]);
    expect(run.done[1]?.camera).toBeUndefined();
  });

  it("a workout whose first exercise the camera does not count asks at the first it does, and not before", () => {
    const run = play([one(curl), one(squat), one(jump)], []);
    expect([asking(run), run.way]).toEqual([false, undefined]);
    expect(state(more(run, [[10, { kind: "main" }]]))).toEqual([1, true, undefined, false]);
  });

  it("Skip exercise keeps the choice; skipped at the question, the next exercise asks", () => {
    expect(state(play([one(squat), one(jump)], [[2, way("camera")], [10, { kind: "skipExercise" }]]))).toEqual([1, false, "camera", true]);
    expect(state(play([one(squat), one(jump)], [[2, way("hand")], [10, { kind: "skipExercise" }]]))).toEqual([1, false, "hand", false]);
    expect(state(play([one(squat), one(jump)], [[2, { kind: "skipExercise" }]]))).toEqual([1, true, undefined, false]);
  });

  it("Start with camera pressed in a set by hand is the choice from then on", () => {
    expect(state(play([one(squat), one(jump)], [[2, way("hand")], [5, way("camera")], cameraSet(20)]))).toEqual([1, false, "camera", true]);
  });

  it("a new workout asks again", () => {
    const first = play([one(squat)], [[2, way("camera")], cameraSet(20)]);
    expect(first.phase).toBe("done");
    expect(state(play([one(squat)], []))).toEqual([0, true, undefined, false]);
  });

  it("the app closed and opened in the middle keeps it", () => {
    const run = play([one(squat, 60), one(jump)], [[2, way("camera")], cameraSet(20)]);
    const kept = workoutRunSchema.parse(JSON.parse(JSON.stringify(run)));
    expect(state(more(reopened(kept), [[81, { kind: "tick" }]]))).toEqual([1, false, "camera", true]);
    // A file kept before the choice was: the next exercise asks, as it did.
    const before = workoutRunSchema.parse(JSON.parse(JSON.stringify({ ...run, choice: undefined, way: undefined })));
    expect(state(more(before, [[81, { kind: "tick" }]]))).toEqual([1, true, undefined, false]);
  });

  it("the free plan: the camera counts the starters alone; the others are by hand and say why, and a starter after them is the camera's again", () => {
    let run = play([starter, locked, starter], [[2, way("camera")], cameraSet(20)], true);
    expect([...state(run), proOnly(run, true)]).toEqual([1, false, "hand", false, true]);
    run = more(run, [[40, { kind: "main" }]], true);
    expect([...state(run), proOnly(run, true)]).toEqual([2, false, "camera", true, false]);
  });

  it("the free plan, the first exercise not a starter: the camera wanted, then counted by hand, and the starter after it is the camera's", () => {
    const run = play([locked, starter], [[2, way("hand", { choice: "camera" })], [20, { kind: "main" }]], true);
    expect(state(run)).toEqual([1, false, "camera", true]);
    // Count manually at once is by hand for all, and nothing is said of KWAZO Pro.
    const hand = play([locked, starter], [[2, way("hand")], [20, { kind: "main" }]], true);
    expect([...state(hand), proOnly(hand, true)]).toEqual([1, false, "hand", false, false]);
  });

  it("with KWAZO Pro, or the plan not known, every exercise the camera counts is the camera's", () => {
    expect(state(play([starter, locked], [[2, way("camera")], cameraSet(20)]))).toEqual([1, false, "camera", true]);
    expect(state(play([starter, { ...locked, starter: undefined }], [[2, way("camera")], cameraSet(20)], true))).toEqual([1, false, "camera", true]);
  });

  // Round one's H1: the worst thing for the business, and H2, for the member: the plan is read as each exercise begins, never kept.
  it("the free plan after Follow along and the camera back on: an exercise that is not a starter is still by hand", () => {
    const run = play([starter, locked], [[2, way("camera")], [10, { kind: "follow" }], [20, way("camera")], cameraSet(40)], true);
    expect([...state(run), proOnly(run, true)]).toEqual([1, false, "hand", false, true]);
  });

  it("KWAZO Pro bought in the middle: the next exercise is the camera's, and nothing says the camera comes with it", () => {
    const run = play([starter, locked, locked], [[2, way("camera")], cameraSet(20)], true);
    expect([...state(run), proOnly(run, true), proOnly(run, false)]).toEqual([1, false, "hand", false, true, false]);
    expect(state(more(run, [[40, { kind: "main" }]], false))).toEqual([2, false, "camera", true]);
  });

  it("the plan heard only after the question was answered: free, the next exercise that is not a starter is by hand", () => {
    const run = more(play([starter, locked], [[2, way("camera")]], false), [cameraSet(20)], true);
    expect(state(run)).toEqual([1, false, "hand", false]);
  });

  it("the plan is read where a rest ends by itself too, and where the screen only shows the time", () => {
    const resting = play([{ ...starter, sets: sets(1, 10, 60) }, locked], [[2, way("camera")], cameraSet(20)], true);
    expect(state(more(resting, [[81, { kind: "tick" }]], true))).toEqual([1, false, "hand", false]);
    expect(state(shownAt(resting, T0 + 81_000, true))).toEqual([1, false, "hand", false]);
    // Bought in the rest: the exercise coming is the camera's.
    expect(state(more(resting, [[81, { kind: "tick" }]], false))).toEqual([1, false, "camera", true]);
  });

  // Round one's H3.
  it.each<[string, [number, Press][]]>([
    ["Follow along", [[2, way("camera")], [10, { kind: "follow" }]]],
    ["Follow along's own Count this set myself", [[2, way("camera")], [10, { kind: "follow" }], [15, { kind: "handSet" }]]],
    ["a set left to the person", [[2, way("camera")], [10, { kind: "leave", of: NOW, why: "chosen", end: end(0, null) }]]],
  ])("Skip exercise from %s: the next exercise starts with the camera, its own set and nothing of the one skipped", (_, presses) => {
    const run = play([squat, one(jump)], [...presses, [20, { kind: "skipExercise" }]]);
    expect([...state(run), following(run), run.follow, run.own, run.cam?.left]).toEqual([1, false, "camera", true, false, undefined, undefined, null]);
  });

  // Round one's H4: the camera is never turned on where the phone has not allowed it.
  it("the camera not allowed as its set begins: the workout asks again, as at its first question, and the answer holds from there", () => {
    const run = play([one(squat), one(jump), one(squat)], [[2, way("camera")], cameraSet(20)]);
    const asked = more(run, [[21, { kind: "askAgain" }]]);
    expect([...state(asked), asked.choice, asked.cam]).toEqual([1, true, undefined, false, undefined, undefined]);
    expect(state(more(asked, [[25, way("hand")], [40, { kind: "main" }]]))).toEqual([2, false, "hand", false]);
    expect(state(more(asked, [[25, way("camera")], cameraSet(50)]))).toEqual([2, false, "camera", true]);
  });

  it("not allowed in a set the camera has counted in already: its reps are kept, the set is the person's, and the next set asks", () => {
    const run = play([squat], [[2, way("camera")], ...counts(5, 3)]);
    const left = more(run, [[20, { kind: "askAgain" }]]);
    expect([left.count, left.cam?.left, asking(left)]).toEqual([3, "camera_stopped", false]);
    expect(asking(more(play([curl], []), [[5, { kind: "askAgain" }]]))).toBe(false);
  });
});

describe("a hold the camera times", () => {
  it("its time runs only while the camera sees it held, and it ends at its target with the camera's seconds", () => {
    const waiting = play([hold], [[2, { kind: "way", way: "camera" }], [60, { kind: "tick" }]]);
    expect([waiting.phase, endsAt(waiting), waiting.done.length]).toEqual(["set", null, 0]);
    const run = play([hold], [[2, { kind: "way", way: "camera" }], [15, { kind: "camera", of: NOW, reps: 0, heldMs: 12_000 }], [30, { kind: "camera", of: NOW, reps: 0, heldMs: 20_000 }]]);
    expect(cameraReached(run)).toBe(true);
    const done = play([hold], [[2, { kind: "way", way: "camera" }], [15, { kind: "camera", of: NOW, reps: 0, heldMs: 12_000 }], [30, { kind: "camera", of: NOW, reps: 0, heldMs: 20_000 }], [30, { kind: "cameraDone", of: NOW, end: end(0, null, 20_400) }]]);
    expect(saved(done)[0]).toMatchObject({ counted: "camera", done: 20, durationMs: 28_000, camera: { done: 20, summary: null } });
  });
});

describe("the engine's judgement in the save's shape", () => {
  const engine = (more: Partial<EngineSetSummary> = {}): EngineSetSummary => ({
    exercise: "squat", setIndex: 1, reps: 3, durationMs: 9000, tempoMsAvg: 2500, romStats: { depth: 95 }, view: "front", holdMs: null, calibration: null,
    mode: "engine", watchedMs: 8800, avgFormScore: 80, repScores: [70, 80, 90], faultCounts: { knees_cave_in: 1 }, engineVersion: MOVEMENT_ENGINE_VERSION, definitionVersion: 3, ...more,
  });
  /** Each counted rep's numbers beside it (65i-b; `SetRecord.quality`). */
  const numbers = (more: Partial<SetNumbers> = {}): SetNumbers => ({
    range: [70, 100, 100], tempo: [100, 80, 100], stability: [100, 100, 90], technique: [null, 100, 100], depth: [82, null, 99], back: [100, 88, null], at: [400, 3400, 6400], outMs: [1200, null, 1200], backMs: [900, null, null], steadyRule: "feet stay in place", short: { depth: 1 }, ...more,
  });
  const own = { definitionVersion: 3, repScores: [70, 80, 90], faultCounts: { knees_cave_in: 1 }, watchedMs: 8800, tempoMsAvg: 2500, romStats: { depth: 95 }, view: "front" };

  it("keeps the camera's own facts with each rep's numbers, and none of the set's own fields", () => {
    expect(cameraSummaryOf(engine(), numbers())).toEqual({ ...own, quality: numbers() });
    expect(cameraSummaryOf(engine(), null)).toEqual(own);
  });
  // THE WORST THING 65i-b COULD DO: a finished workout the server refuses, and so lost, for numbers nobody asked for. Each row
  // is numbers the save would refuse; the set keeps its score without them, and the whole workout is one the server takes.
  it.each<[string, Partial<SetNumbers>]>([
    ["a rep's way to its furthest point longer than any", { outMs: [1200, L.repPartMsMost + 1, 1200] }],
    ["a rep begun after the longest workout", { at: [400, 3400, L.lengthMostMs + 1] }],
    ["a list a rep short", { depth: [82, 100] }],
    ["how far each rep came back, a rep short (65k)", { back: [100, null] }],
    ["every list a rep more than the scores", { range: [1, 1, 1, 1], tempo: [1, 1, 1, 1], stability: null, technique: null, depth: [1, 1, 1, 1], back: [1, 1, 1, null], at: [1, 1, 1, 1], outMs: [1, 1, 1, 1], backMs: [1, 1, 1, 1] }],
    ["a number that is none", { range: [Number.NaN, 100, 100] }],
    ["a rep with no beginning", { at: [400, null as unknown as number, 6400] }],
    ["half a millisecond", { backMs: [900, 600.5, 900] }],
    ["below nothing", { at: [-1, 3400, 6400] }],
    ["over all of the best", { depth: [82, 101, 99] }],
    ["a rule named outside the movement's own", { steadyRule: "x;drop" }],
    ["more rules than a movement has", { short: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`rule ${String(i)}`, 1])) }],
  ])("%s: the numbers are left out, the score stays, and the workout is saved", (_, more) => {
    const summary = cameraSummaryOf(engine(), numbers(more));
    expect(summary).toEqual(own);
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 3), [40, { kind: "cameraDone", of: NOW, end: { reps: 3, heldMs: 0, summary } }]]);
    expect(score(saved(run)[0])).toBe(80);
  });
  it("a workout's camera sets carry their reps' numbers to the save, whole", () => {
    const run = play([squat], [[2, { kind: "way", way: "camera" }], ...counts(5, 3), [40, { kind: "cameraDone", of: NOW, end: cameraEndOf({ reps: 3, summary: engine(), numbers: numbers() }) }]]);
    expect(saved(run)[0]?.camera?.summary?.quality).toEqual(numbers());
  });
  it.each<[string, Partial<EngineSetSummary>]>([
    ["a mistake named outside the files' own rule", { faultCounts: { "Knees In!": 1 } }],
    ["a reading named outside the movement's own rule", { romStats: { "x;drop": 1 } }],
    ["a reading past ±1000", { romStats: { depth: 5000 } }],
    ["more mistakes than the save takes", { faultCounts: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`m${String(i)}`, 1])) }],
  ])("%s: no judgement at all", (_, more) => {
    expect(cameraSummaryOf(engine(more), null)).toBeNull();
    expect(cameraSummaryOf(engine(more), numbers())).toBeNull();
  });
  it("an exercise with no form rules has none, and a hold's time is its summary's", () => {
    expect(cameraEndOf({ reps: 4, summary: null, numbers: null })).toEqual({ reps: 4, heldMs: 0, summary: null });
    expect(cameraEndOf({ reps: 0, summary: engine({ holdMs: 21_000, repScores: [] }), numbers: null }).heldMs).toBe(21_000);
  });
});

describe("which exercises the camera counts in a workout", () => {
  it.each<[string, "reps" | "time", string | null]>([
    ["squat", "reps", "squat"],
    ["kettlebell_goblet_squat", "reps", "goblet"],
    ["prisoner_squat", "reps", "prisoner-squat"],
    ["sumo_squat", "reps", "sumo-squat"],
    ["squat_jump", "reps", "squat-jump"],
    ["squat_jack", "reps", "squat-jack"],
    ["standing_dumbbell_calf_raise", "reps", "dumbbell-calf-raise"],
    ["squat", "time", null],
    // 54m-i: the camera counts the Barbell Curl.
    ["barbell_curl", "reps", "barbell-curl"],
    ["plank", "time", null],
  ])("%s measured in %s", (id, measuredIn, key) => {
    expect(cameraFor(id, measuredIn)?.key ?? null).toBe(key);
  });
});

// Kd, 2026-12-17: "your camera checks your form countsyour reps and gives feedback".
describe("what the question says the camera does", () => {
  it("a form check is promised for exactly the exercises the camera gives a form score, and every other one is said without it", () => {
    const told = CAMERA_EXERCISES.map((e) => ({ e, line: askLine(e.measuredIn, coaches(e)) }));
    const promised = told.filter(({ line }) => /form/i.test(line)).map(({ e }) => e.key);
    expect(promised).toEqual(CAMERA_EXERCISES.filter(coaches).map((e) => e.key));
    expect(promised.length).toBeGreaterThan(5);
    expect(promised.length).toBeLessThan(CAMERA_EXERCISES.length);
    expect(askLine("reps", true)).toBe("Your camera checks your form, counts your reps and gives feedback.");
    expect(askLine("reps", false)).toBe("Your camera counts your reps and gives feedback.");
    expect(told.filter(({ e, line }) => e.measuredIn === "time" && /reps/.test(line)).map(({ e }) => e.key)).toEqual([]);
  });
});
