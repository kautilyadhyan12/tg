// The machine chest fly and the machine chest press (ROADMAP 54n-iii; spec Part 2 §12.5 "As built, the machine chest fly and press"):
// Kd's Multi-Gym Chest Fly and Multi-Gym Chest Press folders, two movements of their own. The worst thing: a proper rep refused, or a fly
// and a press counted as each other. The real videos first; then each rule the job added, drawn on its own.
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const FLY = readMovement("machine-fly");
const PRESS = readMovement("machine-press");
const VIDEOS = proofVideos();

const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper rep is never miscounted, nor told anything, and never counted as the other's", () => {
  it("every video Kd's two folders hold with a whole rep, from where its phone stands, is tried", () => {
    expect([FLY, PRESS].map((m) => judgedOf(m).map((v) => [v.video.label, v.entry.reps]))).toEqual([
      [["fly_machine_5", 3]],
      [
        ["chest_press_machine_1 0.4-7.4 s", 2],
        ["chest_press_machine_2", 4],
        ["chest_press_machine_3 6-15.15 s", 3],
      ],
    ]);
  });

  it.each([
    ["machine_chest_fly", FLY, PRESS],
    ["machine_chest_press", PRESS, FLY],
  ] as const)("under %s: each counts every rep counted by eye, nothing marked, nothing said, and none under the other", (id, movement, other) => {
    const file = readExercise(id, movement);
    for (const v of judgedOf(movement)) {
      const run = runMovement(movement, v.video, file);
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      const wrong = runMovement(other, v.video);
      expect([v.video.label, run.count, run.reps.flatMap((r) => r.form), said, told(run.reps), wrong.count, told(wrong.reps)]).toEqual([v.video.label, v.entry.reps, [], [], [], 0, []]);
    }
  });
});

describe.each([
  ["machine-fly", FLY],
  ["machine-press", PRESS],
] as const)("%s: every other movement's video", (_name, movement) => {
  const table = proofTable(movement, VIDEOS);

  it("counts 0 and is told nothing, with each person left out of the numbers too", () => {
    const others = table.rows.filter((r) => isOther(r.entry, movement.name));
    expect(others.filter((r) => r.count !== 0 || (r.leftOut ?? 0) !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, r.leftOut, told(r.reps)])).toEqual([]);
  });

  it("its own count by eye with their person left out", () => {
    const mine = table.rows.filter((r) => r.entry.movement === movement.name && r.entry.reps !== null && r.entry.open === undefined);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });
});

// ── Each rule the job added, drawn on its own ───────────────────────────────────────────────────────────────────────
interface Pose {
  /** Both upper arms' and both forearms' lean from hanging, the elbows' angle (both, and the straighter), the trunk's lean and the
   *  thighs', degrees; null where the camera does not see it. */
  upper: number | null;
  forearm: number | null;
  elbow: number | null;
  trunk: number | null;
  thigh: number | null;
  /** The hands' distance, trunks; null where the camera does not see both. */
  hands: number | null;
  /** The hips' angle; left out where not seen. */
  hip?: number;
}
const STEP = 1000 / 30;
/** How far into a rep, 0 to 1: at the start until 1.5 s, all the way by 2.5 s, held 0.3 s, back by `backAt`, 3.8 s unless said. */
const inTo = (t: number, backAt = 3800): number => (t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < backAt ? 1 - (t - 2800) / (backAt - 2800) : 0);
const from = (start: number, end: number, k: number): number => start + (end - start) * k;

/** A machine fly as Kd's man does one, his readings at the start and as the hands meet; a press as his three pressers do. */
const OPEN: Pose = { upper: 60, forearm: 78, elbow: 162, trunk: 4, thigh: 45, hands: 2.25 };
const MET: Pose = { upper: 35, forearm: 82, elbow: 110, trunk: 4, thigh: 28, hands: 0.35 };
const CHEST: Pose = { upper: 40, forearm: 118, elbow: 91, trunk: 16, thigh: 65, hands: 1.2 };
const OUT: Pose = { upper: 92, forearm: 110, elbow: 162, trunk: 16, thigh: 65, hands: 0.9 };

