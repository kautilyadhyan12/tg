// The rows (ROADMAP 54o-i; spec Part 2 §12.5 "As built, the rows"): Kd's Bent-Over Barbell Row, One-Arm Kettlebell Row, low row cable,
// seated plate loaded low row and "seated row variation" folders, two movements of their own. The worst thing: a proper row refused, or
// another exercise counted as a row (a machine press goes out and back as a seated row does). The real videos first; then each rule,
// drawn on its own.
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkedOf, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const BENT = readMovement("bent-over-row");
const SEATED = readMovement("seated-row");
const PRESS = readMovement("machine-press");
const CURL = readMovement("curl");
const VIDEOS = proofVideos();
const PULL = "Pull your elbows further back to count.";

const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement): ProofVideo[] =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper row is never miscounted, nor told anything, and never counted as another exercise", () => {
  it("every row Kd's five folders hold is tried", () => {
    expect([BENT, SEATED].map((m) => judgedOf(m).map((v) => [v.video.label, v.entry.reps]))).toEqual([
      [
        ["row_barbell", 3],
        ["row_barbell_3 0-4.37 s", 2],
        ["row_barbell_1 15.45-17.4 s", 1],
        ["row_barbell_1 17.6-20 s", 1],
        ["row_kettlebell_correct 1.4-4.07 s", 1],
        ["row_kettlebell_wrong 1.4-4.93 s", 1],
        ["fresh_row_kettlebell 0-5.5 s", 3],
        ["row_kettlebell_2", 2],
      ],
      [
        ["row_cable_1 3.5-14.35 s", 5],
        ["row_cable_3", 1],
        ["row_cable_wide_bar", 7],
        ["row_cable_close_grip", 7],
        ["row_cable_two_handles", 4],
        ["row_cable_rope", 4],
        ["row_plate_1 0-12.65 s", 4],
        ["row_plate_3", 3],
        ["row_plate_4 0-16.2 s", 5],
      ],
    ]);
  });

  it.each([
    ["bent_over_barbell_row", BENT, SEATED],
    ["one_arm_kettlebell_row", BENT, SEATED],
    ["seated_cable_row", SEATED, BENT],
    ["plate_loaded_low_row", SEATED, BENT],
  ] as const)("under %s: every row counted by eye counts, nothing marked or said; none is the other row, a machine press or a curl", (id, movement, other) => {
    const file = readExercise(id, movement);
    for (const v of judgedOf(movement)) {
      const run = runMovement(movement, v.video, file);
      const marked = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made"));
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      const wrong = [other, PRESS, CURL].map((m) => runMovement(m, v.video));
      expect([v.video.label, run.count, marked, said, told(run.reps), wrong.map((w) => w.count), wrong.flatMap((w) => told(w.reps))]).toEqual([v.video.label, v.entry.reps, [], [], [], [0, 0, 0], []]);
    }
  });
});

describe.each([
  ["bent-over-row", BENT],
  ["seated-row", SEATED],
] as const)("%s: every other movement's video", (_name, movement) => {
  const table = proofTable(movement, VIDEOS);

  it("counts 0 and is told nothing, with each person left out of the numbers too, but the one written open on its video", () => {
    const others = table.rows.filter((r) => isOther(r.entry, movement.name));
    expect(others.length).toBeGreaterThan(300);
    const wrong = others.filter((r) => r.count !== 0 || (r.leftOut ?? 0) !== 0 || told(r.reps).length > 0);
    expect(wrong.map((r) => [r.label, r.count, r.entry.open !== undefined])).toEqual(movement === SEATED ? [["fly_machine_2 0-7.1 s", 1, true], ["leg_press_3", 1, true]] : []);
  });

  it("its own count by eye with their person left out", () => {
    const mine = table.rows.filter((r) => r.entry.movement === movement.name && r.entry.reps !== null && r.entry.open === undefined);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });
});

