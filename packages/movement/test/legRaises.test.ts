// The leg raises and the reverse crunch (ROADMAP 54q-i; spec Part 2 §12.5 "As built, the leg raises"): Kd's three Captain's Chair folders, his
// Parallel-Bar Knee Raise and Leg Raise, and his Decline-Bench Reverse Crunch, two movements. The worst thing: a proper raise refused, or
// something else counted as one: sitting down, or one foot put up on a step to climb onto the machine. The real videos first; then each rule,
// drawn on its own.
import { describe, expect, it } from "vitest";
import { KP, mistakeMark } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkedOf, parseMovement, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const RAISE = readMovement("leg-raise");
const CRUNCH = readMovement("reverse-crunch");
const BENT = ["captains_chair_knee_raise", "captains_chair_oblique_knee_raise", "parallel_bar_knee_raise"] as const;
const STRAIGHT = ["captains_chair_straight_leg_raise", "parallel_bar_leg_raise"] as const;
const RAISES = [...BENT, ...STRAIGHT].map((id) => readExercise(id, RAISE));
const REVERSE = readExercise("decline_bench_reverse_crunch", CRUNCH);
const HIGHER = "Lift your legs higher to count.";
const CURL = "Curl your hips off the bench to count.";
const LEGS = "Keep your legs straight.";
/** What looks most like these among the movements the camera counted before: the hips folding, or the legs going up. */
const LIKE = ["squat", "sit-up", "hip-thrust", "step-up", "lunge", "leg-press", "leg-extension", "dip", "burpee"].map(readMovement);
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const videosOf = (movement: string) => proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === movement));
const named = (...files: string[]) => proofVideos(MOVEMENT_VIDEOS.filter((e) => files.some((f) => e.file === `movement-points/${f}` || e.file === `body-points/${f}`))).map((v) => [v.video.label, v] as const);
const SETS = videosOf("leg-raise").map((v) => [v.video.label, v] as const);
const CRUNCHES = videosOf("reverse-crunch").map((v) => [v.video.label, v] as const);
/** The straight-leg raises among them, by eye: every other set bends the knees. */
const STRAIGHT_SETS = /straight_leg|leg_raise_bars|parallel_bar_leg_raise/;

