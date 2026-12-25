import { Directory, File, Paths } from "expo-file-system";
import { AppState, type NativeEventSubscription } from "react-native";
import { PERSON_PICTURES_ASKED, personPicturesPath, personPicturesResponseSchema, type PersonPicture } from "@app/shared";
import type { Session } from "../../session/session";

// People's own pictures on this phone (44d). A page draws a circle for each person; the circles ask here, and everybody asked
// about in the same moment goes in one question to the server, which answers only with the pictures this member may be shown
// at this business. A picture is drawn only while the newest answer names it: one its person or the staff took away is gone
// from every circle at the next answer, and its file with it. Asked again when a page opens after a while, when the app comes
// back, and after anything here that changes who is shown. All of it goes when nobody is signed in.

type Asker = Pick<Session, "signedIn">;

interface Entry {
  /** The server's newest answer: null for no picture to show; undefined before the first. */
  picture: PersonPicture | null | undefined;
  /** When it was answered; 0 to ask again. */
  at: number;
  /** The question on its way: an older one's answer is not taken over it. */
  asked: number;
  watchers: Set<() => void>;
}

/** An answer this old is asked again when a page opens on it. */
const FRESH_MS = 15_000;
/** Circles drawn together ask together. */
const GATHER_MS = 30;

const places = new Map<string, Map<string, Entry>>();
const waiting = new Map<string, Set<string>>();
let timer: ReturnType<typeof setTimeout> | null = null;
let asker: Asker | null = null;
let round = 0;
let appBack: NativeEventSubscription | null = null;
let watched = 0;

const folder = () => new Directory(Paths.cache, "person-pictures");

function entryOf(gymId: string, userId: string): Entry {
  let place = places.get(gymId);
  if (place === undefined) places.set(gymId, (place = new Map<string, Entry>()));
  let entry = place.get(userId);
  if (entry === undefined) place.set(userId, (entry = { picture: undefined, at: 0, asked: 0, watchers: new Set() }));
  return entry;
}

function dropFile(pictureId: string): void {
  files.delete(pictureId);
  try {
    const kept = new File(folder(), pictureId);
    if (kept.exists) kept.delete();
  } catch {
    // The phone empties this folder itself when it needs the room.
  }
}

function answer(gymId: string, userId: string, picture: PersonPicture | null): void {
  const entry = entryOf(gymId, userId);
  const had = entry.picture;
  entry.picture = picture;
  entry.at = Date.now();
  if (had !== null && had !== undefined && had.pictureId !== picture?.pictureId) dropFile(had.pictureId);
  if (had?.pictureId !== picture?.pictureId || had?.reported !== picture?.reported || had?.hidden !== picture?.hidden || had === undefined) for (const tell of entry.watchers) tell();
}

async function askFor(gymId: string, people: readonly string[], number: number): Promise<void> {
  if (asker === null) return;
  const reply = await asker.signedIn({ method: "POST", path: personPicturesPath(gymId), body: { people } }, personPicturesResponseSchema);
  const mine = people.filter((id) => places.get(gymId)?.get(id)?.asked === number);
  // No answer leaves what is drawn, and the next page asks again. A place this person is not in has no picture for them.
  if (reply.kind !== "ok" && !(reply.kind === "refused" && reply.status === 404)) return;
  const found = new Map(reply.kind === "ok" ? reply.data.pictures.map((p) => [p.userId, p]) : []);
  for (const id of mine) answer(gymId, id, found.get(id) ?? null);
}

function send(): void {
  timer = null;
  const all = [...waiting];
  waiting.clear();
  for (const [gymId, set] of all) {
    const people = [...set];
    for (let i = 0; i < people.length; i += PERSON_PICTURES_ASKED) {
      round += 1;
      const some = people.slice(i, i + PERSON_PICTURES_ASKED);
      for (const id of some) entryOf(gymId, id).asked = round;
      void askFor(gymId, some, round);
    }
  }
}

function gather(gymId: string, userId: string): void {
  const set = waiting.get(gymId) ?? new Set<string>();
  set.add(userId);
  waiting.set(gymId, set);
  timer ??= setTimeout(send, GATHER_MS);
}

/** Asks again for everybody now drawn, at one business or at all of them: something here changed who is shown. */
export function askPicturesAgain(gymId?: string): void {
  for (const [id, place] of places) {
    if (gymId !== undefined && id !== gymId) continue;
    for (const [userId, entry] of place) {
      entry.at = 0;
      if (entry.watchers.size > 0) gather(id, userId);
    }
  }
}

/** The newest answer about this person here; undefined before the first. */
export const pictureNow = (gymId: string, userId: string): PersonPicture | null | undefined => places.get(gymId)?.get(userId)?.picture;

/** Watches one person's picture at one business, asking for it where the answer is not new. */
export function watchPicture(session: Asker, gymId: string, userId: string, tell: () => void): () => void {
  asker = session;
  const entry = entryOf(gymId, userId);
  entry.watchers.add(tell);
  watched += 1;
  appBack ??= AppState.addEventListener("change", (state) => {
    if (state === "active") askPicturesAgain();
  });
  if (Date.now() - entry.at > FRESH_MS) gather(gymId, userId);
  return () => {
    entry.watchers.delete(tell);
    watched -= 1;
    if (watched > 0) return;
    appBack?.remove();
    appBack = null;
  };
}

// ── THE FILES ──

const files = new Map<string, Promise<string>>();
/** A board of a hundred people asks for this many files at a time. */
const AT_ONCE = 6;
let coming = 0;
const inLine: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (coming >= AT_ONCE) await new Promise<void>((go) => inLine.push(go));
  coming += 1;
  try {
    return await work();
  } finally {
    coming -= 1;
    inLine.shift()?.();
  }
}

/** The sign-in a file is asked with, as a post's photo is. */
type FileSignIn = Pick<Session, "accessToken" | "refreshIfDue">;

async function read(url: string, pictureId: string, signIn: FileSignIn): Promise<string> {
  const here = folder();
  const kept = new File(here, pictureId);
  if (kept.exists) return kept.uri;
  await signIn.refreshIfDue();
  const token = signIn.accessToken();
  if (token === null) throw new Error("Nobody is signed in.");
  here.create({ intermediates: true, idempotent: true });
  // Under a name of its own until it is whole: a download cut short is never taken for the picture.
  const coming = new File(here, `${pictureId}.part`);
  await File.downloadFileAsync(url, coming, { headers: { authorization: `Bearer ${token}` }, idempotent: true });
  await coming.move(kept, { overwrite: true });
  return new File(here, pictureId).uri;
}

/** The picture's file on this phone: one download each, whoever asks; refused where it did not come, and asked again the next
 *  time a circle shows it. */
export function pictureFile(url: string, pictureId: string, signIn: FileSignIn): Promise<string> {
  const had = files.get(pictureId);
  if (had !== undefined) return had;
  const next = inTurn(() => read(url, pictureId, signIn));
  files.set(pictureId, next);
  next.then(
    () => {
      // Taken away, or signed out, while it was on its way: its file goes too. One asked for again since is that one's.
      if (!files.has(pictureId)) dropFile(pictureId);
    },
    () => {
      if (files.get(pictureId) === next) files.delete(pictureId);
    },
  );
  return next;
}

/** Forgets everybody: nobody is signed in. */
export function forgetPersonPictures(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  waiting.clear();
  places.clear();
  files.clear();
  asker = null;
  try {
    const here = folder();
    if (here.exists) here.delete();
  } catch {
    // Never a reason to take the app down.
  }
}
