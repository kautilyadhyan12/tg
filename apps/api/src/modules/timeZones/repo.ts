// The time zones Postgres knows: a zone sent from a phone or a browser (a person's own, a run's, a day of steps or of
// minutes in the app) is kept only by a name the database, and so every page, can read days in.
import { currentZoneName } from "@app/shared";
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";

/** The last second of `day` (a date) on `zone`'s clock (a text), as part of a statement. Where that night's midnight comes twice,
 *  the clocks going back at one o'clock (Havana, the Azores), it is the first of the two: an hour earlier than Postgres reads it. */
export function lastMomentOf(sql: Sql | TransactionSql, day: PendingQuery<Row[]>, zone: PendingQuery<Row[]>): PendingQuery<Row[]> {
  return sql`(
    SELECT CASE WHEN (e.at AT TIME ZONE ${zone})::date > ${day} THEN e.at - interval '1 hour' ELSE e.at END
    FROM (SELECT ((${day} + 1)::timestamp AT TIME ZONE ${zone}) - interval '1 second' AS at) e)`;
}

/** The time zones Postgres knows, read once for the process: their names by their names in small letters. */
let zoneNames: Promise<Map<string, string>> | null = null;

/** `zone` by the name every database knows ("Asia/Calcutta" is "Asia/Kolkata", item 42), as this Postgres spells it;
 *  null for none, a name that is not a zone, or one this database does not know (37o, round one L2: the list was read at
 *  every save, about 30 ms of a database connection; read again after a failure). */
export async function knownTimeZone(sql: Sql | TransactionSql, zone: string | null | undefined): Promise<string | null> {
  const name = zone === null || zone === undefined || zone === "" ? null : currentZoneName(zone);
  if (name === null) return null;
  zoneNames ??= sql<{ name: string }[]>`SELECT name FROM pg_timezone_names`.then(
    (rows) => new Map(rows.map((r) => [r.name.toLowerCase(), r.name])),
    (err: unknown) => {
      zoneNames = null;
      throw err;
    },
  );
  return (await zoneNames).get(name.toLowerCase()) ?? null;
}
