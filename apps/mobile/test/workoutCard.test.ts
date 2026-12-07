// A workout's share card, its rules (ROADMAP Stage 5 39b). The worst thing it could do to a real person: say something
// false about their workout, above all a form score on a workout they counted by hand (Kd, 2026-12-06: "in manual counting
// form score will not be there"), or a record that did not fall. Then: every number is the workout's page's own, the whole
// workout's lines say each exercise's sets as they were done, and the figure lights only muscles the workout worked.
import { describe, expect, it } from "vitest";
import { historyWorkoutSchema, phoneLibraryEntrySchema, recordValues, type HistoryWorkout, type PhoneLibraryEntry } from "@app/shared";
import { cardTitle, shownNumbers, type CardFacts } from "../src/screens/share/card";
import { LIST_ROWS_MOST, liftedGrams, setsLine, workoutCardFacts, workoutLit, workoutRecordLine } from "../src/screens/share/workoutCard";
import { blocksOf } from "../src/screens/workout/afterWords";
import { namedFrom } from "../src/screens/workout/pastWords";

type Counted = "camera" | "hand" | "timer";
interface SetIn {
  exercise: string;
  name?: string | null;
  reps?: number;
  seconds?: number;
  kg?: number | null;
  counted?: Counted;
  form?: number | null;
}

/** A workout as the server sends it (GET /v1/training/workouts/:id), read through the app's own shape of it. */
function workout(sets: SetIn[], more: Partial<HistoryWorkout> = {}): HistoryWorkout {
  return historyWorkoutSchema.parse({
    workoutId: "8d1b5b8e-1c3e-4f53-9d0e-8a9c2b1f0a11", name: "Push day", startedAt: "2026-12-05T01:35:00.000Z", endedAt: null, timeZone: "Asia/Kolkata",
    startedFrom: "none", effort: null, heartAvg: null, heartMax: null, durationMs: (42 * 60 + 10) * 1000, kcalPoint: 356, kcalCalcVersion: 4, kcalWeightKg: 82,
    platform: "android", formScore: null, newRecords: [],
    sets: sets.map((s, position) => ({
      position, exercise: s.exercise, exerciseName: s.name === undefined ? words(s.exercise) : s.name, measuredIn: s.seconds === undefined ? "reps" : "time",
      target: null, done: s.seconds ?? s.reps ?? 0, weightGrams: s.kg === undefined || s.kg === null ? null : Math.round(s.kg * 1000), restSeconds: 60,
      durationMs: 40_000, counted: s.counted ?? "hand", formScore: s.form ?? null, formCheck: null,
    })),
    ...more,
  });
}
/** "bench_press" → "Bench press", as the Library's own names read in the drawing. */
const words = (id: string) => `${id.charAt(0).toUpperCase()}${id.slice(1).replace(/_/g, " ")}`;
const sets = (exercise: string, n: number, reps: number, kg: number | null, more: Partial<SetIn> = {}): SetIn[] => Array.from({ length: n }, () => ({ exercise, reps, kg, ...more }));
const noLibrary = namedFrom(null);
const facts = (w: HistoryWorkout, units: "metric" | "imperial" = "metric") => workoutCardFacts(w, noLibrary, units);
const numberOf = (f: CardFacts, key: string) => f.numbers.find((n) => n.key === key);
const SHOWN = { title: "", hidden: new Set<never>() };

// Kd's ninth drawing's two sample workouts (`reviews/39-drawing/build4.py`), whose totals the drawing added up from these
// very lines: eight exercises, 24 sets, 5,208 kg; twenty exercises, 61 sets, 22,426 kg.
const EIGHT: SetIn[] = [
  ...sets("bench_press", 4, 8, 60), ...sets("incline_dumbbell_press", 3, 10, 22), ...sets("shoulder_press", 3, 10, 30), ...sets("lateral_raise", 3, 12, 8),
  ...sets("cable_fly", 3, 12, 15), ...sets("triceps_push-down", 3, 12, 25), ...sets("dips", 3, 10, null), ...sets("push-up", 2, 15, null),
];
const TWENTY: SetIn[] = [
  ...EIGHT, ...sets("back_squat", 4, 8, 80), ...sets("leg_press", 3, 12, 140), ...sets("romanian_deadlift", 3, 10, 60), ...sets("walking_lunge", 3, 12, 16),
  ...sets("leg_curl", 3, 12, 35), ...sets("calf_raise", 3, 15, 40), ...sets("lat_pull-down", 3, 10, 50), ...sets("seated_row", 3, 10, 45),
  ...sets("face_pull", 3, 15, 20), ...sets("biceps_curl", 3, 12, 12), ...sets("hanging_knee_raise", 3, 12, null),
  ...Array.from({ length: 3 }, (): SetIn => ({ exercise: "plank", seconds: 60 })),
];

