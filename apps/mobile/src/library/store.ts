// The Library kept on the phone (spec Part 2 §13.6): the newest download is kept in one file, so the list
// opens at once and works with no internet after the first open. It is the same list for everybody, so the
// file names nobody. Each open asks the server for a newer copy with the one it holds; "not changed" costs
// a few bytes.
import { readPhoneLibrary, type PhoneLibrary, type PhoneLibraryEntry } from "@app/shared";
import type { Answer, Request, Shape } from "../session/calls";

export const LIBRARY_PATH = "/v1/library";

/** Where the kept copy lives: the app's documents folder (`libraryFile` in fileStore), or a test's stand-in. */
export interface LibraryFile {
  read: () => Promise<string | null>;
  write: (text: string) => Promise<void>;
}

type Ask = <T>(request: Omit<Request, "token">, shape: Shape<T>) => Promise<Answer<T>>;

/** The reply: the download's raw words (kept as they came, so a newer phone reads facts this one skips),
 *  or null for "not changed". */
const replyShape: Shape<unknown> = {
  safeParse: (raw) => {
    if (raw === null) return { success: true, data: null };
    return readPhoneLibrary(raw) === null ? { success: false } : { success: true, data: raw };
  },
};

export type LibraryState =
  | { kind: "loading" }
  | { kind: "ready"; library: PhoneLibrary; fresh: boolean }
  /** No copy on the phone, and none from the server: no internet on the very first open. */
  | { kind: "failed" }
  /** The server has no Library published yet (404), and the phone holds none. */
  | { kind: "none" };

/** The kept copy, or null when there is none or it cannot be read. */
export async function readKept(file: LibraryFile): Promise<PhoneLibrary | null> {
  try {
    const text = await file.read();
    return text === null ? null : readPhoneLibrary(JSON.parse(text));
  } catch {
    return null;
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
    const library = readPhoneLibrary(answer.data);
    if (library !== null) {
      try {
        await file.write(JSON.stringify(answer.data));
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
  const names = new Set<string>();
  for (const e of library.exercises) for (const file of exerciseMedia(e)) names.add(file);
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
export function mediaOfExercises(libraries: readonly PhoneLibrary[], exercises: ReadonlySet<string>): Set<string> {
  const names = new Set<string>();
  for (const library of libraries) for (const e of library.exercises) if (exercises.has(e.id)) for (const file of exerciseMedia(e)) names.add(file);
  return names;
}
