// The dips (ROADMAP 54q-ii; spec Part 2 §12.5 "As built, the dips"): Kd's Parallel-Bar Dip, Band-Assisted Parallel-Bar Dip and Weighted
// Parallel-Bar Dip folders, one movement. The worst thing: a proper dip refused, or something else counted as one: climbing down from the
// bars, or the arms drawn back as in a dip by somebody standing still. The real videos first; then each rule, drawn on its own.
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type MovementFrame } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkedOf, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, runMovement, withLeadIn, type ProofVideo } from "../scripts/movementCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const DIP = readMovement("dip");
const IDS = ["parallel_bar_dip", "band_assisted_parallel_bar_dip", "weighted_parallel_bar_dip"] as const;
const FILES = IDS.map((id) => readExercise(id, DIP));
/** What looks most like a dip among the movements the camera counted before: the elbows drawn back, or the body sinking. */
const LIKE = ["bent-over-row", "seated-row", "high-pull", "curl", "triceps-extension", "machine-press", "bench-press", "push-press", "burpee", "squat"].map(readMovement);
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === "dip"));
const JUDGED = VIDEOS.filter((v) => v.entry.reps !== null).map((v) => [v.video.label, v] as const);
const GO_LOWER = "Go lower to count.";
const LEGS = "Keep your legs still.";
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));

describe("the worst thing: a proper dip is never miscounted, nor told anything, and nothing else is counted as one", () => {
  it("every dip Kd's three folders hold is tried, the one whose camera zooms only reported", () => {
    expect(VIDEOS.map((v) => [v.video.label, v.entry.reps])).toEqual([
      ["parallel_bar_dip_1", 3],
      ["parallel_bar_dip_2", null],
      ["band_assisted_dip_1 4.4-9.4 s", 2],
      ["band_assisted_dip_2", 4],
      ["weighted_dip_1", 3],
    ]);
  });

  it.each(JUDGED)("%s: every dip counted by eye counts under each of the three files, nothing marked or said, and no movement like it counts one", (_label, v) => {
    for (const file of FILES) {
      const run = runMovement(DIP, v.video, file);
      const marked = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made"));
      expect([file.id, run.count, marked, saidOf(run.reps, speaking(file, DIP)).map((s) => s.words), told(run.reps)]).toEqual([file.id, v.entry.reps, [], [], []]);
    }
    const wrong = LIKE.flatMap((m) => {
      const other = runMovement(m, v.video);
      return other.count === 0 && told(other.reps).length === 0 ? [] : [`${m.name}: ${String(other.count)} ${told(other.reps).join(" / ")}`];
    });
    expect(wrong).toEqual([]);
  });

  it("the video whose camera zooms: its one dip counts too, and nothing is said", () => {
    const v = VIDEOS.find((x) => x.entry.reps === null);
    if (v === undefined) throw new Error("parallel_bar_dip_2");
    const run = runMovement(DIP, v.video);
    expect([run.count, told(run.reps)]).toEqual([1, []]);
  });

  const HOLD = proofVideos(MOVEMENT_VIDEOS.filter((e) => e.file === "movement-points/support_hold_bars"))[0];
  if (HOLD === undefined) throw new Error("support_hold_bars");
  /** He holds himself up, then bends his elbows and steps down (his support hold's own video); then the same backwards, after `rest` ms
   *  stood on the floor, his hands still on the bars. */
  const downAndUp = (rest: number): MovementFrame[] => {
    const down = HOLD.video.frames;
    const last = down[down.length - 1];
    if (last === undefined) return [];
    const stood = Array.from({ length: Math.floor(rest / 33.4) }, (_, k): MovementFrame => ({ ...last, t: last.t + (k + 1) * 33.3 }));
    return [...down, ...stood, ...[...down].reverse().slice(1).map((f) => ({ ...f, t: last.t + rest + (last.t - f.t) }))];
  };

  it("climbing down from the bars, and back up onto them after a tenth of a second to 10 s: nothing counted, nothing said", () => {
    const got = [HOLD.video.frames, ...[100, 2000, 6000, 10_000].map(downAndUp)].map((frames) => runMovement(DIP, { ...HOLD.video, frames }));
    expect(got.map((r) => [r.count, told(r.reps)])).toEqual(got.map(() => [0, []]));
  });

  const SHOULDERS: readonly number[] = [KP.left_shoulder, KP.right_shoulder];
  /** The same arms on the same body, the body held still on the picture: now it is the hands that come up. */
  const bodyStill = (frames: readonly MovementFrame[]): MovementFrame[] => {
    const at = (f: MovementFrame): number => (f.people[0]?.points ?? []).filter((_, i) => SHOULDERS.includes(i)).reduce((n, q) => n + q[1] / 2, 0);
    const first = frames.slice(0, 1).map(at)[0] ?? 0;
    return frames.map((f) => ({ ...f, people: f.people.map((p) => ({ ...p, points: p.points.map(([x, y, z, v, pr]): typeof p.points[number] => [x, y + first - at(f), z, v, pr]) })) }));
  };

  it.each(JUDGED)("%s, drawn with the body still and the hands coming up, as somebody standing draws weights up beside them: another movement each time, by the hands alone", (_label, v) => {
    const run = runMovement(DIP, { ...v.video, frames: bodyStill(v.video.frames) });
    expect([run.count, told(run.reps), run.reps.map((r) => [r.verdict, r.rule])]).toEqual([0, [], Array.from({ length: v.entry.reps ?? 0 }, () => ["other", "hands stay on the bars"])]);
  });
});

