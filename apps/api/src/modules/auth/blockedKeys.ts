// How a blocked person's address, Google account or Apple Account is told again once their account no longer has it (14e): the
// one hash that the purge and Undo this change write, a sign-in looks for and Kd's page lifts. An address is one person's
// however it is spelled (dots and +words in it: `trial_person_key`, 0127).
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";

type SqlOrTx = Sql | TransactionSql;
type Fragment = PendingQuery<Row[]>;

const hashOf = (sql: SqlOrTx, text: Fragment): Fragment => sql`encode(sha256(convert_to(${text}, 'UTF8')), 'hex')`;

/** `email`: an address, as a value of the query it is put in. */
export const blockedEmailHash = (sql: SqlOrTx, email: Fragment): Fragment => hashOf(sql, sql`'blocked-sign-in|email|' || trial_person_key(${email})`);

/** `provider` and `subject`: a Google or Apple link, the same way. */
export const blockedLinkHash = (sql: SqlOrTx, provider: Fragment, subject: Fragment): Fragment =>
  hashOf(sql, sql`'blocked-sign-in|' || ${provider} || '|' || ${subject}`);

/** Keeps sign-ins a blocked person's account is letting go of blocked until `until`; nothing where the person is not blocked.
 *  `keys`: a query of (kind, key_hash), read before the account loses them. Where another block of theirs keeps one of them
 *  already, all that block keeps comes under this one, so that lifting an address lifts everything that was the same person's. */
export async function keepSignInsBlocked(tx: TransactionSql, userId: string, keys: Fragment, until: Fragment): Promise<void> {
  const live = tx`
    SELECT b.id, b.reason FROM users u JOIN person_blocks b ON b.user_id = u.id AND b.ended_at IS NULL
    WHERE u.id = ${userId} AND u.blocked_at IS NOT NULL`;
  await tx`
    UPDATE blocked_sign_ins s SET block_id = live.id
    FROM (${live}) live
    WHERE s.block_id IN (SELECT o.block_id FROM blocked_sign_ins o JOIN (${keys}) k ON k.kind = o.kind AND k.key_hash = o.key_hash)`;
  await tx`
    INSERT INTO blocked_sign_ins (block_id, kind, key_hash, reason, expires_at)
    SELECT live.id, k.kind, k.key_hash, live.reason, ${until}
    FROM (${live}) live CROSS JOIN (${keys}) k
    ON CONFLICT (kind, key_hash) DO UPDATE SET block_id = EXCLUDED.block_id, reason = EXCLUDED.reason`;
  await tx`
    UPDATE blocked_sign_ins s SET expires_at = GREATEST(s.expires_at, ${until})
    FROM (${live}) live WHERE s.block_id = live.id`;
}
