// The dumbbell chest flies (ROADMAP 54n-ii; spec Part 2 §12.5 "As built, the chest flies"): Kd's Decline and Incline Dumbbell
// Chest Fly folders, two exercises on one movement of their own. The worst thing: a proper fly refused or told to change its form,
// or a fly and a bench press counted as each other. The real videos first; then each rule the job added, drawn on its own.
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { FLY_IDS } from "./helpers/flies.js";

const FLY = readMovement("chest-fly");
const BENCH = readMovement("bench-press");
const VIDEOS = proofVideos();
const TABLE = proofTable(FLY, VIDEOS);

const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper fly is never miscounted, nor told anything", () => {
  const judged = judgedOf(FLY);

  it("every fly Kd's two folders hold is tried: three decline flies from the head of the bench, three incline flies from in front", () => {
    expect(judged.map((v) => [v.video.label, v.entry.reps])).toEqual([
      ["fly_decline_1", 1],
      ["fly_decline_2", 3],
      ["fly_decline_3 0-5 s", 2],
      ["fly_incline_1 0-6.93 s", 2],
      ["fly_incline_2", 4],
      ["fly_incline_wrong 6.47-13.6 s", 2],
    ]);
  });

  it.each(FLY_IDS)("under %s: each counts every rep counted by eye, nothing marked, nothing said", (id) => {
    const file = readExercise(id, FLY);
    for (const v of judged) {
      const run = runMovement(FLY, v.video, file);
      const said = saidOf(run.reps, speaking(file, FLY)).map((s) => s.words);
      expect([v.video.label, run.count, run.reps.flatMap((r) => r.form), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });

  it("with each person left out of the numbers, every fly still counts by eye", () => {
    const mine = TABLE.rows.filter((r) => r.entry.movement === FLY.name && r.entry.open === undefined);
    expect(mine.length).toBe(6);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });

  it("the one written on its video: from behind the incline bench the camera sees no body, counts 0 of 2 and says nothing", () => {
    const rows = TABLE.rows.filter((r) => r.entry.movement === FLY.name && r.entry.open !== undefined);
    expect(rows.map((r) => [r.label, r.count, r.entry.reps, told(r.reps)])).toEqual([["fly_incline_behind", 0, 2, []]]);
  });
});

describe("the worst thing next: a fly and a bench press are never counted as each other", () => {
  it("no fly is counted as a bench press, nor told its words", () => {
    const flies = VIDEOS.filter((v) => v.entry.movement === FLY.name);
    expect(flies.length).toBe(7);
    expect(flies.map((v) => runMovement(BENCH, v.video)).flatMap((r) => [r.count, ...told(r.reps)])).toEqual(flies.map(() => 0));
  });

  it("no bench press is counted as a fly, nor told its words, and each still counts as a bench press", () => {
    const presses = judgedOf(BENCH);
    expect(presses.length).toBe(14);
    for (const v of presses) {
      const fly = runMovement(FLY, v.video);
      expect([v.video.label, fly.count, told(fly.reps), runMovement(BENCH, v.video).count]).toEqual([v.video.label, 0, [], v.entry.reps]);
    }
  });

  it("no other movement's video is counted as a fly, nor told anything, with each person left out too", () => {
    const others = TABLE.rows.filter((r) => isOther(r.entry, FLY.name));
    for (const kind of [/bench_/, /floor_press/, /shoulder_press/, /overhead_press/, /triceps/, /squat_jack/, /front_raise/, /^usual_v/]) {
      expect([kind.source, others.some((r) => kind.test(r.label))]).toEqual([kind.source, true]);
    }
    expect(others.filter((r) => r.count !== 0 || (r.leftOut ?? 0) !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, r.leftOut, told(r.reps)])).toEqual([]);
  });
});

