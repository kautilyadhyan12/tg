// Each mistake the camera checks, drawn onto a real good-form squat (spec Part 2 §12.5: "each mistake video fires its
// own mistake and plays its own line, and no other"; ROADMAP 52b-ii-a). Kd's folder holds no video of a squat done
// wrong, so the mistake is drawn on the body the model saw, the way the jumps of 52a-ii-a were: the 3D points are moved
// as the mistake moves the body, and each picture point by how far its 3D place moves on the picture through a phone's
// usual lens (replays.ts `fromCamera`, `project`), so the picture and the 3D points tell the same story and the body
// check sees a body it can believe. The mistake grows with the knees' bend: none standing tall, all of it at the bottom.
// Its size may differ from rep to rep (`Size`, by the frame's time), so each rep can be drawn just past its own line.
//
// What each drawing does, in words Kd can read:
//   - leaning further forward: everything above the hips (the trunk, the head and the arms) turned forward about the
//     hips by the angle given, the way the person faces;
//   - knees caving in: each knee carried towards the other by the distance given, the feet where they were;
//   - the elbows drifting forward (54m-i-b): each upper arm, with its forearm and hand, turned forward about its shoulder by
//     the angle given, the way the hand lies; it grows with that elbow's bend (`curlOf`), none with the arm straight, all of
//     it curled, so a curl's upper arm swings forward as it curls up and comes back as it is lowered.
import type { ExerciseCamera, Movement, MovementFrame, SeenPerson } from "@app/shared/movement";
import type { Video } from "./bodyCheck.js";
import { LEAD_IN, runMovement } from "./movementCheck.js";
import { focalOf, fromCamera, project, type V3 } from "./replays.js";

type Frames = readonly MovementFrame[];
type World = NonNullable<SeenPerson["world"]>;
/** How big the mistake is drawn in the frame at this time (the video's own clock, ms): degrees or metres. */
export type Size = (t: number) => number;

/** A size for each rep, from 0.3 s before it begins to 0.3 s after it is back up (the video's own clock), and none
 *  elsewhere. */
export function perRep(reps: readonly { readonly start: number; readonly end: number; readonly size: number }[], margin = 300): Size {
  return (t) => reps.find((r) => t >= r.start - margin && t <= r.end + margin)?.size ?? 0;
}

const HIP = [23, 24] as const;
const KNEE = [25, 26] as const;
const ANKLE = [27, 28] as const;
/** Every point above the hips: the face, the shoulders, the arms and hands. */
const ABOVE_HIPS = Array.from({ length: 23 }, (_, i) => i);

/** The knees straight at this (the less bent of the two in 3D, degrees) or more, the drawing adds nothing; bent to
 *  `FULL` or more, all of it. */
const STRAIGHT = 170;
const FULL = 100;

const minus = (a: readonly number[], b: readonly number[]): V3 => [(a[0] ?? 0) - (b[0] ?? 0), (a[1] ?? 0) - (b[1] ?? 0), (a[2] ?? 0) - (b[2] ?? 0)];
const plus = (a: readonly number[], b: readonly number[]): V3 => [(a[0] ?? 0) + (b[0] ?? 0), (a[1] ?? 0) + (b[1] ?? 0), (a[2] ?? 0) + (b[2] ?? 0)];
const times = (a: readonly number[], k: number): V3 => [(a[0] ?? 0) * k, (a[1] ?? 0) * k, (a[2] ?? 0) * k];
const dot = (a: readonly number[], b: readonly number[]): number => (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);
const cross = (a: readonly number[], b: readonly number[]): V3 => [
  (a[1] ?? 0) * (b[2] ?? 0) - (a[2] ?? 0) * (b[1] ?? 0),
  (a[2] ?? 0) * (b[0] ?? 0) - (a[0] ?? 0) * (b[2] ?? 0),
  (a[0] ?? 0) * (b[1] ?? 0) - (a[1] ?? 0) * (b[0] ?? 0),
];
const unit = (a: readonly number[]): V3 | null => {
  const n = Math.sqrt(dot(a, a));
  return n > 0 ? times(a, 1 / n) : null;
};
const middle = (a: readonly number[], b: readonly number[]): V3 => times(plus(a, b), 0.5);

