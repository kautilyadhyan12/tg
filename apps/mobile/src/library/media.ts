import { MEDIA_FILE, readMediaShown } from "@app/shared";
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { deleteAsync, getInfoAsync, readDirectoryAsync } from "expo-file-system/legacy";
import type { PhotoSignIn } from "../screens/gym/photoFiles";
import { dayOf, ROOM_BYTES, toRemove, type KeptOne } from "./mediaRoom";

/** An exercise's own picture, clip (62a) and voice (53k) on the phone. Each is the app's content, named by its own sha256, so it is
 *  kept by that name in the app's documents folder, for everybody signed in on this phone, and never asked for again.
 *  React Native's own picture sends no headers on Android, so each is downloaded with the person's token first. A
 *  download is kept only when its bytes are the file its name names: a broken or swapped file is thrown away, and the
 *  exercise goes on showing the app's own picture of its kind, or the coach leaves that line unsaid. Two download at a time, and what the newest Library no
 *  longer names is deleted (the camera hunt's D1: the folder only grew, and a workout asked for every file at once). */

export const mediaPath = (file: string): string => `/v1/library/media/${file}`;

const folder = () => new Directory(Paths.document, "library-media");
const NAMED = MEDIA_FILE;

// The whole folder is read through Expo's older file calls, by name (53m-ii, measured on Kd's phone with 1,329 files): the newer
// calls make an object of each file on the app's own thread, and listing the folder that way held the app 1,519 ms and its names
// 698 ms more, each file's size and date 0.8 ms a file; the older calls listed it in 21 ms and read its whole size in 40 ms, on
// the phone's own threads, the app free meanwhile. A file by itself (shown, downloaded, deleted) keeps the newer calls.
const folderUri = (here: Directory): string => here.uri.replace(/\/+$/, "");

/** The file's address on this phone when it has come; null until then, and for a name that is not one. Every screen that shows
 *  a kept file looks it up here, so this is where it is marked shown (53m-ii). */
export function keptMedia(file: string): string | null {
  if (!NAMED.test(file)) return null;
  try {
    const kept = new File(folder(), file);
    if (!kept.exists) return null;
    markShown(file);
    return kept.uri;
  } catch {
    return null;
  }
}

/** The day each kept file was last shown (53m-ii), in one small note in the same folder: past the room, the file shown longest
 *  ago goes first. It names nobody. A file is marked once each time the app is opened, never at each drawing of a screen, and
 *  the note is written a few seconds after the first mark, with every mark made by then. */
const SHOWN_NOTE = "shown.json";
/** How long after the first mark the note is written: short in a test that waits for it. */
export const shownTiming = { writeMs: 5_000 };
let shown = new Map<string, number>();
/** Shown since the app was opened: never removed while it stays open, as a screen may be showing it. */
let shownNow = new Set<string>();
let shownRead: Promise<void> | null = null;
let shownChanged = false;
let shownTimer: ReturnType<typeof setTimeout> | null = null;
let shownWriting: Promise<void> = Promise.resolve();
const today = () => dayOf(Date.now());

function readShown(): Promise<void> {
  shownRead ??= (async () => {
    let raw: unknown = null;
    try {
      const note = new File(folder(), SHOWN_NOTE);
      if (note.exists) raw = JSON.parse(await note.text());
    } catch {
      // A note that cannot be read: every file counts from the day it came.
    }
    // A mark made while the note was read stands.
    shown = new Map([...readMediaShown(raw), ...shown]);
  })();
  return shownRead;
}

function markShown(file: string): void {
  if (shownNow.has(file)) return;
  shownNow.add(file);
  const day = today();
  if (shown.get(file) === day) return;
  shown.set(file, day);
  shownChanged = true;
  shownTimer ??= setTimeout(() => {
    shownTimer = null;
    void writeShown();
  }, shownTiming.writeMs);
}

/** Writes the note of what was shown, where it changed: to a second file moved over the first, so a phone that dies between the
 *  two still reads a whole note. Never throws. */