describe("the worst thing: a proper raise is never miscounted, nor told anything, and nothing else is counted as one", () => {
  it("every set of Kd's five folders and of the reverse crunches is tried, by eye", () => {
    expect([...SETS, ...CRUNCHES].map(([label, v]) => [label, v.entry.reps])).toEqual([
      ["captains_chair_knee_raise_1", 3],
      ["captains_chair_knee_raise_2 1-5.84 s", 2],
      ["parallel_bar_knee_raise_3 0.6-6.4 s", 2],
      ["parallel_bar_knee_raise_4 0-5.05 s", 1],
      ["captains_chair_oblique_knee_raise_1 1.4-3.97 s", 1],
      ["captains_chair_oblique_knee_raise_1 4.05-8.3 s", 2],
      ["straight_leg_raise_chair", 3],
      ["captains_chair_straight_leg_raise_3 1.2-6.85 s", 2],
      ["parallel_bar_leg_raise_3 3.2-12.27 s", 2],
      ["knee_raise_bars 1.1-5.4 s", 2],
      ["knee_raise_bars 5-9.3 s", 2],
      ["parallel_bar_knee_raise_2 4.9-10.7 s", 3],
      ["leg_raise_bars", 3],
      ["parallel_bar_leg_raise_2", 3],
      ["reverse_crunch_decline_1 0.6-12.27 s", 6],
      ["reverse_crunch_decline_2 1.7-6.6 s", 2],
      ["decline_reverse_crunch_variation_1", 1],
    ]);
  });

  it.each(SETS)("%s: every raise counted by eye counts under each of the five files, none of its own marked or said, and no movement like it counts one", (label, v) => {
    for (const file of RAISES) {
      const run = runMovement(RAISE, v.video, file);
      expect([file.id, run.count, told(run.reps)]).toEqual([file.id, v.entry.reps, []]);
      // A knee raise done with a straight-leg raise chosen is that exercise's own mistake, tried below.
      if (!STRAIGHT_SETS.test(label) && STRAIGHT.some((id) => id === file.id)) continue;
      const marked = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made"));
      expect([file.id, marked, saidOf(run.reps, speaking(file, RAISE)).map((s) => s.words)]).toEqual([file.id, [], []]);
    }
    const wrong = [...LIKE, CRUNCH].flatMap((m) => {
      const other = runMovement(m, v.video);
      return other.count === 0 && told(other.reps).length === 0 ? [] : [`${m.name}: ${String(other.count)} ${told(other.reps).join(" / ")}`];
    });
    expect(wrong).toEqual([]);
  });

  it.each(CRUNCHES)("%s: every curl counted by eye counts, nothing marked or said, and no movement like it counts one", (_label, v) => {
    const run = runMovement(CRUNCH, v.video, REVERSE);
    expect([run.count, told(run.reps), run.reps.flatMap((r) => r.form)]).toEqual([v.entry.reps, [], []]);
    const wrong = [...LIKE, RAISE].flatMap((m) => {
      const other = runMovement(m, v.video);
      return other.count === 0 && told(other.reps).length === 0 ? [] : [`${m.name}: ${String(other.count)} ${told(other.reps).join(" / ")}`];
    });
    expect(wrong).toEqual([]);
  });

  // Getting onto the machine is one foot up on its step; coming off it, sitting down or squatting lowers the body past the legs.
  it.each(named("fresh_step_up_dumbbell_1", "fresh_step_up_dumbbell_0", "usual_v08", "usual_v09", "usual_v10", "usual_v12", "chair_squat_reference", "squat_normal_2", "support_hold_bars", "sit_up_plate_1", "decline_sit_up_1", "l_sit_bars_1"))(
    "%s, a foot put up, sitting down, a squat, stepping down off the bars, sitting up, an L-Sit: no raise and no curl, nothing said",
    (_label, v) => {
      const got = [RAISE, CRUNCH].map((m) => runMovement(m, v.video));
      expect(got.map((r) => [r.count, told(r.reps)])).toEqual([[0, []], [0, []]]);
    },
  );
});

describe("the reverse crunch is the hips curling, never the legs alone", () => {
  it.each(named("decline_reverse_crunch_wrong", "decline_reverse_crunch_2"))("%s, the legs lifted and the hips left on the bench: none counts, and the member is told what to do", (_label, v) => {
    const run = runMovement(CRUNCH, v.video, REVERSE);
    expect(run.count).toBe(0);
    expect(new Set(told(run.reps))).toEqual(new Set([CURL]));
  });
});

describe("the knees bent in a straight-leg raise: Kd's own knee raises, done with it chosen", () => {
  const BENT_SIDE_ON = SETS.filter(([label]) => /^(knee_raise_bars|parallel_bar_knee_raise_2|parallel_bar_knee_raise_4)/.test(label));
  it.each(BENT_SIDE_ON)("%s: each raise counts and is marked, under both files", (_label, v) => {
    for (const id of STRAIGHT) {
      const run = runMovement(RAISE, v.video, readExercise(id, RAISE));
      expect([id, run.count, run.reps.map((r) => r.form.map((f) => [f.mistake, f.status]))]).toEqual([id, v.entry.reps, Array.from({ length: v.entry.reps ?? 0 }, () => [["knees_bend_too_much", "made"]])]);
    }
  });

  it("three in a row: the coach says it once, after the second", () => {
    const v = SETS.find(([label]) => label.startsWith("parallel_bar_knee_raise_2"))?.[1];
    if (v === undefined) throw new Error("parallel_bar_knee_raise_2");
    for (const id of STRAIGHT) {
      const file = readExercise(id, RAISE);
      expect(saidOf(runMovement(RAISE, v.video, file).reps, speaking(file, RAISE)).map((s) => s.words)).toEqual([LEGS]);
    }
  });
});