describe("the worst thing: no form score the camera never gave", () => {
  it("a workout counted by hand has no form score on its card, whatever else it holds", () => {
    const f = facts(workout(EIGHT));
    expect(numberOf(f, "form")).toBeUndefined();
    expect(f.numbers.map((n) => n.word)).not.toContain("Form score");
  });

  it("one counted by a timer, or by the camera for an exercise it does not judge, has none either", () => {
    expect(numberOf(facts(workout([{ exercise: "plank", seconds: 60, counted: "timer" }])), "form")).toBeUndefined();
    expect(numberOf(facts(workout([{ exercise: "wall_sit", seconds: 45, counted: "camera", form: null }])), "form")).toBeUndefined();
  });

  it("the camera's score is the server's, the one the workout's page shows, with its grade: 92 · A+", () => {
    const f = facts(workout(sets("squat", 3, 10, 60, { counted: "camera", form: 92 }), { formScore: 92 }));
    expect(numberOf(f, "form")).toEqual({ key: "form", value: "92 · A+", word: "Form score", name: "Form score" });
    expect(numberOf(facts(workout(sets("squat", 1, 10, null, { counted: "camera", form: 64 }), { formScore: 64 })), "form")?.value).toBe("64 · C");
  });

  it("a score that is not a whole number from 0 to 100 is never drawn, least of all as a grade", () => {
    const bad = { ...workout(sets("squat", 1, 10, null, { counted: "camera" })), formScore: 101 };
    expect(numberOf(facts(bad), "form")).toBeUndefined();
  });
});

describe("the record's line: a record the workout's page lists, the one that tells the most", () => {
  const curl = (records: HistoryWorkout["newRecords"]) =>
    workout([{ exercise: "barbell_curl", name: "Barbell Curl", reps: 10, kg: 30 }, { exercise: "barbell_curl", name: "Barbell Curl", reps: 8, kg: 32.5 }, { exercise: "push-up", name: "Push-up", reps: 25, kg: null }], { newRecords: records });

  it("no record fell: no line, never an empty star", () => {
    expect(facts(curl([])).record).toBeNull();
  });

  it("one record: what it was, in the words the page gives it", () => {
    expect(facts(curl([{ exercise: "barbell_curl", measuredIn: "reps", kind: "heaviest", position: 1 }])).record).toBe("New record: Barbell Curl 32.5 kg");
    expect(facts(curl([{ exercise: "push-up", measuredIn: "reps", kind: "most_reps", position: 2 }])).record).toBe("New record: Push-up 25 reps");
  });

  it("several: the heaviest lift first, and how many more the page lists", () => {
    const w = curl([
      { exercise: "push-up", measuredIn: "reps", kind: "most_reps", position: 2 },
      { exercise: "barbell_curl", measuredIn: "reps", kind: "best_estimated_1rm", position: 1 },
      { exercise: "barbell_curl", measuredIn: "reps", kind: "heaviest", position: 1 },
    ]);
    expect(facts(w).record).toBe("New records: Barbell Curl 32.5 kg and 2 more");
    expect(facts(w).list?.records).toBe(recordValues(w).length);
  });

  it("a record whose set the workout does not hold is not told, as the page does not list it", () => {
    expect(facts(curl([{ exercise: "barbell_curl", measuredIn: "reps", kind: "heaviest", position: 9 }])).record).toBeNull();
  });

  it("each kind in its own words: a hold, the most lifted, an estimate said to be one", () => {
    const name = () => "Plank";
    const one = (kind: "longest_hold" | "most_lifted" | "best_estimated_1rm", value: number) =>
      workoutRecordLine([{ exercise: "x", exerciseName: null, measuredIn: "reps", kind, position: null, value }], name, "metric");
    expect(one("longest_hold", 95)).toBe("New record: Plank 1:35");
    expect(one("most_lifted", 1_445_000)).toBe("New record: Plank 1,445 kg lifted");
    expect(one("best_estimated_1rm", 72_000)).toBe("New record: Plank 72 kg one-rep max (estimate)");
  });

  it("among heaviest lifts the heaviest is named", () => {
    const line = workoutRecordLine(
      [
        { exercise: "curl", exerciseName: "Curl", measuredIn: "reps", kind: "heaviest", position: 0, value: 30_000 },
        { exercise: "squat", exerciseName: "Squat", measuredIn: "reps", kind: "heaviest", position: 3, value: 120_000 },
      ],
      (e) => (e === "squat" ? "Squat" : "Curl"),
      "metric",
    );
    expect(line).toBe("New records: Squat 120 kg and 1 more");
  });
});

