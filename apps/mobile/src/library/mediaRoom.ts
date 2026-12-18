import { exerciseIdsIn, MEDIA_FILE, readExercisesDone, valuesAt } from "@app/shared";
import { howTosIn } from "../camera/howTos";
import type { TextStore } from "../screens/food/outbox";

// The room an exercise's downloads may take on a phone (ROADMAP Stage 5 53m-ii; Kd, 2026-12-18, `rulings/2026-12-18-53m-ii.md`).
// The whole app stays under 200 MB on a member's phone, and something else growing must never cost a member an exercise they
// use; so the downloads have a room of their own, 40 MB, and past it the file shown longest ago goes first. Never removed,
// whatever room they take: every file of an exercise in My Workout, in a saved workout (the phone's copy, and a save not yet on
// the server), in the workout being done or a finished one not yet on the server, or done in a workout in the last 90 days, of
// anybody who has used the app on this phone; and a file shown since the app was opened, or being downloaded. A file removed
// comes back the next time a screen asks for it. Pure: the phone's files are read and written by `media.ts` and `files.ts`.

/** The room every exercise download on a phone may take together: 40 MB of the files' own bytes, a million bytes to a MB (Kd,
 *  2026-12-18). At 2000 exercises the lists' small pictures are about 12 MB of it, and each exercise opened about 0.35 MB more
 *  (its picture, clip, voice and question picture, measured on the 13 published that day). */
export const ROOM_BYTES = 40_000_000;
/** An exercise done in a workout this recently keeps every file of it (Kd, 2026-12-18: done, never only looked at, which would let
 *  a member's browsing fill the room and keep it full). */
export const USED_FOR_MS = 90 * 24 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** The day a moment falls on, counted from 1970 by the phone's clock: only ever an order of what was shown first. */
export const dayOf = (ms: number): number => Math.max(0, Math.floor(ms / DAY_MS));

/** One file in the downloads' folder. `shownDay`: the day it was last shown on a screen, or, where none is kept, the day it came. */
export interface KeptOne {
  name: string;
  bytes: number;
  shownDay: number;
}

/** The files to remove so that the folder fits its room, in the order they go: none while it fits. Past it, the file shown longest
 *  ago goes first (of one day, by name, so the same folder always gives the same answer), until the folder fits. Never a file
 *  `kept` names, and never anything but a downloaded file (an unfinished download, the folder's own note of what was shown). With
 *  nothing left that may go, the folder stays over its room. */
