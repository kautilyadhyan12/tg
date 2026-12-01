import { describe, expect, it } from "vitest";
import { RUN_SETS_MOST, WORKOUT_SAVE_LIMITS, workoutRunSchema, workoutSaveSchema, type RunExercise, type WorkoutRun } from "@app/shared";
import { cameraSetOf, canPlan, nextOf, press, startRun, toSave, type PlanKind, type Press } from "../src/library/workoutRun";

// Sets and Rest while a set is being done (53g; the camera hunt's A3; Kd, 2026-12-01: "yes"). Two presses: one set fewer or
// one more, and the rest after this set and every later one of the exercise 15 s less or more. Each row is a workout, presses
// at seconds from Start, and what the workout must then be.
//
// THE WORST THING THIS COULD DO TO A REAL PERSON: a set they have done, or are doing, taken away or changed. That comes first,
// in every phase and on every way of counting.

const T0 = Date.parse("2026-12-01T10:00:00.000Z");
const ID = "33333333-3333-4333-8333-333333333333";

const sets = (n: number, target: number, rest: number | null = 60, kg: number | null = null): RunExercise["sets"] => Array.from({ length: n }, () => ({ target, weightGrams: kg, restSeconds: rest }));
/** Counted by the camera on this phone: the workout asks how, as it starts. */
const squat: RunExercise = { exercise: "squat", name: "Squat", kind: "strength", measuredIn: "reps", barbell: false, sets: sets(3, 10), camera: true };
/** Counted by hand. */
const curl: RunExercise = { exercise: "barbell_curl", name: "Barbell Curl", kind: "strength", measuredIn: "reps", barbell: true, sets: sets(3, 8, 60, 20_000) };
/** Timed, by hand: its first set gets ready first. */
const plank: RunExercise = { exercise: "plank", name: "Plank", kind: "strength", measuredIn: "time", barbell: false, sets: sets(3, 30, 30) };

/** A camera message about the set on the screen as it is sent. */
const NOW = "the set on screen";

function play(exercises: RunExercise[], presses: [number, Press][]): WorkoutRun {
  const start = startRun({ workoutId: ID, name: "Today", now: T0, timeZone: "Asia/Kolkata", exercises });
  if (start === null) throw new Error("no run");
  return more(start, presses);
}

function more(from: WorkoutRun, presses: [number, Press][]): WorkoutRun {
  let run = from;
  for (const [at, p] of presses) {
    const sent: Press = "of" in p && p.of === NOW ? { ...p, of: cameraSetOf(run) ?? "no camera set" } : p;
    const out = press(run, sent, T0 + at * 1000);
    if (out.kind === "gone") throw new Error("gone");
    run = out.run;
    // Every step is a workout the phone's file can hold.
    const kept = workoutRunSchema.safeParse(JSON.parse(JSON.stringify(run)));
    expect(kept.success, JSON.stringify(kept.error?.issues)).toBe(true);
  }
  return run;
}

/** The press at a moment just after the last, as the screen sends it. */
const at = (run: WorkoutRun, p: Press): WorkoutRun => more(run, [[(run.seenAt - T0) / 1000 + 1, p]]);
const planOf = (run: WorkoutRun) => run.exercises[run.ex]?.sets ?? [];

const camera: [number, Press] = [2, { kind: "way", way: "camera" }];
const cameraSet0 = (): WorkoutRun => play([squat], [camera]);
/** The camera's first set done (10 reps, judged at its end), its rest over: the camera's second set. */
const cameraSet1 = (): WorkoutRun =>
  play([squat], [camera, ...Array.from({ length: 10 }, (_, i): [number, Press] => [5 + i * 3, { kind: "camera", of: NOW, reps: i + 1, heldMs: 0 }]), [40, { kind: "cameraDone", of: NOW, end: { reps: 10, heldMs: 0, summary: null } }], [101, { kind: "tick" }]]);