describe("the bell in the far hand, side on: the camera sees only the braced arm, counts nothing and says nothing", () => {
  const ARM = {
    left: [KP.left_elbow, KP.left_wrist, KP.left_pinky, KP.left_index, KP.left_thumb],
    right: [KP.right_elbow, KP.right_wrist, KP.right_pinky, KP.right_index, KP.right_thumb],
  } as const;
  it.each([
    ["row_kettlebell_correct 1.4-4.07 s", "right"],
    ["fresh_row_kettlebell 0-5.5 s", "right"],
    ["row_kettlebell_2", "left"],
  ] as const)("%s, its %s (bell) arm unseen", (label, side) => {
    const v = VIDEOS.find((x) => x.video.label === label);
    if (v === undefined) throw new Error(label);
    const hidden: readonly number[] = ARM[side];
    const frames = v.video.frames.map((f) => ({ ...f, people: f.people.map((q) => ({ ...q, points: q.points.map((x, i): typeof x => (hidden.includes(i) ? [x[0], x[1], x[2], 0, 0] : x)) })) }));
    const file = readExercise("one_arm_kettlebell_row", BENT);
    const run = runMovement(BENT, { ...v.video, frames }, file);
    expect([run.count, told(run.reps), saidOf(run.reps, speaking(file, BENT)).length]).toEqual([0, [], 0]);
  });
});

// ── Each rule the job added, drawn on its own ──────────────────────────────────────────────────────────────────
interface Pose {
  /** One arm's upper arm and forearm from hanging and its elbow, the trunk's lean and the thighs', degrees; null where not seen. */
  upper: number | null;
  forearm: number | null;
  elbow: number | null;
  trunk: number | null;
  thigh: number | null;
  /** The hips' angle; left out where not seen. */
  hip?: number;
}
const STEP = 1000 / 30;
/** How far into a rep, 0 to 1: at the start until 1.5 s, all the way by 2.5 s, held 0.3 s, back by `backAt`, 3.8 s unless said. */
const inTo = (t: number, backAt = 3800): number => (t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < backAt ? 1 - (t - 2800) / (backAt - 2800) : 0);
const between = (a: number, b: number, k: number): number => a + (b - a) * k;

/** A bent-over row and a seated one as Kd's people do them: the arm straight, and the elbow back. */
const HANGS: Pose = { upper: 12, forearm: 4, elbow: 165, trunk: 62, thigh: 25 };
const BACK: Pose = { upper: 92, forearm: 22, elbow: 68, trunk: 56, thigh: 25 };
const OUT: Pose = { upper: 60, forearm: 78, elbow: 164, trunk: 12, thigh: 95 };
const IN: Pose = { upper: 14, forearm: 92, elbow: 75, trunk: 18, thigh: 95 };

type Shape = (t: number) => Pose;
const mixed = (a: Pose, b: Pose, k: number): Pose => {
  const mix = (x: number | null, y: number | null): number | null => (x === null || y === null ? null : between(x, y, k));
  return { upper: mix(a.upper, b.upper), forearm: mix(a.forearm, b.forearm), elbow: mix(a.elbow, b.elbow), trunk: mix(a.trunk, b.trunk), thigh: mix(a.thigh, b.thigh), ...(a.hip === undefined || b.hip === undefined ? {} : { hip: between(a.hip, b.hip, k) }) };
};
const drawn =
  (start: Pose, end: Pose, over: (k: number, t: number) => Partial<Pose> = () => ({}), backAt?: number): Shape =>
  (t) => {
    const k = inTo(t, backAt);
    return { ...mixed(start, end, k), ...over(k, t) };
  };
/** The other arm: braced on a bench, all but still. */
const BRACED: Pose = { ...HANGS, upper: 20, forearm: 28, elbow: 150 };

