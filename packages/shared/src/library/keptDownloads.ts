// What the phone reads to keep its exercise downloads within their room (ROADMAP Stage 5 53m-ii; Kd, 2026-12-18: 40 MB, and
// never an exercise a member uses). Every reader here is lenient, as each is a file the phone wrote itself: what cannot be read
// is left out, never a reason to lose the rest. Kept on the phone alone and never sent.
import { z } from "zod";
import { exerciseIdSchema } from "./exerciseFile.js";

/** A downloaded picture's, clip's or voice clip's name on the phone: the sha256 of its bytes and its kind. */
export const MEDIA_FILE = /^[0-9a-f]{64}\.(?:webp|mp4|m4a)$/;

const objectSchema = z.record(z.string(), z.unknown());
const listSchema = z.array(z.unknown());
/** A day since 1 January 1970, as the phone's clock had it. */
const daySchema = z.number().int().min(0).max(10_000_000);
/** A moment on the phone's clock, in milliseconds. */
const atSchema = z.number().int().min(0);

/** Every value at this path of a kept file: a name steps into an object, "*" into each item of a list. A step that is not
 *  there gives nothing. */
export function valuesAt(raw: unknown, path: readonly string[]): unknown[] {
  const [step, ...rest] = path;
  if (step === undefined) return [raw];
  if (step === "*") {
    const list = listSchema.safeParse(raw);
    return list.success ? list.data.flatMap((one) => valuesAt(one, rest)) : [];
  }
  const object = objectSchema.safeParse(raw);
  return object.success && !Array.isArray(raw) ? valuesAt(object.data[step], rest) : [];
}

/** The exercise ids among these values; anything else is left out. */
export function exerciseIdsIn(values: readonly unknown[]): string[] {
  return values.flatMap((one) => {
    const id = exerciseIdSchema.safeParse(one);
    return id.success ? [id.data] : [];
  });
}

/** The day each downloaded file was last shown on a screen (`library-media/shown.json`): by its name. It names nobody. */
export function readMediaShown(raw: unknown): Map<string, number> {
  const shown = new Map<string, number>();
  const object = objectSchema.safeParse(raw);
  if (!object.success || Array.isArray(raw)) return shown;
  for (const [name, day] of Object.entries(object.data)) {
    const ok = daySchema.safeParse(day);
    if (MEDIA_FILE.test(name) && ok.success) shown.set(name, ok.data);
  }
  return shown;
}

/** When a person last ended a workout with a set of each exercise done (`exercises-done-<id>.json`): by the exercise's id. */
export function readExercisesDone(raw: unknown): Map<string, number> {
  const done = new Map<string, number>();
  const object = objectSchema.safeParse(raw);
  if (!object.success || Array.isArray(raw)) return done;
  for (const [id, at] of Object.entries(object.data)) {
    const exercise = exerciseIdSchema.safeParse(id);
    const ok = atSchema.safeParse(at);
    if (exercise.success && ok.success) done.set(exercise.data, ok.data);
  }
  return done;
}