/** Every phase and every way of counting, with the set being done. */
const STATES: [string, () => WorkoutRun][] = [
  ["by hand, its first set", () => play([curl], [])],
  ["by hand, its second set, after a rest", () => play([curl], [[5, { kind: "main" }], [70, { kind: "tick" }]])],
  ["by hand, its last set", () => play([curl], [[5, { kind: "main" }], [70, { kind: "tick" }], [75, { kind: "main" }], [140, { kind: "tick" }]])],
  ["by hand, in a rest", () => play([curl], [[5, { kind: "main" }]])],
  ["by hand, paused", () => play([curl], [[3, { kind: "pause" }]])],
  ["a timed set's get-ready", () => play([plank], [])],
  ["the camera, its first set", cameraSet0],
  ["the camera, its second set", cameraSet1],
  ["the camera, paused", () => play([squat], [camera, [3, { kind: "pause" }]])],
  ["while the workout asks how it is counted", () => play([squat], [])],
  ["Follow along", () => play([squat], [camera, [3, { kind: "follow" }]])],
  ["Follow along's own count", () => play([squat], [camera, [3, { kind: "follow" }], [4, { kind: "handSet" }]])],
  ["the camera's set left to the person", () => play([squat], [camera, [3, { kind: "leave", of: NOW, why: "chosen", end: { reps: 0, heldMs: 0, summary: null } }]])],
];

describe("the worst thing first: one set fewer never takes a set done or being done", () => {
  it.each(STATES)("%s: five presses of one set fewer", (_, made) => {
    const before = made();
    let run = before;
    for (let i = 0; i < 5; i++) run = at(run, { kind: "sets", by: -1 });
    // The set being done and every set before it, as they were; the sets done, untouched; the place and the count too.
    expect(planOf(run).length).toBeGreaterThanOrEqual(before.set + 1);
    expect(planOf(run).slice(0, before.set + 1)).toEqual(planOf(before).slice(0, before.set + 1));
    expect(run.done).toEqual(before.done);
    expect([run.ex, run.set, run.phase, run.count, run.cam, run.paused]).toEqual([before.ex, before.set, before.phase, before.count, before.cam, before.paused]);
  });

  it.each(STATES)("%s: the rest changed never touches a set before this one, nor a set done", (_, made) => {
    const before = made();
    let run = before;
    for (const by of [1, 1, -1, 1] as const) run = at(run, { kind: "restAfter", by });
    expect(planOf(run).slice(0, before.set)).toEqual(planOf(before).slice(0, before.set));
    expect(planOf(run).map((s) => [s.target, s.weightGrams])).toEqual(planOf(before).map((s) => [s.target, s.weightGrams]));
    expect(run.done).toEqual(before.done);
  });
});