/** The reps the matcher gives as the right arm does this, and the left the same or another thing. */
function reps(movement: Movement, right: Shape, left: Shape = right, until = 6000): { verdict: string; rule: string | null; reason: string | null }[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: { verdict: string; rule: string | null; reason: string | null }[] = [];
  const keep = (rep: ReturnType<MovementMatcher["next"]>["rep"]): void => {
    if (rep !== null) out.push({ verdict: rep.verdict, rule: rep.rule, reason: rep.reason });
  };
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const mean = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : (a + b) / 2);
  const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) =>
    i === KP.left_hip || i === KP.right_hip
      ? { x: i === KP.left_hip ? 0.45 : 0.55, y: 0.4, world: [i === KP.left_hip ? 0.15 : -0.15, 0, 0], raw: { x: 0.5, y: 0.4 } }
      : { x: 0.5, y: 0.6, world: [0, 0, 0], raw: { x: 0.5, y: 0.6 } },
  );
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const r = right(t);
    const l = left(t);
    const given = new Map<string, Reading>([
      ["left upper arm lean", reading(l.upper)],
      ["right upper arm lean", reading(r.upper)],
      ["upper arms lean", reading(mean(l.upper, r.upper))],
      ["left forearm lean", reading(l.forearm)],
      ["right forearm lean", reading(r.forearm)],
      ["forearms lean", reading(mean(l.forearm, r.forearm))],
      ["left elbow", reading(l.elbow)],
      ["right elbow", reading(r.elbow)],
      ["both elbows", reading(mean(l.elbow, r.elbow))],
      ["straighter elbow", reading(l.elbow === null || r.elbow === null ? mean(l.elbow, r.elbow) : Math.max(l.elbow, r.elbow))],
      ["left thigh lean", reading(r.thigh)],
      ["right thigh lean", reading(r.thigh)],
      ["trunk lean", reading(r.trunk)],
      ...["left hip", "right hip", "both hips"].map((k): [string, Reading] => [k, reading(r.hip ?? null)]),
      ["hands apart", reading(0.9)],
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

describe("a bent-over row and a seated row, drawn as Kd's people do them", () => {
  it("each counts as itself, two arms as one row, and nothing begins under the other", () => {
    expect([reps(BENT, drawn(HANGS, BACK)), reps(SEATED, drawn(OUT, IN))]).toEqual([COUNTED, COUNTED]);
    expect([reps(BENT, drawn(OUT, IN)), reps(SEATED, drawn(HANGS, BACK))]).toEqual([[], []]);
  });

  it("one arm rowing, the other braced on a bench: one row, whichever arm it is", () => {
    expect([reps(BENT, drawn(HANGS, BACK), () => BRACED), reps(BENT, () => BRACED, drawn(HANGS, BACK))]).toEqual([COUNTED, COUNTED]);
  });

  it("the far arm unseen, as from the side: one row", () => {
    const unseen = (): Pose => ({ ...HANGS, upper: null, forearm: null, elbow: null });
    expect([reps(BENT, drawn(HANGS, BACK), unseen), reps(SEATED, drawn(OUT, IN), unseen)]).toEqual([COUNTED, COUNTED]);
  });

  it.each([5800, 8800])("the way back taken slowly, over seconds, to %d ms: one row, never two", (backAt) => {
    expect([reps(BENT, drawn(HANGS, BACK, undefined, backAt), undefined, backAt + 2000), reps(SEATED, drawn(OUT, IN, undefined, backAt), undefined, backAt + 2000)]).toEqual([COUNTED, COUNTED]);
  });
});

describe("two arms: one row, or two", () => {
  /** The far arm hidden behind the body, misread as the near arm lets the bar go: out and back once more, shallow, from `from` ms. */
  const misread =
    (from: number, long: number): Shape =>
    (t) => (t < from || t > from + long ? OUT : mixed(OUT, IN, 0.8 * Math.sin((Math.PI * (t - from)) / long)));
  const late = (shape: Shape, by: number): Shape => (t) => shape(Math.max(0, t - by));

  // Round one, H2: the phone about a third of a turn round, seven rows counted eleven.
  it.each([2700, 2850, 3000])("a far arm misread for a moment as the row ends, from %d ms: one row, whichever arm it is", (from) => {
    expect([reps(SEATED, drawn(OUT, IN), misread(from, 900)), reps(SEATED, misread(from, 900), drawn(OUT, IN))]).toEqual([COUNTED, COUNTED]);
  });

  it("two arms taking turns, the second pulling as the first lets go: two rows, seated or bent over", () => {
    const twice = [...COUNTED, ...COUNTED];
    for (const by of [1200, 1500, 2300]) {
      expect([by, reps(SEATED, drawn(OUT, IN), late(drawn(OUT, IN), by), 9000), reps(BENT, late(drawn(HANGS, BACK), by), drawn(HANGS, BACK), 9000)]).toEqual([by, twice, twice]);
    }
  });
});

describe("a row that stops short is told how to make it count", () => {
  it.each([
    { share: 0.68, want: ["counted", null] },
    { share: 0.56, want: ["short", PULL] },
    { share: 0.49, want: ["short", PULL] },
  ])("a bent-over row taken $share of the way: $want", ({ share, want }) => {
    expect(reps(BENT, drawn(HANGS, mixed(HANGS, BACK, share))).map((r) => [r.verdict, r.reason])).toEqual([want]);
  });

  it.each([
    { share: 0.55, want: ["counted", null] },
    { share: 0.46, want: ["short", PULL] },
    { share: 0.4, want: ["short", PULL] },
  ])("a seated row taken $share of the way: $want", ({ share, want }) => {
    expect(reps(SEATED, drawn(OUT, mixed(OUT, IN, share))).map((r) => [r.verdict, r.reason])).toEqual([want]);
  });
});

describe("each match rule: another movement is not counted, and is told nothing", () => {
  it.each<readonly [string, Partial<Pose>, Partial<Pose>]>([
    ["elbow bends", { elbow: 122 }, { elbow: 128 }],
    ["forearm hangs", { forearm: 63 }, { forearm: 68 }],
    // A burpee let down slowly on planted hands (54u): its elbows go back as a row's do, its body to the floor.
    ["stays on the feet", { thigh: 57 }, { thigh: 63 }],
    ["trunk still", { trunk: 22 }, { trunk: 17 }],
  ])("the bent-over row's %s: counted just inside its line, another movement just outside", (rule, inside, outside) => {
    const got = [reps(BENT, drawn(HANGS, { ...BACK, ...inside })), reps(BENT, drawn(HANGS, { ...BACK, ...outside }))];
    expect([got[0], got[1]?.map((r) => [r.verdict, r.reason])]).toEqual([COUNTED, [["other", null]]]);
    if (rule !== "trunk still") expect(got[1]).toEqual(otherBy(rule));
  });

  it("standing up out of the row, from the least bent over: another movement", () => {
    const upright = { ...HANGS, trunk: 40 };
    expect([reps(BENT, drawn(upright, { ...BACK, trunk: 22 })), reps(BENT, drawn(upright, { ...BACK, trunk: 17 }))]).toEqual([COUNTED, otherBy("stays bent over")]);
  });

  it("standing upright, the arm hanging, the elbow drawn back: no row begins", () => {
    expect(reps(BENT, drawn({ ...HANGS, trunk: 10 }, { ...BACK, trunk: 10 }))).toEqual([]);
  });

  it.each<readonly [string, Partial<Pose>, Partial<Pose>]>([
    ["forearm stays level", { forearm: 123 }, { forearm: 128 }],
    ["forearm not hanging", { forearm: 47 }, { forearm: 43 }],
    ["arm comes back", { upper: 60 }, { upper: 64 }],
    ["stays sat down", { thigh: 32 }, { thigh: 27 }],
    ["trunk still", { trunk: 60 }, { trunk: 65 }],
  ])("the seated row's %s: counted just inside its line, another movement just outside", (rule, inside, outside) => {
    expect([reps(SEATED, drawn(OUT, { ...IN, ...inside })), reps(SEATED, drawn(OUT, { ...IN, ...outside }))]).toEqual([COUNTED, otherBy(rule)]);
  });

  it("the forearm doing the bending, the elbow still, as in a curl at a pad: another movement", () => {
    const curled = (forearm: number): Pose => ({ ...IN, upper: 45, elbow: 112, forearm });
    expect([reps(SEATED, drawn({ ...OUT, forearm: 60 }, curled(94))), reps(SEATED, drawn({ ...OUT, forearm: 60 }, curled(100)))]).toEqual([COUNTED, otherBy("elbow does the bending")]);
  });

  it("the arms held out above level, hanging beside the body, or lying back on a bench: no seated row begins", () => {
    expect([reps(SEATED, drawn({ ...OUT, upper: 97 }, IN)), reps(SEATED, drawn({ ...OUT, forearm: 118 }, IN)), reps(SEATED, drawn({ ...OUT, upper: 5 }, IN)), reps(SEATED, drawn({ ...OUT, trunk: 54 }, { ...IN, trunk: 54 }))]).toEqual([[], [], [], []]);
  });

  // Round one, H1: a line set to Kd's four machines lost every row on a machine whose handles start a little higher or lower.
  it.each<readonly [string, Partial<Pose>, unknown]>([
    ["level with the shoulders, the hips bent as a rower's", { upper: 88, hip: 90 }, COUNTED],
    ["level with the shoulders, the back on a pad, as a machine press comes back", { upper: 88, hip: 113 }, otherBy("hips bent where the arms start high")],
    ["the hands above the elbows, the hips bent", { forearm: 106, hip: 90 }, COUNTED],
    ["the hands above the elbows, the back on a pad", { forearm: 106, hip: 113 }, otherBy("hips bent where the hands start high")],
    ["at Kd's height, sat upright on low thighs: the hips are not asked so much", { hip: 113 }, COUNTED],
    ["at Kd's height, the back on a pad and the thighs low, as in a pec machine", { hip: 134 }, otherBy("sits with the hips bent")],
    ["low down, near the lap", { upper: 13, forearm: 45, hip: 90 }, COUNTED],
    ["level with the shoulders, the hips not seen", { upper: 88 }, COUNTED],
  ])("the handles %s", (_name, start, want) => {
    expect(reps(SEATED, drawn({ ...OUT, ...start }, { ...IN, ...(start.hip === undefined ? {} : { hip: start.hip }) }))).toEqual(want);
  });

  it("the arms held out, let go, and the elbow bent a second later: no row begins but straight from the arms held out", () => {
    const late: Shape = (t) => (t < 1500 ? OUT : t < 2600 ? { ...OUT, upper: 20, forearm: 30, elbow: 150 } : mixed({ ...OUT, upper: 20, forearm: 60, elbow: 150 }, IN, Math.min(1, (t - 2600) / 400)));
    expect(reps(SEATED, late).filter((r) => r.verdict === "counted")).toEqual([]);
  });
});

describe("the two movements mended for the rows", () => {
  it("the machine press: arms that end as low as a seated row's are a press only with the back on the pad; one stopped short is still told how to count", () => {
    const chest: Pose = { upper: 40, forearm: 118, elbow: 91, trunk: 16, thigh: 65 };
    const out: Pose = { upper: 92, forearm: 110, elbow: 162, trunk: 16, thigh: 65 };
    const low = (hip: number) => reps(PRESS, drawn({ ...chest, hip }, { ...out, upper: 62, hip }));
    expect([reps(PRESS, drawn(chest, out)), low(112), low(97)]).toEqual([COUNTED, COUNTED, otherBy("back on the pad where the arms end low")]);
    expect(reps(PRESS, drawn(chest, mixed(chest, out, 0.46))).map((r) => [r.verdict, r.reason])).toEqual([["short", "Push until your arms are almost straight to count."]]);
  });

  it("the curl: an elbow that closes twice as far as the forearm turns is a row, told nothing", () => {
    const hangs: Pose = { ...HANGS, trunk: 5, forearm: 12 };
    const curled = (elbow: number): Pose => ({ ...hangs, upper: 14, forearm: 90, elbow });
    expect([reps(CURL, drawn(hangs, curled(60))), reps(CURL, drawn(hangs, curled(35)))]).toEqual([COUNTED, otherBy("forearm does the bending")]);
  });
});

describe("each exercise's camera file", () => {
  it("holds every mistake its research file lists; the two bent-over rows check standing up as you pull, to one line", () => {
    const files = [readExercise("bent_over_barbell_row", BENT), readExercise("one_arm_kettlebell_row", BENT), readExercise("seated_cable_row", SEATED), readExercise("plate_loaded_low_row", SEATED)];
    expect(files.map((f) => [f.id, f.mistakes.length, f.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)])).toEqual([
      ["bent_over_barbell_row", 6, ["rises_as_pulls"]],
      ["one_arm_kettlebell_row", 10, ["rises_as_pulls", "short_range"]],
      ["seated_cable_row", 11, ["short_range"]],
      ["plate_loaded_low_row", 10, ["short_range"]],
    ]);
    const lines = files.flatMap((f) => checkedOf(f).map((m) => [m.atLeast, m.view, m.at, m.against, "words" in m.coach ? m.coach.words : null]));
    expect(lines).toEqual([
      [-23, "side", "rep", "standing", "Keep your torso still as you pull."],
      [-23, "side", "rep", "standing", "Keep your torso still as you pull."],
    ]);
  });
});
