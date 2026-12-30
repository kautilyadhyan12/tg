import type { MovementFrame } from "@app/shared";
import { describe, expect, it } from "vitest";
import { proofVideos, withLeadIn, type ProofVideo } from "../../../packages/movement/scripts/movementCheck";
import { MOVEMENT_VIDEOS } from "../../../packages/movement/scripts/movementVideos";
import { furtherBack, middleOf, placed } from "../../../packages/movement/test/helpers/people";
import { CAMERA_EXERCISES, type CameraExercise } from "../src/camera/cameraExercises";
import { LiveSet, LOST_WORDS, TURN_BACK_WORDS, type LiveView } from "../src/camera/liveSet";
import { PhoneWay, type Way } from "../src/camera/phoneWay";
import type { PoseEvent } from "../src/camera/poseFrame";

// The camera screen turned with the phone (ROADMAP Stage 5 53q-i). The worst thing it could do to a person: their proper
// reps are not counted once the phone lies on its side. So first, real people's sets as the camera sees them both ways: the
// same camera, a quarter turn round, whose picture is as many pixels, wide where it was tall. A set counts the same both
// ways, and a phone turned in the middle of one keeps its count and goes on counting.

const EARTH = 9.81;
const LATER = 2;
const STILL_SPIN = [0.00002, -0.00001, 0.00001];
/** A hand's turning between two answers, back and forth, as cameraLive.test.ts has it. */
const handSpin = (k: number): number[] => [k % 2 === 0 ? 0.02 : -0.02, 0.005, 0];

/** The same moment with the phone a quarter turn round: the camera's picture as many pixels, its long side the other way, the
 *  person at the same place from its middle and at the same size in pixels. */
const quarter = (f: MovementFrame): MovementFrame => ({
  ...f,
  aspect: 1 / f.aspect,
  people: f.people.map((p) => ({
    ...p,
    points: p.points.map(([x, y, z, vis, pr]) => [(x - 0.5) * f.aspect + 0.5, (y - 0.5) / f.aspect + 0.5, z * f.aspect, vis, pr] as [number, number, number, number, number]),
  })),
});

/** A frame as the phone's camera module sends it, held upright (`turn` 0), or on its side with its top to the left (90) or to
 *  the right (270): gravity read in the phone's own axes, as Android reads it, whichever way the phone is held. */
function eventOf(f: MovementFrame, turn: 0 | 90 | 270, spin?: readonly number[], clock = 1_234_567): PoseEvent {
  const [dx, dy, dz] = f.down ?? [0, 1, 0];
  const [sx, sy] = [dx * EARTH, dy * EARTH];
  const [gx, gy] = turn === 0 ? [sx, sy] : turn === 90 ? [sy, 0 - sx] : [0 - sy, sx];
  return {
    t: clock + f.t,
    width: 480 * f.aspect,
    height: 480,
    gravity: [gx, gy, 0 - dz * EARTH],
    turn,
    ...(spin === undefined ? {} : { spin }),
    people: f.people.map((p) => ({ points: p.points.flat(), world: p.world === null ? [] : p.world.flat() })),
  };
}

const exercise = (key: string): CameraExercise => {
  const e = CAMERA_EXERCISES.find((x) => x.key === key);
  if (e === undefined) throw new Error(key);
  return e;
};

/** Each exercise on a real person's set: on their feet, on the floor, on a bench, filmed tall and filmed wide. */
const SETS: readonly (readonly [key: string, file: string])[] = [
  ["squat", "prisoner_squat_1"],
  ["goblet", "goblet_squat_kettlebell"],
  ["squat-jump", "squat_jump_1"],
  ["lunge", "lunge_forward_kettlebell"],
  ["sit-up", "sit_up_plate_1"],
  ["hip-thrust", "hip_thrust_dumbbell"],
  ["plate-front-raise", "front_raise_plate_2"],
  ["plate-overhead-press", "overhead_press_plate_3"],
];
const HOLD = "l_sit_bars_1";
const VIDEOS: ProofVideo[] = proofVideos(MOVEMENT_VIDEOS.filter((e) => [...SETS.map(([, file]) => file), HOLD].some((file) => e.file === `movement-points/${file}`)));
const video = (file: string): ProofVideo => {
  const v = VIDEOS.find((x) => x.entry.file === `movement-points/${file}`);
  if (v === undefined) throw new Error(file);
  return v;
};

/** The person's frames, seen from further back where a quarter turn would cut them off (a standing body fills a tall picture,
 *  and a wide one is not as high): nobody is measured by points that are not on the picture. */
