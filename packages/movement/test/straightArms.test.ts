// The straight arms (ROADMAP 54p; spec Part 2 §12.5 "As built, the straight arms"): Kd's Weight-Plate Halo and Kettlebell Halo, PVC Shoulder
// Pass-Through and Chest-Supported Dumbbell Reverse Fly folders, three movements of their own. The worst thing: a proper rep refused, or another
// exercise counted as one (an overhead press takes the arms up as a halo does). The real videos first; then each rule, drawn on its own. Every
// other movement's videos are in straightArmsOthersProof.test.ts.
import { describe, expect, it } from "vitest";
import { KP, exerciseCameraSchema, mistakeMark, type Movement, type MovementFrame } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkExercise, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { readBody } from "../scripts/bodyReading.js";
import { MOVEMENT_VIDEOS, forMovement } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { armsSwung } from "../scripts/mistakes.js";

const HALO = readMovement("halo");
const PASS = readMovement("pass-through");
const FLY = readMovement("reverse-fly");
const MINE = [HALO, PASS, FLY] as const;
const NEAR = ["overhead-press", "push-press", "sots-press", "triceps-extension", "curl", "front-raise", "lat-pulldown", "straight-arm-pulldown", "bent-over-row", "chest-fly", "snatch"].map(readMovement);
const IDS = [
  ["weight_plate_halo", HALO],
  ["kettlebell_halo", HALO],
  ["pvc_shoulder_pass_through", PASS],
  ["chest_supported_dumbbell_reverse_fly", FLY],
] as const;
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((e) => MINE.some((m) => m.name === e.movement)));
const videoOf = (label: string): ProofVideo => {
  const v = VIDEOS.find((x) => x.video.label.startsWith(label));
  if (v === undefined) throw new Error(label);
  return v;
};
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement): ProofVideo[] =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper rep is never miscounted, nor told anything, and never counted as another exercise", () => {
  it("every set Kd's four folders hold is tried", () => {
    expect(MINE.map((m) => judgedOf(m).map((v) => [v.video.label, v.entry.reps]))).toEqual([
      [
        ["halo_plate", 4],
        ["halo_plate_1", 2],
        ["halo_plate_2 0.95-6.2 s", 2],
        ["halo_kettlebell_0 0.5-3.97 s", 2],
        ["halo_kettlebell", 2],
        ["halo_kettlebell_2", 2],
      ],
      [
        ["pass_through_1", 3],
        ["pass_through_2 0-11.65 s", 2],
        ["pass_through_3", 3],
        ["pass_through_4 0-12.25 s", 1],
      ],
      [
        ["reverse_fly_1", 2],
        ["reverse_fly_2", 3],
        ["reverse_fly_3", 2],
      ],
    ]);
  });

  it.each(IDS)("under %s: every rep counted by eye counts, nothing marked or said; none is another of the three, a press, a pull, a row, a raise or a curl", (id, movement) => {
    const file = readExercise(id, movement);
    const others = [...MINE.filter((m) => m !== movement), ...NEAR];
    for (const v of judgedOf(movement)) {
      const run = runMovement(movement, v.video, file);
      const marked = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made"));
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      const wrong = others.map((m) => runMovement(m, v.video));
      expect([v.video.label, run.count, marked, said, told(run.reps), wrong.map((w) => w.count), wrong.flatMap((w) => told(w.reps))]).toEqual([v.video.label, v.entry.reps, [], [], [], others.map(() => 0), []]);
    }
  });
});

// ── An arm's way round its shoulder ("arms round") ─────────────────────────────────────────────────────────────
/** Somebody standing with the pipe at the thighs, the one picture held, and their arms swung round from there. */
const SWUNG = [
  ["pass_through_4", 5700],
  ["pass_through_1", 4000],
  ["pass_through_3", 7000],
] as const;
const swung = (label: string, at: number, seconds: number, degrees: (t: number) => number): { v: ProofVideo; frames: MovementFrame[] } => {
  const v = videoOf(label);
  const first = v.video.frames[0];
  if (first === undefined) throw new Error(label);
  const still = v.video.frames.reduce((a, b) => (Math.abs(b.t - at) < Math.abs(a.t - at) ? b : a), first);
  return { v, frames: armsSwung(degrees)(Array.from({ length: seconds * 30 }, (_, n) => ({ ...still, t: Math.round((n * 1000) / 3) / 10 }))) };
};
/** From 1 s on, `reps` times out to `top` and back, `each` seconds a time. */
const thereAndBack =
  (top: number, each = 4, reps = 3) =>
  (t: number): number => {
    const k = (t / 1000 - 1) / each;
    return k < 0 || k >= reps ? 0 : top * (k % 1 < 0.5 ? (k % 1) * 2 : 2 - (k % 1) * 2);
  };
