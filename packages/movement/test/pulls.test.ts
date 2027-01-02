// The pulls from above (ROADMAP 54o-ii; spec Part 2 §12.5 "As built, the pulls from above"): Kd's Multi-Gym Lat Pulldown, reverse grip Lat
// Pulldown, atraught arm Lat Pulldown and cable face pull folders, three movements of their own. The worst thing: a proper pull refused, or
// another exercise counted as one (an overhead press lowered from the top brings the arms down as a pulldown does). The real videos first;
// then each rule, drawn on its own. Every other movement's videos are in pullsProof.test.ts.
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, movementOnSide, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS, forMovement } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { moreUpright } from "../scripts/mistakes.js";

const LAT = readMovement("lat-pulldown");
const STRAIGHT = readMovement("straight-arm-pulldown");
const FACE = readMovement("face-pull");
const PULLS = [LAT, STRAIGHT, FACE] as const;
const NEAR = ["seated-row", "overhead-press", "machine-press", "front-raise", "curl"].map(readMovement);
const IDS = [
  ["lat_pulldown", LAT],
  ["reverse_grip_lat_pulldown", LAT],
  ["straight_arm_lat_pulldown", STRAIGHT],
  ["cable_face_pull", FACE],
] as const;
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((e) => PULLS.some((m) => m.name === e.movement)));

const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement): ProofVideo[] =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper pull is never miscounted, nor told anything, and never counted as another exercise", () => {
  it("every pull Kd's four folders hold is tried", () => {
    expect(PULLS.map((m) => judgedOf(m).map((v) => [v.video.label, v.entry.reps]))).toEqual([
      [
        ["lat_pulldown_1 0-11.9 s", 4],
        ["lat_pulldown_2", 3],
        ["lat_pulldown_3 0.5-5.7 s", 1],
        ["reverse_pulldown_1 0-11.5 s", 3],
        ["reverse_pulldown_2 0-4.45 s", 1],
        ["reverse_pulldown_4 0-4.2 s", 2],
      ],
      [
        ["straight_arm_pulldown_1", 3],
        ["straight_arm_pulldown_2", 3],
        ["straight_arm_pulldown_4", 3],
      ],
      [
        ["face_pull_1 0.5-10.6 s", 2],
        ["face_pull_4 0-7 s", 2],
      ],
    ]);
  });

  it.each(IDS)("under %s: every pull counted by eye counts, nothing marked or said; none is another pull, a row, a press, a raise or a curl", (id, movement) => {
    const file = readExercise(id, movement);
    const others = [...PULLS.filter((m) => m !== movement), ...NEAR];
    for (const v of judgedOf(movement)) {
      const run = runMovement(movement, v.video, file);
      const marked = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made"));
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      const wrong = others.map((m) => runMovement(m, v.video));
      expect([v.video.label, run.count, marked, said, told(run.reps), wrong.map((w) => w.count), wrong.flatMap((w) => told(w.reps))]).toEqual([v.video.label, v.entry.reps, [], [], [], others.map(() => 0), []]);
    }
  });

  // Round one, H3: "about 15 to 30 degrees" in the research file, and a start line at 15 itself counted 3, 1 and none of these.
  it.each([
    ["straight_arm_pulldown_1", 30],
    ["straight_arm_pulldown_2", 16],
    ["straight_arm_pulldown_4", 29],
  ])("%s, drawn to lean 14 to 20 degrees as each pull begins, the least the research file asks for: every pull counts, nothing said", (label, nearer) => {
    const v = VIDEOS.find((x) => x.video.label === label);
    if (v === undefined) throw new Error(label);
    const probe: Movement = { ...STRAIGHT, rules: [...STRAIGHT.rules, { name: "lean", role: "match", at: "bottom", read: { kind: "value", measures: ["trunk lean"] }, atLeast: -1, seen: "when-seen", from: "To read it: refuses nothing." }] };
    const run = runMovement(probe, { ...v.video, frames: moreUpright(() => nearer)(v.video.frames) });
    const leans = run.reps.map((r) => r.standing["lean"] ?? Number.NaN);
    expect([run.count, told(run.reps), leans.every((x) => x >= 14 && x <= 21), leans.some((x) => x < 16)]).toEqual([v.entry.reps, [], true, true]);
  });

  it("the face pull filmed from straight behind, his back hiding both arms: nothing counted, nothing said", () => {
    const v = VIDEOS.find((x) => x.video.label === "face_pull_3 0-8.3 s");
    if (v === undefined) throw new Error("no face_pull_3");
    const run = runMovement(FACE, v.video, readExercise("cable_face_pull", FACE));
    expect([run.count, told(run.reps)]).toEqual([0, []]);
  });
});