describe("Sets", () => {
  it.each<[string, () => WorkoutRun, 1 | -1, number]>([
    ["+ at 9 sets: 10", () => play([{ ...curl, sets: sets(9, 8) }], []), 1, 10],
    ["+ at 10 sets: still 10, the most one exercise holds", () => play([{ ...curl, sets: sets(RUN_SETS_MOST, 8) }], []), 1, RUN_SETS_MOST],
    ["− on the last set: nothing", () => play([{ ...curl, sets: sets(1, 8) }], []), -1, 1],
    ["− on the set before the last: the last goes", () => play([{ ...curl, sets: sets(2, 8) }], []), -1, 1],
    ["− with two sets left after this one: one goes", () => play([curl], []), -1, 2],
    ["in a get-ready: + works", () => play([plank], []), 1, 4],
    ["in a rest: nothing", () => play([curl], [[5, { kind: "main" }]]), 1, 3],
    ["while the workout asks how it is counted: nothing", () => play([squat], []), 1, 3],
    ["paused by hand: nothing", () => play([curl], [[3, { kind: "pause" }]]), 1, 3],
    ["paused with the camera counting: it works (the box stays open)", () => play([squat], [camera, [3, { kind: "pause" }]]), 1, 4],
    ["in Follow along: it works", () => play([squat], [camera, [3, { kind: "follow" }]]), 1, 4],
    ["in Follow along's own count: it works", () => play([squat], [camera, [3, { kind: "follow" }], [4, { kind: "handSet" }]]), -1, 2],
  ])("%s", (_, made, by, count) => {
    const before = made();
    const run = at(before, { kind: "sets", by });
    expect(planOf(run).length).toBe(count);
    // The button is faint exactly where the press does nothing.
    expect(canPlan(before, "sets", by)).toBe(planOf(run).length !== planOf(before).length);
  });

  it("+ where the workout already plans the 200 sets a save takes: nothing", () => {
    const full = play(Array.from({ length: 20 }, (_, i) => ({ ...curl, exercise: `ex_${String(i)}`, sets: sets(10, 8) })), []);
    expect(full.exercises.reduce((n, e) => n + e.sets.length, 0)).toBe(WORKOUT_SAVE_LIMITS.setsMost);
    expect(planOf(at(full, { kind: "sets", by: 1 })).length).toBe(10);
    expect(canPlan(full, "sets", 1)).toBe(false);
    // Fewer is still allowed, and then one more again.
    const fewer = at(full, { kind: "sets", by: -1 });
    expect(planOf(at(fewer, { kind: "sets", by: 1 })).length).toBe(10);
  });

  it("a set added is a copy of the last set: its target, weight and rest", () => {
    const run = at(play([{ ...curl, sets: [...sets(2, 8, 60, 20_000), { target: 6, weightGrams: 25_000, restSeconds: 90 }] }], []), { kind: "sets", by: 1 });
    expect(planOf(run)[3]).toEqual({ target: 6, weightGrams: 25_000, restSeconds: 90 });
    expect(planOf(run).slice(0, 3)).toEqual([...sets(2, 8, 60, 20_000), { target: 6, weightGrams: 25_000, restSeconds: 90 }]);
  });

  it("after one fewer the workout still ends after its last set, and saves", () => {
    const fewer = at(play([curl, { ...curl, exercise: "squat", name: "Squat" }], [[5, { kind: "main" }], [70, { kind: "tick" }]]), { kind: "sets", by: -1 });
    expect(planOf(fewer).length).toBe(2);
    expect(nextOf(fewer)).toEqual({ ex: 1, set: 0 });
    // The last exercise loses a set too, at its first set.
    const last = more(fewer, [[80, { kind: "main" }], [150, { kind: "tick" }], [151, { kind: "sets", by: -1 }], [152, { kind: "sets", by: -1 }]]);
    expect([last.ex, last.set, planOf(last).length]).toEqual([1, 0, 1]);
    expect(nextOf(last)).toBeNull();
    const done = more(last, [[160, { kind: "main" }]]);
    expect(done.phase).toBe("done");
    const save = toSave(done, "android", "phone 1.0.0");
    expect(workoutSaveSchema.safeParse(save).success).toBe(true);
    expect(save?.sets.map((s) => [s.exercise, s.position])).toEqual([["barbell_curl", 0], ["barbell_curl", 1], ["squat", 2]]);
  });
});

