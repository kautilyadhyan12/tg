// The body's picture (spec Part 2 §12.2, stage 4): one fixed list of measures, the same for
// every exercise, taken from one frame of steady points. A movement (job 52a) is checked against
// these, never against the points, so the list is worked out once for a video.
//
// Every measure is read twice: on the flat picture, and from the pose model's 3D points.
// Neither is always the better. Measured on Kd's videos (2026-11-17): side on, the flat picture
// is the steadier, and the 3D points can be far off (the squat's straight arm reads 25° more bent
// in 3D); a part that points at the camera has no true shape on the flat picture (the lying man's
// trunk, seen from the head end of the bench, reads anything from 44° to 178° flat and about 90°
// in 3D). So both are kept, and each movement uses the one that is steadier from its own phone
// place.
//
// How sure: a measure is read only from points the possible-body check used. Each reading says
// how much of itself the flat picture shows (`shown`): the least share of its own length that
// any part it measures shows on the picture (its length on the picture against its length in 3D),
// parts laid end to end included (the trunk's two sides can each show well and together point at
// the camera); for a lean or a height, the share of "down" the picture shows; for a height, the
// body's lines from its foot to its hips and on to the points; for a width, the line between the
// two points and the body's own line across. Below half, the flat reading is not given: the
// picture's own shake could turn the part any way. Above half a share proves nothing: two parts
// each shown 0.94 of themselves can bend 40° towards the camera and look straight, and on Kd's
// videos one part in ten reads 17 to 43 in 100 longer on the picture than in 3D, so a share of 1
// can hide a turn. So a flat reading is also given only while it lies within the limit of its 3D
// reading (`off`): the two models must agree, within the 3D points' own error where the parts lie
// across the picture. How sure a movement needs a reading is its own number (job 52a). Nothing
// here names an exercise.
//
// The conventions, every angle in degrees:
//   - a joint: the angle between its two parts, 180 straight (elbow: shoulder-elbow-wrist;
//     shoulder: hip-shoulder-elbow, 0 with the arm by the side; hip: shoulder-hip-knee; knee:
//     hip-knee-ankle; ankle: knee-ankle-toes);
//   - a lean: a limb's angle from hanging straight down (0 hanging, 90 level, 180 straight up);
//     the trunk's, hips to shoulders, from upright (0 upright, 90 lying);
//   - a height: how high a point is above the floor, along "down", in the body's own legs (hip
//     to knee to ankle), read while a foot is in view; the floor is where the lowest heel or toes
//     have been (`Floor`);
//   - a width: how far apart two points are, in the body's own trunks (shoulder to hip); the
//     flat picture shows it as much as it shows the body's own line from left to right (the
//     shoulders for the hands, the hips for the feet and the knees);
//   - left against right: the left's reading less the right's.
import { KP } from "@app/shared/movement";
import { LongMemory, Memory } from "./memory.js";
import type { SteadyBody } from "./steady.js";

type Vec = readonly [number, number, number];

export type Unit = "degrees" | "legs" | "trunks";

export interface MeasureLimits {
  /** A flat reading is not given when a part it measures, or "down", shows on the picture at
   *  less than this share of its own length. */
  readonly shown: number;
  /** A flat angle is not given when it lies further than this from its 3D reading, degrees
   *  (`Reading.off`). */
  readonly angle: number;
  /** A flat height or width is not given when it lies further than this from its 3D reading, in
   *  its own unit (legs or trunks). */
  readonly length: number;
  /** The floor is set afresh when the body's size on the picture has changed by more than this
   *  share since it was set: the body moved nearer the phone or further from it. */
  readonly sizeChange: number;
  /** How long each part's own length is remembered for how much of it the picture shows, ms; and a body whose leg and
   *  trunk have not been read for this long is taken afresh, as the possible-body check takes a new body. */
  readonly lengthMemory: number;
  /** How long the body's own leg and trunk are remembered, ms: longer than a set, since they do not change. */
  readonly ownMemory: number;
  /** The body's own leg is read only while its knee is within this of straight in 3D, degrees: a bent leg's 3D length
   *  reads short. */
  readonly straightKnee: number;
  /** The floor is the middle of where the lowest foot stood over this long, ms: it moves to where the feet now stand
   *  only once they have stood there for more than half of it. */
  readonly floorWindow: number;
  /** The floor moves at once to feet that have stood still off it this long, ms, within a foot lifted of one height,
   *  every knee seen straight (a step, or walking back from the phone). */
  readonly floorStill: number;
  /** A foot this share of a leg above the floor or less still stands on it; and one foot seen above the floor whose drop below the hips (3D) has shrunk by less than this
   *  share of a leg since it last stood on the floor was not lifted: the body moved. */
  readonly footLift: number;
  /** With no foot seen for this long, ms, the floor is forgotten. */
  readonly floorMemory: number;
}

/**
 * Where each number comes from. `shown`: a part shown at half its length turns twice as far on
 * the picture for the same shake as one lying across it, and further without limit as it points
 * at the camera. `angle`, `length` and `sizeChange`: set by `measure-check` from Kd's videos that
 * set numbers (`scripts/measureCheck.ts` says the rules): where the picture shows the parts and lines
 * lying across it, the flat and 3D readings differ by up to these in 95 frames of 100 (the 3D
 * points' own error; side on, the squat's arms 25° and its hip about 9°); the body's size on the
 * picture changes by up to about a tenth while a person stays in place. Except `length`: its rule,
 * read as `off` is (52e), says 0.10, and Kd kept 0.15 (2026-11-29): at 0.10 proper squat and lunge
 * sets lost reps and a kettlebell swing counted a squat. `footLift`: a twentieth
 * of a leg, about 4 cm, just above how much a standing foot's drop below the hips shakes in 3D
 * (on the squat video, 0.042 of a leg in 95 frames of 100, 0.048 at most); a shakier frame only
 * delays the floor, and a foot lifted by less, taken for a step, moves it by less than half of
 * what a height may be off. The memories: each part's length over 3 s, as the
 * possible-body check remembers bones; the floor is the middle of the last 2 s, so it moves only
 * once the feet have stood elsewhere for more than a second, longer than a body stays in the air
 * in a jump of 1.1 m (2·√(2·1.1/9.81) = 0.95 s); a floor with no foot seen for 3 s is forgotten. The body's own leg and trunk (52a-ii-b-i): the middle of every reading of
 * them in the last minute, each side's reading in each frame one reading, and the leg only while
 * the knee is within 30° of straight. Measured on a man's own videos with the phone on the floor
 * (2026-11-20): held over the last 3 s from both sides' middles, his leg spread 37% (2nd to 98th
 * hundredth, the first 4 s left out) and his trunk 22% on one video, as the far leg, seen at the
 * bottom of a squat with its 3D thigh 0.28 m against 0.41 standing, came and went; held this way
 * his leg spreads 1 to 3% on his three squat videos and 0 to 2% on the squat videos of 52a, his
 * trunk at most 6%. A bent leg reads short in 3D (his thighs at the bottom of a squat from the
 * front 0.29 to 0.31 m, standing 0.39 to 0.43), so until the leg has been seen straight its
 * middle over every reading stands in.
 */
export const MEASURE_LIMITS: MeasureLimits = {
  shown: 0.5,
  angle: 30,
  length: 0.15,
  sizeChange: 0.15,
  lengthMemory: 3000,
  ownMemory: 60000,
  straightKnee: 30,
  floorWindow: 2000,
  floorStill: 300,
  footLift: 0.05,
  floorMemory: 3000,
};

/** One measure in one frame. */
export interface Reading {
  /** On the flat picture; null when it cannot be read there, or the picture shows too little of it. */
  readonly flat: number | null;
  /** From the 3D points; null when it cannot be read. */
  readonly world: number | null;
  /** How much of it the flat picture shows, about 1 when it lies across the picture (a little
   *  more when the picture and the 3D points differ on a length); null when it cannot be told. */
  readonly shown: number | null;
  /** In its own unit: how far the flat reading lies from the 3D one, given or not (a height
   *  compared above the foot seen in that frame, in both). Null when either cannot be read. */
  readonly off: number | null;
}

// ── Geometry ───────────────────────────────────────────────────────────────────────────
const DEG = 180 / Math.PI;
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a: Vec): number => Math.hypot(a[0], a[1], a[2]);

function unit(a: Vec): Vec | null {
  const n = size(a);
  return n > 0 && Number.isFinite(n) ? [a[0] / n, a[1] / n, a[2] / n] : null;
}

function between(u: Vec, v: Vec): number | null {
  const d = size(u) * size(v);
  if (!(d > 0) || !Number.isFinite(d)) return null;
  return Math.acos(Math.min(1, Math.max(-1, dot(u, v) / d))) * DEG;
}

/** The points a body stands on, and its hips. */
const FOOT_POINTS: readonly number[] = [KP.left_heel, KP.left_foot_index, KP.right_heel, KP.right_foot_index];
const HIPS: readonly number[] = [KP.left_hip, KP.right_hip];
/** A line shorter than this share of the trunk has no direction worth judging. */
const LINE_LEAST = 0.1;

/** A part of the body by its two ends, the same key whichever end comes first. */
const partKey = (a: number, b: number): number => Math.min(a, b) * 64 + Math.max(a, b);

// ── How a measure reads one space ──────────────────────────────────────────────────────
// Two spaces: the flat picture, in picture heights with x in true proportion and no depth; and
// the 3D points, in metres, placed where the picture has the body so its floor stays put.

class Space {
  /** The least share of its own length that a part or line read since `reset` shows on the
   *  picture; only the flat picture keeps it. */
  shown = 1;