type Shape = (t: number) => Pose;
const drawn =
  (start: Pose, end: Pose, over: (k: number, t: number) => Partial<Pose> = () => ({}), backAt?: number): Shape =>
  (t) => {
    const k = inTo(t, backAt);
    const mix = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : from(a, b, k));
    return { upper: mix(start.upper, end.upper), forearm: mix(start.forearm, end.forearm), elbow: mix(start.elbow, end.elbow), trunk: mix(start.trunk, end.trunk), thigh: mix(start.thigh, end.thigh), hands: mix(start.hands, end.hands), ...(end.hip === undefined ? {} : { hip: end.hip }), ...over(k, t) };
  };

function reps(movement: Movement, shape: Shape, until = 6000): { verdict: string; rule: string | null; reason: string | null }[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: { verdict: string; rule: string | null; reason: string | null }[] = [];
  const keep = (rep: ReturnType<MovementMatcher["next"]>["rep"]): void => {
    if (rep !== null) out.push({ verdict: rep.verdict, rule: rep.rule, reason: rep.reason });
  };
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) =>
    i === KP.left_hip || i === KP.right_hip
      ? { x: i === KP.left_hip ? 0.45 : 0.55, y: 0.4, world: [i === KP.left_hip ? 0.15 : -0.15, 0, 0], raw: { x: 0.5, y: 0.4 } }
      : { x: 0.5, y: 0.6, world: [0, 0, 0], raw: { x: 0.5, y: 0.6 } },
  );
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ...["left upper arm lean", "right upper arm lean", "upper arms lean"].map((k): [string, Reading] => [k, reading(d.upper)]),
      ...["left forearm lean", "right forearm lean", "forearms lean"].map((k): [string, Reading] => [k, reading(d.forearm)]),
      ...["left elbow", "right elbow", "both elbows", "straighter elbow"].map((k): [string, Reading] => [k, reading(d.elbow)]),
      ...["left thigh lean", "right thigh lean"].map((k): [string, Reading] => [k, reading(d.thigh)]),
      ["trunk lean", reading(d.trunk)],
      ["hands apart", reading(d.hands)],
      ...["left hip", "right hip", "both hips"].map((k): [string, Reading] => [k, reading(d.hip ?? null)]),
      ["hips apart", { flat: 0.4, world: 0.4, shown: 1, off: 0 }],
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
const TOGETHER = "Bring the handles together to count.";
const FURTHER = "Push until your arms are almost straight to count.";
const part = (a: Pose, b: Pose, k: number): Pose => ({ upper: from(a.upper ?? 0, b.upper ?? 0, k), forearm: from(a.forearm ?? 0, b.forearm ?? 0, k), elbow: from(a.elbow ?? 0, b.elbow ?? 0, k), trunk: a.trunk, thigh: a.thigh, hands: from(a.hands ?? 0, b.hands ?? 0, k) });

describe("a machine fly and a machine press, drawn as Kd's people do them", () => {
  it("each counts as itself, and nothing begins under the other", () => {
    expect([reps(FLY, drawn(OPEN, MET)), reps(PRESS, drawn(CHEST, OUT))]).toEqual([COUNTED, COUNTED]);
    expect([reps(PRESS, drawn(OPEN, MET)), reps(FLY, drawn(CHEST, OUT))]).toEqual([[], []]);
  });

  it("a fly begun with the hands together and opened: no press, though its elbows straighten and its upper arms rise", () => {
    expect(reps(PRESS, drawn(MET, OPEN))).toEqual([]);
  });

  it("side on, one hand hidden: nothing begins under either, since a fly and a press are then one arm going out and back", () => {
    const oneHand = () => ({ hands: null });
    expect([reps(FLY, drawn(OPEN, MET, oneHand)), reps(PRESS, drawn(CHEST, OUT, oneHand)), reps(PRESS, drawn(MET, OPEN, oneHand))]).toEqual([[], [], []]);
  });

  it.each([5800, 8800])("the way back taken slowly, over seconds, to %d ms: one rep, never two", (backAt) => {
    expect([reps(FLY, drawn(OPEN, MET, undefined, backAt), backAt + 2000), reps(PRESS, drawn(CHEST, OUT, undefined, backAt), backAt + 2000)]).toEqual([COUNTED, COUNTED]);
  });
});

