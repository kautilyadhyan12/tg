// The plus on an exercise's card and Start on its page (ROADMAP Stage 5 63e), as a table over every class of case. The
// worst thing this job could do is start a workout that is not the one the page shows (another exercise, My Workout's
// exercises, numbers the page does not say) or let a full My Workout take one more; the screens' half of it, a workout in
// progress thrown away and My Workout changed, is library.test.tsx's. The exercises are the Library's real files.
import { LIBRARY_ENTRY_STATUSES, RUN_SETS_MOST, type PhoneLibraryEntry } from "@app/shared";
import { describe, expect, it } from "vitest";
import { addPress, MY_WORKOUT_MOST, NAME_MOST } from "../src/library/myWorkout";
import { oneExercise, REST_START, runExerciseOf, startPlan } from "../src/library/workoutSetup";
import { startRun } from "../src/library/workoutRun";
import { nextWords, setLine } from "../src/screens/workout/words";
import { realLibrary } from "./realLibrary";

const LIBRARY = realLibrary();
const NO_CAMERA = () => false;
const entryOf = (id: string): PhoneLibraryEntry => {
  const e = LIBRARY.find((x) => x.id === id);
  if (e === undefined) throw new Error(`no ${id} in the Library`);
  return e;
};
const withStart = (e: PhoneLibraryEntry, start: PhoneLibraryEntry["set"]["start"]): PhoneLibraryEntry => ({ ...e, set: { ...e.set, start } });

describe("the worst thing: Start does another workout than the page shows", () => {
  it("every exercise in the Library starts alone, under its own name, on the numbers its page shows", () => {
    expect(LIBRARY.length).toBeGreaterThan(0);
    for (const entry of LIBRARY) {
      const one = oneExercise(entry, NO_CAMERA);
      const { measuredIn, start } = entry.set;
      expect(one, entry.id).not.toBeNull();
      expect(one?.name).toBe(entry.text.en.name);
      expect(one?.exercises).toHaveLength(1);
      const ex = one?.exercises[0];
      expect(ex?.exercise).toBe(entry.id);
      expect(ex?.name).toBe(entry.text.en.name);
      expect(ex?.kind).toBe(entry.kind);
      expect(ex?.measuredIn).toBe(measuredIn === "time" ? "time" : "reps");
      expect(ex?.barbell).toBe(entry.equipment.includes("barbell"));
      // The page's "3×12": as many sets as it starts with, each its reps (or seconds), no weight, the usual rest.
      expect(ex?.sets).toHaveLength(start.sets);
      for (const s of ex?.sets ?? []) expect(s).toEqual({ target: measuredIn === "time" ? start.seconds : start.reps, weightGrams: null, restSeconds: REST_START });
    }
  });

  it("the Squat, as drawn: 3 sets of 12, named Squat", () => {
    const one = oneExercise(entryOf("squat"), NO_CAMERA);
    expect(one?.name).toBe("Squat");
    expect(one?.exercises[0]?.sets.map((s) => s.target)).toEqual([12, 12, 12]);
    expect(one?.exercises[0]?.camera).toBeUndefined();
  });

  it("only an exercise the Library offers starts; a retired or hidden one opened from My Workout does not", () => {
    for (const status of LIBRARY_ENTRY_STATUSES) {
      const one = oneExercise({ ...entryOf("squat"), status }, NO_CAMERA);
      expect(one === null, status).toBe(status !== "live");
    }
  });

  it("numbers that cannot be read start nothing, never a set with no target", () => {
    const squat = entryOf("squat");
    const plank = entryOf("plank");
    expect(oneExercise(withStart(squat, { sets: 0, reps: 12 }), NO_CAMERA)).toBeNull();
    expect(oneExercise(withStart(squat, { sets: 3 }), NO_CAMERA)).toBeNull();
    // Measured in time but given reps: no seconds to do.
    expect(oneExercise(withStart(plank, { sets: 3, reps: 10 }), NO_CAMERA)).toBeNull();
  });

  it("a long start is cut to what one workout holds of an exercise", () => {
    const sets = oneExercise(withStart(entryOf("squat"), { sets: 25, reps: 8 }), NO_CAMERA)?.exercises[0]?.sets ?? [];
    expect(sets.length).toBe(Math.min(RUN_SETS_MOST, startPlan(withStart(entryOf("squat"), { sets: 25, reps: 8 }))?.sets.length ?? 0));
    expect(sets.length).toBeLessThanOrEqual(RUN_SETS_MOST);
  });

  it("the workout's name is kept as a saved workout's is: at most its length, with no NUL", () => {
    const squat = entryOf("squat");
    const long = { ...squat, text: { ...squat.text, en: { ...squat.text.en, name: `Squat\u0000${"x".repeat(80)}` } } };
    const one = oneExercise(long, NO_CAMERA);
    expect(one?.name.length).toBe(NAME_MOST);
    expect(one?.name.includes("\u0000")).toBe(false);
  });
});

