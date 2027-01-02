import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MEASURE_LIST, numbersOf } from "@app/movement";
import { setFormScore, workoutFormScore, type ExerciseForm, type HistorySet, type Movement, type SavedSet } from "@app/shared";
import { proofVideos } from "../../../packages/movement/scripts/movementCheck";
import { played } from "../../../packages/movement/scripts/qualityCheck";
import { partOfMeasure } from "../src/camera/bodyParts";
import { CAMERA_EXERCISES, cameraFileOf, coaches, movementOf } from "../src/camera/cameraExercises";
import { formBox, formSetOfHistory, formSetOfSaved, type FormSet } from "../src/screens/workout/formWords";
import { pastScores, RANGE_WORDS, reportOf, STOOD_MOST, whereWords, type RepNumbers, type ReportFiles } from "../src/screens/workout/formReport";

// An exercise's form report (ROADMAP 65i-c; spec Part 2 §13.10.4; Kd's drawing docs/design/phone/pages/form-report.webp).
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: tell them a good rep was poor, or show a number the camera never
// measured. So first: real people's proper sets, played through the engine as the phone plays them, and every way a rep can go
// unmeasured.

const filesOf = (exercise: string): ReportFiles => ({ movement: movementOf(exercise), camera: cameraFileOf(exercise) });

/** Twelve reps that all matched, each 2 s; changed by `over`. */
function numbers(reps: number, over: Partial<RepNumbers> = {}): RepNumbers {
  const all = <T,>(v: T): T[] => Array.from({ length: reps }, () => v);
  return {
    range: all(100),
    tempo: all(100),
    stability: all(100),
    technique: all(100),
    depth: all(100),
    back: all(100).map((v, i) => (i === reps - 1 ? null : v)),
    at: Array.from({ length: reps }, (_, i) => 1_000 + i * 2_500),
    outMs: all(1_000),
    backMs: all(1_000),
    steadyRule: null,
    short: {},
    ...over,
  };
}
/** A list with these reps' values changed; reps from 1, as a member counts them. */
const at = <T,>(list: readonly T[], changes: Readonly<Record<number, T>>): T[] => list.map((v, i) => changes[i + 1] ?? v);
const scoreOf = (q: RepNumbers): number[] => q.range.map((v, i) => Math.min(v, q.tempo[i] ?? 100, q.stability?.[i] ?? 100, q.technique?.[i] ?? 100));
const setOf = (q: RepNumbers | null, over: Partial<FormSet> = {}): FormSet => ({
  exercise: "barbell_back_squat",
  score: q === null ? null : setFormScore(scoreOf(q)),
  check: q === null ? null : { repsJudged: q.range.length, mistakes: {} },
  numbers: q,
  ...over,
});
const report = (sets: readonly FormSet[], exercise = sets[0]?.exercise ?? "", files: ReportFiles = filesOf(exercise)) => {
  const r = reportOf(exercise, sets, files);
  if (r === null) throw new Error("no report");
  return r;
};
const rows = (sets: readonly FormSet[], exercise?: string, files?: ReportFiles) => report(sets, exercise, files).stood.map((s) => (s.where === "" ? s.what : `${s.what} · ${s.where}`));
const held = (sets: readonly FormSet[]) => report(sets).held.map((h) => `${h.part} ${String(h.held)} of ${String(h.of)}`);
/** A rep's range at this share of the best, as the engine works it out with the squat's room of 0.1. */
const rangeAt = (share: number): number => Math.round(Math.max(0, Math.min(1, (share / 100 - 0.5) / 0.4)) * 100);

