// Photo files still to be removed from the store (`photo_files_to_remove`). A photo's row
// goes in the database's own step and its file after it; the key is on this list from that
// step until the file has gone, so a file that would not go is tried again.
import type { Sql } from "postgres";
import { newestPictureKeys } from "../pictures/repo.js";
import * as repo from "./repo.js";

export interface PhotoFilesDeps {
  sql: Sql;
  photos: { remove(key: string): Promise<boolean> };
}

/** No request is still writing a file it listed this long ago. */
const SETTLED_MINUTES = 60;
const SWEEP_LIMIT = 1000;

/** Removes the files of those of `keys` still on the list and takes each off it once its
 *  file has gone; how many stay. `missingIsGone`: a key with no file under it counts as
 *  gone. Only the api, whose store the files are in, may say so. */
export async function removeListed(deps: PhotoFilesDeps, keys: readonly string[], missingIsGone: boolean): Promise<number> {
  const listed = await repo.queuedAmong(deps.sql, keys);
  const gone: string[] = [];
  for (const key of listed) {
    try {
      if ((await deps.photos.remove(key)) || missingIsGone) gone.push(key);
    } catch {
      // Stays listed.
    }
  }
  // One write for them all: each write waits for the disk.
  await repo.unqueueFiles(deps.sql, gone);
  return listed.length - gone.length;
}

export interface LeftoverDeps {
  sql: Sql;
  photos: { remove(key: string): Promise<boolean>; get(key: string): Promise<Uint8Array | null> };
}

const PERSON = "person-picture";
/** Whose photo a key is: the gym of `gym-post/{gymId}/{photoId}.jpg`, or for a person's own picture (44d) people's
 *  pictures as a whole, since a person has only one. */
const ownerOf = (key: string): string => (key.startsWith(`${PERSON}/`) ? PERSON : (key.split("/")[1] ?? ""));

/** Whether this store is the one the api writes to, as far as this owner shows: it holds a
 *  photo the database says they have. A worker rooted at another folder holds none. */
async function holdsTheirPhotos(deps: LeftoverDeps, owner: string): Promise<boolean> {
  const newest = owner === PERSON ? await newestPictureKeys(deps.sql, 3) : await repo.newestPhotoKeys(deps.sql, owner, 3);
  for (const key of newest) {
    try {
      if ((await deps.photos.get(key)) !== null) return true;
    } catch {
      // Not proof either way.
    }
  }
  return false;
}

/** Tries again the files an earlier try left; how many stay. A listed key with no file
 *  under it (the file went and the list could not be written at that instant) counts as
 *  gone only where the store is shown to be the api's; otherwise it stays, and is counted. */
export async function removeLeftovers(deps: LeftoverDeps): Promise<number> {
  const byOwner = new Map<string, string[]>();
  for (const key of await repo.queuedFor(deps.sql, SETTLED_MINUTES, SWEEP_LIMIT)) {
    byOwner.set(ownerOf(key), [...(byOwner.get(ownerOf(key)) ?? []), key]);
  }
  let left = 0;
  for (const [owner, keys] of byOwner) {
    left += await removeListed(deps, keys, await holdsTheirPhotos(deps, owner));
  }
  return left;
}