// ── Each rule, drawn on its own ───────────────────────────────────────────────────────────────────────────────────────
type Named = Partial<Record<MeasureName, number | null>>;
type Shape = (t: number) => Named;
const STEP = 1000 / 30;
interface Told {
  readonly verdict: string;
  readonly rule: string | null;
  readonly reason: string | null;
}
/** The reps the matcher gives as the body's readings go this way; a reading not named is not seen. */
function reps(movement: typeof RAISE, shape: Shape, until = 6000, step = STEP): Told[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: Told[] = [];
  const keep = (rep: ReturnType<MovementMatcher["next"]>["rep"]): void => {
    if (rep !== null) out.push({ verdict: rep.verdict, rule: rep.rule, reason: rep.reason });
  };
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => ({ x: 0.5, y: i === KP.left_hip || i === KP.right_hip ? 0.4 : 0.6, world: [0, 0, i === KP.left_hip ? 0.15 : i === KP.right_hip ? -0.15 : 0], raw: { x: 0.5, y: 0.6 } }));
  for (let n = 0; n * step <= until; n++) {
    const t = Math.round(n * step * 10) / 10;
    const given = shape(t);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, name === "hips apart" ? { flat: 0.2, world: 0.3, shown: 0.2, off: 0 } : reading(given[name] ?? null)]));
    const body: SteadyBody = { t, aspect: 9 / 16, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: false, readings, fresh: false };
    keep(m.next(body, measured).rep);
  }
  for (let last = m.finish(); last !== null; last = m.finish()) keep(last.rep);
  return out;
}
/** 0 until 1.5 s, 1 from 2.3 to 2.8, and 0 again by `backAt`. */
const wave = (t: number, backAt = 3600): number => (t < 1500 ? 0 : t < 2300 ? (t - 1500) / 800 : t < 2800 ? 1 : t < backAt ? 1 - (t - 2800) / (backAt - 2800) : 0);
const COUNTED: Told[] = [{ verdict: "counted", rule: null, reason: null }];
const otherBy = (rule: string): Told[] => [{ verdict: "other", rule, reason: null }];

interface Legs {
  /** Each thigh from hanging, degrees; the body's place and the hands' on the picture; the trunk's lean and the upper arms'. */
  readonly left: number | null;
  readonly right: number | null;
  readonly body: number;
  readonly hands: number;
  readonly trunk: number;
  readonly arms: number | null;
}
const HANG: Legs = { left: 8, right: 8, body: 0.7, hands: 0.5, trunk: 6, arms: 12 };
const TOP: Legs = { left: 110, right: 112, body: 0.72, hands: 0.52, trunk: 10, arms: 14 };
const mix = (a: number | null, b: number | null, k: number): number | null => (a === null || b === null ? (k < 0.5 ? a : b) : a + (b - a) * k);
const legsAt = (a: Legs, b: Legs, k: number): Named => {
  const [left, right] = [mix(a.left, b.left, k), mix(a.right, b.right, k)];
  const seen = [left, right].filter((x): x is number => x !== null);
  const place = a.body + (b.body - a.body) * k;
  return {
    "left thigh lean": left,
    "right thigh lean": right,
    "thighs lean": seen.length === 0 ? null : seen.reduce((x, y) => x + y, 0) / seen.length,
    "hips over the middle": place - 0.6,
    "shoulders up the picture": place,
    "hands up the picture": a.hands + (b.hands - a.hands) * k,
    "trunk lean": a.trunk + (b.trunk - a.trunk) * k,
    "upper arms lean": mix(a.arms, b.arms, k),
  };
};
const raise = (top: Partial<Legs> = {}, start: Partial<Legs> = {}, backAt = 3600): Shape => (t) => legsAt({ ...HANG, ...start }, { ...TOP, ...top }, wave(t, backAt));

