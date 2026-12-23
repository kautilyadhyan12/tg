// The torch's lane up the camera screen's left edge (ROADMAP Stage 5 53p; Kd's drawing of 2026-12-24): how far the set has
// come, seen from across a room. A notch for each rep of the target, or every few seconds of a hold; the torch stands at
// what is done, and the wreath over the lane is lit at the target. Pure: it follows the count the screen already shows and
// decides nothing.

/** Past this many the notches run into each other: a set of more reps climbs a plain lane. */
export const NOTCHES_MOST = 20;
/** A hold's notches, seconds apart: the closest that keep them under `NOTCHES_MOST` (30 s has six, as drawn). */
const HOLD_STEPS = [5, 10, 15, 30, 60] as const;

export interface Lane {
  /** How far up the torch stands: 0 at the lane's foot, 1 in the wreath. */
  readonly share: number;
  /** Each notch's place, a share of the lane, and whether the torch has passed it. */
  readonly notches: readonly { readonly at: number; readonly lit: boolean }[];
  readonly reached: boolean;
}

/** The lane for `done` of `target`: reps, or a hold's whole seconds (`timed`). */
export function laneOf(done: number, target: number, timed: boolean): Lane {
  if (!(target > 0)) return { share: 0, notches: [], reached: false };
  const at = Math.max(0, Math.min(Number.isFinite(done) ? done : 0, target));
  const step = timed ? HOLD_STEPS.find((s) => target / s <= NOTCHES_MOST) : target <= NOTCHES_MOST ? 1 : undefined;
  const notches = step === undefined ? [] : Array.from({ length: Math.floor(target / step) }, (_, k) => ({ at: ((k + 1) * step) / target, lit: (k + 1) * step <= at }));
  return { share: at / target, notches, reached: at >= target };
}