export function writeShown(): Promise<void> {
  shownWriting = shownWriting
    .then(async () => {
      await readShown();
      if (!shownChanged) return;
      shownChanged = false;
      const here = folder();
      if (!here.exists) return;
      const next = new File(here, `${SHOWN_NOTE}.next`);
      if (next.exists) next.delete();
      next.create();
      next.write(JSON.stringify(Object.fromEntries(shown)));
      await next.move(new File(here, SHOWN_NOTE), { overwrite: true });
    })
    .catch(() => undefined);
  return shownWriting;
}

/** How many files' sizes are asked for together: the phone answers each on its own threads. */
const INFO_AT_ONCE = 64;

/** Keeps the downloads within their room (53m-ii): under it, one look at the folder's size and nothing more. Past it, the files
 *  are listed and the one shown longest ago goes, then the next, until it fits; never one `protect` names (read only past the
 *  room: every file of an exercise someone on this phone uses), one shown since the app was opened, or one being downloaded.
 *  Returns how many it removed; never throws. */
export async function keepToRoom(protect: () => Promise<ReadonlySet<string>>, room: number = ROOM_BYTES): Promise<number> {
  try {
    const here = folder();
    if (!here.exists) return 0;
    const base = folderUri(here);
    const whole = await getInfoAsync(base);
    if (!whole.exists || whole.size <= room) return 0;
    const [kept, names] = await Promise.all([protect(), readDirectoryAsync(base), readShown()]);
    const files: KeptOne[] = [];
    for (let at = 0; at < names.length; at += INFO_AT_ONCE) {
      const some = names.slice(at, at + INFO_AT_ONCE);
      const infos = await Promise.all(some.map((name) => getInfoAsync(`${base}/${name}`).catch(() => null)));
      some.forEach((name, i) => {
        const info = infos[i];
        if (info === undefined || info === null || !info.exists || info.isDirectory) return;
        // Its time in seconds, as the older calls give it.
        files.push({ name, bytes: info.size, shownDay: shown.get(name) ?? dayOf(info.modificationTime * 1000) });
      });
    }
    let removed = 0;
    for (const name of toRemove(files, (name) => kept.has(name) || shownNow.has(name) || asked.has(name), room)) {
      // A screen may have shown it, or asked for it again, while the folder was read.
      if (shownNow.has(name) || asked.has(name)) continue;
      try {
        await deleteAsync(`${base}/${name}`, { idempotent: true });
        removed += 1;
        if (shown.delete(name)) shownChanged = true;
      } catch {
        // Left for the next look.
      }
    }
    // What is no longer in the folder is no longer noted.
    const present = new Set(files.map((f) => f.name));
    for (const name of [...shown.keys()]) {
      if (present.has(name)) continue;
      shown.delete(name);
      shownChanged = true;
    }
    await writeShown();
    return removed;
  } catch {
    return 0;
  }
}

/** The sha256 of a file's bytes, as 64 small hex digits. */
export type Hasher = (bytes: Uint8Array) => Promise<string>;
const sha256: Hasher = async (bytes) => {
  const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

const refusedSignIn = (failure: unknown) => failure instanceof Error && /\b401\b/.test(failure.message);

/** One download a file, however many screens ask at once; a failed one is asked again the next time it is wanted. */
const asked = new Map<string, Promise<string>>();

/** At most this many downloads run at once, the rest waiting their turn in the order asked: each is read whole into the
 *  app's memory to be checked (a clip up to 20 MB), and a workout may ask for 50 exercises' pictures and clips at once.
 *  The voice has a line of its own, as many at a time: a voice clip is small (0.1 MB at most), and one asked for as Start is
 *  pressed must not wait behind a workout's pictures and clips (53k). */
export const AT_ONCE = 2;
interface Lane {
  running: number;
  waiting: (() => void)[];
}
const newLane = (): Lane => ({ running: 0, waiting: [] });
let pictures = newLane();
let voices = newLane();
const laneOf = (file: string): Lane => (file.endsWith(".m4a") ? voices : pictures);

/** Runs `job` once fewer than `AT_ONCE` of its line run, in the order asked. */
function inTurn<T>(lane: Lane, job: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const go = () => {
      lane.running += 1;
      const next = () => {
        lane.running -= 1;
        lane.waiting.shift()?.();
      };
      void job().then(
        (value) => {
          next();
          resolve(value);
        },
        (failure: unknown) => {
          next();
          reject(failure instanceof Error ? failure : new Error(String(failure)));
        },
      );
    };
    if (lane.running < AT_ONCE) go();
    else lane.waiting.push(go);
  });
}

