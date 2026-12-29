// The free trial codes on the admin page (ROADMAP Stage 2 item 14d). A code is kept only as its hash; what a code does when a
// business types it is `startGymTrial`'s (`orgs/repo.ts`).
import type { Sql, TransactionSql } from "postgres";
import { saveSecondTrialCode } from "../orgs/secondTrialCode.js";

/** The end of `day` on `zone`'s clock, and whether it is from that zone's today to `daysMost` ahead. */
export async function endOfDay(sql: Sql, input: { day: string; zone: string; daysMost: number; now: Date }): Promise<{ at: Date; allowed: boolean }> {
  const rows = await sql<{ at: Date; allowed: boolean }[]>`
    SELECT ((${input.day}::date + 1)::timestamp AT TIME ZONE ${input.zone}) - interval '1 second' AS at,
           ${input.day}::date BETWEEN t.today AND t.today + ${input.daysMost}::int AS allowed
    FROM (SELECT (${input.now}::timestamptz AT TIME ZONE ${input.zone})::date AS today) t`;
  const row = rows[0];
  if (row === undefined) throw new Error("the end of a day returned no row");
  return row;
}

/** Keeps one press's codes for a longer first free trial, all of them or none. False: that press has made its codes already. */
export async function saveCodes(
  sql: Sql,
  input: { adminId: string; pressId: string; days: number; note: string; expiresAt: Date; codes: readonly { hash: string; firstLetters: string }[] },
): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const made = await tx`
      INSERT INTO second_trial_codes (code_hash, first_letters, trial_days, note, batch_id, batch_number, expires_at)
      SELECT c.hash, c.letters, ${input.days}, ${input.note}, ${input.pressId}, c.n, ${input.expiresAt}
      FROM unnest(${input.codes.map((c) => c.hash)}::text[], ${input.codes.map((c) => c.firstLetters)}::text[]) WITH ORDINALITY AS c(hash, letters, n)
      ON CONFLICT (batch_id, batch_number) DO NOTHING
      RETURNING id`;
    if (made.length === 0) return false;
    if (made.length !== input.codes.length) throw new Error("one press's codes were kept only in part");
    await noteMade(tx, input.adminId, input.pressId, made.length);
    return true;
  });
}

/** Keeps a second free trial's code for one owner. Null: that press has made its code already. */
export async function saveSecond(
  sql: Sql,
  input: { adminId: string; pressId: string; email: string; note: string; codeHash: string; firstLetters: string },
): Promise<{ expiresAt: Date; hasAccount: boolean } | null> {
  return await sql.begin(async (tx) => {
    const saved = await saveSecondTrialCode(tx, input);
    if (saved !== null) await noteMade(tx, input.adminId, input.pressId, 1);
    return saved;
  });
}

/** For What you did. The note Kd typed is read from the codes, never copied here: it goes when a person's account does. */
async function noteMade(tx: TransactionSql, adminId: string, pressId: string, count: number): Promise<void> {
  await tx`
    INSERT INTO audit_log (actor_user_id, action, target_type, target_id, meta)
    VALUES (${adminId}, 'admin.trial_codes_made', 'trial_codes', ${pressId}, ${tx.json({ count })})`;
}

export interface CodeRow {
  id: string;
  created_at: Date;
  created_us: string;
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
           c.first_letters, c.trial_days, c.note, c.expires_at, c.used_at, c.cancelled_at, g.name AS business
    FROM second_trial_codes c
    LEFT JOIN subscriptions s ON s.id = c.subscription_id
    LEFT JOIN gyms g ON g.id = s.owner_id
    WHERE (${opts.only}::uuid IS NULL OR c.id = ${opts.only}::uuid)
      AND (${opts.after?.us ?? null}::bigint IS NULL
           OR (c.created_at, c.id) < (timestamptz 'epoch' + ${opts.after?.us ?? null}::bigint * interval '1 microsecond', ${opts.after?.id ?? null}::uuid))
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT ${opts.limit}`;
}

/** Cancels a code nobody has used, with its note for What you did. False: used, cancelled already, or no such code. */
export async function cancelCode(sql: Sql, input: { id: string; adminId: string; now: Date }): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    WITH done AS (
      UPDATE second_trial_codes SET cancelled_at = ${input.now} WHERE id = ${input.id} AND used_at IS NULL AND cancelled_at IS NULL RETURNING id
    )
    INSERT INTO audit_log (actor_user_id, action, target_type, target_id)
    SELECT ${input.adminId}, 'admin.trial_code_cancelled', 'trial_code', done.id::text FROM done
    RETURNING 1 AS one`;
  return rows.length > 0;
}
