// A real video as a phone standing a little to one side of where it stood would see it, and as the phone's own pose model read it
// (54n-iii, round one, H1). "shaky" of scripts/replays.ts draws one shake a video, and no replay turns the phone round the person: a
// press that counted 3 as filmed, and 3 under that one shake, counted 4 or 5 under other shakes and at 8 degrees further round.
import { existsSync, readFileSync } from "node:fs";
import type { MovementFrame, SeenPerson } from "@app/shared/movement";
import { readKept } from "../../scripts/bodyCheck.js";
import { phoneFileOf } from "../../scripts/phoneCounts.js";
import { framesOf, type MovementVideo } from "../../scripts/movementVideos.js";
import { focalOf, fromCamera, project, type V3 } from "../../scripts/replays.js";

const HIPS = [23, 24] as const;
const middleOf = (xs: readonly number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/** The phone carried `degrees` round the person, level, to their left where positive: each point moved on the picture by how far its
 *  3D place moves on it, so the model's own errors stay in. It hides no arm the new view would hide: an estimate. */
export function turnedBy(frames: readonly MovementFrame[], degrees: number): MovementFrame[] {
  const focal = focalOf(frames[0]?.aspect ?? 1);
  const placed = fromCamera(frames, focal);
  const hips = (c: 0 | 2): number => middleOf(placed.flatMap((q) => (q === null ? [] : [HIPS.reduce((sum, i) => sum + (q[i]?.[c] ?? 0), 0) / HIPS.length])));
  const [px, pz] = [hips(0), hips(2)];
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  const round = (v: readonly number[], x = 0, z = 0): V3 => {
    const [a, c] = [(v[0] ?? 0) - x, (v[2] ?? 0) - z];
    return [x + a * cos + c * sin, v[1] ?? 0, z - a * sin + c * cos];
  };
  return frames.map((f, k) => {
    const q = placed[k] ?? null;
    return {
      ...f,
      down: f.down === null ? null : round(f.down),
      people: f.people.map((p, n): SeenPerson => {
        if (q === null || p.world === null || n > 0) return p;
        return {
          ...p,
          points: p.points.map(([x, y, z, v, pr], i): SeenPerson["points"][number] => {
            const at = q[i];
            if (at === undefined) return [x, y, z, v, pr];
            const was = project(at, f.aspect, focal);
            const now = project(round(at, px, pz), f.aspect, focal);
            const [nx, ny] = [x + now[0] - was[0], y + now[1] - was[1]];
            return [nx, ny, z, v, nx < 0 || nx > 1 || ny < 0 || ny > 1 ? 0 : pr];
          }),
          world: p.world.map((w) => round(w)),
        };
      }),
    };
  });
}

/** The pictures of a proof video as the phone's own pose model read them (test/phone-points), its cut's own; null where it has none. */
export function phoneFrames(entry: MovementVideo): readonly MovementFrame[] | null {
  const path = phoneFileOf(entry);
  return existsSync(path) ? framesOf(entry, readKept(new Uint8Array(readFileSync(path))).frames) : null;
}

/** The person drawn smaller and in the middle of the picture, every point of them in it and sure: a set filmed from nearer, as a phone 2 to 3
 *  metres off sees it. Where the video cut the legs off they are the model's own guess of them (54o-ii, the re-check, H2). */
export function wholeInView(frames: readonly MovementFrame[]): MovementFrame[] {
  const all = frames.flatMap((f) => f.people[0]?.points ?? []);
  const ends = (i: 0 | 1): [number, number] => all.reduce<[number, number]>(([a, b], p) => [Math.min(a, p[i]), Math.max(b, p[i])], [Infinity, -Infinity]);
  const [[x0, x1], [y0, y1]] = [ends(0), ends(1)];
  const scale = Math.min(1, 0.94 / (x1 - x0), 0.94 / (y1 - y0));
  const to = (v: number, a: number, b: number): number => 0.5 + (v - (a + b) / 2) * scale;
  return frames.map((f) => ({ ...f, people: f.people.map((p, n): SeenPerson => (n > 0 ? p : { ...p, points: p.points.map(([x, y, z]): SeenPerson["points"][number] => [to(x, x0, x1), to(y, y0, y1), z, 0.95, 0.99]) })) }));
}

/** The set at `k` times its own time, a picture every thirtieth of a second, each point on the line between the two it lies between. */
export const slowed = (frames: readonly MovementFrame[], k: number): MovementFrame[] => {
  const first = frames[0];
  const last = frames[frames.length - 1];
  if (first === undefined || last === undefined) return [];
  let i = 0;
  return Array.from({ length: Math.floor(((last.t - first.t) * k) / (1000 / 30)) }, (_, n) => {
    const at = first.t + (n * (1000 / 30)) / k;
    while (i < frames.length - 2 && (frames[i + 1]?.t ?? 0) < at) i++;
    const a = frames[i] ?? first;
    const b = frames[i + 1] ?? a;
    const w = b.t > a.t ? Math.min(1, Math.max(0, (at - a.t) / (b.t - a.t))) : 0;
    const mix = <P extends readonly number[]>(x: readonly P[], y: readonly P[]): P[] => x.map((p, q) => p.map((c, z) => c + ((y[q]?.[z] ?? c) - c) * w) as unknown as P);
    const t = Math.round((first.t + n * (1000 / 30)) * 10) / 10;
    const people = a.people.map((p, q) => {
      const to = b.people[q];
      return to === undefined ? p : { ...p, points: mix(p.points, to.points), world: p.world === null || to.world === null ? null : mix(p.world, to.world) };
    });
    return { ...a, t, people };
  });
};