function fitting(v: ProofVideo): readonly MovementFrame[] {
  const whole = (frames: readonly MovementFrame[]): boolean =>
    frames.every((f) => [f, quarter(f)].every((g) => g.people.every((p) => [11, 12, 23, 24, 25, 26, 27, 28].every((k) => { const [x = -1, y = -1, , vis = 0] = p.points[k] ?? []; return vis < 0.5 || (x > 0 && x < 1 && y > 0 && y < 1); }))));
  const own = withLeadIn(v.video).frames;
  if (whole(own)) return own;
  return withLeadIn(furtherBack(v.video)).frames;
}

const play = (e: CameraExercise, events: readonly PoseEvent[]): LiveView[] => {
  const set = new LiveSet(e.counts, e.camera, LATER);
  return events.map((x) => set.next(x));
};

/** What a person is told and counted, answer by answer. */
const told = (views: readonly LiveView[]) => views.map((w) => [w.stage, w.reps, w.line?.words ?? null, w.say?.words ?? null, w.back]);
const countOf = (views: readonly LiveView[]): number => views[views.length - 1]?.reps ?? 0;

describe("the worst thing first: the same set counts the same with the phone upright and on its side", () => {
  it.each(SETS)("%s, %s: every rep of the set, at the same moment, with the same words, the phone's top to the left or to the right", (key, file) => {
    const e = exercise(key);
    const v = video(file);
    const frames = fitting(v);
    const upright = play(e, frames.map((f) => eventOf(f, 0)));
    expect(countOf(upright)).toBe(v.entry.reps);
    for (const turn of [90, 270] as const) expect(told(play(e, frames.map((f) => eventOf(quarter(f), turn))))).toEqual(told(upright));
  });
});

describe("the phone turned in the middle of a set", () => {
  /** The set to its first counted rep; the phone taken up and turned onto its side in 0.8 s, the camera set up again for it
   *  (`gap` ms with no picture) and stood 3 s; then the rest of the set, the picture a quarter turn round. `paused`: turned while
   *  the set was paused, so that the camera saw nothing of it move. `others`: whoever the camera sees from the first picture after the turn on, given the member's own. */
  function turned(key: string, file: string, { gap = 0, paused = false, back = false, others = (f) => f }: { gap?: number; paused?: boolean; back?: boolean; others?: (rest: readonly MovementFrame[]) => readonly MovementFrame[] } = {}) {
    const e = exercise(key);
    const v = video(file);
    const own = fitting(v);
    const frames = back ? own.map(quarter) : own;
    const [before, after]: [0 | 90, 0 | 90] = back ? [90, 0] : [0, 90];
    const plain = play(e, frames.map((f) => eventOf(f, before)));
    const first = plain.findIndex((w) => w.reps === 1);
    const at = frames[first];
    if (at === undefined) throw new Error("no first rep");
    const step = (frames[1]?.t ?? 0) - (frames[0]?.t ?? 0);
    const hand = paused ? 0 : Math.round(800 / step);
    const stood = Math.round(3000 / step);
    const later = (f: MovementFrame, ms: number): MovementFrame => ({ ...f, t: f.t + ms });
    const wait = (hand + stood) * step + gap;
    const events = [
      ...frames.slice(0, first + 1).map((f) => eventOf(f, before, STILL_SPIN)),
      ...Array.from({ length: hand }, (_, n) => eventOf(later(at, (n + 1) * step), before, handSpin(n))),
      ...others([...Array.from({ length: stood }, (_, n) => quarter(later(at, gap + (hand + n + 1) * step))), ...frames.slice(first + 1).map((f) => quarter(later(f, wait)))]).map((f) => eventOf(f, after, STILL_SPIN)),
    ];
    const views = play(e, events);
    return { views, plain, reps: v.entry.reps };
  }

  it.each([
    ["the camera set up again at once", { gap: 0 }],
    ["the camera a second and a half in coming back", { gap: 1500 }],
    ["turned while the set was paused, so that the camera saw nothing of it move", { gap: 10_000, paused: true }],
    ["laid on its side at the start and stood upright in the set", { gap: 1500, back: true }],
  ] as const)("%s: the count is kept and every rep after it counts; nobody is told the camera cannot see them", (_, how) => {
    for (const [key, file] of [["squat", "prisoner_squat_1"], ["hip-thrust", "hip_thrust_dumbbell"], ["sit-up", "sit_up_plate_1"]] as const) {
      const { views, plain, reps } = turned(key, file, how);
      const counts = views.map((w) => w.reps);
      expect(counts.every((c, k) => k === 0 || c >= (counts[k - 1] ?? 0)), key).toBe(true);
      expect(countOf(plain), key).toBe(reps);
      expect(countOf(views), key).toBe(reps);
      expect(views.some((w) => w.line?.words === LOST_WORDS || w.line?.words === TURN_BACK_WORDS), key).toBe(false);
    }
  });

  it("a hold's time is kept and goes on: the L-sit on bars, the phone turned while the set is paused", () => {
    const e = exercise("l-sit");
    const frames = fitting(video(HOLD));
    const half = Math.floor(frames.length / 2);
    const plain = play(e, frames.map((f) => eventOf(f, 0, STILL_SPIN)));
    const views = play(e, frames.map((f, k) => (k < half ? eventOf(f, 0, STILL_SPIN) : eventOf(quarter({ ...f, t: f.t + 5000 }), 90, STILL_SPIN))));
    const before = views[half - 1]?.heldMs ?? 0;
    expect(before).toBeGreaterThan(1000);
    expect(views.slice(half).every((w) => w.heldMs >= before)).toBe(true);
    // All of it but the second or two the camera takes to read them again.
    expect(views[views.length - 1]?.heldMs ?? 0).toBeGreaterThan((plain[plain.length - 1]?.heldMs ?? 0) - 2000);
    expect(views[views.length - 1]?.heldMs ?? 0).toBeGreaterThan(before + 1000);
  });

  // He is the first person seen after the turn, before she is back in her place: a set that had forgotten her place would take him.
  it.each([1, 1.1, 1.3])("a stranger beside the member never takes the set after a turn: the first one seen, %s m from her place, her size, squatting, he counts nothing", (metres) => {
    const beside = (rest: readonly MovementFrame[]): MovementFrame[] => {
      const own = middleOf(rest);
      const aspect = rest[0]?.aspect ?? 1;
      const side = own.middle[0] / aspect < 0.5 ? 1 : -1;
      return placed(rest, aspect, [own.middle[0] + side * metres * own.size, own.middle[1]], own.size);
    };
    const { views, plain } = turned("squat", "prisoner_squat_1", { gap: 1500, others: beside });
    expect(countOf(plain)).toBe(3);
    expect(countOf(views)).toBe(1);
  });
});