const passes = (label: string, at: number, seconds: number, degrees: (t: number) => number): { count: number; said: string[] } => {
  const { v, frames } = swung(label, at, seconds, degrees);
  const run = runMovement(PASS, { ...v.video, frames });
  return { count: run.count, said: [...new Set(told(run.reps))] };
};
const BEHIND = "Take the pipe all the way behind you to count.";

describe("the pass-through: over the head, down behind and back, and nothing else an arm does", () => {
  it.each(SWUNG)("%s: three drawn from the thighs to behind and back count three, told nothing", (label, at) => {
    expect(passes(label, at, 14, thereAndBack(320))).toEqual({ count: 3, said: [] });
  });

  it.each(SWUNG)("%s: begun with the arms behind, as the clip's first picture shows: each time back in front after going behind counts, told nothing", (label, at) => {
    // Behind, in front, behind, in front, behind, in front and behind again: back in front after going behind twice.
    expect(passes(label, at, 15, (t) => 320 - thereAndBack(320)(t))).toEqual({ count: 2, said: [] });
  });

  it.each(SWUNG)("%s: arms swung in circles, either way round, 1 to 4 seconds a circle: never counted", (label, at) => {
    const ways = [1, 1.5, 2, 3, 4].flatMap((each) => [1, -1].map((way) => passes(label, at, 13, (t) => way * Math.max(0, t / 1000 - 1) * (360 / each)).count));
    expect(ways).toEqual(ways.map(() => 0));
  });

  it.each(SWUNG)("%s: raised overhead and let down again: nothing counted, nothing said", (label, at) => {
    expect(passes(label, at, 11, thereAndBack(175, 3))).toEqual({ count: 0, said: [] });
  });

  it.each(SWUNG)("%s: taken over, and not far enough down behind: told where it goes", (label, at) => {
    expect(passes(label, at, 11, thereAndBack(255, 3))).toEqual({ count: 0, said: [BEHIND] });
  });

  it("the way round is followed on: 0 to 50 in front, past 180 overhead, over 330 behind, on both of a side-on woman's ends", () => {
    const run = readBody(videoOf("pass_through_4").video.frames);
    const at = (t: number): number => Math.round(run.measured.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).readings.get("left arm round")?.world ?? Number.NaN);
    // By eye: overhead on the way behind, behind her, overhead on the way back, at her thighs; and again.
    expect([at(2670) > 330, at(4070) > 150 && at(4070) < 210, at(5700) > -30 && at(5700) < 50, at(7200) > 150 && at(7200) < 210, at(9000) > 330, at(12000) < 50]).toEqual([true, true, true, true, true, true]);
  });

  it("first seen with the arm a little behind hanging, it is in front; lifted further back, it was behind all along", () => {
    const way = (degrees: (t: number) => number): number[] => {
      const { frames } = swung("pass_through_4", 5700, 4, degrees);
      return readBody(frames).measured.flatMap((m) => m.readings.get("left arm round")?.world ?? []);
    };
    const back = way((t) => -Math.min(60, 20 + Math.max(0, t / 1000 - 1) * 60));
    expect(Math.min(...back)).toBeGreaterThanOrEqual(-75);
    const further = way((t) => -Math.min(110, 20 + Math.max(0, t / 1000 - 1) * 60));
    expect(further[further.length - 1]).toBeGreaterThan(230);
  });
});

// ── The halo's and the reverse fly's rules, drawn on their own ─────────────────────────────────────────────────
interface Arm {
  /** The upper arm and the forearm from hanging and the elbow, degrees; null where not seen. */
  upper: number | null;
  forearm: number | null;
  elbow: number | null;
}
interface Pose {
  left: Arm;
  right: Arm;
  trunk: number;
  /** How far apart the hands are, and how high they stand over the shoulders, trunks. */
  apart: number | null;
  over: number | null;
}
type Shape = (t: number) => Pose;
const STEP = 1000 / 30;