describe("the camera's question: asked only where the camera counts it on this phone", () => {
  it("marked for the camera exactly where the phone says it counts that exercise, measured as it starts", () => {
    const asked: [string, string][] = [];
    for (const entry of LIBRARY) {
      const counts = entry.id === "squat";
      const one = oneExercise(entry, (id, measuredIn) => {
        asked.push([id, measuredIn]);
        return counts;
      });
      expect(one?.exercises[0]?.camera === true, entry.id).toBe(counts);
    }
    // Each exercise asked once, by its own id and the unit it is measured in.
    expect(asked).toEqual(LIBRARY.map((e) => [e.id, e.set.measuredIn === "time" ? "time" : "reps"]));
  });

  it("My Workout's own sets go through the same rule: the person's numbers kept, the camera's mark the same", () => {
    const squat = entryOf("squat");
    const plan = { measuredIn: "reps" as const, sets: Array.from({ length: 12 }, () => ({ target: 5, weightGrams: 40_000, restSeconds: 90 })) };
    const ex = runExerciseOf(squat, plan, () => true);
    expect(ex.camera).toBe(true);
    expect(ex.sets).toHaveLength(RUN_SETS_MOST);
    expect(ex.sets[0]).toEqual({ target: 5, weightGrams: 40_000, restSeconds: 90 });
  });
});

describe("65g's review, L2: a lift done one hand a set says so when the hands change, never only before the workout", () => {
  const runOf = (id: string) => {
    const one = oneExercise(entryOf(id), NO_CAMERA);
    const run = one === null ? null : startRun({ workoutId: "3d6f0a52-7d5b-4c39-9d0e-0f6f2c1f7a10", name: one.name, now: 1_800_000_000_000, timeZone: "UTC", exercises: one.exercises });
    if (run === null) throw new Error(`${id} does not start`);
    return run;
  };

  it("every set after the first, in the rest before it and as what is next; the first set never", () => {
    const run = runOf("one_handed_kettlebell_swing");
    expect([0, 1, 2, 3].map((set) => setLine({ ...run, set }, "metric"))).toEqual([
      "Set 1 of 4 · 8 reps",
      "Set 2 of 4 · 8 reps · change hands",
      "Set 3 of 4 · 8 reps · change hands",
      "Set 4 of 4 · 8 reps · change hands",
    ]);
    expect(nextWords(run, "metric")).toBe("Set 2 of 4 · 8 reps · change hands");
  });

  it("the five lifts done one hand a set, and no other of the Library's", () => {
    const says = LIBRARY.filter((e) => oneExercise(e, NO_CAMERA)?.exercises[0]?.changeHands === true).map((e) => e.id).sort();
    expect(says).toEqual(["dumbbell_squat_snatch", "kettlebell_push_press", "kettlebell_snatch", "one_arm_kettlebell_row", "one_handed_kettlebell_swing"]);
    expect(setLine({ ...runOf("two_handed_kettlebell_swing"), set: 1 }, "metric")).toBe("Set 2 of 4 · 10 reps");
  });
});

describe("the plus and Add to workout: in once, out again, never past a full My Workout", () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `exercise_${String(i)}`);
  const cases: { name: string; list: string[]; id: string; does: "add" | "remove" | "full" }[] = [
    { name: "an empty My Workout", list: [], id: "squat", does: "add" },
    { name: "one already in it comes out", list: ["plank", "squat"], id: "squat", does: "remove" },
    { name: "one fewer than full still takes one", list: ids(MY_WORKOUT_MOST - 1), id: "squat", does: "add" },
    { name: "a full one takes no more", list: ids(MY_WORKOUT_MOST), id: "squat", does: "full" },
    { name: "a full one still lets one out", list: [...ids(MY_WORKOUT_MOST - 1), "squat"], id: "squat", does: "remove" },
    { name: "more than full (a file from elsewhere) takes no more", list: ids(MY_WORKOUT_MOST + 1), id: "squat", does: "full" },
  ];
  it.each(cases)("$name", ({ list, id, does }) => {
    expect(addPress(list, id)).toBe(does);
  });
});
