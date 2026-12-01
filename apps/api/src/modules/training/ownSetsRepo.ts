// A person's own numbers for each exercise (63g): the only file of them that touches the database. A row is the
// person's own: its key holds its owner, and it is read and written with its owner in the WHERE, so nobody reaches
// another person's numbers.
import type { PlannedSet } from "@app/shared";
import type { Sql, TransactionSql } from "postgres";

export interface OwnSetsRow {
  slug: string;
  edited_at: Date;
  measured_in: string | null;
  sets: unknown;
}

/** Every exercise the person has set numbers for (back to the Library's included): one row an exercise, so at most as
 *  many as the Library has exercises. */
export async function listOf(sql: Sql, userId: string): Promise<OwnSetsRow[]> {
  return await sql<OwnSetsRow[]>`
    SELECT e.slug, o.edited_at, o.measured_in, o.sets
    FROM own_exercise_sets o JOIN exercises e ON e.id = o.exercise_id
    WHERE o.user_id = ${userId}
    ORDER BY e.slug`;
}

/** Keeps this change unless the person's row holds it or a newer one, in one statement, so two sent at the same instant
 *  leave the newer whichever lands first. `created`: there was no row. Null where nothing was kept. */
export async function keep(
  tx: TransactionSql,
  userId: string,
  exerciseId: string,
  plan: { measuredIn: "reps" | "time"; sets: readonly PlannedSet[] } | null,
  editedAt: string,
): Promise<{ created: boolean; edited_at: Date } | null> {
  const sets = plan === null ? null : tx.json(plan.sets.map((s) => ({ target: s.target, weightGrams: s.weightGrams, restSeconds: s.restSeconds })));
  const rows = await tx<{ created: boolean; edited_at: Date }[]>`
    INSERT INTO own_exercise_sets AS o (user_id, exercise_id, measured_in, sets, edited_at)
    VALUES (${userId}, ${exerciseId}, ${plan?.measuredIn ?? null}, ${sets}, ${editedAt})
    ON CONFLICT (user_id, exercise_id) DO UPDATE
      SET measured_in = EXCLUDED.measured_in, sets = EXCLUDED.sets, edited_at = EXCLUDED.edited_at, updated_at = now()
      WHERE o.edited_at < EXCLUDED.edited_at
    RETURNING (xmax = 0) AS created, edited_at`;
  return rows[0] ?? null;
}

/** The time of the change the person's row holds; null for no row. */
export async function heldAt(tx: TransactionSql, userId: string, exerciseId: string): Promise<Date | null> {
  const rows = await tx<{ edited_at: Date }[]>`
    SELECT edited_at FROM own_exercise_sets WHERE user_id = ${userId} AND exercise_id = ${exerciseId}`;
  return rows[0]?.edited_at ?? null;
}