describe("the numbers: the workout's page's own, each only where the workout keeps it", () => {
  it("the drawing's eight exercises: its time first, then 8, 24, 5,208 kg lifted and 356 kcal, as the drawing added them up", () => {
    const f = facts(workout(EIGHT));
    expect(f.first).toEqual({ value: "42:10", word: "Time" });
    expect(f.numbers.map((n) => [n.value, n.word])).toEqual([["8", "Exercises"], ["24", "Sets"], ["5,208", "kg lifted"], ["356", "Kcal"]]);
    expect(f.title).toBe("Push day");
  });

  it("the drawing's twenty: 20, 61 and 22,426 kg; past an hour the clock has its hours", () => {
    const f = facts(workout(TWENTY, { durationMs: (98 * 60 + 20) * 1000, kcalPoint: 842 }));
    expect(f.first.value).toBe("1:38:20");
    expect(f.numbers.map((n) => n.value)).toEqual(["20", "61", "22,426", "842"]);
  });

  it("agrees with the workout's page: its exercises, sets, calories, and every exercise's weight lifted added up", () => {
    const w = workout(TWENTY);
    const f = facts(w);
    const blocks = blocksOf(w.sets.map((s) => ({ ...s, place: s.position })), (e) => ({ name: e, kind: "strength" }), recordValues(w), "metric");
    expect(numberOf(f, "exercises")?.value).toBe(String(blocks.length));
    expect(numberOf(f, "sets")?.value).toBe(String(w.sets.length));
    expect(numberOf(f, "kcal")?.value).toBe(String(w.kcalPoint));
    // Each exercise's "… kg lifted" on the page, added up, is the card's.
    const pageKg = blocks.reduce((sum, b) => sum + Number(/([\d,]+) kg lifted/.exec(b.line)?.[1]?.replace(/,/g, "") ?? "0"), 0);
    expect(numberOf(f, "lifted")?.value).toBe(pageKg.toLocaleString("en-US"));
    expect(liftedGrams(w.sets)).toBe(22_426_000);
  });

  it("one exercise and one set read in the singular", () => {
    const f = facts(workout([{ exercise: "squat", reps: 10, kg: 60 }]));
    expect(f.numbers.slice(0, 2).map((n) => n.word)).toEqual(["Exercise", "Set"]);
  });

  it("nothing lifted with a weight: no kg lifted, never a 0; no calories kept: none, never a 0", () => {
    const f = facts(workout([...sets("push-up", 3, 15, null), { exercise: "plank", seconds: 60, kg: 10 }], { kcalPoint: null }));
    expect(numberOf(f, "lifted")).toBeUndefined();
    expect(numberOf(f, "kcal")).toBeUndefined();
    expect(numberOf(facts(workout(sets("push-up", 1, 10, null), { kcalPoint: 0 })), "kcal")).toBeUndefined();
  });

  it("in pounds: the weight lifted and every set's weight in lb, as the page", () => {
    const f = facts(workout(sets("bench_press", 4, 8, 60)), "imperial");
    expect(numberOf(f, "lifted")).toMatchObject({ value: "4,233", word: "lb lifted" });
    expect(f.list?.rows[0]?.amount).toBe("4 × 8 · 132.3 lb");
  });

  it("a workout saved before its time was kept leads with its sets, never --:--", () => {
    const f = facts(workout(EIGHT, { durationMs: null }));
    expect(f.first).toEqual({ value: "24", word: "Sets" });
    expect(f.numbers.map((n) => n.key)).toEqual(["exercises", "lifted", "kcal"]);
  });

  it("the day is the workout's own, in the phone's time; a workout with no name is called Workout", () => {
    const at = new Date(2026, 11, 5, 7, 5);
    const f = facts(workout(EIGHT, { name: null, startedAt: at.toISOString() }));
    expect(f.day).toBe("Sat 5 Dec");
    expect(f.title).toBe("Workout");
    expect(cardTitle(f, SHOWN)).toBe("Workout");
  });

  it("Edit card turns a number off, never the time", () => {
    const f = facts(workout(EIGHT));
    expect(shownNumbers(f, { title: "", hidden: new Set(["kcal", "sets"]) }).map((n) => n.key)).toEqual(["exercises", "lifted"]);
    expect(f.numbers.map((n) => n.key)).not.toContain("time");
  });
});

