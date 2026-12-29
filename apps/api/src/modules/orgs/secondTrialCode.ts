// The free trial codes Kd makes, on his admin page (`modules/admin/trialCodes.ts`). A typed code is looked up by its SHA-256;
// the code itself is kept locked until it is used (`modules/admin/codeBox.ts`).
// A second free trial (ROADMAP Stage 3 item 2e-i; RULINGS 2026-09-08, layer 4): for a real owner of two gyms who wrote to
// him; it lets that one person past "one free trial per person" and "one device, one trial" once (`startGymTrial`).
// A longer first free trial (Stage 2 item 14d): for whichever new business types it first.
import { randomInt } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import { SECOND_TRIAL_CODE_ALPHABET, SECOND_TRIAL_CODE_LENGTH } from "@app/shared";

/** How long a second-trial code works after Kd makes it. */
export const SECOND_TRIAL_CODE_DAYS = 14;

/** A new code, each letter picked evenly from the alphabet. `pick(n)` answers 0 to n - 1. */
export function makeSecondTrialCode(pick: (n: number) => number = randomInt): string {
  let code = "";
  for (let i = 0; i < SECOND_TRIAL_CODE_LENGTH; i++) {
    code += SECOND_TRIAL_CODE_ALPHABET[pick(SECOND_TRIAL_CODE_ALPHABET.length)] ?? "";
  }
  return code;
}

/** "ABCDEFGHJK" as Kd sends it: "ABCDE-FGHJK". */
export function showSecondTrialCode(code: string): string {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

/** A code's first letters, kept so that Kd can tell a used or cancelled code from another: the seven left are 27 billion codes. */
export const firstLettersOf = (code: string): string => code.slice(0, 3);

/** Keeps a second-trial code for the person whose address this is, however it is spelled, and answers until when it works.
 *  One code a press (`pressId`): the database refuses a second. */
export async function saveSecondTrialCode(
  sql: Sql | TransactionSql,
  input: { email: string; codeHash: string; codeLocked: string; firstLetters: string; note: string; pressId: string },
): Promise<Date> {
  const rows = await sql<{ expires_at: Date }[]>`
    INSERT INTO second_trial_codes (code_hash, code_locked, person_hash, first_letters, note, batch_id, batch_number, expires_at)
    VALUES (${input.codeHash}, ${input.codeLocked},
            encode(sha256(convert_to(trial_person_key(${input.email}), 'UTF8')), 'hex'),
            ${input.firstLetters}, ${input.note}, ${input.pressId}, 1,
            now() + ${SECOND_TRIAL_CODE_DAYS} * INTERVAL '1 day')
    RETURNING expires_at`;
  const row = rows[0];
  if (row === undefined) throw new Error("second-trial code insert returned no row");
  return row.expires_at;
}

/** Whether a confirmed account with this address exists yet, however it is spelled: a second-trial code works for no other. */
export async function hasConfirmedAccount(sql: Sql, email: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM users u
    WHERE u.trial_person_key = trial_person_key(${email})
      AND EXISTS (SELECT 1 FROM one_time_tokens t WHERE t.user_id = u.id AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL)
    LIMIT 1`;
  return rows.length > 0;
}
