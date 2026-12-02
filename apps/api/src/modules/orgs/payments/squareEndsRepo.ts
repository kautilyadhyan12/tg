// EVERY ENDING OF A SQUARE PAYMENT IS SAID ON ITS BILL (M5 of the money bugs). A bill's card charges are read by
// `chargesOfBills`; this file reads the rest a bill or fee must say while it is owed: a payment on the Terminal Square took
// and the bill could not take, or Square never answered; the same, and a card charge, for a period that has no bill yet; and,
// for Overview's Payments to review, which of the gym's bills and periods have any of these, so that the list asks the same
// functions the person's page asks. Every statement names the gym.
import { cardDeclineReasonOf, type CardDeclined, type CardRefused, type CardUnchecked, type PaymentNotRecorded, type TerminalUnchecked } from "@app/shared";
import type { Sql, TransactionSql } from "postgres";

type SqlOrTx = Sql | TransactionSql;

/** What a period with no bill yet says, as a bill would say it: money taken and not recorded; how its newest card charge
 *  ended where it took nothing (at most one of declined, refused and never answered); its newest Terminal payment never
 *  answered. */
export interface PeriodEnds {
  notRecorded: PaymentNotRecorded | null;
  cardDeclined: CardDeclined | null;
  cardRefused: CardRefused | null;
  cardUnchecked: CardUnchecked | null;
  terminalUnchecked: TerminalUnchecked | null;
}

export const periodKey = (membershipId: string, periodIndex: number): string => `${membershipId}:${String(periodIndex)}`;

/** The newer of two, by the day each was taken; the card's where both are of one day. */
export function newerOf(a: PaymentNotRecorded | null, b: PaymentNotRecorded | null): PaymentNotRecorded | null {
  if (a === null) return b;
  if (b === null) return a;
  return b.on > a.on ? b : a;
}

/** Each bill's and fee's payments on the Terminal that ended with money Square took and the bill could not take, and that
 *  Square never answered: the newest of each. A period's bill is matched by its period, as a Terminal payment for a period
 *  keeps no bill. */
export async function terminalEndsOfBills(
  sql: SqlOrTx,
  gymId: string,
  billIds: readonly string[],
): Promise<{ notRecorded: Map<string, PaymentNotRecorded>; unchecked: Map<string, TerminalUnchecked> }> {
  const notRecorded = new Map<string, PaymentNotRecorded>();
  const unchecked = new Map<string, TerminalUnchecked>();
  if (billIds.length === 0) return { notRecorded, unchecked };
  const rows = await sql<{ bill_id: string; outcome: string; on: string }[]>`
    SELECT b.id AS bill_id, t.outcome, (t.started_at AT TIME ZONE g.timezone)::date::text AS on
    FROM gym_member_bills b
    JOIN gyms g ON g.id = b.gym_id
    JOIN gym_terminal_payments t
      ON t.gym_id = b.gym_id AND t.held_membership_id = b.held_membership_id
     AND ((b.fee IS NOT NULL AND t.fee_bill_id = b.id) OR (b.fee IS NULL AND t.fee_bill_id IS NULL AND t.period_index = b.period_index))
    WHERE b.gym_id = ${gymId} AND b.id = ANY(${[...billIds]}::uuid[]) AND t.outcome IN ('not_recorded', 'gone')
    ORDER BY t.started_at, t.id`;
  for (const r of rows) {
    if (r.outcome === "not_recorded") notRecorded.set(r.bill_id, { via: "terminal", card: null, on: r.on });
    else unchecked.set(r.bill_id, { on: r.on });
  }
  return { notRecorded, unchecked };
}

/** For periods with no bill yet (a charge or a Terminal payment made before its bill was open, which keeps no bill): money
 *  Square took that could not be recorded, the newest charge to a card on file where it was declined, refused or never
 *  answered, and the newest Terminal payment Square never answered. Keyed by `periodKey`; a period with none is left out. */
