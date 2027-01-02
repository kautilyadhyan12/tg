import type { Movement, MovementFrame } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { lockAgrees, type Video } from "../scripts/bodyCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { proofVideos, readMovement, withLeadIn, type ProofVideo } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { CameraSet, MovementMatcher, REPEAT_LIMITS, RepeatedMovement, type MatchState, type MeasureName, type MeasuredBody, type Reading, type RepResult, type SteadyBody, type SteadyPoint } from "../src/index.js";

// Three movements in a row that are not the exercise (ROADMAP 53n; Kd, 2026-12-22): seen on real people's kept videos, run whole as
// the camera runs them.
//
// THE WORST THING THIS COULD DO TO A REAL PERSON: tell somebody who is doing the exercise properly how to do it, over their reps.
// That comes first, on every kept set of every movement.

interface Seen {
  readonly count: number;
  /** When it was first said that three others were made, s of the video; null for never. */
  readonly at: number | null;
}
const secondsIn = (t: number, frames: readonly MovementFrame[]): number => Math.round((t - (frames[0]?.t ?? 0)) / 100) / 10 - 1;
/** The set whole as the camera runs it, its first picture held a second before it: somebody who stands still first. */
const cameraSeen = (movement: Movement, video: Video): Seen => played(movement, withLeadIn(video).frames);
/** These pictures, and no others, as the camera runs them. */
function played(movement: Movement, frames: readonly MovementFrame[]): Seen {
  const set = new CameraSet({ movement, exercise: null });
  let count = 0;
  let at: number | null = null;
  for (const f of frames) {
    const { match, others } = set.next(f);
    count = match?.count ?? count;
    if (others !== null) at ??= secondsIn(f.t, frames);
  }
  return { count: set.finish().match?.count ?? count, at };
}
/** The same, the body read once for a video whatever movement is chosen (`runMovement`'s way); whole where the lock, told that the set
 *  has counted, would follow another body. */
function seen(movement: Movement, video: Video): Seen {
  const lead = withLeadIn(video);
  const { steady, measured } = runOf(lead);
  const matcher = new MovementMatcher(movement);
  const rule = new RepeatedMovement();
  let count = 0;
  let at: number | null = null;
  for (let i = 0; i < steady.length; i++) {
    const body = steady[i];
    const m = measured[i];
    if (body === undefined || m === undefined) continue;
    const frame = matcher.next(body, m);
    const others = rule.next(body, m, frame);
    if (count === 0 && frame.count > 0 && !lockAgrees(lead.frames, i)) return cameraSeen(movement, video);
    count = frame.count;
    if (others !== null) at ??= secondsIn(m.t, lead.frames);
  }
  return { count: matcher.finish()?.count ?? count, at };
}
const movements = new Map<string, Movement>();
const movementOf = (name: string): Movement => movements.get(name) ?? movements.set(name, readMovement(name)).get(name) ?? readMovement(name);

const HOLDS = ["l-sit", "support-hold"];
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => v.movement !== null && !HOLDS.includes(v.movement)));
const movementShown = (v: ProofVideo): string => v.entry.movement ?? "";
const NAMES = [...new Set(VIDEOS.map(movementShown))].sort();

