// A planned workout, and a person's saved workouts (spec Part 2 §13.5, job 61c). A planned workout is ONE
// shape: a name and, in order, exercises with their sets, each set's target, weight and rest. A person's
// saved workouts use it now; the app's weekly plan (item 36) and the gym's plan (Stage 2's 24b) use the
// same shape when their folders build them.
//
// A saved workout is kept under the id the phone made: PUT /v1/training/saved/:id saves it or saves a
// change to it, and sent twice is one. `editedAt` is when the person last changed it on the phone: a change
// older than the one the server holds keeps nothing, so a late send never undoes a newer change.
import { z } from "zod";
import { instantSchema } from "../time.js";
import { exerciseIdSchema } from "./exerciseFile.js";
import { WORKOUT_SAVE_LIMITS } from "./workoutSave.js";

const W = WORKOUT_SAVE_LIMITS;

export const PLANNED_WORKOUT_LIMITS = {
  /** Exercises in one planned workout. */
  exercisesMost: 50,
  /** Sets in one planned workout, all its exercises together: as many as a workout done may hold. */
  setsMost: W.setsMost,
  nameMost: W.nameMost,
  /** Saved workouts a person may keep on KWAZO Pro or a paying business's plan (Kd, 2026-11-19); the free plan's are
   *  `FREE_SAVED_LIMITS`. */
  savedMost: 50,
} as const;

const P = PLANNED_WORKOUT_LIMITS;

/** What the free plan saves (ROADMAP Stage 5 21e-iv-b; Kd, rulings/2026-12-14-21e-iv-b.md: "2 saved workout and 5
 *  exercies per workout"). Only saving is limited: a workout of more exercises is still built and started. */
export const FREE_SAVED_LIMITS = { savedMost: 2, exercisesMost: 5 } as const;

export interface SavedLimits {
  savedMost: number;
  exercisesMost: number;
}

/** A person's saved workout limits, from whether they have what only KWAZO Pro has (`pro_features`, which a paying
 *  business gives its members): the server's one rule. */
export const savedLimitsFor = (pro: boolean): SavedLimits =>
  pro ? { savedMost: P.savedMost, exercisesMost: P.exercisesMost } : { savedMost: FREE_SAVED_LIMITS.savedMost, exercisesMost: FREE_SAVED_LIMITS.exercisesMost };

/** Whether a save of `count` exercises is kept, where the saved workout already holds `held` of them (null: a new one).
 *  Never past `most`; but one made longer while the person paid keeps its count, or fewer, and never grows: nothing is
 *  taken away when a paid plan ends (rulings/2026-12-05-21e-plan.md). */
export const exercisesSaveable = (count: number, held: number | null, most: number): boolean => count <= Math.max(most, held ?? 0);

const noNul = (s: string): boolean => !s.includes("\u0000");

/** One set of an exercise: its target in the exercise's unit (reps, or seconds for one measured in time),
 *  its weight in whole grams (shown in the person's kg or lb), and the rest after it. */
export const plannedSetSchema = z
  .object({
    target: z.number().int().min(1).max(W.secondsMost),
    weightGrams: z.number().int().min(1).max(W.weightGramsMost).nullable(),
    /** The rest after this set; null for none. */
    restSeconds: z.number().int().min(0).max(W.restSecondsMost).nullable(),
  })
  .strict();
export type PlannedSet = z.infer<typeof plannedSetSchema>;

/** One exercise of the plan, with its sets in order. Its unit is kept as the phone's list had it. */
export const plannedExerciseSchema = z
  .object({
    exercise: exerciseIdSchema,
    measuredIn: z.enum(["reps", "time"]),
    sets: z.array(plannedSetSchema).min(1).max(P.setsMost),
  })
  .strict()
  .superRefine((e, ctx) => {
    if (e.measuredIn !== "reps") return;
    e.sets.forEach((s, i) => {
      if (s.target > W.repsMost) ctx.addIssue({ code: "custom", message: `reps above ${String(W.repsMost)}`, path: ["sets", i, "target"] });
    });
  });
