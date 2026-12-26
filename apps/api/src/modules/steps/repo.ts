// A person's steps each day, through Google Health Connect (ROADMAP Stage 5 item 40b, migration 0258), sent by their own
// phone. Every row is keyed by the person sending it.
import type { Sql } from "postgres";
import { STEP_DAYS_KEEP_DAYS, type StepDaysRequest } from "@app/shared";

/** A reading taken further ahead of the server's clock than this is a phone whose clock is wrong: it is not kept, or it
 *  would hold its days against every true reading until the clock passed it. */
export const READ_AHEAD_MOST_MS = 24 * 60 * 60 * 1000;

/** Keeps each day sent as the reading taken last: a day already held from a later reading keeps it. A day older than
 *  STEP_DAYS_KEEP_DAYS, or after the phone's tomorrow, in its own zone, is not kept; nor is a reading taken more than a
 *  day ahead of the server's clock or before the oldest day kept. Answers how many days were kept (or already held from
 *  a later reading), and which of them now stand as sent: a day held from a later reading with another number does not
 *  (40f, L3). One statement: two sends of the same person at once each keep the later reading, never a mix. */
export async function saveStepDays(sql: Sql, userId: string, sent: StepDaysRequest, now: Date): Promise<{ kept: number; taken: string[] }> {
  const readAt = new Date(sent.readAt);
  if (readAt.getTime() > now.getTime() + READ_AHEAD_MOST_MS) return { kept: 0, taken: [] };
  if (readAt.getTime() < now.getTime() - (STEP_DAYS_KEEP_DAYS + 1) * 24 * 60 * 60 * 1000) return { kept: 0, taken: [] };
  const rows = await sql<{ kept: number; taken: string[] }[]>`
    WITH sent AS (
      SELECT s.day, s.steps
      FROM jsonb_to_recordset(${sql.json(sent.days.map((d) => ({ day: d.day, steps: d.steps })))}::jsonb)
        AS s(day date, steps int)
    ), ok AS (
      SELECT sent.day, sent.steps
      FROM sent
      WHERE sent.day <= (${now}::timestamptz AT TIME ZONE ${sent.zone})::date + 1
        AND sent.day > (${now}::timestamptz AT TIME ZONE ${sent.zone})::date - ${STEP_DAYS_KEEP_DAYS}::int
    ), saved AS (
      INSERT INTO step_days (user_id, day, steps, source, zone, read_at)
      SELECT ${userId}, ok.day, ok.steps, 'health_connect', ${sent.zone}, ${readAt}::timestamptz FROM ok
      ON CONFLICT (user_id, day) DO UPDATE
        SET steps = EXCLUDED.steps, source = EXCLUDED.source, zone = EXCLUDED.zone, read_at = EXCLUDED.read_at, updated_at = now()
        WHERE EXCLUDED.read_at > step_days.read_at
      RETURNING day
    )
    -- step_days is read here as it stood before this statement: a day already held with the very number sent stands too.
    SELECT (SELECT count(*) FROM ok)::int AS kept,
           (SELECT coalesce(array_agg(ok.day::text ORDER BY ok.day), '{}') FROM ok
            WHERE ok.day IN (SELECT day FROM saved)
               OR EXISTS (SELECT 1 FROM step_days had WHERE had.user_id = ${userId} AND had.day = ok.day AND had.steps = ok.steps)) AS taken`;
  return { kept: rows[0]?.kept ?? 0, taken: rows[0]?.taken ?? [] };
}
