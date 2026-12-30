// A PERSON'S TRAINING ON THEIR PROFILE (ROADMAP Stage 5 item 38b; Kd, 2026-11-01 and 2026-12-04).
//
// Four numbers and the medals they have earned. The person reads their own; another member of a business they both
// belong to reads them too, unless the person is hidden from its leaderboards (Hide me, under 18, taken off, staff, no
// name) or either has blocked the other. Never food, weight, calories, run maps or email, so a medal earned for food or
// for calories is the person's own alone.
import { z } from "zod";

/** The medals drawn in a profile's row before the circle that opens the rest. */
export const PROFILE_MEDALS_SHOWN = 4;

export const MY_TRAINING_PATH = "/v1/users/me/training";
export const personTrainingPath = (gymId: string, userId: string): string =>
  `/v1/orgs/${encodeURIComponent(gymId)}/leaderboard/people/${encodeURIComponent(userId)}/training`;

// What the phone reads is not strict, so a field added later never makes an older copy refuse the reply.
export const personTrainingSchema = z.object({
  /** Workouts saved, all time. */
  workouts: z.number().int().nonnegative(),
  /** Reps the camera counted, all time; a rep typed or counted by hand is not one. */
  reps: z.number().int().nonnegative(),
  /** Metres run, all time. */
  runMetres: z.number().int().nonnegative(),
  /** Weeks in a row, as Achievements counts them. */
  weekStreak: z.number().int().nonnegative(),
  /** The medals this reader may be shown, by code, the newest first. */
  medals: z.array(z.string().min(1)).max(200),
});
export type PersonTraining = z.infer<typeof personTrainingSchema>;