describe("the worst thing: nobody doing the exercise properly is told how to do it", () => {
  const PROPER = VIDEOS.filter((v) => (v.entry.reps ?? 0) > 0);

  it("every kept set counted by eye, of every movement, as filmed: never, but where the camera counts none of its reps", () => {
    expect(PROPER.length).toBeGreaterThan(190);
    const told = PROPER.flatMap((v) => {
      const { count, at } = seen(movementOf(movementShown(v)), v.video);
      return at === null ? [] : [`${v.video.label}: ${String(count)} of ${String(v.entry.reps)}`];
    });
    // Known open, written on its video: a phone at his feet.
    expect(told).toEqual(["barbell_bench_press_reference: 0 of 4"]);
  }, 180_000);

  // The review's H1: walked back from the phone and begun at once, or the phone knocked in the middle of a set, the camera waits for the
  // person to stand still, and their own proper reps are no reps to it.
  const LONG = PROPER.filter((v) => (v.entry.reps ?? 0) >= 3);
  /** Fifteen pictures a second, about what a phone reads. */
  const half = (v: ProofVideo): MovementFrame[] => v.video.frames.filter((_, i) => i % 2 === 0);
  const NONE_COUNTED = /: 0 of \d+$/;

  it("begun at once, never standing still first, by three reps or more: never, but in sets the camera never sees in their start position", () => {
    const told = LONG.flatMap((v) => {
      const { count, at } = played(movementOf(movementShown(v)), half(v));
      return at === null ? [] : [`${v.video.label}: ${String(count)} of ${String(v.entry.reps)}`];
    });
    // A phone at his feet; and a man already in his split stance, whom the camera never sees stand.
    expect(told).toEqual(["barbell_bench_press_reference: 0 of 4", "fresh_split_squat_smith_2: 0 of 3"]);
  }, 120_000);

  it("the phone knocked in the middle of a set, the reps going on: never", () => {
    const told = LONG.flatMap((v) => {
      const frames = half(v);
      const [first, second] = frames;
      const last = frames[frames.length - 1];
      if (first === undefined || second === undefined || last === undefined) return [];
      const step = second.t - first.t;
      const n = Math.round(1000 / step);
      const stood = Array.from({ length: n }, (_, k) => ({ ...first, t: first.t - (n - k) * step }));
      const join = last.t + step;
      const again = frames.map((f) => ({ ...f, t: f.t - first.t + join }));
      const knocked = [...stood, ...frames, ...again].map((f): MovementFrame => ({ ...f, spin: f.t >= join - 200 && f.t < join + 200 ? [0.1, 0.1, 0.1] : [0, 0, 0] }));
      const { count, at } = played(movementOf(movementShown(v)), knocked);
      return at === null ? [] : [`${v.video.label}: ${String(count)} of ${String(2 * (v.entry.reps ?? 0))}`];
    });
    expect(told.filter((t) => !NONE_COUNTED.test(t))).toEqual([]);
    expect(told).toEqual(["barbell_bench_press_reference: 0 of 8"]);
  }, 180_000);

  it("Kd's own videos whole: turning between his sets, walking to his place and back to the phone", () => {
    for (const name of ["floor_phone_test", "usual_v04", "usual_v11"]) {
      const entry = MOVEMENT_VIDEOS.find((v) => v.file === `movement-points/${name}`);
      if (entry?.cut === undefined) throw new Error(name);
      const { file, movement, person, view, seen: shows } = entry;
      const [v] = proofVideos([{ file, movement, person, view, reps: null, sets: false, seen: shows }]);
      if (v === undefined) throw new Error(name);
      const { count, at } = cameraSeen(movementOf("squat"), v.video);
      expect([name, count >= 3, at]).toEqual([name, true, null]);
    }
  }, 60_000);
});

