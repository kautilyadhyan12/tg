// The push press and the jerks (ROADMAP 54s-i; spec Part 2 §12.5 "As built, the push press and the jerks"): Kd's Barbell Push
// Press, Kettlebell Push Press, Barbell Push Jerk and Barbell Split Jerk folders, one movement (measured 2026-12-11: from the rack
// the knees dip and drive and the arms finish straight overhead; a jerk bends the knees again, or splits the feet, to catch the
// bar), read on the arm raised higher, since Kd's kettlebell push presses press one bell with one arm. The worst thing: a proper
// push press or jerk not counted, or wrongly told to change its form, or a strict press, a squat or a lunge counted as one. The
// real videos first; then each rule the job added, drawn on its own by its own name.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const PUSH_PRESS = readMovement("push-press");
const STRICT_PRESS = readMovement("overhead-press");
const VIDEOS = proofVideos();
/** Each exercise and the sets of its own folder, by their labels in the proof. */
const FILES = {
  barbell_push_press: /^push_press_barbell_/,
  kettlebell_push_press: /^(push_press_kettlebell_|fresh_push_press_kettlebell|overhead_press_kettlebell_1)/,
  barbell_push_jerk: /^push_jerk_barbell_/,
  barbell_split_jerk: /^split_jerk_barbell_/,
} as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judged = VIDEOS.filter((v) => {
  const e = forMovement(v.entry, PUSH_PRESS.name);
  return e.movement === PUSH_PRESS.name && e.reps !== null && e.open === undefined;
});

describe("the worst thing: a proper push press or jerk is never miscounted, nor wrongly told to change its form", () => {
  it("every set Kd's four folders hold is tried, and the kettlebell press whose man drives each press with his legs", () => {
    const people = new Set(judged.map((v) => v.entry.person)).size;
    expect([judged.length, people, judged.reduce((n, v) => n + (v.entry.reps ?? 0), 0)]).toEqual([16, 16, 34]);
    // Each folder's sets, the one-arm kettlebell presses among them.
    const per = Object.values(FILES).map((p) => judged.filter((v) => p.test(v.video.label)).length);
    expect(per).toEqual([5, 4, 2, 5]);
  });

  it.each(Object.entries(FILES))("%s: each of its sets counts every rep counted by eye, nothing marked, and the coach says only the count", (id, labels) => {
    const file: ExerciseCamera = readExercise(id, PUSH_PRESS);
    const rows = judged.filter((v) => labels.test(v.video.label)).map((v) => {
      const run = runMovement(PUSH_PRESS, v.video, file);
      return [v.video.label, run.count, made(run.reps), saidOf(run.reps, speaking(file, PUSH_PRESS)).map((s) => s.words), told(run.reps)];
    });
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.filter((r) => r[1] !== judged.find((v) => v.video.label === r[0])?.entry.reps || (r[2] as string[]).length > 0 || (r[3] as string[]).length > 0 || (r[4] as string[]).length > 0)).toEqual([]);
  });

  it("with each person left out of the numbers, every set still counts by eye", () => {
    const table = proofTable(PUSH_PRESS, VIDEOS);
    const mine = table.rows.filter((r) => r.entry.movement === PUSH_PRESS.name && r.entry.reps !== null && r.entry.open === undefined);
    expect(mine.length).toBe(16);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps && r.leftOut !== r.entry.leftOutOpen?.count)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
    // 54s-i wrote one: the woman who dips the least, 1 of 2 with her own video left out ("knees dip" then set at 17). Since 54s-ii
    // that line is written from its reason, half way from the nearest strict press to the shallowest push press, and leaving her
    // out no longer moves it: none is written.
    expect(mine.filter((r) => r.entry.leftOutOpen !== undefined).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });

  it("the one written case: the push jerk whose video ends as he takes the bar back on his shoulders counts 1 of 2, silently", () => {
    const v = VIDEOS.find((x) => x.video.label === "push_jerk_barbell_3");
    if (v === undefined) throw new Error("no push_jerk_barbell_3");
    const run = runMovement(PUSH_PRESS, v.video);
    expect([v.entry.reps, run.count, told(run.reps), forMovement(v.entry, PUSH_PRESS.name).open !== undefined]).toEqual([2, 1, [], true]);
  });
});