function angle(a: readonly number[], b: readonly number[], c: readonly number[]): number {
  const u = minus(a, b);
  const v = minus(c, b);
  const d = Math.sqrt(dot(u, u) * dot(v, v));
  return d > 0 ? (Math.acos(Math.max(-1, Math.min(1, dot(u, v) / d))) * 180) / Math.PI : 180;
}

/** How far through its bend the body is, 0 to 1, from the less bent knee in 3D. */
export function bendOf(world: World): number {
  const knees = [0, 1].map((s) => {
    const h = world[HIP[s as 0 | 1]];
    const k = world[KNEE[s as 0 | 1]];
    const a = world[ANKLE[s as 0 | 1]];
    return h === undefined || k === undefined || a === undefined ? 180 : angle(h, k, a);
  });
  return Math.min(1, Math.max(0, (STRAIGHT - Math.max(...knees)) / (STRAIGHT - FULL)));
}

/** A point turned about `axis` (a unit vector) through `about` by `radians`. */
function turnedAbout(p: readonly number[], about: readonly number[], axis: readonly number[], radians: number): V3 {
  const v = minus(p, about);
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  const turned = plus(plus(times(v, c), times(cross(axis, v), s)), times(axis, dot(axis, v) * (1 - c)));
  return plus(about, turned);
}

/** The frames with each body moved by `move` in 3D (its world points and how far through its bend it is, `bendBy`, the
 *  knees' unless said; "down" in the same axes) and on the picture by how far each moved point's 3D place moves there. A
 *  frame with no 3D points, or not placed, or not bent at all, is left as it was. Only the person the model follows is
 *  moved. */
export function drawn(frames: Frames, move: (world: World, bend: number, down: V3, t: number) => World, bendBy: (world: World) => number = bendOf): MovementFrame[] {
  const first = frames[0];
  if (first === undefined) return [];
  const focal = focalOf(first.aspect);
  const placed = fromCamera(frames, focal);
  return frames.map((f, k) => {
    const p = f.people[0];
    const q = placed[k] ?? null;
    if (p === undefined || p.world === null || q === null) return f;
    const bend = bendBy(p.world);
    if (bend === 0) return f;
    const down: V3 = f.down === null ? [0, 1, 0] : [f.down[0], f.down[1], f.down[2]];
    const world = move(p.world, bend, down, f.t);
    const points = p.points.map(([x, y, z, v, pr], i): SeenPerson["points"][number] => {
      const at = q[i];
      const was = p.world?.[i];
      const now = world[i];
      if (at === undefined || was === undefined || now === undefined) return [x, y, z, v, pr];
      const from = project(at, f.aspect, focal);
      const to = project(plus(at, minus(now, was)), f.aspect, focal);
      return [x + to[0] - from[0], y + to[1] - from[1], z, v, pr];
    });
    return { ...f, people: [{ points, world }, ...f.people.slice(1)] };
  });
}

/** The body above the hips turned by `degrees` about the line through them, further from upright or nearer it, as far as `bendBy` says;
 *  the arms turned with it, or only carried by their shoulder, still pointing where they did (`arms`: a weight hangs straight down). */
