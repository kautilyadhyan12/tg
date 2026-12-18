// The Library kept on the phone (spec Part 2 §13.6): the newest download is kept in one file, so the list
// opens at once and works with no internet after the first open. It is the same list for everybody, so the
// file names nobody. Each open asks the server for a newer copy with the one it holds; "not changed" costs
// a few bytes.
//
// Read once (53m-iii): the copy is held while its file stays as it was written, so every page that reads the Library (the
// Library, My Workout, a workout, its summary, History, the share card) shares one reading, and a copy of 2000 exercises is
// read a slice at a time, the phone answering a finger between slices.
import { phoneLibraryDownloadSchema, readPhoneLibraryInSteps, type PhoneLibrary, type PhoneLibraryEntry } from "@app/shared";
import type { Answer, Request, Shape } from "../session/calls";

export const LIBRARY_PATH = "/v1/library";

/** A kept file's name and a mark that changes whenever it is written (its size and time). */
export interface Stamp {
  name: string;
  mark: string;
}

/** Where the kept copy lives: the app's documents folder (`libraryFile` in fileStore), or a test's stand-in. */
export interface LibraryFile {
  read: () => Promise<string | null>;
  write: (text: string) => Promise<void>;
  /** The file as it is now, where the phone can say (`libraryFile`): the copy read from it is held until it changes. None
   *  for a test's stand-in, which is read each time, and while there is no file. */
  stamp?: () => Stamp | null;
}

type Ask = <T>(request: Omit<Request, "token">, shape: Shape<T>) => Promise<Answer<T>>;

/** The reply: the download's raw words (kept as they came, so a newer phone reads facts this one skips),
 *  or null for "not changed". Only its frame is looked at here: its exercises are read once, in slices, by `refreshLibrary`. */
const replyShape: Shape<unknown> = {
  safeParse: (raw) => {
    if (raw === null) return { success: true, data: null };
    return phoneLibraryDownloadSchema.safeParse(raw).success ? { success: true, data: raw } : { success: false };
  },
};

/** Asked between two pieces of a long reading: a wait where the phone is given back for a moment, else nothing. */
export type Step = () => Promise<void> | undefined;

/** How long a reading runs before it gives the phone back, so a finger is answered well inside the tenth of a second a press
 *  takes to feel at once. Measured on Kd's phone (moto g35) with 2000 exercises: each give-back costs about a frame, so at 12 ms
 *  the reading took twice as long in all (4.6 s against 2.4 s read whole). */
export const SLICE_MS = 50;

