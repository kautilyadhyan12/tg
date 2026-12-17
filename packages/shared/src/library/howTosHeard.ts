// How often the coach has said how to do each exercise (ROADMAP Stage 5 53j): the phone's own file of it, kept on that phone
// alone and never sent. Read whole: a file that is not this starts again, which at worst says a how-to once more.
import { z } from "zod";

const toldSchema = z.object({
  /** The workouts its how-to was heard in. */
  workouts: z.number().int().min(0),
  /** When it was last heard, or a set of the exercise done (the phone's clock). */
  at: z.number(),
  /** The last workout with it, whether its how-to is to be said there, and whether it was heard. */
  workoutId: z.string().min(1),
  due: z.boolean(),
  said: z.boolean(),
});

/** By the exercise's id. */
export const howTosHeardSchema = z.record(z.string().min(1), toldSchema);
export type HowToTold = z.infer<typeof toldSchema>;