describe("a leg raise drawn", () => {
  it("both legs seen, or the far one hidden; the legs level, or up at the chest; lowered over five seconds: one each, and told nothing", () => {
    const shapes = [raise(), raise({ right: null }, { right: null }), raise({ left: 88, right: 90 }), raise({ left: 165, right: 160 })];
    expect(shapes.map((s) => reps(RAISE, s))).toEqual(shapes.map(() => COUNTED));
    expect(reps(RAISE, raise({}, {}, 7800), 10_000)).toEqual(COUNTED);
  });

  it("ten with no pause between, never quite hanging, at 30 and at 12 pictures a second: ten", () => {
    const run: Shape = (t) => legsAt(t < 1500 ? HANG : { ...HANG, left: 27, right: 27 }, TOP, t < 1500 || t > 21_500 ? 0 : (1 - Math.cos((2 * Math.PI * (t - 1500)) / 2000)) / 2);
    expect([STEP, 1000 / 12].map((step) => reps(RAISE, run, 23_000, step).map((r) => r.verdict))).toEqual([Array(10).fill("counted"), Array(10).fill("counted")]);
  });

  // His own set lowered only so far: at a quarter of the way back a raise is over, and ten that never came so far were one long rep, none
  // counted (54q-i, found by drawing it: no video of Kd's shows it).
  it.each([32, 36, 40, 44])("ten never lowered past %d degrees from hanging, the knees to the hips or to the chest, 1.5, 2 and 4 s each: ten, and nothing said", (low) => {
    for (const top of [90, 110, 150]) for (const each of [1500, 2000, 4000]) {
      const run: Shape = (t) => legsAt(t < 1500 ? HANG : { ...HANG, left: low, right: low }, { ...TOP, left: top, right: top }, t < 1500 || t > 1500 + 10 * each ? 0 : (1 - Math.cos((2 * Math.PI * (t - 1500)) / each)) / 2);
      const got = reps(RAISE, run, 4000 + 10 * each);
      expect([top, each, got.filter((r) => r.verdict === "counted").length, told(got)]).toEqual([top, each, 10, []]);
    }
  });

  it("one raise whose legs dip on the way down, or are read half way down for under a tenth of a second at the top: one", () => {
    const dip = (from: number, until: number, to: number): Shape => (t) => (t >= from && t <= until ? legsAt(HANG, { ...TOP, left: to, right: to }, 1) : raise({}, {}, 4600)(t));
    for (const shape of [dip(2500, 2570, 30), dip(2450, 2530, 45), dip(3300, 3900, 62)]) expect(reps(RAISE, shape, 7000).filter((r) => r.verdict === "counted").length).toBe(1);
  });

  // Round one, H1: a second's stop ended the raise there, and the legs let down the rest of the way were a second one, or told to lift higher.
  it.each([1300, 2000])("one raise stopped for %d ms on the way down, three tenths to three quarters of the way still to go, and then let down: one, and nothing said", (ms) => {
    for (const top of [90, 130, 150]) for (const share of [0.3, 0.4, 0.48, 0.55, 0.65, 0.75]) {
      const way = (t: number): number => (t < 2800 ? wave(t) : t < 3400 ? 1 - ((1 - share) * (t - 2800)) / 600 : t < 3400 + ms ? share : t < 4000 + ms ? share * (1 - (t - 3400 - ms) / 600) : 0);
      const got = reps(RAISE, (t) => legsAt(HANG, { ...TOP, left: top, right: top }, way(t)), 6000 + ms);
      expect([top, share, got.filter((r) => r.verdict === "counted").length, told(got)]).toEqual([top, share, 1, []]);
    }
  });

  it.each([
    [78, "counted", null],
    [72, "short", HIGHER],
    [63, "short", HIGHER],
  ] as const)("stopped with the thighs %d degrees from hanging: %s", (at, verdict, reason) => {
    expect(reps(RAISE, raise({ left: at, right: at })).map((r) => [r.verdict, r.reason])).toEqual([[verdict, reason]]);
  });

  it.each<readonly [string, Partial<Legs>, Partial<Legs>]>([
    ["body does not sink", { body: 0.62 }, { body: 0.58 }],
    ["shoulders do not rise", { body: 0.97 }, { body: 1.03 }],
    ["hands stay where they hold", { hands: 0.97 }, { hands: 1.03 }],
    ["hands stay where they hold", { hands: 0.03 }, { hands: -0.03 }],
    ["trunk stays up", { trunk: 47 }, { trunk: 53 }],
  ])("%s, %#: counted just inside its line, another movement just outside, with no word", (rule, inside, outside) => {
    expect([reps(RAISE, raise(inside)), reps(RAISE, raise(outside))]).toEqual([COUNTED, otherBy(rule)]);
  });

  it.each(["left", "right"] as const)("the %s foot put up on a step, the other leg standing: never counted and told nothing, both seen or the standing one seen only on the way down", (up) => {
    const down = up === "left" ? "right" : "left";
    const step = raise({ [down]: 8 });
    const hiddenUntil =
      (from: number): Shape =>
      (t) => {
        const now = step(t);
        const lifted = now[`${up} thigh lean`] ?? null;
        return t < from ? { ...now, [`${down} thigh lean`]: null, "thighs lean": lifted } : now;
      };
    for (const shape of [step, hiddenUntil(2500), hiddenUntil(2900)]) {
      const got = reps(RAISE, shape);
      expect([got.filter((r) => r.verdict === "counted"), told(got)]).toEqual([[], []]);
    }
    // Seen first on the way down, it is this rule that tells it.
    expect(reps(RAISE, hiddenUntil(2900))).toEqual(otherBy(`${down} leg comes too`));
  });

  // The camera reads one leg alone then, as it does a raise whose far leg is hidden, and nothing tells the two apart (spec §12.5, the limits).
  it("a known limit: a foot put up on a step with the standing leg never seen at all counts one", () => {
    expect(reps(RAISE, raise({ left: null }, { left: null }))).toEqual(COUNTED);
  });

  it("one leg thrown to hanging by the camera for a picture or two: still a raise", () => {
    const thrown: Shape = (t) => (t >= 2500 && t <= 2600 ? { ...raise()(t), "left thigh lean": 10 } : raise()(t));
    expect(reps(RAISE, thrown)).toEqual(COUNTED);
  });

  it.each<readonly [string, Partial<Legs>, Partial<Legs>]>([
    ["the legs held in front", { left: 33, right: 33 }, { left: 37, right: 37 }],
    ["one leg up already", { left: 20, right: 43 }, { left: 20, right: 47 }],
    ["lying back or bent over", { trunk: 33 }, { trunk: 37 }],
    ["hanging from a bar overhead", { arms: 57 }, { arms: 63 }],
  ])("%s: a raise begins just inside the line, and never just outside", (_what, inside, outside) => {
    const end = { left: 130, right: 130 };
    expect([reps(RAISE, raise(end, inside)), reps(RAISE, raise(end, outside))]).toEqual([COUNTED, []]);
  });
});