/** A `step` that waits once every `SLICE_MS` of reading. A clock that stands still (a test's) never waits. */
export function slices(now: () => number = Date.now, sliceMs: number = SLICE_MS): Step {
  let since = now();
  return () => {
    if (now() - since < sliceMs) return undefined;
    return new Promise<void>((done) => {
      setTimeout(() => {
        since = now();
        done();
      }, 0);
    });
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The first line of a copy kept one exercise to a line: how many lines follow, and the download with no exercises. */
const KEPT_LINES = 2;

/** The kept copy's words (53m-iii): the download's frame on a first line of its own, with how many exercises follow, then each
 *  exercise on a line of its own, as it came. Read back a line at a time, the phone is never held for a whole Library's words at
 *  once. What is not a Library's frame is kept as one line. */
export async function keptText(raw: unknown, step: Step = slices()): Promise<string> {
  const list = isRecord(raw) ? raw.list : null;
  const exercises: unknown = isRecord(list) ? list.exercises : null;
  if (!isRecord(raw) || !isRecord(list) || !Array.isArray(exercises)) return JSON.stringify(raw);
  const each: readonly unknown[] = exercises;
  const lines = [JSON.stringify({ kept: KEPT_LINES, lines: each.length, frame: { ...raw, list: { ...list, exercises: [] } } })];
  for (const one of each) {
    lines.push(JSON.stringify(one));
    const wait = step();
    if (wait !== undefined) await wait;
  }
  return lines.join("\n");
}

/** Reads a kept copy's words, either way it was kept: one exercise to a line, or (a copy kept before 53m-iii) the download whole.
 *  Null when it cannot be read, never thrown; a copy with a line missing or unreadable is none, never a Library with exercises
 *  lost, as its fingerprint would then keep the server from sending the whole one again. */
export async function readCopy(text: string, step: Step = slices()): Promise<PhoneLibrary | null> {
  return (await readWords(text, step)).library;
}

/** The copy read, and the download itself where it was kept whole on one line (a copy kept before 53m-iii), to keep it again. */
async function readWords(text: string, step: Step): Promise<{ library: PhoneLibrary | null; whole?: unknown }> {
  try {
    const end = text.indexOf("\n");
    const first: unknown = JSON.parse(end < 0 ? text : text.slice(0, end));
    if (!isRecord(first) || first.kept !== KEPT_LINES) return end < 0 ? { library: await readPhoneLibraryInSteps(first, step), whole: first } : { library: null };
    const { lines, frame } = first;
    if (typeof lines !== "number" || !isRecord(frame) || !isRecord(frame.list)) return { library: null };
    const exercises: unknown[] = [];
    let at = end < 0 ? text.length + 1 : end + 1;
    while (at <= text.length) {
      const next = text.indexOf("\n", at);
      const stop = next < 0 ? text.length : next;
      exercises.push(JSON.parse(text.slice(at, stop)));
      at = stop + 1;
      const wait = step();
      if (wait !== undefined) await wait;
    }
    if (exercises.length !== lines) return { library: null };
    return { library: await readPhoneLibraryInSteps({ ...frame, list: { ...frame.list, exercises } }, step) };
  } catch {
    return { library: null };
  }
}

/** The copy read last, by its file as it was then: read again only once the file has changed (53m-iii). One at a time, the
 *  person signed in's: a 2000-exercise copy held is about 27 MB (measured on the laptop). */
let held: (Stamp & { copy: Promise<PhoneLibrary | null> }) | null = null;

const stampOf = (file: LibraryFile): Stamp | null => {
  try {
    return file.stamp?.() ?? null;
  } catch {
    return null;
  }
};

/** The copy read from this file as it is now, if it is the one held. */
export function heldCopy(stamp: Stamp): Promise<PhoneLibrary | null> | null {
  return held !== null && held.name === stamp.name && held.mark === stamp.mark ? held.copy : null;
}

/** Forgets the copy held (a test's fresh start, as a new open of the app). */
export function forgetHeldCopy(): void {
  held = null;
}

export type LibraryState =
  | { kind: "loading" }
  | { kind: "ready"; library: PhoneLibrary; fresh: boolean }
  /** No copy on the phone, and none from the server: no internet on the very first open. */
  | { kind: "failed" }
  /** The server has no Library published yet (404), and the phone holds none. */
  | { kind: "none" };

/** The kept copy, or null when there is none or it cannot be read. Every page asking while its file stays as it is shares one
 *  reading (53m-iii); a reading the phone could not make (the file busy for a moment) is not held, and the next page reads
 *  again. A copy kept before 53m-iii, on one line, is kept again one exercise to a line once read, so that from then on it too
 *  is read in slices. */
export function readKept(file: LibraryFile): Promise<PhoneLibrary | null> {
  const stamp = stampOf(file);
  if (stamp !== null) {
    const had = heldCopy(stamp);
    if (had !== null) return had;
  }
  const step = slices();
  const reading = { failed: false };
  const copy = (async () => {
    let text: string | null;
    try {
      text = await file.read();
    } catch {
      reading.failed = true;
      return null;
    }
    if (text === null) return null;
    const { library, whole } = await readWords(text, step);
    // Kept again after the pages have the copy, never before: measured on Kd's phone, waiting for it held the first page 6.4 s.
    if (library !== null && whole !== undefined && stamp !== null) void keepLined(file, stamp, whole, library, slices());
    return library;
  })();
  if (stamp !== null) {
    const mine = { ...stamp, copy };
    held = mine;
    void copy.then(() => {
      if (reading.failed && held === mine) held = null;
    });
  }
  return copy;
}

const sameStamp = (a: Stamp | null, b: Stamp | null): boolean => a !== null && b !== null && a.name === b.name && a.mark === b.mark;

/** Writes the copy's words and holds `library` as the file's, only where the file changed: a write the phone skipped (an account
 *  being deleted) leaves the file as it was, and what was held for it stands. */
async function writeHeld(file: LibraryFile, text: string, library: PhoneLibrary): Promise<void> {
  const before = stampOf(file);
  await file.write(text);
  const after = stampOf(file);
  if (after !== null && !sameStamp(before, after)) held = { ...after, copy: Promise.resolve(library) };
}

/** Keeps a copy read from one line again one exercise to a line, while the file is still the one read: never over a newer copy
 *  written meanwhile. Not kept this time if it cannot be: it is tried again at the next open. */
async function keepLined(file: LibraryFile, read: Stamp, whole: unknown, library: PhoneLibrary, step: Step): Promise<void> {
  try {
    const text = await keptText(whole, step);
    if (!sameStamp(read, stampOf(file))) return;
    await writeHeld(file, text, library);
  } catch {
    // Read whole again at the next open, and kept again then.
  }
}

/** Asks the server for a newer copy than `kept`, keeps a new one, and says what the phone now holds:
 *  `fresh` once the server has answered. With no answer the kept copy stands. */
export async function refreshLibrary(ask: Ask, file: LibraryFile, kept: PhoneLibrary | null): Promise<LibraryState> {
  const answer = await ask(
    { method: "GET", path: LIBRARY_PATH, ...(kept === null ? {} : { etag: `"${kept.fingerprint}"` }) },
    replyShape,
  );
  if (answer.kind === "ok") {
    if (answer.data === null) return kept === null ? { kind: "failed" } : { kind: "ready", library: kept, fresh: true };
    const step = slices();
    const library = await readPhoneLibraryInSteps(answer.data, step);
    if (library !== null) {
      try {
        // The file now holds this copy: every page reads it from here, with no second reading.
        await writeHeld(file, await keptText(answer.data, step), library);
      } catch {
        // Not kept this time; it is asked for again at the next open.
      }
      return { kind: "ready", library, fresh: true };
    }
  }
  if (kept !== null) return { kind: "ready", library: kept, fresh: false };
  return answer.kind === "refused" && answer.status === 404 ? { kind: "none" } : { kind: "failed" };
}

/** The exercises the Library offers: live ones. Retired and hidden ones stay in the copy for history. */
export function offered(library: PhoneLibrary): PhoneLibrary["exercises"] {
  return library.exercises.filter((e) => e.status === "live");
}

/** How many exercises the Library offers before it says its whole number (Kd, 2026-12-17: not while there are 15, "we will bring
 *  it back once we have 200 or more"); what a search or a filter finds is always counted. */
export const COUNT_SAID_FROM = 200;

/** An exercise's own voice files (53k): its name and its how-to, those that are recorded. */
export function voiceFiles(voice: { name: string | null; howTo: string | null } | null | undefined): string[] {
  return [voice?.name, voice?.howTo].filter((f): f is string => typeof f === "string");
}

/** The picture a list shows (53m-i): the small one made for the lists, where the Library sends one, else the picture itself
 *  (an exercise published before). A list of 2000 exercises asked for every full picture was about 84 MB on a phone. */
export const listFile = (picture: PhoneLibraryEntry["picture"]): string | null => picture?.small?.file ?? picture?.file ?? null;

/** Every picture, clip and voice clip the Library names, of every exercise in it, live or not: a workout in progress may hold an
 *  exercise the Library has since taken off its list, and its files stay while the download still names them. The small
 *  picture for the lists and the camera question's picture too (53m-i), or the clean-up would delete them. */
export function mediaNames(library: PhoneLibrary): Set<string> {
  return namesOf([filesOf(library)]);
}

/** Each exercise's files by its id, as one Library copy names them (53m-iii): all the clean-up and the room read of a copy,
 *  small beside the copy itself (0.26 MB at 2000 exercises, measured on the laptop), so another person's copy is not held whole. */
export type CopyFiles = ReadonlyMap<string, readonly string[]>;

const filesMade = new WeakMap<PhoneLibrary, CopyFiles>();

/** The files of each exercise of this copy, made once for it. */
export function filesOf(library: PhoneLibrary): CopyFiles {
  const had = filesMade.get(library);
  if (had !== undefined) return had;
  const files = new Map<string, readonly string[]>();
  for (const e of library.exercises) files.set(e.id, exerciseMedia(e));
  filesMade.set(library, files);
  return files;
}

/** Every file these copies name. */
export function namesOf(copies: readonly CopyFiles[]): Set<string> {
  const names = new Set<string>();
  for (const copy of copies) for (const files of copy.values()) for (const file of files) names.add(file);
  return names;
}

/** Every file of one exercise the phone may download: its picture, its small one, its question picture, its clip and its voice. */
export function exerciseMedia(e: PhoneLibraryEntry): string[] {
  const files: string[] = [];
  if (e.picture !== null) files.push(e.picture.file);
  if (e.picture !== null && e.picture.small !== null) files.push(e.picture.small.file);
  if (e.tracked !== null) files.push(e.tracked.file);
  if (e.clip !== null) files.push(e.clip.file);
  files.push(...voiceFiles(e.voice));
  return files;
}

/** Every file of these exercises that any of these Library copies names (53m-ii): what the room never removes. */
export function mediaOfExercises(copies: readonly CopyFiles[], exercises: ReadonlySet<string>): Set<string> {
  const names = new Set<string>();
  for (const copy of copies) for (const id of exercises) for (const file of copy.get(id) ?? []) names.add(file);
  return names;
}
