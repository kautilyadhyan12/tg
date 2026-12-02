// A person's own numbers for an exercise (ROADMAP Stage 5 63g; spec Part 2 §13.5): the sets, reps or time, weight and
// rest they set on its page, kept on their account so a new phone has them. The Library's starting numbers stand until
// they change one; Back to suggested goes back to those.
//
// Kept under the exercise's id word: PUT /v1/training/own-sets/:exercise keeps the newest change by its `editedAt`, so a
// late send never undoes a newer one, and sent twice it is one. A plan of null is "the Library's numbers again", kept
// with its time for the same reason: a phone's older change on its way never brings back numbers set aside since.
import { z } from "zod";
import { instantSchema } from "../time.js";
import { exerciseIdSchema } from "./exerciseFile.js";
import { editedAtSchema, plannedSetSchema } from "./plannedWorkout.js";
import { WORKOUT_SAVE_LIMITS } from "./workoutSave.js";

export const OWN_SETS_LIMITS = {
  /** Sets of one exercise, as many as My Workout gives one (`SETS_MOST` on the phone). */
  setsMost: 10,
} as const;

/** The numbers: the unit they were set in (reps, or seconds for one measured in time) and each set's target, weight in
 *  whole grams (or none) and the rest after it (or none). Used only while the exercise is measured in the same unit. */
export const ownSetsPlanSchema = z
  .object({
    measuredIn: z.enum(["reps", "time"]),
    sets: z.array(plannedSetSchema).min(1).max(OWN_SETS_LIMITS.setsMost),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.measuredIn !== "reps") return;
    p.sets.forEach((s, i) => {
      if (s.target > WORKOUT_SAVE_LIMITS.repsMost) ctx.addIssue({ code: "custom", message: `reps above ${String(WORKOUT_SAVE_LIMITS.repsMost)}`, path: ["sets", i, "target"] });
    });
  });
export type OwnSetsPlan = z.infer<typeof ownSetsPlanSchema>;

/** The body of PUT /v1/training/own-sets/:exercise: the numbers, or null for the Library's again. */
export const ownSetsWriteSchema = z.object({ editedAt: editedAtSchema, plan: ownSetsPlanSchema.nullable() }).strict();
export type OwnSetsWrite = z.infer<typeof ownSetsWriteSchema>;

/** The answer to a save: 201 created; 200 updated, or unchanged (the server holds this change or a newer one). `editedAt`
 *  is the time of the change the server holds: where it differs from the phone's, the phone reads the list again. */
export const ownSetsWrittenSchema = z.object({
  exercise: z.string(),
  status: z.enum(["created", "updated", "unchanged"]),
  editedAt: z.string(),
});
export type OwnSetsWritten = z.infer<typeof ownSetsWrittenSchema>;

/** One exercise's numbers as the server holds them; `plan` null where the person went back to the Library's. */
export const ownSetsEntrySchema = z.object({ exercise: exerciseIdSchema, editedAt: instantSchema, plan: ownSetsPlanSchema.nullable() }).strict();
export type OwnSetsEntry = z.infer<typeof ownSetsEntrySchema>;

/** GET /v1/training/own-sets: every exercise the person has set numbers for, back to the Library's ones included. Its
 *  entries are read one by one on the phone, so one it cannot read is left out, never the rest. */
export const ownSetsListSchema = z.object({ ownSets: z.array(z.unknown()) });
export type OwnSetsList = z.infer<typeof ownSetsListSchema>;

/** What the phone keeps of them: the list as the server last gave it, and the changes not yet on the server (the newest
 *  of each exercise). Entries are read one by one with `ownSetsEntrySchema`. */
export const ownSetsKeptSchema = z
  .object({ v: z.literal(1), listed: z.boolean().optional(), heard: z.array(z.unknown()), waiting: z.array(z.unknown()) })
  .strict();
