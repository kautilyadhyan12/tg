import { File, Paths, type Directory } from "expo-file-system";
import { isForgotten } from "../../session/personFiles";
import type { TextStore } from "./outbox";

/** A person's waiting meals, in the app's own documents folder, which Android keeps until the app is
 *  removed. One file a person, so a meal is only ever sent as the person who logged it. Written to a
 *  second file and moved over the first; the move deletes the first before it renames, so a phone
 *  that dies between the two leaves only the second, and a read finds it there. */
export function mealFile(userId: string): TextStore {
  return keptFile(userId, `meals-${userId}.json`, `meals-${userId}.unread.json`);
}

/** A person's waiting body measurements (ROADMAP Stage 5 35c-ii), kept as their meals are. */
export function bodyFile(userId: string): TextStore {
  return keptFile(userId, `body-${userId}.json`, `body-${userId}.unread.json`);
}

/** A person's saved runs not yet on the server (ROADMAP Stage 5 37a), kept as their meals are. */
export function runFile(userId: string): TextStore {
  return keptFile(userId, `runs-${userId}.json`, `runs-${userId}.unread.json`);
}

/** A person's minutes in the app not yet on the server (ROADMAP Stage 5 21f), kept as their meals are. */
export function minutesFile(userId: string): TextStore {
  return keptFile(userId, `minutes-${userId}.json`, `minutes-${userId}.unread.json`);
}

/** Each kept file's last write, so the next waits for it. The phone moves the second file over the first on a thread of
 *  its own, as "delete the first, then rename the second": two writes of one file at once could delete each other's and
 *  leave no file at all, and every waiting run was lost once the app closed (the two extra passes over running,
 *  integrity H1). So the writes of one file take turns, each in the order it was asked, whoever asks. */
const writing = new Map<string, Promise<void>>();

/** `emptyRemoves`: an empty write removes the file, in its turn (the photo meal, saved or thrown away). `folder`: where it
 *  is kept, the documents folder unless said; `mayKeep`: asked before each read and write, and where it says no nothing is
 *  written (an iPhone's health files, `watch/healthFiles.ts`). */
export function keptFile(
  userId: string,
  name: string,
  unread: string,
  { emptyRemoves = false, folder = () => Paths.document, mayKeep }: { emptyRemoves?: boolean; folder?: () => Directory; mayKeep?: () => Promise<boolean> } = {},
): TextStore {
  const writeNow = async (text: string): Promise<void> => {
    const allowed = mayKeep === undefined || (await mayKeep());
    // Their account was deleted: nothing of theirs is written back.
    if (isForgotten(userId)) return;
    const next = new File(folder(), `${name}.next`);
    if (emptyRemoves && text === "") {
      if (next.exists) next.delete();
      const file = new File(folder(), name);
      if (file.exists) file.delete();
      return;
    }
    if (!allowed) throw new Error("these files may not be written on this phone");
    if (next.exists) next.delete();
    next.create();
    next.write(text);
    await next.move(new File(folder(), name), { overwrite: true });
  };
  return {
    read: async () => {
      if (mayKeep !== undefined) await mayKeep();
      const file = new File(folder(), name);
      if (file.exists) return await file.text();
      const next = new File(folder(), `${name}.next`);
      return next.exists ? await next.text() : null;
    },
    write: (text) => {
      const turn = (writing.get(name) ?? Promise.resolve()).then(() => writeNow(text));
      const done = turn.then(
        () => undefined,
        () => undefined,
      );
      writing.set(name, done);
      void done.then(() => {
        if (writing.get(name) === done) writing.delete(name);
      });
      return turn;
    },
    // The last file that could not all be read, kept as it was.
    aside: (text) => {
      if (isForgotten(userId)) return Promise.resolve();
      const kept = new File(folder(), unread);
      if (kept.exists) kept.delete();
      kept.create();
      kept.write(text);
      return Promise.resolve();
    },
  };
}

/** A photo's file in the app's own cache, once it has been read: the camera's, the gallery's copy, or
 *  the small one drawn from it. A file anywhere else is the person's own and is left alone. */
export function removeCachedPhoto(uri: string): void {
  try {
    if (!uri.includes("/cache/")) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Not kept for long by the phone either; nothing a person can do about it.
  }
}

/** A person's photo meal not yet saved (ROADMAP Stage 5 33b-i): one file a person, written whole,
 *  and removed once the meal is saved or thrown away (an empty write). Written as the waiting meals
 *  are, to a second file moved over the first, so an app closed mid-write still holds the meal (food
 *  hunt C5): it was deleted first and written after. */
export function photoSheetFile(userId: string): TextStore {
  const { read, write } = keptFile(userId, `photo-meal-${userId}.json`, `photo-meal-${userId}.unread.json`, { emptyRemoves: true });
  return { read, write };
}
