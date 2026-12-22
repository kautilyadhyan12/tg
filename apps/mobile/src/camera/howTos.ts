import { howTosHeardSchema, type HowToTold } from "@app/shared";
import type { TextStore } from "../screens/food/outbox";

// When the coach says how to do an exercise (ROADMAP Stage 5 53j, 53n). It is the longest line the coach has, and each exercise has
// one wording of it. Where the exercise starts it is said in every workout (`owed`; Kd, 2026-12-22: "at start it should say
// always"): in the rest that names it, or as its first camera set starts; missed there, in the next rest between its sets. A
// workout's first exercise counted by hand, which has no such start, has it between its sets in the first five workouts with it, then
// no more, until the member has not done it for 30 days (`due`; "during rest after 5 i think not needed to say"). Once in a
// workout at most. Kept on this phone alone, in a file of the person's own; a new phone, or a file that cannot be read, starts
// again, which at worst says a how-to once more.

/** The workouts an exercise's how-to is said in a rest between its own sets, from the first (three until 53n). */
export const HOW_TO_WORKOUTS = 5;
/** The workouts where the phone goes is said in, from the first (53l). */
export const PLACE_WORKOUTS = 3;
/** Not done for this long, either is said again, in the workout that comes back to the exercise. */
export const HOW_TO_AGAIN_MS = 30 * 24 * 60 * 60_000;

/** Where the phone goes for an exercise is counted beside its how-to, in the same file (53l): an exercise's id holds no slash. */
const PLACE = "/phone";
export const placeOf = (exercise: string): string => `${exercise}${PLACE}`;
const workoutsOf = (what: string): number => (what.endsWith(PLACE) ? PLACE_WORKOUTS : HOW_TO_WORKOUTS);

export interface HowTos {
  /** The file read. */
  ready: Promise<void>;
  /** Whether the exercise's how-to is to be said between its sets (or where the phone goes, at all) in this workout, and has not been yet. */
  due: (exercise: string, workoutId: string, now: number) => boolean;
  /** Whether it has not been said in this workout yet: where the exercise starts, it is said in every workout. */
  owed: (exercise: string, workoutId: string) => boolean;
  said: (exercise: string, workoutId: string, now: number) => void;
  /** A set of the exercise done. */
  done: (exercise: string, workoutId: string, now: number) => void;
}

/** The file's exercises; none of one that cannot be read. */
export function howTosIn(text: string | null): Map<string, HowToTold> {
  try {
    const kept = howTosHeardSchema.safeParse(JSON.parse(text ?? "{}"));
    return new Map(kept.success ? Object.entries(kept.data) : []);
  } catch {
    return new Map();
  }
}

/** `file`: the person's own; none in a test that never asks, where nothing is kept past this. */
export function createHowTos(file: TextStore | null): HowTos {
  let told = new Map<string, HowToTold>();
  let writing: Promise<void> = Promise.resolve();
  const ready = (file === null ? Promise.resolve(null) : file.read()).then(
    (text) => {
      // What this workout has said while the file was being read stands.
      told = new Map([...howTosIn(text), ...told]);
    },
    () => undefined,
  );
  /** The exercise in this workout: decided once, as the workout first comes to it, so that a set done in it, or its how-to
   *  said, changes nothing for the rest of it. */
  const here = (exercise: string, workoutId: string, now: number): HowToTold => {
    const was = told.get(exercise);
    if (was === undefined) return { workouts: 0, at: now, workoutId, due: true, said: false };
    if (was.workoutId === workoutId) return was;
    return { workouts: was.workouts, at: was.at, workoutId, due: was.workouts < workoutsOf(exercise) || now - was.at >= HOW_TO_AGAIN_MS, said: false };
  };
  const keep = (exercise: string, next: HowToTold) => {
    told.set(exercise, next);
    if (file === null) return;
    writing = writing
      .then(() => ready)
      .then(() => file.write(JSON.stringify(Object.fromEntries(told))))
      .catch(() => undefined);
  };
  return {
    ready,
    due: (exercise, workoutId, now) => {
      const h = here(exercise, workoutId, now);
      return h.due && !h.said;
    },
    owed: (exercise, workoutId) => {
      const was = told.get(exercise);
      return was?.workoutId !== workoutId || !was.said;
    },
    said: (exercise, workoutId, now) => {
      const h = here(exercise, workoutId, now);
      keep(exercise, { ...h, at: now, said: true, workouts: h.workouts + (h.said ? 0 : 1) });
    },
    done: (exercise, workoutId, now) => {
      keep(exercise, { ...here(exercise, workoutId, now), at: now });
    },
  };
}
