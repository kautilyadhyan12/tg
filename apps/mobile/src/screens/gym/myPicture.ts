import { useEffect, useState } from "react";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { MY_PICTURE_PATH, PERSON_PICTURE_MAX_BYTES, PERSON_PICTURE_SEND_SIDE, PHOTO_REFUSED, PHOTO_REFUSED_NO_STAFF, myPictureResponseSchema, type MyPictureResponse } from "@app/shared";
import type { Session } from "../../session/session";
import { useSession } from "../../session/SessionProvider";
import { askPicturesAgain } from "./personPictures";
import { POST_PHOTO_QUALITIES, postPhotoToSend, type PostPhotoReading } from "./postDraft";

// The person's own photo (44d): what the server holds, told to every page that shows it, and a new one made small and sent.

type Mine = MyPictureResponse | null;
/** Whose it is, so that one person's is never shown to the next to sign in on this phone. */
let held: { userId: string; mine: MyPictureResponse } | null = null;
const watchers = new Set<() => void>();

function keep(userId: string, mine: MyPictureResponse): void {
  held = { userId, mine };
  for (const tell of watchers) tell();
}

/** The read under way, shared by every part of a page that asks at the same moment. */
let going: { session: Session; userId: string; done: Promise<void> } | null = null;
/** Raised by each read and each change, so that an answer still on its way is never taken over a newer one. */
let newest = 0;

function read(session: Session, userId: string): Promise<void> {
  if (going !== null && going.session === session && going.userId === userId) return going.done;
  newest += 1;
  const asked = newest;
  const done = session.signedIn({ method: "GET", path: MY_PICTURE_PATH }, myPictureResponseSchema).then((answer) => {
    if (asked !== newest) return;
    going = null;
    if (answer.kind === "ok") keep(userId, answer.data);
  });
  going = { session, userId, done };
  return done;
}

/** Their date of birth has changed, and with it whether they may have a photo. */
export async function askMyPictureAgain(session: Session, userId: string): Promise<void> {
  going = null;
  await read(session, userId);
  askPicturesAgain();
}

/** The person's own photo and whether they may add one; null until the server has said. `asking`: only while it is needed. */
export function useMyPicture(asking: boolean): Mine {
  const { session, state } = useSession();
  const me = state.kind === "in" ? state.user.id : null;
  const [, changed] = useState(0);
  useEffect(() => {
    if (!asking || me === null) return undefined;
    const tell = () => {
      changed((n) => n + 1);
    };
    watchers.add(tell);
    void read(session, me);
    return () => {
      watchers.delete(tell);
    };
  }, [asking, me, session]);
  return held !== null && held.userId === me ? held.mine : null;
}

/** The photo as it goes up: the middle square of it, small, and rebuilt by the shared cleaner, so nothing of where or when it
 *  was taken goes with it. */
export async function drawnForCircle(uri: string): Promise<PostPhotoReading> {
  const upright = await ImageManipulator.manipulate(uri).renderAsync();
  const side = Math.min(upright.width, upright.height);
  let last: PostPhotoReading = { ok: false, problem: "unreadable" };
  for (const quality of POST_PHOTO_QUALITIES) {
    const context = ImageManipulator.manipulate(upright);
    if (upright.width !== upright.height) context.crop({ originX: Math.floor((upright.width - side) / 2), originY: Math.floor((upright.height - side) / 2), width: side, height: side });
    const most = Math.min(side, PERSON_PICTURE_SEND_SIDE);
    context.resize({ width: most, height: most });
    const small = await context.renderAsync();
    const saved = await small.saveAsync({ format: SaveFormat.WEBP, compress: quality, base64: true });
    last = postPhotoToSend(saved.base64 ?? "", PERSON_PICTURE_MAX_BYTES);
    if (last.ok || last.problem !== "too_big") return last;
  }
  return last;
}

/** `waiting`: it is with the staff of a business of theirs, who have not allowed it yet (44e). `next`: what the person can do
 *  about one that did not go: send it again, ask the staff about one the check refused, or only choose another. */
export type PictureSaved = { ok: true; waiting: boolean } | { ok: false; words: string; next: "again" | "ask" | "another" };
/** The server checks a photo before it answers, twice where the check blinks. */
const CHECK_WAIT_MS = 30_000;
const NOT_SAVED = "Can't connect. Check your internet and try again.";

async function change(session: Session, userId: string, request: { method: "PUT" | "DELETE"; body?: unknown }): Promise<PictureSaved> {
  const answer = await session.signedIn({ ...request, path: MY_PICTURE_PATH, waitMs: CHECK_WAIT_MS }, myPictureResponseSchema);
  if (answer.kind === "refused") return { ok: false, words: answer.message, next: answer.error === PHOTO_REFUSED ? "ask" : answer.error === PHOTO_REFUSED_NO_STAFF ? "another" : "again" };
  if (answer.kind !== "ok") return { ok: false, words: NOT_SAVED, next: "again" };
  newest += 1;
  going = null;
  keep(userId, answer.data);
  askPicturesAgain();
  return { ok: true, waiting: answer.data.waiting };
}

/** `pictureKey`: the same for the same photo sent again after a lost answer, which is then one photo. `askStaff`: it goes to
 *  the staff of their businesses where the check refuses it. */
export const sendPicture = (session: Session, userId: string, photo: { pictureKey: string; contentBase64: string }, askStaff: boolean): Promise<PictureSaved> =>
  change(session, userId, { method: "PUT", body: askStaff ? { ...photo, askStaff } : photo });
export const removeMyPicture = (session: Session, userId: string): Promise<PictureSaved> => change(session, userId, { method: "DELETE" });
