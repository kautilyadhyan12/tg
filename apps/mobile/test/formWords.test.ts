import { describe, expect, it } from "vitest";
import { FORM_GRADES, formGrade, setFormScore, workoutFormScore, type HistorySet, type SavedSet } from "@app/shared";
import squatCamera from "@app/movement/exercises/squat.json";
import { cameraFileOf } from "../src/camera/cameraExercises";
import { blocksOf, exerciseBlocks } from "../src/screens/workout/afterWords";
import { formBox, formSetOfHistory, formSetOfSaved, gradeLight, gradeWords, mistakeFrom, type FormSet, type MistakeOf } from "../src/screens/workout/formWords";

// The form score after a workout and in History (ROADMAP Stage 5 64b-ii-b, Kd's drawing of 2026-11-29).
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: tell them how their form was in a workout the camera never judged
// (the old web showed a red "D, Keep practicing" for a workout with no score), or its reps praised where the camera's
// mistakes were never kept. So first: every way a set can be done without the camera judging it gives no score,
// no grade and no box.

const set = (over: Partial<SavedSet>): SavedSet => ({
  exercise: "squat",
  position: 0,
  measuredIn: "reps",
  target: 12,
  done: 12,
  weightGrams: null,
  restSeconds: 60,
  durationMs: 40_000,
  counted: "hand",
  ...over,
});
/** A camera set as the movement engine's summary makes it (`cameraSummaryOf`), its mistakes by the squat file's own ids. */
const judged = (repScores: number[], faultCounts: Record<string, number>, over: Partial<SavedSet> = {}): SavedSet =>
  set({
    counted: "camera",
    done: repScores.length,
    camera: {
      done: repScores.length,
      left: null,
      engineVersion: "1.0.0",
      summary: { definitionVersion: 2, repScores, faultCounts, watchedMs: 30_000, tempoMsAvg: 2_100, romStats: { depth: 88.2 }, view: "side" },
    },
    ...over,
  });
const nameOf = (exercise: string): string => ({ squat: "Squat", kettlebell_goblet_squat: "Kettlebell Goblet Squat", plank: "Plank", lunge: "Lunge" })[exercise] ?? exercise;
const appMistake: MistakeOf = (exercise, mistake) => mistakeFrom(cameraFileOf(exercise), mistake);
/** The box of a workout just done, as the screen after it works it out. */
const boxOf = (done: readonly SavedSet[]) => {
  const sets = done.map(formSetOfSaved);
  return formBox(workoutFormScore(sets.map((s) => s.score)), sets, nameOf, appMistake);
};

describe("the worst thing first: no score, no grade and no box for a workout the camera did not judge", () => {
  it.each<[string, SavedSet[]]>([
    ["counted by hand", [set({}), set({ position: 1 })]],
    ["timed by the app", [set({ measuredIn: "time", target: 30, done: 30, counted: "timer" })]],
    // Follow along is the person's own count: the camera was off (64b-ii).
    ["done with Follow along", [set({ counted: "hand", done: 10 })]],
    // The camera counts the goblet squat with no form rules of its own yet: no summary, so nothing judged.
    ["counted by the camera with no form rules (the Kettlebell Goblet Squat)", [set({ exercise: "kettlebell_goblet_squat", counted: "camera", camera: { done: 12, left: null, engineVersion: "1.0.0", summary: null } })]],
    // A hold is timed by the camera, never scored.
    ["a hold timed by the camera", [judged([], {}, { measuredIn: "time", target: 30, done: 30 })]],
    // The camera counted, then the person counted the rest of the set themselves before any rep was scored.
    ["a camera set with no rep it could score", [judged([], {}, { done: 4, camera: { done: 0, left: "chosen", engineVersion: "1.0.0", summary: { definitionVersion: 2, repScores: [], faultCounts: {}, watchedMs: 2_000, tempoMsAvg: null, romStats: null, view: "unknown" } } })]],
    ["no sets at all", []],
  ])("%s", (_, done) => {
    expect(done.map(formSetOfSaved).every((s) => s.score === null)).toBe(true);
    expect(boxOf(done)).toBeNull();
    // Nor a score on any set or exercise of the Sets tab.
    const blocks = exerciseBlocks(done, [], [], "metric");
    expect(blocks.flatMap((b) => b.sets.map((s) => s.form))).toEqual(done.map(() => ""));
    expect(blocks.map((b) => b.line).join()).not.toMatch(/Form/);
  });

  it.each([null, -1, 101, 88.5, Number.NaN])("no grade for %s, never a D", (score) => {
    expect(formGrade(score)).toBeNull();
    expect(gradeWords(score)).toBeNull();
    expect(formBox(score, [{ exercise: "squat", score: 88, check: { repsJudged: 12, mistakes: {} }, numbers: null }], nameOf, appMistake)).toBeNull();
  });

  // Round one, H1: the camera counts a mistake in a rep it refused, and a refused rep has no score. A set whose every rep was
  // refused for the chest dropping kept its mistakes and no score; beside a clean set the box said none was seen.
  it("a set whose every rep the camera refused for a mistake: its mistakes are said, never that every rep matched", () => {
    const clean = judged([92, 90, 91, 93, 90, 92, 91, 90, 92, 89], {}, { position: 0 });
    const refused = judged([], { lean_forward: 8 }, { position: 1, done: 8, camera: { done: 0, left: null, engineVersion: "1.0.0", summary: { definitionVersion: 2, repScores: [], faultCounts: { lean_forward: 8 }, watchedMs: 30_000, tempoMsAvg: null, romStats: null, view: "side" } } });
    const box = boxOf([clean, refused]);
    expect(box?.feedback).not.toEqual(expect.objectContaining({ kind: "none" }));
    expect(box).toEqual({
      score: 91,
      grade: "Grade A+ · Excellent",
      line: "Squat · 2 sets with the camera",
      rows: null,
      feedback: { kind: "mistakes", rows: [{ key: "squat:lean_forward", name: "Leaning too far forward", line: "Keep your chest up.", reps: "8 reps" }] },
    });
    // And beside a set with mistakes of its own, its reps are added, never dropped.
    expect(boxOf([judged([80, 70], { lean_forward: 1 }), refused])?.feedback).toMatchObject({ rows: [{ name: "Leaning too far forward", reps: "9 reps" }] });
  });

  it("History: a workout with no score has no box, whatever its sets say", () => {
    expect(formBox(null, [{ exercise: "squat", score: 88, check: null, numbers: null }], nameOf, appMistake)).toBeNull();
  });
});