describe("the worst thing first: a good rep called poor, or a number the camera never measured", () => {
  // Kept videos through the engine: one proper set of each movement with two reps or more, and every kept proper set that has something to
  // say (reviews/65i-c/sweep.ts reads all 243), with what may be said of it, read off its own numbers by hand.
  const SAID: Readonly<Record<string, readonly string[]>> = {
    // Its first rep read 98 of 100: inside what the camera misreads, and it was told "16% less deep" (round one, H1).
    lunge_forward_kettlebell: ["Your reps came close to your best ones."],
    overhead_squat_pvc_6: ["Stance changed · Rep 5"],
    "fresh_lunge_forward_barbell_2 4.33-11.3 s": ["18% less deep · Rep 1"],
    // Its video jumps in the third rep.
    "front_raise_plate_3 1.65-7 s": ["Rushed · Rep 3"],
    "thruster_barbell_4 0.3-7.2 s": ["20% less deep · Rep 3"],
    calf_raise_dumbbell: ["Too short to count · 1 rep"],
  };
  const quiet = new Map<string, { exercise: string; files: ReportFiles; label: string; numbers: RepNumbers }>();
  const loud: { exercise: string; files: ReportFiles; label: string; numbers: RepNumbers }[] = [];
  for (const v of proofVideos()) {
    // By its camera file, never its Library page: a movement whose exercises still wait for their page is read too.
    const line = CAMERA_EXERCISES.find((e) => coaches(e) && "movement" in e.counts && e.counts.movement.name === v.entry.movement);
    if (line === undefined || line.camera === null || !("movement" in line.counts) || /wrong/.test(v.video.label)) continue;
    const exercise = line.camera.id;
    const movement = line.counts.movement;
    const files: ReportFiles = { movement, camera: line.camera };
    const known = v.video.label in SAID;
    if (!known && (v.video.frames.length > 400 || (quiet.get(movement.name)?.numbers.range.length ?? 0) >= 2)) continue;
    const n = numbersOf(played(movement, v, null).reps, movement, v.video.frames[0]?.t ?? 0);
    if (known) loud.push({ exercise, files, label: v.video.label, numbers: n });
    else if (n.range.length > (quiet.get(movement.name)?.numbers.range.length ?? 0)) quiet.set(movement.name, { exercise, files, label: v.video.label, numbers: n });
  }

  it("has a real set for nearly every movement, and every one that has something to say", () => {
    expect(quiet.size).toBeGreaterThanOrEqual(22);
    expect(loud.map((l) => l.label).sort()).toEqual(Object.keys(SAID).sort());
  });

  it.each([...quiet.values()].map((r) => [r.label, r] as const))("%s: a proper set, and nothing said against it", (_, r) => {
    const got = report([setOf(r.numbers, { exercise: r.exercise })], r.exercise, r.files);
    expect(got.stood.filter((s) => s.tone === "fault")).toEqual([]);
    expect(got.next).toBeNull();
    for (const h of got.held) expect([h.part, h.held]).toEqual([h.part, h.of]);
    expect(got.tags.filter((t) => !t.good)).toEqual([]);
  });

  it.each(loud.map((r) => [r.label, r] as const))("%s: only what its own numbers hold", (label, r) => {
    expect(rows([setOf(r.numbers, { exercise: r.exercise })], r.exercise, r.files)).toEqual(SAID[label]);
  });

  it.each<[string, Partial<RepNumbers>]>([
    ["one of ten at 90 in 100 of the best, which costs it 1 point", { depth: at(numbers(10).depth, { 5: 90 }), range: at(numbers(10).range, { 5: 99 }) }],
    ["one that came back 88 in 100", { back: at(numbers(10).back ?? [], { 5: 88 }), range: at(numbers(10).range, { 5: 95 }) }],
    ["a pace and a foot that lost 5", { tempo: at(numbers(10).tempo, { 3: 95 }), stability: at(numbers(10).stability ?? [], { 8: 95 }), steadyRule: "feet stay down" }],
  ])("ten reps, %s: inside what the camera misreads, so no rep is named, counted out or lit amber", (_, over) => {
    const got = report([setOf(numbers(10, over))]);
    expect(got.stood).toEqual([{ key: "quiet", what: "Your reps came close to your best ones.", where: "", tone: "good" }]);
    expect(got.next).toBeNull();
    expect(got.held.map((h) => h.held)).toEqual([10, 10, 10, 10]);
    expect(got.tags.every((t) => t.good)).toBe(true);
  });

  it("and one that lost 6 is told", () => {
    expect(rows([setOf(numbers(10, { depth: at(numbers(10).depth, { 5: 87 }), range: at(numbers(10).range, { 5: 94 }) }))])).toEqual(["13% less deep · Rep 5"]);
  });

  it("twelve reps that matched: nothing stood out, nothing to do next time, every count whole", () => {
    const got = report([setOf(numbers(12))]);
    expect(got).toMatchObject({ score: 100, grade: "Grade A+ · Excellent", line: "1 set · 12 reps with the camera", next: null, reps: 12, unseen: false });
    expect(got.stood).toEqual([{ key: "quiet", what: "Every rep matched your best one.", where: "", tone: "good" }]);
    expect(got.held.map((h) => [h.part, h.held, h.of])).toEqual([["range", 12, 12], ["tempo", 12, 12], ["stability", 12, 12], ["technique", 12, 12]]);
    expect(got.tags.every((t) => t.good)).toBe(true);
  });

  it("a rep whose furthest point was not seen: no height and no time, left out of the counts, and never said to have matched", () => {
    const q = numbers(6);
    const gone = <T,>(list: readonly T[]): (T | null)[] => list.map((v, i) => (i === 3 ? null : v));
    const lost = { ...q, depth: gone(q.depth), back: gone(q.back ?? []), outMs: gone(q.outMs), backMs: gone(q.backMs) };
    const got = report([setOf(lost)]);
    expect(got.sets[0]?.waves?.[3]).toMatchObject({ depth: null, back: null, outMs: null, backMs: null });
    expect(got.held.map((h) => [h.part, h.of])).toEqual([["range", 5], ["tempo", 5], ["stability", 6], ["technique", 6]]);
    expect(got.stood[0]?.what).toBe("Every rep the camera saw in full matched your best one.");
    expect(got.unseen).toBe(true);
  });

  it("a rep still out as the set ended has no time of its own: not counted for pace, never called slow", () => {
    const q = numbers(6);
    const got = report([setOf({ ...q, backMs: q.backMs.map((v, i) => (i === 5 ? null : v)), outMs: q.outMs.map((v, i) => (i === 5 ? 9_000 : v)) })]);
    expect(got.held.find((h) => h.part === "tempo")).toEqual({ part: "tempo", held: 5, of: 5 });
    expect(got.stood[0]?.what).toBe("Every rep matched your best one.");
  });

  it("sets too short to compare: one rep each has nothing to match, two reps no pace, three nothing held against what stayed still", () => {
    expect(rows([setOf(numbers(1)), setOf(numbers(1))])).toEqual(["Do 2 or more reps in a set to compare them."]);
    expect(held([setOf(numbers(1))])).toEqual(["technique 1 of 1"]);
    expect(held([setOf(numbers(2))])).toEqual(["range 2 of 2", "technique 2 of 2"]);
    expect(held([setOf(numbers(3))])).toEqual(["range 3 of 3", "tempo 3 of 3", "technique 3 of 3"]);
    // Each rep of a lunge or a curl may be the other side's, compared with its own side's alone, and which was whose is not kept.
    const lunge = (n: number) => held([setOf(numbers(n, { stability: null, technique: null }), { exercise: "barbell_forward_lunge" })]);
    expect([lunge(2), lunge(3), lunge(4)]).toEqual([[], ["tempo 3 of 3"], ["range 4 of 4", "tempo 4 of 4"]]);
    const curl = (n: number) => held([setOf(numbers(n, { technique: null }), { exercise: "barbell_curl" })]);
    expect([curl(6), curl(7)]).toEqual([["range 6 of 6", "tempo 6 of 6"], ["range 7 of 7", "tempo 7 of 7", "stability 7 of 7"]]);
  });

  it("points lost with no row to say why (a mistake whose name was not kept): never told that the reps came close (the re-check, N1)", () => {
    const q = numbers(8, { technique: at(numbers(8).technique ?? [], { 4: 50, 6: 50 }) });
    expect(report([setOf(q, { check: null })]).stood).toEqual([{ key: "quiet", what: "Some reps did not match your best ones.", where: "", tone: "note" }]);
  });

  it("nothing compared, nothing said to have matched: a lunge's two reps are one of each leg (N2), and eight reps nobody saw in full", () => {
    const lunge = (n: number) => rows([setOf(numbers(n, { stability: null, technique: null }), { exercise: "barbell_forward_lunge" })]);
    expect([lunge(2), lunge(3), lunge(4)]).toEqual([["Do more reps in a set to compare them."], ["Do more reps in a set to compare them."], ["Every rep matched your best one."]]);
    const gone = numbers(8).depth.map(() => null);
    expect(rows([setOf(numbers(8, { depth: gone, back: gone, outMs: gone, backMs: gone }))])).toEqual(["The camera did not see your reps in full."]);
  });

  it("a set of one rep beside a set of eight: that one rep matched no other, so not every rep did", () => {
    expect(rows([setOf(numbers(1)), setOf(numbers(8))])).toEqual(["Your reps matched your best ones."]);
  });

  it("an exercise the camera did not judge in the workout has no report", () => {
    expect(reportOf("squat", [setOf(null, { exercise: "squat" }), setOf(numbers(5))], filesOf("squat"))).toBeNull();
    // On, and nothing seen: no rep, no mistake, none too short.
    expect(reportOf("squat", [setOf(null, { exercise: "squat", check: { repsJudged: 0, mistakes: {} }, numbers: numbers(0) })], filesOf("squat"))).toBeNull();
  });

  it("a rep's wave is drawn stopping short on its way back only where the score found it so", () => {
    const waves = report([setOf(numbers(5, { back: [100, 96, 90, 89, null] }))]).sets[0]?.waves;
    expect(waves?.map((w) => w.back)).toEqual([100, 100, 100, 89, null]);
  });

  it("parts the movement does not have are left out, never shown as held", () => {
    expect(held([setOf(numbers(6, { stability: null, technique: null }))])).toEqual(["range 6 of 6", "tempo 6 of 6"]);
    // A rep the camera saw no mistake it could check in is not one of those that held Technique.
    expect(held([setOf(numbers(6, { technique: [100, null, 100, 50, null, 100] }))])).toContain("technique 3 of 4");
  });
});

