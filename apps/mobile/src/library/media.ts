import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import type { PhotoSignIn } from "../screens/gym/photoFiles";

/** An exercise's own picture, clip (62a) and voice (53k) on the phone. Each is the app's content, named by its own sha256, so it is
 *  kept by that name in the app's documents folder, for everybody signed in on this phone, and never asked for again.
 *  React Native's own picture sends no headers on Android, so each is downloaded with the person's token first. A
 *  download is kept only when its bytes are the file its name names: a broken or swapped file is thrown away, and the
 *  exercise goes on showing the app's own picture of its kind, or the coach leaves that line unsaid. Two download at a time, and what the newest Library no
 *  longer names is deleted (the camera hunt's D1: the folder only grew, and a workout asked for every file at once). */

export const mediaPath = (file: string): string => `/v1/library/media/${file}`;

const folder = () => new Directory(Paths.document, "library-media");
const NAMED = /^[0-9a-f]{64}\.(?:webp|mp4|m4a)$/;

/** The file's address on this phone when it has come; null until then, and for a name that is not one. */
export function keptMedia(file: string): string | null {
  if (!NAMED.test(file)) return null;
  try {
    const kept = new File(folder(), file);
    return kept.exists ? kept.uri : null;
  } catch {
    return null;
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

/** Forgets the downloads in flight and waiting (a test's fresh start). */
export function forgetAskedMedia(): void {
  asked.clear();
  pictures = newLane();
  voices = newLane();
}

/** Deletes every kept picture, clip and voice clip the Library no longer names, and every unfinished download nobody is making. A
 *  file being downloaded now is never touched. `named`: every file the newest Library names. Never throws; returns how
 *  many it removed. */
export function cleanMedia(named: ReadonlySet<string>): number {
  let inside: (Directory | File)[];
  try {
    const here = folder();
    if (!here.exists) return 0;
    inside = here.list();
  } catch {
    return 0;
  }
  let removed = 0;
  for (const one of inside) {
    if (!(one instanceof File)) continue;
    const name = one.name;
    const unfinished = name.endsWith(".part");
    const of = unfinished ? name.slice(0, -".part".length) : name;
    if (asked.has(of)) continue;
    if (!unfinished && (!NAMED.test(name) || named.has(name))) continue;
    try {
      one.delete();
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
  return kept.uri;
}