export type PlannedExercise = z.infer<typeof plannedExerciseSchema>;

const plannedFields = {
  name: z.string().trim().min(1).max(P.nameMost).refine(noNul, { message: "a NUL character" }),
  exercises: z.array(plannedExerciseSchema).min(1).max(P.exercisesMost),
};

const setsWithinLimit = (w: { exercises: readonly PlannedExercise[] }, ctx: z.RefinementCtx): void => {
  const sets = w.exercises.reduce((sum, e) => sum + e.sets.length, 0);
  if (sets > P.setsMost) ctx.addIssue({ code: "custom", message: `more than ${String(P.setsMost)} sets`, path: ["exercises"] });
};

/** A planned workout: a name and its exercises in order. */
export const plannedWorkoutSchema = z.object(plannedFields).strict().superRefine(setsWithinLimit);
export type PlannedWorkout = z.infer<typeof plannedWorkoutSchema>;

/** No finer than a millisecond, as a phone's clock gives it: a finer one would be kept finer than it reads
 *  back, so the phone's own copy would never match the server's. */
const toTheMillisecond = (s: string): boolean => !/\.\d{4,}/.test(s);

/** When the person made a change on the phone, to the millisecond at most: a saved workout's, and a person's own numbers
 *  for an exercise (63g). */
export const editedAtSchema = instantSchema.refine(toTheMillisecond, { message: "to the millisecond at most" });

/** The body of PUT /v1/training/saved/:id. */
export const savedWorkoutWriteSchema = z
  .object({ ...plannedFields, editedAt: editedAtSchema })
  .strict()
  .superRefine(setsWithinLimit);
export type SavedWorkoutWrite = z.infer<typeof savedWorkoutWriteSchema>;

/** The answer to a save: 201 created; 200 updated, unchanged (the server holds this change or a newer
 *  one), or removed (the person deleted it: nothing is kept, and the phone forgets it). `editedAt` is the
 *  time of the change the server holds (null once removed): when it differs from the
 *  phone's, the server holds a newer change, and the phone reads the saved workout again. */
export const savedWorkoutWrittenSchema = z.object({
  id: z.uuid(),
  status: z.enum(["created", "updated", "unchanged", "removed"]),
  editedAt: z.string().nullable(),
});
export type SavedWorkoutWritten = z.infer<typeof savedWorkoutWrittenSchema>;

/** The answer (400) to a change made more than five minutes past the server's clock: a phone whose clock runs
 *  fast. Its own word, so the phone keeps the change and sends it again once the server's clock has passed it,
 *  never refusing it for good (64a-iv, as `WORKOUT_NOT_ENDED` for a workout). */
export const SAVED_EDITED_AHEAD = "edited_ahead";

/** The edited_ahead answer carries the server's clock, so the phone stamps the change again at once (round one, L2). */
export const savedEditedAheadSchema = z.object({ error: z.literal(SAVED_EDITED_AHEAD), serverTime: instantSchema });

/** The answer (409) to a new saved workout past the person's limit: `most`, their plan's. `message`, as every refusal
 *  carries one: without it the phone cannot read the refusal, and says the workout waits on the phone for ever (21e-iv-b). */
export const savedWorkoutsFullSchema = z.object({
  error: z.literal("saved_workouts_full"),
  message: z.string(),
  most: z.number().int(),
  requestId: z.string(),
});
export type SavedWorkoutsFull = z.infer<typeof savedWorkoutsFullSchema>;

/** The answer (403) to a save of more exercises than the person's plan saves (21e-iv-b): a new one past `most`, or a change
 *  that takes one past both `most` and the count it held (`exercisesSaveable`). 403, as what a plan does not allow (round
 *  one H3): the store version before it reads a 403 as "This workout couldn't be saved.", which is true. */
export const SAVED_WORKOUT_TOO_LONG = "saved_workout_too_long";
export const savedWorkoutTooLongSchema = z.object({
  error: z.literal(SAVED_WORKOUT_TOO_LONG),
  message: z.string(),
  most: z.number().int(),
  requestId: z.string(),
});
export type SavedWorkoutTooLong = z.infer<typeof savedWorkoutTooLongSchema>;

