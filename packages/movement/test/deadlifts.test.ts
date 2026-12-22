// The deadlifts (ROADMAP 54l-i; spec Part 2 §12.5 "As built, the deadlifts"): Kd's conventional, sumo and kettlebell
// deadlifts, his rack pull and PVC snatch-grip deadlift, and his barbell and dumbbell Romanian deadlifts, seven exercises on one
// movement of their own (measured 2026-12-10: his kettlebell deadlifts bend the knees to 134 to 155 degrees at the bottom, his
// Romanian deadlifts to 126 to 164, so to the camera they are one movement). The worst thing: a proper deadlift refused or told
// to change its form, or a squat, a row, a swing or a good morning counted as a deadlift. The real videos first; then each
// rule the job added, drawn on its own by its own name.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type ExerciseCamera } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const DEADLIFT = readMovement("deadlift");
const VIDEOS = proofVideos();
const TABLE = proofTable(DEADLIFT, VIDEOS);
const IDS = [
  "conventional_barbell_deadlift",
  "sumo_barbell_deadlift",
  "kettlebell_deadlift",
  "barbell_rack_pull",
  "pvc_snatch_grip_deadlift",
  "barbell_romanian_deadlift",
  "dumbbell_romanian_deadlift",
] as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judged = VIDEOS.filter((v) => {
  const e = forMovement(v.entry, DEADLIFT.name);
  return e.movement === DEADLIFT.name && e.reps !== null && e.open === undefined && e.replayOpen === undefined;
});

