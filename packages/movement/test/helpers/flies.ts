// The dumbbell chest flies' two exercises (ROADMAP 54n-ii), each a camera file on the chest fly's movement, and two ways of
// changing a real video that tell a fly from a press: the main test file and the proof file both read them from here.
import { KP, type MovementFrame, type SeenPerson } from "@app/shared/movement";

export const FLY_IDS = ["decline_dumbbell_chest_fly", "incline_dumbbell_chest_fly"] as const;

const HANDS: ReadonlySet<number> = new Set([KP.left_wrist, KP.right_wrist, 17, 18, 19, 20, 21, 22]);
const ELBOWS: ReadonlySet<number> = new Set([KP.left_elbow, KP.right_elbow]);

/** A lifter's hands held further apart, or nearer together (under nothing), by `by` of the shoulders' width on each side, the
 *  elbows half as far, on the picture and in 3D alike, along the shoulders' own line: the same press on another grip. `by`
 *  may change picture by picture (dumbbells that touch at the top alone). */
export function gripped(frames: readonly MovementFrame[], by: (i: number) => number): MovementFrame[] {
  return frames.map((f, n) => {
    const k = by(n);
    const person = (p: SeenPerson): SeenPerson => {
      const out = <P extends readonly number[]>(points: readonly P[], axes: number, rebuild: (at: readonly number[], was: P) => P): P[] => {
        const l = points[KP.left_shoulder];
        const r = points[KP.right_shoulder];
        return points.map((q, i) => {
          const share = HANDS.has(i) ? k : ELBOWS.has(i) ? k / 2 : 0;
          if (share === 0 || l === undefined || r === undefined) return q;
          const side = i % 2 === 1 ? 1 : -1;
          return rebuild(q.slice(0, axes).map((v, j) => v + side * share * ((l[j] ?? 0) - (r[j] ?? 0))), q);
        });
      };
      return {
        points: out(p.points, 2, (at, was) => [at[0] ?? was[0], at[1] ?? was[1], was[2], was[3], was[4]]),
        world: p.world === null ? null : out(p.world, 3, (at, was) => [at[0] ?? was[0], at[1] ?? was[1], at[2] ?? was[2]]),
      };
    };
    return { ...f, people: f.people.map(person) };
  });
}

/** A rep that turns round after its first `n` pictures: down to there, held for `held` pictures, and back up the same way, at
 *  the video's own pace. A real body at every picture of it, so a fly that stops short is one a person did. */
export function turnedRound(down: readonly MovementFrame[], n: number, held: number): MovementFrame[] {
  const go = down.slice(0, n);
  const last = go[go.length - 1];
  if (last === undefined) return [];
  const t0 = go[0]?.t ?? 0;
  const step = (last.t - t0) / Math.max(1, go.length - 1);
  return [...go, ...Array.from({ length: held }, () => last), ...[...go].reverse().slice(1)].map((f, i) => ({ ...f, t: Math.round((t0 + i * step) * 10) / 10 }));
}