describe("a rep that stops short is told how to make it count", () => {
  it.each([
    { hands: 0.88, want: ["counted", null] },
    { hands: 0.95, want: ["short", TOGETHER] },
    { hands: 1.2, want: ["short", TOGETHER] },
  ])("a fly whose hands end $hands trunks apart: $want", ({ hands, want }) => {
    expect(reps(FLY, drawn(OPEN, { ...MET, hands })).map((r) => [r.verdict, r.reason])).toEqual([want]);
  });

  it.each([
    { share: 0.62, want: ["counted", null] },
    { share: 0.54, want: ["short", FURTHER] },
    { share: 0.46, want: ["short", FURTHER] },
  ])("a press taken $share of the way out: $want", ({ share, want }) => {
    expect(reps(PRESS, drawn(CHEST, part(CHEST, OUT, share))).map((r) => [r.verdict, r.reason])).toEqual([want]);
  });

  it("a press begun with the elbows folded further must still come past half way out", () => {
    const deep = { ...CHEST, elbow: 70 };
    expect([128, 122].map((elbow) => reps(PRESS, drawn(deep, { ...OUT, elbow })).map((r) => [r.verdict, r.rule]))).toEqual([[["counted", null]], [["short", "arms almost straight"]]]);
  });
});

describe("each match rule: another movement is not counted, and is told nothing", () => {
  it.each<readonly [string, Partial<Pose>, Partial<Pose>]>([
    ["elbows do not open", { elbow: 175 }, { elbow: 179 }],
    ["forearms stay level", { forearm: 118 }, { forearm: 124 }],
    ["arms stay level", { upper: 103 }, { upper: 108 }],
    ["trunk still", { trunk: 22 }, { trunk: 27 }],
  ])("the fly's %s: counted just inside its line, another movement just outside", (rule, inside, outside) => {
    expect([reps(FLY, drawn(OPEN, { ...MET, ...inside })), reps(FLY, drawn(OPEN, { ...MET, ...outside }))]).toEqual([COUNTED, otherBy(rule)]);
  });

  it("the fly's hands stay up all through it: arms let down and brought up again half way are another movement", () => {
    const dip = (forearm: number) => drawn(OPEN, MET, (k) => (k > 0.4 && k < 0.95 ? { forearm } : {}));
    expect([reps(FLY, dip(45)), reps(FLY, dip(20))]).toEqual([COUNTED, otherBy("hands stay up")]);
  });

  it.each<readonly [string, Partial<Pose>, Partial<Pose>]>([
    ["arms come up", { upper: 52, elbow: 155 }, { upper: 48, elbow: 155 }],
    // Since 54o-i, asked only where the arms end low: a seated row's way back ends so, its hips bent, a press's back on the pad.
    ["back on the pad where the arms end low", { upper: 70, hip: 112 }, { upper: 70, hip: 108 }],
    ["hands stay up", { forearm: 58 }, { forearm: 52 }],
    ["forearms level", { forearm: 138 }, { forearm: 143 }],
    ["arms not overhead", { upper: 121 }, { upper: 126 }],
    ["hands stay narrow", { hands: 1.65 }, { hands: 1.75 }],
    ["stays sat down", { thigh: 32 }, { thigh: 26 }],
    ["trunk still", { trunk: 34 }, { trunk: 39 }],
  ])("the press's %s: counted just inside its line, another movement just outside", (rule, inside, outside) => {
    expect([reps(PRESS, drawn(CHEST, { ...OUT, ...inside })), reps(PRESS, drawn(CHEST, { ...OUT, ...outside }))]).toEqual([COUNTED, otherBy(rule)]);
  });

  it("the far hand lost as the press goes out: another movement, silent; the thighs unseen: the press counts", () => {
    expect(reps(PRESS, drawn(CHEST, OUT, (k) => (k > 0.1 ? { hands: null } : {})))).toEqual(otherBy("hands stay narrow"));
    expect(reps(PRESS, drawn(CHEST, OUT, () => ({ thigh: null })))).toEqual(COUNTED);
  });

  it("somebody standing with their hands at their shoulders: no press begins", () => {
    expect(reps(PRESS, drawn({ ...CHEST, thigh: 8 }, { ...OUT, thigh: 8 }))).toEqual([]);
  });
});

describe("each exercise's camera file", () => {
  it("holds every mistake its research file lists; the fly cut short is the count's own", () => {
    const files = [readExercise("machine_chest_fly", FLY), readExercise("machine_chest_press", PRESS)];
    expect(files.map((f) => [f.id, f.mistakes.length, f.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)])).toEqual([
      ["machine_chest_fly", 13, ["partial_range"]],
      ["machine_chest_press", 12, []],
    ]);
  });
});