function trunkTurned(degrees: Size, towards: "level" | "upright", bendBy: (world: World) => number, arms: "turned" | "carried" = "turned") {
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, bend, down, t) => {
        const l = world[HIP[0]];
        const r = world[HIP[1]];
        const ls = world[11];
        const rs = world[12];
        if (l === undefined || r === undefined || ls === undefined || rs === undefined) return world;
        const hips = middle(l, r);
        const axis = unit(minus(r, l));
        if (axis === null) return world;
        const trunk = minus(middle(ls, rs), hips);
        const up = times(down, -1);
        const radians = (degrees(t) * bend * Math.PI) / 180;
        const leanOf = (a: number): number => angle(plus(up, hips), hips, turnedAbout(plus(hips, trunk), hips, axis, a));
        const way = leanOf(radians) >= leanOf(-radians) === (towards === "level") ? 1 : -1;
        const shoulderOf = (i: number): number | null => (arms === "turned" ? null : ([0, 1] as const).flatMap((s) => (i === ELBOW[s] || HAND[s].some((h) => h === i) ? [SHOULDER[s]] : []))[0] ?? null);
        return world.map((w, i): V3 => {
          if (!ABOVE_HIPS.includes(i)) return [w[0], w[1], w[2]];
          const by = shoulderOf(i);
          const shoulder = by === null ? undefined : world[by];
          return shoulder === undefined ? turnedAbout(w, hips, axis, way * radians) : plus(w, minus(turnedAbout(shoulder, hips, axis, way * radians), shoulder));
        });
      },
      bendBy,
    );
}

/** Leaning further forward by `degrees` at the bottom. */
export function leanForward(degrees: Size) {
  return trunkTurned(degrees, "level", bendOf);
}

/** Standing up by `degrees` as the arm pulls (54o-i, a bent-over row): the trunk comes nearer upright as the elbow bends, the arms
 *  carried with the shoulders. */
export function standUpPulling(degrees: Size) {
  return trunkTurned(degrees, "upright", (world) => Math.max(...curlOf(world)), "carried");
}

/** The hips lifted off the bench as the legs curl (54r, a lying leg curl): the trunk of somebody lying face down tilted by `degrees`,
 *  head down, as far as the knees are bent. */
export function hipsLifted(degrees: Size) {
  return trunkTurned(degrees, "level", bendOf);
}

/** Leaning further back by `degrees` as the arms pull (54o-ii, a lat pulldown): the trunk goes further from upright as the elbows bend, the
 *  arms carried with the shoulders. */
export function leanBackPulling(degrees: Size) {
  return trunkTurned(degrees, "level", (world) => Math.max(...curlOf(world)), "carried");
}

/** Standing nearer upright by `degrees` all through, the arms carried with the shoulders (54o-ii, round one, H3). No mistake: a proper
 *  straight-arm pulldown from the small end of the lean its research file asks for. */
export function moreUpright(degrees: Size) {
  return trunkTurned(degrees, "upright", () => 1, "carried");
}

/** Everything below the hips: the knees, ankles, heels and toes. */
const BELOW_HIPS: readonly number[] = [25, 26, 27, 28, 29, 30, 31, 32];

/** Both legs swung forward by `degrees` about the hips as the arms bend (54q-ii, a dip kicked up): the thighs further from where they hang. */
export function legsSwung(degrees: Size) {
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, bend, down, t) => {
        const l = world[HIP[0]];
        const r = world[HIP[1]];
        const lk = world[KNEE[0]];
        const rk = world[KNEE[1]];
        if (l === undefined || r === undefined || lk === undefined || rk === undefined) return world;
        const axis = unit(minus(r, l));
        if (axis === null) return world;
        const hips = middle(l, r);
        const knees = middle(lk, rk);
        const radians = (degrees(t) * bend * Math.PI) / 180;
        const leanOf = (a: number): number => angle(plus(down, hips), hips, turnedAbout(knees, hips, axis, a));
        const way = leanOf(radians) >= leanOf(-radians) ? 1 : -1;
        return world.map((w, i): V3 => (BELOW_HIPS.includes(i) ? turnedAbout(w, hips, axis, way * radians) : [w[0], w[1], w[2]]));
      },
      (world) => Math.max(...curlOf(world)),
    );
}

