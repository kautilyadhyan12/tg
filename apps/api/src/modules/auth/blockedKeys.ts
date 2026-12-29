// How a blocked person's address, Google account or Apple Account is told again once their account is gone (14e): the one hash
// that the purge writes, a sign-in looks for and Kd's page lifts. An address is one person's however it is spelled (dots and
// +words in it: `trial_person_key`, 0127).
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";

type SqlOrTx = Sql | TransactionSql;
type Fragment = PendingQuery<Row[]>;

const hashOf = (sql: SqlOrTx, text: Fragment): Fragment => sql`encode(sha256(convert_to(${text}, 'UTF8')), 'hex')`;

/** `email`: an address, as a value of the query it is put in. */
export const blockedEmailHash = (sql: SqlOrTx, email: Fragment): Fragment => hashOf(sql, sql`'blocked-sign-in|email|' || trial_person_key(${email})`);

/** `provider` and `subject`: a Google or Apple link, the same way. */
export const blockedLinkHash = (sql: SqlOrTx, provider: Fragment, subject: Fragment): Fragment =>
  hashOf(sql, sql`'blocked-sign-in|' || ${provider} || '|' || ${subject}`);