describe("another movement three times in a row, whichever exercise is chosen", () => {
  /** Too small to be told from somebody standing: a calf raise lifts the body 7 to 13 cm. */
  const SMALL = "calf-raise";
  const OTHERS = VIDEOS.filter((v) => (v.entry.reps ?? 0) >= 3 && movementShown(v) !== SMALL);
  /** Never seen, whichever other movement is chosen, so the coach stays silent: by name since 54o-i and 54u came together, as six in 112
   *  sets lost in a rate hid what the others did (all 3,474 pairs measured 2026-12-29: 344 missed, 186 of them these six's). The straight-leg raiser on the captain's chair
   *  (54q-i): her hips alone bend (111 degrees), her knees 21 of the 35 that would be a second part, and no one part is ever a movement. */
  const NEVER = ["burpee_bar_facing_1 2.95-15.2 s", "burpee_bar_facing_2 1.9-10.15 s", "floor_press_kettlebell_1", "fly_machine_5", "row_plate_3", "row_plate_4 0-16.2 s", "straight_leg_raise_chair"];

  it("each kept set of three reps or more, under three other movements, every movement chosen in turn: seen in 90 of 100, but the seven written, never seen", () => {
    let n = 0;
    const chosen = new Set<string>();
    const missed: string[] = [];
    const never: string[] = [];
    OTHERS.forEach((v, i) => {
      const names = NAMES.filter((m) => m !== movementShown(v) && m !== "squat-jack");
      const unseen = [0, 8, 16].flatMap((k) => {
        const name = names[(i + k) % names.length] ?? "squat";
        chosen.add(name);
        return seen(movementOf(name), v.video).at === null ? [`${v.video.label} under ${name}`] : [];
      });
      // Never is under no other movement at all: which three it is tried under moves with every movement and video added (54q-ii).
      if (unseen.length === 3 && names.every((name) => seen(movementOf(name), v.video).at === null)) never.push(v.video.label);
      if (NEVER.includes(v.video.label)) return;
      n += 3;
      missed.push(...unseen);
    });
    expect(chosen.size).toBeGreaterThanOrEqual(NAMES.length - 1);
    expect(never.sort()).toEqual(NEVER);
    expect(missed.length / n, missed.join("\n")).toBeLessThanOrEqual(0.1);
  }, 180_000);
});

describe("read once, as above, or whole by the camera's own set: the same", () => {
  it.each([
    ["squat", "curl_seated_dumbbell_1"],
    ["curl", "thruster_barbell_1"],
    ["bench-press", "fresh_push_press_kettlebell"],
    ["squat", "floor_phone_test"],
  ])("%s chosen, %s", (name, file) => {
    const v = VIDEOS.find((x) => x.entry.file === `movement-points/${file}`);
    if (v === undefined) throw new Error(file);
    expect(seen(movementOf(name), v.video)).toEqual(cameraSeen(movementOf(name), v.video));
  });
});