/** How far the legs are up, 0 to 1, from the less folded hip in 3D: 0 with the thigh in line with the trunk, 1 from square to it. */
function foldOf(world: World): number {
  const hips = ([0, 1] as const).map((s) => {
    const [shoulder, hip, knee] = [world[SHOULDER[s]], world[HIP[s]], world[KNEE[s]]];
    return shoulder === undefined || hip === undefined || knee === undefined ? 180 : angle(shoulder, hip, knee);
  });
  return Math.min(1, Math.max(0, (170 - Math.max(...hips)) / 80));
}

/** Each shin and foot let down by `degrees` about its knee as the legs go up (54q-i, a straight-leg raise done with the knees bent): the
 *  way that brings the shin nearer hanging. */
export function kneesBent(degrees: Size) {
  const below = [
    [27, 29, 31],
    [28, 30, 32],
  ] as const;
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, bend, down, t) => {
        const l = world[HIP[0]];
        const r = world[HIP[1]];
        const axis = l === undefined || r === undefined ? null : unit(minus(r, l));
        if (axis === null) return world;
        const radians = (degrees(t) * bend * Math.PI) / 180;
        const ways = ([0, 1] as const).map((s) => {
          const [knee, ankle] = [world[KNEE[s]], world[ANKLE[s]]];
          if (knee === undefined || ankle === undefined) return null;
          const leanOf = (a: number): number => angle(plus(down, knee), knee, turnedAbout(ankle, knee, axis, a));
          return { knee, way: leanOf(radians) <= leanOf(-radians) ? 1 : -1 };
        });
        return world.map((w, i): V3 => {
          const side = ways[below.findIndex((b) => b.some((j) => j === i))];
          return side === undefined || side === null ? [w[0], w[1], w[2]] : turnedAbout(w, side.knee, axis, side.way * radians);
        });
      },
      foldOf,
    );
}

/** Each knee carried towards the other by `metres` at the bottom. */
export function kneesIn(metres: Size) {
  return (frames: Frames): MovementFrame[] =>
    drawn(frames, (world, bend, _down, t) => {
      const l = world[KNEE[0]];
      const r = world[KNEE[1]];
      if (l === undefined || r === undefined) return world;
      const inward = unit(minus(r, l));
      if (inward === null) return world;
      return world.map((w, i): V3 => {
        if (i === KNEE[0]) return plus(w, times(inward, metres(t) * bend));
        if (i === KNEE[1]) return plus(w, times(inward, -metres(t) * bend));
        return [w[0], w[1], w[2]];
      });
    });
}

const SHOULDER = [11, 12] as const;
const ELBOW = [13, 14] as const;
/** Each arm's wrist and hand points (wrist, little finger, first finger, thumb), carried with the forearm. */
const HAND = [
  [15, 17, 19, 21],
  [16, 18, 20, 22],
] as const;
/** An elbow straight at this (degrees, in 3D) or more, the elbows' drawing adds nothing; bent to `CURLED` or less, all of
 *  it: Kd's curlers hang at 160 to 175 and curl to 40 to 70. */
const ARM_STRAIGHT = 160;
const CURLED = 70;

/** How far through its curl each arm is, 0 to 1, from that elbow's angle in 3D; 0 where the arm is not seen. */
export function curlOf(world: World): [number, number] {
  const of = (s: 0 | 1): number => {
    const sh = world[SHOULDER[s]];
    const el = world[ELBOW[s]];
    const wr = world[HAND[s][0]];
    return sh === undefined || el === undefined || wr === undefined ? 0 : Math.min(1, Math.max(0, (ARM_STRAIGHT - angle(sh, el, wr)) / (ARM_STRAIGHT - CURLED)));
  };
  return [of(0), of(1)];
}

/** Each elbow drifting forward by `degrees` with that arm curled up (`curlOf`): the upper arm, forearm and hand turned
 *  about the shoulder, about the line through both shoulders, the way that carries the elbow towards where the hand
 *  lies in front of it. */