export function toRemove(files: readonly KeptOne[], kept: (name: string) => boolean, room: number = ROOM_BYTES): string[] {
  let total = files.reduce((sum, f) => sum + Math.max(0, f.bytes), 0);
  if (total <= room) return [];
  const may = files.filter((f) => MEDIA_FILE.test(f.name) && !kept(f.name));
  may.sort((a, b) => a.shownDay - b.shownDay || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const out: string[] = [];
  for (const f of may) {
    if (total <= room) break;
    out.push(f.name);
    total -= Math.max(0, f.bytes);
  }
  return out;
}

/** The exercises one of a person's own files names, by what the file is. Each file is the phone's own, read as leniently as the
 *  page that uses it: a file that cannot be read names nothing, and every other file still keeps its exercises. */
interface PersonFile {
  name: RegExp;
  exercises: (raw: unknown, text: string, now: number) => string[];
}

const atPaths =
  (...paths: readonly (readonly string[])[]) =>
  (raw: unknown): string[] =>
    exerciseIdsIn(paths.flatMap((path) => valuesAt(raw, path)));

/** The exercises done this recently: a clock set back (a moment ahead of now) keeps them too. */
const recent = (done: ReadonlyMap<string, number>, now: number): string[] =>
  exerciseIdsIn([...done].filter(([, at]) => now - at < USED_FOR_MS).map(([id]) => id));

const named = (start: string) => new RegExp(`^${start}-.+\\.json(?:\\.next)?$`);

const PERSON_FILES: readonly PersonFile[] = [
  // My Workout (`myWorkout.ts`), and the list 63c kept before it.
  { name: named("my-workout"), exercises: atPaths(["items", "*", "id"], ["items", "*"], ["ids", "*"], ["ids", "*", "id"]) },
  // The phone's copy of the saved workouts (64a-iv): each one's list, and the whole of it where the phone holds it.
  { name: named("saved-workouts"), exercises: atPaths(["entries", "*", "exercises", "*"], ["entries", "*", "whole", "*", "exercise"]) },
  // Saves not yet on the server.
  { name: named("saved-changes"), exercises: atPaths(["waiting", "*", "exercises", "*", "exercise"]) },
  // The workout being done (64a-ii), and finished ones not yet on the server.
  { name: named("workout-now"), exercises: atPaths(["exercises", "*", "exercise"]) },
  { name: named("workouts"), exercises: atPaths(["waiting", "*", "sets", "*", "exercise"]) },
  // Done in a workout in the last 90 days: this job's own note, and the coach's (53j), which holds when a camera set of each
  // exercise was last done, from before this job too.
  { name: named("exercises-done"), exercises: (raw, _text, now) => recent(readExercisesDone(raw), now) },
  { name: named("workout-how-tos"), exercises: (_raw, text, now) => recent(new Map([...howTosIn(text)].map(([id, told]) => [id, told.at])), now) },
];

/** Whether the file is one of a person's own that may keep exercises: only these are read. */
export const keepsExercises = (name: string): boolean => PERSON_FILES.some((f) => f.name.test(name));

/** Every exercise a person on this phone uses, from their own files as they are kept: never one of anybody's removed. */
export function exercisesInUse(files: readonly { name: string; text: string }[], now: number): Set<string> {
  const used = new Set<string>();
  for (const file of files) {
    const kind = PERSON_FILES.find((f) => f.name.test(file.name));
    if (kind === undefined) continue;
    let raw: unknown = null;
    try {
      raw = JSON.parse(file.text);
    } catch {
      // Read as nothing.
    }
    for (const id of kind.exercises(raw, file.text, now)) used.add(id);
  }
  return used;
}

let noting: Promise<void> = Promise.resolve();

/** The person's own note, changed by `change` and written where it changed. One change at a time, so two workouts ended together
 *  both stand. A note that cannot be read starts again. Never throws. */
function changeNote(file: TextStore, change: (done: Map<string, number>) => void): Promise<void> {
  noting = noting
    .then(async () => {
      const before = await file.read();
      let raw: unknown = null;
      try {
        raw = JSON.parse(before ?? "null");
      } catch {
        // Read as nothing.
      }
      const done = readExercisesDone(raw);
      change(done);
      const text = JSON.stringify(Object.fromEntries(done));
      if (text !== (before ?? "{}")) await file.write(text);
    })
    .catch(() => undefined);
  return noting;
}

/** A workout ended with a set of each of these exercises done: kept in the person's own note, which drops what is 90 days old by
 *  then. */
export function noteExercisesDone(file: TextStore, exercises: readonly string[], at: number): Promise<void> {
  const ids = exerciseIdsIn(exercises);
  if (ids.length === 0) return noting;
  return changeNote(file, (done) => {
    for (const id of ids) done.set(id, Math.max(at, done.get(id) ?? 0));
    for (const [id, when] of [...done]) if (at - when >= USED_FOR_MS) done.delete(id);
  });
}

/** Each time the app opens for the person: every date 90 days old or more is removed from their note, as the privacy policy says,
 *  even if they never work out again; a date ahead of the phone's clock (written while it ran ahead) is taken as now, so that it
 *  too goes 90 days on. */
export function pruneExercisesDone(file: TextStore, now: number): Promise<void> {
  return changeNote(file, (done) => {
    for (const [id, when] of [...done]) {
      if (now - when >= USED_FOR_MS) done.delete(id);
      else if (when > now) done.set(id, now);
    }
  });
}
