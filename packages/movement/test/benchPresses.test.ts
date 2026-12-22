// The bench presses (ROADMAP 54n-i; spec Part 2 §12.5 "As built, the bench presses"): Kd's six bench press folders, flat (in
// three grips, each its own exercise), incline (his two incline folders, one exercise) and decline with a barbell, decline with
// dumbbells and the close-grip kettlebell floor press, seven exercises on one movement of their own. The worst thing: a proper
// bench press refused or told to change its form, or an overhead press, a triceps extension, a sit-up or another movement
// counted as one. The real videos first; then each rule the job added, drawn on its own by its own name.
import { describe, expect, it } from "vitest";
import { KP, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { BENCH_IDS } from "./helpers/bench.js";

const BENCH = readMovement("bench-press");
const VIDEOS = proofVideos();
const TABLE = proofTable(BENCH, VIDEOS);

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judged = VIDEOS.filter((v) => {
  const e = forMovement(v.entry, BENCH.name);
  return e.movement === BENCH.name && e.reps !== null && e.open === undefined;
});

describe("the worst thing: a proper bench press is never miscounted, nor told to change its form", () => {
  it("every bench set Kd's folders hold with a count by eye is tried: flat in three grips and the grips sliding at the top, incline, decline with a barbell and with dumbbells, the floor press, and his two bench clips of 2026-10-01", () => {
    expect(judged.length).toBe(14);
    expect(new Set(judged.map((v) => v.entry.person)).size).toBe(8);
    expect(judged.reduce((n, v) => n + (v.entry.reps ?? 0), 0)).toBe(30);
    for (const kind of [/bench_flat_barbell 0-6.13/, /bench_flat_barbell 6.25/, /bench_flat_barbell 8.7/, /bench_flat_barbell 10.85/, /bench_incline/, /bench_decline_barbell_3_head/, /bench_decline_barbell_3_side/, /bench_decline_dumbbell/, /floor_press_kettlebell_0/, /dumbbell_bench_press_reference_head_end/]) {
      expect([kind.source, judged.some((v) => kind.test(v.video.label))]).toEqual([kind.source, true]);
    }
  });

  it.each(BENCH_IDS)("under %s: each bench set counts every rep counted by eye, nothing marked, and the coach says only the count", (id) => {
    const file: ExerciseCamera = readExercise(id, BENCH);
    for (const v of judged) {
      const run = runMovement(BENCH, v.video, file);
      const said = saidOf(run.reps, speaking(file, BENCH)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });

  it("with each person left out of the numbers, every set still counts by eye", () => {
    const mine = TABLE.rows.filter((r) => r.entry.movement === BENCH.name && r.entry.reps !== null && r.entry.open === undefined);
    expect(mine.length).toBe(14);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });

  it("the three written on their videos count as written and are told nothing: the decline take the body check drops, the floor presser whose arms point at the phone, and the man filmed low from his feet", () => {
    const rows = TABLE.rows.filter((r) => r.entry.movement === BENCH.name && r.entry.open !== undefined);
    expect(rows.map((r) => [r.label, r.count, r.entry.reps, told(r.reps)])).toEqual([
      ["bench_decline_barbell_1 0-5.73 s", 0, 1, []],
      ["floor_press_kettlebell_1", 0, 3, []],
      ["barbell_bench_press_reference", 0, 4, []],
    ]);
  });
});

describe("the worst thing next: no other movement is counted as a bench press, nor told anything", () => {
  const others = TABLE.rows.filter((r) => isOther(r.entry, BENCH.name));

  it("every other movement's video measured is tried: the overhead presses and push presses, the triceps extensions, the curls, the sit-ups, the hip thrusts, the squats and his own floor videos among them", () => {
    const labels = others.map((r) => r.label);
    for (const kind of [/press/, /triceps/, /curl/, /sit_up/, /hip_thrust/, /front_raise/, /^fly_/, /halo/, /^squat_normal/, /^usual_v/, /^floor_phone_test/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
  });

  it("each counts 0 and is told nothing", () => {
    expect(others.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(others.filter((r) => (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.leftOut])).toEqual([]);
  });

  it.each(["overhead-press", "triceps-extension", "curl", "sit-up", "push-press", "front-raise"])("and the %s counts none of the bench videos, nor tells them anything", (name) => {
    const other = readMovement(name);
    const mine = VIDEOS.filter((v) => v.entry.movement === BENCH.name);
    expect(mine.length).toBe(20);
    const wrong = mine.flatMap((v) => {
      const run = runMovement(other, v.video);
      return run.count !== 0 || told(run.reps).length > 0 ? [[v.video.label, run.count, told(run.reps)]] : [];
    });
    expect(wrong).toEqual([]);
  });
});

// ── Each rule the job added, drawn on its own ─────────────────────────────────────────────────────────────────────────────
interface Arm {
  /** The upper arm's lean from hanging, degrees; null where the camera does not see the arm. */
  upper: number | null;
  /** The forearm's lean from hanging. */
  forearm: number | null;
  elbow: number | null;
}
interface Pose {
  left: Arm;
  right: Arm;
  /** The trunk's lean from upright, degrees; null where the camera does not see it. */
  trunk: number | null;
}
const ASPECT = 9 / 16;
const STEP = 1000 / 30;
/** How far down a rep is, 0 to 1: up until 1.5 s, down by 2.5 s, held 0.3 s, back up by 3.6 s. */
const downAt = (t: number): number => (t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < 3800 ? 1 - (t - 2800) / 1000 : 0);
/** A flat bench press as Kd's people do one, from the head of the bench, both arms seen: the upper arms from pointing up (165
 *  degrees from hanging) down to `bottom`, the forearms upright under the weight (170), the elbows from 165 to `elbow`, lying
 *  back (95). */
const press =
  (bottom = 85, elbow = 85) =>
  (t: number): Pose => {
    const p = downAt(t);
    const arm: Arm = { upper: 165 - (165 - bottom) * p, forearm: 170, elbow: 165 - (165 - elbow) * p };
    return { left: arm, right: arm, trunk: 95 };
  };

interface Rep {
  verdict: string;
  rule: string | null;
  reason: string | null;
}
function reps(shape: (t: number) => Pose, until = 6000, movement: Movement = BENCH): Rep[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: Rep[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const mean = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : (a + b) / 2);
  const keep = (f: ReturnType<MovementMatcher["next"]>): void => {
    if (f.rep !== null) out.push({ verdict: f.rep.verdict, rule: f.rep.rule, reason: f.rep.reason });
  };
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ["left upper arm lean", reading(d.left.upper)],
      ["right upper arm lean", reading(d.right.upper)],
      ["upper arms lean", reading(mean(d.left.upper, d.right.upper))],
      ["left forearm lean", reading(d.left.forearm)],
      ["right forearm lean", reading(d.right.forearm)],
      ["forearms lean", reading(mean(d.left.forearm, d.right.forearm))],
      ["left elbow", reading(d.left.elbow)],
      ["right elbow", reading(d.right.elbow)],
      ["both elbows", reading(mean(d.left.elbow, d.right.elbow))],
      ["trunk lean", reading(d.trunk)],
      ["hips apart", { flat: 0.3, world: 0.3, shown: 1, off: 0 }],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      // From the head of the bench: the hips' line lies across the picture.
      if (i === KP.left_hip || i === KP.right_hip) return { x: i === KP.left_hip ? 0.45 : 0.55, y: 0.4, world: [i === KP.left_hip ? 0.15 : -0.15, 0, 0], raw: { x: 0.5, y: 0.4 } };
      return { x: 0.5, y: 0.6, world: [0, 0, 0], raw: { x: 0.5, y: 0.6 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    keep(m.next(body, measured));
  }
  const last = m.finish();
  if (last !== null) keep(last);
  return out;
}
const COUNTED: Rep[] = [{ verdict: "counted", rule: null, reason: null }];
const otherBy = (rule: string): Rep[] => [{ verdict: "other", rule, reason: null }];
const on = (shape: (t: number) => Pose, change: (p: Pose, t: number) => Partial<Pose>) => (t: number): Pose => ({ ...shape(t), ...change(shape(t), t) });
const arms = (shape: (t: number) => Pose, change: (a: Arm, t: number) => Partial<Arm>) =>
  on(shape, (p, t) => ({ left: { ...p.left, ...change(p.left, t) }, right: { ...p.right, ...change(p.right, t) } }));

describe("a bench press drawn as Kd's people do one", () => {
  it("the upper arms from 165 down to 85, the forearms upright at 170, the elbows from 165 to 85, lying back: counted", () => {
    expect(reps(press())).toEqual(COUNTED);
  });

  it("one arm hidden (side on, the far arm behind the body): counted", () => {
    expect(reps(on(press(), () => ({ right: { upper: null, forearm: null, elbow: null } })))).toEqual(COUNTED);
  });

  it("on an incline, the upper arms from 150 down to 40 below level, the trunk 30 degrees from upright (Kd's incline presser reads 27 to 35): counted", () => {
    expect(reps(on(press(40, 90), (_p, t) => ({ left: { upper: 150 - 110 * downAt(t), forearm: 150, elbow: 160 - 70 * downAt(t) }, right: { upper: 150 - 110 * downAt(t), forearm: 150, elbow: 160 - 70 * downAt(t) }, trunk: 30 })))).toEqual(COUNTED);
  });

  it("on a decline, the trunk 120 degrees from upright: counted", () => {
    expect(reps(on(press(), () => ({ trunk: 120 })))).toEqual(COUNTED);
  });

  it("the arms never raised (the upper arms from 20 to 80 degrees from hanging, never at the start's 125): nothing begins", () => {
    expect(reps(arms(press(), (_a, t) => ({ upper: 20 + 60 * downAt(t) })))).toEqual([]);
  });
});

describe("the count's rule: the upper arms lowered at least as far as the movement's depth from where they stood", () => {
  const depth = BENCH.rules.find((r) => r.name === "depth")?.atLeast ?? Number.NaN;

  it("the depth is the movement's own, set from Kd's people's shallowest press", () => {
    expect(depth).toBe(32);
  });


  it.each([
    [85, "counted", null],
    [165 - 34, "counted", null],
    [165 - 28, "short", "Go lower to count."],
  ] as const)("lowered to %i degrees from hanging, the elbows bent to 100: %s", (bottom, verdict, reason) => {
    expect(reps(press(bottom, 100)).map((r) => [r.verdict, r.reason])).toEqual([[verdict, reason]]);
  });

  it("lowered under three quarters of the line (the hands sliding along the bar at the top) never tried: another movement, no word", () => {
    expect(reps(press(165 - 20, 100)).map((r) => r.verdict)).toEqual(["other"]);
  });

  it("the start is the upper arms at 125 or more and the elbows at 127 or more: a bottom held still at 120, or at 131 with the elbows at 125, is never back at the top; a press stopped and held at 131 with its elbows at 128, higher than any bottom Kd's people read (117 and 124 at most), is read as back at the top there, and the rest of its way up as another movement, told nothing (a known limit)", () => {
    const start = (name: string): number | undefined => BENCH.ready.find((r) => r.read.kind === "value" && r.read.measures.includes(name))?.atLeast;
    expect([start("upper arms lean"), start("both elbows")]).toEqual([125, 127]);
    expect(reps(press(120, 125))).toEqual(COUNTED);
    expect(reps(press(131, 125))).toEqual(COUNTED);
    expect(reps(press(131, 128)).map((r) => r.verdict)).toEqual(["counted", "other"]);
  });
});

describe("the movement's match rules: another movement is not counted, and is told nothing", () => {
  it.each([
    [125, COUNTED],
    [135, otherBy("elbows bend")],
  ] as const)("elbows bend: the elbows down to %i degrees, 8 more open over the lower half, the line 135 there (a chest fly or a pullover keeps them open; flies.test.ts draws its two sides)", (elbow, want) => {
    expect(reps(press(85, elbow))).toEqual(want);
  });

  it.each([
    [45, COUNTED],
    [30.1, COUNTED],
    [29.9, otherBy("forearms upright")],
    [15, otherBy("forearms upright")],
  ] as const)("forearms upright: at the bottom the forearms %d degrees higher than the upper arms, the line 30 (a triceps extension folds them back; Kd's incline triceps reads 4 to 14, and 30.3 done 1.5 times as slowly)", (gap, want) => {
    expect(reps(arms(press(), (a, t) => ({ forearm: (a.upper ?? 0) + gap + (170 - (a.upper ?? 0) - gap) * (1 - downAt(t)) })))).toEqual(want);
  });

  it.each([
    [25, COUNTED],
    [23.1, COUNTED],
    [22.9, otherBy("lying back")],
    [8, otherBy("lying back")],
  ] as const)("lying back: the trunk %d degrees from upright through the rep, the line 23 (a weighted sit-up whose top a passer-by hides reads 20.4; a standing press 0 to 7)", (trunk, want) => {
    // Ready lying back first, then the trunk as drawn for the rep: a standing press is never ready at all.
    expect(reps(on(press(), (_p, t) => ({ trunk: t < 1500 ? 30 : trunk })))).toEqual(want);
  });

  it("a standing press, the trunk upright all through, is never ready: nothing begins", () => {
    expect(reps(on(press(), () => ({ trunk: 3 })))).toEqual([]);
  });

  it("trunk still: the trunk swinging 40 degrees as the arms lower (a sit-up holding a weight up) is another movement", () => {
    expect(reps(on(press(), (_p, t) => ({ trunk: 95 - 40 * downAt(t) })))).toEqual(otherBy("trunk still"));
  });

  it("takes its time: the upper arms flicking down and back in 0.2 s (a hand's point thrown for a picture or two) is another movement", () => {
    const flick = (t: number): number => (t < 1500 ? 0 : t < 1600 ? (t - 1500) / 100 : t < 1700 ? 1 - (t - 1600) / 100 : 0);
    expect(reps(arms(press(), (_a, t) => ({ upper: 165 - 80 * flick(t), elbow: 165 - 80 * flick(t) })))).toEqual(otherBy("takes its time"));
  });

  it("the trunk not seen all through (from the head of the bench the picture refuses it): its rules decide nothing, and the rep counts", () => {
    expect(reps(on(press(), () => ({ trunk: null })))).toEqual(COUNTED);
  });
});
