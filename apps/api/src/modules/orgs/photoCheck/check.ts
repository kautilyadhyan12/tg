// THE CHECK OF A MEMBER'S PHOTO (ROADMAP Stage 5 item 44e; `rulings/2026-12-24-44e-photo-check-plan.md`).
//
// The one place that says what a photo is checked by: OpenAI's free check now, KWAZO's own once there is revenue. Whatever
// answers, only "fine" lets a photo be shown; anything else, and no answer at all, keeps it back.
import type { Sql } from "postgres";
import { AI_PHOTOS_NOT_AGREED, AI_PHOTOS_WORDS, GYM_POST_WORDS, PHOTOS_DAY_FULL, PHOTO_CHECK_WORDS, PHOTO_NOT_CHECKED, PHOTO_REFUSED, PHOTO_REFUSED_NO_STAFF } from "@app/shared";
import type { RedisLike } from "../../../redis.js";
import { aiPhotosAllowed } from "../../users/repo.js";
import { OrgsError } from "../service.js";

/** The photo as it is to be kept: cleaned, so nothing of where or when it was taken is in it. */
export interface PhotoToCheck {
  bytes: Uint8Array;
  contentType: string;
}

/** `refused`: it is very sure the photo shows nudity. `unreadable`: it could not open this photo. `unavailable`: it could
 *  not be asked, or what it said could not be read. `not_agreed`: its person does not agree to it being sent, and it was not. */
export type PhotoAnswer = "fine" | "refused" | "unreadable" | "unavailable" | "not_agreed";

export interface PhotoCheck {
  /** `mayStill`: whether its person agrees now, asked before every time the photo leaves, a second try too (41n, round one H1). */
  check(photo: PhotoToCheck, mayStill: () => Promise<boolean>): Promise<PhotoAnswer>;
}

export interface CheckDeps {
  sql: Sql;
  photoCheck: PhotoCheck;
  redis: Pick<RedisLike, "incrWithTtl" | "decrIfPositive">;
}

/** How many photos of one person's the check refuses or cannot open in a day, their own and their posts' together, before it
 *  looks at no more: neither costs its sender anything, and all of KWAZO asks OpenAI through one key. */
export const PHOTOS_REFUSED_A_DAY = 20;
const DAY_SECONDS = 24 * 60 * 60;

/** The answer about each photo. None is asked about unless its person agrees to OpenAI checking them (41n), the staff's
 *  look at a refused one included: it is asked of them only once the check has refused it. Each is counted before it is asked about and given back where it is fine or could not be
 *  asked about, so that many sent at once are held to the day's too. */
async function ask({ sql, photoCheck, redis }: CheckDeps, userId: string, photos: readonly PhotoToCheck[]): Promise<PhotoAnswer[]> {
  if (photos.length === 0) return [];
  const notAgreed = (): OrgsError => new OrgsError(403, AI_PHOTOS_NOT_AGREED, AI_PHOTOS_WORDS.updateApp);
  const mayStill = async (): Promise<boolean> => (await aiPhotosAllowed(sql, userId)).community;
  if (!(await mayStill())) throw notAgreed();
  const key = `photo-check-refused:${userId}`;
  const giveBack = async (n: number): Promise<void> => {
    for (let i = 0; i < n; i++) await redis.decrIfPositive(key);
  };
  const counts = await Promise.all(photos.map(() => redis.incrWithTtl(key, DAY_SECONDS)));
  // Redis down counts nobody, as every limit here.
  if (counts.some((n) => n !== null && n > PHOTOS_REFUSED_A_DAY)) {
    await giveBack(photos.length);
    throw new OrgsError(429, PHOTOS_DAY_FULL, PHOTO_CHECK_WORDS.day_full);
  }
  const answers = await Promise.all(photos.map((photo) => photoCheck.check(photo, mayStill)));
  await giveBack(answers.filter((answer) => answer === "fine" || answer === "unavailable" || answer === "not_agreed").length);
  // Turned off while the photos were being checked: none of them is kept.
  if (answers.includes("not_agreed")) throw notAgreed();
  return answers;
}

/** Checks the person's own photo. True: it was refused, and is to wait for the staff they asked. Throws where it is not to be
 *  kept. `hasStaff`: they belong to a business whose staff can be asked. */
export async function checkOwnPhoto(deps: CheckDeps, userId: string, photo: PhotoToCheck, askStaff: boolean, hasStaff: () => Promise<boolean>): Promise<boolean> {
  const [answer] = await ask(deps, userId, [photo]);
  if (answer === "fine") return false;
  if (answer === "unreadable") throw new OrgsError(400, "photo_unreadable", PHOTO_CHECK_WORDS.unreadable);
  const staff = await hasStaff();
  // Asked for: the staff decide, whether the check refused it or could not be asked this time.
  if (askStaff && staff) return true;
  if (answer === "refused") throw new OrgsError(400, staff ? PHOTO_REFUSED : PHOTO_REFUSED_NO_STAFF, PHOTO_CHECK_WORDS.refused);
  throw new OrgsError(503, PHOTO_NOT_CHECKED, PHOTO_CHECK_WORDS.not_checked);
}

/** The same for the photos of a member's post, which goes up whole or not at all. */
export async function checkPostPhotos(deps: CheckDeps, userId: string, photos: readonly PhotoToCheck[], askStaff: boolean): Promise<boolean> {
  const answers = await ask(deps, userId, photos);
  if (answers.every((answer) => answer === "fine")) return false;
  const unopened = answers.indexOf("unreadable");
  if (unopened !== -1) throw new OrgsError(400, "photo_unreadable", GYM_POST_WORDS.photo(unopened + 1, PHOTO_CHECK_WORDS.unreadable));
  if (askStaff) return true;
  const refused = answers.flatMap((answer, i) => (answer === "refused" ? [i + 1] : []));
  if (refused.length > 0) throw new OrgsError(400, PHOTO_REFUSED, PHOTO_CHECK_WORDS.post_refused(refused, photos.length));
  throw new OrgsError(503, PHOTO_NOT_CHECKED, PHOTO_CHECK_WORDS.post_not_checked);
}
