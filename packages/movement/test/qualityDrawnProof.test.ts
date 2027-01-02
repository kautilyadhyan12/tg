// The form score sees what it is for (spec Part 2 §13.10.5; ROADMAP 65i-a): Kd's proper videos hold no long set and no tiring
// rep, so a rep done too shallow, too fast or unsteady is made from the person's own pictures (scripts/qualityDrawn.ts), and
// each must cost its own part and leave every other rep and part as it was. Then a long set of proper reps, the phone's own
// pictures, and Kd's wrong-form videos as they are.
import { describe, expect, it } from "vitest";
import type { Movement } from "@app/shared/movement";
import { qualityOf, type RepQuality, type RepResult } from "../src/index.js";
import type { Video } from "../scripts/bodyCheck.js";
import { elbowsForward, perRep } from "../scripts/mistakes.js";
import { proofList, readExercise, readMovement, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { phoneTable } from "../scripts/phoneCounts.js";
import { isProper, isWrongForm, setScore } from "../scripts/qualityCheck.js";
import { faster, held, over, shallower, shortOfTheTop, whenOf } from "../scripts/qualityDrawn.js";

const MOVEMENTS = new Map<string, Movement>();
const movementOf = (v: ProofVideo): Movement => {
  const name = v.entry.movement ?? "";
  const m = MOVEMENTS.get(name) ?? readMovement(name);
  MOVEMENTS.set(name, m);
  return m;
};
/** The reps counted, played from a copy of the video's pictures: what a run keeps by its pictures is let go with them, where
 *  kept for every long set at once it filled a test's 4 GB. */
const judgedOf = (movement: Movement, video: Video): readonly RepResult[] => runMovement(movement, { ...video, frames: [...video.frames] }).reps;
const repsOf = (movement: Movement, video: Video): RepResult[] => judgedOf(movement, video).filter((r) => r.verdict === "counted");
const PROPER = proofList().filter(isProper);
const FILMED = PROPER.map((v) => ({ v, movement: movementOf(v), reps: repsOf(movementOf(v), v.video) }));

type Part = "range" | "tempo" | "stability";
const PARTS: readonly Part[] = ["range", "tempo", "stability"];
const lost = (was: RepQuality | undefined, now: RepQuality | undefined, part: Part): number => (was?.[part] ?? 100) - (now?.[part] ?? 100);

/** Each proper set of `least` reps or more done `times` over, where the camera counts exactly those reps: where a video begins or
 *  ends part way through a rep, its joined copies make another rep between them, not the person's. */
const longSets = (least: number, times: number, of: (movement: string) => boolean = () => true) =>
  FILMED.filter((f) => f.reps.length >= least && of(f.movement.name)).flatMap(({ v, movement, reps }) => {
    const video = over(v.video, times);
    const all = judgedOf(movement, video);
    const run = all.filter((r) => r.verdict === "counted");
    return run.length === times * reps.length ? [{ label: v.video.label, movement, video, reps: run, all }] : [];
  });
type Long = ReturnType<typeof longSets>[number];
/** Every proper set of three reps or more, done twice over. */
const LONG = longSets(3, 2);

/** How many times the set's own pace its last rep takes, never under 1: a snatch held overhead as the video ends takes 1.7 of it, and only made as
 *  much faster again is it a rushed one (54t-iii; the score holds a rep against its set's pace, never against itself). */
const slowerThanItsSet = (f: Long, last: RepResult): number => {
  const times = f.reps.slice(0, -1).map((r) => r.end - r.start).sort((a, b) => a - b);
  return Math.max(1, (last.end - last.start) / (times[Math.floor(times.length / 2)] ?? Number.POSITIVE_INFINITY));
};

describe("one rep of a set done badly costs that rep its own part, and nobody else's", () => {
  it.each([
    ["three tenths less deep", "range", (f: Long, last: RepResult) => shallower(f.movement, f.video, [last], 0.7)],
    ["two and a half times as fast as the set's own pace", "tempo", (f: Long, last: RepResult) => faster(f.video, last, 2.5 * slowerThanItsSet(f, last))],
  ] as const)("the last rep of six or more done %s: its %s falls, in 85 sets of 100 or more", (_name, part, draw) => {
    const sets = LONG.flatMap((f) => {
      const last = f.reps[f.reps.length - 1];
      const run = last === undefined ? [] : repsOf(f.movement, draw(f, last));
      // Drawn past its movement's own line it is no rep of it, and has no score.
      return run.length !== f.reps.length ? [] : [{ label: f.label, was: qualityOf(f.reps, f.movement).reps, now: qualityOf(run, f.movement).reps }];
    });
    expect(sets.length).toBeGreaterThanOrEqual(55);
    const seen = sets.filter((s) => lost(s.was.at(-1), s.now.at(-1), part) >= 10);
    expect(seen.length / sets.length).toBeGreaterThanOrEqual(0.85);
    // Its other parts, and every part of the reps before it, stay what they were.
    const others = sets.flatMap((s) =>
      s.now.flatMap((q, k) => PARTS.flatMap((p) => (k === s.now.length - 1 && p === part ? [] : [{ at: `${s.label}, rep ${String(k + 1)}, ${p}`, by: lost(s.was[k], q, p) }]))),
    );
    expect(others.filter((o) => o.by > 5).length / others.length).toBeLessThan(0.01);
  });

  it("the elbows swinging forward in the second half of a set of curls or triceps extensions: the strict reps before lose nothing, and where the swing goes far enough stability falls, named by its rule", () => {
    const runs = longSets(2, 3, (m) => m === "curl" || m === "triceps-extension").flatMap((f) => {
      const late = f.reps.slice(Math.ceil(f.reps.length / 2));
      return [28, 44].flatMap((size) => {
        const video = { ...f.video, frames: elbowsForward(perRep(late.map((r) => ({ ...whenOf(r), size }))))(f.video.frames) };
        const run = repsOf(f.movement, video);
        return run.length !== f.reps.length ? [] : [{ label: f.label, from: f.reps.length - late.length, was: qualityOf(f.reps, f.movement), now: qualityOf(run, f.movement) }];
      });
    });
    expect(runs.length).toBeGreaterThanOrEqual(12);
    // Held against the set's best alone, the strict reps before the swing scored as little as 34.
    expect(runs.flatMap((s) => s.now.reps.slice(0, s.from).flatMap((q, k) => (PARTS.some((p) => lost(s.was.reps[k], q, p) > 0) ? [`${s.label}, rep ${String(k + 1)}`] : [])))).toEqual([]);
    const falls = runs.filter((s) => s.now.reps.slice(s.from).some((q) => (q.stability ?? 100) <= 93));
    expect(new Set(falls.map((s) => s.label)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(falls.map((s) => s.now.moved))).toEqual(new Set(["upper arm stays"]));
  });
});

describe("a set that gets worse from its fourth rep on is held to its first three, however many the later ones are (65k)", () => {
  /** At most four of a movement's long sets, so that the squat's do not decide it alone and the proof stays short. */
  const FEW = LONG.filter((f, k) => LONG.slice(0, k).filter((x) => x.movement.name === f.movement.name).length < 4);
  /** What the later reps of each of these sets, drawn worse, now score for range, and what its first three lost by it. */
  const worse = (sets: readonly Long[], draw: (f: Long, late: readonly RepResult[]) => Video) =>
    sets.flatMap((f) => {
      const run = runMovement(f.movement, draw(f, f.reps.slice(3))).reps;
      // Stopped too far short of the top the next is no rep of its own, nor is one drawn past its movement's line.
      if (run.filter((r) => r.verdict === "counted").length !== f.reps.length) return [];
      const [was, now] = [qualityOf(f.reps, f.movement).reps, qualityOf(run, f.movement).reps];
      return [{ label: f.label, late: now.slice(3), first: now.slice(0, 3).flatMap((q, k) => (PARTS.some((p) => lost(was[k], q, p) > 2) ? [`${f.label}, rep ${String(k + 1)}`] : [])) }];
    });

  /** The sets none of whose later reps lost as much as a tenth, of those with one that was compared. */
  const unseen = (sets: ReturnType<typeof worse>, asked: (q: RepQuality) => boolean): string[] =>
    sets.filter((s) => s.late.some(asked) && s.late.filter(asked).every((q) => q.range > 90)).map((s) => s.label);

  it("every later rep three tenths less deep: seven in ten of them lose 10 points or more (415 of 487 lost nothing before), the first three nothing", () => {
    const sets = worse(FEW, (f, late) => shallower(f.movement, f.video, late, 0.7));
    expect(sets.length).toBeGreaterThanOrEqual(25);
    const late = sets.flatMap((s) => s.late);
    expect(late.filter((q) => q.range <= 90).length / late.length).toBeGreaterThan(0.7);
    expect(sets.flatMap((s) => s.first)).toEqual([]);
    // And set by set: seven in ten of them all still let two whole sets of curls through at 100 (round one, H1). The lunger's legs take
    // turns, so the set's fourth rep is that leg's third, too early to say which were the good ones; the deadlifter works into his set
    // (0.65, 0.68, 0.75, then 0.78 as filmed), and three tenths less than that is still nine tenths of his first ones.
    expect(unseen(sets, () => true)).toEqual(["fresh_lunge_forward_kettlebell_0", "fresh_romanian_deadlift_dumbbell_0"]);
  });

  // Round one, H1: scored on the arm each rep was told as, they scored 100 and 99, the reps told as the second arm held to its own tired ones.
  it.each([["preacher_curl_ez_bar_1"], ["preacher_curl_ez_bar_2"]] as const)("%s: both arms on one bar, each rep told as whichever arm went further, five times over and tired from the fourth rep on", (label) => {
    const f = FILMED.find((x) => x.v.video.label === label);
    if (f === undefined) throw new Error(`no ${label}`);
    const video = over(f.v.video, 5);
    const reps = repsOf(f.movement, video);
    const run = judgedOf(f.movement, shallower(f.movement, video, reps.slice(3), 0.7));
    const counted = run.filter((r) => r.verdict === "counted");
    expect(counted).toHaveLength(reps.length);
    expect(new Set(counted.slice(3).map((r) => r.drive.arm))).toEqual(new Set(["left", "right"]));
    const [was, now] = [qualityOf(judgedOf(f.movement, video), f.movement), qualityOf(run, f.movement)];
    expect([setScore(was), now.reps.slice(0, 3).map((q) => q.range)]).toEqual([100, [100, 100, 100]]);
    expect(now.reps.slice(3).filter((q) => q.range <= 90).length / (counted.length - 3)).toBeGreaterThan(0.6);
    expect(setScore(now)).toBeLessThan(85);
  });

  it.each([
    ["passed in three tenths of a second, as somebody hurrying does", 300, FEW, 40],
    ["held there as long as they had been above it, the lifts of the arms", null, FEW.filter((f) => ["curl", "triceps-extension", "bench-press", "overhead-press"].includes(f.movement.name)), 20],
  ] as const)("every later rep stopping a quarter short of the top on its way back, %s: seven in ten of those followed by another lose 10 points or more, the first three nothing", (_name, quick, of, least) => {
    const sets = worse(of, (f, late) => shortOfTheTop(f.movement, f.video, late, 0.25, f.all, quick));
    const late = sets.flatMap((s) => s.late.filter((q) => q.back !== null));
    expect(late.length).toBeGreaterThanOrEqual(least);
    expect(late.filter((q) => q.range <= 90).length / late.length).toBeGreaterThan(0.7);
    expect(sets.flatMap((s) => s.first)).toEqual([]);
    expect(unseen(sets, (q) => q.back !== null)).toEqual([]);
  });
});

describe("the first reps of a set are never made poor by how the later ones were done", () => {
  it("every rep from the fourth on held at its furthest for 2 s (the bar rested on the floor, a squat paused): no first rep loses more than a point or two at the edge of its room, and no set scores under 90", () => {
    const sets = LONG.flatMap((f) => {
      const run = repsOf(f.movement, held(f.video, f.reps.slice(3), 2000));
      // Held for longer than a rep of its movement may take, or past one of its lines, it is no rep of it.
      return run.length !== f.reps.length ? [] : [{ label: f.label, was: qualityOf(f.reps, f.movement), now: qualityOf(run, f.movement), slower: (run[4]?.end ?? 0) - (run[4]?.start ?? 0) - ((f.reps[4]?.end ?? 0) - (f.reps[4]?.start ?? 0)) }];
    });
    expect(sets.length).toBeGreaterThanOrEqual(60);
    // They really were held.
    expect(sets.filter((s) => s.slower > 1500).length / sets.length).toBeGreaterThan(0.9);
    expect(sets.flatMap((s) => s.now.reps.slice(0, 3).flatMap((q, k) => (PARTS.some((p) => lost(s.was.reps[k], q, p) > 2) ? [`${s.label}, rep ${String(k + 1)}`] : [])))).toEqual([]);
    expect(sets.filter((s) => (setScore(s.now) ?? 0) < 90).map((s) => `${s.label} ${String(setScore(s.now))}`)).toEqual([]);
  });
});

describe("a long set of a person's own proper reps scores as a short one", () => {
  it("every proper set done four times over, two seconds' stand between: none under 90 but the video that jumps and one cut short, and none under 95 but two more", () => {
    const sets = longSets(1, 4).map((f) => ({ label: f.label, reps: f.reps.length, score: setScore(qualityOf(f.reps, f.movement)) ?? 0 }));
    expect(sets.length).toBeGreaterThanOrEqual(155);
    expect(sets.filter((s) => s.reps >= 8).length).toBeGreaterThanOrEqual(90);
    // The hip thrust's video is cut before her hips are all the way down from the second thrust (106 degrees at its last picture, 84
    // between her two): done over and over, every second thrust does stop a quarter short of the way back (65k).
    expect(sets.filter((s) => s.score < 90).map((s) => s.label)).toEqual(["hip_thrust_smith_1 0-8.2 s", "front_raise_plate_3 1.65-7 s"]);
    // And every one under 95 by its name, not only so many.
    // The plate-loaded row's first row, begun with a play button over him, goes less far than his others (54o-i).
    expect(sets.filter((s) => s.score < 95).map((s) => `${s.label}: ${String(s.score)}`)).toEqual([
      "fresh_lunge_forward_plate 3.1-15.1 s: 92",
      "hip_thrust_smith_1 0-8.2 s: 86",
      "front_raise_plate_3 1.65-7 s: 85",
      "row_plate_4 0-16.2 s: 94",
    ]);
  });
});

describe("on the phone's own pictures", () => {
  it("every proper set the phone read scores within 5 points of the laptop's, 98 in 100, and none but one under 80", () => {
    const rows = [...MOVEMENTS.values()].flatMap((movement) => {
      return phoneTable(movement, PROPER.filter((v) => v.entry.movement === movement.name).map((v) => v.entry)).flatMap((r) => {
        if (r.phone === null) return [];
        const [laptop, phone] = [setScore(qualityOf(r.laptop.reps, movement)), setScore(qualityOf(r.phone.reps, movement))];
        return laptop === null || phone === null ? [] : [{ label: r.label, laptop, phone }];
      });
    });
    expect(rows.length).toBeGreaterThanOrEqual(200);
    // The video that begins in the middle of a step (test/helpers/qualityProofs.ts).
    expect(rows.filter((r) => r.phone < 80).map((r) => r.label)).toEqual(["fresh_lunge_forward_kettlebell_2"]);
    // And every one under 90 by its name, not only so many: a proper set of curls the phone read at 80 passed as one in a hundred (65k).
    expect(rows.filter((r) => r.phone < 90).map((r) => r.label).sort()).toEqual(["fresh_lunge_forward_kettlebell_2", "front_raise_plate_3 1.65-7 s", "thruster_barbell_4 0.3-7.2 s"]);
    expect(rows.filter((r) => Math.abs(r.phone - r.laptop) <= 5).length / rows.length).toBeGreaterThan(0.98);
  });
});

describe("Kd's wrong-form videos, as they are: they are not the score's test (Kd, 2026-12-25)", () => {
  it("whatever of them the camera counts it reads as proper reps, so it scores as such; in two it counts none, and there is no score", () => {
    // But the reverse crunch whose hips stay on the bench (54q-i), which is no rep of any movement here.
    const rows = proofList().filter((v) => isWrongForm(v) && v.entry.movement !== null).map((v) => [v.video.label, setScore(qualityOf(runMovement(movementOf(v), v.video).reps, movementOf(v)))]);
    expect(Object.fromEntries(rows)).toEqual({
      curl_seated_dumbbell_wrong: 100,
      curl_incline_dumbbell_wrong: null,
      triceps_lying_ez_wrong: 100,
      triceps_lying_ez_wrong_1: null,
      "fly_incline_wrong 6.47-13.6 s": 100,
      // The bell pulled up to her chest, not to her hip (54o-i).
      "row_kettlebell_wrong 1.4-4.93 s": 100,
    });
  });

  it("the hip extension that leans back too far at the top loses for the mistake the camera checks", () => {
    const [wrong] = proofList().filter((v) => v.entry.movement === "hip-extension" && (v.entry.shows ?? []).length > 0);
    if (wrong === undefined) throw new Error("no video shows a hip extension's mistake");
    const movement = movementOf(wrong);
    const exercise = readExercise("hip_extension_45_degree", movement);
    const q = qualityOf(runMovement(movement, wrong.video, exercise).reps, movement);
    expect(q.reps.length).toBeGreaterThan(0);
    for (const r of q.reps) expect([r.technique !== null && r.technique < 60, r.score]).toEqual([true, r.technique]);
    expect(setScore(qualityOf(runMovement(movement, wrong.video).reps, movement))).toBe(100);
  });
});
