// Where a share card's pictures wait on the phone (ROADMAP Stage 5 39e): in the app's own cache, in `share/`, a numbered
// folder for each press of Share, Save to phone or Add to Instagram story, whose pictures it holds together. Instagram is
// handed files from `share/` alone (modules/instagram-story). Two presses' pictures stay at most, the newest and the one
// before it, since the app it was sent to may still be reading; nothing stays once nobody is signed in (39e's security
// pass, H1: a card and the photo on it outlived Sign out and Delete account).
//
// THE WORST THING HERE: a card, or the person's photo, left on the phone for the next person who holds it.
import { Directory, Paths } from "expo-file-system";

const home = () => new Directory(Paths.cache, "share");

/** Where the phone's own packages leave a photo picked, taken or drawn again, for every page that asks for one. */
const PHOTO_FOLDERS = ["ImagePicker", "Camera", "ImageManipulator"] as const;

const numberOf = (folder: Directory): number => (/^\d+$/.test(folder.name) ? Number(folder.name) : 0);
const pressFolders = (): Directory[] => {
  const here = home();
  return here.exists ? here.list().filter((one): one is Directory => one instanceof Directory) : [];
};
export const pressFolder = (press: number): Directory => new Directory(home(), String(press));

/** One that cannot be deleted now is left for the next try, or for the phone to clear with the rest of its cache. */
function letGo(one: { delete: () => void }): void {
  try {
    one.delete();
  } catch {
    // Never a reason to take the page down.
  }
}

/** Until 39e a press's folder was `share-<its time>`, right in the cache. */
function letOldKindGo(): void {
  try {
    for (const one of Paths.cache.list()) if (one.name.startsWith("share-")) letGo(one);
  } catch {
    // As above.
  }
}

/** A press's own folder, made as it begins, and its number: one more than the biggest there, never the phone's clock,
 *  which can be put back (39e's integrity pass, L2). Of the older ones only the newest with a picture in it stays: a press
 *  that failed before it made one is no card sent (the re-check's N3). */
export function newPress(): number {
  letOldKindGo();
  const all = pressFolders();
  const press = Math.max(0, ...all.map(numberOf)) + 1;
  const older = all.filter((one) => one.list().length > 0).sort((a, b) => numberOf(a) - numberOf(b));
  const kept = older.at(-1);
  for (const one of all) if (one !== kept) letGo(one);
  pressFolder(press).create({ intermediates: true, idempotent: true });
  return press;
}

function empty(names: readonly string[]): void {
  for (const name of names) {
    const folder = new Directory(Paths.cache, name);
    try {
      if (folder.exists) folder.delete();
    } catch {
      // Tried again the next time.
    }
  }
}

/** As the app starts: a photo picked or taken for a card, or for any other page, that the app was closed in the middle of,
 *  so the page never let its copy go. No page keeps anything it still needs there. */
export function forgetPhotoCopies(): void {
  empty(PHOTO_FOLDERS);
}

/** With nobody signed in, no card stays on the phone, nor any photo picked or taken for one. */
export function forgetShares(): void {
  letOldKindGo();
  empty(["share", ...PHOTO_FOLDERS]);
}
