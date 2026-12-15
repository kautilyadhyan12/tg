// A person's saved workouts (spec Part 2 §13.5, job 61c): list, read one, save (or save a change), delete.
// A save is one transaction under the Library's publish lock held shared (a publish asks whether a saved
// workout names an exercise before it removes it) and the person's own lock (so two new ones at the same
// instant cannot both pass the limit). In it: somebody else's id is not found; an id the person deleted
// keeps nothing; a change older than the one kept keeps nothing; an exercise the Library never had refuses
// the save; more exercises than the person's plan saves is refused; a new one past the limit is refused; then
// the saved workout and all its sets are written.
//
// The limits are the person's plan's (ROADMAP Stage 5 21e-iv-b): the free plan saves 2 of 5 exercises each, KWAZO Pro and a
// paying business's plan 50 of 50 (`savedLimitsFor`), read in the save's own transaction, so a person who has just paid is
// never refused by a memory of the plan. What was saved while paying is never taken away: it stays, can be changed, and
// never grows past the limit (`exercisesSaveable`).
import { exercisesSaveable, plannedExerciseSchema, savedLimitsFor, type SavedWorkout, type SavedWorkoutList, type SavedWorkoutWrite } from "@app/shared";
import type { Sql } from "postgres";
import { z } from "zod";
import { proFeaturesOf } from "../entitlements/service.js";
import { holdLibrary, knownExercises } from "./repo.js";
import * as repo from "./savedRepo.js";
import { FUTURE_SLACK_MS, UnknownExercisesError } from "./service.js";

/** The id is somebody else's saved workout (404, as an id that does not exist is to a read). */
export class ForeignSavedError extends Error {
  constructor() {
    super("saved workout does not belong to the authenticated user");
    this.name = "ForeignSavedError";
  }
}

/** A new saved workout past the person's limit (409): `most`, their plan's. */
export class SavedFullError extends Error {
  constructor(readonly most: number) {
    super("saved workouts full");
    this.name = "SavedFullError";
  }
}

/** More exercises than the person's plan saves in one (403, as what a plan does not allow): `most`, their plan's. */
export class SavedTooLongError extends Error {
  constructor(readonly most: number) {
    super("saved workout too long");
    this.name = "SavedTooLongError";
  }
}

/** A change made later than the server's clock allows (400): kept, it would outrank every later change. */
export class FutureEditError extends Error {
  constructor() {
    super("editedAt is in the future");
    this.name = "FutureEditError";
  }
}

export interface SavedDeps {
  sql: Sql;
  now: () => Date;
}

/** What a save did, and the time of the change the server now holds (null once removed): for
 *  "unchanged" it may be a newer change than the one sent, which the phone then reads again. */
export interface SavedWritten {
  status: "created" | "updated" | "unchanged" | "removed";
  editedAt: string | null;
}