describe("the whole workout: every exercise, its sets as they were done", () => {
  it("the drawing's twenty lines, in the order done, a star beside each that made a record", () => {
    const w = workout(TWENTY, {
      newRecords: [
        { exercise: "bench_press", measuredIn: "reps", kind: "heaviest", position: 0 },
        { exercise: "back_squat", measuredIn: "reps", kind: "heaviest", position: 24 },
      ],
    });
    const list = facts(w).list;
    expect(list?.more).toBe(0);
    expect(list?.records).toBe(2);
    expect(list?.rows.map((r) => `${r.name}${r.record ? " ★" : ""} | ${r.amount}`)).toEqual([
      "Bench press ★ | 4 × 8 · 60 kg", "Incline dumbbell press | 3 × 10 · 22 kg", "Shoulder press | 3 × 10 · 30 kg", "Lateral raise | 3 × 12 · 8 kg",
      "Cable fly | 3 × 12 · 15 kg", "Triceps push-down | 3 × 12 · 25 kg", "Dips | 3 × 10", "Push-up | 2 × 15",
      "Back squat ★ | 4 × 8 · 80 kg", "Leg press | 3 × 12 · 140 kg", "Romanian deadlift | 3 × 10 · 60 kg", "Walking lunge | 3 × 12 · 16 kg",
      "Leg curl | 3 × 12 · 35 kg", "Calf raise | 3 × 15 · 40 kg", "Lat pull-down | 3 × 10 · 50 kg", "Seated row | 3 × 10 · 45 kg",
      "Face pull | 3 × 15 · 20 kg", "Biceps curl | 3 × 12 · 12 kg", "Hanging knee raise | 3 × 12", "Plank | 3 × 1:00",
    ]);
  });

  it("past twenty, the last line says how many more: the biggest workout the app keeps, 200 sets of 200 exercises", () => {
    const many: SetIn[] = Array.from({ length: 200 }, (_, i) => ({ exercise: `move_${String(i)}`, reps: 10, kg: 20 }));
    const list = facts(workout(many)).list;
    expect(list?.rows).toHaveLength(LIST_ROWS_MOST - 1);
    expect(list?.more).toBe(200 - (LIST_ROWS_MOST - 1));
    const twentyOne = facts(workout(many.slice(0, 21))).list;
    expect([twentyOne?.rows.length, twentyOne?.more]).toEqual([19, 2]);
    const twenty = facts(workout(many.slice(0, 20))).list;
    expect([twenty?.rows.length, twenty?.more]).toEqual([20, 0]);
  });

  it("an exercise done twice in one workout is one line, its sets together, as the page lists it", () => {
    const list = facts(workout([...sets("squat", 2, 10, 60), ...sets("plank", 1, 0, null), ...sets("squat", 1, 10, 60)])).list;
    expect(list?.rows.map((r) => [r.name, r.amount])).toEqual([["Squat", "3 × 10 · 60 kg"], ["Plank", "1 × 0"]]);
  });

  // Every class of how one exercise's sets can be done, each line's numbers ones the sets hold.
  it.each<[string, SetIn[], string]>([
    ["every set the same, with a weight", sets("x", 4, 8, 60), "4 × 8 · 60 kg"],
    ["every set the same, no weight", sets("x", 2, 15, null), "2 × 15"],
    ["one set", sets("x", 1, 5, 100), "1 × 5 · 100 kg"],
    ["reps that drop at one weight", [{ exercise: "x", reps: 10, kg: 60 }, { exercise: "x", reps: 8, kg: 60 }, { exercise: "x", reps: 6, kg: 60 }], "10, 8, 6 · 60 kg"],
    ["reps that change, no weight", [{ exercise: "x", reps: 12 }, { exercise: "x", reps: 10 }], "12, 10"],
    ["past four sets of changing reps at one weight", [10, 9, 8, 8, 7].map((reps) => ({ exercise: "x", reps, kg: 60 })), "5 sets · 60 kg"],
    ["past four sets of changing reps, no weight", [12, 10, 9, 8, 6].map((reps) => ({ exercise: "x", reps })), "5 sets · up to 12 reps"],
    ["a weight that climbs", [{ exercise: "x", reps: 10, kg: 60 }, { exercise: "x", reps: 8, kg: 65 }, { exercise: "x", reps: 6, kg: 70 }], "3 sets · up to 70 kg"],
    ["a warm-up with no weight, then weighted", [{ exercise: "x", reps: 10, kg: null }, { exercise: "x", reps: 8, kg: 20 }], "2 sets · up to 20 kg"],
    ["holds of one length", [60, 60, 60].map((seconds) => ({ exercise: "x", seconds })), "3 × 1:00"],
    ["holds under a minute", [45, 45].map((seconds) => ({ exercise: "x", seconds })), "2 × 45 s"],
    ["holds that change", [60, 75].map((seconds) => ({ exercise: "x", seconds })), "1:00, 1:15"],
    ["past four holds that change", [30, 40, 50, 60, 90].map((seconds) => ({ exercise: "x", seconds })), "5 sets · up to 1:30"],
    ["a weighted hold", [60, 60].map((seconds) => ({ exercise: "x", seconds, kg: 10 })), "2 × 1:00 · 10 kg"],
    ["counted both ways in one workout", [{ exercise: "x", reps: 10 }, { exercise: "x", seconds: 30 }], "2 sets"],
    ["1,000 reps a set, the most a set keeps", sets("x", 2, 1000, null), "2 × 1,000"],
  ])("%s: %s", (_name, done, line) => {
    expect(setsLine(workout(done).sets, "metric")).toBe(line);
  });

  it("an exercise named as the page names it: the server's name, then the Library's, then its id word", () => {
    const entry = phoneLibraryEntrySchema.parse(libraryEntry("sumo_squat", { main: ["glutes"] }, "Sumo Squat"));
    const w = workout([{ exercise: "barbell_curl", name: "Barbell Curl", reps: 10 }, { exercise: "sumo_squat", name: null, reps: 10 }, { exercise: "old_move", name: null, reps: 10 }]);
    expect(workoutCardFacts(w, namedFrom([entry]), "metric").list?.rows.map((r) => r.name)).toEqual(["Barbell Curl", "Sumo Squat", "Old move"]);
  });
});

