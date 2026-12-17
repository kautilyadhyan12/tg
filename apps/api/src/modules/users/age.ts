// A person's age, worked out from their date of birth on their own day (14e-i), and the ONE answer for
// under 18 every rule reads: the person's own date of birth, or the date of birth on the list of any
// business they are a live member of, each on its own day. The younger wins (Kd, 2026-12-05).
//
// The person's day is worked out here, in the server, from their zone as Postgres knows it (`knownTimeZone`,
// read once for the process), never by Postgres from the stored name: an account kept from before 37u can
// hold a zone Node takes and Postgres refuses, and AT TIME ZONE would fail every read of it. A business's
// list is read on the business's own day, as the leaderboards always read it.
import type { Sql, TransactionSql } from "postgres";
import { ADULT_AGE, ageOn, isUnder18, under18On } from "@app/shared";
import { dayInTz } from "../gamification/streak.js";
import { knownTimeZone } from "../timeZones/repo.js";

type SqlOrTx = Sql | TransactionSql;

/** Today on the person's own calendar: their zone where Postgres knows it, else UTC. */
export async function personToday(sql: SqlOrTx, timezone: string | null, at: Date): Promise<string> {
  const zone = (await knownTimeZone(sql, timezone)) ?? "UTC";
  return dayInTz(at, zone);
}

/** Under `years` by the date of birth on the record of ANY business the person is a live member of, each on the
 *  business's own day. Reads the alias `u` (users) of the query it sits in. */
export function listUnderSql(sql: SqlOrTx, at: string | null, years: number) {
  const instant = at === null ? sql`now()` : sql`${at}::timestamptz`;
  return sql`EXISTS (
    SELECT 1 FROM gym_members bm
    JOIN gyms bg ON bg.id = bm.gym_id
    JOIN gym_member_list_entries be ON be.gym_id = bm.gym_id AND be.id = bm.entry_id
    WHERE bm.user_id = u.id AND bm.removed_at IS NULL
      AND be.date_of_birth > ((${instant} AT TIME ZONE bg.timezone)::date - make_interval(years => ${years}::int))::date
  )`;
}

/** `listUnderSql` at 18: the one under-18 answer's lists. */
export const listUnder18Sql = (sql: SqlOrTx, at: string | null) => listUnderSql(sql, at, ADULT_AGE);

/** THE under-18 answer for a list of people read in one statement (a leaderboard): the person's own date of
 *  birth on the day before the UTC day, so on an 18th birthday the hours where the person's own day and UTC's
 *  differ fall on the hidden side, never the shown; or a business's list. Reads the alias `u`. */
export function boardUnder18Sql(sql: SqlOrTx, at: string) {
  return sql`(coalesce(u.date_of_birth > ((${at}::timestamptz AT TIME ZONE 'UTC')::date - interval '1 day' - interval '18 years')::date, false)
              OR ${listUnder18Sql(sql, at)})`;
}

/** One person's age and the one under-18 answer, from what their row holds, on their own day at `at`. */
export async function ageFacts(
  sql: SqlOrTx,
  row: { dateOfBirth: string | null; timezone: string | null; listUnder18: boolean },
  at: Date,
): Promise<{ age: number | null; ownUnder18: boolean; under18: boolean }> {
  if (row.dateOfBirth === null) return { age: null, ownUnder18: false, under18: row.listUnder18 };
  const today = await personToday(sql, row.timezone, at);
  const age = ageOn(row.dateOfBirth, today);
  const ownUnder18 = under18On(row.dateOfBirth, today);
  return { age, ownUnder18, under18: ownUnder18 || row.listUnder18 || (age !== null && age < ADULT_AGE) };
}

/** Whether a parent or guardian signs a business's agreement for a person in the app (14e-i-b): under 18 when the
 *  person's one answer (`ageFacts`, on their own day) says so, or their own date of birth on the business's day `today`
 *  does, or the date of birth on the record the agreement is for does; the younger wins. The person's own answer only
 *  ever makes it under 18, never 18 or over: a parent's account can hold a child's record (round one H1), so otherwise
 *  the record decides, and null where it has no date of birth (they choose who signs). `person` null: not known. */
export function signerUnder18(person: { dateOfBirth: string | null; under18: boolean } | null, recordDateOfBirth: string | null, today: string): boolean | null {
  const record = isUnder18(recordDateOfBirth, today);
  const ownOnBusinessDay = person === null || person.dateOfBirth === null ? null : isUnder18(person.dateOfBirth, today);
  if (record === true || person?.under18 === true || ownOnBusinessDay === true) return true;
  return record;
}