// Kd's drawing: three sets of the barbell back squat, 34 reps.
describe("what stood out, over every class of case", () => {
  const twelve = numbers(12);
  const short = (reps: Readonly<Record<number, number>>, n = 12): RepNumbers => {
    const depth = at<number | null>(numbers(n).depth, reps);
    return numbers(n, { depth, range: depth.map((d) => rangeAt(d ?? 100)) });
  };

  it("the drawing's own workout: the knees first, then what cost the most, and three at the most", () => {
    const one = short({ 11: 85, 12: 80 });
    const two = { ...short({ 8: 86, 9: 84, 10: 82, 11: 78, 12: 74 }), technique: at(twelve.technique ?? [], { 9: 50, 10: 50, 11: 50, 12: 50 }) };
    const three = { ...short({ 8: 86, 9: 82, 10: 76 }, 10), tempo: at(numbers(10).tempo, { 4: 44 }), stability: at(numbers(10).stability ?? [], { 8: 60, 9: 50, 10: 40 }), steadyRule: "feet stay in place", technique: at(numbers(10).technique ?? [], { 10: 50 }) };
    const sets = [setOf(one), setOf(two, { check: { repsJudged: 12, mistakes: { knees_cave_in: 4 } } }), setOf(three, { check: { repsJudged: 10, mistakes: { knees_cave_in: 1 } } })];
    expect(rows(sets)).toEqual(["Knees caving inward · 5 reps", "19% less deep · Set 2, reps 8 to 12", "Feet shifted · Set 3"]);
    expect(report(sets)).toMatchObject({ next: "Keep your knees in line with your toes.", line: "3 sets · 34 reps with the camera", reps: 34 });
    expect(held(sets)).toEqual(["range 24 of 34", "tempo 33 of 34", "stability 31 of 34", "technique 29 of 34"]);
    expect(report(sets).tags).toEqual([
      { key: "range", label: "Range", part: "hips", good: false },
      { key: "stability", label: "Stability", part: "feet", good: false },
      { key: "mistake", label: "Knees", part: "knees", good: false },
    ]);
  });

  it.each<[string, FormSet[], string[], string | null]>([
    ["a fade", [setOf(short({ 10: 86, 11: 80, 12: 74 }))], ["20% less deep · Reps 10 to 12"], "Take every rep as deep as your best ones."],
    ["one rep short", [setOf(short({ 5: 80 }))], ["20% less deep · Rep 5"], "Take every rep as deep as your best ones."],
    ["two apart", [setOf(short({ 3: 80, 9: 80 }))], ["20% less deep · Reps 3 and 9"], "Take every rep as deep as your best ones."],
    ["uneven reps", [setOf(short({ 3: 80, 6: 80, 9: 80 }))], ["20% less deep · 3 reps"], "Take every rep as deep as your best ones."],
    ["not stood up between reps", [setOf(numbers(8, { back: [100, 100, 100, 80, 75, 100, 70, null], range: [100, 100, 100, 75, 63, 100, 50, 100] }))], ["Not stood all the way up · 3 reps"], "Stand all the way up after every squat."],
    ["both ends short in one rep: the one that cost it", [setOf(numbers(5, { depth: [100, 100, 100, 88, 100], back: [100, 100, 100, 60, null], range: [100, 100, 100, 25, 100] }))], ["Not stood all the way up · Rep 4"], "Stand all the way up after every squat."],
    ["the first rep the short one: never sent back to it", [setOf(short({ 1: 80 }))], ["20% less deep · Rep 1"], "Take every rep as deep as your best ones."],
    ["the first curl not lowered: its movement's words say \"your first reps\", so not those", [setOf(numbers(6, { technique: null, back: [70, 100, 100, 100, 100, null], range: [50, 100, 100, 100, 100, 100] }), { exercise: "barbell_curl" })], ["Not lowered all the way · Rep 1"], "Come back as far as in your best reps every time."],
    ["a later curl not lowered: its movement's own words", [setOf(numbers(6, { technique: null, back: [100, 100, 100, 70, 100, null], range: [100, 100, 100, 50, 100, 100] }), { exercise: "barbell_curl" })], ["Not lowered all the way · Rep 4"], "Lower the weight as far as you did in your first reps."],
    ["rushed", [setOf(numbers(6, { tempo: [100, 100, 100, 40, 100, 100] }))], ["Rushed · Rep 4"], "Keep the same pace on every rep."],
    // The squat has three such rules and the set keeps one name: which reps moved by it is not known, so none is named (round one, H3).
    ["what stays still moved in several reps, one of the movement's three rules", [setOf(numbers(8, { stability: [100, 100, 100, 100, 100, 80, 70, 60], steadyRule: "feet stay down" }))], ["Feet lifted"], "Keep your feet flat on the floor."],
    ["the same in the second set of two", [setOf(numbers(8)), setOf(numbers(8, { stability: [100, 100, 100, 80, 80, 100, 70, 60], steadyRule: "stance holds" }))], ["Stance changed · Set 2"], "Keep your feet the same width apart."],
    ["a curl's upper arm in four reps, and maybe its body in three others", [setOf(numbers(12, { technique: null, stability: [100, 100, 100, 80, 80, 80, 100, 100, 60, 50, 40, 30], steadyRule: "upper arm stays" }), { exercise: "barbell_curl" })], ["Upper arm moved"], "Keep your upper arm still as you curl."],
    ["the bench press has one such rule: its reps are known", [setOf(numbers(8, { technique: null, stability: [100, 100, 100, 100, 100, 80, 70, 60], steadyRule: "trunk still" }), { exercise: "incline_barbell_bench_press" })], ["Back moved · From rep 6"], "Keep your back flat and still."],
    ["and in one rep of the middle, which is that rule's alone", [setOf(numbers(8, { stability: [100, 100, 100, 100, 70, 100, 100, 100], steadyRule: "stance holds" }))], ["Stance changed · Rep 5"], "Keep your feet the same width apart."],
    ["a slower finish, which lowers nothing", [setOf(numbers(8, { outMs: [1000, 1000, 1100, 1100, 1200, 1400, 1500, 1500], backMs: [1000, 1000, 1100, 1100, 1200, 1400, 1500, 1500] }))], ["Slower finish · 3.0 s, from 2.0 s"], null],
    ["reps too short to count, in the coach's own words", [setOf(numbers(8, { short: { depth: 2 } }))], ["Too short to count · 2 reps"], "Go lower to count."],
    ["a mistake with no words of its own: the next line says what to do", [setOf(short({ 12: 80 }), { check: { repsJudged: 12, mistakes: { heels_rise_early: 3 } } })], ["Heels rise early · 3 reps", "20% less deep · Rep 12"], "Take every rep as deep as your best ones."],
    ["the worst set of several, by its number among all the sets", [setOf(null), setOf(short({ 12: 88 })), setOf(short({ 11: 75, 12: 75 }))], ["25% less deep · Set 3, reps 11 to 12"], "Take every rep as deep as your best ones."],
    ["every rep the camera refused for a mistake", [setOf(numbers(0), { score: null, check: { repsJudged: 0, mistakes: { lean_forward: 4 } } })], ["Leaning too far forward · 4 reps"], "Keep your chest up."],
  ])("%s", (_, sets, want, next) => {
    expect(rows(sets)).toEqual(want);
    expect(report(sets).next).toBe(next);
    expect(report(sets).stood.map((s) => s.tone)).toEqual(want.map((w) => (w.startsWith("Slower finish") ? "note" : "fault")));
  });

  it("never more than three, the mistakes and what cost the most kept", () => {
    const q = { ...short({ 11: 60, 12: 60 }), tempo: at(twelve.tempo, { 5: 90 }), stability: at(twelve.stability ?? [], { 9: 50 }), steadyRule: "feet stay down", short: { depth: 3 } };
    const got = rows([setOf(q, { check: { repsJudged: 12, mistakes: { lean_forward: 2 } } })]);
    expect(got).toEqual(["Leaning too far forward · 2 reps", "40% less deep · Reps 11 to 12", "Feet lifted · Rep 9"]);
    expect(got.length).toBe(STOOD_MOST);
  });

  it("a set of five is never told of a slower finish, nor a change the camera could have misread", () => {
    expect(rows([setOf(numbers(5, { outMs: [1000, 1000, 1000, 2000, 2000] }))])).toEqual(["Every rep matched your best one."]);
    expect(rows([setOf(numbers(8, { outMs: [500, 500, 500, 500, 500, 700, 700, 700], backMs: [500, 500, 500, 500, 500, 700, 700, 700] }))])).toEqual(["Every rep matched your best one."]);
    expect(rows([setOf(numbers(8, { outMs: [2000, 2000, 2000, 2000, 2000, 2300, 2300, 2300], backMs: [2000, 2000, 2000, 2000, 2000, 2300, 2300, 2300] }))])).toEqual(["Every rep matched your best one."]);
  });

  it("no score where the camera counted no rep, and the report says so", () => {
    expect(report([setOf(numbers(0), { score: null, check: { repsJudged: 0, mistakes: { lean_forward: 4 } } })])).toMatchObject({ score: null, grade: "No form score", line: "1 set · no reps counted", held: [] });
  });

  it("a set kept without its reps' numbers beside one with them: its score alone, and no claim that every rep matched", () => {
    const old = setOf(null, { score: 100, check: { repsJudged: 10, mistakes: {} } });
    const got = report([old, setOf(numbers(10))]);
    expect(got.sets.map((s) => [s.n, s.reps, s.score, s.waves?.length ?? null])).toEqual([[1, 10, 100, null], [2, 10, 100, 10]]);
    expect(got.stood[0]?.what).toBe("Your reps matched your best ones.");
    expect(report([{ ...old, score: 90 }, setOf(numbers(10))]).stood[0]).toMatchObject({ what: "Some reps did not match your best ones.", tone: "note" });
  });

  it("a set kept before how far a rep comes back was read (65i-b's) is read without it", () => {
    const before = Object.fromEntries(Object.entries(short({ 6: 80 })).filter(([part]) => part !== "back")) as RepNumbers;
    expect(before.back).toBeUndefined();
    expect(rows([setOf(before)])).toEqual(["20% less deep · Rep 6"]);
  });

  it("an exercise this copy of the app does not know: plain words, its names made readable, no tag", () => {
    const got = report([setOf({ ...short({ 6: 80 }), stability: at(twelve.stability ?? [], { 9: 90 }), steadyRule: "tail stays" }, { exercise: "moon_squat", check: { repsJudged: 12, mistakes: { tail_wags: 1 } } })]);
    expect(got.stood.map((s) => s.what)).toEqual(["Tail wags", "Went 20% less far", "Moved more"]);
    expect(got.tags).toEqual([]);
  });

  it.each<[Parameters<typeof whereWords>, string]>([
    [[2, [8, 9, 10], 12], "Set 2, reps 8 to 10"],
    [[null, [1], 12], "Rep 1"],
    [[3, [8, 9, 10], 10, true], "Set 3, from rep 8"],
    [[3, [10], 10, true], "Set 3, rep 10"],
    [[3, [7, 8], 10, true], "Set 3, reps 7 to 8"],
    [[null, [1, 4, 9, 10], 10, true], "4 reps"],
  ])("where: %j reads %s", (args, words) => {
    expect(whereWords(...args)).toBe(words);
  });
});