  constructor(
    private readonly points: readonly (Vec | null)[],
    private readonly downward: Vec | null,
    /** How far along "down" the floor lies, in this space's units; null when not seen. */
    readonly floor: number | null,
    /** This space's units in a metre. */
    readonly perMetre: number,
    /** The body's own lengths, metres. */
    readonly leg: number | null,
    readonly trunk: number | null,
    /** For the flat picture: each part's own length in 3D, metres; this frame's 3D points; and
     *  how much of "down" the picture shows. */
    private readonly truth: {
      readonly length: (key: number) => number | null;
      readonly world: readonly (Vec | null)[];
      readonly downShown: number;
    } | null = null,
    /** The middle of the picture, in this space's units; null where the body is not placed on it. */
    readonly middle: Vec | null = null,
  ) {}

  reset(): void {
    this.shown = 1;
  }

  point(i: number): Vec | null {
    return this.points[i] ?? null;
  }

  /** From one used point to another: a part whose direction is measured. */
  part(from: number, to: number): Vec | null {
    const v = this.vector(from, to);
    if (v !== null) this.noteLine(from, to, v);
    return v;
  }

  /** The parts from each `from` to its `to` that are used, laid end to end. What the picture
   *  shows of the whole is noted too, since two parts it shows well can together point at the
   *  camera. Null when none is used. */
  sum(pairs: readonly (readonly [number, number])[]): Vec | null {
    let total: Vec = [0, 0, 0];
    let whole: Vec = [0, 0, 0];
    let used = 0;
    for (const [from, to] of pairs) {
      const v = this.part(from, to);
      if (v === null) continue;
      total = [total[0] + v[0], total[1] + v[1], total[2] + v[2]];
      const a = this.truth?.world[from] ?? null;
      const b = this.truth?.world[to] ?? null;
      if (a !== null && b !== null) whole = [whole[0] + b[0] - a[0], whole[1] + b[1] - a[1], whole[2] + b[2] - a[2]];
      used++;
    }
    if (used === 0) return null;
    if (this.truth !== null && used > 1) this.note(size(whole) > 0 ? size(total) / this.perMetre / size(whole) : 0);
    return total;
  }

  /** Notes how much of the body's own line from `from` to `to` the picture shows, nothing when
   *  it cannot be seen. */
  facing(from: number, to: number): void {
    if (this.truth === null) return;
    const v = this.vector(from, to);
    if (v === null) this.note(0);
    else this.noteLine(from, to, v);
  }

  /** Whether the 3D points put `a` and `b` at least `least` metres apart this frame; only the
   *  flat picture can say. */
  apartIn3D(a: number, b: number, least: number): boolean {
    const p = this.truth?.world[a] ?? null;
    const q = this.truth?.world[b] ?? null;
    return p !== null && q !== null && size(minus(p, q)) >= least;
  }

  /** The lowest used heel or toes in this frame, along "down"; null when no foot is seen. */
  lowestFoot(): number | null {
    const d = this.downward;
    if (d === null) return null;
    let lowest: number | null = null;
    let deepest = Number.NEGATIVE_INFINITY;
    for (const i of FOOT_POINTS) {
      const p = this.point(i);
      if (p !== null && dot(p, d) > deepest) {
        deepest = dot(p, d);
        lowest = i;
      }
    }
    return lowest;
  }

  down(): Vec | null {
    if (this.truth !== null) this.note(this.truth.downShown);
    return this.downward;
  }

  private vector(from: number, to: number): Vec | null {
    const a = this.point(from);
    const b = this.point(to);
    return a === null || b === null ? null : minus(b, a);
  }

  /** A bone's own length is steadier than one frame's; any other line's is this frame's. */
  private noteLine(from: number, to: number, v: Vec): void {
    if (this.truth === null) return;
    const ta = this.truth.world[from] ?? null;
    const tb = this.truth.world[to] ?? null;
    const whole = this.truth.length(partKey(from, to)) ?? (ta === null || tb === null ? null : size(minus(tb, ta)));
    this.note(whole === null || !(whole > 0) ? 0 : size(v) / this.perMetre / whole);
  }

  private note(share: number): void {
    this.shown = Math.min(this.shown, share);
  }
}

type Of = (s: Space) => number | null;

/** The angle at `b` between its parts to `a` and to `c`. */
const bend =
  (a: number, b: number, c: number): Of =>
  (s) => {
    const u = s.part(b, a);
    const v = s.part(b, c);
    return u === null || v === null ? null : between(u, v);
  };

/** A part's angle from hanging straight down. */
const hang =
  (from: number, to: number): Of =>
  (s) => {
    const v = s.part(from, to);
    const d = s.down();
    return v === null || d === null ? null : between(v, d);
  };

interface Side {
  readonly shoulder: number;
  readonly elbow: number;
  readonly wrist: number;
  readonly hip: number;
  readonly knee: number;
  readonly ankle: number;
  readonly heel: number;
  readonly toes: number;
}
const LEFT: Side = {
  shoulder: KP.left_shoulder,
  elbow: KP.left_elbow,
  wrist: KP.left_wrist,
  hip: KP.left_hip,
  knee: KP.left_knee,
  ankle: KP.left_ankle,
  heel: KP.left_heel,
  toes: KP.left_foot_index,
};
const RIGHT: Side = {
  shoulder: KP.right_shoulder,
  elbow: KP.right_elbow,
  wrist: KP.right_wrist,
  hip: KP.right_hip,
  knee: KP.right_knee,
  ankle: KP.right_ankle,
  heel: KP.right_heel,
  toes: KP.right_foot_index,
};
const SIDES: readonly Side[] = [LEFT, RIGHT];

/** Every part whose own length the measures need. */
const PARTS: readonly (readonly [number, number])[] = [
  ...SIDES.flatMap((s): (readonly [number, number])[] => [
    [s.shoulder, s.elbow],
    [s.elbow, s.wrist],
    [s.hip, s.knee],
    [s.knee, s.ankle],
    [s.ankle, s.toes],
    [s.hip, s.shoulder],
  ]),
  [KP.left_shoulder, KP.right_shoulder],
  [KP.left_hip, KP.right_hip],
];

/** The trunk's angle from upright: the side from hip to shoulder, of each side seen, together. */
const trunkLean: Of = (s) => {
  const d = s.down();
  const trunk = s.sum(SIDES.map((side) => [side.hip, side.shoulder] as const));
  return d === null || trunk === null ? null : between(trunk, [-d[0], -d[1], -d[2]]);
};

/** How high the middle of the used `points` is above the floor, in legs. Read only while a foot
 *  is in view, and on the flat picture only as much as the picture shows the body's own lines
 *  from that foot to its hips and from its hips to the points: a foot far behind the hips, as
 *  from the head end of a bench, or a hand reaching to the phone, is not at the hips' distance
 *  from the phone, so the picture's one size does not hold between them. */
const height =
  (points: readonly number[]): Of =>
  (s) => {
    const d = s.down();
    const foot = s.lowestFoot();
    if (d === null || foot === null || s.floor === null || s.leg === null) return null;
    const hips = HIPS.filter((h) => s.point(h) !== null);
    if (hips.length === 0) s.facing(foot, KP.left_hip);
    for (const h of hips) {
      s.facing(foot, h);
      for (const i of points) if (!HIPS.includes(i) && s.point(i) !== null) s.facing(h, i);
    }
    const along = points.flatMap((i) => {
      const p = s.point(i);
      return p === null ? [] : [dot(p, d)];
    });
    if (along.length === 0) return null;
    const middle = along.reduce((a, b) => a + b, 0) / along.length;
    return (s.floor - middle) / s.perMetre / s.leg;
  };

/** The same height above the lowest foot seen in this frame, not above the remembered floor: how
 *  a flat height is checked against the 3D one. The 3D points' floor is placed by the picture and
 *  remembered, so comparing the two remembered floors would test the memory, not the picture. */
const heightNow =
  (points: readonly number[]): Of =>
  (s) => {
    const d = s.down();
    const foot = s.lowestFoot();
    const f = foot === null ? null : s.point(foot);
    if (d === null || f === null || s.leg === null) return null;
    const along = points.flatMap((i) => {
      const p = s.point(i);
      return p === null ? [] : [dot(p, d)];
    });
    if (along.length === 0) return null;
    return (dot(f, d) - along.reduce((a, b) => a + b, 0) / along.length) / s.perMetre / s.leg;
  };

/** How far apart two points are, in trunks. On the flat picture only as much as the picture
 *  shows the body's own line from left to right `across`, the line between the two points (once
 *  the 3D points put them more than a tenth of a trunk apart, about 5 cm, five times a joint's
 *  shake: nearer, its direction is the shake's), and the lines from the hips to them (a foot far
 *  nearer the phone than the hips is not at their distance, so the picture's one size does not
 *  hold). */
const apart =
  (a: number, b: number, across: readonly [number, number]): Of =>
  (s) => {
    const p = s.point(a);
    const q = s.point(b);
    if (p === null || q === null || s.trunk === null) return null;
    s.facing(across[0], across[1]);
    if (s.apartIn3D(a, b, LINE_LEAST * s.trunk)) s.facing(a, b);
    for (const h of HIPS) {
      if (s.point(h) === null) continue;
      s.facing(h, a);
      s.facing(h, b);
    }
    return size(minus(p, q)) / s.perMetre / s.trunk;
  };

/** How far apart the hips are, in trunks: the body's own line from left to right. On the flat picture only as much as
 *  the picture shows that line: side on it points at the phone, and its share tells how far the body is turned. */
const across =
  (a: number, b: number): Of =>
  (s) => {
    const p = s.point(a);
    const q = s.point(b);
    if (p === null || q === null || s.trunk === null) return null;
    s.facing(a, b);
    return size(minus(p, q)) / s.perMetre / s.trunk;
  };

const leftAgainstRight =
  (left: Of, right: Of): Of =>
  (s) => {
    const l = left(s);
    const r = right(s);
    return l === null || r === null ? null : l - r;
  };

/** How high the heel stands above its own toes, along "down", in legs: 0 with the foot flat on level ground, below 0
 *  with the heel hanging off a step, above it as the heel rises (54h, a calf raise). A heel is never far from its toes,
 *  so the picture's one size holds between them; on the flat picture only as much as the picture shows "down". */