describe("the hands' place on the picture", () => {
  const range = (xs: readonly number[]): number => Math.max(...xs) - Math.min(...xs);
  const read = (v: ProofVideo, name: MeasureName): number[] => runOf(withLeadIn(v.video)).measured.flatMap((m) => m.readings.get(name)?.flat ?? []);

  it.each(JUDGED)("%s: over the whole set the hands stay within 0.15 of a trunk, about 7 cm, while the shoulders sink 0.6 and more", (_label, v) => {
    const near = (["left hand up the picture", "right hand up the picture"] as const).map((n) => read(v, n)).reduce((a, b) => (b.length > a.length ? b : a));
    expect(near.length).toBeGreaterThan(100);
    const sorted = [...near].sort((a, b) => a - b);
    // The body's size on the picture is read a little smaller at the bottom of a dip, and the hands lie away from the picture's middle.
    expect(range(sorted.slice(Math.floor(sorted.length * 0.02), Math.ceil(sorted.length * 0.98)))).toBeLessThan(0.15);
    const t = runOf(withLeadIn(v.video)).measured.flatMap((m) => (m.trunk === null ? [] : [m.trunk])).pop() ?? 0;
    const ys = v.video.frames.flatMap((f) => { const p = f.people[0]?.points; return p === undefined ? [] : [((p[KP.left_shoulder]?.[1] ?? 0) + (p[KP.right_shoulder]?.[1] ?? 0)) / 2]; });
    const sizes = runOf(v.video).steady.flatMap((b) => (b.size === null ? [] : [b.size])).sort((a, b) => a - b);
    expect(range(ys) / (sizes[Math.floor(sizes.length / 2)] ?? 1) / t).toBeGreaterThan(0.6);
  });

  it("is the middle of the two hands where both are read, and the one read where one is", () => {
    const v = JUDGED[0]?.[1];
    if (v === undefined) throw new Error("no dips");
    const all = runOf(v.video).measured.map((m) => (["left hand up the picture", "right hand up the picture", "hands up the picture"] as const).map((n) => m.readings.get(n)?.flat ?? null));
    const both = all.filter(([l, r]) => l !== null && r !== null);
    const one = all.filter(([l, r]) => (l === null) !== (r === null));
    expect([both.length > 10, one.length > 10]).toEqual([true, true]);
    for (const [l, r, b] of both) expect(b).toBeCloseTo(((l ?? 0) + (r ?? 0)) / 2, 9);
    for (const [l, r, b] of one) expect(b).toBe(l ?? r);
  });
});

// ── Each rule, drawn on its own ───────────────────────────────────────────────────────────────────────────────────────
interface Arm {
  /** The upper arm and the forearm from hanging, and the elbow's angle, degrees; the hand's place on the picture, trunks. Null: not seen. */
  readonly upper: number | null;
  readonly fore: number | null;
  readonly elbow: number | null;
  readonly hand: number | null;
}
interface Pose extends Arm {
  readonly trunk: number;
}
const UP: Pose = { upper: 15, fore: 5, elbow: 168, hand: 0.4, trunk: 8 };
const DOWN: Pose = { upper: 98, fore: 8, elbow: 74, hand: 0.42, trunk: 25 };
const STEP = 1000 / 30;
const mix = (a: number | null, b: number | null, k: number): number | null => (a === null || b === null ? null : a + (b - a) * k);
const between = (a: Pose, b: Pose, k: number): Pose => ({ upper: mix(a.upper, b.upper, k), fore: mix(a.fore, b.fore, k), elbow: mix(a.elbow, b.elbow, k), hand: mix(a.hand, b.hand, k), trunk: a.trunk + (b.trunk - a.trunk) * k });
type Shape = (t: number) => Pose;
/** Up until 1.5 s, down by 2.5, held 0.3 s, and up again by `backAt`. */
const drawn =
  (start: Pose, end: Pose, backAt = 3600): Shape =>
  (t) =>
    between(start, end, t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < backAt ? 1 - (t - 2800) / (backAt - 2800) : 0);