export function elbowsForward(degrees: Size) {
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, _bend, down, t) => {
        const ls = world[SHOULDER[0]];
        const rs = world[SHOULDER[1]];
        if (ls === undefined || rs === undefined) return world;
        const axis = unit(minus(rs, ls));
        if (axis === null) return world;
        const ahead = unit(cross(axis, down));
        if (ahead === null) return world;
        const curls = curlOf(world);
        const out = world.map((w): V3 => [w[0], w[1], w[2]]);
        for (const s of [0, 1] as const) {
          const sh = world[SHOULDER[s]];
          const el = world[ELBOW[s]];
          const wr = world[HAND[s][0]];
          const curl = curls[s];
          if (sh === undefined || el === undefined || wr === undefined || curl === 0) continue;
          // Forward is where the hand lies in front of the elbow as the arm curls.
          const forward = dot(minus(wr, el), ahead) >= 0 ? ahead : times(ahead, -1);
          const radians = (degrees(t) * curl * Math.PI) / 180;
          const way = dot(minus(turnedAbout(el, sh, axis, radians), el), forward) >= dot(minus(turnedAbout(el, sh, axis, -radians), el), forward) ? 1 : -1;
          for (const i of [ELBOW[s], ...HAND[s]]) {
            const w = world[i];
            if (w !== undefined) out[i] = turnedAbout(w, sh, axis, way * radians);
          }
        }
        return out;
      },
      (world) => Math.max(...curlOf(world)),
    );
}

/** How far half way down each arm is, 0 to 1, from the angle at that shoulder in 3D, hip to shoulder to elbow: all of it with the arm half
 *  way between up in front and down by the side, none at either end. */
function halfDown(world: World, s: 0 | 1): number {
  const [hip, sh, el] = [world[HIP[s]], world[SHOULDER[s]], world[ELBOW[s]]];
  return hip === undefined || sh === undefined || el === undefined ? 0 : Math.sin(Math.PI * Math.min(1, Math.max(0, (angle(hip, sh, el) - 15) / 120)));
}

/** Each elbow bent by `degrees` more half way through the pull and straight again at its end (54o-ii, a straight-arm pulldown done as a
 *  triceps pushdown): the forearm and hand turned up about the elbow, in the plane of the arm and "down". */
export function elbowsBentPulling(degrees: Size) {
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, _bend, down, t) => {
        const out = world.map((w): V3 => [w[0], w[1], w[2]]);
        for (const s of [0, 1] as const) {
          const [sh, el, wr] = [world[SHOULDER[s]], world[ELBOW[s]], world[HAND[s][0]]];
          if (sh === undefined || el === undefined || wr === undefined) continue;
          const axis = unit(cross(minus(el, sh), down));
          if (axis === null) continue;
          const radians = (degrees(t) * halfDown(world, s) * Math.PI) / 180;
          const up = (r: number): number => -dot(minus(turnedAbout(wr, el, axis, r), el), down);
          const way = up(radians) >= up(-radians) ? 1 : -1;
          for (const i of HAND[s]) {
            const w = world[i];
            if (w !== undefined) out[i] = turnedAbout(w, el, axis, way * radians);
          }
        }
        return out;
      },
      (world) => Math.max(halfDown(world, 0), halfDown(world, 1)),
    );
}

/** Each elbow let drop by `degrees` as the arm pulls (54o-ii, a face pull become a row): the upper arm turned down about its shoulder, the
 *  forearm and hand carried with the elbow, growing with the elbow's bend (`curlOf`). */
