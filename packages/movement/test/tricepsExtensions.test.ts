// The triceps extensions (ROADMAP 54m-ii; spec Part 2 §12.5 "As built, the triceps extensions"): Kd's three triceps folders,
// overhead (seated and standing), on an incline bench and lying on a flat bench, three exercises on one movement of their own
// read on each arm by itself (`Movement.drive.sides` "each"). The worst thing: a proper triceps extension refused or told to
// change its form, or a curl, a press, a bench press or a hand raised overhead counted as one. The real videos first; then each
// rule the job added, drawn on its own by its own name.
import { describe, expect, it } from "vitest";
import { KP, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const TRICEPS = readMovement("triceps-extension");
const CURL = readMovement("curl");
const VIDEOS = proofVideos();
const TABLE = proofTable(TRICEPS, VIDEOS);
const IDS = ["dumbbell_overhead_triceps_extension", "incline_dumbbell_triceps_extension", "lying_ez_bar_triceps_extension"] as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judged = VIDEOS.filter((v) => {
  const e = forMovement(v.entry, TRICEPS.name);
  return e.movement === TRICEPS.name && e.reps !== null && e.open === undefined;
});

describe("the worst thing: a proper triceps extension is never miscounted, nor told to change its form", () => {
  it("every triceps set Kd's three folders hold with a count by eye is tried: 7 sets of 7 people, 17 reps", () => {
    expect(judged.length).toBe(7);
    expect(new Set(judged.map((v) => v.entry.person)).size).toBe(7);
    expect(judged.reduce((n, v) => n + (v.entry.reps ?? 0), 0)).toBe(17);
    // Each folder has its sets among them: overhead standing and seated, on an incline bench, and lying.
    for (const kind of [/triceps_overhead_dumbbell_2/, /triceps_overhead_dumbbell_3/, /triceps_incline/, /triceps_lying/]) {
      expect([kind.source, judged.some((v) => kind.test(v.video.label))]).toEqual([kind.source, true]);
    }
  });

  it.each(IDS)("under %s: each triceps set counts every rep counted by eye, nothing marked, and the coach says only the count", (id) => {
    const file: ExerciseCamera = readExercise(id, TRICEPS);
    for (const v of judged) {
      const run = runMovement(TRICEPS, v.video, file);
      const said = saidOf(run.reps, speaking(file, TRICEPS)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });

  it("with each person left out of the numbers, every set still counts by eye", () => {
    const mine = TABLE.rows.filter((r) => r.entry.movement === TRICEPS.name && r.entry.reps !== null && r.entry.open === undefined);
    expect(mine.length).toBe(7);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });

  it("the lying clip's own source loses him at each bottom, written on it: counted 0 of 2, told only that the camera cannot see him", () => {
    const row = TABLE.rows.find((r) => r.label === "triceps_extension_lying_ez");
    expect([row?.count, row?.entry.reps, row === undefined ? [] : told(row.reps)]).toEqual([0, 2, ["Keep your whole body in view.", "Keep your whole body in view.", "Keep your whole body in view."]]);
    expect(row?.entry.open).toContain("finds nobody");
  });
});

describe("the worst thing next: no other movement is counted as a triceps extension, nor told anything", () => {
  const others = TABLE.rows.filter((r) => isOther(r.entry, TRICEPS.name));

  it("every other movement's video measured is tried: the curls, the presses and push presses, the jerks, the front raise, the halos, the bench presses, the squats and his own floor videos among them", () => {
    const labels = others.map((r) => r.label);
    for (const kind of [/curl/, /press/, /push_jerk/, /split_jerk/, /front_raise/, /halo/, /bench_press/, /floor_press/, /^squat_normal/, /overhead_squat/, /^usual_v/, /^floor_phone_test/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
  });

  it("each counts 0 and is told nothing", () => {
    expect(others.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(others.filter((r) => (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.leftOut])).toEqual([]);
  });

  it("and the curl counts none of the triceps videos, nor tells them anything", () => {
    const curlTable = proofTable(CURL, VIDEOS);
    const mine = curlTable.rows.filter((r) => r.label.startsWith("triceps_"));
    expect(mine.length).toBe(11);
    expect(mine.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
  });
});

// ── Each rule the job added, drawn on its own ─────────────────────────────────────────────────────────────────────────────
interface Arm {
  /** The forearm's lean from hanging, degrees; null where the camera does not see the arm. */
  forearm: number | null;
  elbow: number | null;
  upper: number | null;
}
interface Pose {
  left: Arm;
  right: Arm;
  /** The trunk's lean from upright, degrees; null where the camera does not see it. */
  trunk: number | null;
  /** The hips' place up the picture, legs; null where the camera does not see them. */
  hips: number | null;
}
const ASPECT = 9 / 16;
const STEP = 1000 / 30;
/** How far down a rep is, 0 to 1: up until 1.5 s, down by 2.5 s, held 0.3 s, back up by 3.6 s. */
const downAt = (t: number): number => (t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < 3800 ? 1 - (t - 2800) / 1000 : 0);
const HIDDEN: Arm = { forearm: null, elbow: null, upper: null };
/** An overhead triceps extension as Kd's people do one, side on, the far arm hidden: the upper arm still at 165 degrees from
 *  hanging, the forearm lowered from 165 to `bottom`, the elbow from 170 to `elbow`. */
const extension =
  (bottom = 75, elbow = 65) =>
  (t: number): Pose => {
    const p = downAt(t);
    return { left: { forearm: 165 - (165 - bottom) * p, elbow: 170 - (170 - elbow) * p, upper: 165 }, right: HIDDEN, trunk: 4, hips: 0.6 };
  };

interface Rep {
  verdict: string;
  rule: string | null;
  reason: string | null;
}
function reps(shape: (t: number) => Pose, until = 6000, movement: Movement = TRICEPS): Rep[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: Rep[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const keep = (f: ReturnType<MovementMatcher["next"]>): void => {
    if (f.rep !== null) out.push({ verdict: f.rep.verdict, rule: f.rep.rule, reason: f.rep.reason });
  };
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ["left forearm lean", reading(d.left.forearm)],
      ["right forearm lean", reading(d.right.forearm)],
      ["left elbow", reading(d.left.elbow)],
      ["right elbow", reading(d.right.elbow)],
      ["left upper arm lean", reading(d.left.upper)],
      ["right upper arm lean", reading(d.right.upper)],
      ["higher upper arm lean", reading(higher(d.left.upper, d.right.upper))],
      ["trunk lean", reading(d.trunk)],
      ["hips up the picture", reading(d.hips)],
      ["hips apart", { flat: 0.06, world: 0.3, shown: 0.2, off: 0 }],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      // Side on: the hips' line points at the phone.
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    keep(m.next(body, measured));
  }
  const last = m.finish();
  if (last !== null) keep(last);
  return out;
}
/** The arm raised higher, as the body measures read it (`HIGHER_ARM`): the higher of the two seen. */
function higher(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}
const COUNTED: Rep[] = [{ verdict: "counted", rule: null, reason: null }];
const otherBy = (rule: string): Rep[] => [{ verdict: "other", rule, reason: null }];
const on = (shape: (t: number) => Pose, change: (p: Pose, t: number) => Partial<Pose>) => (t: number): Pose => ({ ...shape(t), ...change(shape(t), t) });
const leftArm = (shape: (t: number) => Pose, change: (a: Arm, t: number) => Partial<Arm>) => on(shape, (p, t) => ({ left: { ...p.left, ...change(p.left, t) } }));

describe("a triceps extension drawn as Kd's people do one", () => {
  it("the upper arm still at 165 degrees, the forearm lowered from 165 to 75, the elbow from 170 to 65: counted", () => {
    expect(reps(extension())).toEqual(COUNTED);
  });

  it("both arms together, both seen (a dumbbell in both hands, facing the phone): counted once", () => {
    expect(reps(on(extension(), (p) => ({ right: p.left })))).toEqual(COUNTED);
  });

  it("lying, the upper arm tilted back to 155 and the forearm lowered behind the head to 50 (Kd's lying man): counted", () => {
    expect(reps(leftArm(extension(50, 55), () => ({ upper: 155 })))).toEqual(COUNTED);
  });

  it("the upper arm never raised (a curl: the forearm rising from hanging, the upper arm at 10): nothing begins", () => {
    const curl = (t: number): Pose => ({ left: { forearm: 15 + 125 * downAt(t), elbow: 165 - 105 * downAt(t), upper: 10 }, right: HIDDEN, trunk: 4, hips: 0.6 });
    expect(reps(curl)).toEqual([]);
  });
});

describe("the count's rule: the forearm lowered at least 43 degrees from where it stood", () => {
  it.each([
    [75, "counted", null],
    [121, "counted", null],
    [128, "short", "Go lower to count."],
  ] as const)("lowered to %i degrees from hanging: %s", (bottom, verdict, reason) => {
    // The elbow as the arm's own shape gives it, the upper arm at 165: 180 less how far the forearm lies from it.
    expect(reps(extension(bottom, 180 - (165 - bottom))).map((r) => [r.verdict, r.reason])).toEqual([[verdict, reason]]);
  });

  it("lowered under three quarters of the line (the arms wobbling overhead) never tried: another movement, no word", () => {
    expect(reps(extension(140, 155)).map((r) => r.verdict)).toEqual(["other"]);
  });

  it("the start position is the forearm within 45 degrees of straight up: a rep lowered short of the line never ends at its bottom as a start, nor leaves a second rep behind", () => {
    expect(TRICEPS.ready.find((r) => r.read.kind === "value" && r.read.measures.includes("forearms lean"))?.atLeast).toBe(135);
    expect(reps(extension(128, 143)).map((r) => [r.verdict, r.reason])).toEqual([["short", "Go lower to count."]]);
  });
});

describe("the movement's match rules: another movement is not counted, and is told nothing", () => {
  it("the bar lowered from overhead to the shoulders, the upper arm falling from 165 to 60 (a press, a push jerk racking the bar), is another movement twice over: by \"upper arm stays\", and with that rule taken off, by \"arms stay up\"", () => {
    const racked = leftArm(extension(), (_a, t) => ({ upper: 165 - 105 * downAt(t) }));
    expect(reps(racked)).toEqual(otherBy("upper arm stays"));
    // Facing the phone the racked upper arm points at the lens and "upper arm stays" may read nothing (Kd's push jerk from the front
    // counted one before "arms stay up"): the higher arm's height alone must keep it out.
    const withoutStays: Movement = { ...TRICEPS, rules: TRICEPS.rules.filter((r) => r.name !== "upper arm stays") };
    expect(reps(racked, 6000, withoutStays)).toEqual(otherBy("arms stay up"));
  });

  it.each([
    [96, COUNTED],
    [88, otherBy("arms stay up")],
  ] as const)("arms stay up: the upper arm from 130 sinking to %i at the bottom (Kd's incline man reads 102)", (bottom, want) => {
    expect(reps(leftArm(extension(), (_a, t) => ({ upper: 130 - (130 - bottom) * downAt(t) })))).toEqual(want);
  });

  it.each([
    [43, COUNTED],
    [47, otherBy("upper arm stays")],
  ] as const)("upper arm stays: the upper arm swinging %i degrees back from 175 as the forearm lowers (a pullover)", (moved, want) => {
    expect(reps(leftArm(extension(), (_a, t) => ({ upper: 175 - moved * downAt(t) })))).toEqual(want);
  });

  it("trunk still: the trunk swinging 30 degrees as the arms lower (a sit-up, a lean back) is another movement", () => {
    expect(reps(on(extension(), (_p, t) => ({ trunk: 4 + 30 * downAt(t) })))).toEqual(otherBy("trunk still"));
  });

  it("hips stay: the hips dropping half a leg on the picture as the arms lower (a squat with the arms overhead) is another movement", () => {
    expect(reps(on(extension(), (_p, t) => ({ hips: 0.6 - 0.5 * downAt(t) })))).toEqual(otherBy("hips stay"));
  });

  it("takes its time: the forearm flicking down and back in 0.2 s (the pose model's hand points on a bar behind the neck) is another movement", () => {
    const flick = (t: number): number => (t < 1500 ? 0 : t < 1600 ? (t - 1500) / 100 : t < 1700 ? 1 - (t - 1600) / 100 : 0);
    expect(reps(leftArm(extension(), (_a, t) => ({ forearm: 165 - 90 * flick(t), elbow: 170 - 105 * flick(t) })))).toEqual(otherBy("takes its time"));
  });

  it("the trunk and the hips not seen all through (lying, a bench in front of them): their rules decide nothing, and the rep counts", () => {
    expect(reps(on(extension(), () => ({ trunk: null, hips: null })))).toEqual(COUNTED);
  });
});
