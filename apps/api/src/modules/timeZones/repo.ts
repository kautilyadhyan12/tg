// The time zones Postgres knows: a day sent from a phone (the app's minutes, a person's steps) is kept only in a zone
// the database, and so the admin page, can read it back in.
import type { Sql } from "postgres";

let known: Promise<Set<string>> | null = null;

/** The time zones Postgres knows, read once for the life of the server; read again after a failure. */
export async function knownZones(sql: Sql): Promise<Set<string>> {
  known ??= sql<{ name: string }[]>`SELECT name FROM pg_timezone_names`.then(
    (rows) => new Set(rows.map((r) => r.name)),
    (err: unknown) => {
      known = null;
      throw err;
    },
  );
  return await known;
}
