// A person's age, worked out from their date of birth on their own day (14e-i), and the ONE answer
// for under 18 every rule reads: the person's own date of birth, or the date of birth on the list of
// any business they are a live member of, each on its own day. The younger wins (Kd, 2026-12-05).
//
// Each fragment reads the alias `u` (users) of the query it sits in. The day is the person's own
// time zone, or UTC while they have none; a business's list is read on the business's day. Postgres's
// `age()` and `- interval '18 years'` count a 29 February birthday on 1 March in other years, as the
// shared `ageOn` does.
import type { Sql, TransactionSql } from "postgres";

type SqlOrTx = Sql | TransactionSql;

/** The instant `at`, or the database's own now() for null. */
const instant = (sql: SqlOrTx, at: string | null) => (at === null ? sql`now()` : sql`${at}::timestamptz`);

/** Whole years on the person's own day at `at`, or NULL with no date of birth. */
export function ageSql(sql: SqlOrTx, at: string | null) {
  return sql`(CASE WHEN u.date_of_birth IS NULL THEN NULL
                   ELSE date_part('year', age((${instant(sql, at)} AT TIME ZONE coalesce(u.timezone, 'UTC'))::date, u.date_of_birth))::int
              END)`;
}

/** Under 18 by the person's own date of birth on their day at `at`. */
export function ownUnder18Sql(sql: SqlOrTx, at: string | null) {
  return sql`coalesce(u.date_of_birth > ((${instant(sql, at)} AT TIME ZONE coalesce(u.timezone, 'UTC'))::date - interval '18 years')::date, false)`;
}

/** Under 18 by the date of birth on the record of ANY business the person is a live member of. */
export function listUnder18Sql(sql: SqlOrTx, at: string | null) {
  return sql`EXISTS (
    SELECT 1 FROM gym_members bm
    JOIN gyms bg ON bg.id = bm.gym_id
    JOIN gym_member_list_entries be ON be.gym_id = bm.gym_id AND be.id = bm.entry_id
    WHERE bm.user_id = u.id AND bm.removed_at IS NULL
      AND be.date_of_birth > ((${instant(sql, at)} AT TIME ZONE bg.timezone)::date - interval '18 years')::date
  )`;
}

/** THE under-18 answer: the person's own date of birth or a business's list says so. */
export function under18Sql(sql: SqlOrTx, at: string | null) {
  return sql`(${ownUnder18Sql(sql, at)} OR ${listUnder18Sql(sql, at)})`;
}
