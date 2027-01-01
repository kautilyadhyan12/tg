// The curls (ROADMAP 54m-i; spec Part 2 §12.5 "As built, the curls"): Kd's eight curl folders, standing, seated, on an incline
// bench and at a preacher bench, both arms or one, eight exercises on one movement of their own read on each arm by itself
// (`Movement.drive.sides` "each"). The worst thing: a proper curl refused or told to change its form, or a front raise, a press,
// a row, a squat or a triceps extension counted as a curl. The real videos first; then each rule the job added, drawn on its own
// by its own name.
// 54m-i-b, the elbows correction on the four curls without a pad: "Keep your elbows at your sides." once a curl has counted, for a
// curl whose upper arm swings past the curl's own "upper arm stays". Its worst thing: a proper curl refused or told to keep its
// elbows in, or another movement told it. The real videos above hold it as filmed, under all eight files; drawn below on its own,
// and on real curls in curlsProof.test.ts.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type ExerciseCamera } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type RepResult, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { FLOOR_LENS, REPLAYS, onTheFloor } from "../scripts/replays.js";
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

// 54t-ii's round one, H3: a line on the hips' sink, tried to keep a dumbbell clean out, lost him a proper curl of four, sat still at a
// preacher bench, from a phone on the floor and with the phone chip's own gap there; no replay of the proof tries the two together.
describe("a proper seated curl from a phone on the floor, with the phone chip's own gap, counts by eye", () => {
  it("EZ-bar Preacher Curl0, four curls, at three leans a real floor phone stood at", () => {
    const v = VIDEOS.find((x) => x.video.label === "preacher_curl_ez_bar_0");
    const gap = REPLAYS.find((r) => r.name === "chip's gap");
    if (v === undefined || gap === undefined) throw new Error("no preacher_curl_ez_bar_0");
    const counts = [12.6, 13.7, 14.5].map((lean) => runMovement(CURL, { ...v.video, frames: gap.edit(onTheFloor(FLOOR_LENS, lean)(v.video.frames), 7, []) }).count);
    expect([v.entry.reps, counts]).toEqual([4, [4, 4, 4]]);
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
  return curlsOf(shape, until).map((r) => ({ verdict: r.verdict, rule: r.rule, reason: r.reason }));
}
/** Every rep judged, with `exercise`'s checked mistakes; `turn`, how much of the hips' line the picture shows (side on,
 *  0.2: form.ts `SIDE_ON` is 0.57). */
function curlsOf(shape: (t: number) => Pose, until = 6000, exercise: ExerciseCamera | null = null, turn: number | ((t: number) => number) = 0.2): RepResult[] {
  const m = new MovementMatcher(CURL, MATCH_LIMITS, exercise);
  const turnAt = (t: number): number => (typeof turn === "number" ? turn : turn(t));
  const out: RepResult[] = [];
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
      ["hips apart", { flat: turnAt(t) * 0.3, world: 0.3, shown: turnAt(t), off: 0 }],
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
    if (f.rep !== null) out.push(f.rep);
  }
  const last = m.finish();
  if (last?.rep) out.push(last.rep);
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
  // The upper arm still, the elbow closes as far as the forearm rises (54o-i: closing much further, it is a row).
  it.each([
    [140, 70, "counted", null],
    [80, 100, "counted", null],
    [72, 108, "short", "Curl all the way up to count."],
  ] as const)("the forearm up to %i degrees, the elbow to %i: %s", (top, elbow, verdict, reason) => {
    expect(reps(curl(top, elbow)).map((r) => [r.verdict, r.reason])).toEqual([[verdict, reason]]);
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

// ── 54m-i-b: "Keep your elbows at your sides." ──────────────────────────────────────────────────────────────────────────
const NO_PAD = ["barbell_curl", "standing_ez_bar_curl", "seated_dumbbell_curl", "incline_dumbbell_curl"] as const;
const ELBOWS = "Keep your elbows at your sides.";
/** Two curls 4 s apart: the first as Kd's people do one, the upper arm still at 10; the second's upper arm moving `second`
 *  degrees as it curls up and back as it is lowered (the first's `first`). */
const twoCurls =
  (second: number, first = 0) =>
  (t: number): Pose => {
    const later = t >= 4000;
    const p = upAt(later ? t - 4000 : t);
    return { left: { forearm: 15 + 125 * p, elbow: 165 - 105 * p, upper: 10 + (later ? second : first) * p }, right: HIDDEN, trunk: 4, hips: 0.6 };
  };
const said = (rs: readonly RepResult[], file: ExerciseCamera): string[] => saidOf(rs, speaking(file, CURL)).map((x) => x.words);
const elbowsOf = (r: RepResult): string | null => r.form.find((f) => f.mistake === "elbows_drift")?.status ?? null;

describe("the elbows drifting forward (54m-i-b): told only past the curl's own line, once a curl has counted", () => {
  const file = readExercise("barbell_curl", CURL);

  it("the worst thing first: a second curl whose upper arm moves 50 degrees (Kd's proper curlers move it up to 42) counts, its elbows fine, nothing said", () => {
    const rs = curlsOf(twoCurls(50), 9000, file);
    expect(rs.map((r) => [r.verdict, r.reason, elbowsOf(r)])).toEqual([
      ["counted", null, "fine"],
      ["counted", null, "fine"],
    ]);
    expect(said(rs, file).filter((w) => w === ELBOWS)).toEqual([]);
  });

  it.each([52, 60, 75])("a second curl whose upper arm swings %i degrees forward: not counted, told the words, and the coach says them", (moved) => {
    const rs = curlsOf(twoCurls(moved), 9000, file);
    expect(rs.map((r) => [r.verdict, r.rule, r.reason])).toEqual([
      ["counted", null, null],
      ["refused", "upper arm stays", ELBOWS],
    ]);
    expect(rs[1]?.form.map((f) => [f.mistake, f.status])).toEqual([["elbows_drift", "made"]]);
    expect(said(rs, file)).toContain(ELBOWS);
  });

  it("the set's first curl swinging 60 degrees: another movement, no word (nothing is told before a curl has counted, as \"Keep your chest up.\")", () => {
    expect(curlsOf(twoCurls(0, 60), 9000, file).map((r) => [r.verdict, r.reason])).toEqual([
      ["other", null],
      ["counted", null],
    ]);
  });

  it("facing the phone, the second curl swinging 60 degrees: another movement, no word (the swing points at the phone, the picture cannot read it)", () => {
    expect(curlsOf(twoCurls(60), 9000, file, 0.9).map((r) => [r.verdict, r.reason])).toEqual([
      ["counted", null],
      ["other", null],
    ]);
  });

  // Standing.formTurn: the standing's own turn is the one its lean is allowed for. Standing half turned (0.5), the upper arm's 10
  // may truly be 11.5, so a curl read 52 from it may truly be 50.5: not past 51, nothing said. Taken at the rep's turn (0.2) it
  // would read at least 51.8, and be told.
  it("a second curl read 52 from a standing half turned (0.5), the curl itself side on (0.2): it may truly be inside the line, so another movement, no word", () => {
    const halfTurnedStanding = (t: number): number => (upAt(t >= 4000 ? t - 4000 : t) === 0 ? 0.5 : 0.2);
    expect(curlsOf(twoCurls(52), 9000, file, halfTurnedStanding).map((r) => [r.verdict, r.reason])).toEqual([
      ["counted", null],
      ["other", null],
    ]);
    // The same curl from a standing side on: told.
    expect(curlsOf(twoCurls(52), 9000, file, 0.2).map((r) => [r.verdict, r.reason])).toEqual([
      ["counted", null],
      ["refused", ELBOWS],
    ]);
  });

  it("past the line and broken by another rule too (the trunk swinging 60 degrees: a kettlebell swing's): another movement, no word", () => {
    const shape = (t: number): Pose => ({ ...twoCurls(60)(t), trunk: t >= 4000 ? 4 + 60 * upAt(t - 4000) : 4 });
    expect(curlsOf(shape, 9000, file).map((r) => [r.verdict, r.rule, r.reason])).toEqual([
      ["counted", null, null],
      ["other", "upper arm stays", null],
    ]);
  });

  it("both arms seen, both swinging 60 degrees on the second curl: one curl refused, told once", () => {
    const both = (t: number): Pose => ({ ...twoCurls(60)(t), right: twoCurls(60)(t).left });
    expect(curlsOf(both, 9000, file).map((r) => [r.verdict, r.reason])).toEqual([
      ["counted", null],
      ["refused", ELBOWS],
    ]);
  });

  it("both arms seen, one swinging 60 degrees and the other curling still: one curl, counted as the arm judged furthest along, nothing said", () => {
    const one = (t: number): Pose => ({ ...twoCurls(60)(t), right: twoCurls(0)(t).left });
    const rs = curlsOf(one, 9000, file);
    expect(rs.map((r) => [r.verdict, r.reason])).toEqual([
      ["counted", null],
      ["counted", null],
    ]);
    expect(said(rs, file).filter((w) => w === ELBOWS)).toEqual([]);
  });

  it("Kd's seated curler filmed with the elbows swinging forward (Seated Dumbbell Biceps Curl wrong): his first curl swings 57 degrees, the set's first, so another movement with no word; his second reads 42, as far as a proper curl, counted with nothing said", () => {
    const v = VIDEOS.find((x) => x.video.label === "curl_seated_dumbbell_wrong");
    if (v === undefined) throw new Error("no curl_seated_dumbbell_wrong");
    const seated = readExercise("seated_dumbbell_curl", CURL);
    const run = runMovement(CURL, v.video, seated);
    expect(run.reps.map((r) => [r.verdict, r.rule, r.reason, elbowsOf(r)])).toEqual([
      ["other", "upper arm stays", null, null],
      ["counted", null, null, "fine"],
    ]);
    expect(said(run.reps, seated)).toEqual([]);
  });

  it("a preacher curl, whose file does not check the elbows (the pad holds them), swinging 60 degrees: another movement, no word", () => {
    expect(curlsOf(twoCurls(60), 9000, readExercise("ez_bar_preacher_curl", CURL)).map((r) => [r.verdict, r.reason])).toEqual([
      ["counted", null],
      ["other", null],
    ]);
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

  it.each(IDS)("%s: the four without a pad check the elbows drifting forward (54m-i-b), the four at a preacher pad nothing; every mistake not checked says why", (id) => {
    const file = readExercise(id, CURL);
    const pad = !(NO_PAD as readonly string[]).includes(id);
    expect(file.mistakes.filter((m) => m.camera === "checked").map((m) => m.id)).toEqual(pad ? [] : ["elbows_drift"]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
    // A curl cut short is the count's own rule: the camera does check that one.
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id).sort()).toEqual(pad ? ["partial_range"] : ["elbows_drift", "partial_range"]);
  });

  it("the four without a pad read the elbows the same way, past the curl's own line, refused by it with the words a coach says", () => {
    // Each keeps its own research file's words for it (`source`); everything the camera reads is the same.
    const of = (id: string): unknown => {
      const m = readExercise(id, CURL).mistakes.find((x) => x.id === "elbows_drift");
      return m === undefined ? undefined : { ...m, source: null };
    };
    for (const id of NO_PAD) expect([id, of(id)]).toEqual([id, of("barbell_curl")]);
    const rule = CURL.rules.find((r) => r.name === "upper arm stays");
    expect(of("barbell_curl")).toMatchObject({
      camera: "checked",
      read: { kind: "value", measures: ["upper arms lean"] },
      at: "rep",
      view: "side",
      against: "standing",
      atMost: rule?.atMost,
      refused: { rule: "upper arm stays", words: ELBOWS },
      coach: { words: ELBOWS },
    });
    expect(rule?.atMost).toBe(51);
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
  // A dumbbell clean from the floor, facing the phone (54t-ii): each line tried against it refused a proper seated curl.
  ["power_clean_dumbbell_1 1.5-7.6 s", 1],
  // His hands before his first press, as he sets the machine up (54r).
  ["leg_press_3", 1],
  ["usual_v05", 2],
  ["usual_v12", 4],
];
// Each raised once more by 54s-i: the curl gained "arms stay low", so a one-arm kettlebell push press's free arm, bending for
// balance while the other arm presses overhead, is never a curl (the four 54m-i-b gave "elbows at your sides" to 3, the
// preacher curls to 2).
const VERSIONS = [
    ["barbell_curl", 8, "d3fd96fe26369071e085a5e28e18803bc5990e4ea6677ae291e66aa7c6e6a996"],
    ["standing_ez_bar_curl", 8, "203c351bf5185a89f317a2d4a0b36051e203ea8b93416e3bed7f01559b7c6b51"],
    ["seated_dumbbell_curl", 8, "4f141ef142ac929fce854bff934a0e923f2fba4ad4b0e7a2f9ec80c7c496f631"],
    ["incline_dumbbell_curl", 8, "f06349869d899c7cdb23b7838210d0193973dcdb1297c149cea8c236fef22081"],
    ["ez_bar_preacher_curl", 7, "e7bae0ea15e1dd11760b688cddf43e13e0e683370ae4ef4e96fbbf224439cd44"],
    ["dumbbell_preacher_curl", 7, "d8c12ddcb43f2c4bb884e79ec318c5609f1deccceb5bf4d5d053f6c07cd05073"],
    ["dumbbell_hammer_preacher_curl", 7, "5030705f16bd8432e6f6bb6e61225c3229a3cd9eafa59cb0ab4881b6cfa0ab03"],
    ["cable_preacher_curl", 7, "3c7946d387c1e1fef2c5283c05818785a8d127c83dfc7a594c598997fa0222a8"],
] as const;

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each(VERSIONS)("%s: its file and the curl's are what version %i was made from", (id, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text("movements/curl.json")).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