describe("a reverse crunch drawn", () => {
  interface Lying {
    readonly hips: number;
    readonly trunk: number;
    readonly thighs: number;
    readonly arms: number | null;
  }
  const DOWN: Lying = { hips: 110, trunk: 67, thighs: 138, arms: 156 };
  const UP: Lying = { hips: 45, trunk: 97, thighs: 125, arms: 150 };
  const at = (a: Lying, b: Lying, k: number): Named => ({ "both hips": a.hips + (b.hips - a.hips) * k, "trunk lean": a.trunk + (b.trunk - a.trunk) * k, "thighs lean": a.thighs + (b.thighs - a.thighs) * k, "upper arms lean": mix(a.arms, b.arms, k) });
  const curl = (up: Partial<Lying> = {}, down: Partial<Lying> = {}, backAt = 3600): Shape => (t) => at({ ...DOWN, ...down }, { ...UP, ...up }, wave(t, backAt));

  it("the knees bent all through, or the legs let out straight; on a shallow bench and a steep one; lowered over five seconds: one each, nothing said", () => {
    const shapes = [curl(), curl({}, { hips: 155, thighs: 88 }), curl({ trunk: 95 }, { trunk: 80 }), curl({ trunk: 70 }, { trunk: 48 })];
    expect(shapes.map((s) => reps(CRUNCH, s))).toEqual(shapes.map(() => COUNTED));
    expect(reps(CRUNCH, curl({}, {}, 7800), 10_000)).toEqual(COUNTED);
  });

  it.each([
    [15, "counted", null],
    [11, "short", CURL],
    [0, "short", CURL],
  ] as const)("the hips curled until the trunk tips %d degrees: %s", (tip, verdict, reason) => {
    expect(reps(CRUNCH, curl({ trunk: 67 + tip })).map((r) => [r.verdict, r.reason])).toEqual([[verdict, reason]]);
  });

  it("ten after a first rest with the legs out long, the hips never opened so far again: ten, and nothing said", () => {
    const run: Shape = (t) => at(t < 1500 ? { ...DOWN, hips: 150 } : DOWN, UP, t < 1500 || t > 21_500 ? 0 : (1 - Math.cos((2 * Math.PI * (t - 1500)) / 2000)) / 2);
    const got = reps(CRUNCH, run, 24_000);
    expect([got.filter((r) => r.verdict === "counted").length, told(got)]).toEqual([10, []]);
  });

  it.each([1300, 2000])("one curl stopped for %d ms on the way down and then let down: one, and nothing said", (ms) => {
    for (const hips of [110, 150]) for (const share of [0.3, 0.4, 0.48, 0.55, 0.65]) {
      const way = (t: number): number => (t < 2800 ? wave(t) : t < 3400 ? 1 - ((1 - share) * (t - 2800)) / 600 : t < 3400 + ms ? share : t < 4000 + ms ? share * (1 - (t - 3400 - ms) / 600) : 0);
      const got = reps(CRUNCH, (t) => at({ ...DOWN, hips }, UP, way(t)), 6000 + ms);
      expect([hips, share, got.filter((r) => r.verdict === "counted").length, told(got)]).toEqual([hips, share, 1, []]);
    }
  });

  it("the head end coming up, as in a sit-up: another movement, and told nothing", () => {
    expect([reps(CRUNCH, curl({ trunk: 55 })).map((r) => r.reason), reps(CRUNCH, curl({ trunk: 49 }))]).toEqual([[CURL], otherBy("shoulders stay down")]);
  });

  it.each<readonly [string, Partial<Lying>, Partial<Lying>]>([
    ["the hips bent", { hips: 82 }, { hips: 78 }],
    ["sat up", { trunk: 47 }, { trunk: 43 }],
    ["the hips up already", { trunk: 82 }, { trunk: 86 }],
    ["the legs hanging to the floor", { thighs: 58 }, { thighs: 52 }],
    ["the hands by the sides", { arms: 102 }, { arms: 98 }],
  ])("%s: a curl begins just inside the line, and never just outside", (_what, inside, outside) => {
    const end = { hips: 30, trunk: 120 };
    expect([reps(CRUNCH, curl(end, inside)), reps(CRUNCH, curl(end, outside))]).toEqual([COUNTED, []]);
  });
});

