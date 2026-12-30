// KD BLOCKS A PERSON, in the database (ROADMAP Stage 2 item 14e). A block is one step under the account's own row, which every
// sign-in takes before it begins a session (`auth/repo.ts`): one being made at this instant is ended here, or finds the block.
import type { Sql, TransactionSql } from "postgres";
import { BLOCKED_SIGN_IN_KEEP_DAYS, blockReasonSchema, type BlockReason } from "@app/shared";
import { blockedEmailHash } from "../auth/blockedKeys.js";
import { endSignInsForBlock } from "../auth/repo.js";

type SqlOrTx = Sql | TransactionSql;

/** Of two presses at once one blocks, and only it is told so; the other finds that block. The account must be somebody's using
 *  the app. */
export async function blockPerson(
  sql: Sql,
  input: { userId: string; adminId: string; reason: BlockReason; note: string; now: Date },
): Promise<{ kind: "blocked" | "already"; blockId: string } | { kind: "not_found" }> {
  return await sql.begin(async (tx) => {
    const people = await tx<{ blocked: boolean }[]>`
      SELECT blocked_at IS NOT NULL AS blocked FROM users WHERE id = ${input.userId} AND status = 'active' FOR UPDATE`;
    const person = people[0];
    if (person === undefined) return { kind: "not_found" as const };
    if (person.blocked) {
      const live = await tx<{ id: string }[]>`SELECT id FROM person_blocks WHERE user_id = ${input.userId} AND ended_at IS NULL`;
      const blockId = live[0]?.id;
      if (blockId === undefined) throw new Error("a blocked person has no live block");
      return { kind: "already" as const, blockId };
    }
    await tx`UPDATE users SET blocked_at = ${input.now} WHERE id = ${input.userId}`;
    const blocks = await tx<{ id: string }[]>`
      INSERT INTO person_blocks (user_id, reason, note, blocked_at)
      VALUES (${input.userId}, ${input.reason}, ${input.note}, ${input.now})
      RETURNING id`;
    const blockId = blocks[0]?.id;
    if (blockId === undefined) throw new Error("the block's insert returned no row");
    await endSignInsForBlock(tx, input.userId);
    // The reason and the note stay in `person_blocks`, which goes with the account; this log is kept.
    await tx`
      INSERT INTO audit_log (actor_user_id, action, target_type, target_id, meta)
      VALUES (${input.adminId}, 'admin.person_blocked', 'user', ${input.userId}, ${tx.json({ block: blockId })})`;
    return { kind: "blocked" as const, blockId };
  });
}

/** The block ends, and so does what it kept blocked of the account's (an address or a link an Undo this change let go of). */
async function endBlock(tx: TransactionSql, userId: string, now: Date): Promise<void> {
  await tx`UPDATE users SET blocked_at = NULL WHERE id = ${userId}`;
  await tx`DELETE FROM blocked_sign_ins WHERE block_id IN (SELECT id FROM person_blocks WHERE user_id = ${userId} AND ended_at IS NULL)`;
  await tx`UPDATE person_blocks SET ended_at = GREATEST(${now}::timestamptz, blocked_at) WHERE user_id = ${userId} AND ended_at IS NULL`;
}

/** Lets the person back in; false where there is no such person using the app. One not blocked is left as they are. */
export async function unblockPerson(sql: Sql, input: { userId: string; adminId: string; now: Date }): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const people = await tx<{ blocked: boolean }[]>`
      SELECT blocked_at IS NOT NULL AS blocked FROM users WHERE id = ${input.userId} AND status = 'active' FOR UPDATE`;
    const person = people[0];
    if (person === undefined) return false;
    if (!person.blocked) return true;
    await endBlock(tx, input.userId, input.now);
    await tx`
      INSERT INTO audit_log (actor_user_id, action, target_type, target_id)
      VALUES (${input.adminId}, 'admin.person_unblocked', 'user', ${input.userId})`;
    return true;
  });
}

export interface PersonToTell {
  email: string;
  name: string;
  reason: BlockReason;
  /** The block's, in their own time zone, else UTC. */
  day: string;
}

