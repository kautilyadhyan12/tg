// KD BLOCKS A PERSON, in the database (ROADMAP Stage 2 item 14e). A block is one step under the account's own row, which every
// sign-in takes before it begins a session (`auth/repo.ts`): one being made at this instant is ended here, or finds the block.
import type { Sql, TransactionSql } from "postgres";
import { BLOCKED_SIGN_IN_KEEP_DAYS, blockReasonSchema, type BlockReason } from "@app/shared";
import { blockedEmailHash } from "../auth/blockedKeys.js";
import { endSignInsForBlock } from "../auth/repo.js";

type SqlOrTx = Sql | TransactionSql;

/** Of two presses at once one blocks, and only it is told so. The account must be somebody's using the app. */
export async function blockPerson(
  sql: Sql,
  input: { userId: string; adminId: string; reason: BlockReason; note: string; now: Date },
): Promise<{ kind: "blocked"; blockId: string } | { kind: "already" } | { kind: "not_found" }> {
  return await sql.begin(async (tx) => {
    const people = await tx<{ blocked: boolean }[]>`
      SELECT blocked_at IS NOT NULL AS blocked FROM users WHERE id = ${input.userId} AND status = 'active' FOR UPDATE`;
    const person = people[0];
    if (person === undefined) return { kind: "not_found" as const };
    if (person.blocked) return { kind: "already" as const };
    await tx`UPDATE users SET blocked_at = ${input.now} WHERE id = ${input.userId}`;
    const blocks = await tx<{ id: string }[]>`
      INSERT INTO person_blocks (user_id, reason, note, blocked_at)
      VALUES (${input.userId}, ${input.reason}, ${input.note}, ${input.now})
      RETURNING id`;
    const blockId = blocks[0]?.id;
    if (blockId === undefined) throw new Error("the block's insert returned no row");
    await endSignInsForBlock(tx, input.userId);
    // The note stays in `person_blocks`, which goes with the account; this log is kept.
    await tx`
      INSERT INTO audit_log (actor_user_id, action, target_type, target_id, meta)
      VALUES (${input.adminId}, 'admin.person_blocked', 'user', ${input.userId}, ${tx.json({ block: blockId, reason: input.reason })})`;
    return { kind: "blocked" as const, blockId };
  });
}

async function endBlock(tx: TransactionSql, userId: string, now: Date): Promise<void> {
  await tx`UPDATE users SET blocked_at = NULL WHERE id = ${userId}`;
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

/** Whom to email about their block: only at an address they have proved, since one typed and never proved may be anybody's.
 *  `day` is the block's, in their own time zone, else UTC. */
export async function personToTell(sql: SqlOrTx, blockId: string): Promise<{ email: string; name: string; day: string } | null> {
  const rows = await sql<{ email: string; name: string; day: string }[]>`
    SELECT u.email::text AS email, u.display_name AS name,
           (b.blocked_at AT TIME ZONE CASE WHEN EXISTS (SELECT 1 FROM pg_timezone_names z WHERE z.name = u.timezone) THEN u.timezone ELSE 'UTC' END)::date::text AS day
    FROM person_blocks b JOIN users u ON u.id = b.user_id
    WHERE b.id = ${blockId} AND u.status = 'active' AND u.email IS NOT NULL
      AND EXISTS (SELECT 1 FROM one_time_tokens t WHERE t.user_id = u.id AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL)`;
  return rows[0] ?? null;
}

// ── A BLOCKED PERSON WHO DELETED THEIR ACCOUNT ──
//
// Nobody on the page is theirs any more, and the address stays blocked: through the days the deletion can be undone on the
// account itself, then for BLOCKED_SIGN_IN_KEEP_DAYS as the hashes the purge wrote (`privacy/repo.ts`). Found by the address.

/** Why this address is still blocked with no account to show for it, and until when; null where it is not. */
export async function keptBlock(sql: SqlOrTx, email: string): Promise<{ reason: BlockReason; until: Date } | null> {
  const rows = await sql<{ reason: string; until: Date }[]>`
    SELECT b.reason, u.deleted_at + make_interval(days => ${BLOCKED_SIGN_IN_KEEP_DAYS}) AS until
    FROM users u JOIN person_blocks b ON b.user_id = u.id AND b.ended_at IS NULL
    WHERE u.email = ${email} AND u.status = 'deleted' AND u.blocked_at IS NOT NULL
    UNION ALL
    SELECT s.reason, s.expires_at FROM blocked_sign_ins s
    WHERE s.kind = 'email' AND s.key_hash = ${blockedEmailHash(sql, sql`${email}::text`)} AND s.expires_at > now()
    LIMIT 1`;
  const row = rows[0];
  return row === undefined ? null : { reason: blockReasonSchema.parse(row.reason), until: row.until };
}

/** Lets that address back in, with the Google or Apple account the same person had; false where it is not blocked. */
export async function liftKeptBlock(sql: Sql, input: { email: string; adminId: string; now: Date }): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const deleted = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE email = ${input.email} AND status = 'deleted' AND blocked_at IS NOT NULL FOR UPDATE`;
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
