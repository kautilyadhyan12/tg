// AI PHOTO ANALYSIS (ROADMAP Stage 5 item 41n; Kd, 2026-12-30, `rulings/2026-12-30-41n.md`). Apple's App Store Review
// Guideline 5.1.2(i): an app must "clearly disclose where personal data will be shared with third parties, including with
// third-party AI, and obtain explicit permission before doing so." A person's photo goes to OpenAI only once they have
// agreed, whichever photo it is: a meal, a food label, their own photo, or a photo on a post they write as a member. They
// are asked under the photo itself, the first time, and can turn it off in Settings.
import { z } from "zod";

/** The person's own answer: GET reads it, PUT keeps it. */
export const AI_PHOTOS_PATH = "/v1/users/me/ai-photos";
/** The refusal of a photo whose person has not agreed. Nothing was sent, kept or counted. */
export const AI_PHOTOS_NOT_AGREED = "ai_photos_not_agreed";

/** Every sentence a person was asked with, by version (Kd's words). NEVER edit one in place: add the next one. */
export const AI_PHOTOS_WORDINGS: Readonly<Record<string, string>> = {
  v1: "Photos are shared with OpenAI for food recognition and moderation.",
};
export const AI_PHOTOS_VERSION = "v1";
/** What the record says of turning it off. */
export const AI_PHOTOS_OFF_WORDING = "AI Photo Analysis turned off.";

export const AI_PHOTOS_WORDS = {
  title: "AI Photo Analysis",
  ask: "Photos are shared with OpenAI for food recognition and moderation.",
  off: "Off. Photos are not shared with OpenAI.",
  /** Read only on a copy of the app built before it asks. */
  updateApp: "Update the KWAZO app to add photos.",
} as const;

const appVersionSchema = z.string().trim().min(1).max(40);
export const setAiPhotosRequestSchema = z.discriminatedUnion("allowed", [
  z.object({ allowed: z.literal(true), wordingVersion: z.string().regex(/^v\d{1,4}$/, "expected v<number>"), appVersion: appVersionSchema }).strict(),
  z.object({ allowed: z.literal(false), appVersion: appVersionSchema }).strict(),
]);
export type SetAiPhotosRequest = z.infer<typeof setAiPhotosRequestSchema>;

export const aiPhotosResponseSchema = z.object({ allowed: z.boolean() });
export type AiPhotosResponse = z.infer<typeof aiPhotosResponseSchema>;
