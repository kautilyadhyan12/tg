// The curls (ROADMAP 54m-i; spec Part 2 §12.5 "As built, the curls"): Kd's eight curl folders, standing, seated, on an incline
// bench and at a preacher bench, both arms or one, eight exercises on one movement of their own read on each arm by itself
// (`Movement.drive.sides` "each"). The worst thing: a proper curl refused or told to change its form, or a front raise, a press,
// a row, a squat or a triceps extension counted as a curl. The real videos first; then each rule the job added, drawn on its own
// by its own name.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type ExerciseCamera } from "@app/shared";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const CURL = readMovement("curl");
const VIDEOS = proofVideos();
const TABLE = proofTable(CURL, VIDEOS);
const IDS = [
  "barbell_curl",
  "standing_ez_bar_curl",
  "seated_dumbbell_curl",
  "incline_dumbbell_curl",
  "ez_bar_preacher_curl",
  "dumbbell_preacher_curl",
  "dumbbell_hammer_preacher_curl",
  "cable_preacher_curl",
] as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judged = VIDEOS.filter((v) => {
  const e = forMovement(v.entry, CURL.name);
  // A video with a replay written on it (`replayOpen`) counts by eye as filmed all the same: only the replays named are its known cases.
  return e.movement === CURL.name && e.reps !== null && e.open === undefined;
});

