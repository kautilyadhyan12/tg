// A test person's age since 14e-i: a date of birth on their account, 30 days past that birthday on
// today's date in UTC (their time zone when they have none), so the age holds all day whatever the
// clock. Null takes the date of birth away.
import type { Sql } from "postgres";

export async function setAge(sql: Sql, userId: string, age: number | null): Promise<void> {
  if (age === null) {
    await sql`UPDATE users SET date_of_birth = NULL WHERE id = ${userId}`;
    return;
  }
  await sql`
    UPDATE users
    SET date_of_birth = ((now() AT TIME ZONE coalesce(timezone, 'UTC'))::date - make_interval(years => ${age}) - interval '30 days')::date
    WHERE id = ${userId}`;
}

/** Setup answers as a test wrote them before 14e-i: an `age` among them becomes the person's date of
 *  birth, and the rest are what is sent. */
export async function ageFirst(sql: Sql, userId: string, answers: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { age, ...rest } = answers;
  if (typeof age === "number" || ("age" in answers && age === null)) await setAge(sql, userId, typeof age === "number" ? age : null);
  return rest;
}

/** `ageFirst` for a person known by their address. */
export async function ageFirstByEmail(sql: Sql, email: string, answers: Record<string, unknown>): Promise<Record<string, unknown>> {
  const [row] = await sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${email}`;
  if (row === undefined) throw new Error(`no account for ${email}`);
  return await ageFirst(sql, row.id, answers);
}