const heelLift =
  (side: Side): Of =>
  (s) => {
    const d = s.down();
    const heel = s.point(side.heel);
    const toes = s.point(side.toes);
    if (d === null || heel === null || toes === null || s.leg === null) return null;
    return (dot(toes, d) - dot(heel, d)) / s.perMetre / s.leg;
  };

/** How high the hip stands above its own foot's toes, along "down", in legs: the body carried up over the toes (54h, a
 *  calf raise lifts it as far as it lifts the ankles). On the flat picture only as much as the picture shows "down" and the
 *  body's line from the toes to the hip, as a height's (`height`). */
const hipOverToes =
  (side: Side): Of =>
  (s) => {
    const d = s.down();
    const hip = s.point(side.hip);
    const toes = s.point(side.toes);
    if (d === null || hip === null || toes === null || s.leg === null) return null;
    s.facing(side.toes, side.hip);
    return (dot(toes, d) - dot(hip, d)) / s.perMetre / s.leg;
  };

/** How high the hips stand on the picture itself, along "down", in legs: no floor under it, so only how far it moves
 *  means anything, the phone standing still (54h: a calf raise carries the body up the picture as far as it lifts the
 *  ankles, while a foot point the model settles elsewhere moves nothing above it). */
const hipsUp: Of = (s) => {
  const d = s.down();
  const hips = HIPS.flatMap((h) => {
    const p = s.point(h);
    return p === null ? [] : [dot(p, d ?? [0, 0, 0])];
  });
  if (d === null || hips.length === 0 || s.leg === null) return null;
  return -(hips.reduce((a, b) => a + b, 0) / hips.length) / s.perMetre / s.leg;
};

function limb(side: Side) {
  return {
    elbow: bend(side.shoulder, side.elbow, side.wrist),
    shoulder: bend(side.hip, side.shoulder, side.elbow),
    hip: bend(side.shoulder, side.hip, side.knee),
    knee: bend(side.hip, side.knee, side.ankle),
    ankle: bend(side.knee, side.ankle, side.toes),
    upperArm: hang(side.shoulder, side.elbow),
    forearm: hang(side.elbow, side.wrist),
    thigh: hang(side.hip, side.knee),
    shin: hang(side.knee, side.ankle),
    wrist: height([side.wrist]),
    ankleUp: height([side.ankle]),
    wristNow: heightNow([side.wrist]),
    ankleNow: heightNow([side.ankle]),
  };
}
const L = limb(LEFT);
const R = limb(RIGHT);

interface Measure {
  readonly name: string;
  readonly unit: Unit;
  readonly of: Of;
  /** What the flat and 3D readings are compared by, when not `of` itself. */
  readonly check?: Of;
}

const DEFS = [
  { name: "left elbow", unit: "degrees", of: L.elbow },
  { name: "right elbow", unit: "degrees", of: R.elbow },
  { name: "left shoulder", unit: "degrees", of: L.shoulder },
  { name: "right shoulder", unit: "degrees", of: R.shoulder },
  { name: "left hip", unit: "degrees", of: L.hip },
  { name: "right hip", unit: "degrees", of: R.hip },
  { name: "left knee", unit: "degrees", of: L.knee },
  { name: "right knee", unit: "degrees", of: R.knee },
  { name: "left ankle", unit: "degrees", of: L.ankle },
  { name: "right ankle", unit: "degrees", of: R.ankle },
  { name: "trunk lean", unit: "degrees", of: trunkLean },
  { name: "left upper arm lean", unit: "degrees", of: L.upperArm },
  { name: "right upper arm lean", unit: "degrees", of: R.upperArm },
  { name: "left forearm lean", unit: "degrees", of: L.forearm },
  { name: "right forearm lean", unit: "degrees", of: R.forearm },
  { name: "left thigh lean", unit: "degrees", of: L.thigh },
  { name: "right thigh lean", unit: "degrees", of: R.thigh },
  { name: "left shin lean", unit: "degrees", of: L.shin },
  { name: "right shin lean", unit: "degrees", of: R.shin },
  { name: "hips height", unit: "legs", of: height([KP.left_hip, KP.right_hip]), check: heightNow([KP.left_hip, KP.right_hip]) },
  { name: "shoulders height", unit: "legs", of: height([KP.left_shoulder, KP.right_shoulder]), check: heightNow([KP.left_shoulder, KP.right_shoulder]) },
  { name: "left wrist height", unit: "legs", of: L.wrist, check: L.wristNow },
  { name: "right wrist height", unit: "legs", of: R.wrist, check: R.wristNow },
  { name: "left ankle height", unit: "legs", of: L.ankleUp, check: L.ankleNow },
  { name: "right ankle height", unit: "legs", of: R.ankleUp, check: R.ankleNow },
  { name: "hands apart", unit: "trunks", of: apart(KP.left_wrist, KP.right_wrist, [KP.left_shoulder, KP.right_shoulder]) },
  { name: "feet apart", unit: "trunks", of: apart(KP.left_ankle, KP.right_ankle, [KP.left_hip, KP.right_hip]) },
  { name: "knees apart", unit: "trunks", of: apart(KP.left_knee, KP.right_knee, [KP.left_hip, KP.right_hip]) },
  { name: "hips apart", unit: "trunks", of: across(KP.left_hip, KP.right_hip) },
  { name: "elbows, left against right", unit: "degrees", of: leftAgainstRight(L.elbow, R.elbow) },
  { name: "shoulders, left against right", unit: "degrees", of: leftAgainstRight(L.shoulder, R.shoulder) },
  { name: "hips, left against right", unit: "degrees", of: leftAgainstRight(L.hip, R.hip) },
  { name: "knees, left against right", unit: "degrees", of: leftAgainstRight(L.knee, R.knee) },
  { name: "ankles, left against right", unit: "degrees", of: leftAgainstRight(L.ankle, R.ankle) },
  { name: "upper arms, left against right", unit: "degrees", of: leftAgainstRight(L.upperArm, R.upperArm) },
  { name: "forearms, left against right", unit: "degrees", of: leftAgainstRight(L.forearm, R.forearm) },
  { name: "thighs, left against right", unit: "degrees", of: leftAgainstRight(L.thigh, R.thigh) },
  { name: "shins, left against right", unit: "degrees", of: leftAgainstRight(L.shin, R.shin) },
  { name: "wrist heights, left against right", unit: "legs", of: leftAgainstRight(L.wrist, R.wrist), check: leftAgainstRight(L.wristNow, R.wristNow) },
  { name: "ankle heights, left against right", unit: "legs", of: leftAgainstRight(L.ankleUp, R.ankleUp), check: leftAgainstRight(L.ankleNow, R.ankleNow) },
] as const satisfies readonly Measure[];

/**
 * A foot's own measures (54h, the calf raise): the heels' lift above their toes, the hips above the toes, and the hips' place
 * on the picture itself, read as every measure is, flat and in 3D, but kept out of the engine's own limits (`BODY_MEASURES`,
 * measure-check): the pose model's 3D foot barely follows a heel the picture shows rising. Measured 2026-12-04 on Kd's
 * calf raise videos (the mean of the two feet): a woman side on, her heel 0.5 cm under her toes at the bottom and 5.1 cm
 * over them at the top on the picture, 1.1 and 1.9 cm in 3D; a man from behind, -5.7 and 6.7 on the picture, 0 and 6.7 in
 * 3D. Their gap measures the 3D foot, not the picture's error, so it sets no limit.
 */
const FOOT_DEFS = [
  { name: "left heel lift", unit: "legs", of: heelLift(LEFT) },
  { name: "right heel lift", unit: "legs", of: heelLift(RIGHT) },
  { name: "left hip over toes", unit: "legs", of: hipOverToes(LEFT) },
  { name: "right hip over toes", unit: "legs", of: hipOverToes(RIGHT) },
  { name: "hips up the picture", unit: "legs", of: hipsUp },
] as const satisfies readonly Measure[];

/** How high these points stand over the middle of the picture, along "down", in legs (54u, the shoulders): as the hips' place on it
 *  (`hipsUp`), but counted from the middle and not from the top. The body's size on the picture is misread now and then, 1.15 times too
 *  large in a fast turn (Kd's man in grey), and a place 4 legs from the top then moves 0.6 of a leg; near the middle it moves 0.1. */
const overMiddle =
  (points: readonly number[]): Of =>
  (s) => {
    const d = s.down();
    const middle = s.middle;
    const seen = points.flatMap((i) => {
      const p = s.point(i);
      return p === null || d === null || middle === null ? [] : [dot(middle, d) - dot(p, d)];
    });
    return seen.length === 0 || s.leg === null ? null : seen.reduce((a, b) => a + b, 0) / seen.length / s.perMetre / s.leg;
  };

/** How high the shoulders stand over the hands, along "down", in legs: each shoulder over its own hand, the mean of the sides read
 *  (54u). Two parts of one body on one picture, so no floor, no foot and no standing are needed, and the person's place on the
 *  picture does not matter. */
const overHands: Of = (s) => {
  const d = s.down();
  if (d === null || s.leg === null) return null;
  const sides = [LEFT, RIGHT].flatMap((side) => {
    const shoulder = s.point(side.shoulder);
    const hand = s.point(side.wrist);
    return shoulder === null || hand === null ? [] : [dot(hand, d) - dot(shoulder, d)];
  });
  return sides.length === 0 ? null : sides.reduce((a, b) => a + b, 0) / sides.length / s.perMetre / s.leg;
};

/** How high the hands stand over the shoulders, along "down", in trunks: each hand over its own shoulder, the mean of the sides read (54p).
 *  `overHands` the other way up, and in trunks, so that it is read with the legs out of the picture: round the head the hands stay by it, and
 *  at the top of a press or the start of a pulldown they are an arm's length up. */