/** One saved workout, whole. */
export const savedWorkoutSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  editedAt: z.string(),
  exercises: z.array(plannedExerciseSchema),
});
export type SavedWorkout = z.infer<typeof savedWorkoutSchema>;

/** The person's saved workouts, the most recently changed first: each one's exercises (their id words, in
 *  order, each once) and how many sets it holds. The phone names an exercise from its own Library list. */
export const savedWorkoutListSchema = z.object({
  savedWorkouts: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      editedAt: z.string(),
      exercises: z.array(z.string()),
      setsCount: z.number().int(),
    }),
  ),
  /** The saved workouts the person's plan keeps: 2 on the free plan, 50 on KWAZO Pro (21e-iv-b). */
  most: z.number().int(),
  /** The exercises the person's plan saves in one (21e-iv-b): 5 on the free plan, 50 on KWAZO Pro. Missing from a server
   *  before it: not known, and the phone leaves the limit to the server. */
  exercisesMost: z.number().int().optional(),
});
export type SavedWorkoutList = z.infer<typeof savedWorkoutListSchema>;

// What the phone keeps of a person's saved workouts (64a-iv): its copy of their list, so it opens with no
// internet, and the saves and deletes not yet on the server, each under its own id in the one shared waiting
// list, sent in the order made.

const changeIdSchema = z.string().min(1).max(100);

/** One save or delete made on the phone, waiting for the server. A save carries the whole saved workout, as
 *  PUT /v1/training/saved/:id takes it. */
export const savedChangeSchema = z.discriminatedUnion("kind", [
  z
    .object({
      id: changeIdSchema,
      kind: z.literal("save"),
      savedId: z.uuid(),
      ...plannedFields,
      editedAt: editedAtSchema,
    })
    .strict()
    .superRefine(setsWithinLimit),
  z.object({ id: changeIdSchema, kind: z.literal("delete"), savedId: z.uuid() }).strict(),
]);
export type SavedChange = z.infer<typeof savedChangeSchema>;

/** A save the server would not take (past the person's limits, or a broken phone's): said on the phone until OK. */
export const refusedSavedChangeSchema = z
  .object({ id: changeIdSchema, savedId: z.uuid(), name: z.string().max(P.nameMost), message: z.string().max(500) })
  .strict();
export type RefusedSavedChange = z.infer<typeof refusedSavedChangeSchema>;

/** One saved workout as the phone last heard it: the list's facts, and the whole of it where this phone has
 *  read or saved it at that `editedAt` (null until then). */
export const keptSavedEntrySchema = z
  .object({
    id: z.uuid(),
    name: z.string().max(P.nameMost),
    editedAt: instantSchema,
    exercises: z.array(z.string().max(100)).max(P.exercisesMost),
    setsCount: z.number().int().min(0).max(P.setsMost),
    whole: z.array(plannedExerciseSchema).max(P.exercisesMost).nullable(),
  })
  .strict();
export type KeptSavedEntry = z.infer<typeof keptSavedEntrySchema>;

/** What My Workout last loaded from, or saved as, its saved workout (64a-iv, round one H1): "not saved" is judged
 *  against this, never against the list, so a change made on another phone never reads as this phone's own. */
export const savedBaseSchema = z
  .object({
    editedAt: instantSchema,
    name: z.string().max(P.nameMost),
    exercises: z.array(plannedExerciseSchema).max(P.exercisesMost),
  })
  .strict();
export type SavedBase = z.infer<typeof savedBaseSchema>;

/** The phone's copy of the list; its entries are read one by one, so one that cannot be read is left out. */
export const keptSavedFrameSchema = z
  .object({
    v: z.literal(1),
    most: z.number().int().min(0),
    /** Missing from a copy kept before 21e-iv-b: not known (0). */
    exercisesMost: z.number().int().min(0).optional(),
    entries: z.array(z.unknown()),
  })
  .strict();