describe("the grade: the old web's ladder, at every edge", () => {
  it.each([
    [100, "A+", "Excellent"],
    [90, "A+", "Excellent"],
    [89, "A", "Great"],
    [80, "A", "Great"],
    [79, "B", "Good"],
    [70, "B", "Good"],
    [69, "C", "Needs work"],
    [60, "C", "Needs work"],
    [59, "D", "Keep practicing"],
    // A real zero is a D: the camera judged every rep and none was good.
    [0, "D", "Keep practicing"],
  ])("%d is %s, %s", (score, grade, word) => {
    expect(formGrade(score)).toMatchObject({ grade, word });
    expect(gradeWords(score)).toBe(`Grade ${grade} · ${word}`);
  });

  it("is the old website's own, letter for letter (formGrade in its gamificationApi.js, deleted 2026-12-07)", () => {
    expect(FORM_GRADES.map((g) => [g.least, g.grade, g.word])).toEqual([
      [90, "A+", "Excellent"],
      [80, "A", "Great"],
      [70, "B", "Good"],
      [60, "C", "Needs work"],
      [0, "D", "Keep practicing"],
    ]);
  });
});

describe("the box after a workout of squats the camera judged", () => {
  // Three sets of twelve, the camera seeing the chest drop in five reps and the knees cave in two.
  const done = [
    judged([95, 92, 90, 91, 94, 93, 90, 88, 92, 91, 89, 87], { lean_forward: 2 }, { position: 0 }),
    judged([90, 88, 85, 92, 87, 90, 86, 89, 91, 88, 85, 87], { lean_forward: 3, knees_cave_in: 1 }, { position: 1 }),
    judged([86, 84, 85, 88, 83, 86, 84, 85, 87, 86, 84, 82], { knees_cave_in: 1 }, { position: 2 }),
  ];

  it("its score is the server's own rule: each set's mean of its reps, then the mean of the sets", () => {
    const scores = done.map((s) => setFormScore(s.camera?.summary?.repScores ?? []));
    expect(scores).toEqual([91, 88, 85]);
    expect(boxOf(done)).toMatchObject({ score: 88, grade: "Grade A · Great", line: "Squat · 3 sets with the camera" });
  });

  it("names each mistake as the squat's camera file does, with what to do, the most reps first", () => {
    expect(boxOf(done)?.feedback).toEqual({
      kind: "mistakes",
      rows: [
        { key: "squat:lean_forward", name: "Leaning too far forward", line: "Keep your chest up.", reps: "5 reps" },
        { key: "squat:knees_cave_in", name: "Knees caving inward", line: "Keep your knees in line with your toes.", reps: "2 reps" },
      ],
    });
  });

  it("the words come from the camera file the app carries, never typed again here", () => {
    const lean = squatCamera.mistakes.find((m) => m.id === "lean_forward");
    const knees = squatCamera.mistakes.find((m) => m.id === "knees_cave_in");
    expect(mistakeFrom(cameraFileOf("squat"), "lean_forward")).toEqual({ name: lean?.name, line: lean?.refused?.words });
    expect(mistakeFrom(cameraFileOf("squat"), "knees_cave_in")).toEqual({ name: knees?.name, line: knees?.coach && "words" in knees.coach ? knees.coach.words : null });
  });

  it("a set with no mistake seen and a full score: that its reps matched, never that the form was great, which the score does not know", () => {
    expect(boxOf([judged([100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100], {})])).toMatchObject({
      score: 100,
      grade: "Grade A+ · Excellent",
      line: "Squat · 1 set with the camera",
      rows: null,
      feedback: { kind: "none", words: "Your reps matched your best ones." },
    });
    // One rep of twelve at 95 rounds away to 100, so the words never speak of every rep.
    expect(boxOf([judged([100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 95], {})])).toMatchObject({ score: 100, feedback: { words: "Your reps matched your best ones." } });
    // One rep has nothing to match: its score, and no line.
    expect(boxOf([judged([100], {})])).toMatchObject({ score: 100, feedback: null });
    expect(boxOf([judged([100], {}), judged([100], {}, { position: 1 })])?.feedback).toBeNull();
    expect(boxOf([judged([100], {}), judged([100, 100], {}, { position: 1 })])?.feedback).toEqual({ kind: "none", words: "Your reps matched your best ones." });
  });

  // Since 65i-a a score falls where a rep was shallower, rushed or less steady than the set's best, with no mistake to name.
  it("a score under 100 with no mistake seen says so, never that every rep matched", () => {
    const words = { kind: "none", words: "Some reps did not match your best ones." };
    expect(boxOf([judged([100, 100, 100, 75, 50], {})])).toMatchObject({ score: 85, grade: "Grade A · Great", feedback: words });
    // One such set of two is enough, and a jump squat, whose mistakes the camera does not check, reads the same.
    expect(boxOf([judged([100, 100], {}), judged([100, 60], {}, { position: 1, exercise: "squat_jump" })])?.feedback).toEqual(words);
    // Where a mistake was seen it is the mistake that is named.
    expect(boxOf([judged([100, 60], { knees_cave_in: 1 })])?.feedback).toMatchObject({ kind: "mistakes" });
  });

  it("a mistake in one rep says 1 rep", () => {
    expect(boxOf([judged([80, 70], { knees_cave_in: 1 })])?.feedback).toMatchObject({ rows: [{ reps: "1 rep" }] });
  });

  it("only the judged sets are counted and named: a set by hand and the goblet squat's camera set beside them change nothing", () => {
    const mixed = [
      set({ position: 0 }),
      judged([90, 90], { lean_forward: 1 }, { position: 1 }),
      set({ position: 2, exercise: "kettlebell_goblet_squat", counted: "camera", camera: { done: 12, left: null, engineVersion: "1.0.0", summary: null } }),
    ];
    expect(boxOf(mixed)).toMatchObject({ score: 90, line: "Squat · 1 set with the camera", feedback: { rows: [{ name: "Leaning too far forward", reps: "1 rep" }] } });
    // A camera set the camera judged with no rep scored (Count this set myself before the first) is a set with the camera too.
    const left = judged([], {}, { position: 3, done: 6, camera: { done: 0, left: "chosen", engineVersion: "1.0.0", summary: { definitionVersion: 2, repScores: [], faultCounts: {}, watchedMs: 3_000, tempoMsAvg: null, romStats: null, view: "unknown" } } });
    expect(boxOf([...mixed, left])).toMatchObject({ score: 90, line: "Squat · 2 sets with the camera" });
  });

  // Round one, L1: a low score is never lit in the colour the app uses for good.
  it.each([
    [100, "ledGreen"],
    [80, "ledGreen"],
    [79, "ledAmber"],
    [60, "ledAmber"],
    [59, "ledRed"],
    [0, "ledRed"],
  ] as const)("a score of %d is lit %s", (score, colour) => {
    expect(gradeLight(score)).toBe(colour);
  });

  it("each set's own score on the Sets tab, and the exercise's beside its sets", () => {
    const blocks = exerciseBlocks([...done, set({ exercise: "plank", position: 3, measuredIn: "time", target: 30, done: 30, counted: "timer" })], [], [], "metric");
    expect(blocks.map((b) => b.line)).toEqual(["3 sets · Form score 88", "1 set"]);
    expect(blocks[0]?.sets.map((s) => s.form)).toEqual(["91", "88", "85"]);
    expect(blocks[1]?.sets.map((s) => s.form)).toEqual([""]);
  });

  it("an exercise with weight keeps its lifted line, the score after it", () => {
    const blocks = blocksOf(
      [
        { exercise: "squat", measuredIn: "reps", target: 10, done: 10, weightGrams: 40_000, place: 0, formScore: 84 },
        { exercise: "squat", measuredIn: "reps", target: 10, done: 10, weightGrams: 40_000, place: 1, formScore: null },
      ],
      (e) => ({ name: nameOf(e), kind: "strength" }),
      [],
      "metric",
    );
    expect(blocks[0]?.line).toBe("2 sets · 800 kg lifted · Form score 84");
  });
});