// ── Each rule the job added, drawn on its own ──────────────────────────────────────────────────────────────────
interface Pose {
  /** One arm's upper arm and forearm from hanging and its elbow, the trunk's lean, the thighs' and the knees, degrees; null where not seen. */
  upper: number | null;
  forearm: number | null;
  elbow: number | null;
  trunk: number | null;
  thigh: number | null;
  knee: number | null;
  /** How far apart the hands are, trunks, and how high the shoulders stand over them, legs; not seen unless said. */
  apart?: number | null;
  over?: number | null;
}
const STEP = 1000 / 30;
/** How far into a rep, 0 to 1: at the start until 1.5 s, all the way by 2.5 s, held 0.3 s, back by `backAt`, 3.8 s unless said. */
const inTo = (t: number, backAt = 3800): number => (t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < backAt ? 1 - (t - 2800) / (backAt - 2800) : 0);

/** Each pull as Kd's people do it: the arms up or out, and the pull. */
const UP: Pose = { upper: 135, forearm: 166, elbow: 150, trunk: 8, thigh: 82, knee: 95, apart: 1.15 };
const DOWN: Pose = { upper: 30, forearm: 135, elbow: 75, trunk: 14, thigh: 82, knee: 95, apart: 1.25 };
const HIGH: Pose = { upper: 108, forearm: 116, elbow: 162, trunk: 40, thigh: 25, knee: 155 };
const THIGHS: Pose = { upper: 8, forearm: 16, elbow: 160, trunk: 34, thigh: 25, knee: 152 };
const OUT: Pose = { upper: 92, forearm: 101, elbow: 168, trunk: 7, thigh: 8, knee: 172, over: -0.05 };
const IN: Pose = { upper: 76, forearm: 130, elbow: 70, trunk: 8, thigh: 8, knee: 172, over: -0.2 };

type Shape = (t: number) => Pose;
const mixed = (a: Pose, b: Pose, k: number): Pose => {
  const mix = (x: number | null, y: number | null): number | null => (x === null || y === null ? null : x + (y - x) * k);
  return { upper: mix(a.upper, b.upper), forearm: mix(a.forearm, b.forearm), elbow: mix(a.elbow, b.elbow), trunk: mix(a.trunk, b.trunk), thigh: mix(a.thigh, b.thigh), knee: mix(a.knee, b.knee), apart: mix(a.apart ?? null, b.apart ?? null), over: mix(a.over ?? null, b.over ?? null) };
};
const drawn =
  (start: Pose, end: Pose, over: (k: number, t: number) => Partial<Pose> = () => ({}), backAt?: number): Shape =>
  (t) => ({ ...mixed(start, end, inTo(t, backAt)), ...over(inTo(t, backAt), t) });
const unseenArm =
  (shape: Shape): Shape =>
  (t) => ({ ...shape(t), upper: null, forearm: null, elbow: null });

/** The reps the matcher gives as the right arm does this, and the left the same or another thing. `only3d`: what the picture does not give
 *  at that moment, read in 3D alone. */