const handsOver: Of = (s) => {
  const d = s.down();
  if (d === null || s.trunk === null) return null;
  const sides = SIDES.flatMap((side) => {
    const shoulder = s.point(side.shoulder);
    const hand = s.point(side.wrist);
    return shoulder === null || hand === null ? [] : [dot(shoulder, d) - dot(hand, d)];
  });
  return sides.length === 0 ? null : sides.reduce((a, b) => a + b, 0) / sides.length / s.perMetre / s.trunk;
};

/** How high a hand stands over the middle of the picture, along "down", in trunks (54q-ii, a dip): the hands stay where they hold the
 *  bars while the body sinks between them and comes up again, and in every pull, row or raise it is the hands that move. Counted from
 *  the middle as the shoulders' place is (`overMiddle`). In trunks, never in legs: a person dipping with the knees bent in a band is
 *  never seen with a leg straight, and the model guesses legs hidden behind the bars. */
const handUp =
  (side: Side): Of =>
  (s) => {
    const d = s.down();
    const hand = s.point(side.wrist);
    return d === null || hand === null || s.middle === null || s.trunk === null ? null : (dot(s.middle, d) - dot(hand, d)) / s.perMetre / s.trunk;
  };
/** A place on the picture is the picture's own: the 3D points, laid on it by the hips, say nothing of where the hand is there, and a
 *  straight arm they read bent put the two 0.1 m apart (Kd's dippers with the arms straight). So nothing is compared. */
const ownPlace: Of = () => 0;

/**
 * The shoulders' place on the picture itself (54u, the burpee; `overMiddle`), kept out of the engine's own
 * limits as a foot's own measures are. A height over the floor needs a foot in the picture, and a person who stands filling most of
 * an upright phone's picture lies down with their feet out of the side of it: in Kd's Bar-Facing Burpee1 and 2 no height is given at
 * the bottom of some of the burpees, where the shoulders themselves are read in every picture. And the shoulders, not the hips, say how
 * low a person went: with the hands on the floor and the hips up they are as low as in a push-up's start. And the shoulders over the
 * hands: 0.05 to 0.26 lying with the chest on the floor on Kd's four people's burpees, 0.6 and more with the arms straight either
 * side of it (measured 2026-12-28). The hips' place counted the same way is a name of its own (54q-i, a leg raise: the body hangs still),
 * beside "hips up the picture", which five movements' numbers were set from: a man's leg is read 3.5% shorter between two raises (0.78 m,
 * then 0.755), and counted from the top his hips, hanging still, would go down 0.09 of a leg.
 */
const PICTURE_DEFS = [
  { name: "shoulders up the picture", unit: "legs", of: overMiddle([KP.left_shoulder, KP.right_shoulder]) },
  { name: "hips over the middle", unit: "legs", of: overMiddle(HIPS) },
  { name: "shoulders over hands", unit: "legs", of: overHands },
  { name: "hands over shoulders", unit: "trunks", of: handsOver },
  { name: "left hand up the picture", unit: "trunks", of: handUp(LEFT), check: ownPlace },
  { name: "right hand up the picture", unit: "trunks", of: handUp(RIGHT), check: ownPlace },
] as const satisfies readonly Measure[];

/**
 * Each arm's way round its own shoulder, seen from the body's side, degrees (54p, the shoulder pass-through): 0 hanging, 90 straight out in
 * front, 180 overhead, 270 straight out behind and on towards 360, hanging behind the back. An arm's lean from hanging (`upper arm lean`)
 * is the same in front as behind: a pipe at the thighs and one behind the hips both read 20 to 35. So the way is followed on: which side
 * of the body a hand is on is read in 3D, along the line out of the chest, and each picture's way is the one nearest the last (`waysNow`).
 * On Kd's four people's pass-throughs the arm nearer the phone goes from 0 to 48 in front to 336 to 358 behind and back, never turning
 * round on the way.
 */
const ARM_WAYS = [
  { name: "left arm round", unit: "degrees", side: LEFT, lean: "left upper arm lean" },
  { name: "right arm round", unit: "degrees", side: RIGHT, lean: "right upper arm lean" },
] as const satisfies readonly { readonly name: string; readonly unit: Unit; readonly side: Side; readonly lean: (typeof DEFS)[number]["name"] }[];

/** With nothing to follow on from, an arm's way lies from this on, over one whole turn: a hand hanging at the thighs is read a little
 *  behind the shoulder now and then (to -4 on Kd's four), a pipe held out behind the hips at 300 and more. */
const WAY_FIRST = -30;
/** The furthest behind an arm goes from hanging without passing overhead first, and the furthest past hanging having passed it: beyond
 *  either, the arm was followed from the wrong side, and is a whole turn from there. A shoulder takes a straight arm back about 60 degrees. */
const WAY_LEAST = -75;
const WAY_MOST = 380;
/** How long an arm's last way stands for it while it goes unread, ms: as long as the possible-body check remembers a bone. */
const WAY_HOLD = 3000;

/**
 * Measures of both sides as one, read from the two sides' own readings (54d): the arms whose rep is the movement, side
 * on, where the far arm is hidden behind the body, and facing the phone, where the arm raised straight towards it is
 * refused on the picture and the other is read; and the hips (54f), whose angle opens as a hip thrust rises: facing the
 * phone the thigh pointing at it is refused on the picture and the other is read, where the hips' height is not given
 * at all. On the picture, the middle of the sides the picture gives; in 3D, the middle of those same sides, so the two
 * never differ by more than either side's own limit; where the picture gives neither, no flat reading, and in 3D the
 * middle of every side read. `shown` is the least the picture shows of the sides it gives, `off` how far the two
 * readings lie apart.
 */
const BOTH_SIDES = [
  { name: "upper arms lean", unit: "degrees", sides: ["left upper arm lean", "right upper arm lean"] },
  { name: "both hips", unit: "degrees", sides: ["left hip", "right hip"] },
  { name: "heels lift", unit: "legs", sides: ["left heel lift", "right heel lift"] },
  { name: "hips over toes", unit: "legs", sides: ["left hip over toes", "right hip over toes"] },
  // The curl's arms (54m-i): a forearm rising from hanging as its elbow bends, each arm read by itself where a movement is
  // driven by each side (`Movement.drive.sides`), a one-arm preacher curl's other arm resting bent on the pad.
  { name: "forearms lean", unit: "degrees", sides: ["left forearm lean", "right forearm lean"] },
  { name: "both elbows", unit: "degrees", sides: ["left elbow", "right elbow"] },
  // The clean's weight (54t-ii): both hands' height above the floor, the bar or both dumbbells rising from the thighs or the
  // floor to the shoulders. Facing the phone the forearm racked at the shoulder is refused on the picture (its 3D points
  // and the picture 30 degrees or more apart on Kd's dumbbell cleans), where the hands' height is given.
  { name: "wrists height", unit: "legs", sides: ["left wrist height", "right wrist height"] },
  // The leg machines' legs (54r), each leg read by itself: in a standing leg curl one leg curls while the other stands straight, and
  // side on at a machine the far leg is hidden behind the near one or behind the machine and is read now and then.
  { name: "both knees", unit: "degrees", sides: ["left knee", "right knee"] },
  { name: "thighs lean", unit: "degrees", sides: ["left thigh lean", "right thigh lean"] },
  { name: "shins lean", unit: "degrees", sides: ["left shin lean", "right shin lean"] },
  // The dip's hands on the bars (54q-ii).
  { name: "hands up the picture", unit: "trunks", sides: ["left hand up the picture", "right hand up the picture"] },
  // The pass-through's arms (54p), each read by itself: from the side the far arm is hidden behind the body for most of the way.
  { name: "arms round", unit: "degrees", sides: ["left arm round", "right arm round"] },
] as const satisfies readonly {
  readonly name: string;
  readonly unit: Unit;
  readonly sides: readonly ((typeof DEFS)[number]["name"] | (typeof FOOT_DEFS)[number]["name"] | (typeof PICTURE_DEFS)[number]["name"] | (typeof ARM_WAYS)[number]["name"])[];
}[];

/**
 * The arm raised higher, read whole (54s-i): a one-arm push press drives one bell overhead while the free arm is held out
 * for balance, anywhere from hanging to level (Kd's three kettlebell push presses: the free arm 4 to 90 degrees from
 * hanging, the bell's arm 138 to 179 at the top), so the middle of the two arms (`upper arms lean`) reads a one-arm press
 * at about half its height. "higher upper arm lean": the larger of the two upper arms' leans; "higher arm elbow": the elbow
 * of that same arm, never the straighter elbow (the free arm held straight out would vouch for a bell's arm left bent).
 * A barbell's two arms rise together, and either is the higher.
 */
const HIGHER_ARM = [
  { name: "higher upper arm lean", unit: "degrees" },
  { name: "higher arm elbow", unit: "degrees" },
] as const satisfies readonly { readonly name: string; readonly unit: Unit }[];

/**
 * The straighter of the two elbows (54n-iii): two arms pushing one machine's handles out together, seen from in front and to one side.
 * The near arm points at the lens and its reading comes and goes on the picture, nearly 60 degrees more bent than the far arm's when
 * it comes (Kd's machine presser in the black T-shirt at 10.8 s: 103 against 161, both arms 132 to 134 in 3D), so the middle of
 * the two (`both elbows`) threw a press half way back for a picture or two and one press read as two. A limb pointing at the
 * lens reads more bent than it is, never straighter by as much, so of two arms doing one thing the straighter is the truer.
 */
const STRAIGHTER_ELBOW = [{ name: "straighter elbow", unit: "degrees" }] as const satisfies readonly { readonly name: string; readonly unit: Unit }[];