describe("the worst thing: a proper deadlift is never miscounted, nor told to change its form", () => {
  it("every deadlift set Kd's seven folders hold with a count by eye is tried: 20 sets of 19 people, 39 reps", () => {
    expect(judged.length).toBe(20);
    expect(new Set(judged.map((v) => v.entry.person)).size).toBe(19);
    expect(judged.reduce((n, v) => n + (v.entry.reps ?? 0), 0)).toBe(39);
    // Each folder has its sets among them: the conventional, sumo and kettlebell deadlifts, the rack pulls, the PVC snatch-grip
    // deadlifts and both Romanian deadlifts.
    for (const kind of [/deadlift_barbell/, /deadlift_sumo/, /deadlift_kettlebell/, /rack_pull/, /snatch_grip_pvc/, /romanian_deadlift_barbell/, /romanian_deadlift_dumbbell/]) {
      expect([kind.source, judged.some((v) => kind.test(v.video.label))]).toEqual([kind.source, true]);
    }
  });

  it.each(IDS)("under %s: each deadlift set counts every rep counted by eye, nothing marked, and the coach says only the count", (id) => {
    const file: ExerciseCamera = readExercise(id, DEADLIFT);
    for (const v of judged) {
      const run = runMovement(DEADLIFT, v.video, file);
      const said = saidOf(run.reps, speaking(file, DEADLIFT)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });

  it("with each person left out of the numbers, every set still counts by eye", () => {
    const mine = TABLE.rows.filter((r) => r.entry.movement === DEADLIFT.name && r.entry.reps !== null);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });
});

describe("the worst thing next: no other movement is counted as a deadlift, nor told anything", () => {
  const others = TABLE.rows.filter((r) => isOther(r.entry, DEADLIFT.name) && r.entry.open === undefined);

  // 54l's review (L6): every other movement's video measured from Kd's folders, and the pulls nearest a deadlift among them, from the
  // folders of later jobs (two sumo deadlift high pulls and a hang power clean).
  it("every other movement's video measured is tried: the squats, the swings and the snatches, the high pulls and a hang clean, the rows, the good mornings, the lunges, the step-ups and his own floor videos among them", () => {
    const labels = others.map((r) => r.label);
    for (const kind of [/^squat_normal/, /^sumo_squat/, /^prisoner_squat/, /swing/, /snatch_kettlebell/, /high_pull/, /hang_power_clean/, /row/, /good_morning/, /lunge/, /step_up/, /^usual_v/, /^floor_phone_test/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
  });

  it("each counts 0 and is told nothing", () => {
    expect(others.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(others.filter((r) => (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.leftOut])).toEqual([]);
    expect(TABLE.worstOther).toBe(0);
  });
});

// ── Each rule the job added, drawn on its own ─────────────────────────────────────────────────────────────────────────────
interface Hinge {
  /** How far the shoulders have sunk, legs (the drive: the shoulders' height falls from 1.75, as Kd's people stand). */
  sunk: number;
  trunk: number;
  /** The upper arms' lean from hanging, degrees; null where the camera does not see the arms. */
  arms: number | null;
  elbows: number | null;
  hips: number;
  /** The straighter and the more bent knee, degrees. */
  knees: readonly [number, number];
  /** Both wrists' height above the floor, legs; null (the default) where the camera does not read them. */
  wrists?: number | null;
}
const ASPECT = 9 / 16;
const SIZE = 0.45;
const STEP = 1000 / 30;
/** How far down a rep is, 0 to 1: standing until 1.5 s, down by 2.7 s, held 0.3 s, back up by 4.2 s, then standing. */
const downAt = (t: number): number => (t < 1500 ? 0 : t < 2700 ? (t - 1500) / 1200 : t < 3000 ? 1 : t < 4200 ? 1 - (t - 3000) / 1200 : 0);
/** A Romanian deadlift as Kd's people do one: the shoulders sink `drop` of a leg as the trunk bends forward to `lean`, the arms
 *  hanging straight, the knees soft, the hips staying high. */
const hinge =
  (drop = 0.6, lean = 70) =>
  (t: number): Hinge => {
    const p = downAt(t);
    return { sunk: drop * p, trunk: 3 + (lean - 3) * p, arms: 10, elbows: 168, hips: 1.05 - 0.1 * p, knees: [170 - 15 * p, 168 - 15 * p] };
  };

interface Rep {
  verdict: string;
  rule: string | null;
  reason: string | null;
}
function reps(shape: (t: number) => Hinge, until = 6000): Rep[] {
  const m = new MovementMatcher(DEADLIFT, MATCH_LIMITS);
  const out: Rep[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ["shoulders height", reading(1.75 - d.sunk)],
      ["trunk lean", reading(d.trunk)],
      ["left upper arm lean", reading(d.arms)],
      ["right upper arm lean", reading(d.arms)],
      ["left elbow", reading(d.elbows)],
      ["right elbow", reading(d.elbows)],
      ["hips height", reading(d.hips)],
      ["left knee", reading(d.knees[0])],
      ["right knee", reading(d.knees[1])],
      ["left wrist height", reading(d.wrists ?? null)],
      ["right wrist height", reading(d.wrists ?? null)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      // Side on: the hips' line points at the phone.
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: SIZE, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    const f = m.next(body, measured);
    if (f.rep !== null) out.push({ verdict: f.rep.verdict, rule: f.rep.rule, reason: f.rep.reason });
  }
  const last = m.finish();
  if (last?.rep) out.push({ verdict: last.rep.verdict, rule: last.rep.rule, reason: last.rep.reason });
  return out;
}
const COUNTED: Rep[] = [{ verdict: "counted", rule: null, reason: null }];
const otherBy = (rule: string): Rep[] => [{ verdict: "other", rule, reason: null }];

describe("a deadlift drawn as Kd's people do one, and the one rule that each case below breaks", () => {
  it("the shoulders sink 0.6 of a leg as the trunk bends to 70 degrees, the arms hanging straight: counted", () => {
    expect(reps(hinge())).toEqual(COUNTED);
  });

  it("the shallowest of Kd's people, the rack pull filmed facing the phone (the shoulders 0.41 of a leg, the trunk 42): counted", () => {
    expect(reps(hinge(0.41, 42))).toEqual(COUNTED);
  });
});

describe("depth: the shoulders sink at least 0.30 of a leg", () => {
  it.each([
    [0.3, "counted", null],
    [0.25, "short", "Go lower to count."],
    [0.2, "other", null],
  ])("the shoulders sunk %f of a leg: %s (under three quarters of the line a deadlift never tried, and says nothing)", (drop, verdict, reason) => {
    expect(reps(hinge(drop)).map((r) => [r.verdict, r.reason])).toEqual([[verdict, reason]]);
  });
});

describe("the movement's match rules: another movement is not counted, and is told nothing", () => {
  it("trunk leans: the shoulders sinking as far with the trunk at 20 degrees (a squat with the arms hanging) is another movement", () => {
    expect(reps(hinge(0.6, 20))).toEqual(otherBy("trunk leans"));
  });

  it("trunk above level: the trunk folded to 120 degrees, the head below the hips (a man crouching down to a phone on the floor), is another movement", () => {
    expect(reps(hinge(0.9, 120))).toEqual(otherBy("trunk above level"));
  });

  it("arms hang: the arms swung out to 60 degrees on the way up (a kettlebell swing) is another movement", () => {
    expect(reps((t) => ({ ...hinge()(t), arms: t > 3600 && t < 4200 ? 60 : 10 }))).toEqual(otherBy("arms hang"));
  });

  it("arms straight: the elbows bent to 80 degrees at the bottom (a bent-over row) is another movement", () => {
    expect(reps((t) => ({ ...hinge()(t), elbows: t > 2700 && t < 3000 ? 80 : 168 }))).toEqual(otherBy("arms straight"));
  });

  it.each([
    [0.29, COUNTED],
    [0.31, otherBy("hands stay low")],
  ] as const)("hands stay low: the hands raised %f of a leg above where they hung standing, just after the pull (a clean, a snatch, a high pull)", (rise, want) => {
    expect(reps((t) => ({ ...hinge()(t), wrists: t < 4000 ? 0.85 - 0.4 * downAt(t) : 0.85 + rise * Math.min(1, (t - 4000) / 150) }))).toEqual(want);
  });

  it("hips stay up: the hips down to half a leg at the bottom (sitting down) is another movement", () => {
    expect(reps((t) => ({ ...hinge()(t), hips: 1.05 - 0.55 * downAt(t) }))).toEqual(otherBy("hips stay up"));
  });

  it("the arms and hands not seen all through (a barbell's plate in front of them, side on): their rules decide nothing, and the deadlift counts", () => {
    expect(reps((t) => ({ ...hinge()(t), arms: null, elbows: null, wrists: null }))).toEqual(COUNTED);
  });

  it.each([
    [42, COUNTED],
    [44, otherBy("arms hang")],
  ] as const)("arms hang: the arms %i degrees from hanging all through the rep: counted to 43, another movement past it", (arms, want) => {
    expect(reps((t) => ({ ...hinge()(t), arms }))).toEqual(want);
  });
});

describe("standing ready: standing tall with soft knees, the hands hanging at the hips", () => {
  it("the straighter knee at 167 and the other at 147, as the kettlebell reference's first picture reads her: the deadlift counts", () => {
    expect(reps((t) => ({ ...hinge()(t), knees: [167, 147] }))).toEqual(COUNTED);
  });

  it("both knees at 150 (a person standing half bent) is never ready: nothing begins, nothing said", () => {
    expect(reps((t) => ({ ...hinge()(t), knees: [150, 150] }))).toEqual([]);
  });

  // 54l's review (H2): standing ready reads where the hands hang against the hips, never the arms' angle, which a wide grip spreads
  // out to the sides (Kd's PVC snatch-grip deadlift facing the phone: her arms 33 degrees out standing, 35 over the rep).
  it("a wide snatch grip facing the phone, the arms 33 degrees out standing and 35 at the bottom, the hands at the hip crease: counted", () => {
    expect(reps((t) => ({ ...hinge()(t), arms: downAt(t) === 0 ? 33 : 35, wrists: 1.18 - 0.7 * downAt(t) }))).toEqual(COUNTED);
  });

  it.each([
    [0.32, COUNTED],
    [0.34, []],
  ] as const)("standing with the hands %f of a leg above the hips (a clean racked high, a good morning's bar): counted up to a third of a leg, never ready past it", (above, want) => {
    expect(reps((t) => ({ ...hinge()(t), wrists: downAt(t) === 0 ? 1.05 + above : 0.6 }))).toEqual(want);
  });

  it("the bar held overhead while standing tall (a snatch's top, the hands 0.95 of a leg above the hips) is never ready: nothing begins, nothing said", () => {
    expect(reps((t) => ({ ...hinge()(t), arms: downAt(t) === 0 ? 150 : 10, wrists: downAt(t) === 0 ? 2.0 : 0.6 }))).toEqual([]);
  });
});

describe("each exercise's camera file: every mistake of its research file, marked", () => {
  it("the research files' own lists, one id each: 7, 12, 9, 6, 10, 6 and 7", () => {
    expect(IDS.map((id) => readExercise(id, DEADLIFT).mistakes.length)).toEqual([7, 12, 9, 6, 10, 6, 7]);
  });

  it.each(IDS)("%s checks nothing yet, so the camera counts it only; every mistake says why not", (id) => {
    const file = readExercise(id, DEADLIFT);
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)).toEqual([]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });

  it("the Library's Dumbbell Romanian Deadlift keeps its own ids for the mistakes it already had (spec §13.3)", () => {
    const ids = readExercise("dumbbell_romanian_deadlift", DEADLIFT).mistakes.map((m) => m.id);
    expect(ids).toEqual(["back_rounds", "knees_bend_too_much", "weights_drift_away", "leans_back_top", "shrugging", "looking_up", "too_heavy"]);
  });
});

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["conventional_barbell_deadlift", 2, "1924245618462eee5baf9cbea7384dd19b6e6cbb06efe4fc7655c99e718172c1"],
    ["sumo_barbell_deadlift", 2, "7b56357ae15180d8e63682aadeab736ed2049793fb86353206d449efda45db68"],
    ["kettlebell_deadlift", 2, "a72a254da06d72cd2b093c3438d32d886bc1ee28ec1698a6fcea68bd7b14a401"],
    ["barbell_rack_pull", 2, "f64bc2856bfacd675f5f91d110987001d64eb3b66206a402ed6e1d031d587c99"],
    ["pvc_snatch_grip_deadlift", 2, "b0da70bea03c333a080166cd6f1028264ce7a79fa2c7f5f116d7766897d82eba"],
    ["barbell_romanian_deadlift", 2, "a69cbdbc27d5ca41a17f30166650207a5e6f86c88dbb8f810a432d1f3de66c16"],
    ["dumbbell_romanian_deadlift", 2, "7d814e7ad3e4a10d2f7849375333a75315a537af3c042e554504f7ceeb43c222"],
  ] as const)("%s: its file and the deadlift's are what version %i was made from", (id, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text("movements/deadlift.json")).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