// The set, the rule for a turn and the camera's own restarts, on one clock (round one, H1): while the camera starts again there are no
// answers to say that the phone moves, and a turn made then was missed: the screen stayed the wrong way round and no rep after it counted.
describe("the phone turned while the camera is starting again", () => {
  const TILT = 120;
  /** The way the phone truly is, in the camera's picture turned for the way the app is shown: with the two apart, the person lies across it. */
  function seen(f: MovementFrame, onSide: boolean, shown: Way, spin: readonly number[]): PoseEvent {
    const picture = onSide ? quarter(f) : f;
    if (onSide === (shown !== "upright")) return eventOf(picture, onSide ? 90 : 0, spin);
    const across: MovementFrame = {
      ...picture,
      aspect: 1 / picture.aspect,
      people: picture.people.map((p) => ({ ...p, points: p.points.map(([x, y, z, v, pr]) => (onSide ? [y, 1 - x, z * picture.aspect, v, pr] : [1 - y, x, z * picture.aspect, v, pr])) })),
    };
    return { ...eventOf(across, 0, spin), gravity: gravityOf(onSide), turn: shown === "upright" ? 0 : 90 };
  }
  const gravityOf = (onSide: boolean): number[] => (onSide ? [EARTH, 0, 0] : [0, EARTH, 0]);

  interface Held {
    readonly onSide: boolean;
    readonly hand: boolean;
    readonly paused: boolean;
  }
  /** The set to its first counted rep; then, `ms` later, how the phone is held (`how`) while she stands in her place for `WAIT`; then the
   *  rest of her set. The camera gives nothing for `restart` ms after each Resume and each turn of the screen, and its first answer then
   *  cannot say how the phone turned, as the phones' own code has it. */
  const WAIT = 7000;
  function playedOn(key: string, file: string, restart: number, how: (ms: number) => Held): { reps: number; shown: Way; of: number } {
    const e = exercise(key);
    const v = video(file);
    const frames = fitting(v);
    const step = (frames[1]?.t ?? 0) - (frames[0]?.t ?? 0);
    const set = new LiveSet(e.counts, e.camera, LATER);
    const phone = new PhoneWay();
    const first = frames.findIndex((f) => set.next(eventOf(f, 0, STILL_SPIN)).reps === 1);
    const from = frames[first]?.t ?? 0;
    let shown = phone.read(gravityOf(false), from - 1000, true);
    let offUntil = 0;
    let wasPaused = false;
    let opened = false;
    let reps = 1;
    let picture = from + step;
    let tilt = from;
    for (let t = from; t < from + WAIT + (frames.length - first) * step; t += 10) {
      const { onSide, hand, paused } = how(t - from);
      if (wasPaused && !paused) offUntil = t + restart;
      wasPaused = paused;
      if (t >= tilt) {
        tilt += TILT;
        const now = phone.read(gravityOf(onSide), t, paused || set.mayTurn);
        if (now !== shown) offUntil = t + restart;
        shown = now;
      }
      if (t < picture) continue;
      picture += step;
      if (paused || t < offUntil) {
        opened = true;
        continue;
      }
      const at = frames[t - from <= WAIT ? first : Math.min(frames.length - 1, first + Math.round((t - from - WAIT) / step))];
      if (at === undefined) throw new Error("no frame");
      const answer = seen({ ...at, t }, onSide, shown, hand ? handSpin(Math.round(t / step)) : STILL_SPIN);
      reps = set.next(opened ? { ...answer, spin: [] } : answer).reps;
      opened = false;
    }
    return { reps, shown, of: v.entry.reps ?? Number.NaN };
  }

  // The camera back in 0.7 s (a cool phone), 1.3 s and 1.6 s (a hot one): spec §12.6, 53i.
  const RESTARTS = [700, 1300, 1600];
  const SET = [["hip-thrust", "hip_thrust_dumbbell"], ["squat", "prisoner_squat_1"]] as const;

  it.each(SET)("%s: paused, Resume pressed, and the phone laid on its side and let go at any moment after it: turned, and every rep counts", (key, file) => {
    for (const restart of RESTARTS) {
      for (let letGo = 400; letGo <= 2000; letGo += 200) {
        const how = (ms: number): Held => ({ paused: ms > 200 && ms < 1500, hand: ms > 300 && ms < 1500 + letGo, onSide: ms >= 1500 + letGo - 200 });
        const { reps, shown, of } = playedOn(key, file, restart, how);
        expect([shown, reps], `camera back after ${String(restart)} ms, let go ${String(letGo)} ms after Resume`).toEqual(["left", of]);
      }
    }
  });

  it.each(SET)("%s: laid on its side in the set, then stood up again after any while: upright again, and every rep counts", (key, file) => {
    for (const restart of RESTARTS) {
      for (let lay = 600; lay <= 2000; lay += 200) {
        const how = (ms: number): Held => ({ paused: false, hand: ms > 200 && ms < 700 + lay, onSide: ms >= 500 && ms < 500 + lay });
        const { reps, shown, of } = playedOn(key, file, restart, how);
        expect([shown, reps], `camera back after ${String(restart)} ms, on its side ${String(lay)} ms`).toEqual(["upright", of]);
      }
    }
  });
});