export function elbowsDropped(degrees: Size) {
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, _bend, down, t) => {
        const out = world.map((w): V3 => [w[0], w[1], w[2]]);
        const curls = curlOf(world);
        for (const s of [0, 1] as const) {
          const [sh, el] = [world[SHOULDER[s]], world[ELBOW[s]]];
          if (sh === undefined || el === undefined) continue;
          const axis = unit(cross(minus(el, sh), down));
          if (axis === null) continue;
          const radians = (degrees(t) * curls[s] * Math.PI) / 180;
          const low = (r: number): number => dot(minus(turnedAbout(el, sh, axis, r), sh), down);
          const by = minus(turnedAbout(el, sh, axis, low(radians) >= low(-radians) ? radians : -radians), el);
          for (const i of [ELBOW[s], ...HAND[s]]) {
            const w = world[i];
            if (w !== undefined) out[i] = plus(w, by);
          }
        }
        return out;
      },
      (world) => Math.max(...curlOf(world)),
    );
}

/** How far each upper arm is raised from hanging, 0 to 1, in 3D: none within 20 degrees of hanging, all of it at level or higher. */
function raisedOf(world: World, down: readonly number[]): [number, number] {
  const of = (s: 0 | 1): number => {
    const [sh, el] = [world[SHOULDER[s]], world[ELBOW[s]]];
    return sh === undefined || el === undefined ? 0 : Math.min(1, Math.max(0, (angle(plus(down, sh), sh, el) - 20) / 70));
  };
  return [of(0), of(1)];
}
/** "Down" of a reference video, in the 3D points' own axes. */
const DOWN: V3 = [0, 1, 0];

/** Leaning back by `degrees` while the arms are up (54p, a halo): the trunk goes further from upright as the higher arm is raised, the arms
 *  carried with the shoulders. */
export function leanBackArmsUp(degrees: Size) {
  return trunkTurned(degrees, "level", (world) => Math.max(...raisedOf(world, DOWN)), "carried");
}

/** Each forearm let drop by `degrees` about its elbow as that arm is raised (54p): a reverse fly done as a row, or, `where` "behind", a pipe
 *  taken behind the head with the elbows bent, only while the hand is behind the shoulder. Towards hanging, and never past it. */
export function forearmsDropped(degrees: Size, where: "anywhere" | "behind" = "anywhere") {
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, _bend, down, t) => {
        const out = world.map((w): V3 => [w[0], w[1], w[2]]);
        const raised = raisedOf(world, down);
        const [ls, rs] = [world[SHOULDER[0]], world[SHOULDER[1]]];
        const ahead = ls === undefined || rs === undefined ? null : unit(cross(minus(ls, rs), times(down, -1)));
        for (const s of [0, 1] as const) {
          const [sh, el, wr] = [world[SHOULDER[s]], world[ELBOW[s]], world[HAND[s][0]]];
          if (sh === undefined || el === undefined || wr === undefined || ahead === null) continue;
          if (where === "behind" && dot(minus(wr, sh), ahead) >= 0) continue;
          const axis = unit(cross(minus(wr, el), down));
          if (axis === null) continue;
          const hangs = angle(plus(down, el), el, wr);
          const radians = (Math.min(hangs, degrees(t) * raised[s]) * Math.PI) / 180;
          const low = (r: number): number => dot(minus(turnedAbout(wr, el, axis, r), el), down);
          const way = low(radians) >= low(-radians) ? 1 : -1;
          for (const i of HAND[s]) {
            const w = world[i];
            if (w !== undefined) out[i] = turnedAbout(w, el, axis, way * radians);
          }
        }
        return out;
      },
      (world) => Math.max(...raisedOf(world, DOWN)),
    );
}

/** Both arms swung round the shoulders by `degrees` from where they are, whole (54p): forward and up where positive, on over the head and down
 *  behind past 180. No mistake: arm circles, a raise, or a pass-through, drawn on somebody standing with the arms down. */