describe("the workout just done and the same one opened from History say the same", () => {
  it("the box and the report, from the set the phone saves and the set the server sends", () => {
    const q = numbers(6, { depth: [100, 100, 100, 100, 80, 78], range: [100, 100, 100, 100, 75, 70] });
    const saved: SavedSet = {
      exercise: "squat", position: 0, measuredIn: "reps", target: 6, done: 6, weightGrams: null, restSeconds: 60, durationMs: 20_000, counted: "camera",
      camera: { done: 6, left: null, engineVersion: "2.3.0", summary: { definitionVersion: 1, repScores: scoreOf(q), faultCounts: { lean_forward: 1 }, watchedMs: 20_000, tempoMsAvg: 2_000, romStats: null, view: "side", quality: { ...q, back: q.back ?? null } } },
    };
    const history: HistorySet = {
      position: 0, exercise: "squat", exerciseName: "Squat", measuredIn: "reps", target: 6, done: 6, weightGrams: null, restSeconds: 60, durationMs: 20_000, counted: "camera",
      formScore: setFormScore(scoreOf(q)), formCheck: { repsJudged: 6, mistakes: { lean_forward: 1 } }, quality: q,
    };
    const [now, then] = [[formSetOfSaved(saved)], [formSetOfHistory(history)]];
    expect(report(now, "squat")).toEqual(report(then, "squat"));
    const box = (sets: FormSet[]) => formBox(workoutFormScore(sets.map((s) => s.score)), sets, () => "Squat", () => null);
    expect(box(now)).toEqual(box(then));
    expect(box(now)).toEqual({ score: 91, grade: "Grade A+ · Excellent", line: "1 set with the camera", rows: [{ exercise: "squat", name: "Squat", line: "1 set · 6 reps", score: 91 }], feedback: null });
  });
});