describe("the box in History", () => {
  const hist = (over: Partial<HistorySet>): HistorySet => ({
    position: 0,
    exercise: "squat",
    exerciseName: "Squat",
    measuredIn: "reps",
    target: 12,
    done: 12,
    weightGrams: null,
    restSeconds: 60,
    durationMs: 40_000,
    counted: "camera",
    formScore: 88,
    formCheck: { repsJudged: 12, mistakes: { lean_forward: 5 } },
    quality: null,
    ...over,
  });

  it("the same box as after the workout, from what the server kept", () => {
    const sets = [hist({}), hist({ position: 1, formScore: null, formCheck: null, counted: "hand" })].map(formSetOfHistory);
    expect(formBox(88, sets, nameOf, appMistake)).toEqual({
      score: 88,
      grade: "Grade A · Great",
      line: "Squat · 1 set with the camera",
      rows: null,
      feedback: { kind: "mistakes", rows: [{ key: "squat:lean_forward", name: "Leaning too far forward", line: "Keep your chest up.", reps: "5 reps" }] },
    });
  });

  it("an old web workout of the camera: its score and grade, and nothing said of mistakes, never that there were none", () => {
    // The old web's engine named its own mistakes (knee_valgus, trunk_lean, shallow_depth); the server does not send them.
    const sets = [hist({ formScore: 76, formCheck: null })].map(formSetOfHistory);
    expect(formBox(76, sets, nameOf, appMistake)).toEqual({ score: 76, grade: "Grade B · Good", line: "Squat · 1 set with the camera", rows: null, feedback: null });
  });

  it("a set the server sends with mistakes and no rep scored is read as the phone reads it (round one, H1)", () => {
    const sets = [hist({ formScore: 90, formCheck: { repsJudged: 12, mistakes: {} } }), hist({ position: 1, formScore: null, formCheck: { repsJudged: 0, mistakes: { lean_forward: 8 } } })].map(formSetOfHistory);
    expect(formBox(90, sets, nameOf, appMistake)).toMatchObject({ line: "Squat · 2 sets with the camera", feedback: { kind: "mistakes", rows: [{ name: "Leaning too far forward", reps: "8 reps" }] } });
  });

  it("one set without what the camera saw is enough to say nothing of mistakes", () => {
    const sets: FormSet[] = [
      { exercise: "squat", score: 90, check: { repsJudged: 12, mistakes: {} }, numbers: null },
      { exercise: "squat", score: 80, check: null, numbers: null },
    ];
    expect(formBox(85, sets, nameOf, appMistake)?.feedback).toBeNull();
  });

  it("a workout whose sets kept no score of their own (an old import) shows its score with no line", () => {
    expect(formBox(64, [{ exercise: "squat", score: null, check: null, numbers: null }], nameOf, appMistake)).toEqual({ score: 64, grade: "Grade C · Needs work", line: null, rows: null, feedback: null });
  });

  it("a mistake the app's files do not hold is named by its id word, never dropped or called no mistake", () => {
    const sets: FormSet[] = [{ exercise: "squat", score: 70, check: { repsJudged: 10, mistakes: { heels_rise_early: 4 } }, numbers: null }];
    expect(formBox(70, sets, nameOf, appMistake)?.feedback).toEqual({ kind: "mistakes", rows: [{ key: "squat:heels_rise_early", name: "Heels rise early", line: null, reps: "4 reps" }] });
  });

  it("two exercises judged: both named, and each mistake says whose it is", () => {
    const sets: FormSet[] = [
      { exercise: "squat", score: 90, check: { repsJudged: 10, mistakes: { knees_cave_in: 2 } }, numbers: null },
      { exercise: "lunge", score: 80, check: { repsJudged: 8, mistakes: { knees_cave_in: 3 } }, numbers: null },
    ];
    expect(formBox(85, sets, nameOf, appMistake)).toEqual({
      score: 85,
      grade: "Grade A · Great",
      line: "Squat and Lunge · 2 sets with the camera",
      rows: null,
      feedback: {
        kind: "mistakes",
        rows: [
          { key: "lunge:knees_cave_in", name: "Knees cave in", line: "Lunge", reps: "3 reps" },
          { key: "squat:knees_cave_in", name: "Knees caving inward", line: "Squat · Keep your knees in line with your toes.", reps: "2 reps" },
        ],
      },
    });
  });
});