export function armsSwung(degrees: Size) {
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, _bend, down, t) => {
        const [ls, rs] = [world[SHOULDER[0]], world[SHOULDER[1]]];
        const axis = ls === undefined || rs === undefined ? null : unit(minus(ls, rs));
        const ahead = axis === null ? null : unit(cross(axis, times(down, -1)));
        if (axis === null || ahead === null) return world;
        const way = dot(turnedAbout(down, [0, 0, 0], axis, 0.1), ahead) >= 0 ? 1 : -1;
        const out = world.map((w): V3 => [w[0], w[1], w[2]]);
        for (const s of [0, 1] as const) {
          const sh = world[SHOULDER[s]];
          if (sh === undefined) continue;
          for (const i of [ELBOW[s], ...HAND[s]]) {
            const w = world[i];
            if (w !== undefined) out[i] = turnedAbout(w, sh, axis, (way * degrees(t) * Math.PI) / 180);
          }
        }
        return out;
      },
      () => 1,
    );
}

/** Both arms held `degrees` higher in front all through (lower where negative), as a machine whose handles start higher or lower asks
 *  (54o-i, round one, H1): each arm turned whole about its shoulder, about the line through both shoulders. No mistake: a proper rep
 *  on another machine than the videos'. */
export function armsRaised(degrees: number) {
  return (frames: Frames): MovementFrame[] =>
    drawn(
      frames,
      (world, _bend, down) => {
        const ls = world[SHOULDER[0]];
        const rs = world[SHOULDER[1]];
        const axis = ls === undefined || rs === undefined ? null : unit(minus(rs, ls));
        const ahead = axis === null ? null : unit(cross(axis, down));
        if (axis === null || ahead === null) return world;
        const out = world.map((w): V3 => [w[0], w[1], w[2]]);
        // Forward is where the hands lie in front of the elbows; higher turns a hanging arm that way.
        const hands = ([0, 1] as const).reduce<number>((sum, s) => sum + dot(minus(world[HAND[s][0]] ?? [], world[ELBOW[s]] ?? []), ahead), 0);
        const forward = hands >= 0 ? ahead : times(ahead, -1);
        const radians = (degrees * Math.PI) / 180;
        const way = dot(turnedAbout(down, [0, 0, 0], axis, Math.abs(radians)), forward) >= 0 ? 1 : -1;
        for (const s of [0, 1] as const) {
          const sh = world[SHOULDER[s]];
          if (sh === undefined) continue;
          for (const i of [ELBOW[s], ...HAND[s]]) {
            const w = world[i];
            if (w !== undefined) out[i] = turnedAbout(w, sh, axis, way * radians);
          }
        }
        return out;
      },
      () => 1,
    );
}

/** The body's own trunk in 3D, metres: the middle over the video of its shoulders' middle to its hips' middle. */
export function trunkOf(frames: Frames): number {
  const lengths = frames.flatMap((f) => {
    const w = f.people[0]?.world ?? null;
    const [ls, rs, lh, rh] = [w?.[11], w?.[12], w?.[HIP[0]], w?.[HIP[1]]];
    if (ls === undefined || rs === undefined || lh === undefined || rh === undefined) return [];
    const d = minus(middle(ls, rs), middle(lh, rh));
    return [Math.sqrt(dot(d, d))];
  });
  const sorted = [...lengths].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
}

/** One rep of a good-form video with a mistake drawn on it, as the judge then read it. */
export interface DrawnRep {
  /** When the rep was, in the video's own clock, ms, as filmed. */
  readonly start: number;
  readonly end: number;
  /** The mistake's reading as filmed, the reading it was drawn to, the size that drew it, and the reading drawn. */
  readonly filmed: number;
  readonly target: number;
  readonly size: number;
  readonly reading: number | null;
  /** The drawn rep's verdict, the rule that decided it, its words for the screen, and the mistakes marked made in it;
   *  null verdict when no drawn rep overlaps it. */
  readonly verdict: string | null;
  readonly rule: string | null;
  readonly reason: string | null;
  readonly made: readonly string[];
}

const overlap = (a: { start: number; end: number }, b: { start: number; end: number }): number => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