describe("when the screen may turn (`LiveSet.mayTurn`)", () => {
  it("while the person sets up; never once the set counts and the phone stands; again while the phone itself moves", () => {
    const e = exercise("squat");
    const frames = fitting(video("prisoner_squat_1"));
    const plain = play(e, frames.map((f) => eventOf(f, 0, STILL_SPIN)));
    const first = plain.findIndex((w) => w.reps === 1);
    const from = frames[first]?.t ?? 0;
    const set = new LiveSet(e.counts, e.camera, LATER);
    expect(set.mayTurn).toBe(true);
    const may = frames.map((f, k) => {
      const w = set.next(eventOf(f, 0, f.t > from && f.t < from + 1500 ? handSpin(k) : STILL_SPIN));
      return { t: f.t, stage: w.stage, may: set.mayTurn };
    });
    expect(may.filter((x) => x.stage === "setUp").every((x) => x.may)).toBe(true);
    // Standing in the set, from the moment it counts to the pick-up.
    const standing = may.filter((x) => x.stage === "counting" && x.t <= from);
    expect(standing.length).toBeGreaterThan(20);
    expect(standing.some((x) => x.may)).toBe(false);
    // In the hand it may, from a fifth of a second after it was picked up; and stood again two seconds later it may not.
    expect(may.filter((x) => x.t > from + 200 && x.t < from + 1500).every((x) => x.may)).toBe(true);
    const after = may.filter((x) => x.t > from + 1500 + 2000);
    expect(after.length).toBeGreaterThan(0);
    expect(after.some((x) => x.may)).toBe(false);
  });

  it("a phone that cannot say it moves (no gyroscope) turns by its tilt alone, in a set too", () => {
    const e = exercise("squat");
    const set = new LiveSet(e.counts, e.camera, LATER);
    const views = fitting(video("prisoner_squat_1")).map((f) => [set.next(eventOf(f, 0)).stage, set.mayTurn] as const);
    expect(views.some(([stage]) => stage === "counting")).toBe(true);
    expect(views.every(([, may]) => may)).toBe(true);
  });
});