/** Forgets the downloads in flight and waiting, and what was shown (a test's fresh start, as a new open of the app). */
export function forgetAskedMedia(): void {
  asked.clear();
  pictures = newLane();
  voices = newLane();
  if (shownTimer !== null) clearTimeout(shownTimer);
  shownTimer = null;
  shown = new Map();
  shownNow = new Set();
  shownRead = null;
  shownChanged = false;
}

/** Deletes every kept picture, clip and voice clip the Library no longer names, and every unfinished download nobody is making. A
 *  file being downloaded now is never touched. `named`: every file the newest Library names. Never throws; returns how
 *  many it removed. */
export async function cleanMedia(named: ReadonlySet<string>): Promise<number> {
  let names: string[];
  let base: string;
  try {
    const here = folder();
    if (!here.exists) return 0;
    base = folderUri(here);
    names = await readDirectoryAsync(base);
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    const unfinished = name.endsWith(".part");
    const of = unfinished ? name.slice(0, -".part".length) : name;
    if (asked.has(of)) continue;
    if (!unfinished && (!NAMED.test(name) || named.has(name))) continue;
    try {
      await deleteAsync(`${base}/${name}`, { idempotent: true });
      removed += 1;
    } catch {
      // Left for the next clean-up.
    }
  }
  return removed;
}

/** The file's address on this phone, downloading it first when it is not kept. Refused when it did not come, when
 *  nobody is signed in, or when what came is not the file its name names. */
export function fetchMedia(apiUrl: string, file: string, signIn: PhotoSignIn, hash: Hasher = sha256): Promise<string> {
  const kept = keptMedia(file);
  if (kept !== null) return Promise.resolve(kept);
  if (!NAMED.test(file)) return Promise.reject(new Error("not a picture's, clip's or voice clip's name"));
  const had = asked.get(file);
  if (had !== undefined) return had;
  const next = inTurn(laneOf(file), () => download(apiUrl, file, signIn, hash));
  asked.set(file, next);
  void next.then(
    () => asked.delete(file),
    () => asked.delete(file),
  );
  return next;
}

async function download(apiUrl: string, file: string, signIn: PhotoSignIn, hash: Hasher): Promise<string> {
  const here = folder();
  here.create({ intermediates: true, idempotent: true });
  const part = new File(here, `${file}.part`);
  const fetchAs = async (token: string) => {
    await File.downloadFileAsync(`${apiUrl}${mediaPath(file)}`, part, { headers: { authorization: `Bearer ${token}` }, idempotent: true });
  };
  await signIn.refreshIfDue();
  const token = signIn.accessToken();
  if (token === null) throw new Error("Nobody is signed in.");
  try {
    await fetchAs(token);
  } catch (failure) {
    if (!refusedSignIn(failure)) throw failure;
    // A token the server no longer takes: renewed unless another download has done so, and asked once more.
    if (signIn.accessToken() === token) await signIn.refresh();
    const renewed = signIn.accessToken();
    if (renewed === null || renewed === token) throw failure;
    await fetchAs(renewed);
  }
  const got = await hash(new Uint8Array(await part.arrayBuffer()));
  if (got !== file.slice(0, 64)) {
    part.delete();
    throw new Error("What came is not the file its name names.");
  }
  const kept = new File(here, file);
  await part.move(kept, { overwrite: true });
  markShown(file);
  return kept.uri;
}
