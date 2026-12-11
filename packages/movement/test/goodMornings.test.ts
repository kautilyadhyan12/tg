// The good morning and the 45-degree hip extension (ROADMAP 54l-ii; spec Part 2 §12.5 "As built, the good morning and the hip
// extension"): Kd's Barbell Good Morning and 45-Degree Hip Extension folders, a movement each (measured 2026-12-10: the hips fold
// in both, but a good morning's shoulders sink 0.26 to 0.65 of a leg and a hip extension's 0.76 to 1.03, so one depth line could
// not hold both). The worst thing: a proper good morning or hip extension refused or wrongly told to change its form, or a squat,
// a deadlift, a swing or a leg raise counted as one. The real videos first; then each rule the job added, drawn on its own by its
// own name; then the hip extension's one checked mistake, leaning back past a straight line at the top.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type RepResult, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const GOOD_MORNING = readMovement("good-morning");
const HIP_EXTENSION = readMovement("hip-extension");
const VIDEOS = proofVideos();
const GM_FILE = "barbell_good_morning";
const HE_FILE = "hip_extension_45_degree";
const STRAIGHT_LINE = "Stop when your body is in a straight line.";

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined && e.replayOpen === undefined;
  });

describe("the worst thing: a proper good morning or hip extension is never miscounted, nor wrongly told to change its form", () => {
  it("every set Kd's two folders hold is tried: 3 good mornings of 3 people, 6 reps; 4 hip extensions of 2 people, 8 reps", () => {
    const gm = judgedOf(GOOD_MORNING);
    const he = judgedOf(HIP_EXTENSION);
    expect([gm.length, new Set(gm.map((v) => v.entry.person)).size, gm.reduce((n, v) => n + (v.entry.reps ?? 0), 0)]).toEqual([3, 3, 6]);
    expect([he.length, new Set(he.map((v) => v.entry.person)).size, he.reduce((n, v) => n + (v.entry.reps ?? 0), 0)]).toEqual([4, 2, 8]);
  });

  it("each good morning counts every rep counted by eye, nothing marked, and the coach says only the count", () => {
    const file: ExerciseCamera = readExercise(GM_FILE, GOOD_MORNING);
    for (const v of judgedOf(GOOD_MORNING)) {
      const run = runMovement(GOOD_MORNING, v.video, file);
      const said = saidOf(run.reps, speaking(file, GOOD_MORNING)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });

  it("each proper hip extension counts every rep, nothing marked and nothing said; the wrong-form one counts too, marked on both reps and told once", () => {
    const file: ExerciseCamera = readExercise(HE_FILE, HIP_EXTENSION);
    const rows = judgedOf(HIP_EXTENSION).map((v) => {
      const run = runMovement(HIP_EXTENSION, v.video, file);
      return [v.video.label, run.count, made(run.reps), saidOf(run.reps, speaking(file, HIP_EXTENSION)).map((s) => s.words), told(run.reps)];
    });
    expect(rows).toEqual([
      ["hip_extension_1 0.53-6.37 s", 1, [], [], []],
      ["hip_extension_2 0.4-6.57 s", 2, [], [], []],
      // Kd's wrong-form video (45-Degree Hip Extension3 wrong form): each top leans back about 17 degrees past the thighs' line.
      ["hip_extension_3", 2, ["leans_back_top", "leans_back_top"], [STRAIGHT_LINE], []],
      ["hip_extension_4", 3, [], [], []],
    ]);
  });

  it.each([GOOD_MORNING, HIP_EXTENSION])("$name: with each person left out of the numbers, every set still counts by eye", (movement) => {
    const table = proofTable(movement, VIDEOS);
    const mine = table.rows.filter((r) => r.entry.movement === movement.name && r.entry.reps !== null);
    expect(mine.length).toBeGreaterThan(2);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });
});

describe("the worst thing next: no other movement is counted as a good morning or a hip extension, nor told anything", () => {
  it.each([GOOD_MORNING, HIP_EXTENSION])("$name: every other movement's video counts 0 and is told nothing, with every set of numbers", (movement) => {
    const table = proofTable(movement, VIDEOS);
    const others = table.rows.filter((r) => isOther(r.entry, movement.name) && r.entry.open === undefined);
    const labels = others.map((r) => r.label);
    // The squats, the deadlifts and Romanian deadlifts, the swings, the rows, the leg raises, the presses, the sit-ups, the hip
    // thrusts, his own floor videos, and the other new movement's videos.
    for (const kind of [/^squat_normal/, /^prisoner_squat/, /deadlift/, /swing/, /row/, /leg_raise/, /press/, /sit_up/, /hip_thrust/, /^usual_v/, /^floor_phone_test/, movement === GOOD_MORNING ? /hip_extension/ : /good_morning/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
    expect(others.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
    expect(others.filter((r) => (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.leftOut])).toEqual([]);
    expect(table.worstOther).toBe(0);
  });
});

// ── Each rule the job added, drawn on its own ─────────────────────────────────────────────────────────────────────────────
interface Body {
  shoulders: number;
  trunk: number;
  hips: number;
  knees: readonly [number, number];
  thighs: number;
  /** Both wrists' height above the floor, legs; null where the camera does not read them. */
  wrists: number | null;
}
const ASPECT = 9 / 16;
const STEP = 1000 / 30;
/** How far down a rep is, 0 to 1: at the top until 1.5 s, down by 2.7 s, held 0.3 s, back up by 4.2 s, then at the top. */
const downAt = (t: number): number => (t < 1500 ? 0 : t < 2700 ? (t - 1500) / 1200 : t < 3000 ? 1 : t < 4200 ? 1 - (t - 3000) / 1200 : 0);

/** A good morning as Kd's people do one: the shoulders sink `drop` of a leg from 1.85 as the trunk bends to `lean` and the hips
 *  fold to 85, the knees soft, the bar across the upper back holding the hands at the shoulders, the thighs tilting back 25. */
const morning =
  (drop = 0.6, lean = 70) =>
  (t: number): Body => {
    const p = downAt(t);
    const shoulders = 1.85 - drop * p;
    return { shoulders, trunk: 3 + (lean - 3) * p, hips: 175 - 90 * p, knees: [172 - 17 * p, 170 - 17 * p], thighs: 3 + 25 * p, wrists: shoulders - 0.05 };
  };

/** A hip extension as Kd's people do one, side on: the thighs on the pad at 45 degrees from hanging, the trunk in line with them
 *  at the top (45 from upright) and turned down `turn` degrees, the hips folding to 90, the knees straight, the arms crossed on
 *  the chest holding the hands 0.2 of a leg below the shoulders. */
const extension =
  (turn = 90, top = 45) =>
  (t: number): Body => {
    const p = downAt(t);
    const shoulders = 1.35 - 0.95 * p;
    return { shoulders, trunk: top + turn * p, hips: 178 - 88 * p, knees: [176, 175], thighs: 45, wrists: shoulders - 0.2 };
  };

interface Rep {
  verdict: string;
  rule: string | null;
  reason: string | null;
  made: string[];
}
/** Every rep the matcher gives for a drawn body, as it gives it. */
function repResults(movement: Movement, shape: (t: number) => Body, exercise: ExerciseCamera | null = null, until = 6000): RepResult[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, exercise);
  const out: RepResult[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ["shoulders height", reading(d.shoulders)],
      ["trunk lean", reading(d.trunk)],
      ["left hip", reading(d.hips)],
      ["right hip", reading(d.hips)],
      ["left knee", reading(d.knees[0])],
      ["right knee", reading(d.knees[1])],
      ["left thigh lean", reading(d.thighs)],
      ["right thigh lean", reading(d.thighs)],
      ["left wrist height", reading(d.wrists)],
      ["right wrist height", reading(d.wrists)],
      // Side on: the picture shows a tenth of the hips' line from left to right.
      ["hips apart", { flat: 0.02, world: 0.3, shown: 0.1, off: 0 }],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.8, trunk: 0.5, onFloor: true, readings, fresh: false };
    const f = m.next(body, measured);
    if (f.rep !== null) out.push(f.rep);
  }
  const last = m.finish();
  if (last?.rep) out.push(last.rep);
  return out;
}
function reps(movement: Movement, shape: (t: number) => Body, exercise: ExerciseCamera | null = null, until = 6000): Rep[] {
  return repResults(movement, shape, exercise, until).map((r) => ({ verdict: r.verdict, rule: r.rule, reason: r.reason, made: r.form.filter((x) => x.status === "made").map((x) => x.mistake) }));
}
const COUNTED: Rep[] = [{ verdict: "counted", rule: null, reason: null, made: [] }];
const otherBy = (rule: string): Rep[] => [{ verdict: "other", rule, reason: null, made: [] }];
const verdicts = (rs: readonly Rep[]): (string | null)[][] => rs.map((r) => [r.verdict, r.reason]);

describe("a good morning drawn as Kd's people do one, and the one rule that each case below breaks", () => {
  it("the shoulders sink 0.6 of a leg as the trunk bends to 70 degrees and the hips fold: counted", () => {
    expect(reps(GOOD_MORNING, morning())).toEqual(COUNTED);
  });

  it("the shallowest of Kd's people, the man facing the phone (the shoulders 0.27 of a leg, the trunk 45): counted", () => {
    expect(reps(GOOD_MORNING, morning(0.27, 45))).toEqual(COUNTED);
  });

  it.each([
    [0.17, "counted", null],
    [0.14, "short", "Go lower to count."],
    [0.1, "other", null],
  ])("depth, the research file's lightest good morning: the shoulders sunk %f of a leg: %s", (drop, verdict, reason) => {
    expect(verdicts(reps(GOOD_MORNING, morning(drop, 45)))).toEqual([[verdict, reason]]);
  });

  it("hips bend: the shoulders sinking as far with the hips folded only to 140 (a press's dip) is another movement", () => {
    expect(reps(GOOD_MORNING, (t) => ({ ...morning()(t), hips: 175 - 35 * downAt(t) }))).toEqual(otherBy("hips bend"));
  });

  it("knees stay straight: the knees bent to 100 at the bottom (a back squat) is another movement", () => {
    expect(reps(GOOD_MORNING, (t) => ({ ...morning()(t), knees: [172 - 72 * downAt(t), 170 - 70 * downAt(t)] }))).toEqual(otherBy("knees stay straight"));
  });

  it("hands stay high: the hands dropping 0.75 of a leg below the shoulders at the bottom (a kettlebell swing) is another movement", () => {
    expect(reps(GOOD_MORNING, (t) => ({ ...morning()(t), wrists: morning()(t).shoulders - 0.05 - 0.7 * downAt(t) }))).toEqual(otherBy("hands stay high"));
  });

  it("legs stay still: the thighs swung up 90 degrees (a captain's chair leg raise, slowed) is another movement", () => {
    expect(reps(GOOD_MORNING, (t) => ({ ...morning()(t), thighs: 3 + 90 * downAt(t) }))).toEqual(otherBy("legs stay still"));
  });

  it("the hands and the thighs not seen all through: their rules decide nothing, and the good morning counts", () => {
    expect(reps(GOOD_MORNING, (t) => ({ ...morning()(t), wrists: null }))).toEqual(COUNTED);
  });

  it.each([
    ["the trunk 25 degrees forward at the top (a bent-over row's set-up)", (t: number) => ({ ...morning()(t), trunk: 25 + 45 * downAt(t) })],
    ["both knees at 150 at the top (standing half bent)", (t: number) => ({ ...morning()(t), knees: [150, 150] as const })],
    ["the hands hanging at the top, 0.8 of a leg below the shoulders (a deadlift)", (t: number) => ({ ...morning()(t), wrists: morning()(t).shoulders - 0.8 })],
  ])("standing ready: %s is never ready: nothing begins, nothing said", (_name, shape) => {
    expect(reps(GOOD_MORNING, shape)).toEqual([]);
  });
});

describe("a hip extension drawn as Kd's people do one, and the one rule that each case below breaks", () => {
  it("the trunk turns down 90 degrees from the thighs' line as the hips fold to 90: counted", () => {
    expect(reps(HIP_EXTENSION, extension())).toEqual(COUNTED);
  });

  it.each([
    [62, "counted", null],
    [50, "short", "Go lower to count."],
    [35, "other", null],
  ])("depth, the research file's 60 degrees of hip bend: the trunk turned %i degrees: %s", (turn, verdict, reason) => {
    expect(verdicts(reps(HIP_EXTENSION, (t) => ({ ...extension(turn)(t), hips: 178 - Math.max(turn, 60) * downAt(t) })))).toEqual([[verdict, reason]]);
  });

  it("hips bend: the trunk turning as far with the hips folded only to 125 is another movement", () => {
    expect(reps(HIP_EXTENSION, (t) => ({ ...extension()(t), hips: 178 - 53 * downAt(t) }))).toEqual(otherBy("hips bend"));
  });

  it("legs stay still: the thighs lifting off the pad 30 degrees is another movement", () => {
    expect(reps(HIP_EXTENSION, (t) => ({ ...extension()(t), thighs: 45 + 30 * downAt(t) }))).toEqual(otherBy("legs stay still"));
  });

  it("hands stay high: the arms dropping to hang, the hands 0.7 of a leg below the shoulders, is another movement", () => {
    expect(reps(HIP_EXTENSION, (t) => ({ ...extension()(t), wrists: extension()(t).shoulders - 0.2 - 0.5 * downAt(t) }))).toEqual(otherBy("hands stay high"));
  });

  it.each([
    ["the thighs hanging at 10 degrees (standing)", (t: number) => ({ ...extension()(t), thighs: 10 })],
    ["the thighs at 85 degrees (lying along the floor or a flat bench)", (t: number) => ({ ...extension()(t), thighs: 85 })],
    ["the hips folded to 140 at the top", (t: number) => ({ ...extension()(t), hips: 140 - 50 * downAt(t) })],
  ])("standing ready: %s is never ready: nothing begins, nothing said", (_name, shape) => {
    expect(reps(HIP_EXTENSION, shape)).toEqual([]);
  });
});

describe("the hip extension's checked mistake: leaning back past a straight line at the top", () => {
  const file = readExercise(HE_FILE, HIP_EXTENSION);
  it.each([
    [12, ["leans_back_top"]],
    [8, []],
    [0, []],
    [-12, []],
  ] as const)("the trunk %i degrees more upright than the thighs at the top: marked past 10 degrees, never short of it", (past, want) => {
    const r = reps(HIP_EXTENSION, extension(90 + past, 45 - past), file);
    expect(r.map((x) => [x.verdict, x.made])).toEqual([["counted", want]]);
  });

  // 54l-ii's review (H1): a rep is judged on its own top, never on the standing the matcher remembers, which a lean back once
  // taken as the highest held for every later rep: a member who leaned back once and then did as the coach said was marked on
  // every rep and told again. And (L1) a top passed through, never held still, is read too.
  /** A set on the bench: at the top `tops[0]` degrees past the thighs' line for 1.5 s, then for each later top a rep down to
   *  hanging (1.2 s), 0.3 s there, back up (1.2 s) to that top, held `hold` s. */
  const set =
    (tops: readonly number[], hold: number) =>
    (t: number): Body => {
      const lean = (past: number): number => 45 - past;
      const shape = (trunk: number): Body => ({ ...extension()(0), trunk, hips: 178 - Math.max(0, trunk - lean(0)) * (88 / 90) });
      let at = t - 1500;
      if (at < 0) return shape(lean(tops[0] ?? 0));
      for (let r = 1; r < tops.length; r++) {
        const from = lean(tops[r - 1] ?? 0);
        const to = lean(tops[r] ?? 0);
        if (at < 1200) return shape(from + (135 - from) * (at / 1200));
        if (at < 1500) return shape(135);
        if (at < 2700) return shape(135 + (to - 135) * ((at - 1500) / 1200));
        if (at < 2700 + hold * 1000) return shape(to);
        at -= 2700 + hold * 1000;
      }
      return shape(lean(tops[tops.length - 1] ?? 0));
    };
  const until = (tops: readonly number[], hold: number): number => 1500 + (tops.length - 1) * (2700 + hold * 1000) + 1500;
  const marks = (tops: readonly number[], hold: number) => {
    const rs = repResults(HIP_EXTENSION, set(tops, hold), file, until(tops, hold));
    return { reps: rs.map((r) => [r.verdict, r.form.filter((x) => x.status === "made").map((x) => x.mistake)]), said: saidOf(rs, speaking(file, HIP_EXTENSION)).map((x) => x.words) };
  };
  const FINE = ["counted", []];
  const MADE = ["counted", ["leans_back_top"]];

  it.each([
    ["straight at every top, each held 0.4 s", [0, 0, 0, 0], 0.4, [FINE, FINE, FINE], []],
    ["leant back 17 at the set-up, straight after", [17, 0, 0, 0], 0.4, [MADE, FINE, FINE], []],
    ["leant back once, after the first rep, straight after", [0, 17, 0, 0, 0], 0.4, [FINE, MADE, FINE, FINE], []],
    ["leant back once, then eight straight tops held 0.5 s", [0, 17, 0, 0, 0, 0, 0, 0, 0, 0], 0.5, [FINE, MADE, FINE, FINE, FINE, FINE, FINE, FINE, FINE], []],
    ["leant back once, then straight tops held 0.9 s", [0, 17, 0, 0, 0], 0.9, [FINE, MADE, FINE, FINE], []],
    ["leant back 17 at the set-up, then straight tops held 1.2 s", [17, 0, 0, 0], 1.2, [MADE, FINE, FINE], []],
  ] as const)("%s: each rep is judged on its own top, and one lean back is never said", (_name, tops, hold, want, said) => {
    expect(marks(tops, hold)).toEqual({ reps: want, said });
  });

  it("leant back at two tops running, each passed through in a tenth of a second, never held still: marked on both, said once", () => {
    expect(marks([0, 17, 17, 0], 0.1)).toEqual({ reps: [FINE, MADE, MADE], said: [STRAIGHT_LINE] });
  });

  // The re-check (H2): the first rep's top is read on the bench, never from the person standing beside it before they got on,
  // whose upright trunk reads higher than any top on a 45-degree bench and whose undirected leans can read past the line.
  it("standing beside the bench 3 s, a leg forward to climb on (the thighs 10 to 18 degrees, the trunk upright), then on it, settled 2 s, and three straight reps: all fine, nothing said", () => {
    const onBench = set([0, 0, 0, 0], 0.4);
    const shape = (t: number): Body => {
      if (t < 3000) return { ...extension()(0), trunk: 2, thighs: 14 + 4 * Math.sin(t / 300), hips: 178 };
      if (t < 5000) {
        const p = (t - 3000) / 2000;
        return { ...extension()(0), trunk: 2 + 43 * p, thighs: 14 + 31 * p, hips: 178 };
      }
      return onBench(t - 5000 + 1500 - 2000);
    };
    const rs = repResults(HIP_EXTENSION, shape, file, 5000 + 2000 + 3 * 3100 + 1500);
    expect({ reps: rs.map((r) => [r.verdict, r.form.filter((x) => x.status === "made").map((x) => x.mistake)]), said: saidOf(rs, speaking(file, HIP_EXTENSION)).map((x) => x.words) }).toEqual({ reps: [FINE, FINE, FINE], said: [] });
  });

  // The second re-check (L5): the climb onto the bench, once the thighs are on the pad but before the trunk tips down to their line,
  // is no top either: the first rep's top is read only once the person has stood still in the start position.
  it("getting on the bench, the thighs on the pad while the trunk is still 8 to 20 degrees from upright, then settled 2 s, and three straight reps: all fine, nothing said", () => {
    const onBench = set([0, 0, 0, 0], 0.4);
    const shape = (t: number): Body => {
      if (t < 2000) return { ...extension()(0), trunk: 2, thighs: 14, hips: 178 };
      if (t < 3000) {
        const p = (t - 2000) / 1000;
        return { ...extension()(0), trunk: p < 0.6 ? 2 + 18 * (p / 0.6) : 20 + 25 * ((p - 0.6) / 0.4), thighs: 14 + 31 * Math.min(1, p / 0.6), hips: 178 };
      }
      return onBench(t - 3000 + 1500 - 2000);
    };
    const rs = repResults(HIP_EXTENSION, shape, file, 3000 + 2000 + 3 * 3100 + 1500);
    expect({ reps: rs.map((r) => [r.verdict, r.form.filter((x) => x.status === "made").map((x) => x.mistake)]), said: saidOf(rs, speaking(file, HIP_EXTENSION)).map((x) => x.words) }).toEqual({ reps: [FINE, FINE, FINE], said: [] });
  });

  it("each rep is judged on the top before it, so a lean back at the set's last top is never read (a limit, in plain sight)", () => {
    expect(marks([0, 0, 17], 0.4).reps).toEqual([FINE, FINE]);
  });
});

describe("each exercise's camera file: every mistake of its research file, marked", () => {
  it("the research files' own lists, one id each: the good morning's 7 (its last split in two), the hip extension's 14", () => {
    expect([readExercise(GM_FILE, GOOD_MORNING).mistakes.length, readExercise(HE_FILE, HIP_EXTENSION).mistakes.length]).toEqual([8, 14]);
  });

  it("the good morning checks nothing but its depth (counted short), so the camera counts it only; every other says why not", () => {
    const file = readExercise(GM_FILE, GOOD_MORNING);
    expect(file.mistakes.filter((m) => m.camera === "checked").map((m) => m.id)).toEqual([]);
    expect(file.mistakes.filter((m) => m.camera === "counting").map((m) => m.id)).toEqual(["range_short"]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });

  it("the hip extension checks one, leaning back past a straight line at the top, and the coach says it; every other says why not", () => {
    const file = readExercise(HE_FILE, HIP_EXTENSION);
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)).toEqual(["leans_back_top"]);
    const check = file.mistakes.find((m) => m.id === "leans_back_top");
    expect(check?.camera === "checked" ? [check.at, check.view, check.atMost, "words" in check.coach ? check.coach.words : null] : null).toEqual(["top", "side", 10, STRAIGHT_LINE]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });
});

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    [GM_FILE, "good-morning", 1, "89319bed8cfb2a31121e554bfc9711a491bdf70c799f9b6d01dc900db668f5c4"],
    [HE_FILE, "hip-extension", 1, "26b465427bf2daa82bdd274e39047f93a967e9102e8de2ba35becf5dd39cac30"],
  ] as const)("%s on %s: its file and its movement's are what version %i was made from", (id, movement, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