/**
 * Every counted rep of a good-form video whose reading of `id` the judge saw, drawn to read `target`: `draw` makes the
 * frames for a size per rep (`perRep`). Each rep's size is searched between 0 and `most`, in up to eight tries, each the
 * size the last two tries point to, kept inside what is known to fall short and what is known to pass (halved when it
 * would leave it), until the reading lies within `near` of the target. A rep the judge no longer sees, or no longer
 * counts, is taken as drawn too far; with `want` "refused", a rep refused for the mistake (the chest past "chest up") is
 * read as a counted one is, and the search aims at it. `drawFrom`: the counted reps before this one are left as filmed
 * (a refused rep is told its words only once the set has counted one). The drawn reps are paired with the filmed ones by
 * when they were.
 */
export function drawnTo(
  movement: Movement,
  exercise: ExerciseCamera,
  video: Video,
  id: string,
  draw: (size: Size) => (frames: Frames) => MovementFrame[],
  target: number,
  most: number,
  near: number,
  want: "counted" | "refused" = "counted",
  drawFrom = 0,
): DrawnRep[] {
  const readOf = (r: { form: readonly { mistake: string; reading: number | null }[] }): number | null => r.form.find((f) => f.mistake === id)?.reading ?? null;
  const mistake = exercise.mistakes.find((m) => m.id === id);
  const up = mistake?.camera === "checked" && mistake.atMost !== undefined;
  const filmed = runMovement(movement, video, exercise)
    .reps.filter((r) => r.verdict === "counted")
    .slice(drawFrom)
    .flatMap((r) => {
      const v = readOf(r);
      return v === null ? [] : [{ start: r.start - LEAD_IN, end: r.end - LEAD_IN, filmed: v }];
    });
  // How far past the target a reading is, the way the mistake's line points: below 0 short of it.
  const past = (v: number): number => (up ? v - target : target - v);
  const low = filmed.map((r) => ({ size: 0, f: past(r.filmed) }));
  const high = filmed.map(() => ({ size: most, f: Number.POSITIVE_INFINITY }));
  let sizes = filmed.map(() => most / 4);
  let out: DrawnRep[] = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    const frames = draw(perRep(filmed.map((r, k) => ({ ...r, size: sizes[k] ?? 0 }))))(video.frames);
    const run = runMovement(movement, { ...video, frames }, exercise).reps.map((r) => ({ ...r, start: r.start - LEAD_IN, end: r.end - LEAD_IN }));
    out = filmed.map((r, k) => {
      const own = run.reduce<(typeof run)[number] | undefined>((top, x) => (overlap(r, x) > (top === undefined ? 0 : overlap(r, top)) ? x : top), undefined);
      return {
        ...r,
        target,
        size: sizes[k] ?? 0,
        reading: own === undefined ? null : readOf(own),
        verdict: own?.verdict ?? null,
        rule: own?.rule ?? null,
        reason: own?.reason ?? null,
        made: own === undefined ? [] : own.form.filter((f) => f.status === "made").map((f) => f.mistake),
      };
    });
    const judged = (r: DrawnRep): boolean => (r.verdict === "counted" || r.verdict === want) && r.reading !== null;
    const landed = (r: DrawnRep): boolean => r.verdict === want && r.reading !== null && Math.abs(r.reading - target) <= near;
    if (out.every(landed)) break;
    sizes = out.map((r, k) => {
      const size = sizes[k] ?? 0;
      const lo = low[k];
      const hi = high[k];
      if (lo === undefined || hi === undefined) return size;
      if (landed(r)) return size;
      const f = judged(r) && r.reading !== null ? past(r.reading) : Number.POSITIVE_INFINITY;
      if (f < 0) low[k] = { size, f };
      else high[k] = { size, f };
      const a = low[k] ?? lo;
      const b = high[k] ?? hi;
      const guess = Number.isFinite(b.f) && b.f !== a.f ? a.size - (a.f * (b.size - a.size)) / (b.f - a.f) : (a.size + b.size) / 2;
      return guess > a.size && guess < b.size ? guess : (a.size + b.size) / 2;
    });
  }
  return out;
}