export async function writeSaved(deps: SavedDeps, userId: string, id: string, input: SavedWorkoutWrite): Promise<SavedWritten> {
  if (Date.parse(input.editedAt) > deps.now().getTime() + FUTURE_SLACK_MS) throw new FutureEditError();
  return await deps.sql.begin(async (tx): Promise<SavedWritten> => {
    // Locks in one order for every request: the Library (shared), the id, the person.
    await holdLibrary(tx);
    await repo.lockId(tx, id);
    await repo.lockPerson(tx, userId);
    const state = await repo.savedState(tx, id, userId, input.editedAt);
    if (state.kind === "theirs") throw new ForeignSavedError();
    if (state.kind === "removed") return { status: "removed", editedAt: null };
    if (state.kind === "mine" && state.sameOrNewer) return { status: "unchanged", editedAt: state.editedAt.toISOString() };

    const slugs = [...new Set(input.exercises.map((e) => e.exercise))];
    const known = await knownExercises(tx, slugs);
    const unknown = slugs.filter((s) => !known.has(s));
    if (unknown.length > 0) throw new UnknownExercisesError(unknown.sort());
    const sets = input.exercises.flatMap((e, exercisePlace) => {
      const k = known.get(e.exercise);
      if (k === undefined) throw new Error(`writeSaved: ${e.exercise} is not known`);
      return e.sets.map((s, setPlace) => ({
        exercisePlace,
        setPlace,
        exerciseId: k.exerciseId,
        measuredIn: e.measuredIn,
        target: s.target,
        weightGrams: s.weightGrams,
        restSeconds: s.restSeconds,
      }));
    });

    const limits = savedLimitsFor(await proFeaturesOf(tx, userId));
    // A new one past the person's limit is told so first, as the phone's line says it: a delete is what makes room (round one
    // L2). Counted under the person's own lock, so two at the same instant cannot both pass.
    if (state.kind !== "mine" && (await repo.countOf(tx, userId)) >= limits.savedMost) throw new SavedFullError(limits.savedMost);
    const held = state.kind === "mine" ? await repo.exercisesOf(tx, id, userId) : null;
    if (!exercisesSaveable(input.exercises.length, held, limits.exercisesMost)) throw new SavedTooLongError(limits.exercisesMost);
    if (state.kind === "mine") {
      const kept = await repo.updateSaved(tx, id, userId, input.name, input.editedAt);
      if (kept === null) throw new ForeignSavedError();
      await repo.replaceSets(tx, id, userId, sets);
      return { status: "updated", editedAt: kept.toISOString() };
    }
    // Under the id's lock nobody else can take it in between; this is a second guard.
    const made = await repo.insertSaved(tx, id, userId, input.name, input.editedAt);
    if (made === null) throw new ForeignSavedError();
    await repo.replaceSets(tx, id, userId, sets);
    return { status: "created", editedAt: made.toISOString() };
  });
}

/** Deletes the person's saved workout; false for somebody else's. Sent twice, or for an id the server does
 *  not hold yet, it is still one delete: the id is kept, so a save of it on its way keeps nothing. */
export async function deleteSaved(deps: SavedDeps, userId: string, id: string): Promise<boolean> {
  return await deps.sql.begin(async (tx) => {
    await repo.lockId(tx, id);
    await repo.lockPerson(tx, userId);
    return await repo.removeSaved(tx, id, userId);
  });
}

export async function listSaved(deps: SavedDeps, userId: string): Promise<SavedWorkoutList> {
  const [rows, pro] = await Promise.all([repo.listOf(deps.sql, userId), proFeaturesOf(deps.sql, userId)]);
  const limits = savedLimitsFor(pro);
  return {
    savedWorkouts: rows.map((r) => ({
      id: r.id,
      name: r.name,
      editedAt: r.edited_at.toISOString(),
      exercises: r.exercises ?? [],
      setsCount: r.sets_count,
    })),
    most: limits.savedMost,
    exercisesMost: limits.exercisesMost,
  };
}

const measuredInSchema = z.enum(["reps", "time"]);

/** The person's own saved workout, whole; null for one that is not theirs or not there. */
export async function readSaved(deps: SavedDeps, userId: string, id: string): Promise<SavedWorkout | null> {
  const found = await repo.oneOf(deps.sql, userId, id);
  if (found === null) return null;
  const exercises: { exercise: string; measuredIn: "reps" | "time"; sets: { target: number; weightGrams: number | null; restSeconds: number | null }[] }[] = [];
  let place = -1;
  for (const s of found.sets) {
    if (s.exercise_place !== place) {
      place = s.exercise_place;
      exercises.push({ exercise: s.slug, measuredIn: measuredInSchema.parse(s.measured_in), sets: [] });
    }
    exercises[exercises.length - 1]?.sets.push({ target: s.target, weightGrams: s.weight_grams, restSeconds: s.rest_seconds });
  }
  // Parse, don't cast: what the columns hold is the shape the phone reads.
  return { id: found.row.id, name: found.row.name, editedAt: found.row.edited_at.toISOString(), exercises: z.array(plannedExerciseSchema).parse(exercises) };
}
