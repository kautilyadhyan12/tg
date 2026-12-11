// The body reading (spec Part 2 §12.5): from a video's pictures, who the lock follows (`lockedOf`), the possible-body
// check (`runChecks`), the steady points (`runSteady`) and the body's measures (`runMeasures`): about 97 in 100 of the
// time a proof spends on a video (54v, measured 2026-12-04). It depends on the pictures and on the code this file imports,
// never on a movement, its numbers or an exercise's file: so a reading can be kept on the laptop's disk (keptReadings.ts),
// whose key follows this file's imports. Import from the engine's own files here, never from its index: the index names
// the whole engine, and every change to the matcher would make every kept reading stale.
import type { MovementFrame } from "@app/shared/movement";
import { BodyMeasures, MEASURE_LIMITS, type MeasureLimits, type MeasuredBody } from "../src/body/measures.js";
import { OnePerson, type PersonFrame } from "../src/body/person.js";
import { LIMITS, PossibleBody, type CheckedBody, type Limits } from "../src/body/possible.js";
import { STEADY, SteadyPoints, type SteadyBody, type SteadySettings } from "../src/body/steady.js";

/** Who the lock (52d-i, `OnePerson`) gives in each frame. Told nothing of a set counting (`confirmAt` null), it is the
 *  lock before a set has counted: whoever the model follows, a body that came all at once withheld, and a new person
 *  learned where such a body stays. `confirmAt`: the frame after which the set had counted. */
const lockedOnce = new WeakMap<readonly MovementFrame[], readonly PersonFrame[]>();
export function lockedOf(frames: readonly MovementFrame[], confirmAt: number | null = null): readonly PersonFrame[] {
  const known = confirmAt === null ? lockedOnce.get(frames) : undefined;
  if (known !== undefined) return known;
  const lock = new OnePerson();
  const out = frames.map((f, i) => {
    const p = lock.next(f);
    if (i === confirmAt) lock.confirm();
    return p;
  });
  if (confirmAt === null) lockedOnce.set(frames, out);
  return out;
}

export function runChecks(frames: readonly MovementFrame[], limits: Limits = LIMITS): CheckedBody[] {
  const locked = lockedOf(frames);
  const check = new PossibleBody(limits);
  return frames.map((f, i) => check.check(f.t, f.aspect, f.down, locked[i]?.person ?? null, locked[i]?.fresh ?? false));
}

export function runSteady(checked: readonly CheckedBody[], settings: SteadySettings = STEADY): SteadyBody[] {
  const steady = new SteadyPoints(settings);
  return checked.map((c) => steady.next(c));
}

export function runMeasures(steady: readonly SteadyBody[], limits: MeasureLimits = MEASURE_LIMITS): MeasuredBody[] {
  const measures = new BodyMeasures(limits);
  return steady.map((s) => measures.next(s));
}

export interface Run {
  readonly checked: readonly CheckedBody[];
  readonly steady: readonly SteadyBody[];
  readonly measured: readonly MeasuredBody[];
}

/** The whole reading of a video's pictures, with the engine's own settings. */
export function readBody(frames: readonly MovementFrame[]): Run {
  const checked = runChecks(frames);
  const steady = runSteady(checked);
  return { checked, steady, measured: runMeasures(steady) };
}