const UNSEEN: Arm = { upper: null, fore: null, elbow: null, hand: null };

interface Told {
  readonly verdict: string;
  readonly rule: string | null;
  readonly reason: string | null;
}
/** The reps the matcher gives as the near arm does this, and the far one the same, or another thing. */
function reps(near: Shape, far: (t: number) => Arm = near, until = 6000, step = STEP): Told[] {
  const m = new MovementMatcher(DIP, MATCH_LIMITS, null);
  const out: Told[] = [];
  const keep = (rep: ReturnType<MovementMatcher["next"]>["rep"]): void => {
    if (rep !== null) out.push({ verdict: rep.verdict, rule: rep.rule, reason: rep.reason });
  };
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const mean = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : (a + b) / 2);
  const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => ({ x: 0.5, y: i === KP.left_hip || i === KP.right_hip ? 0.4 : 0.6, world: [0, 0, i === KP.left_hip ? 0.15 : i === KP.right_hip ? -0.15 : 0], raw: { x: 0.5, y: 0.6 } }));
  for (let n = 0; n * step <= until; n++) {
    const t = Math.round(n * step * 10) / 10;
    const a = near(t);
    const b = far(t);
    const given = new Map<string, Reading>([
      ["left upper arm lean", reading(a.upper)],
      ["right upper arm lean", reading(b.upper)],
      ["upper arms lean", reading(mean(a.upper, b.upper))],
      ["left forearm lean", reading(a.fore)],
      ["right forearm lean", reading(b.fore)],
      ["forearms lean", reading(mean(a.fore, b.fore))],
      ["left elbow", reading(a.elbow)],
      ["right elbow", reading(b.elbow)],
      ["both elbows", reading(mean(a.elbow, b.elbow))],
      ["left hand up the picture", reading(a.hand)],
      ["right hand up the picture", reading(b.hand)],
      ["hands up the picture", reading(mean(a.hand, b.hand))],
      ["trunk lean", reading(a.trunk)],
      ["hips apart", { flat: 0.2, world: 0.3, shown: 0.2, off: 0 }],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const body: SteadyBody = { t, aspect: 9 / 16, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: null, trunk: 0.5, onFloor: false, readings, fresh: false };
    keep(m.next(body, measured).rep);
  }
  for (let last = m.finish(); last !== null; last = m.finish()) keep(last.rep);
  return out;
}
const COUNTED: Told[] = [{ verdict: "counted", rule: null, reason: null }];
const otherBy = (rule: string): Told[] => [{ verdict: "other", rule, reason: null }];

describe("a dip drawn: no leg, no foot and no floor is asked for", () => {
  it("one dip, both arms seen or the far one hidden", () => {
    expect([reps(drawn(UP, DOWN)), reps(drawn(UP, DOWN), () => UNSEEN)]).toEqual([COUNTED, COUNTED]);
  });

  it("the far arm seen at the bottom only, as from half in front: one", () => {
    const way = drawn(UP, DOWN);
    expect(reps(way, (t) => (t >= 2200 && t <= 3100 ? way(t) : UNSEEN))).toEqual(COUNTED);
  });

  it("let down over five seconds, or pressed up over five: one, and told nothing", () => {
    const slowly: Shape = (t) => between(UP, DOWN, t < 1500 ? 0 : t < 6500 ? (t - 1500) / 5000 : t < 7000 ? 1 : Math.max(0, 1 - (t - 7000) / 1000));
    expect([reps(slowly, slowly, 10_000), reps(drawn(UP, DOWN, 7800), undefined, 10_000)]).toEqual([COUNTED, COUNTED]);
  });

  it("with the elbows never quite straight between dips, leaning forward for the chest, or down past level: each counts", () => {
    expect([reps(drawn({ ...UP, upper: 38, elbow: 134 }, DOWN)), reps(drawn({ ...UP, trunk: 32 }, { ...DOWN, trunk: 50 })), reps(drawn(UP, { ...DOWN, upper: 125, elbow: 55 }))]).toEqual([COUNTED, COUNTED, COUNTED]);
  });

  it("ten with no pause at the top, at 30 and at 12 pictures a second: ten", () => {
    const run: Shape = (t) => between(UP, DOWN, t < 1500 || t > 21_500 ? 0 : (1 - Math.cos((2 * Math.PI * (t - 1500)) / 2000)) / 2);
    expect([STEP, 1000 / 12].map((step) => reps(run, run, 23_000, step).map((r) => r.verdict))).toEqual([Array(10).fill("counted"), Array(10).fill("counted")]);
  });
});

describe("a dip that stops short", () => {
  it.each([
    [78, "counted", null],
    [72, "short", GO_LOWER],
    [63, "short", GO_LOWER],
  ] as const)("the upper arms %d degrees from hanging: %s", (upper, verdict, reason) => {
    const k = (upper - 15) / (98 - 15);
    expect(reps(drawn(UP, between(UP, DOWN, k))).map((r) => [r.verdict, r.reason])).toEqual([[verdict, reason]]);
  });
});

describe("each match rule: another movement is not counted, and is told nothing", () => {
  it.each<readonly [string, Partial<Pose>, Partial<Pose>]>([
    ["elbow bends", { elbow: 117 }, { elbow: 123 }],
    ["forearm stays upright", { fore: 57 }, { fore: 63 }],
    ["trunk stays up", { trunk: 62 }, { trunk: 68 }],
    ["hands stay on the bars", { hand: 0.68 }, { hand: 0.73 }],
    ["hands stay on the bars", { hand: 0.12 }, { hand: 0.07 }],
  ])("%s, %#: counted just inside its line, another movement just outside", (rule, inside, outside) => {
    expect([reps(drawn(UP, { ...DOWN, ...inside })), reps(drawn(UP, { ...DOWN, ...outside }))]).toEqual([COUNTED, otherBy(rule)]);
  });

  it("a hand flicked back and down in a fifth of a second: nothing", () => {
    const flick: Shape = (t) => between(UP, DOWN, t < 1500 || t > 1900 ? 0 : 1 - Math.abs(t - 1700) / 200);
    expect(reps(flick).filter((r) => r.verdict !== "other")).toEqual([]);
  });
});

describe("where a dip may begin", () => {
  it("the hand never seen, as behind a bar on the shoulders: nothing begins", () => {
    const hidden = (p: Pose): Pose => ({ ...p, fore: null, elbow: null, hand: null });
    expect(reps(drawn(hidden(UP), hidden(DOWN)))).toEqual([]);
  });

  it.each<readonly [string, Partial<Pose>, Partial<Pose>]>([
    ["the upper arm drawn back", { upper: 47 }, { upper: 53 }],
    ["the elbow bent", { elbow: 118 }, { elbow: 112 }],
    ["the forearm not hanging", { fore: 42 }, { fore: 48 }],
    ["bent over", { trunk: 37 }, { trunk: 43 }],
  ])("%s, every other reading good: a dip begins just inside the line, and never just outside", (_, inside, outside) => {
    // Down to 118, so that from either start the arm goes as far as a dip must.
    const end = { ...DOWN, upper: 118 };
    expect([reps(drawn({ ...UP, ...inside }, end)), reps(drawn({ ...UP, ...outside }, end))]).toEqual([COUNTED, []]);
  });
});

describe("each exercise's camera file", () => {
  it("holds every mistake its research file lists; each checks the legs swinging, the same way to the same line, and leaves a short dip to the count", () => {
    expect(FILES.map((f) => [f.id, f.mistakes.length, f.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)])).toEqual([
      ["parallel_bar_dip", 8, ["legs_swing", "partial_range"]],
      ["band_assisted_parallel_bar_dip", 8, ["legs_swing", "partial_range"]],
      ["weighted_parallel_bar_dip", 9, ["legs_swing", "partial_range"]],
    ]);
    const swings = FILES.flatMap((f) => checkedOf(f).map((m) => JSON.stringify([m.read, m.at, m.view, m.against, m.atMost, m.coach])));
    expect([swings.length, new Set(swings).size]).toEqual([3, 1]);
    expect(swings[0]).toContain(LEGS);
  });
});
