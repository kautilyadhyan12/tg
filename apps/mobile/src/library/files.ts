import { File, Paths } from "expo-file-system";
import { isForgotten } from "../session/personFiles";
import type { Sex } from "./figure";
import { keepsExercises } from "./mediaRoom";
import { myWorkoutFileName, type ListFile } from "./myWorkout";
import { filesOf, heldCopy, readCopy, type CopyFiles, type LibraryFile } from "./store";
import type { TextStore } from "../screens/food/outbox";

/** The kept Library: one file for each person on this phone, since the server gives each person their own channel's
 *  copy (beta or live), and it names them, so deleting the account removes it (`forgetPersonFiles`). Written to a
 *  second file and moved over the first, so a phone that dies between the two still reads a whole copy. */
export function libraryFile(userId: string): LibraryFile {
  const name = `library-${userId}.json`;
  return {
    // The file `read` reads: the copy, else the one written beside it.
    stamp: () => {
      for (const one of [name, `${name}.next`]) {
        const mark = markOf(new File(Paths.document, one));
        if (mark !== null) return { name: one, mark };
      }
      return null;
    },
    read: async () => {
      const file = new File(Paths.document, name);
      if (file.exists) return await file.text();
      const next = new File(Paths.document, `${name}.next`);
      return next.exists ? await next.text() : null;
    },
    write: async (text) => {
      if (isForgotten(userId)) return;
      const next = new File(Paths.document, `${name}.next`);
      if (next.exists) next.delete();
      next.create();
      next.write(text);
      await next.move(new File(Paths.document, name), { overwrite: true });
    },
  };
}

/** A kept file's size and time, which change whenever it is written; null when it is not there. */
function markOf(file: File): string | null {
  const info = file.info();
  return info.exists ? `${String(info.size ?? "")}:${String(info.modificationTime ?? "")}` : null;
}

/** What each Library copy kept on this phone names, by file, as it was when read (53m-iii). */
const copiesRead = new Map<string, { mark: string; files: Promise<CopyFiles | null> }>();

/** The files each Library copy kept on this phone names, anybody's: each person may have another channel's copy (beta or live),
 *  and a newest copy that could not be written leaves the one before kept. A clean-up keeps every file they name, so every kept
 *  copy still finds its files with no internet; and the room keeps every file of an exercise in use that any of them names
 *  (53m-ii). Each copy is read once while its file stays as it is (53m-iii), the copy the person's own pages hold not even once.
 *  Never throws: a copy that cannot be read is left out. */
export async function keptCopyFiles(): Promise<CopyFiles[]> {
  const copies: CopyFiles[] = [];
  let inside: ReturnType<typeof Paths.document.list>;
  try {
    inside = Paths.document.list();
  } catch {
    return copies;
  }
  const here = new Set<string>();
  for (const one of inside) {
    if (!(one instanceof File) || !/^library-.+\.json(?:\.next)?$/.test(one.name)) continue;
    try {
      const mark = markOf(one);
      if (mark === null) continue;
      here.add(one.name);
      let read = copiesRead.get(one.name);
      if (read === undefined || read.mark !== mark) {
        const copy = heldCopy({ name: one.name, mark }) ?? one.text().then((text) => readCopy(text));
        read = { mark, files: copy.then((library) => (library === null ? null : filesOf(library))).catch(() => null) };
        copiesRead.set(one.name, read);
      }
      const files = await read.files;
      if (files !== null) copies.push(files);
    } catch {
      // A copy that cannot be read names nothing.
    }
  }
  for (const name of [...copiesRead.keys()]) if (!here.has(name)) copiesRead.delete(name);
  return copies;
}

/** Each person's own files that may keep exercises in use (53m-ii; `mediaRoom.ts` says which), with their text; read only when
 *  the downloads are past their room. Never throws: a file that cannot be read is left out. */
export async function keptPersonTexts(): Promise<{ name: string; text: string }[]> {
  const texts: { name: string; text: string }[] = [];
  let inside: ReturnType<typeof Paths.document.list>;
  try {
    inside = Paths.document.list();
  } catch {
    return texts;
  }
  for (const one of inside) {
    if (!(one instanceof File) || !keepsExercises(one.name)) continue;
    try {
      texts.push({ name: one.name, text: await one.text() });
    } catch {
      // Unread: it keeps nothing.
    }
  }
  return texts;
}

/** The figure a person's setup answer chose (male or female), as the server last said it: kept on the phone so
 *  the Library shows their own figure with no internet. It names them, so deleting the account removes it
 *  (`forgetPersonFiles`); it is never written for an account already deleted. */