/**
 * The more bent of the two knees, and that leg's own thigh (54r, the leg curls): in a standing leg curl one leg curls and the other
 * stands straight beside it, and as the curled shin passes behind the knee the model changes the two legs' names for a moment (Kd's man
 * on the orange machine at 3.7 to 4.3 s: left 82 and right 170, then 116 and 116, then 158 and 86, then 81 and 176), so the curling
 * leg read by its name was three curls. Whichever leg it is called, the curling one is the more bent. Two legs curling one pad
 * together bend alike, and either is.
 */
const MORE_BENT_KNEE = [
  { name: "more bent knee", unit: "degrees" },
  { name: "more bent knee thigh lean", unit: "degrees" },
] as const satisfies readonly { readonly name: string; readonly unit: Unit }[];

const LEGS: readonly { readonly knee: (typeof DEFS)[number]["name"]; readonly thigh: (typeof DEFS)[number]["name"] }[] = [
  { knee: "left knee", thigh: "left thigh lean" },
  { knee: "right knee", thigh: "right thigh lean" },
];

const ARMS: readonly { readonly lean: (typeof DEFS)[number]["name"]; readonly elbow: (typeof DEFS)[number]["name"] }[] = [
  { lean: "left upper arm lean", elbow: "left elbow" },
  { lean: "right upper arm lean", elbow: "right elbow" },
];

export type MeasureName =
  | (typeof DEFS)[number]["name"]
  | (typeof FOOT_DEFS)[number]["name"]
  | (typeof PICTURE_DEFS)[number]["name"]
  | (typeof ARM_WAYS)[number]["name"]
  | (typeof BOTH_SIDES)[number]["name"]
  | (typeof HIGHER_ARM)[number]["name"]
  | (typeof STRAIGHTER_ELBOW)[number]["name"]
  | (typeof MORE_BENT_KNEE)[number]["name"];

/** The fixed list, in order, with each measure's unit. */
export const MEASURE_LIST: readonly { readonly name: MeasureName; readonly unit: Unit }[] = [...DEFS, ...FOOT_DEFS, ...PICTURE_DEFS, ...ARM_WAYS, ...BOTH_SIDES, ...HIGHER_ARM, ...STRAIGHTER_ELBOW, ...MORE_BENT_KNEE].map((m) => ({ name: m.name, unit: m.unit }));

/** The measures of both sides (`BOTH_SIDES`), by name. */
export const BOTH_SIDES_MEASURES: ReadonlySet<string> = new Set<string>(BOTH_SIDES.map((b) => b.name));

/** One side's own measure of a measure of both sides (`BOTH_SIDES`: "forearms lean", the left, is "left forearm lean");
 *  any other measure is itself. */
export function sideOf(name: string, side: "left" | "right"): string {
  const both = BOTH_SIDES.find((b) => b.name === name);
  return both === undefined ? name : both.sides[side === "left" ? 0 : 1];
}

/** A foot's own measures and those of both feet together (54h): a heel or a hip over its own toes, or the hips' place on the
 *  picture, never over the floor. A calf raise moves them a tenth of what a squat moves the hips, so the tool that sets a
 * movement's numbers looks for reps on them with a smaller measuring step and never sets its line under a floor
 *  (scripts/movementCheck.ts `MEASURING_FOOT`, `FOOT_LEAST`). */
const FOOT_NAMES: ReadonlySet<string> = new Set<string>(FOOT_DEFS.map((m) => m.name));
export const FOOT_MEASURES: ReadonlySet<string> = new Set<string>([...FOOT_NAMES, ...BOTH_SIDES.filter((b) => b.sides.every((side) => FOOT_NAMES.has(side))).map((b) => b.name)]);

/** The heels' lift, each heel's and both together (54h): read on the picture as a heel's height over its own toes, which
 *  facing the phone lie one behind the other, the heel hidden behind its foot and shin. The camera does not read a drive on
 *  them from there (matcher.ts `FACING_HIDES_HEELS`). */
const HEEL_NAMES: readonly string[] = FOOT_DEFS.filter((d) => d.name.endsWith(" heel lift")).map((d) => d.name);
export const HEEL_MEASURES: ReadonlySet<string> = new Set<string>([...HEEL_NAMES, ...BOTH_SIDES.filter((b) => b.sides.every((side) => HEEL_NAMES.includes(side))).map((b) => b.name)]);

/** The measures read from the body's own points, in the list's order: the list less those of both sides (`BOTH_SIDES`),
 *  which repeat their sides, and the heels' lift (`FOOT_DEFS`, 54h). The engine's own limits are set from these alone
 *  (scripts/measureCheck.ts), as before 54d. */
export const BODY_MEASURES: readonly { readonly name: MeasureName; readonly unit: Unit }[] = DEFS.map((m) => ({ name: m.name, unit: m.unit }));

const middle = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);

/** One measure of both sides from the sides' own readings (`BOTH_SIDES`). How far the picture lies from the 3D points is the
 *  further of its sides', each by its own check (a height is compared above the hips, never above the two floors, 54t-ii: a
 *  hand of a man lying down read 0.19 of a leg up on the picture and 0.03 in 3D, 0.12 apart by its own check). */
function bothSides(sides: readonly Reading[]): Reading {
  const pictured = sides.filter((r) => r.flat !== null && r.world !== null);
  if (pictured.length === 0) return { flat: null, world: middle(sides.flatMap((r) => (r.world === null ? [] : [r.world]))), shown: null, off: null };
  const flat = middle(pictured.map((r) => r.flat ?? 0));
  const world = middle(pictured.map((r) => r.world ?? 0));
  const shown = Math.min(...pictured.map((r) => r.shown ?? 0));
  return { flat, world, shown, off: Math.max(...pictured.map((r) => r.off ?? Number.POSITIVE_INFINITY)) };
}

/** The straighter of the elbows the picture gives, with that elbow's own readings; where it gives neither, no flat reading, and in
 *  3D the middle of those read (`STRAIGHTER_ELBOW`): never the straighter in 3D alone, whose guesses at a hidden arm run high. */
function straighterElbow(elbows: readonly Reading[]): Reading {
  const pictured = elbows.filter((r) => r.flat !== null && r.world !== null);
  if (pictured.length === 0) return bothSides(elbows);
  return pictured.reduce((a, b) => ((b.flat ?? 0) > (a.flat ?? 0) ? b : a));
}

/** The leg whose knee is the more bent (`MORE_BENT_KNEE`): of the knees the picture gives, or, where it gives neither, of those read in
 *  3D; that leg's own readings of its knee and its thigh. None where no knee is read. */
function moreBentLeg(readings: ReadonlyMap<MeasureName, Reading>): { readonly knee: Reading; readonly thigh: Reading } | null {
  const legs = LEGS.flatMap((l) => {
    const knee = readings.get(l.knee);
    const thigh = readings.get(l.thigh);
    return knee === undefined || thigh === undefined || knee.world === null ? [] : [{ knee, thigh, flat: knee.flat, world: knee.world }];
  });
  const pictured = legs.filter((l) => l.flat !== null);
  const among = pictured.length > 0 ? pictured : legs;
  const at = (l: (typeof legs)[number]): number => l.flat ?? l.world;
  return among.length === 0 ? null : among.reduce((a, b) => (at(b) < at(a) ? b : a));
}

/** The arm raised higher and that arm's elbow (`HIGHER_ARM`), from each arm's own readings: the arm whose lean reads higher,
 *  each on the picture where the picture gives it, else in 3D, and that arm's readings as they are. So where the picture
 *  refuses the raised arm it gives no flat reading of it, never the other arm's (a one-arm push press's bell arm, read in 3D
 *  only as it rose, had the free arm's 33 degrees on the picture, and the rep read as back down half way up). Nothing where
 *  no arm is read. */
function higherArm(readings: ReadonlyMap<MeasureName, Reading>): { lean: Reading; elbow: Reading; side: number; at: number } | null {
  const best = (r: Reading): number | null => r.flat ?? r.world;
  const arms = ARMS.flatMap((a, side) => {
    const lean = readings.get(a.lean);
    const elbow = readings.get(a.elbow);
    const at = lean === undefined ? null : best(lean);
    return lean === undefined || elbow === undefined || at === null ? [] : [{ lean, elbow, at, side }];
  });
  if (arms.length === 0) return null;
  return arms.reduce((a, b) => (b.at > a.at ? b : a));
}

/** How long the arm last read as the higher one holds that place while it goes unread (`BodyMeasures.higherNow`), ms. */
const HIGHER_HOLD = 500;
/** How much lower the arm read instead must be for the hold to take (`BodyMeasures.higherNow`), degrees (round one, L1). Two arms
 *  holding one bar read within a few degrees at the top of a press (Kd's push pressers and jerkers 0.2 to 2.5 apart there, the
 *  higher one unread for a moment), and holding them blanked the drive for no cause; a one-arm kettlebell presser's free arm reads
 *  tens of degrees below her bell's arm (54 to 67 from hanging, her bell's arm 166 to 178, Kettlebell Push Press2). */
const HIGHER_GAP = 10;
/** An arm found again this many degrees above the other (`BodyMeasures.higherNow`), */
const FOUND_ABOVE = 60;
/** where the other has come down as far within this time, ms: the two were up together, and it is the same raise, not another. Left out of the
 *  reading for as long, */
const FOUND_MEMORY = 1500;
/** or until it is within this many degrees of the other. */
const FOUND_DOWN = 40;

/** How long a straighter arm gone unread holds its place (`BodyMeasures.straighterNow`), ms: less than the half second a rep whose
 *  drive goes unread is waited for (matcher.ts `lost`), so what holds a rep never ends it. */
const STRAIGHTER_HOLD = 400;
/** How much more bent the elbow read instead must be for that hold, degrees: as `HIGHER_GAP`. */
const STRAIGHTER_GAP = 10;

/** One leg read alone while the other goes unread (`BodyMeasures.bentNow`), degrees and ms. Only where the two legs were read `LEGS_APART` or
 *  more apart within `APART_FOR` of the last more bent knee given, one leg curling beside a straight one: two legs on one pad bend alike,
 *  whichever is read. At 30 a lying curl's far leg, misread behind the near for a picture or two, was waited for, and a proper curl lost. */
