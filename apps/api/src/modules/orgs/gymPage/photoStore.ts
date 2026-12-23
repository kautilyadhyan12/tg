// Where a gym page's photos are kept (ROADMAP 20c-iv-b; Stage 4 item 4's first part).
//
// One swap point: the server's own disk now, Cloudflare R2 at deploy (Stage 4 item 1),
// behind the same three calls. A key is made by the server alone
// (`gym-page/{gymId}/{photoId}.{ext}`) and checked here again before it becomes a path,
// so nothing a person sends can name a file.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface PhotoStore {
  put(key: string, bytes: Uint8Array): Promise<void>;
  /** The photo's bytes, or null when there is none under the key. */
  get(key: string): Promise<Uint8Array | null>;
  /** Removes it; a key with nothing under it is not an error. False when there was nothing
   *  to remove, so a caller that must know the file is gone can tell. */
  remove(key: string): Promise<boolean>;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** `gym-page/…` is a gym page's photo, `gym-post/…` a photo on one of its posts (19b-i),
 *  `gym-event/…` an event's poster (19c-i), `gym-logo/…` the business's logo (Q2),
 *  `person-picture/…` a person's own picture, under the person (44d). */
const KEY = new RegExp(`^(gym-(page|post|event|logo)|person-picture)/${UUID}/${UUID}(-small)?\\.(jpg|png|webp)$`);

const EXTENSION = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

export function photoKey(gymId: string, photoId: string, type: keyof typeof EXTENSION): string {
  // An id may arrive in capitals (a UUID is the same either way); a key is always lower case.
  const key = `gym-page/${gymId.toLowerCase()}/${photoId.toLowerCase()}.${EXTENSION[type]}`;
  if (!KEY.test(key)) throw new Error("photo key out of shape");
  return key;
}

export function postPhotoKey(gymId: string, photoId: string, type: keyof typeof EXTENSION): string {
  const key = `gym-post/${gymId.toLowerCase()}/${photoId.toLowerCase()}.${EXTENSION[type]}`;
  if (!KEY.test(key)) throw new Error("photo key out of shape");
  return key;
}

export function eventPosterKey(gymId: string, posterId: string, type: keyof typeof EXTENSION): string {
  const key = `gym-event/${gymId.toLowerCase()}/${posterId.toLowerCase()}.${EXTENSION[type]}`;
  if (!KEY.test(key)) throw new Error("photo key out of shape");
  return key;
}

export function personPictureKey(userId: string, pictureId: string, type: keyof typeof EXTENSION): string {
  const key = `person-picture/${userId.toLowerCase()}/${pictureId.toLowerCase()}.${EXTENSION[type]}`;
  if (!KEY.test(key)) throw new Error("photo key out of shape");
  return key;
}

/** A photo's or the logo's small copy (Q6): beside it, under its key with `-small` before the ending, of its own type. */
export function smallKeyOf(key: string, type: keyof typeof EXTENSION): string {
  const small = key.replace(/\.(jpg|png|webp)$/, `-small.${EXTENSION[type]}`);
  if (small === key || !KEY.test(small) || small.split("-small.").length !== 2) throw new Error("photo key out of shape");
  return small;
}

/** Every key a photo's small copy can be under, whatever its type: each goes with the photo. */
export function smallKeysOf(key: string): string[] {
  return KEY.test(key) && !key.includes("-small.") ? SMALL_TYPES.map((type) => smallKeyOf(key, type)) : [];
}
const SMALL_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export function logoKey(gymId: string, logoId: string, type: keyof typeof EXTENSION): string {
  const key = `gym-logo/${gymId.toLowerCase()}/${logoId.toLowerCase()}.${EXTENSION[type]}`;
  if (!KEY.test(key)) throw new Error("photo key out of shape");
  return key;
}

const LOGO_KEY = new RegExp(`^gym-logo/${UUID}/(${UUID})\\.(jpg|png|webp)$`);
const TYPE_OF_EXTENSION = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

/** A logo key's id and picture type, read back from the key the server made; null for anything else. */
export function readLogoKey(key: string): { id: string; contentType: keyof typeof EXTENSION } | null {
  const found = LOGO_KEY.exec(key);
  const id = found?.[1];
  const ext = found?.[2];
  if (id === undefined || (ext !== "jpg" && ext !== "png" && ext !== "webp")) return null;
  return { id, contentType: TYPE_OF_EXTENSION[ext] };
}

function pathFor(root: string, key: string): string {
  if (!KEY.test(key)) throw new Error("photo key out of shape");
  return join(root, ...key.split("/"));
}

const isMissing = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "code" in err && err.code === "ENOENT";

/** Files under `root`. Written to a temporary name and renamed, so a reader never sees
 *  half a photo. */
export function createDiskPhotoStore(root: string): PhotoStore {
  return {
    async put(key, bytes) {
      const path = pathFor(root, key);
      await mkdir(dirname(path), { recursive: true });
      const temporary = `${path}.${randomUUID()}.part`;
      await writeFile(temporary, bytes);
      await rename(temporary, path);
    },
    async get(key) {
      try {
        // A Buffer is a Uint8Array: handed on as read, never copied.
        return await readFile(pathFor(root, key));
      } catch (err) {
        if (isMissing(err)) return null;
        throw err;
      }
    },
    async remove(key) {
      try {
        await rm(pathFor(root, key));
        return true;
      } catch (err) {
        if (isMissing(err)) return false;
        throw err;
      }
    },
  };
}
