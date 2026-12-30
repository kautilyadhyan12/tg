// AI PHOTO ANALYSIS (ROADMAP Stage 5 item 41n; Kd, 2026-12-30, `rulings/2026-12-30-41n.md`). Apple's App Store Review
// Guideline 5.1.2(i): an app must "clearly disclose where personal data will be shared with third parties, including with
// third-party AI, and obtain explicit permission before doing so." A person's photo goes to OpenAI only once they have
// agreed to that use of it. There are two uses, each with a sentence and a yes of its own (Kd, 2026-12-31), asked once,
// under the photo itself, and each turned off in Settings.
import { z } from "zod";

/** `food`: a meal's or a food label's photo, read to name the food. `community`: a photo other people see, their own or one on
 *  a post they write as a member, checked before anybody does. */
export const AI_PHOTO_USES = ["food", "community"] as const;
export const aiPhotoUseSchema = z.enum(AI_PHOTO_USES);
export type AiPhotoUse = z.infer<typeof aiPhotoUseSchema>;

/** The person's own answers: GET reads both, PUT keeps one. */
export const AI_PHOTOS_PATH = "/v1/users/me/ai-photos";
/** The refusal of a photo whose person has not agreed. Nothing was sent, kept or counted. */
export const AI_PHOTOS_NOT_AGREED = "ai_photos_not_agreed";

/** Every sentence a person was asked with, by use and version. NEVER edit one in place once the app has shown it: add the next. */
export const AI_PHOTOS_WORDINGS: Readonly<Record<AiPhotoUse, Readonly<Record<string, string>>>> = {
  food: { v1: "Photos are shared with OpenAI for food recognition." },
  community: { v1: "Photos are shared with OpenAI for content moderation. Nudity and offensive content are not allowed." },
};
export const AI_PHOTOS_VERSION = "v1";
/** What the record says of turning one off. */
export const AI_PHOTOS_OFF_WORDING: Readonly<Record<AiPhotoUse, string>> = {
  food: "AI Photo Analysis turned off for food photos.",
  community: "AI Photo Analysis turned off for profile and post photos.",
};

export const AI_PHOTOS_WORDS = {
  title: "AI Photo Analysis",
  ask: {
    food: "Photos are shared with OpenAI for food recognition.",
    community: "Photos are shared with OpenAI for content moderation. Nudity and offensive content are not allowed.",
  },
  /** Settings' two switches. */
  setting: {
    food: { label: "Food photos", on: "Shared with OpenAI for food recognition." },
    community: { label: "Profile and post photos", on: "Shared with OpenAI for content moderation." },
  },
  off: "Off. Not shared with OpenAI.",
  /** Read only on a copy of the app built before it asks. */
  updateApp: "Update the KWAZO app to add photos.",
} as const;

const appVersionSchema = z.string().trim().min(1).max(40);
export const setAiPhotosRequestSchema = z.discriminatedUnion("allowed", [
  z.object({ use: aiPhotoUseSchema, allowed: z.literal(true), wordingVersion: z.string().regex(/^v\d{1,4}$/, "expected v<number>"), appVersion: appVersionSchema }).strict(),
  z.object({ use: aiPhotoUseSchema, allowed: z.literal(false), appVersion: appVersionSchema }).strict(),
]);
export type SetAiPhotosRequest = z.infer<typeof setAiPhotosRequestSchema>;

/** Which uses the person agrees to now. */
export const aiPhotosResponseSchema = z.object({ food: z.boolean(), community: z.boolean() });
export type AiPhotosResponse = z.infer<typeof aiPhotosResponseSchema>;
