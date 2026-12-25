// THE CHECK OF A MEMBER'S PHOTO (ROADMAP Stage 5 item 44e; `rulings/2026-12-24-44e-photo-check-plan.md`).
//
// The one place that says what a photo is checked by: OpenAI's free check now, KWAZO's own once there is revenue. Whatever
// answers, only "fine" lets a photo be shown; anything else, and no answer at all, keeps it back.
import { OrgsError } from "../service.js";
import { GYM_POST_WORDS, PHOTO_CHECK_WORDS, PHOTO_NOT_CHECKED, PHOTO_REFUSED, PHOTO_REFUSED_NO_STAFF } from "@app/shared";

/** The photo as it is to be kept: cleaned, so nothing of where or when it was taken is in it. */
export interface PhotoToCheck {
  bytes: Uint8Array;
  contentType: string;
}

/** `refused`: it is very sure the photo shows nudity. `unreadable`: it could not open this photo. `unavailable`: it could
 *  not be asked, or what it said could not be read. */
export type PhotoAnswer = "fine" | "refused" | "unreadable" | "unavailable";

export interface PhotoCheck {
  check(photo: PhotoToCheck): Promise<PhotoAnswer>;
}

/** Checks the person's own photo. True: it was refused, and is to wait for the staff they asked. Throws where it is not to be
 *  kept. `hasStaff`: they belong to a business whose staff can be asked. */
export async function checkOwnPhoto(check: PhotoCheck, photo: PhotoToCheck, askStaff: boolean, hasStaff: () => Promise<boolean>): Promise<boolean> {
  const answer = await check.check(photo);
  if (answer === "fine") return false;
  if (answer === "unreadable") throw new OrgsError(400, "photo_unreadable", PHOTO_CHECK_WORDS.unreadable);
  const staff = await hasStaff();
  // Asked for: the staff decide, whether the check refused it or could not be asked this time.
  if (askStaff && staff) return true;
  if (answer === "refused") throw new OrgsError(400, staff ? PHOTO_REFUSED : PHOTO_REFUSED_NO_STAFF, PHOTO_CHECK_WORDS.refused);
  throw new OrgsError(503, PHOTO_NOT_CHECKED, PHOTO_CHECK_WORDS.not_checked);
}

/** The same for the photos of a member's post, which goes up whole or not at all. */
export async function checkPostPhotos(check: PhotoCheck, photos: readonly PhotoToCheck[], askStaff: boolean): Promise<boolean> {
  const answers = await Promise.all(photos.map((photo) => check.check(photo)));
  if (answers.every((answer) => answer === "fine")) return false;
  const unopened = answers.indexOf("unreadable");
  if (unopened !== -1) throw new OrgsError(400, "photo_unreadable", GYM_POST_WORDS.photo(unopened + 1, PHOTO_CHECK_WORDS.unreadable));
  if (askStaff) return true;
  const refused = answers.flatMap((answer, i) => (answer === "refused" ? [i + 1] : []));
  if (refused.length > 0) throw new OrgsError(400, PHOTO_REFUSED, PHOTO_CHECK_WORDS.post_refused(refused, photos.length));
  throw new OrgsError(503, PHOTO_NOT_CHECKED, PHOTO_CHECK_WORDS.post_not_checked);
}