const LEGS_APART = 45;
const APART_FOR = 500;
/** How much straighter than the last more bent knee the leg read alone must be to be the standing one: as `HIGHER_GAP`. */
const BENT_GAP = 10;
/** How long it is then taken for the standing leg, ms: longer than the half second a rep whose drive goes unread is waited for (matcher.ts
 *  `lost`), so a curl whose top is out of sight that long ends undecided, never at its top, and its way down is never another. */
const BENT_HOLD = 600;

export interface MeasuredBody {
  readonly t: number;
  /** The body's own lengths, metres, the middle of the last minute (the leg only while straight; `own`); null while unknown. */
  readonly leg: number | null;
  readonly trunk: number | null;
  /** The feet stand on the floor line on the picture: the lowest foot seen lies within a foot lifted (`footLift`) of it.
   *  False while the floor is still moving to where the feet now stand (a person walking back from the phone), with no
   *  foot seen, or no floor yet: a standing taken then would put every height after it off. */
  readonly onFloor: boolean;
  /** Every measure of the list, each read flat and in 3D. */
  readonly readings: ReadonlyMap<MeasureName, Reading>;
  /** A new person begins at this frame (`CheckedBody.fresh`): what was measured of the body before is forgotten, and the
   *  counting after this starts afresh. */
  readonly fresh: boolean;
}

// ── The floor ──────────────────────────────────────────────────────────────────────────
const FEET: readonly (readonly number[])[] = [
  [LEFT.heel, LEFT.toes],
  [RIGHT.heel, RIGHT.toes],
];

/** Where the floor lies, along "down": the middle of where the lowest heel or toes stood over the
 *  last `floorWindow` (52a-ii-b-i), never the one lowest reading. Near the floor the pose model's
 *  foot points wander: on a man's own videos with the phone on the floor, his heel and toes slid 4 to
 *  5 cm down the picture together on the way down and up of each squat, and a toe point lay 9 cm
 *  down on the floor's reflection; a floor taken at once from the lowest of them lay up to 8 cm
 *  under his feet while he stood. So a foot point under the floor never moves it by itself: the
 *  floor moves to where the feet stand only once they have stood there for most of the window,
 *  longer than a body stays up in a jump. A frame's lowest foot counts where the feet stood when it
 *  is on the floor, under it, or above it by less than a foot lifted (`lift`); above it by more, only
 *  when it shows that the body moved rather than a foot lifted: both feet seen above it, or each
 *  foot seen as far below the hips in 3D as when it last stood on the floor (a step back from the
 *  phone moves the whole body up the picture and leaves the legs as they were). One foot seen
 *  higher and nearer its hips is lifted, while the other, perhaps hidden, stands on the floor. A
 *  step down, or nearer the phone, moves the floor down at once when two signs agree that the whole
 *  body went lower: each foot seen as far below the hips in 3D as when it last stood, and the
 *  lowest foot as far below the hips in this space too (a foot point sliding down the picture
 *  leaves the hips where they were; a body bending brings its hips nearer its feet in both). */
class Floor {
  private level: number | null = null;
  /** The body's size on the picture when the feet last stood on the floor. */
  private size: number | null = null;
  private footSeen: number | null = null;
  /** For each foot, how far below the hips it was in 3D, metres, when it last stood on the floor. */
  private standing: (number | null)[] = FEET.map(() => null);
  /** How far the lowest foot lay below the hips in this space when the feet last stood on the floor. */
  private span: number | null = null;
  /** Where the lowest foot stood, frame by frame, over the last `floorWindow`. */
  private readonly stood = new LongMemory();
  /** The lowest foot seen in the last frame stood within a foot lifted of the floor. */
  settled = false;
  /** Since when the lowest foot has stood still off the floor line, and where; null while it has not. */
  private stillAbove: { readonly since: number; readonly level: number } | null = null;

  reset(): void {
    this.level = null;
    this.size = null;
    this.footSeen = null;
    this.standing = FEET.map(() => null);
    this.span = null;
    this.stillAbove = null;
    this.stood.clear();
  }

  /** `feet`: for each foot, its lowest used point along "down", or null when not seen; `drops`:
   *  for each foot, how far below the hips it is in 3D now, metres, or null; `size`: the body's
   *  size on the picture now; `unit`: this space's units in a metre; `hips`: the middle of the used
   *  hips along "down" in this space, or null; `lift`: the least shrinking of a drop, metres, that is
   *  a foot lifted (null when the body's leg is not known yet); `tall`: every knee seen is within `straightKnee` of straight
   *  in 3D, at least one seen. A body that
   *  moved nearer the phone or further from it by more than `sizeChange` stands on another line of
   *  the picture: the floor is set afresh from the feet seen. */
  next(
    t: number,
    feet: readonly (number | null)[],
    drops: readonly (number | null)[],
    size: number,
    unit: number,
    hips: number | null,
    lift: number | null,
    limits: MeasureLimits,
    tall = false,
  ): number | null {
    if (this.footSeen !== null && t - this.footSeen > limits.floorMemory) this.reset();
    if (this.size !== null && Math.abs(size / this.size - 1) > limits.sizeChange) this.reset();
    this.stood.forget(t - limits.floorWindow);
    this.settled = false;
    const seen = feet.flatMap((f, k) => (f === null ? [] : [k]));
    if (seen.length === 0) return this.level;
    this.footSeen = t;
    const lowest = Math.max(...seen.map((k) => feet[k] ?? Number.NEGATIVE_INFINITY));
    const band = lift === null ? 0 : lift * unit;
    // How far under the floor the lowest foot is, along "down"; above it when below 0.
    const under = this.level === null ? 0 : lowest - this.level;
    // Each foot seen is as far below the hips in 3D as when it last stood on the floor: the body moved, not a foot.
    const asStanding = seen.every((k) => {
      const now = drops[k] ?? null;
      const then = this.standing[k] ?? null;
      return lift !== null && now !== null && then !== null && now >= then - lift;
    });
    const span = this.span;
    const steppedDown = under > band && asStanding && hips !== null && span !== null && Math.abs(lowest - hips - span) <= band;
    // A step, or walking back from the phone and turning: the feet stand higher or lower on the picture, the legs straight.
    // Once they have stood still there, within a foot lifted, for `floorStill`, the floor is where they stand, at once: a
    // body in the air is never that still (its feet stay within a foot lifted either side of one height at most
    // (1 + √2)·√(2 · lift / g): 0.22 s with a 0.84 m leg, 0.24 s with 1.0 m, 0.27 s with 1.2 m, 0.30 s only with 1.5 m; a
    // little longer where the picture shortens how far the body rises, a phone tilted up at it), and at the bottom of a
    // squat, or with a foot lifted, a knee is bent. (Not the foot's 3D drop: turning, a man stood with his knee at 170°
    // instead of 179°, his foot 5 cm nearer his hips in 3D.)
    const still = this.stillAbove;
    if (Math.abs(under) > band && tall) {
      if (still === null || Math.abs(lowest - still.level) > band) this.stillAbove = { since: t, level: lowest };
    } else {
      this.stillAbove = null;
    }
    const steppedAside = this.stillAbove !== null && t - this.stillAbove.since >= limits.floorStill;
    // On the floor, or under it (it then moves only once the feet have stood lower for most of the window, or at once
    // after a step down); above it by more than a foot lifted, only when the body moved.
    const onFloor = under >= -band;
    if (steppedDown || steppedAside) {
      this.stood.clear();
      this.stillAbove = null;
      this.level = lowest;
    }
    if (onFloor || seen.length === FEET.length || asStanding) {
      this.stood.add(t, lowest);
      this.size = size;
    }
    this.level = this.stood.median() ?? this.level;
    this.settled = this.level !== null && Math.abs(lowest - this.level) <= band;
    // Where the feet stand on the floor is learned only from feet on it, never from a foot under it.
    if (Math.abs(under) <= band || steppedDown || steppedAside) this.stand(seen, feet, drops, lift, hips === null ? null : lowest - hips);
    return this.level;
  }

  /** Keeps how far below the hips each foot on the floor is: the lowest foot on the picture, and
   *  every other foot seen whose drop in 3D is within `lift` of its. Two feet on the floor drop
   *  alike in 3D wherever they lie on the picture: side on, the far foot is higher on it. */
  private stand(seen: readonly number[], feet: readonly (number | null)[], drops: readonly (number | null)[], lift: number | null, span: number | null): void {
    if (span !== null) this.span = span;
    let ref = seen[0] ?? -1;
    for (const k of seen) if ((feet[k] ?? Number.NEGATIVE_INFINITY) > (feet[ref] ?? Number.NEGATIVE_INFINITY)) ref = k;
    const deepest = drops[ref] ?? null;
    for (const k of seen) {
      const drop = drops[k] ?? null;
      if (k === ref || (drop !== null && deepest !== null && lift !== null && drop >= deepest - lift)) this.standing[k] = drop;
    }
  }
}

/** For each foot, how far its lowest used point lies below the middle of the used hips, along
 *  "down" in 3D, metres; null when the foot, the hips or "down" are not known. */
function footDrops(world: readonly (Vec | null)[], down: Vec | null): (number | null)[] {
  const hips = HIPS.flatMap((h) => {
    const p = world[h] ?? null;
    return p === null ? [] : [p];
  });
  if (down === null || hips.length === 0) return FEET.map(() => null);
  const hip = hips.reduce((a, b) => dot(b, down) + a, 0) / hips.length;
  return FEET.map((foot) => {
    const along = foot.flatMap((i) => {
      const p = world[i] ?? null;
      return p === null ? [] : [dot(p, down)];
    });
    return along.length === 0 ? null : Math.max(...along) - hip;
  });
}