/** Emails the person about their block, by `send`, unless it has gone already: only at an address they have proved, since one
 *  typed and never proved may be anybody's. The block's row is held while it goes, so two presses at once send one, and a send
 *  that throws, or a server that stops, leaves it to be sent again. "sent" by this call, "already" by another, or "no". */
export async function tellOnce(sql: Sql, blockId: string, now: () => Date, send: (to: PersonToTell) => Promise<void>): Promise<"sent" | "already" | "no"> {
  return await sql.begin(async (tx) => {
    const rows = await tx<(PersonToTell & { told: boolean })[]>`
      SELECT b.told_at IS NOT NULL AS told, u.email::text AS email, u.display_name AS name, b.reason,
             (b.blocked_at AT TIME ZONE CASE WHEN EXISTS (SELECT 1 FROM pg_timezone_names z WHERE z.name = u.timezone) THEN u.timezone ELSE 'UTC' END)::date::text AS day
      FROM person_blocks b JOIN users u ON u.id = b.user_id
      WHERE b.id = ${blockId} AND b.ended_at IS NULL AND u.status = 'active' AND u.email IS NOT NULL
        AND EXISTS (SELECT 1 FROM one_time_tokens t WHERE t.user_id = u.id AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL)
      FOR UPDATE OF b`;
    const to = rows[0];
    if (to === undefined) return "no";
    if (to.told) return "already";
    await send(to);
    await tx`UPDATE person_blocks SET told_at = ${now()} WHERE id = ${blockId}`;
    return "sent";
  });
}

// ── AN ADDRESS STILL BLOCKED THAT NO ACCOUNT USES ──
//
// Nobody on the page has it any more, and it stays blocked: through the days a deletion can be undone on the account itself,
// then for BLOCKED_SIGN_IN_KEEP_DAYS as the hashes the purge wrote; and so does one an Undo this change let go of
// (`auth/blockedKeys.ts`). Found by the address, however it is spelled, as a sign-in finds it.

/** Why this address is still blocked with no account to show for it, and until when; null where it is not, or where an open account
 *  has exactly this address, though it is the same mailbox as the blocked one. */
export async function keptBlock(sql: SqlOrTx, email: string): Promise<{ reason: BlockReason; until: Date } | null> {
  const inUse = await sql<{ one: number }[]>`SELECT 1 AS one FROM users WHERE email = ${email} AND status = 'active'`;
  if (inUse.length > 0) return null;
  const rows = await sql<{ reason: string; until: Date }[]>`
    SELECT b.reason, u.deleted_at + make_interval(days => ${BLOCKED_SIGN_IN_KEEP_DAYS}) AS until
    FROM users u JOIN person_blocks b ON b.user_id = u.id AND b.ended_at IS NULL
    WHERE u.trial_person_key = trial_person_key(${email}) AND u.status = 'deleted' AND u.blocked_at IS NOT NULL
    UNION ALL
    SELECT s.reason, s.expires_at AS until FROM blocked_sign_ins s
    WHERE s.kind = 'email' AND s.key_hash = ${blockedEmailHash(sql, sql`${email}::text`)} AND s.expires_at > now()
    ORDER BY until DESC
    LIMIT 1`;
  const row = rows[0];
  return row === undefined ? null : { reason: blockReasonSchema.parse(row.reason), until: row.until };
}

/** Lets that address back in, with the Google or Apple account the same person had; false where it is not blocked. */
export async function liftKeptBlock(sql: Sql, input: { email: string; adminId: string; now: Date }): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const deleted = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE trial_person_key = trial_person_key(${input.email}) AND status = 'deleted' AND blocked_at IS NOT NULL FOR UPDATE`;
    for (const { id } of deleted) await endBlock(tx, id, input.now);
    const lifted = await tx<{ block_id: string }[]>`
      DELETE FROM blocked_sign_ins WHERE block_id IN (
        SELECT block_id FROM blocked_sign_ins WHERE kind = 'email' AND key_hash = ${blockedEmailHash(tx, tx`${input.email}::text`)})
      RETURNING block_id`;
    if (deleted.length === 0 && lifted.length === 0) return false;
    // Neither the address nor its hash is written here: this log is kept.
    await tx`INSERT INTO audit_log (actor_user_id, action, target_type) VALUES (${input.adminId}, 'admin.sign_in_unblocked', 'sign_in')`;
    return true;
  });
}
