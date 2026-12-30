// The free trial codes on the admin page (ROADMAP Stage 2 item 14d). A code is kept as its hash, and locked until it is used or
// cancelled; what a code does when a business types it is `startGymTrial`'s (`orgs/repo.ts`).
import type { Sql, TransactionSql } from "postgres";
import { saveSecondTrialCode } from "../orgs/secondTrialCode.js";
import { lastMomentOf } from "../timeZones/repo.js";

/** The end of `day` on `zone`'s clock, and whether it is from that zone's today to `daysMost` ahead. */
export async function endOfDay(sql: Sql, input: { day: string; zone: string; daysMost: number; now: Date }): Promise<{ at: Date; allowed: boolean }> {
  const rows = await sql<{ at: Date; allowed: boolean }[]>`
    SELECT ${lastMomentOf(sql, sql`${input.day}::date`, sql`${input.zone}::text`)} AS at,
           ${input.day}::date BETWEEN t.today AND t.today + ${input.daysMost}::int AS allowed
    FROM (SELECT (${input.now}::timestamptz AT TIME ZONE ${input.zone})::date AS today) t`;
  const row = rows[0];
  if (row === undefined) throw new Error("the end of a day returned no row");
  return row;
}

/** One press is one press, however many times it is sent: the second waits here, and then finds the first's codes. */
async function pressMadeCodes(tx: TransactionSql, pressId: string): Promise<boolean> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`trial-codes-press:${pressId}`}))`;
  return (await tx`SELECT 1 FROM second_trial_codes WHERE batch_id = ${pressId} LIMIT 1`).length > 0;
}

/** Keeps one press's codes for a longer first free trial, all of them or none. False: that press has made its codes already. */
export async function saveCodes(
  sql: Sql,
  input: { adminId: string; pressId: string; days: number; note: string; expiresAt: Date; codes: readonly { hash: string; locked: string }[] },
): Promise<boolean> {
  return await sql.begin(async (tx) => {
    if (await pressMadeCodes(tx, input.pressId)) return false;
    await tx`
      INSERT INTO second_trial_codes (code_hash, code_locked, trial_days, note, batch_id, batch_number, expires_at)
      SELECT c.hash, c.locked, ${input.days}, ${input.note}, ${input.pressId}, c.n, ${input.expiresAt}
      FROM unnest(${input.codes.map((c) => c.hash)}::text[], ${input.codes.map((c) => c.locked)}::text[]) WITH ORDINALITY AS c(hash, locked, n)`;
    await noteMade(tx, input.adminId, input.pressId, input.codes.length);
    return true;
  });
}

/** Keeps a second free trial's code for one owner. Null: that press has made its code already. */
export async function saveSecond(
  sql: Sql,
  input: { adminId: string; pressId: string; email: string; note: string; codeHash: string; codeLocked: string },
): Promise<Date | null> {
  return await sql.begin(async (tx) => {
    if (await pressMadeCodes(tx, input.pressId)) return null;
    const until = await saveSecondTrialCode(tx, input);
    await noteMade(tx, input.adminId, input.pressId, 1);
    return until;
  });
}

export interface PressCode {
  code_hash: string;
  code_locked: string | null;
  expires_at: Date;
  trial_days: number | null;
  note: string;
  /** Whether it is a second free trial for `email`, however spelled. */
  for_email: boolean;
}

/** The codes one press made, in the order it made them, and what each was made for. */
export async function codesOfPress(sql: Sql, pressId: string, email: string | null): Promise<PressCode[]> {
  return await sql<PressCode[]>`
    SELECT code_hash, code_locked, expires_at, trial_days, note,
           COALESCE(person_hash = encode(sha256(convert_to(trial_person_key(${email}::text), 'UTF8')), 'hex'), false) AS for_email
    FROM second_trial_codes WHERE batch_id = ${pressId} ORDER BY batch_number`;
}

/** How many codes a business could still use at `now`. */
export async function countUnused(sql: Sql | TransactionSql, now: Date): Promise<number> {
  const rows = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM second_trial_codes WHERE used_at IS NULL AND cancelled_at IS NULL AND expires_at > ${now}`;
  return rows[0]?.n ?? 0;
}

/** For What you did. The note Kd typed is read from the codes, never copied here, so that it goes from both: with the account
 *  whose free trial the code started, or that it was made for, and on a code nobody used some days after it was cancelled or ran
 *  out (`privacy/repo.ts`, `deleteAddressKeyedRows` and `emptyOldCodeNotes`). */
async function noteMade(tx: TransactionSql, adminId: string, pressId: string, count: number): Promise<void> {
  await tx`
    INSERT INTO audit_log (actor_user_id, action, target_type, target_id, meta)
    VALUES (${adminId}, 'admin.trial_codes_made', 'trial_codes', ${pressId}, ${tx.json({ count })})`;
}

export interface CodeRow {
  id: string;
  created_at: Date;
  created_us: string;
  code_hash: string;
  code_locked: string | null;
  first_letters: string | null;
  trial_days: number | null;
  note: string;
  expires_at: Date;
  used_at: Date | null;
  cancelled_at: Date | null;
  business: string | null;
}

/** The codes, newest first; `only` names one. */
export async function listCodes(sql: Sql, opts: { only: string | null; after: { us: string; id: string } | null; limit: number }): Promise<CodeRow[]> {
  return await sql<CodeRow[]>`
    SELECT c.id, c.created_at, ((extract(epoch FROM c.created_at) * 1000000)::bigint)::text AS created_us,
           c.code_hash, c.code_locked, c.first_letters, c.trial_days, c.note, c.expires_at, c.used_at, c.cancelled_at, g.name AS business
    FROM second_trial_codes c
    LEFT JOIN subscriptions s ON s.id = c.subscription_id
    LEFT JOIN gyms g ON g.id = s.owner_id
    WHERE (${opts.only}::uuid IS NULL OR c.id = ${opts.only}::uuid)
      AND (${opts.after?.us ?? null}::bigint IS NULL
           OR (c.created_at, c.id) < (timestamptz 'epoch' + ${opts.after?.us ?? null}::bigint * interval '1 microsecond', ${opts.after?.id ?? null}::uuid))
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT ${opts.limit}`;
}

/** Cancels a code nobody has used, with its note for What you did; its first letters are written down now that it opens nothing.
 *  False: used, cancelled already, or no such code. */
export async function cancelCode(sql: Sql, input: { id: string; adminId: string; firstLetters: string | null; now: Date }): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    WITH done AS (
      UPDATE second_trial_codes SET cancelled_at = ${input.now}, code_locked = NULL, first_letters = COALESCE(first_letters, ${input.firstLetters}) WHERE id = ${input.id} AND used_at IS NULL AND cancelled_at IS NULL RETURNING id
    )
    INSERT INTO audit_log (actor_user_id, action, target_type, target_id)
    SELECT ${input.adminId}, 'admin.trial_code_cancelled', 'trial_code', done.id::text FROM done
    RETURNING 1 AS one`;
  return rows.length > 0;
}