describe("the rule itself, on drawn readings", () => {
  const STEP = 100;
  type Draw = Partial<Record<MeasureName, (t: number) => number | null>>;
  /** So many ms of a body whose parts read so; `x`: its hips across the picture, metres; `counted`: reps the matcher judged. */
  function run(ms: number, parts: Draw, over: { x?: (t: number) => number; size?: (t: number) => number; judged?: RepResult[]; fresh?: number; state?: (t: number) => MatchState; unjudged?: (t: number) => boolean } = {}): number | null {
    const rule = new RepeatedMovement();
    let others: number | null = null;
    for (let t = 0; t <= ms; t += STEP) {
      const size = over.size?.(t) ?? 0.4;
      const hip: SteadyPoint = { x: (over.x?.(t) ?? 0) * size, y: 0.5, world: [0, 0, 0], raw: { x: 0, y: 0 } };
      const steady: SteadyBody = { t, aspect: 1, down: null, size, points: Array.from({ length: 33 }, () => hip), refused: Array.from({ length: 33 }, () => null), fresh: t === over.fresh };
      const readings = new Map<MeasureName, Reading>();
      for (const [name, draw] of Object.entries(parts) as [MeasureName, (t: number) => number | null][]) readings.set(name, { flat: draw(t), world: null, shown: 1, off: 0 });
      const measured: MeasuredBody = { t, leg: 0.8, trunk: 0.5, onFloor: true, readings, fresh: t === over.fresh };
      const judged = over.judged?.find((r) => r.end + 400 === t) ?? null;
      others = rule.next(steady, measured, { state: over.state?.(t) ?? "ready", rep: judged, unjudged: over.unjudged?.(t) ?? false });
    }
    return others;
  }
  /** Out and back in `long` ms each time, `far` at its furthest, `rest` ms between, `times` times, from `from`. */
  const swings = (far: number | readonly number[], long = 1_000, rest = 500, times = 3, from = 500) => (t: number): number => {
    const k = Math.floor((t - from) / (long + rest));
    const into = t - from - k * (long + rest);
    if (t < from || k >= times || into >= long) return 0;
    return ((typeof far === "number" ? far : (far[k] ?? 0)) * (1 - Math.cos((2 * Math.PI * into) / long))) / 2;
  };
  const arm = (d: (t: number) => number | null): Draw => ({ "left forearm lean": d, "left elbow": d });
  const rep = (start: number, end: number, verdict: RepResult["verdict"]): RepResult => ({ start, end, verdict, rule: null, reason: null, readings: {}, standing: {}, form: [], turn: null, side: null, bottom: null, drive: { stood: 0, arm: null, place: 0, furthestSeen: true, cameBack: true, before: [], other: null } });
  const THREE = 4_900;

  it("three alike, one after the other, in one place: since the first began", () => {
    const since = run(THREE, arm(swings(90)));
    expect(since).toBeGreaterThanOrEqual(400);
    expect(since).toBeLessThanOrEqual(800);
  });
  it.each<[string, () => number | null]>([
    ["two", () => run(3_400, arm(swings(90, 1_000, 500, 2)))],
    ["a part of the way each time", () => run(THREE, arm(swings(30)))],
    ["one part alone, as the model guesses at a hidden one", () => run(THREE, { "left forearm lean": swings(90) })],
    ["twitches of 0.3 s", () => run(3_000, arm(swings(90, 300, 300)))],
    ["the third more than twice as far", () => run(THREE, arm(swings([50, 60, 150])))],
    ["5 s between them", () => run(17_000, arm(swings(90, 1_000, 5_000)))],
    ["walking across the picture, a step each time", () => run(THREE, arm(swings(90)), { x: (t) => t / 3_000 })],
    ["walking towards the phone", () => run(THREE, arm(swings(90)), { size: (t) => 0.3 + t / 15_000 })],
    ["another person found after the second", () => run(THREE, arm(swings(90)), { fresh: 3_400 })],
    ["stopped, 4 s and more ago", () => run(THREE + 4_500, arm(swings(90)))],
    ["not read for over a second in the middle", () => run(5_900, arm((t) => (t > 1_900 && t < 3_100 ? null : swings(90, 1_000, 500, 3)(t))))],
  ])("%s: nothing", (_, read) => {
    expect(read()).toBeNull();
  });
  it.each(["counted", "short", "unseen", "refused"] as const)("a rep of the exercise among them, %s: the three begin again after it; another movement's rep is none", (verdict) => {
    const judged = [rep(2_100, 2_900, verdict)];
    expect(run(THREE, arm(swings(90)), { judged })).toBeNull();
    expect(run(THREE + 3_000, arm(swings(90, 1_000, 500, 5)), { judged })).toBeGreaterThanOrEqual(2_900);
    expect(run(THREE, arm(swings(90)), { judged: [rep(2_100, 2_900, "other")] })).not.toBeNull();
  });
  it("in a rep nothing is said of the three before it, and it is once the rep is over", () => {
    expect(run(THREE, arm(swings(90)), { state: () => "rep" })).toBeNull();
    expect(run(THREE + 100, arm(swings(90)), { state: (t) => (t <= THREE ? "rep" : "ready") })).not.toBeNull();
  });
  it("not yet seen standing still: a movement that may have been the exercise's is not one of them, even once they have stood still; any other is", () => {
    // Back in the start position after the second.
    const after = (t: number): boolean => t === 3_100;
    expect(run(THREE, arm(swings(90)), { state: () => "waiting", unjudged: after })).toBeNull();
    expect(run(THREE + 600, arm(swings(90)), { state: (t) => (t < THREE ? "waiting" : "ready"), unjudged: after })).toBeNull();
    expect(run(THREE, arm(swings(90)), { state: () => "waiting" })).not.toBeNull();
  });
  it("the numbers are the ones measured", () => {
    expect(REPEAT_LIMITS).toEqual({ times: 3, shortest: 500, together: 2, alikeSize: 2, alikeTime: 2.5, pause: 4000, back: 0.75, unread: 1000, travel: 0.3, nearer: 0.15 });
  });
});