function reps(movement: Movement, right: Shape, left: Shape = right, until = 6000, only3d: (t: number) => readonly (keyof Pose)[] = () => []): { verdict: string; rule: string | null; reason: string | null }[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: { verdict: string; rule: string | null; reason: string | null }[] = [];
  const keep = (rep: ReturnType<MovementMatcher["next"]>["rep"]): void => {
    if (rep !== null) out.push({ verdict: rep.verdict, rule: rep.rule, reason: rep.reason });
  };
  const mean = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : (a + b) / 2);
  const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) =>
    i === KP.left_hip || i === KP.right_hip
      ? { x: i === KP.left_hip ? 0.45 : 0.55, y: 0.4, world: [i === KP.left_hip ? 0.15 : -0.15, 0, 0], raw: { x: 0.5, y: 0.4 } }
      : { x: 0.5, y: 0.6, world: [0, 0, 0], raw: { x: 0.5, y: 0.6 } },
  );
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const [r, l] = [right(t), left(t)];
    const lost = only3d(t);
    const reading = (v: number | null, key?: keyof Pose): Reading => ({ flat: key !== undefined && lost.includes(key) ? null : v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
    const given = new Map<string, Reading>([
      ["left upper arm lean", reading(l.upper, "upper")],
      ["right upper arm lean", reading(r.upper, "upper")],
      ["upper arms lean", reading(mean(l.upper, r.upper), "upper")],
      ["left forearm lean", reading(l.forearm, "forearm")],
      ["right forearm lean", reading(r.forearm, "forearm")],
      ["forearms lean", reading(mean(l.forearm, r.forearm), "forearm")],
      ["left elbow", reading(l.elbow, "elbow")],
      ["right elbow", reading(r.elbow, "elbow")],
      ["both elbows", reading(mean(l.elbow, r.elbow), "elbow")],
      ["left thigh lean", reading(r.thigh)],
      ["right thigh lean", reading(r.thigh)],
      ["left knee", reading(r.knee)],
      ["right knee", reading(r.knee)],
      ["trunk lean", reading(r.trunk)],
      ["hands apart", reading(r.apart ?? null)],
      ["shoulders over hands", reading(r.over ?? null)],
      ["hips apart", { flat: 0.4, world: 0.4, shown: 0.4, off: 0 }],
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
const otherBy = (rule: string) => [{ verdict: "other", rule, reason: null }];
const WAYS = [
  ["lat-pulldown", LAT, UP, DOWN],
  ["straight-arm-pulldown", STRAIGHT, HIGH, THIGHS],
  ["face-pull", FACE, OUT, IN],
] as const;

describe("each pull, drawn as Kd's people do it", () => {
  it.each(WAYS)("%s: two arms on one bar are one rep, the far arm unseen too, and it is no other pull", (_name, movement, start, end) => {
    const shape = drawn(start, end);
    expect([reps(movement, shape), reps(movement, shape, unseenArm(shape)), reps(movement, unseenArm(shape), shape)]).toEqual([COUNTED, COUNTED, COUNTED]);
    for (const other of PULLS.filter((m) => m !== movement)) expect([other.name, reps(other, shape)]).toEqual([other.name, []]);
  });

  it.each(WAYS)("%s, the way back taken over 3 and 6 seconds: one rep, never two", (_name, movement, start, end) => {
    expect([5800, 8800].map((backAt) => reps(movement, drawn(start, end, undefined, backAt), undefined, backAt + 2000))).toEqual([COUNTED, COUNTED]);
  });

  it.each(WAYS)("%s, the far arm misread for a moment as the rep ends, out and back once more: still one rep", (_name, movement, start, end) => {
    const misread: Shape = (t) => (t < 2850 || t > 3750 ? start : mixed(start, end, 0.8 * Math.sin((Math.PI * (t - 2850)) / 900)));
    expect([reps(movement, drawn(start, end), misread), reps(movement, misread, drawn(start, end))]).toEqual([COUNTED, COUNTED]);
  });
});

describe("a pull that stops short is told how to make it count", () => {
  it.each([
    ["lat-pulldown", LAT, UP, DOWN, [0.75, 0.66, 0.58], "Pull the bar down to your upper chest to count."],
    ["straight-arm-pulldown", STRAIGHT, HIGH, THIGHS, [0.8, 0.7, 0.62], "Bring the bar down to your thighs to count."],
    ["face-pull", FACE, OUT, IN, [0.72, 0.6, 0.54], "Pull the rope to your face to count."],
  ] as const)("%s: far enough counts; short of it, the words; the same words a little shorter still", (_name, movement, start, end, shares, words) => {
    expect(shares.map((k) => reps(movement, drawn(start, mixed(start, end, k))).map((r) => [r.verdict, r.reason]))).toEqual([[["counted", null]], [["short", words]], [["short", words]]]);
  });
});

describe("each match rule: another movement is not counted, and is told nothing", () => {
  it.each<readonly [string, string, Partial<Pose>, Partial<Pose>]>([
    ["lat-pulldown", "elbow bends", { elbow: 119 }, { elbow: 126 }],
    ["lat-pulldown", "hands stay up", { forearm: 70 }, { forearm: 63 }],
    ["lat-pulldown", "stays sat down", { thigh: 33 }, { thigh: 26 }],
    ["lat-pulldown", "sits on a seat", { knee: 61 }, { knee: 52 }],
    ["lat-pulldown", "trunk still", { trunk: 46 }, { trunk: 51 }],
    ["lat-pulldown", "hands stay on the bar", { apart: 1.85 }, { apart: 1.95 }],
    ["straight-arm-pulldown", "arms stay straight", { elbow: 125 }, { elbow: 117 }],
    ["straight-arm-pulldown", "hands come down", { forearm: 63 }, { forearm: 72 }],
    ["straight-arm-pulldown", "legs still", { knee: 132 }, { knee: 127 }],
    ["straight-arm-pulldown", "trunk still", { trunk: 12 }, { trunk: 8 }],
    ["face-pull", "elbows stay high", { upper: 61 }, { upper: 54 }],
    ["face-pull", "hands come up", { forearm: 110 }, { forearm: 103 }],
    ["face-pull", "hands at the face", { over: -0.12 }, { over: -0.08 }],
    ["face-pull", "trunk still", { trunk: 30 }, { trunk: 35 }],
  ])("%s, %s: counted just inside its line, another movement just outside", (name, rule, inside, outside) => {
    const way = WAYS.find((w) => w[0] === name);
    if (way === undefined) throw new Error(name);
    const [, movement, start, end] = way;
    expect([reps(movement, drawn(start, { ...end, ...inside })), reps(movement, drawn(start, { ...end, ...outside }))]).toEqual([COUNTED, otherBy(rule)]);
  });

  it("the widest grip: the hands 2 trunks apart on the bar, overhead and at the chest: counted", () => {
    expect(reps(LAT, drawn({ ...UP, apart: 2 }, { ...DOWN, apart: 2.1 }))).toEqual(COUNTED);
  });

  it("a pull thrown down and back in a third of a second: another movement, and told nothing", () => {
    const quick: Shape = (t) => mixed(UP, DOWN, t < 1500 || t > 1900 ? 0 : 1 - Math.abs(t - 1700) / 200);
    expect(reps(LAT, quick).filter((r) => r.verdict === "counted" || r.reason !== null)).toEqual([]);
  });
});

describe("who is never ready, so that nothing begins and nothing is said", () => {
  it.each<readonly [string, string, Partial<Pose>]>([
    ["lat-pulldown", "a presser standing, the bar lowered from overhead and pressed up again", { thigh: 6, knee: 172 }],
    ["lat-pulldown", "somebody whose legs the camera cannot see", { thigh: null }],
    ["lat-pulldown", "a presser lying back on an incline bench", { trunk: 28 }],
    ["lat-pulldown", "the arms held out at the shoulders' height", { upper: 92 }],
    ["lat-pulldown", "a machine chest press pushed out, seen from 20 degrees further round", { upper: 104, forearm: 140 }],
    ["lat-pulldown", "the same press seen from 10 degrees further round", { upper: 138, forearm: 130 }],
    ["straight-arm-pulldown", "somebody standing upright, a front raise lowered from the top", { trunk: 5 }],
    ["straight-arm-pulldown", "somebody sat down", { thigh: 80 }],
    ["straight-arm-pulldown", "somebody lying on a bench", { trunk: 85 }],
    ["face-pull", "a bar held overhead", { upper: 130, forearm: 160 }],
    ["face-pull", "a row's arms, held out low", { upper: 60, forearm: 78 }],
    ["face-pull", "somebody bent over", { trunk: 40 }],
  ])("%s: %s", (name, _who, over) => {
    const way = WAYS.find((w) => w[0] === name);
    if (way === undefined) throw new Error(name);
    const [, movement, start, end] = way;
    // What makes them another exercise holds all through; only the arms' own start is at the start alone.
    const whole = "trunk" in over || "thigh" in over;
    expect(reps(movement, drawn({ ...start, ...over }, whole ? { ...end, ...over } : end))).toEqual([]);
  });
});

describe("the face pull begins where the picture gives the elbow up (movementOnSide hands `begins` to each arm)", () => {
  // From the side the picture refuses the elbow as soon as it closes: begun on the picture alone, Kd's second face pull was lost.
  const closing = (t: number): readonly "elbow"[] => (inTo(t) > 0.05 ? ["elbow"] : []);

  it("the setting is each arm's own, as it is the movement's", () => {
    expect([FACE.drive.begins, movementOnSide(FACE, "left").drive.begins, movementOnSide(FACE, "right").drive.begins]).toEqual(["either", "either", "either"]);
    expect([LAT, STRAIGHT, readMovement("curl")].map((m) => movementOnSide(m, "left").drive.begins)).toEqual([undefined, undefined, undefined]);
  });

  it("a pull whose elbow the picture gives only held out straight: counted", () => {
    expect(reps(FACE, drawn(OUT, IN), undefined, 6000, closing)).toEqual(COUNTED);
  });

  it("the worst it could do: the elbow thrown shut in 3D for two pictures begins nothing", () => {
    const thrown: Shape = (t) => (t >= 2000 && t < 2067 ? IN : OUT);
    expect(reps(FACE, thrown, undefined, 6000, (t) => (t >= 2000 && t < 2067 ? ["elbow"] : []))).toEqual([]);
  });
});

describe("each exercise's camera file", () => {
  it("holds every mistake its research file lists, 14, 15, 13 and 12, and says why of each the camera does not check", () => {
    const files = IDS.map(([id, movement]) => readExercise(id, movement));
    expect(files.map((f) => [f.id, f.mistakes.length, f.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)])).toEqual([
      ["lat_pulldown", 14, ["leans_back_swinging"]],
      ["reverse_grip_lat_pulldown", 15, ["leans_back_swinging"]],
      ["straight_arm_lat_pulldown", 13, ["elbows_bend_pulling"]],
      ["cable_face_pull", 12, ["elbows_drop_pulling", "pulls_to_chest"]],
    ]);
    expect(files.flatMap((f) => f.mistakes.flatMap((m) => ((m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40 ? [`${f.id} ${m.id}`] : [])))).toEqual([]);
  });

  it("the two lat pulldowns read a swinging back alike, to the movement's own line; the face pull its elbows", () => {
    const of = (id: string, movement: Movement, mistake: string): unknown => {
      const m = readExercise(id, movement).mistakes.find((x) => x.id === mistake);
      return m === undefined ? undefined : { ...m, source: null };
    };
    expect(of("lat_pulldown", LAT, "leans_back_swinging")).toEqual(of("reverse_grip_lat_pulldown", LAT, "leans_back_swinging"));
    const lineOf = (movement: Movement, name: string): number | undefined => {
      const r = movement.rules.find((x) => x.name === name);
      return r?.atMost ?? r?.atLeast;
    };
    expect(of("lat_pulldown", LAT, "leans_back_swinging")).toMatchObject({ atMost: lineOf(LAT, "trunk still"), refused: { rule: "trunk still", words: "Keep your back still as you pull." } });
    expect(of("cable_face_pull", FACE, "elbows_drop_pulling")).toMatchObject({ atLeast: lineOf(FACE, "elbows stay high"), refused: { rule: "elbows stay high", words: "Keep your elbows high." } });
  });
});
