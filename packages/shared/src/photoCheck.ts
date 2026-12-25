// A MEMBER'S PHOTO IS CHECKED BEFORE ANYBODY SEES IT (ROADMAP Stage 5 item 44e; Kd, 2026-12-24).
//
// Their own photo, and the photos on a post they write as a member. One the check is very sure shows nudity is shown to
// nobody, and is not kept, unless its person asks the staff: then it waits, hidden, until the staff of the business allow it
// or remove it. What a business's staff post for it is never checked.
import { z } from "zod";
import { GYM_PAGE_PHOTO_WORDS } from "./gymPage.js";
import { GYM_POST_REPORTS_SHOWN, staffGymPostSchema } from "./posts.js";

/** OpenAI's answer about one photo (its moderation endpoint). Only one that says it looked at a picture is an answer: a
 *  score given without looking would let anything through. */
export const openAiModerationSchema = z.object({
  results: z.tuple([
    z.object({
      category_scores: z.object({ sexual: z.number().min(0).max(1) }),
      category_applied_input_types: z.object({ sexual: z.array(z.string()).refine((looked) => looked.includes("image"), { message: "it did not look at the picture" }) }),
    }),
  ]),
});

/** A photo is refused at this score and over. Measured 2026-12-24, as the phone sends them: 658 genuine photos of adults
 *  training, on stage, in swimwear and in yoga, 272 of them of women, scored 0.690 at the most, and the fully nude 0.881 at
 *  the least. OpenAI's own line refused two of the genuine ones. */
export const PHOTO_REFUSED_AT = 0.8;

/** What a refused photo is answered with. `photo_refused`: its person may send it again asking the staff (`askStaff`);
 *  `photo_refused_no_staff`: they belong to no business whose staff could be asked. */
export const PHOTO_REFUSED = "photo_refused";
export const PHOTO_REFUSED_NO_STAFF = "photo_refused_no_staff";
export const PHOTO_NOT_CHECKED = "photo_not_checked";
/** The check has refused as many of this person's photos today as it will look at. */
export const PHOTOS_DAY_FULL = "photos_day_full";

const listed = (positions: readonly number[]): string => {
  const all = positions.map(String);
  const last = all.pop() ?? "";
  return all.length === 0 ? last : `${all.join(", ")} and ${last}`;
};

export const PHOTO_CHECK_WORDS = {
  /** Their own photo. */
  refused: "This photo can't be shown here. It looks like it shows nudity.",
  /** A post's: which of its `of` photos, counted from 1. */
  post_refused: (positions: readonly number[], of: number): string => {
    if (of === 1) return "This photo can't be shown here. It looks like it shows nudity.";
    if (positions.length === 1) return `Photo ${listed(positions)} can't be shown here. It looks like it shows nudity.`;
    return `Photos ${listed(positions)} can't be shown here. They look like they show nudity.`;
  },
  day_full: "Several of your photos couldn't be shown here today. You can add photos again tomorrow.",
  /** The check could not be reached. */
  not_checked: "Your photo couldn't be checked, so it wasn't added. Try again in a minute.",
  post_not_checked: "Your photos couldn't be checked, so your post isn't up. Try again in a minute.",
  /** A see-through picture, or one in a printer's colours (`PhotoLimits.solid`). The app makes one solid before it sends it; an older copy of it does not. */
  not_solid: GYM_PAGE_PHOTO_WORDS.not_solid,
  /** The check could not open the photo, though the app could. */
  unreadable: "This photo couldn't be opened. Choose another one.",
} as const;

// ── THE STAFF'S SIDE ──

/** The photos waiting for the staff, longest waiting first: a member's post, or a person's own photo. */
export const askedPhotosResponseSchema = z
  .object({
    items: z
      .array(
        z.discriminatedUnion("kind", [
          z.object({ kind: z.literal("post"), askedAt: z.iso.datetime({ offset: true }), post: staffGymPostSchema }).strict(),
          z
            .object({
              kind: z.literal("own"),
              askedAt: z.iso.datetime({ offset: true }),
              pictureId: z.uuid(),
              person: z.object({ userId: z.uuid(), name: z.string().nullable(), initials: z.string() }).strict(),
            })
            .strict(),
        ]),
      )
      .max(GYM_POST_REPORTS_SHOWN),
    total: z.number().int().nonnegative(),
  })
  .strict();
export type AskedPhotosResponse = z.infer<typeof askedPhotosResponseSchema>;
export type AskedPhoto = AskedPhotosResponse["items"][number];

/** `hidden`: why the business's members still do not see it: enough of them have reported it, which its staff answer apart,
 *  or its person is stopped from posting there; null where they see it now. */
export const allowedPhotoResponseSchema = z.object({ allowed: z.literal(true), hidden: z.enum(["reported", "stopped"]).nullable() }).strict();
export type AllowedPhotoResponse = z.infer<typeof allowedPhotoResponseSchema>;

export const askedPhotosPath = (gymId: string): string => `/v1/orgs/${encodeURIComponent(gymId)}/photo-checks`;
export const allowPostPhotosPath = (gymId: string, postId: string): string => `${askedPhotosPath(gymId)}/posts/${encodeURIComponent(postId)}/allow`;
export const allowPersonPicturePath = (gymId: string, pictureId: string): string => `${askedPhotosPath(gymId)}/pictures/${encodeURIComponent(pictureId)}/allow`;