export async function periodEndsOf(sql: SqlOrTx, gymId: string, periods: readonly { membershipId: string; periodIndex: number }[]): Promise<Map<string, PeriodEnds>> {
  const out = new Map<string, PeriodEnds>();
  if (periods.length === 0) return out;
  const ms = periods.map((p) => p.membershipId);
  const ps = periods.map((p) => p.periodIndex);
  const rows = await sql<{ m: string; p: number; via: "card" | "terminal"; outcome: string | null; code: string | null; brand: string | null; last4: string | null; on: string }[]>`
    WITH k AS (SELECT * FROM unnest(${ms}::uuid[], ${ps}::int[]) AS k(m, p))
    SELECT k.m, k.p, 'card' AS via, c.outcome, c.decline_code AS code, c.brand, c.last4, (c.started_at AT TIME ZONE g.timezone)::date::text AS on, c.started_at AS at, c.id
    FROM k
    JOIN gym_card_charges c ON c.gym_id = ${gymId} AND c.bill_id IS NULL AND c.held_membership_id = k.m AND c.period_index = k.p
    JOIN gyms g ON g.id = c.gym_id
    UNION ALL
    SELECT k.m, k.p, 'terminal' AS via, t.outcome, NULL, NULL, NULL, (t.started_at AT TIME ZONE g.timezone)::date::text, t.started_at, t.id
    FROM k
    JOIN gym_terminal_payments t
      ON t.gym_id = ${gymId} AND t.held_membership_id = k.m AND t.fee_bill_id IS NULL AND t.period_index = k.p AND t.outcome IN ('not_recorded', 'gone')
    JOIN gyms g ON g.id = t.gym_id
    ORDER BY at, id`;
  const of = (key: string): PeriodEnds => {
    const found = out.get(key) ?? { notRecorded: null, cardDeclined: null, cardRefused: null, cardUnchecked: null, terminalUnchecked: null };
    out.set(key, found);
    return found;
  };
  for (const r of rows) {
    const ends = of(periodKey(r.m, r.p));
    const card = r.brand === null || r.last4 === null ? null : { brand: r.brand, last4: r.last4 };
    if (r.outcome === "not_recorded") ends.notRecorded = { via: r.via, card: r.via === "card" ? card : null, on: r.on };
    if (r.via === "terminal") {
      if (r.outcome === "gone") ends.terminalUnchecked = { on: r.on };
    } else {
      // A card's is its newest charge, as a bill's is.
      ends.cardUnchecked = r.outcome === "gone" && card !== null ? { ...card, on: r.on } : null;
      ends.cardRefused = r.outcome === "refused" && card !== null ? { ...card, on: r.on } : null;
      ends.cardDeclined = r.outcome === "declined" && card !== null ? { ...card, on: r.on, reason: cardDeclineReasonOf(r.code ?? ""), next: null, stop: null, notice: null } : null;
    }
  }
  for (const [key, ends] of out) {
    if (ends.notRecorded === null && ends.cardDeclined === null && ends.cardRefused === null && ends.cardUnchecked === null && ends.terminalUnchecked === null) out.delete(key);
  }
  return out;
}

/** Overview's Payments to review: the gym's bills and fees still owed, and its periods with no bill yet, that a card charge or
 *  a Terminal payment ended with money taken and not recorded, or with no answer from Square. Each is a candidate: whether it
 *  is said is decided by the functions the person's page uses. `at`: when the newest of them ended. */
export async function squareEndedOfGym(
  sql: SqlOrTx,
  gymId: string,
): Promise<{ bills: { billId: string; membershipId: string; fee: string | null; at: Date }[]; periods: { membershipId: string; periodIndex: number; at: Date }[] }> {
  const rows = await sql<{ m: string; p: number | null; bill_id: string | null; fee: string | null; at: Date }[]>`
    WITH ended AS (
      SELECT c.held_membership_id AS m, c.period_index AS p, CASE WHEN c.period_index IS NULL THEN c.bill_id END AS fee_id, c.finished_at AS at
      FROM gym_card_charges c
      WHERE c.gym_id = ${gymId} AND c.outcome IN ('not_recorded', 'gone')
      UNION ALL
      SELECT t.held_membership_id, t.period_index, t.fee_bill_id, t.finished_at
      FROM gym_terminal_payments t
      WHERE t.gym_id = ${gymId} AND t.held_membership_id IS NOT NULL AND t.outcome IN ('not_recorded', 'gone')
    )
    SELECT e.m, e.p, b.id AS bill_id, b.fee, max(e.at) AS at
    FROM ended e
    LEFT JOIN gym_member_bills b
      ON b.gym_id = ${gymId}
     AND ((e.fee_id IS NOT NULL AND b.id = e.fee_id) OR (e.fee_id IS NULL AND b.fee IS NULL AND b.held_membership_id = e.m AND b.period_index = e.p))
    WHERE b.id IS NULL OR b.status = 'open'
    GROUP BY e.m, e.p, b.id, b.fee`;
  const bills: { billId: string; membershipId: string; fee: string | null; at: Date }[] = [];
  const periods: { membershipId: string; periodIndex: number; at: Date }[] = [];
  for (const r of rows) {
    if (r.bill_id !== null) bills.push({ billId: r.bill_id, membershipId: r.m, fee: r.fee, at: r.at });
    else if (r.p !== null) periods.push({ membershipId: r.m, periodIndex: r.p, at: r.at });
  }
  return { bills, periods };
}
