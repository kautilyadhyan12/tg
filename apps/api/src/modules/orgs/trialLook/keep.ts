// The "have a look" warnings kept for Kd's admin page (ROADMAP Stage 2 item 14b). Working them out compares every business on our
// free trial with every older one (about 150 ms of the server's own time at 20,000), so the worker does it once an hour and
// the page reads what it wrote. A business leaves with its free trial, and one Kd cleared comes back only for a clue he has not seen,
// on a free trial started again too.
import type { Sql } from "postgres";
import { z } from "zod";
import { ADMIN_LOOK_CLUES_MOST, adminClueKindSchema } from "@app/shared";
import { trialLookWarnings } from "./repo.js";

export const lookCluesSchema = z.array(z.object({ kind: adminClueKindSchema, gymId: z.uuid() }));
export type LookClue = z.infer<typeof lookCluesSchema>[number];

const key = (clue: LookClue): string => `${clue.kind}:${clue.gymId}`;
/** Whether any of `clues` is not among those `seen`. */
export function hasNewClue(clues: readonly LookClue[], seen: readonly LookClue[]): boolean {
  const known = new Set(seen.map(key));
  return clues.some((clue) => !known.has(key(clue)));
}

/** Works the warnings out again and writes them. Safe to run twice, and beside a press on Clear: each row is held as it is written.
 *  How many there are, how many of them Kd has still to see, and how many went. */
export async function keepTrialLooks(sql: Sql, now: Date): Promise<{ warnings: number; open: number; gone: number }> {
  return await sql.begin(async (tx) => {
    // One run at a time, its reading too: a slower one never writes an older answer over a newer one's.
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('trial_looks', 0))`;
    const found = await trialLookWarnings(tx);
    const kept = await tx<{ gym_id: string; cleared: boolean; cleared_clues: unknown }[]>`
      SELECT gym_id, cleared_at IS NOT NULL AS cleared, cleared_clues FROM trial_looks ORDER BY gym_id FOR UPDATE`;
    const before = new Map(kept.map((row) => [row.gym_id, row]));
    const rows = found.map((w) => {
      const clues = w.clues.slice(0, ADMIN_LOOK_CLUES_MOST).map(({ kind, gymId }) => ({ kind, gymId }));
      const was = before.get(w.gymId);
      const stays = was?.cleared === true && !hasNewClue(clues, lookCluesSchema.parse(was.cleared_clues));
      return { gym_id: w.gymId, clues, started: w.trialStartedAt.toISOString(), stays };
    });
    if (rows.length > 0) {
      await tx`
        INSERT INTO trial_looks (gym_id, clues, trial_started_at, found_at)
        SELECT r.gym_id, r.clues, r.started, ${now} FROM jsonb_to_recordset(${tx.json(rows)}) AS r(gym_id uuid, clues jsonb, started timestamptz, stays boolean)
        WHERE EXISTS (SELECT 1 FROM gyms g WHERE g.id = r.gym_id)
        ON CONFLICT (gym_id) DO UPDATE SET clues = EXCLUDED.clues, trial_started_at = EXCLUDED.trial_started_at, found_at = EXCLUDED.found_at`;
      await tx`UPDATE trial_looks SET cleared_at = NULL WHERE cleared_at IS NOT NULL AND gym_id = ANY(${rows.filter((r) => !r.stays).map((r) => r.gym_id)}::uuid[])`;
    }
    // One whose business is not among them leaves his sight. What he cleared of it is remembered: its free trial started again, or a
    // business he had closed opened again, those clues are still cleared.
    const ids = rows.map((r) => r.gym_id);
    const left = tx`NOT (l.gym_id = ANY(${ids}::uuid[])) AND l.cleared_at IS NULL AND NOT EXISTS (SELECT 1 FROM gyms g WHERE g.id = l.gym_id AND g.status = 'archived')`;
    const hidden = await tx`UPDATE trial_looks l SET cleared_at = ${now} WHERE ${left} AND l.cleared_clues <> '[]'::jsonb RETURNING l.gym_id`;
    const gone = await tx`DELETE FROM trial_looks l WHERE ${left} RETURNING l.gym_id`;
    return { warnings: rows.length, open: rows.filter((r) => !r.stays).length, gone: hidden.length + gone.length };
  });
}