describe("what a movement file may say since this job", () => {
  const withRule = (rule: unknown): boolean => {
    try {
      parseMovement({ ...RAISE, rules: [...RAISE.rules, rule] });
      return true;
    } catch {
      return false;
    }
  };
  const source = { from: "drawn", standard: undefined };
  it("how far a measure moved may be read at the furthest the rep reached, and how long a position was held over the whole rep; neither anywhere else new", () => {
    const moved = { name: "drawn one", role: "count", at: "reached", read: { kind: "moved", measures: ["trunk lean"] }, atLeast: 10, seen: "always", short: HIGHER, unseen: "Keep your whole body in view.", from: source.from };
    const held = { name: "drawn two", role: "match", at: "rep", read: { kind: "held", position: [{ read: { kind: "value", measures: ["trunk lean"] }, atMost: 10 }] }, atMost: 1, seen: "when-seen", from: source.from };
    expect([withRule(moved), withRule({ ...moved, read: { kind: "change", measures: ["trunk lean"] } }), withRule(held), withRule({ ...held, at: "bottom" })]).toEqual([true, false, true, false]);
  });
});

describe("each exercise's camera file", () => {
  it("holds every mistake its research file lists, and which the camera checks or counts", () => {
    expect([...RAISES, REVERSE].map((f) => [f.id, f.mistakes.length, f.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)])).toEqual([
      ["captains_chair_knee_raise", 5, []],
      ["captains_chair_oblique_knee_raise", 13, ["legs_not_high_enough"]],
      ["parallel_bar_knee_raise", 9, ["legs_not_high_enough"]],
      ["captains_chair_straight_leg_raise", 7, ["knees_bend_too_much"]],
      ["parallel_bar_leg_raise", 10, ["knees_bend_too_much", "legs_not_high_enough"]],
      ["decline_bench_reverse_crunch", 14, ["legs_only_no_curl"]],
    ]);
    const bends = RAISES.flatMap((f) => checkedOf(f).map((m) => JSON.stringify([m.read, m.at, m.view, m.against, m.atMost, m.coach])));
    expect([bends.length, new Set(bends).size]).toEqual([2, 1]);
    expect(bends[0]).toContain(LEGS);
  });
});