describe("the Form box's rows", () => {
  const box = (sets: FormSet[]) => formBox(workoutFormScore(sets.map((s) => s.score)), sets, (e) => (e === "squat" ? "Squat" : e === "barbell_curl" ? "Barbell Curl" : "Barbell Back Squat"), () => null);

  it("a row for each exercise the camera judged, in the order done, each with its own score; none for one done by hand", () => {
    const got = box([setOf(numbers(12)), setOf(null, { exercise: "plank" }), setOf(numbers(10), { exercise: "barbell_curl", score: 90 }), setOf(numbers(12), { score: 80 })]);
    expect(got).toMatchObject({ score: 90, line: "2 exercises · 3 sets with the camera" });
    expect(got?.rows).toEqual([
      { exercise: "barbell_back_squat", name: "Barbell Back Squat", line: "2 sets · 24 reps", score: 90 },
      { exercise: "barbell_curl", name: "Barbell Curl", line: "1 set · 10 reps", score: 90 },
    ]);
  });

  it("an exercise whose every rep was refused for a mistake keeps its row, with no score", () => {
    const got = box([setOf(numbers(12)), setOf(numbers(0), { exercise: "squat", score: null, check: { repsJudged: 0, mistakes: { lean_forward: 3 } } })]);
    expect(got?.rows?.[1]).toEqual({ exercise: "squat", name: "Squat", line: "1 set · no reps counted", score: null });
  });

  it("a workout kept without its reps' numbers has the box it had", () => {
    expect(box([setOf(null, { score: 88, check: { repsJudged: 12, mistakes: {} } })])).toMatchObject({ rows: null, feedback: { kind: "none" } });
  });
});

