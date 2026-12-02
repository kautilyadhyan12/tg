// A person's own numbers for each exercise (ROADMAP Stage 5 63g; spec Part 2 §13.5): the list, and a change to one.
// A change is kept only where it is newer than the one the server holds, by the phone's `editedAt`, so a late send never
// undoes a newer change and the same change sent twice is one. An exercise the Library never had refuses it; a change
// made later than the server's clock allows is refused with the server's time, so the phone stamps it again.
import { ownSetsEntrySchema, type OwnSetsEntry, type OwnSetsWrite } from "@app/shared";
import type { Sql } from "postgres";
import * as repo from "./ownSetsRepo.js";
import { knownExercises } from "./repo.js";
import { FutureEditError } from "./saved.js";
import { FUTURE_SLACK_MS, UnknownExercisesError } from "./service.js";

export interface OwnSetsDeps {
  sql: Sql;
  now: () => Date;
}

export interface OwnSetsWrittenResult {
  status: "created" | "updated" | "unchanged";
  /** The time of the change the server now holds: for "unchanged" it may be a newer one than the change sent. */
  editedAt: string;
}

export async function writeOwnSets(deps: OwnSetsDeps, userId: string, exercise: string, input: OwnSetsWrite): Promise<OwnSetsWrittenResult> {
  if (Date.parse(input.editedAt) > deps.now().getTime() + FUTURE_SLACK_MS) throw new FutureEditError();
  return await deps.sql.begin(async (tx): Promise<OwnSetsWrittenResult> => {
    const known = (await knownExercises(tx, [exercise])).get(exercise);
    if (known === undefined) throw new UnknownExercisesError([exercise]);
    const kept = await repo.keep(tx, userId, known.exerciseId, input.plan, input.editedAt);
    if (kept !== null) return { status: kept.created ? "created" : "updated", editedAt: kept.edited_at.toISOString() };
    // The row holds this change or a newer one: its time, read after the statement that found it.
    const held = await repo.heldAt(tx, userId, known.exerciseId);
    if (held === null) throw new Error("writeOwnSets: a row that kept nothing is not there");
    return { status: "unchanged", editedAt: held.toISOString() };
  });
}

/** The person's own numbers, every exercise they set (back to the Library's included). Parse, don't cast: a row whose
 *  sets the shared schema cannot read is left out, never sent. */
export async function listOwnSets(deps: OwnSetsDeps, userId: string): Promise<{ ownSets: OwnSetsEntry[] }> {
  const rows = await repo.listOf(deps.sql, userId);
  const ownSets = rows.flatMap((r) => {
    const plan = r.measured_in === null ? null : { measuredIn: r.measured_in, sets: r.sets };
    const ok = ownSetsEntrySchema.safeParse({ exercise: r.slug, editedAt: r.edited_at.toISOString(), plan });
    return ok.success ? [ok.data] : [];
  });
  return { ownSets };
}