/** A Library entry as the phone keeps it; only its id, name and muscles matter here. */
function libraryEntry(id: string, muscles: { main: string[]; also?: string[]; steady?: string[] }, name = words(id)): unknown {
  return {
    id, status: "published", kind: "strength", level: "beginner", muscles, equipment: [], set: { measuredIn: "reps", start: { sets: 3, reps: 10 } }, met: 5,
    text: { en: { name, about: `${name}.`, steps: ["Do it."], mistakes: [], cautions: [] } },
  };
}

describe("the figure: only muscles the workout worked", () => {
  const library = (rows: [string, { main: string[]; also?: string[]; steady?: string[] }][]): PhoneLibraryEntry[] =>
    rows.map(([id, muscles]) => phoneLibraryEntrySchema.parse(libraryEntry(id, muscles)));

  it("a muscle worked hard by one exercise and also by another is lit as worked hard", () => {
    const lit = workoutLit(workout([{ exercise: "bench_press", reps: 8 }, { exercise: "push-up", reps: 15 }]), library([
      ["bench_press", { main: ["upper_chest", "lower_chest"], also: ["front_delts", "triceps_lateral"] }],
      ["push-up", { main: ["front_delts"], also: ["upper_chest"] }],
    ]));
    expect(Object.fromEntries(lit)).toEqual({ upper_chest: "main", lower_chest: "main", front_delts: "main", triceps_lateral: "also" });
  });

  it("a muscle that only keeps the body steady is not lit; a deep one lights the muscle drawn over it", () => {
    const lit = workoutLit(workout([{ exercise: "plank", seconds: 60 }]), library([["plank", { main: ["transverse_abdominis"], steady: ["glutes"] }]]));
    expect(Object.fromEntries(lit)).toEqual({ abs: "main" });
  });

  it("an exercise the Library does not hold lights nothing, and the Library's other exercises are not the workout's", () => {
    const lit = workoutLit(workout([{ exercise: "old_move", reps: 10 }]), library([["squat", { main: ["glutes"] }]]));
    expect(lit.size).toBe(0);
  });
});
