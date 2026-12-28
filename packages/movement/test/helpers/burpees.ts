// What no video of Kd's shows, drawn onto his four people's real burpees (ROADMAP 54u): a person who stops in the plank and never lowers
// the chest, and one who gets up and goes over the bar without jumping, one foot always on the floor.
import { KP, type MovementFrame } from "@app/shared/movement";
import { lookAt } from "../../src/index.js";

/** When each jump over the bar begins and ends, both feet on the floor at either end, seconds of the video's own clock (read from the
 *  ankles picture by picture, 2026-12-28), for the videos drawn on: the man in grey is up and over too fast to draw on by hand. */
export const JUMPS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  burpee_bar_facing_1: [[6.45, 7.2], [10.15, 11.1], [13.95, 14.7]],
  burpee_bar_facing_3: [[4.95, 5.75], [8.35, 9.3]],
  burpee_bar_facing_4: [[2.5, 3.1], [7.6, 8.65]],
};

const middle = (xs: readonly number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
const y = (f: MovementFrame, i: number): number => f.people[0]?.points[i]?.[1] ?? 0;
const lowerFoot = (f: MovementFrame): number => Math.max(y(f, KP.left_ankle), y(f, KP.right_ankle));
const sizeOf = (frames: readonly MovementFrame[]): number =>
  middle(frames.flatMap((f) => { const p = f.people[0]; const look = p === undefined ? null : lookAt(p, f.aspect, f.t); return look === null ? [] : [look.size]; }));

/** Each jump taken out: the body carried down the picture until its lower foot stands on the floor, picture by picture, the other foot
 *  as high over it as it was. A step over the bar, as near as a real jump can be made to one. `rise`: that share of each jump kept. */
export function steppedOver(frames: readonly MovementFrame[], jumps: readonly (readonly [number, number])[], rise = 0): MovementFrame[] {
  return frames.map((f) => {
    const window = jumps.find(([a, b]) => f.t >= a * 1000 && f.t <= b * 1000);
    if (window === undefined) return f;
    const inside = frames.filter((x) => x.t >= window[0] * 1000 && x.t <= window[1] * 1000);
    const [first, last] = [inside[0], inside[inside.length - 1]];
    if (first === undefined || last === undefined || last.t === first.t) return f;
    const floor = lowerFoot(first) + ((lowerFoot(last) - lowerFoot(first)) * (f.t - first.t)) / (last.t - first.t);
    const down = Math.max(0, floor - lowerFoot(f)) * (1 - rise);
    return { ...f, people: f.people.map((p) => ({ ...p, points: p.points.map(([px, py, z, v, pr]): typeof p.points[number] => [px, py + down, z, v, pr]) })) };
  });
}

/** Each step's standing foot unread for `ms`, as the other foot is highest: side on, it stands behind the other leg or a plate. */
export function standingFootHidden(frames: readonly MovementFrame[], jumps: readonly (readonly [number, number])[], ms: number): MovementFrame[] {
  const LEFT = [KP.left_ankle, KP.left_heel, KP.left_foot_index];
  const RIGHT = [KP.right_ankle, KP.right_heel, KP.right_foot_index];
  const apart = (f: MovementFrame): number => y(f, KP.left_ankle) - y(f, KP.right_ankle);
  const steps = jumps.flatMap(([a, b]) => frames.filter((f) => f.t >= a * 1000 && f.t <= b * 1000).reduce<MovementFrame[]>((m, f) => (m[0] === undefined || Math.abs(apart(f)) > Math.abs(apart(m[0])) ? [f] : m), []));
  return frames.map((f) => {
    const step = steps.find((s) => Math.abs(f.t - s.t) <= ms / 2);
    if (step === undefined) return f;
    const hidden: readonly number[] = apart(step) > 0 ? LEFT : RIGHT;
    return { ...f, people: f.people.map((p) => ({ ...p, points: p.points.map(([px, py, z, v, pr], i): typeof p.points[number] => [px, py, z, hidden.includes(i) ? 0 : v, hidden.includes(i) ? 0 : pr]) })) };
  });
}

/** The chest never lowered: from the last picture before, the hands on the floor, the arms straight and the legs already out behind, to the
 *  first such after, the nearer of the two is held: a burpee stopped in the plank. Only where the picture shows such a plank: in one of the
 *  first man's three and one of the third's two; the others drop straight to the floor. */
export function plankOnly(frames: readonly MovementFrame[]): MovementFrame[] {
  const size = sizeOf(frames);
  const mean = (f: MovementFrame, a: number, b: number): number => (y(f, a) + y(f, b)) / 2;
  const over = (f: MovementFrame): number => (mean(f, KP.left_wrist, KP.right_wrist) - mean(f, KP.left_shoulder, KP.right_shoulder)) / size;
  const tall = (f: MovementFrame): number => (lowerFoot(f) - mean(f, KP.left_shoulder, KP.right_shoulder)) / size;
  // How far the feet lie behind the shoulders across the picture, metres: a plank is about a trunk and a leg long.
  const x = (f: MovementFrame, i: number): number => (f.people[0]?.points[i]?.[0] ?? 0) * f.aspect;
  const long = (f: MovementFrame): number => Math.abs((x(f, KP.left_ankle) + x(f, KP.right_ankle)) / 2 - (x(f, KP.left_shoulder) + x(f, KP.right_shoulder)) / 2) / size;
  const low = frames.map((f) => f.people.length > 0 && tall(f) < 0.75 && over(f) < 0.5);
  const plank = frames.map((f, i) => f.people.length > 0 && low[i] !== true && tall(f) < 0.8 && over(f) >= 0.5 && long(f) >= 1);
  return frames.map((f, i) => {
    if (low[i] !== true) return f;
    let a = i;
    let b = i;
    while (a >= 0 && plank[a] !== true && i - a < 45) a--;
    while (b < frames.length && plank[b] !== true && b - i < 45) b++;
    const held = plank[a] === true && (plank[b] !== true || i - a <= b - i) ? frames[a] : plank[b] === true ? frames[b] : undefined;
    return held === undefined ? f : { ...held, t: f.t };
  });
}