/** The reps the matcher gives as the body does this, until `until` ms. */
function reps(movement: Movement, shape: Shape, until = 6000): { verdict: string; rule: string | null; reason: string | null }[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: { verdict: string; rule: string | null; reason: string | null }[] = [];
  const keep = (rep: ReturnType<MovementMatcher["next"]>["rep"]): void => {
    if (rep !== null) out.push({ verdict: rep.verdict, rule: rep.rule, reason: rep.reason });
  };
  const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) =>
    i === KP.left_hip || i === KP.right_hip
      ? { x: i === KP.left_hip ? 0.45 : 0.55, y: 0.4, world: [i === KP.left_hip ? 0.15 : -0.15, 0, 0], raw: { x: 0.5, y: 0.4 } }
      : { x: 0.5, y: 0.6, world: [0, 0, 0], raw: { x: 0.5, y: 0.6 } },
  );
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const mean = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : (a + b) / 2);
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const { left, right, trunk, apart, over } = shape(t);
    const higher = (left.upper ?? -1) >= (right.upper ?? -1) ? left : right;
    const given = new Map<string, Reading>([
      ["left upper arm lean", reading(left.upper)],
      ["right upper arm lean", reading(right.upper)],
      ["upper arms lean", reading(mean(left.upper, right.upper))],
      ["higher upper arm lean", reading(higher.upper)],
      ["left forearm lean", reading(left.forearm)],
      ["right forearm lean", reading(right.forearm)],
      ["forearms lean", reading(mean(left.forearm, right.forearm))],
      ["left elbow", reading(left.elbow)],
      ["right elbow", reading(right.elbow)],
      ["both elbows", reading(mean(left.elbow, right.elbow))],
      ["trunk lean", reading(trunk)],
      ["hands apart", reading(apart)],
      ["hands over shoulders", reading(over)],
      ["hips apart", { flat: 0.4, world: 0.4, shown: 0.9, off: 0 }],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const body: SteadyBody = { t, aspect: 9 / 16, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    keep(m.next(body, measured).rep);
  }
  for (let last = m.finish(); last !== null; last = m.finish()) keep(last.rep);
  return out;
}
const COUNTED = [{ verdict: "counted", rule: null, reason: null }];
const ROUND = "Circle all the way around your head to count.";

/** How far round the head the weight is at `t`, 0 to 1: at the chest until 1.5 s, all the way round `over` seconds later. */
const roundAt = (t: number, over = 2): number => Math.min(1, Math.max(0, (t - 1500) / 1000 / over));
/** A circle as Kd's people make it: the arm across the face goes up first and the other after it, both up behind the head. `width`: how much
 *  of the way each arm is up for; `peak`: how high each goes. */
const circle =
  (change: Partial<Pose> & { width?: number; peak?: number; elbow?: number; forearm?: number } = {}, way: (t: number) => number = roundAt): Shape =>
  (t) => {
    const { width = 0.75, peak = 170, elbow = 80, forearm = 125 } = change;
    const k = way(t);
    const up = (from: number): number => 20 + (peak - 20) * Math.sin(Math.PI * Math.min(1, Math.max(0, (k - from) / width)));
    const [left, right] = [up(0), up(1 - width)];
    const high = Math.sin(Math.PI * k);
    return {
      left: { upper: left, forearm, elbow },
      right: { upper: right, forearm, elbow },
      trunk: 3 + ((change.trunk ?? 3) - 3) * high,
      apart: change.apart === undefined ? 0.5 : change.apart,
      over: change.over === undefined ? -0.3 + 0.95 * high : change.over === null ? null : -0.3 + (change.over + 0.3) * high,
    };
  };

describe("the halo: all the way round, past one ear and then the other", () => {
  it("one circle counts one, either way round; slowly and quickly too", () => {
    const mirrored: Shape = (t) => {
      const p = circle()(t);
      return { ...p, left: p.right, right: p.left };
    };
    expect([reps(HALO, circle()), reps(HALO, mirrored), reps(HALO, circle({}, (t) => roundAt(t, 6)), 9500), reps(HALO, circle({}, (t) => roundAt(t, 1)))]).toEqual([COUNTED, COUNTED, COUNTED, COUNTED]);
  });

  it("taken behind the head and back the same way, past one ear alone: not counted, and told nothing", () => {
    const halfAndBack = circle({}, (t) => 0.5 - Math.abs(0.5 - roundAt(t, 2)));
    expect(reps(HALO, halfAndBack).filter((r) => r.verdict === "counted" || r.reason !== null)).toEqual([]);
  });

  it("lifted straight over the head, down behind it and back, both arms alike: not counted, and told nothing", () => {
    const over: Shape = (t) => {
      const p = circle({ width: 1 })(t);
      return { ...p, right: p.left };
    };
    expect(reps(HALO, over).filter((r) => r.verdict === "counted" || r.reason !== null)).toEqual([]);
  });

  it("behind the head both arms are up: a little short of it is told to go all the way round", () => {
    expect([reps(HALO, circle({ width: 0.67 })), reps(HALO, circle({ width: 0.63 }))]).toEqual([COUNTED, [{ verdict: "short", rule: "both arms over", reason: ROUND }]]);
  });

  it.each<readonly [string, Parameters<typeof circle>[0], Parameters<typeof circle>[0]]>([
    ["an arm goes overhead", { peak: 153 }, { peak: 148 }],
    ["forearms lie back", { elbow: 120, forearm: 153 }, { elbow: 120, forearm: 158 }],
    ["hands stay by the head", { over: 0.87 }, { over: 0.95 }],
    ["hands stay close", { apart: 1.5 }, { apart: 1.6 }],
    ["trunk still", { trunk: 27 }, { trunk: 30 }],
  ])("%s: counted just inside its line, another movement just outside, told nothing", (rule, inside, outside) => {
    expect([reps(HALO, circle(inside)), reps(HALO, circle(outside))]).toEqual([COUNTED, [{ verdict: "other", rule, reason: null }]]);
  });

  it("an elbow folded tight is never asked how its forearm lies: a plate hides the other", () => {
    expect(reps(HALO, circle({ elbow: 80, forearm: 168 }))).toEqual(COUNTED);
  });

  it("from the side the far arm shows for half of the circle: what it was not seen doing is not asked", () => {
    const rights = runMovement(HALO, videoOf("halo_plate_1").video).reps.map((r) => r.readings["past the other ear"] ?? null);
    expect(rights).toEqual([null, null]);
    // Hidden all through, and hidden for the second half.
    const hidden = (from: number): Shape => (t) => ({ ...circle()(t), right: roundAt(t) >= from ? { upper: null, forearm: null, elbow: null } : circle()(t).right });
    expect([reps(HALO, hidden(0)), reps(HALO, hidden(0.5))].map((r) => r.map((x) => x.reason))).toEqual([[null], [null]]);
  });
});

/** How far out the arms are, 0 to 1: hanging until 1.5 s, out by 2.3 s, held 0.3 s, back by 3.6 s. */
const outAt = (t: number): number => (t < 1500 ? 0 : t < 2300 ? (t - 1500) / 800 : t < 2600 ? 1 : t < 3600 ? 1 - (t - 2600) / 1000 : 0);
const fly =
  (change: { top?: number; elbow?: number; trunk?: number; leans?: number; apart?: number | null; forearm?: number; start?: number } = {}): Shape =>
  (t) => {
    const { top = 100, elbow = 165, trunk = 50, leans = trunk, apart = 2.6, forearm = top, start = 5 } = change;
    const k = outAt(t);
    const arm: Arm = { upper: start + (top - start) * k, forearm: start + (forearm - start) * k, elbow: 170 + (elbow - 170) * k };
    return { left: arm, right: arm, trunk: trunk + (leans - trunk) * k, apart: apart === null ? null : 0.7 + (apart - 0.7) * k, over: null };
  };
const HEIGHT = "Raise your arms to shoulder height to count.";

describe("the reverse fly: straight arms out wide, leaning forward", () => {
  it("one rep counts one, both arms seen or either alone hidden for a moment", () => {
    expect(reps(FLY, fly())).toEqual(COUNTED);
  });

  it("raised less: told how high; raised hardly at all: nothing said", () => {
    expect([74, 64, 40].map((top) => reps(FLY, fly({ top, apart: 2.2 })).map((r) => [r.verdict, r.reason]))).toEqual([[["counted", null]], [["short", HEIGHT]], [["other", null]]]);
  });

  it.each<readonly [string, Parameters<typeof fly>[0], Parameters<typeof fly>[0]]>([
    ["hands open", { apart: 1.9 }, { apart: 1.7 }],
    ["elbows stay open", { elbow: 108 }, { elbow: 102 }],
    ["stays leaning forward", { trunk: 24, leans: 22 }, { trunk: 24, leans: 17 }],
    ["trunk still", { trunk: 60, leans: 32 }, { trunk: 60, leans: 27 }],
  ])("%s: counted just inside its line, another movement just outside, told nothing", (rule, inside, outside) => {
    expect([reps(FLY, fly(inside)), reps(FLY, fly(outside))]).toEqual([COUNTED, [{ verdict: "other", rule, reason: null }]]);
  });

  it("the hands never seen: another movement, and told nothing (a row, a deadlift or a pulldown seen backwards)", () => {
    expect(reps(FLY, fly({ apart: null }))).toEqual([{ verdict: "other", rule: "hands open", reason: null }]);
  });

  it("somebody standing who raises the arms out to the sides is never ready: nothing begins", () => {
    expect(reps(FLY, fly({ trunk: 6 }))).toEqual([]);
  });

  it("the straight-arm pulldown counts no reverse fly, which 4 of Kd's 7 were until 54p, and every pull of its own", () => {
    const pulldown = readMovement("straight-arm-pulldown");
    expect(judgedOf(FLY).map((v) => runMovement(pulldown, v.video)).map((r) => [r.count, told(r.reps)])).toEqual([[0, []], [0, []], [0, []]]);
    const without: Movement = { ...pulldown, rules: pulldown.rules.filter((r) => r.name !== "hands begin on one bar") };
    expect(judgedOf(FLY).reduce((n, v) => n + runMovement(without, v.video).count, 0)).toBe(4);
  });
});

// ── What every movement gets ───────────────────────────────────────────────────────────────────────────────────
describe("the higher arm is waited for while either arm is out of sight for a moment (`higherNow`)", () => {
  it("the rising arm hidden for 0.4 s in the middle of each circle: never one more than the four she makes", () => {
    const v = videoOf("halo_plate");
    const middles = [2350, 4970, 7330, 10230].map((ms) => ms - 1000);
    const gone = new Set([14, 16, 18, 20, 22]);
    const hidden = v.video.frames.map((f) =>
      middles.some((t) => Math.abs(f.t - t) <= 200) ? { ...f, people: f.people.map((p) => ({ ...p, points: p.points.map((q, i): typeof q => (gone.has(i) ? [q[0], q[1], q[2], 0.02, 0.02] : q)) })) } : f,
    );
    const run = runMovement(HALO, { ...v.video, frames: hidden });
    expect([run.count <= 4, told(run.reps)]).toEqual([true, []]);
  });
});

describe("a mistake of the arms read from in front (the forearm against its own upper arm)", () => {
  const file = readExercise("chest_supported_dumbbell_reverse_fly", FLY);
  const reading = (read: unknown): (() => void) => () => {
    checkExercise(exerciseCameraSchema.parse({ ...file, mistakes: file.mistakes.map((m) => (m.id === "bends_into_press" ? { ...m, read } : m)) }), FLY);
  };

  it("is taken; an arm's lean alone, the trunk's or a leg's from in front is refused", () => {
    expect(reading({ kind: "gap", from: ["forearms lean"], less: ["upper arms lean"] })).not.toThrow();
    for (const read of [
      { kind: "value", measures: ["upper arms lean"] },
      { kind: "value", measures: ["trunk lean"] },
      { kind: "gap", from: ["forearms lean"], less: ["trunk lean"] },
      { kind: "gap", from: ["left shin lean"], less: ["left thigh lean"] },
    ]) {
      expect(reading(read)).toThrow(/read facing the phone/);
    }
  });
});

describe("each exercise's camera file", () => {
  it("holds every mistake its research file lists, 8, 5, 9 and 5, and says why of each the camera does not check", () => {
    const files = IDS.map(([id, movement]) => readExercise(id, movement));
    expect(files.map((f) => [f.id, f.mistakes.length, f.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)])).toEqual([
      ["weight_plate_halo", 8, ["lean_back"]],
      ["kettlebell_halo", 5, ["lean_back"]],
      ["pvc_shoulder_pass_through", 9, ["elbows_bent"]],
      ["chest_supported_dumbbell_reverse_fly", 5, ["bends_into_press"]],
    ]);
    expect(files.flatMap((f) => f.mistakes.flatMap((m) => ((m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40 ? [`${f.id} ${m.id}`] : [])))).toEqual([]);
  });

  it("the two halos read a torso that leans alike, and the halo refuses one past its own line with the same words", () => {
    const lean = (id: string): unknown => {
      const m = readExercise(id, HALO).mistakes.find((x) => x.id === "lean_back");
      return m === undefined ? undefined : { ...m, source: null };
    };
    expect(lean("weight_plate_halo")).toEqual(lean("kettlebell_halo"));
    expect(lean("weight_plate_halo")).toMatchObject({ atMost: 15, refused: { rule: "trunk still", words: "Keep your torso still." } });
  });
});
