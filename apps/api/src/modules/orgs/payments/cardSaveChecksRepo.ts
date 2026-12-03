// Presses of Save card, each written before Square is asked and taken away when its card is kept (ROADMAP item 27, M8;
// `cardSaveChecks.ts`): one left behind may have a card saved at Square with nobody told. Every statement names
// the gym, or the environment for the worker's read across gyms, which hands each row back with its gym.
import type { Sql, TransactionSql } from "postgres";
import type { SquareEnvironment } from "./square.js";

type SqlOrTx = Sql | TransactionSql;

/** The press is to be looked into at `notBefore`, unless its card is kept first. The same press sent again is looked into
 *  again, from then, unless the card it made was already stopped: one key makes one card at Square, so nothing new can come
 *  of it. */
export async function oweSaveCheck(
  sql: SqlOrTx,
  c: { gymId: string; environment: SquareEnvironment; accountId: string; requestKey: string; at: Date; notBefore: Date },
): Promise<void> {
  await sql`
    INSERT INTO gym_card_save_checks (gym_id, environment, account_id, request_key, pressed_at, not_before)
    VALUES (${c.gymId}, ${c.environment}, ${c.accountId}, ${c.requestKey}, ${c.at}, ${c.notBefore})
    ON CONFLICT (gym_id, request_key) DO UPDATE SET
      environment = EXCLUDED.environment, account_id = EXCLUDED.account_id, not_before = EXCLUDED.not_before, tries = 0, looked_at = NULL
    WHERE NOT gym_card_save_checks.stopped`;
}

/** The press got its answer and its card is about to be kept, in the caller's transaction under the gym's lock: its check
 *  goes. "stopped" when the card it made was already told to stop, so it is not kept. */
export async function takeSaveCheck(tx: TransactionSql, gymId: string, requestKey: string): Promise<"clear" | "stopped"> {
  const [row] = await tx<{ id: string; stopped: boolean }[]>`
    SELECT id, stopped FROM gym_card_save_checks WHERE gym_id = ${gymId} AND request_key = ${requestKey} FOR UPDATE`;
  if (row === undefined) return "clear";
  if (row.stopped) return "stopped";
  await tx`DELETE FROM gym_card_save_checks WHERE gym_id = ${gymId} AND id = ${row.id}`;
  return "clear";
}

export interface DueSaveCheck {
  id: string;
  gymId: string;
  accountId: string;
  requestKey: string;
  tries: number;
}

/** Take checks that are due and hold each for `leaseMs`, so a second run at once leaves them alone. */
export async function claimDueSaveChecks(
  sql: Sql,
  environment: SquareEnvironment,
  now: Date,
  leaseMs: number,
  limit: number,
  gymIds: readonly string[] | null,
): Promise<DueSaveCheck[]> {
  const rows = await sql<{ id: string; gym_id: string; account_id: string; request_key: string; tries: number }[]>`
    WITH due AS (
      SELECT id FROM gym_card_save_checks
      WHERE environment = ${environment} AND looked_at IS NULL AND not_before <= ${now}
        AND (${gymIds === null}::boolean OR gym_id = ANY(${[...(gymIds ?? [])]}::uuid[]))
      ORDER BY not_before
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE gym_card_save_checks k SET not_before = ${new Date(now.getTime() + leaseMs)}
    FROM due WHERE k.id = due.id
    RETURNING k.id, k.gym_id, k.account_id, k.request_key, k.tries`;
  return rows.map((r) => ({ id: r.id, gymId: r.gym_id, accountId: r.account_id, requestKey: r.request_key, tries: r.tries }));
}

/** The check is still waiting, held for the caller's transaction (under the gym's lock): false when the press got its answer
 *  and took it meanwhile, or it was looked into already. */
export async function stillWaiting(tx: TransactionSql, gymId: string, id: string): Promise<boolean> {
  const [row] = await tx<{ id: string }[]>`
    SELECT id FROM gym_card_save_checks WHERE gym_id = ${gymId} AND id = ${id} AND looked_at IS NULL FOR UPDATE`;
  return row !== undefined;
}

/** Of these Square cards, the ones a record holds now, in any gym on that Square account. */
export async function heldCards(sql: SqlOrTx, environment: SquareEnvironment, accountId: string, cardIds: readonly string[]): Promise<Set<string>> {
  if (cardIds.length === 0) return new Set();
  const rows = await sql<{ card_id: string }[]>`
    SELECT card_id FROM gym_member_cards
    WHERE environment = ${environment} AND account_id = ${accountId} AND card_id = ANY(${[...cardIds]}::text[])`;
  return new Set(rows.map((r) => r.card_id));
}

/** Looked into: `stopped` when a card the press made was owed its stop. */
export async function markLooked(sql: SqlOrTx, gymId: string, id: string, stopped: boolean, at: Date): Promise<void> {
  await sql`UPDATE gym_card_save_checks SET looked_at = ${at}, stopped = ${stopped} WHERE gym_id = ${gymId} AND id = ${id}`;
}

export async function deferSaveCheck(sql: SqlOrTx, gymId: string, id: string, notBefore: Date): Promise<void> {
  await sql`UPDATE gym_card_save_checks SET tries = tries + 1, not_before = ${notBefore} WHERE gym_id = ${gymId} AND id = ${id}`;
}

/** Checks looked into before `before` go: the press they were for is long over. */
export async function forgetLookedSaveChecks(sql: Sql, environment: SquareEnvironment, before: Date, gymIds: readonly string[] | null): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM gym_card_save_checks
    WHERE environment = ${environment} AND looked_at < ${before}
      AND (${gymIds === null}::boolean OR gym_id = ANY(${[...(gymIds ?? [])]}::uuid[]))
    RETURNING id`;
  return rows.length;
}
