// A BUSINESS'S OWN READY-MADE MESSAGES: the only file that reads or writes
// `gym_ready_made_messages` (spec Part 3 §16.10; ROADMAP 28c). Every statement names the gym,
// so one business's id never finds another's message.
import type { GymGroupMessageKind } from "@app/shared";
import type { Sql, TransactionSql } from "postgres";

type SqlOrTx = Sql | TransactionSql;

export interface OwnReadyMadeRow {
  id: string;
  title: string;
  kind: GymGroupMessageKind;
  words: string;
}

/** The business's own ready-made messages, by title. */
export async function ownOf(sql: SqlOrTx, gymId: string): Promise<OwnReadyMadeRow[]> {
  return await sql<OwnReadyMadeRow[]>`
    SELECT id, title, kind, body AS words FROM gym_ready_made_messages
    WHERE gym_id = ${gymId}
    ORDER BY lower(title), id`;
}

/** How many the business keeps. */
export async function countOf(sql: SqlOrTx, gymId: string): Promise<number> {
  const rows = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM gym_ready_made_messages WHERE gym_id = ${gymId}`;
  return rows[0]?.n ?? 0;
}

/** The business's message with this title, letters of either case the same, or null. */
export async function idByTitle(sql: SqlOrTx, gymId: string, title: string): Promise<string | null> {
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM gym_ready_made_messages WHERE gym_id = ${gymId} AND lower(title) = lower(${title})`;
  return rows[0]?.id ?? null;
}

export interface OwnReadyMadeWords {
  title: string;
  kind: GymGroupMessageKind;
  words: string;
}

export async function insertOwn(tx: TransactionSql, gymId: string, savedBy: string, words: OwnReadyMadeWords, now: Date): Promise<OwnReadyMadeRow> {
  const rows = await tx<OwnReadyMadeRow[]>`
    INSERT INTO gym_ready_made_messages (gym_id, title, kind, body, saved_by, created_at, updated_at)
    VALUES (${gymId}, ${words.title}, ${words.kind}, ${words.words}, ${savedBy}, ${now}, ${now})
    RETURNING id, title, kind, body AS words`;
  const row = rows[0];
  if (row === undefined) throw new Error("gym_ready_made_messages insert returned no row");
  return row;
}

/** Changes the business's own message; null when it has none with this id. */
export async function updateOwn(tx: TransactionSql, gymId: string, id: string, words: OwnReadyMadeWords, now: Date): Promise<OwnReadyMadeRow | null> {
  const rows = await tx<OwnReadyMadeRow[]>`
    UPDATE gym_ready_made_messages SET title = ${words.title}, kind = ${words.kind}, body = ${words.words}, updated_at = ${now}
    WHERE gym_id = ${gymId} AND id = ${id}
    RETURNING id, title, kind, body AS words`;
  return rows[0] ?? null;
}

/** Removes the business's own message; false when it has none with this id. */
export async function deleteOwn(tx: TransactionSql, gymId: string, id: string): Promise<boolean> {
  const rows = await tx<{ id: string }[]>`DELETE FROM gym_ready_made_messages WHERE gym_id = ${gymId} AND id = ${id} RETURNING id`;
  return rows.length > 0;
}

/** The country saved for the business, or null. */
export async function countryOf(sql: SqlOrTx, gymId: string): Promise<string | null> {
  const rows = await sql<{ country: string | null }[]>`SELECT country FROM gyms WHERE id = ${gymId}`;
  return rows[0]?.country ?? null;
}