describe("the exercise's last workouts", () => {
  const form = (scores: readonly number[], limitedToDays: number | null = null): ExerciseForm => ({ exercise: "squat", limitedToDays, workouts: scores.map((score, i) => ({ workoutId: `00000000-0000-4000-8000-00000000000${String(i)}`, startedAt: "2026-12-20T10:00:00Z", day: `2026-12-2${String(i)}`, score })) });
  const id = (i: number) => `00000000-0000-4000-8000-00000000000${String(i)}`;
  const day = (d: string) => `${String(Number(d.slice(8)))} Dec`;

  it.each<[string, number[], number, string | null, boolean]>([
    ["better", [84, 89], 1, "5 more than last time", false],
    ["worse", [89, 84], 1, "5 less than last time", true],
    ["the same", [84, 84], 1, "The same as last time", false],
    ["the first the server has: no guess at one before it", [84, 89], 0, null, false],
    ["not among them (an older workout, or one not saved yet)", [84, 89], 5, null, false],
    ["the only one", [84], 0, null, false],
  ])("%s", (_, scores, here, words, less) => {
    const got = pastScores(form(scores), id(here), scores[here] ?? null, "2026-12-29", day);
    expect(got.change).toEqual(words === null ? null : { words, less });
    expect(got.scores.filter((s) => s.here).map((s) => s.workoutId)).toEqual(here < scores.length ? [id(here)] : []);
  });

  it("the server's score for this workout is another than the one shown (a set whose numbers it never got): nothing is said of a change", () => {
    expect(pastScores(form([84, 89]), id(1), 92, "2026-12-29", day).change).toBeNull();
    expect(pastScores(form([84, 89]), id(1), null, "2026-12-29", day).change).toBeNull();
  });

  it("today is said as Today, another day by its date", () => {
    expect(pastScores(form([84, 89]), id(1), 89, "2026-12-21", day).scores.map((s) => s.day)).toEqual(["20 Dec", "Today"]);
  });
});