describe("Rest", () => {
  const restOf = (rest: number | null) => play([{ ...curl, sets: sets(3, 8, rest) }], []);
  it.each<[string, () => WorkoutRun, 1 | -1, (number | null)[]]>([
    ["at 0:00 going down: nothing", () => restOf(0), -1, [0, 0, 0]],
    ["none going down: nothing", () => restOf(null), -1, [null, null, null]],
    ["at 10:00 going up: nothing, the most offered", () => restOf(600), 1, [600, 600, 600]],
    ["at 9:45 going up: 10:00", () => restOf(585), 1, [600, 600, 600]],
    ["at 1:00 going down: 0:45 after this set and every later one", () => restOf(60), -1, [45, 45, 45]],
    ["none going up: 0:15", () => restOf(null), 1, [15, 15, 15]],
    ["in a rest: nothing (its own ±15 moves the rest that runs)", () => play([curl], [[5, { kind: "main" }]]), 1, [60, 60, 60]],
    ["paused by hand: nothing", () => play([curl], [[3, { kind: "pause" }]]), 1, [60, 60, 60]],
    ["paused with the camera counting: it works", () => play([squat], [camera, [3, { kind: "pause" }]]), 1, [75, 75, 75]],
    ["in Follow along: it works", () => play([squat], [camera, [3, { kind: "follow" }]]), -1, [45, 45, 45]],
    ["while the workout asks: nothing", () => play([squat], []), 1, [60, 60, 60]],
    // Round one, L2: after the workout's last set no rest comes, so there is nothing to change.
    ["on the workout's last set: nothing, no rest comes after it", () => play([{ ...curl, sets: sets(1, 8) }], []), 1, [60]],
    ["on an exercise's last set with another exercise after it: it works", () => play([{ ...curl, sets: sets(1, 8) }, plank], []), 1, [75]],
  ])("%s", (_, made, by, rests) => {
    const before = made();
    const run = at(before, { kind: "restAfter", by });
    expect(planOf(run).map((s) => s.restSeconds)).toEqual(rests);
    expect(canPlan(before, "restAfter", by)).toBe(run.exercises !== before.exercises);
  });

  it("later sets take the new rest; earlier sets and every set done do not", () => {
    const second = play([{ ...curl, sets: [...sets(1, 8, 30), ...sets(3, 8, 60)] }], [[5, { kind: "main" }], [40, { kind: "tick" }]]);
    expect(second.set).toBe(1);
    const run = at(second, { kind: "restAfter", by: 1 });
    expect(planOf(run).map((s) => s.restSeconds)).toEqual([30, 75, 75, 75]);
    expect(run.done).toEqual(second.done);
  });

  it("the rest then truly runs for the new length: two presses of + rest 30 s longer", () => {
    const longer = more(play([curl], []), [[2, { kind: "restAfter", by: 1 }], [3, { kind: "restAfter", by: 1 }], [5, { kind: "main" }]]);
    expect(longer.phase).toBe("rest");
    expect(more(longer, [[5 + 89, { kind: "tick" }]]).phase).toBe("rest");
    expect(more(longer, [[5 + 91, { kind: "tick" }]]).phase).toBe("set");
    const plain = more(play([curl], []), [[5, { kind: "main" }]]);
    expect(more(plain, [[5 + 61, { kind: "tick" }]]).phase).toBe("set");
    expect(more(longer, [[5 + 91, { kind: "tick" }]]).done[0]?.restSeconds).toBe(90);
  });
});

describe("whether a press can do anything", () => {
  it.each<[string, () => WorkoutRun, PlanKind, 1 | -1, boolean]>([
    ["one fewer on the last set", () => play([{ ...curl, sets: sets(1, 8) }], []), "sets", -1, false],
    ["one fewer before the last", () => play([curl], []), "sets", -1, true],
    ["one more at 10", () => play([{ ...curl, sets: sets(10, 8) }], []), "sets", 1, false],
    ["less rest at 0:00", () => play([{ ...curl, sets: sets(3, 8, 0) }], []), "restAfter", -1, false],
    ["more rest at 10:00", () => play([{ ...curl, sets: sets(3, 8, 600) }], []), "restAfter", 1, false],
    ["more rest at 1:00", () => play([curl], []), "restAfter", 1, true],
    ["less rest on the workout's last set", () => play([{ ...curl, sets: sets(1, 8) }], []), "restAfter", -1, false],
    ["one more set on the workout's last set, then more rest: a rest comes now", () => at(play([{ ...curl, sets: sets(1, 8) }], []), { kind: "sets", by: 1 }), "restAfter", 1, true],
  ])("%s: %s", (_, made, kind, by, can) => {
    expect(canPlan(made(), kind, by)).toBe(can);
  });
});