/** The middle of the used hips along "down"; null when neither hip or "down" is known. */
function hipsAlong(points: readonly (Vec | null)[], down: Vec | null): number | null {
  if (down === null) return null;
  const along = HIPS.flatMap((h) => {
    const p = points[h] ?? null;
    return p === null ? [] : [dot(p, down)];
  });
  return along.length === 0 ? null : along.reduce((a, b) => a + b, 0) / along.length;
}

function lowestFeet(points: readonly (Vec | null)[], down: Vec | null): (number | null)[] {
  return FEET.map((foot) => {
    if (down === null) return null;
    const along = foot.flatMap((i) => {
      const p = points[i] ?? null;
      return p === null ? [] : [dot(p, down)];
    });
    return along.length === 0 ? null : Math.max(...along);
  });
}

// ── The measures of one body, frame by frame ───────────────────────────────────────────
export class BodyMeasures {
  private readonly limits: MeasureLimits;
  private lastT: number | null = null;
  /** How high each arm was last read, and when (`higherNow`). */
  private armsLast: ({ readonly t: number; readonly at: number } | null)[] = ARMS.map(() => null);
  /** The arms' readings of the last `FOUND_MEMORY` ms, and the last picture's (`foundAgain`). */
  private armsRead: { readonly t: number; readonly read: readonly (number | null)[] }[] = [];
  private armsSeen: readonly (number | null)[] | null = null;
  /** The arm found again above the other, and since when (`foundAgain`). */
  private found: { readonly t: number; readonly side: number } | null = null;
  /** Each arm's elbow as the picture last gave it, and when (`straighterNow`). */
  private elbowsLast: ({ readonly t: number; readonly at: number } | null)[] = ARMS.map(() => null);
  /** The straighter elbow as given on the picture over the last `STRAIGHTER_HOLD` (`straighterNow`). */
  private straighterGiven: { readonly t: number; readonly at: number }[] = [];
  /** The more bent knee as last given on the picture, and when the two knees were last read `LEGS_APART` or more apart on it (`bentNow`). */
  private bentLast: { readonly t: number; readonly flat: number | null; readonly world: number } | null = null;
  private legsApartAt: number | null = null;
  /** Each arm's way round its shoulder as last read, and when (`waysNow`). */
  private waysLast: ({ readonly t: number; readonly at: number } | null)[] = ARM_WAYS.map(() => null);
  private lengths = new Map<number, Memory>();
  private readonly flatFloor = new Floor();
  private readonly worldFloor = new Floor();
  private readonly straightLegs = new LongMemory();
  private readonly anyLegs = new LongMemory();
  private readonly trunks = new LongMemory();

  constructor(limits: MeasureLimits = MEASURE_LIMITS) {
    this.limits = limits;
  }

  /** The arm raised higher (`higherArm`), holding its place while it goes unread for a moment: with one bell overhead and the
   *  free arm out, a passer-by hid the person and the bell's arm came back unread for two pictures while the free arm (48
   *  degrees) was read, and the press read as back down at its top and counted twice (Kettlebell Push Press2, the passer-by at
   *  the bottom of a rep). So while an arm read well above it is unread, within `HIGHER_HOLD` of when it was, there is
   *  no reading, unless the other arm reads higher than it did. Either arm, not only the one last read as the higher (54p): as a bell
   *  goes round the head one arm comes down while the other goes up, and with the rising one out of sight for 0.4 s the halo read as over
   *  and another begun where it came back. */
  private higherNow(t: number, readings: ReadonlyMap<MeasureName, Reading>): { lean: Reading; elbow: Reading } | null {
    const found = higherArm(readings);
    const read = ARMS.map((arm) => {
      const lean = readings.get(arm.lean);
      return lean === undefined ? null : (lean.flat ?? lean.world);
    });
    // Held: an arm unread now was read a moment ago well above the one read instead.
    const held = found !== null && this.armsLast.some((last, side) => last !== null && read[side] === null && t - last.t <= HIGHER_HOLD && found.at < last.at - HIGHER_GAP);
    const again = this.foundAgain(t, read, found?.side ?? null);
    read.forEach((at, side) => {
      if (at !== null) this.armsLast[side] = { t, at };
    });
    if (held || found === null || again === null) return held ? null : found;
    const lean = readings.get(again.lean);
    const elbow = readings.get(again.elbow);
    return lean === undefined || elbow === undefined ? null : { lean, elbow };
  }

  /** The arm to read in place of the higher one, `side`, where that one went unread and was found again far above the other, which had itself
   *  just come down; null where the higher is the one to read. Behind the head in a halo both arms are up: with one of them unread for 0.6 s the
   *  other, coming down, ended the circle, and the one found again overhead a tenth of a second later was a second circle (54p). */
  private foundAgain(t: number, read: readonly (number | null)[], side: number | null): (typeof ARMS)[number] | null {
    const seen = this.armsSeen;
    this.armsSeen = read;
    this.armsRead = this.armsRead.filter((a) => t - a.t <= FOUND_MEMORY);
    if (side === null) return null;
    const other = ARMS.length - 1 - side;
    const at = read[side] ?? null;
    const low = read[other] ?? null;
    // Seen a moment ago, then unread: a far arm filmed side on, in view for the first time as the near one comes down, is the circle going on.
    const unread = seen !== null && seen[side] === null && this.armsRead.some((a) => a.read[side] !== null);
    const cameDown = low !== null && this.armsRead.some((a) => (a.read[other] ?? Number.NEGATIVE_INFINITY) >= low + FOUND_ABOVE);
    if (this.found !== null && (this.found.side !== side || t - this.found.t > FOUND_MEMORY || at === null || low === null || at <= low + FOUND_DOWN)) this.found = null;
    if (unread && at !== null && low !== null && at >= low + FOUND_ABOVE && cameDown) this.found = { t, side };
    this.armsRead.push({ t, read });
    return this.found === null ? null : (ARMS[other] ?? null);
  }

  /** The straighter elbow (`straighterElbow`), no reading while the arm that is likely the straighter goes unread for a moment. As a man
   *  let a machine's handles back, his far arm, still straight, went unread on the picture, and the near one, pointing at the phone, read
   *  105 where the far had read 162; the far came back at 145, and one press had ended and another begun (Machine Chest Press3 with every
   *  point shaken 1 cm, or the phone 8 degrees further round: 4 and 5 counted of his 3; round one, H1). So nothing is read where the
   *  elbow read bends `STRAIGHTER_GAP` or more below what was read within `STRAIGHTER_HOLD`, and an arm unread now either was itself read
   *  that much straighter in that time, or still lies that much straighter in 3D. */
  private straighterNow(t: number, readings: ReadonlyMap<MeasureName, Reading>): Reading {
    const elbows = ARMS.flatMap((a) => readings.get(a.elbow) ?? []);
    const found = straighterElbow(elbows);
    elbows.forEach((r, side) => {
      if (r.flat !== null && r.world !== null) this.elbowsLast[side] = { t, at: r.flat };
    });
    const at = found.flat;
    if (at === null) return found;
    const straighter = (x: number | null): boolean => x !== null && x > at + STRAIGHTER_GAP;
    this.straighterGiven = this.straighterGiven.filter((g) => t - g.t <= STRAIGHTER_HOLD);
    const wasRead = this.elbowsLast.some((last) => last !== null && last.t < t && t - last.t <= STRAIGHTER_HOLD && straighter(last.at));
    const stillLies = this.straighterGiven.some((g) => straighter(g.at)) && elbows.some((r) => r.flat === null && straighter(r.world));
    if (wasRead || stillLies) return { flat: null, world: null, shown: null, off: null };
    this.straighterGiven.push({ t, at });
    return found;
  }

  /** The leg whose knee is the more bent (`moreBentLeg`), no reading while only the standing leg is likely read: one leg alone, straighter than
   *  the more bent knee last given. Whatever the model calls it: as the curled leg hides at the top of a standing curl the model gives its
   *  name to the standing one (Kd's man on the orange machine: "left" 96 degrees, then 150 in the next picture, 162 after it), and read so,
   *  the curl ended at its top and its way down was another (54r, round one, H2). */
  private bentNow(t: number, readings: ReadonlyMap<MeasureName, Reading>): { readonly knee: Reading; readonly thigh: Reading } | null {
    const found = moreBentLeg(readings);
    if (found === null || found.knee.world === null) return found;
    const { flat, world } = found.knee;
    const knees = LEGS.flatMap((l) => readings.get(l.knee) ?? []);
    const pictured = knees.flatMap((r) => r.flat ?? []);
    if (Math.max(...pictured) - Math.min(...pictured) >= LEGS_APART) this.legsApartAt = t;
    // One leg read alone: on the picture, or, where that gives neither, in 3D, which would keep the rep going while the leg hides.
    const alone = (flat === null ? knees.filter((r) => r.world !== null) : pictured).length === 1;
    const last = this.bentLast;
    const apart = last !== null && this.legsApartAt !== null && last.t - this.legsApartAt <= APART_FOR;
    if (apart && alone && t - last.t <= BENT_HOLD) {
      // The picture's against the picture's, the 3D against the 3D: the two read one knee up to 20 degrees apart.
      const straighter = flat !== null && last.flat !== null ? flat - last.flat : world - last.world;
      if (straighter > BENT_GAP) return null;
    }
    this.bentLast = { t, flat, world };
    return found;
  }