// ── Each rule the job added, drawn on its own ───────────────────────────────────────────────────────────────────────
interface Pose {
  /** Both upper arms' and both forearms' lean from hanging, both elbows' angle and the trunk's lean, degrees. */
  upper: number | null;
  forearm: number | null;
  elbow: number | null;
  trunk: number | null;
  /** The hands' distance, trunks; null where the camera does not see both. */
  hands: number | null;
}
const STEP = 1000 / 30;
/** How far down a rep is, 0 to 1: up until 1.5 s, down by 2.5 s, held 0.3 s, back up by 3.8 s. */
const downAt = (t: number): number => (t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < 3800 ? 1 - (t - 2800) / 1000 : 0);
/** From where the arms stand up over the chest to `to` at the bottom. */
const from = (up: number, to: number, t: number): number => up + (to - up) * downAt(t);
/** What a fly reads at its bottom; the numbers its line is drawn against change one of them. */
interface Bottom {
  upper: number;
  forearm: number;
  elbow: number;
  hands: number;
}
/** An incline fly as Kd's people do one: the upper arms from pointing up to level, the forearms opening out with them, the elbows
 *  softly bent, the hands from close together to wide. */
const INCLINE: Bottom = { upper: 62, forearm: 139, elbow: 103, hands: 2.0 };
/** A decline fly, its arms straighter. */
const DECLINE: Bottom = { upper: 92, forearm: 125, elbow: 146, hands: 1.9 };
/** A dumbbell bench press: the forearms upright, the elbows folding, the hands over them. */
const PRESS: Bottom = { upper: 88, forearm: 175, elbow: 84, hands: 1.4 };
const drawn =
  (b: Bottom, change: (t: number) => Partial<Pose> = () => ({})) =>
  (t: number): Pose => ({ upper: from(172, b.upper, t), forearm: from(174, b.forearm, t), elbow: from(176, b.elbow, t), hands: from(0.5, b.hands, t), trunk: 40, ...change(t) });