describe("the worst thing next: no other movement is counted as a push press, nor told anything", () => {
  it("every other movement's video counts 0 under the push press and is told nothing, with every set of numbers", () => {
    const table = proofTable(PUSH_PRESS, VIDEOS);
    const others = table.rows.filter((r) => isOther(r.entry, PUSH_PRESS.name) && r.entry.open === undefined);
    const labels = others.map((r) => r.label);
    // The strict presses and the plate press, the front raises and halos, the squats (the overhead squats among them), the lunges
    // and split squats, the deadlifts, the swings and the snatch, the clean and the high pulls, the calf raises, and his own floor videos.
    for (const kind of [/strict_press/, /shoulder_press/, /overhead_press/, /front_raise/, /halo/, /^prisoner_squat/, /overhead_squat/, /lunge/, /split_squat/, /deadlift/, /swing/, /snatch/, /hang_power_clean/, /high_pull/, /calf_raise/, /^usual_v/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
    expect(others.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
    expect(others.filter((r) => (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.leftOut])).toEqual([]);
    expect(table.worstOther).toBe(0);
  });

  // The push presses and jerks under every other movement, as filmed and replayed, are each movement's own proof's: every one
  // of them reads every kept video, these 19 among them (the press's, the squat's, the lunge's and the others' tests).
});

// ── Each rule the job added, drawn on its own ─────────────────────────────────────────────────────────────────────────────
interface Body {
  /** The higher upper arm's lean from hanging, and its elbow; both elbows (the more bent one tells a hand at the shoulder). */
  arm: number | null;
  elbow: number | null;
  elbows: readonly [number, number];
  knees: readonly [number | null, number | null];
  trunk: number;
}
const ASPECT = 9 / 16;
const STEP = 1000 / 30;
const RACK_ARM = 55;
const RACK_ELBOW = 80;
const RACK: Body = { arm: RACK_ARM, elbow: RACK_ELBOW, elbows: [RACK_ELBOW, RACK_ELBOW + 2], knees: [176, 175], trunk: 3 };
/** A push press as Kd's people do one: at rest in the rack until 1.5 s, the knees dipping `dip` degrees by 1.8 s, held there a
 *  tenth of a second and back by 2.1 (a dip's bottom is round, never a point), the arm rising from 1.9 to its top at 2.4 (`top`, the
 *  elbow straightening to `lockout`), held to 2.9, lowered to the rack by 3.5 s, then at rest. */
const press =
  (dip = 35, top = 165, lockout = 172) =>
  (t: number): Body => {
    const k = t < 1500 ? 0 : t < 1800 ? (t - 1500) / 300 : t < 1900 ? 1 : t < 2100 ? 1 - (t - 1900) / 200 : 0;
    const a = t < 1900 ? 0 : t < 2400 ? (t - 1900) / 500 : t < 2900 ? 1 : t < 3500 ? 1 - (t - 2900) / 600 : 0;
    const elbow = RACK_ELBOW + (lockout - RACK_ELBOW) * a;
    return { ...RACK, arm: RACK_ARM + (top - RACK_ARM) * a, elbow, elbows: [elbow, elbow + 2], knees: [176 - dip * k, 175 - dip * k] };
  };

interface Rep {
  verdict: string;
  rule: string | null;
  reason: string | null;
}
function reps(shape: (t: number) => Body, until = 6000, movement: Movement = PUSH_PRESS): Rep[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: Rep[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const take = (r: { verdict: string; rule: string | null; reason: string | null } | null | undefined): void => {
    if (r !== null && r !== undefined) out.push({ verdict: r.verdict, rule: r.rule, reason: r.reason });
  };
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ["higher upper arm lean", reading(d.arm)],
      ["upper arms lean", reading(d.arm)],
      ["higher arm elbow", reading(d.elbow)],
      ["left elbow", reading(d.elbows[0])],
      ["right elbow", reading(d.elbows[1])],
      ["left knee", reading(d.knees[0])],
      ["right knee", reading(d.knees[1])],
      ["trunk lean", reading(d.trunk)],
      ["hips height", reading(1.1)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.8, trunk: 0.5, onFloor: true, readings, fresh: false };
    take(m.next(body, measured).rep);
  }
  take(m.finish()?.rep);
  return out;
}
const COUNTED: Rep[] = [{ verdict: "counted", rule: null, reason: null }];
const otherBy = (rule: string): Rep[] => [{ verdict: "other", rule, reason: null }];

describe("a push press drawn as Kd's people do one, and the one rule that each case below breaks", () => {
  it("from the rack, a dip of 35 degrees, the arm to 165 and the elbow straight: counted", () => {
    expect(reps(press())).toEqual(COUNTED);
  });

  it.each([
    [13, COUNTED],
    [9, otherBy("knees dip")],
    [0, otherBy("knees dip")],
  ] as const)("knees dip, half way from the strict presses to the shallowest push press: a dip of %i degrees", (dip, want) => {
    expect(reps(press(dip))).toEqual(want);
  });

  it("the knees dipping as the arm has started to rise, the arm already a third of the way up (the one-arm kettlebell man): counted", () => {
    expect(reps((t) => ({ ...press(0)(t), knees: [176 - 35 * Math.max(0, 1 - Math.abs(t - 2050) / 150), 175 - 35 * Math.max(0, 1 - Math.abs(t - 2050) / 150)] }))).toEqual(COUNTED);
  });

  it("arms straight: the arm pressed overhead with its elbow stopped at 125 is told to straighten it, never counted", () => {
    expect(reps(press(35, 165, 125))).toEqual([{ verdict: "short", rule: "arms straight", reason: "Straighten your arms overhead." }]);
  });

  it("arms overhead: the arm stopped at 115, in front of the face, is another movement, silent", () => {
    expect(reps(press(35, 115))).toEqual(otherBy("arms overhead"));
  });

  it("a jerk: the knees bend again to 130 as the arm locks out, then straighten: counted", () => {
    expect(reps((t) => ({ ...press()(t), knees: t > 2200 && t < 2800 ? [130, 132] : press()(t).knees }))).toEqual(COUNTED);
  });

  it("a split jerk: the front knee at 100 and the back at 150 under the bar, then the feet back together: counted", () => {
    expect(reps((t) => ({ ...press()(t), knees: t > 2200 && t < 2800 ? [100, 150] : press()(t).knees }))).toEqual(COUNTED);
  });

  it("three push presses with no pause between, the bar landing into the next dip: three counted", () => {
    // At rest in the rack until 1.5 s; then three times: the knees dip 35 by 0.3 s, held 0.1, back by 0.5; the arm up from 0.4 to its
    // top at 0.9, held to 1.2, lowered by 1.7 straight into the next dip; at rest after the third.
    const at = (t: number): { k: number; a: number } => {
      if (t < 1500) return { k: 0, a: 0 };
      const n = Math.floor((t - 1500) / 1700);
      const s = (t - 1500) % 1700;
      if (n > 2) return { k: 0, a: 0 };
      const k = s < 300 ? s / 300 : s < 400 ? 1 : s < 500 ? 1 - (s - 400) / 100 : 0;
      const a = s < 400 ? 0 : s < 900 ? (s - 400) / 500 : s < 1200 ? 1 : 1 - (s - 1200) / 500;
      return { k, a };
    };
    const shape = (t: number): Body => {
      const { k, a } = at(t);
      const elbow = RACK_ELBOW + (172 - RACK_ELBOW) * a;
      return { ...RACK, arm: RACK_ARM + (165 - RACK_ARM) * a, elbow, elbows: [elbow, elbow + 2], knees: [176 - 35 * k, 175 - 35 * k] };
    };
    expect(reps(shape, 1500 + 3 * 1700 + 1500).map((r) => r.verdict)).toEqual(["counted", "counted", "counted"]);
  });

  it("the knees hidden from the drive on, after a dip already seen deep enough: the dip stands, counted", () => {
    expect(reps((t) => ({ ...press()(t), knees: t > 1850 && t < 2600 ? [null, null] : press()(t).knees }))).toEqual(COUNTED);
  });

  it("the knees hidden all through the dip: the camera could not see the legs drive, so it is another movement, silent", () => {
    expect(reps((t) => ({ ...press()(t), knees: t > 1400 && t < 2600 ? [null, null] : press()(t).knees }))).toEqual(otherBy("knees dip"));
  });

  it("the bar in the rack read on an arm whose elbow is already past 131 (a facing man's rack in 3D): that standing asks nothing of the arms' way, and the push press counts", () => {
    expect(reps((t) => ({ ...press()(t), elbow: Math.max(134, press()(t).elbow ?? 0) }))).toEqual(COUNTED);
  });

  it.each([
    ["the higher arm held at 110, above level, in the rack (a free arm raised)", (t: number) => ({ ...press()(t), arm: Math.max(110, press()(t).arm ?? 0) })],
    ["both arms hanging straight, the elbows at 170 (a snatch's or a swing's start)", (t: number) => ({ ...press()(t), arm: 10 + 155 * Math.max(0, Math.min(1, (t - 1900) / 500)), elbows: [170, 172] as const })],
    ["both knees at 150 in the rack (standing half bent)", (t: number) => ({ ...press()(t), knees: [150, 150] as const })],
    ["the trunk 30 degrees forward in the rack", (t: number) => ({ ...press()(t), trunk: 30 })],
  ])("standing ready: %s is never ready: nothing begins, nothing said", (_name, shape) => {
    expect(reps(shape)).toEqual([]);
  });

  // 54s-i, each measured on a real video before it was drawn here: the dip is the knees bending from where they stood, never
  // straightening, never read from a standing taken part way down, never from a moment they only passed through.
  it("a strict presser standing on soft knees (167), dipping them 7, driving them straight and bending them 15 again as he presses: another movement, silent", () => {
    const knee = (t: number): number => (t < 1500 ? 167 : t < 1700 ? 167 - 7 * ((t - 1500) / 200) : t < 1900 ? 160 + 20 * ((t - 1700) / 200) : t < 2100 ? 180 - 15 * ((t - 1900) / 200) : 165);
    expect(reps((t) => ({ ...press(0)(t), knees: [knee(t), knee(t)] }))).toEqual(otherBy("knees dip"));
  });

  it("a shallow dip of 15 whose arms sink 10 degrees with the bar and hold 0.3 s at its bottom, so a standing is found there: read from the straight knees, counted", () => {
    const shape = (t: number): Body => {
      const k = t < 1500 ? 0 : t < 1800 ? (t - 1500) / 300 : t < 2100 ? 1 : t < 2300 ? 1 - (t - 2100) / 200 : 0;
      const up = t < 2250 ? 0 : t < 2750 ? (t - 2250) / 500 : t < 3250 ? 1 : t < 3850 ? 1 - (t - 3250) / 600 : 0;
      const sink = 10 * k * (1 - up);
      const elbow = RACK_ELBOW + (172 - RACK_ELBOW) * up;
      return { ...RACK, arm: RACK_ARM - sink + (165 - RACK_ARM) * up, elbow, elbows: [elbow, elbow + 2], knees: [178 - 15 * k, 177 - 15 * k] };
    };
    expect(reps(shape, 6500)).toEqual(COUNTED);
  });

  it("done twice as slowly: the knees straight again and still while the arm, risen with the drive, is still on its way to half way: the dip before stands, counted", () => {
    const shape = (t: number): Body => {
      const k = t < 1500 ? 0 : t < 2100 ? (t - 1500) / 600 : t < 2300 ? 1 : t < 2700 ? 1 - (t - 2300) / 400 : 0;
      const up = t < 2500 ? 0 : t < 4300 ? (t - 2500) / 1800 : t < 4800 ? 1 : t < 6000 ? 1 - (t - 4800) / 1200 : 0;
      const elbow = RACK_ELBOW + (172 - RACK_ELBOW) * up;
      return { ...RACK, arm: RACK_ARM + (165 - RACK_ARM) * up, elbow, elbows: [elbow, elbow + 2], knees: [176 - 35 * k, 175 - 35 * k] };
    };
    expect(reps(shape, 8000)).toEqual(COUNTED);
  });

  it("the knees snapped straight for a third of a second as the bar is re-racked, then back to soft knees and a strict press: another movement, silent", () => {
    // Soft knees (168); at 0.9 s the bar is lifted off the shoulders and set back (the arm 20 degrees up and down over 0.4 s) as the
    // knees pass through straight (180 at 1.1 s) and settle back, then the strict press.
    const knee = (t: number): number => (t > 900 && t < 1300 ? 180 - 12 * Math.abs(t - 1100) / 200 : 168);
    const lift = (t: number): number => (t > 900 && t < 1300 ? 20 * (1 - Math.abs(t - 1100) / 200) : 0);
    expect(reps((t) => ({ ...press(0)(t), arm: (press(0)(t).arm ?? 0) + lift(t), knees: [knee(t), knee(t)] }))).toEqual(otherBy("knees dip"));
  });

  // Round one (H1): the knees' straightest was kept for as long as the person stood there, so knees once locked and then
  // softened read every later strict press as a dip of 13.
  it("knees locked (179) for 1.2 s after unracking, then softened to 166 and three strict presses with no dip: another movement each, and the strict press counts all three", () => {
    const knee = (t: number): number => (t < 1200 ? 179 : t < 1500 ? 179 - 13 * ((t - 1200) / 300) : 166);
    const shape = (t: number): Body => {
      const s = t - 2500;
      const n = Math.floor(s / 2000);
      const p = s - n * 2000;
      const a = s < 0 || n > 2 ? 0 : p < 600 ? p / 600 : p < 900 ? 1 : p < 1500 ? 1 - (p - 900) / 600 : 0;
      const elbow = RACK_ELBOW + (172 - RACK_ELBOW) * a;
      return { ...RACK, arm: RACK_ARM + (165 - RACK_ARM) * a, elbow, elbows: [elbow, elbow + 2], knees: [knee(t), knee(t) - 1] };
    };
    expect(reps(shape, 9500)).toEqual([...otherBy("knees dip"), ...otherBy("knees dip"), ...otherBy("knees dip")]);
    expect(reps(shape, 9500, STRICT_PRESS).map((r) => r.verdict)).toEqual(["counted", "counted", "counted"]);
  });

  // The re-check (L4): below standing ready's 160 no new standing is taken, so a fall was read from the one taken seconds before.
  it.each([158, 160])("knees locked (179) to 0.5 s, then held at %i, three presses with no dip: another movement each", (soft) => {
    const knee = (t: number): number => (t < 500 ? 179 : t < 800 ? 179 - (179 - soft) * ((t - 500) / 300) : soft);
    const shape = (t: number): Body => {
      const s = t - 2500;
      const n = Math.floor(s / 2000);
      const p = s - n * 2000;
      const a = s < 0 || n > 2 ? 0 : p < 600 ? p / 600 : p < 900 ? 1 : p < 1500 ? 1 - (p - 900) / 600 : 0;
      const elbow = RACK_ELBOW + (172 - RACK_ELBOW) * a;
      return { ...RACK, arm: RACK_ARM + (165 - RACK_ARM) * a, elbow, elbows: [elbow, elbow + 2], knees: [knee(t), knee(t) - 1] };
    };
    expect(reps(shape, 9500)).toEqual([...otherBy("knees dip"), ...otherBy("knees dip"), ...otherBy("knees dip")]);
  });

  it("one arm: the free arm held straight out at level (its elbow 170) while the bell's arm racks, its elbow at 80: ready, and the press counts", () => {
    expect(reps((t) => ({ ...press()(t), elbows: [press()(t).elbow ?? 0, 170] }))).toEqual(COUNTED);
  });
});

describe("each exercise's camera file: every mistake of its research file, marked", () => {
  it("the research files' own lists, one id each: the push press's 12, the kettlebell push press's 12, the push jerk's 15, the split jerk's 17", () => {
    expect(Object.keys(FILES).map((id) => readExercise(id, PUSH_PRESS).mistakes.length)).toEqual([12, 12, 15, 17]);
  });

  it.each(Object.keys(FILES))("%s checks nothing yet, so the camera counts it only; every mistake says why not", (id) => {
    const file = readExercise(id, PUSH_PRESS);
    expect(file.mistakes.filter((m) => m.camera === "checked" || m.camera === "counting").map((m) => m.id)).toEqual([]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });
});

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["barbell_push_press", 2, "c9f66965522ee46c1fb527d7284edd1f8874b64c73fe490c6ec5fe220f1ef3ba"],
    ["kettlebell_push_press", 2, "2e43f2111180233a30796bebf5cf39569eebdd6718df522dda51ede9cb5d19d1"],
    ["barbell_push_jerk", 2, "2e258fb2a2ab1a3c2259247f692990c983e7191789c32ca647ef5ebbdb484abd"],
    ["barbell_split_jerk", 2, "3d6599319b36ff2aeefd7528f75574498822c6a0cb3cd7784dcf2d87c097576a"],
  ] as const)("%s on the push press: its file and its movement's are what version %i was made from", (id, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text("movements/push-press.json")).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