describe("the words are there for every exercise the camera scores", () => {
  const FOLDER = join(import.meta.dirname, "..", "..", "..", "packages", "movement", "movements");
  const scored = readdirSync(FOLDER).map((f) => JSON.parse(readFileSync(join(FOLDER, f), "utf8")) as Movement).filter((m) => (m as { quality?: unknown }).quality !== undefined);

  it.each(scored.map((m) => [m.name, m] as const))("%s says how a rep fell short of the best, short enough for its line, and what to do", (name, m) => {
    const words = RANGE_WORDS[name];
    expect(words).toBeDefined();
    expect(words?.said("19%").length).toBeLessThanOrEqual(22);
    expect(words?.next).toMatch(/^[A-Z][^.]+\.$/);
    expect(partOfMeasure(m.drive.measure)).not.toBeNull();
  });

  it("no words for how far a rep went send the person to their first reps, one of which may be the short one", () => {
    expect(Object.entries(RANGE_WORDS).filter(([, w]) => /first/.test(w.next))).toEqual([]);
  });

  it("and none for a movement that is not there", () => {
    expect(Object.keys(RANGE_WORDS).sort()).toEqual(scored.map((m) => m.name).sort());
  });

  it("every measure the engine has is about a part of the body", () => {
    expect(MEASURE_LIST.filter((m) => partOfMeasure(m.name) === null)).toEqual([]);
  });

  /** Where a coach would point for each movement: what moves, and what stays still; read off the movements themselves, not the code. */
  const POINTS: Readonly<Record<string, readonly [string, string | null]>> = {
    squat: ["hips", "feet"], lunge: ["hips", null], "squat-jack": ["hips", null], "squat-jump": ["hips", "feet"], thruster: ["hips", "feet"], "step-up": ["hips", null], "hip-thrust": ["hips", "shoulders"],
    deadlift: ["shoulders", null], "good-morning": ["shoulders", "knees"], "hip-extension": ["trunk", "knees"], swing: ["trunk", "hips"], "kettlebell-snatch": ["trunk", null], "sit-up": ["trunk", "knees"],
    "bench-press": ["elbows", "trunk"], "chest-fly": ["elbows", "trunk"], "front-raise": ["elbows", "knees"], "overhead-press": ["elbows", "knees"], "push-press": ["elbows", null], "sots-press": ["elbows", null],
    "machine-fly": ["hands", "trunk"],
    "machine-press": ["elbows", "trunk"],
    "bent-over-row": ["elbows", "trunk"],
    "seated-row": ["elbows", "trunk"],
    "leg-extension": ["knees", null],
    "lying-leg-curl": ["knees", null],
    "standing-leg-curl": ["knees", null],
    "leg-press": ["knees", "trunk"],
    dip: ["elbows", "hands"],
    "leg-raise": ["knees", "hands"],
    "reverse-crunch": ["hips", null],
    halo: ["elbows", "trunk"],
    "pass-through": ["hands", "trunk"],
    "reverse-fly": ["elbows", "trunk"],
    burpee: ["shoulders", null],
    curl: ["hands", "elbows"], "triceps-extension": ["hands", "elbows"], clean: ["hands", null], "high-pull": ["hands", null], "clean-and-jerk": ["hands", null], snatch: ["hands", null], "squat-snatch": ["hands", null], "snatch-balance": ["hips", null], "calf-raise": ["feet", "knees"],
  };

  it("every exercise's picture is tagged at the part that moves and the part that stays still, each green when all held", () => {
    for (const e of CAMERA_EXERCISES) {
      if (e.libraryId === null || !coaches(e)) continue;
      const m = movementOf(e.libraryId);
      const q = numbers(8, { stability: m?.quality.steady.length === 0 ? null : numbers(8).stability, technique: null });
      const [moves, still] = POINTS[m?.name ?? ""] ?? ["?", "?"];
      expect(report([setOf(q, { exercise: e.libraryId })]).tags, e.libraryId).toEqual([
        { key: "range", label: "Range", part: moves, good: true },
        ...(still === null ? [] : [{ key: "stability", label: "Stability", part: still, good: true }]),
      ]);
    }
  });

  const mistakeTag = (exercise: string, q: RepNumbers, mistakes: Record<string, number> = {}) => report([setOf(q, { exercise, check: { repsJudged: q.range.length, mistakes } })]).tags.find((t) => t.key === "mistake");
  const half = (n: number) => numbers(n, { technique: at(numbers(n).technique ?? [], { 4: 50 }) });

  it("an exercise that checks one mistake: its part green where every rep held it, amber where one did not", () => {
    expect(mistakeTag("barbell_curl", numbers(8))).toEqual({ key: "mistake", label: "Elbows", part: "elbows", good: true });
    expect(mistakeTag("sumo_squat", numbers(8))).toEqual({ key: "mistake", label: "Knees", part: "knees", good: true });
    expect(mistakeTag("barbell_forward_lunge", numbers(8, { stability: null }))).toMatchObject({ label: "Upper body", good: true });
    expect(mistakeTag("barbell_curl", half(8), { elbows_drift: 1 })).toMatchObject({ label: "Elbows", good: false });
    // Technique lost and what the camera saw not kept: never green (round one, L1).
    expect(mistakeTag("barbell_curl", half(8))).toMatchObject({ good: false });
  });

  it("one that checks a mistake from the front and another from the side: from one place the camera saw one of them, so neither is lit green (round one, H2)", () => {
    const two = CAMERA_EXERCISES.filter((e) => (e.camera?.mistakes ?? []).filter((x) => x.camera === "checked").length > 1).flatMap((e) => e.libraryId ?? []);
    expect(two.length).toBeGreaterThanOrEqual(12);
    for (const exercise of two) expect(mistakeTag(exercise, numbers(8)), exercise).toBeUndefined();
    // Made, it was seen.
    expect(mistakeTag("prisoner_squat", half(8), { knees_cave_in: 1 })).toMatchObject({ label: "Knees", good: false });
    expect(mistakeTag("prisoner_squat", half(8), { lean_forward: 1 })).toMatchObject({ label: "Upper body", good: false });
  });

  it("a mistake the exercise's file does not hold: its row, and no tag at another's part (round one, L1)", () => {
    expect(mistakeTag("barbell_curl", half(8), { elbows_flare: 3 })).toBeUndefined();
  });
});