function reps(movement: Movement, shape: (t: number) => Pose): { verdict: string; rule: string | null; reason: string | null }[] {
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
  for (let n = 0; n * STEP <= 6000; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ...["left upper arm lean", "right upper arm lean", "upper arms lean"].map((k): [string, Reading] => [k, reading(d.upper)]),
      ...["left forearm lean", "right forearm lean", "forearms lean"].map((k): [string, Reading] => [k, reading(d.forearm)]),
      ...["left elbow", "right elbow", "both elbows"].map((k): [string, Reading] => [k, reading(d.elbow)]),
      ["trunk lean", reading(d.trunk)],
      ["hands apart", reading(d.hands)],
      ["hips apart", { flat: 0.3, world: 0.3, shown: 1, off: 0 }],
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

describe("a fly drawn as Kd's people do one, and a press", () => {
  it.each([
    ["an incline fly", INCLINE, COUNTED, otherBy("hands do not open")],
    ["a decline fly, the arms straighter", DECLINE, COUNTED, otherBy("elbows bend")],
    ["a dumbbell bench press, the bells touching at the top", PRESS, otherBy("elbows keep their bend"), COUNTED],
  ] as const)("%s: under the fly, and under the bench press", (_name, bottom, fly, bench) => {
    expect([reps(FLY, drawn(bottom)), reps(BENCH, drawn(bottom))]).toEqual([fly, bench]);
  });

  it("a bar held wide from the start, the hands never close together: nothing begins", () => {
    expect(reps(FLY, drawn(DECLINE, () => ({ hands: 1.5 })))).toEqual([]);
    expect(reps(FLY, drawn(DECLINE, (t) => ({ hands: from(1.1, 1.9, t) })))).toEqual(COUNTED);
  });
});

describe("the count's rule: the arms opened at least as far as the movement's depth", () => {
  it("the depth is the movement's own, set from Kd's people's shallowest fly", () => {
    expect(FLY.rules.find((r) => r.name === "depth")?.atLeast).toBe(57);
  });

  // A fly that stops short reads part way in everything, its hands and forearms too (the reviewer's H2: drawn at a full fly's
  // bottom they passed, while a real short fly was told nothing). fliesProof.test.ts turns the real ones round.
  const stopped = (b: Bottom, down: number): Bottom => {
    const part = (up: number, to: number): number => up + ((to - up) * down) / (172 - b.upper);
    return { upper: part(172, b.upper), forearm: part(174, b.forearm), elbow: part(176, b.elbow), hands: part(0.5, b.hands) };
  };
  // 48 at the shallowest: 45 down, the upper arms still stand at 127, which is standing ready again (125 or more).
  it.each([
    { fly: "an incline fly", down: 59, bottom: INCLINE, want: ["counted", null] },
    { fly: "an incline fly", down: 53, bottom: INCLINE, want: ["short", "Go lower to count."] },
    { fly: "an incline fly", down: 48, bottom: INCLINE, want: ["short", "Go lower to count."] },
    { fly: "a decline fly", down: 59, bottom: DECLINE, want: ["counted", null] },
    { fly: "a decline fly", down: 53, bottom: DECLINE, want: ["short", "Go lower to count."] },
    { fly: "a decline fly", down: 48, bottom: DECLINE, want: ["short", "Go lower to count."] },
  ])("$fly stopped with the upper arms $down degrees down: $want", ({ bottom, down, want }) => {
    expect(reps(FLY, drawn(stopped(bottom, down))).map((r) => [r.verdict, r.reason])).toEqual([want]);
  });
});

describe("the fly's match rules: another movement is not counted, and is told nothing", () => {
  it.each([
    // From 0.5 trunks apart at the top; from 176 degrees, the upper arms coming 110 down.
    ["hands open", { hands: 1.07 }, { hands: 1.03 }],
    ["elbows keep their bend", { elbow: 176 - 0.93 * 80, upper: 92 }, { elbow: 176 - 0.97 * 80, upper: 92 }],
  ] as const)("%s: counted just inside its line, another movement just outside", (rule, inside, outside) => {
    expect(reps(FLY, drawn({ ...INCLINE, ...inside }))).toEqual(COUNTED);
    expect(reps(FLY, drawn({ ...INCLINE, ...outside }))).toEqual(otherBy(rule));
  });

  it("hands end wide: hands misread together at the top seem to open; at 0.97 trunks at the bottom another movement, at 1.03 counted", () => {
    const at = (hands: number) => reps(FLY, drawn(DECLINE, (t) => ({ hands: from(0.1, hands, t) })));
    expect([at(1.03), at(0.97)]).toEqual([COUNTED, otherBy("hands end wide")]);
  });

  it("forearms lean out: asked only of a rep lowered as far as the depth, 169 degrees counted there, 171 another movement; short of it, told to go lower", () => {
    const at = (forearm: number, upper: number) => reps(FLY, drawn({ ...DECLINE, forearm, upper }));
    expect([at(169, 172 - 59), at(171, 172 - 59)]).toEqual([COUNTED, otherBy("forearms lean out")]);
    expect(at(175, 172 - 53)).toEqual([{ verdict: "short", rule: "depth", reason: "Go lower to count." }]);
  });

  // Read over the lower half: the elbow held from half way down, so what is drawn is what is read.
  it("elbows stay open: held at 94 degrees through the lower half counted, at 90 another movement", () => {
    const at = (elbow: number) => drawn(INCLINE, (t) => ({ elbow: downAt(t) >= 0.5 ? elbow : 176 }));
    expect([reps(FLY, at(94)), reps(FLY, at(90))]).toEqual([COUNTED, otherBy("elbows stay open")]);
  });

  it("the hands unseen at the bottom (side on, the far hand behind the body): another movement, no word", () => {
    expect(reps(FLY, drawn(INCLINE, (t) => (t > 1600 && t < 3700 ? { hands: null } : {})))).toEqual(otherBy("hands open"));
  });

  it("trunk still: the trunk swinging 40 degrees with the arms is another movement; unseen, it decides nothing", () => {
    expect(reps(FLY, drawn(INCLINE, (t) => ({ trunk: 60 - 40 * downAt(t) })))).toEqual(otherBy("trunk still"));
    expect(reps(FLY, drawn(INCLINE, () => ({ trunk: null })))).toEqual(COUNTED);
  });
});

describe("the bench press's rule this job added: the hands opening AND the forearms leaning out, never either alone", () => {
  it.each([
    ["the hands 0.88 trunks further apart, the forearms out", { hands: 1.38, forearm: 150 }, COUNTED],
    ["the hands 0.92 trunks further apart, the forearms out", { hands: 1.42, forearm: 150 }, otherBy("hands do not open")],
    ["dumbbells touching at the top and wide at the bottom, the forearms upright", { hands: 2.0, forearm: 165 }, COUNTED],
    ["the same, the forearms just out", { hands: 2.0, forearm: 162 }, otherBy("hands do not open")],
  ] as const)("%s", (_name, bottom, want) => {
    expect(reps(BENCH, drawn({ ...PRESS, ...bottom }))).toEqual(want);
  });

  it.each([1.2, 1.7, 1.9, 2.3])("a bar gripped %d trunks apart, the forearms leaning out all the way: a proper press, however wide", (hands) => {
    expect(reps(BENCH, drawn({ ...PRESS, forearm: 150 }, () => ({ hands })))).toEqual(COUNTED);
  });

  it("the hands unseen (side on), or seen at the bottom alone: the press counts", () => {
    expect(reps(BENCH, drawn({ ...PRESS, forearm: 150 }, () => ({ hands: null })))).toEqual(COUNTED);
    expect(reps(BENCH, drawn({ ...PRESS, forearm: 150, hands: 2.0 }, (t) => (downAt(t) < 0.5 ? { hands: null } : {})))).toEqual(COUNTED);
  });

  it("the forearms unseen: nothing is asked, and the press counts", () => {
    expect(reps(BENCH, drawn({ ...PRESS, hands: 2.0 }, () => ({ forearm: null })))).toEqual(COUNTED);
  });
});

describe("each exercise's camera file", () => {
  it("holds every mistake its research file lists, none marked as checked by the camera", () => {
    const files = FLY_IDS.map((id) => readExercise(id, FLY));
    expect(files.map((f) => [f.id, f.mistakes.length, f.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").length])).toEqual([
      ["decline_dumbbell_chest_fly", 12, 0],
      ["incline_dumbbell_chest_fly", 11, 0],
    ]);
  });

  // A line would part the two on the incline itself (proper 101 to 108, the wrong form 140 and 145), but it would have to stand
  // under 145, and the research file's own soft bend, 15 to 30 degrees, is an elbow at 150 to 165: every textbook fly corrected.
  it("arms locked straight is not corrected: a line that caught Kd's wrong-form fly would correct the research file's own soft bend", () => {
    const elbowsOf = (label: string): number[] => {
      const at: Movement = { ...FLY, rules: [...FLY.rules, { name: "elbows", role: "match", at: "bottom", read: { kind: "value", measures: ["both elbows"] }, atMost: 180, seen: "when-seen", from: "This test: read, never judged." }] };
      const v = VIDEOS.find((x) => x.video.label.startsWith(label));
      return v === undefined ? [] : runMovement(at, v.video).reps.flatMap((r) => (r.verdict === "counted" ? [Math.round(r.readings["elbows"] ?? 0)] : []));
    };
    const wrong = elbowsOf("fly_incline_wrong");
    const proper = [...elbowsOf("fly_incline_1"), ...elbowsOf("fly_incline_2")];
    expect([wrong.length, proper.length]).toEqual([2, 6]);
    expect(Math.max(...proper)).toBeLessThan(Math.min(...wrong));
    const softBend = [180 - 30, 180 - 15];
    expect(Math.max(...wrong)).toBeLessThan(Math.min(...softBend));
  });
});
