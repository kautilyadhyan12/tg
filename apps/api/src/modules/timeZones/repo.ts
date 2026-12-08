// The time zones Postgres knows: a zone sent from a phone or a browser (a person's own, a run's, a day of steps or of
// minutes in the app) is kept only by a name the database, and so every page, can read days in.
import { currentZoneName } from "@app/shared";
import type { Sql, TransactionSql } from "postgres";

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