export const figureFile = {
  read: async (userId: string): Promise<Sex | null> => {
    try {
      const file = new File(Paths.document, `figure-${userId}.txt`);
      if (!file.exists) return null;
      const text = (await file.text()).trim();
      return text === "male" || text === "female" ? text : null;
    } catch {
      return null;
    }
  },
  write: (userId: string, sex: Sex): void => {
    if (isForgotten(userId)) return;
    try {
      const file = new File(Paths.document, `figure-${userId}.txt`);
      if (file.exists) file.delete();
      file.create();
      file.write(sex);
    } catch {
      // Not kept: the next open asks the server again.
    }
  },
};

/** A person's My Workout (63c), in a file that names them, so deleting the account removes it (`forgetPersonFiles`);
 *  never written for an account already deleted. Written to a second file and moved over the first, as the Library. */
export function myWorkoutFile(userId: string): ListFile {
  const name = myWorkoutFileName(userId);
  return {
    read: async () => {
      const file = new File(Paths.document, name);
      if (file.exists) return await file.text();
      const next = new File(Paths.document, `${name}.next`);
      return next.exists ? await next.text() : null;
    },
    write: async (text) => {
      if (isForgotten(userId)) return;
      const next = new File(Paths.document, `${name}.next`);
      if (next.exists) next.delete();
      next.create();
      next.write(text);
      await next.move(new File(Paths.document, name), { overwrite: true });
    },
  };
}

/** A file of a person's own in the app's documents folder, written to a second file and moved over the first, so a
 *  phone that dies between the two still reads a whole copy; never written for an account already deleted, and
 *  removed with the account (`forgetPersonFiles`), as its name names them. */
function personFile(userId: string, name: string): TextStore {
  if (userId === "") throw new Error("kept only for somebody signed in");
  return {
    read: async () => {
      const file = new File(Paths.document, name);
      if (file.exists) return await file.text();
      const next = new File(Paths.document, `${name}.next`);
      return next.exists ? await next.text() : null;
    },
    write: async (text) => {
      if (isForgotten(userId)) return;
      const next = new File(Paths.document, `${name}.next`);
      if (next.exists) next.delete();
      next.create();
      next.write(text);
      await next.move(new File(Paths.document, name), { overwrite: true });
    },
  };
}

/** The workout a person is doing (64a-ii), written at every step. */
export const workoutRunFile = (userId: string): TextStore => personFile(userId, `workout-now-${userId}.json`);

/** A person's finished workouts not yet on the server (64a-ii). */
export const workoutsWaitingFile = (userId: string): TextStore => personFile(userId, `workouts-${userId}.json`);

/** The effort stars a person gave their workouts, not yet on the server (64a-iii). */
export const effortWaitingFile = (userId: string): TextStore => personFile(userId, `workout-effort-${userId}.json`);

/** The phone's copy of a person's saved workouts (64a-iv), so the list opens with no internet. */
export const savedCopyFile = (userId: string): TextStore => personFile(userId, `saved-workouts-${userId}.json`);

/** A person's saves and deletes of saved workouts not yet on the server (64a-iv). */
export const savedWaitingFile = (userId: string): TextStore => personFile(userId, `saved-changes-${userId}.json`);

/** A person's own numbers for each exercise (63g): what the server last gave, and the changes not yet on it. */
export const ownSetsFile = (userId: string): TextStore => personFile(userId, `own-sets-${userId}.json`);

/** Whether a person's workouts play their sounds (64a-vi), `{"on":false}` once they turn them off; removed with the
 *  account (`forgetPersonFiles`), as its name names them. */
export const workoutSoundsFile = (userId: string): TextStore => personFile(userId, `workout-sounds-${userId}.json`);

/** How often the coach has said how to do each exercise (53j), so that a member who does it every week is not told every time;
 *  on this phone alone, and removed with the account (`forgetPersonFiles`), as its name names them. */
export const howTosFile = (userId: string): TextStore => personFile(userId, `workout-how-tos-${userId}.json`);

/** When the person last ended a workout with a set of each exercise done (53m-ii): an exercise done in the last 90 days keeps its
 *  downloads, whatever room they take. On this phone alone, and removed with the account (`forgetPersonFiles`), as its name names
 *  them. */
export const exercisesDoneFile = (userId: string): TextStore => personFile(userId, `exercises-done-${userId}.json`);

/** Whether the person has been told what the camera keeps private (53a, spec Part 2 §11.8 step 7), `{"told":true}` once
 *  they have: told on the screen before the phone first asks for the camera, and never again. */
export const cameraToldFile = (userId: string): TextStore => personFile(userId, `camera-told-${userId}.json`);