  /** Each arm's way round its own shoulder (`ARM_WAYS`), from the 3D points, in the body's own frame: along the trunk, and out of the chest, square
   *  to it and to the line of the shoulders. What lies to the side is left out, so a wide grip goes the same way round as a narrow one. On
   *  the picture only where the picture itself gives that upper arm, its lean within a joint's limit of the 3D points': the 3D reading
   *  alone begins no rep. */
  private waysNow(t: number, world: readonly (Vec | null)[], readings: ReadonlyMap<MeasureName, Reading>): readonly Reading[] {
    const none: Reading = { flat: null, world: null, shown: null, off: null };
    const ls = world[KP.left_shoulder] ?? null;
    const rs = world[KP.right_shoulder] ?? null;
    const lh = world[KP.left_hip] ?? null;
    const rh = world[KP.right_hip] ?? null;
    const up = ls === null || rs === null || lh === null || rh === null ? null : unit([ls[0] + rs[0] - lh[0] - rh[0], ls[1] + rs[1] - lh[1] - rh[1], ls[2] + rs[2] - lh[2] - rh[2]]);
    const line = ls === null || rs === null ? null : minus(ls, rs);
    const along = up === null || line === null ? 0 : dot(line, up);
    const left = up === null || line === null ? null : unit([line[0] - along * up[0], line[1] - along * up[1], line[2] - along * up[2]]);
    if (up === null || left === null) return ARM_WAYS.map(() => none);
    const ahead: Vec = [left[1] * up[2] - left[2] * up[1], left[2] * up[0] - left[0] * up[2], left[0] * up[1] - left[1] * up[0]];
    return ARM_WAYS.map((arm, k) => {
      const shoulder = world[arm.side.shoulder] ?? null;
      const hand = world[arm.side.wrist] ?? null;
      if (shoulder === null || hand === null) return none;
      const v = minus(hand, shoulder);
      let at = Math.atan2(dot(v, ahead), -dot(v, up)) * DEG;
      const last = this.waysLast[k] ?? null;
      if (last !== null && t - last.t <= WAY_HOLD) at += 360 * Math.round((last.at - at) / 360);
      else if (at < WAY_FIRST) at += 360;
      if (at < WAY_LEAST) at += 360;
      else if (at > WAY_MOST) at -= 360;
      this.waysLast[k] = { t, at };
      const lean = readings.get(arm.lean) ?? none;
      return { flat: lean.flat === null ? null : at, world: at, shown: lean.shown, off: lean.off };
    });
  }

  next(body: SteadyBody): MeasuredBody {
    const { t, aspect, size: perMetre, points, fresh } = body;
    const limits = this.limits;
    if (fresh || (this.lastT !== null && t < this.lastT)) {
      this.armsLast = ARMS.map(() => null);
      this.elbowsLast = ARMS.map(() => null);
      this.straighterGiven = [];
      this.bentLast = null;
      this.legsApartAt = null;
      this.waysLast = ARM_WAYS.map(() => null);
      this.lengths = new Map();
      this.flatFloor.reset();
      this.worldFloor.reset();
      for (const m of [this.straightLegs, this.anyLegs, this.trunks]) m.clear();
    }
    this.lastT = t;

    // Each part's own length in 3D, the middle of the last few seconds.
    const world: (Vec | null)[] = points.map((p) => (p === null ? null : p.world));
    const middles = new Map<number, number>();
    for (const [a, b] of PARTS) {
      const key = partKey(a, b);
      const memory = this.lengths.get(key) ?? new Memory();
      this.lengths.set(key, memory);
      memory.forget(t - limits.lengthMemory);
      const p = world[a] ?? null;
      const q = world[b] ?? null;
      if (p !== null && q !== null) memory.add(t, size(minus(p, q)));
      const middle = memory.median();
      if (middle !== null) middles.set(key, middle);
    }
    const length = (key: number): number | null => middles.get(key) ?? null;
    const { leg, trunk } = this.own(t, world);

    // Which way is down, in 3D and as the picture shows it.
    const down = body.down === null ? null : unit(body.down);
    const flatDown = down === null ? null : unit([down[0], down[1], 0]);
    const downShown = down === null ? 0 : Math.hypot(down[0], down[1]);

    // The flat picture, in picture heights; and the 3D points placed where the picture has the
    // body, so the floor stays put while the body moves over it.
    const flat: (Vec | null)[] | null = perMetre === null ? null : points.map((p) => (p === null ? null : [p.x * aspect, p.y, 0]));
    const offset = flat === null || perMetre === null ? null : placement(flat, world, perMetre);
    const placed: (Vec | null)[] = offset === null ? world : world.map((w) => (w === null ? null : [w[0] + offset[0], w[1] + offset[1], w[2]]));

    const drops = footDrops(world, down);
    const knees = SIDES.flatMap((side) => {
      const hip = world[side.hip] ?? null;
      const knee = world[side.knee] ?? null;
      const ankle = world[side.ankle] ?? null;
      const angle = hip === null || knee === null || ankle === null ? null : between(minus(hip, knee), minus(ankle, knee));
      return angle === null ? [] : [angle];
    });
    const tall = knees.length > 0 && knees.every((a) => a >= 180 - limits.straightKnee);
    const lift = leg === null ? null : limits.footLift * leg;
    const flatSpace =
      flat === null || perMetre === null
        ? null
        : new Space(flat, flatDown, this.flatFloor.next(t, lowestFeet(flat, flatDown), drops, perMetre, perMetre, hipsAlong(flat, flatDown), lift, limits, tall), perMetre, leg, trunk, {
            length,
            world,
            downShown,
          }, [aspect / 2, 0.5, 0]);
    // Without the body placed on the picture the 3D points have no floor: their heights wait.
    const worldFloor =
      offset === null || perMetre === null ? null : this.worldFloor.next(t, lowestFeet(placed, down), drops, perMetre, 1, hipsAlong(placed, down), lift, limits, tall);
    const middle: Vec | null = offset === null || perMetre === null ? null : [aspect / 2 / perMetre, 0.5 / perMetre, 0];
    const worldSpace = new Space(placed, down, worldFloor, 1, leg, trunk, null, middle);

    const readings = new Map<MeasureName, Reading>();
    for (const m of [...DEFS, ...FOOT_DEFS, ...PICTURE_DEFS]) {
      const measure: Measure = m;
      const inWorld = finite(measure.of(worldSpace));
      let onPicture: number | null = null;
      let shown: number | null = null;
      let off: number | null = null;
      if (flatSpace !== null) {
        flatSpace.reset();
        const read = finite(measure.of(flatSpace));
        if (read !== null) {
          shown = flatSpace.shown;
          const check = measure.check;
          const [flatCheck, worldCheck] = check === undefined ? [read, inWorld] : [finite(check(flatSpace)), finite(check(worldSpace))];
          if (flatCheck !== null && worldCheck !== null && inWorld !== null) off = Math.abs(flatCheck - worldCheck);
          const limit = measure.unit === "degrees" ? limits.angle : limits.length;
          if (shown >= limits.shown && off !== null && off <= limit) onPicture = read;
        }
      }
      readings.set(m.name, { flat: onPicture, world: inWorld, shown, off });
    }
    const ways = this.waysNow(t, world, readings);
    ARM_WAYS.forEach((arm, k) => {
      const way = ways[k];
      if (way !== undefined) readings.set(arm.name, way);
    });
    for (const b of BOTH_SIDES) readings.set(b.name, bothSides(b.sides.flatMap((s) => readings.get(s) ?? [])));
    const higher = this.higherNow(t, readings);
    const none: Reading = { flat: null, world: null, shown: null, off: null };
    readings.set("higher upper arm lean", higher?.lean ?? none);
    readings.set("higher arm elbow", higher?.elbow ?? none);
    readings.set("straighter elbow", this.straighterNow(t, readings));
    const bent = this.bentNow(t, readings);
    readings.set("more bent knee", bent?.knee ?? none);
    readings.set("more bent knee thigh lean", bent?.thigh ?? none);
    return { t, leg, trunk, onFloor: flatSpace !== null && this.flatFloor.settled, readings, fresh };
  }

  /** The body's own leg and trunk, metres: the middle of every reading of them in the last `ownMemory`, each side seen in
   *  a frame one reading, the leg only while its knee is within `straightKnee` of straight (until it has been seen so,
   *  every reading of it). They do not change while the body is followed, so they never follow the last few seconds:
   *  side on, the far leg is seen now and then, and short, at the bottom of a squat. */
  private own(t: number, world: readonly (Vec | null)[]): { leg: number | null; trunk: number | null } {
    const limits = this.limits;
    const memories = [this.straightLegs, this.anyLegs, this.trunks];
    const newest = Math.max(...memories.map((m) => m.newest() ?? Number.NEGATIVE_INFINITY));
    if (t - newest > limits.lengthMemory) for (const m of memories) m.clear();
    for (const m of memories) m.forget(t - limits.ownMemory);
    for (const s of SIDES) {
      const hip = world[s.hip] ?? null;
      const knee = world[s.knee] ?? null;
      const ankle = world[s.ankle] ?? null;
      const shoulder = world[s.shoulder] ?? null;
      if (hip !== null && knee !== null && ankle !== null) {
        const leg = size(minus(hip, knee)) + size(minus(ankle, knee));
        this.anyLegs.add(t, leg);
        const angle = between(minus(hip, knee), minus(ankle, knee));
        if (angle !== null && angle >= 180 - limits.straightKnee) this.straightLegs.add(t, leg);
      }
      if (hip !== null && shoulder !== null) this.trunks.add(t, size(minus(shoulder, hip)));
    }
    return { leg: this.straightLegs.median() ?? this.anyLegs.median(), trunk: this.trunks.median() };
  }
}

function finite(v: number | null): number | null {
  return v !== null && Number.isFinite(v) ? v : null;
}

/** Where the picture has the body's 3D origin, metres across and down the picture: the mean,
 *  over the used points, of where the picture puts each less where the 3D points put it. */
function placement(flat: readonly (Vec | null)[], world: readonly (Vec | null)[], perMetre: number): Vec | null {
  let x = 0;
  let y = 0;
  let n = 0;
  flat.forEach((p, i) => {
    const w = world[i] ?? null;
    if (p === null || w === null) return;
    x += p[0] / perMetre - w[0];
    y += p[1] / perMetre - w[1];
    n++;
  });
  return n === 0 ? null : [x / n, y / n, 0];
}