describe("the worst thing: a proper curl is never miscounted, nor told to change its form", () => {
  it("every curl set Kd's eight folders hold with a count by eye is tried: 18 sets of 17 people, 37 reps", () => {
    expect(judged.length).toBe(18);
    expect(new Set(judged.map((v) => v.entry.person)).size).toBe(17);
    expect(judged.reduce((n, v) => n + (v.entry.reps ?? 0), 0)).toBe(37);
    // Each folder has its sets among them: standing with a barbell and an EZ bar, seated, on an incline bench, and the four at a
    // preacher bench, one arm and both.
    for (const kind of [/curl_barbell|fresh_curl_barbell/, /curl_ez_bar/, /curl_seated/, /curl_incline/, /preacher_curl_ez_bar/, /preacher_curl_dumbbell/, /preacher_curl_hammer/, /preacher_curl_cable/]) {
      expect([kind.source, judged.some((v) => kind.test(v.video.label))]).toEqual([kind.source, true]);
    }
  });

  it.each(IDS)("under %s: each curl set counts every curl counted by eye, nothing marked, and the coach says only the count", (id) => {
    const file: ExerciseCamera = readExercise(id, CURL);
    for (const v of judged) {
      const run = runMovement(CURL, v.video, file);
      const said = saidOf(run.reps, speaking(file, CURL)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });

  it("with each person left out of the numbers, every set still counts by eye, but the cases written on them", () => {
    const mine = TABLE.rows.filter((r) => r.entry.movement === CURL.name && r.entry.reps !== null && r.entry.leftOutOpen === undefined);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });
});

describe("the worst thing next: no other movement is counted as a curl, nor told anything", () => {
  const others = TABLE.rows.filter((r) => isOther(r.entry, CURL.name) && r.entry.open === undefined);

  it("every other movement's video measured is tried: the front raise and the presses, the rows and the swings, the squats and the jumps, the deadlifts, the triceps extensions and his own floor videos among them", () => {
    const labels = others.map((r) => r.label);
    for (const kind of [/front_raise/, /press/, /row/, /swing/, /^squat_normal/, /squat_jump/, /sumo_squat/, /deadlift/, /hang_power_clean/, /triceps_extension/, /^usual_v/, /^floor_phone_test/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
  });

  it("each counts 0 and is told nothing, but the moments written on Kd's floor videos (54m-i's limit: the camera cannot see a weight)", () => {
    expect(others.filter((r) => r.count !== 0 || (told(r.reps).length > 0 && r.entry.told === undefined)).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
    // As filmed none is told anything: since round one, "curled up" at 78 leaves his chair's and his bed's forearms (60) short of
    // three quarters of the way, never tried, and "trunk still" at 47 refuses his trunk sitting up on the bed (55).
    expect(others.filter((r) => told(r.reps).length > 0).map((r) => [r.label, told(r.reps)])).toEqual([]);
    // And counted, so written as open: his four curl-shaped moments with no weight.
    expect(TABLE.rows.filter((r) => isOther(r.entry, CURL.name) && r.entry.open !== undefined && r.count > 0).map((r) => [r.label, r.count])).toEqual(OPEN_COUNTS);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(others.filter((r) => (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.leftOut])).toEqual([]);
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
/** How far up a curl is, 0 to 1: down until 1.5 s, up by 2.5 s, held 0.3 s, back down by 3.6 s. */
const upAt = (t: number): number => (t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < 3800 ? 1 - (t - 2800) / 1000 : 0);
const HIDDEN: Arm = { forearm: null, elbow: null, upper: null };
/** A standing curl as Kd's people do one, side on, the far arm hidden: the forearm from 15 degrees to `top`, the elbow from 165 to
 *  `elbow`, the upper arm still at 10. */
const curl =
  (top = 140, elbow = 60) =>
  (t: number): Pose => {
    const p = upAt(t);
    return { left: { forearm: 15 + (top - 15) * p, elbow: 165 - (165 - elbow) * p, upper: 10 }, right: HIDDEN, trunk: 4, hips: 0.6 };
  };

interface Rep {
  verdict: string;
  rule: string | null;
  reason: string | null;
}
function reps(shape: (t: number) => Pose, until = 6000): Rep[] {
  const m = new MovementMatcher(CURL, MATCH_LIMITS);
  const out: Rep[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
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
      ["trunk lean", reading(d.trunk)],
      ["hips up the picture", reading(d.hips)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      // Side on: the hips' line points at the phone.
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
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
const on = (shape: (t: number) => Pose, change: (p: Pose, t: number) => Partial<Pose>) => (t: number): Pose => ({ ...shape(t), ...change(shape(t), t) });
const leftArm = (shape: (t: number) => Pose, change: (a: Arm, t: number) => Partial<Arm>) => on(shape, (p, t) => ({ left: { ...p.left, ...change(p.left, t) } }));

describe("a curl drawn as Kd's people do one, and the one rule that each case below breaks", () => {
  it("the forearm from 15 degrees to 140, the elbow from 165 to 60, the upper arm still: counted", () => {
    expect(reps(curl())).toEqual(COUNTED);
  });

  it("the same curl with the other arm resting bent on a preacher pad, its forearm at 35 (a one-arm preacher curl): counted once", () => {
    expect(reps(on(curl(), () => ({ right: { forearm: 35, elbow: 105, upper: 40 } })))).toEqual(COUNTED);
  });

  it("both arms curling together, both seen (facing the phone): counted once", () => {
    expect(reps(on(curl(), (p) => ({ right: p.left })))).toEqual(COUNTED);
  });

  // The engine's own fix (54m-i): a start position already past a count line asks nothing of how far the rep went.
  it("a preacher curl whose forearm rests forward on the pad at 78 degrees, past the curled-up line before it begins, up to 165 (Kd's EZ-bar preacher curler): counted", () => {
    expect(reps(leftArm(curl(), (_a, t) => ({ forearm: 78 + (165 - 78) * upAt(t), elbow: 145 - 80 * upAt(t), upper: 48 })))).toEqual(COUNTED);
  });
});

describe("the count's two rules: the forearm rises at least 47 degrees, and up to at least 78 from hanging", () => {
  it.each([
    [140, "counted", null],
    [80, "counted", null],
    [72, "short", "Curl all the way up to count."],
  ] as const)("the forearm up to %i degrees: %s", (top, verdict, reason) => {
    expect(reps(curl(top, 70)).map((r) => [r.verdict, r.reason])).toEqual([[verdict, reason]]);
  });

  it("a rise under three quarters of the line (the hand lifted a little) never tried: another movement, no word", () => {
    expect(reps(curl(45, 140)).map((r) => r.verdict)).toEqual(["other"]);
  });
});

describe("the movement's match rules: another movement is not counted, and is told nothing", () => {
  it("elbow bends: the forearm rising with the elbow still straight at 165 (a straight-arm raise) is another movement", () => {
    expect(reps(curl(140, 165))).toEqual(otherBy("elbow bends"));
  });

  it("upper arm stays: the upper arm swinging forward 60 degrees as the forearm rises (a front raise with bent elbows, Kd's two curls with the elbows swinging forward) is another movement", () => {
    expect(reps(leftArm(curl(), (_a, t) => ({ upper: 10 + 60 * upAt(t) })))).toEqual(otherBy("upper arm stays"));
  });

  it.each([
    [50, COUNTED],
    [52, otherBy("upper arm stays")],
  ] as const)("upper arm stays: the upper arm moving %i degrees in the curl", (moved, want) => {
    expect(reps(leftArm(curl(), (_a, t) => ({ upper: 10 + moved * upAt(t) })))).toEqual(want);
  });

  it("hips stay: the hips dropping half a leg on the picture as the arms curl (a squat, a squat jump's swing) is another movement", () => {
    expect(reps(on(curl(), (_p, t) => ({ hips: 0.6 - 0.5 * upAt(t) })))).toEqual(otherBy("hips stay"));
  });

  it("takes its time: the forearm flicking up and back in 0.2 s (the pose model's hand points on a barbell behind the neck) is another movement", () => {
    const flick = (t: number): number => (t < 1500 ? 0 : t < 1600 ? (t - 1500) / 100 : t < 1700 ? 1 - (t - 1600) / 100 : 0);
    expect(reps(leftArm(curl(), (_a, t) => ({ forearm: 15 + 125 * flick(t), elbow: 165 - 105 * flick(t) })))).toEqual(otherBy("takes its time"));
  });

  it("trunk still: the trunk swinging 60 degrees as the arms rise (a kettlebell swing, a clean from the floor) is another movement", () => {
    expect(reps(on(curl(), (_p, t) => ({ trunk: 4 + 60 * upAt(t) })))).toEqual(otherBy("trunk still"));
  });

  it("the trunk, the hips and the other arm not seen all through (a preacher pad in front of them): their rules decide nothing, and the curl counts", () => {
    expect(reps(on(curl(), () => ({ trunk: null, hips: null })))).toEqual(COUNTED);
  });
});

describe("standing ready: the arm extended, the hand below the elbow, the upper arm below level", () => {
  it("the elbow at 130 as the curl begins (soft at the bottom of a preacher curl): counted", () => {
    expect(reps(leftArm(curl(), (a, t) => ({ elbow: upAt(t) === 0 ? 130 : a.elbow })))).toEqual(COUNTED);
  });

  it("the elbow at 110 all through the start (the arm half bent, a weight held at the waist) is never ready: nothing begins, nothing said", () => {
    expect(reps(leftArm(curl(), (a, t) => ({ elbow: upAt(t) === 0 ? 110 : a.elbow })))).toEqual([]);
  });

  it("the upper arm held overhead at 160 degrees from hanging (an overhead triceps extension's start) is never ready: nothing begins, nothing said", () => {
    expect(reps(leftArm(curl(), () => ({ upper: 160 })))).toEqual([]);
  });

  it("the forearm already up at 100 degrees (the weight held at the chest: a goblet squat, a front squat's rack) is never ready", () => {
    expect(reps(leftArm(curl(), (a, t) => ({ forearm: upAt(t) === 0 ? 100 : a.forearm })))).toEqual([]);
  });
});

describe("each exercise's camera file: every mistake of its research file, marked", () => {
  it("the research files' own lists, one id each: 6, 7, 5, 12, 8, 7, 7 and 8", () => {
    expect(IDS.map((id) => readExercise(id, CURL).mistakes.length)).toEqual([6, 7, 5, 12, 8, 7, 7, 8]);
  });

  it.each(IDS)("%s checks nothing yet, so the camera counts it only; every mistake says why not", (id) => {
    const file = readExercise(id, CURL);
    expect(file.mistakes.filter((m) => m.camera === "checked").map((m) => m.id)).toEqual([]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
    // A curl cut short is the count's own rule: the camera does check that one.
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)).toEqual(["partial_range"]);
  });

  it("the Library's Barbell Curl keeps its own ids for the mistakes it already had (spec §13.3)", () => {
    const ids = readExercise("barbell_curl", CURL).mistakes.map((m) => m.id);
    expect(ids).toEqual(["body_swings", "elbows_drift", "partial_range", "bar_drops", "wrists_bend", "too_heavy"]);
  });
});

/** Kd's floor videos' curl-shaped moments with no weight, written as open under the curl (measured 2026-12-10). */
const OPEN_COUNTS = [
  ["floor_phone_test 22.3-31.4 s", 1],
  ["usual_v04 19.2-23.2 s", 1],
  ["usual_v05", 2],
  ["usual_v12", 4],
];
// Version 2 (54s-i): the curl gained "arms stay low", so a one-arm kettlebell push press's free arm, bending for balance
// while the other arm presses overhead, is never a curl.
const VERSIONS = [
    ["barbell_curl", 2, "27d037622d8b0c4931e81c36d73a28fb5ad10e312d6a1e00fdd0f74b1f475897"],
    ["standing_ez_bar_curl", 2, "13281c7fc269b5aa1213cdd9a1ce261c01b43a88323aaaead5309802d38956bf"],
    ["seated_dumbbell_curl", 2, "65a272b37260ff2e918f19d11f0c2f47f842fd2700c1b3d9830c3ece74e1a4af"],
    ["incline_dumbbell_curl", 2, "20a2417fa09868ed0dfd1ce11bc45ba5d96c337eddbabce89ae054e0389dbea3"],
    ["ez_bar_preacher_curl", 2, "675ca4a0f3e842eb5e2af059eaa59f5c216edf37f7223915c69085b3a92810e3"],
    ["dumbbell_preacher_curl", 2, "dfa67b7100aec4f0f956c403feb5ac6e85225777aa7507b81ad6d9a622e9f6cd"],
    ["dumbbell_hammer_preacher_curl", 2, "530bc4102bd04ab3fd7444bdb7af137258ccfbd575371c2eeaf8cae4826e8fba"],
    ["cable_preacher_curl", 2, "06b626f183c108070f224cd897496af83475aa628355f9ae08cddd9cb9e59c81"],
] as const;

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each(VERSIONS)("%s: its file and the curl's are what version %i was made from", (id, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text("movements/curl.json")).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
