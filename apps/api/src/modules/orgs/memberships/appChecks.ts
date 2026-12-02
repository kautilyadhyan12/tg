// PAYMENTS TO REVIEW, ON OVERVIEW (ROADMAP 18k-vi; Kd, rulings/2026-11-12-20g.md; M5). THE WORST THING is a member whose
// money Square took left off the list, so nobody gives them what they paid for, or staff take it a second time. So a row is
// what the person's page says, by the page's own rules: each bill's newest page in the app that ended needing a check, while
// that bill's period is the one a payment is taken for now (`owedPeriodOf`); a fee's newest, while the fee is open; a
// purchase, until it is marked as resolved; and (M5) a bill or fee still owed that a card charge or a Terminal payment left
// with money taken and not recorded, or with no answer from Square, read by the functions the bill's own lines are read by
// (`chargesOfBills`, `terminalEndsOfBills`, `periodEndsOf`). The whole gym is read at once, never one page a person.
import {
  APP_PAYMENT_CHECKS_PEOPLE,
  APP_PAYMENT_CHECKS_ROWS,
  appPaymentChecksResponseSchema,
  memberFeeKindSchema,
  type AppPaymentCheckRow,
  type AppPaymentChecksResponse,
  type CardUnchecked,
  type PaymentNotRecorded,
  type TerminalUnchecked,
} from "@app/shared";
import { dayInTz } from "../../gamification/streak.js";
import { checksOfGym } from "../payments/appPaymentsRepo.js";
import { purchaseChecksOfGym } from "../payments/appPurchasesRepo.js";
import { chargesOfBills } from "../payments/cardChargesRepo.js";
import { newerOf, periodEndsOf, periodKey, squareEndedOfGym, terminalEndsOfBills } from "../payments/squareEndsRepo.js";
import { OrgsError, requirePrivilege } from "../service.js";
import { holdersOf, peopleOf } from "./appChecksRepo.js";
import { billsFor } from "./billsSql.js";
import { heldRowsOf } from "./heldRepo.js";
import { owedPeriodOf, owedTargetOf, type HeldDeps } from "./heldService.js";

const BILLING = "billing.members";
const MEMBERS = "members.confirm";
const NO_MEMBERS = "App payments to review are resolved on the member's page, which needs \"Keep the member list and invite\". Ask the owner to turn it on for you.";

type Row = Omit<AppPaymentCheckRow, "name" | "past"> & { finishedAt: string };

/** What a bill, a fee or a period with no bill yet says of a card charge or a Terminal payment, as a row: money taken and not
 *  recorded first, then no answer from Square; null where it says neither. */
export function squareCheckOf(
  notRecorded: PaymentNotRecorded | null,
  cardUnchecked: CardUnchecked | null,
  terminalUnchecked: TerminalUnchecked | null,
): Pick<AppPaymentCheckRow, "why" | "via" | "card" | "on"> | null {
  if (notRecorded !== null) return { why: "taken", via: notRecorded.via, card: notRecorded.card, on: notRecorded.on };
  if (cardUnchecked !== null && (terminalUnchecked === null || cardUnchecked.on >= terminalUnchecked.on))
    return { why: "unknown", via: "card", card: { brand: cardUnchecked.brand, last4: cardUnchecked.last4 }, on: cardUnchecked.on };
  if (terminalUnchecked !== null) return { why: "unknown", via: "terminal", card: null, on: terminalUnchecked.on };
  return null;
}

/** The rows the card is sent: the newest first, by when each page ended (round one, L2); the newest \`people\` people's, and no
 *  more than \`maxRows\` in all (round one, L3). \`more\`: some were left out. */
export function keepNewest<R extends { entryId: string; finishedAt: string; id: string }>(rows: readonly R[], people: number, maxRows: number): { rows: R[]; more: boolean } {
  const sorted = [...rows].sort((a, b) => (a.finishedAt === b.finishedAt ? (a.id < b.id ? -1 : 1) : a.finishedAt < b.finishedAt ? 1 : -1));
  const order = [...new Set(sorted.map((r) => r.entryId))];
  const kept = new Set(order.slice(0, people));
  const inKept = sorted.filter((r) => kept.has(r.entryId));
  return { rows: inKept.slice(0, maxRows), more: order.length > people || inKept.length > maxRows };
}

export async function readAppPaymentChecks(deps: HeldDeps, userId: string, gymId: string): Promise<AppPaymentChecksResponse> {
  const { org, privileges } = await requirePrivilege(deps, gymId, userId, BILLING);
  if (!privileges.includes(MEMBERS)) throw new OrgsError(403, "forbidden", NO_MEMBERS);
  const today = dayInTz(deps.now(), org.timezone);
  const [checks, purchases, ended] = await Promise.all([checksOfGym(deps.sql, gymId), purchaseChecksOfGym(deps.sql, gymId), squareEndedOfGym(deps.sql, gymId)]);
  const endedBills = ended.bills.map((b) => b.billId);
  const [cardEnds, terminalEnds, periodEnds] = await Promise.all([
    chargesOfBills(deps.sql, gymId, endedBills, [], deps.now()),
    terminalEndsOfBills(deps.sql, gymId, endedBills),
    periodEndsOf(deps.sql, gymId, ended.periods),
  ]);
  const membershipIds = [...new Set([...checks.bills, ...checks.fees, ...ended.bills, ...ended.periods].map((c) => c.membershipId))];
  const billChecked = [...new Set([...checks.bills, ...ended.periods].map((c) => c.membershipId))];
  const [held, bills, holders] = await Promise.all([heldRowsOf(deps.sql, gymId, membershipIds), billsFor(deps.sql, gymId, billChecked), holdersOf(deps.sql, gymId, membershipIds)]);
  const people = await peopleOf(deps.sql, gymId, [...new Set([...holders.values(), ...purchases.map((p) => p.entryId)])]);
  const billsOf = new Map<string, typeof bills>();
  for (const b of bills) billsOf.set(b.membershipId, [...(billsOf.get(b.membershipId) ?? []), b]);

  const rows: Row[] = [];
  for (const c of checks.bills) {
    const row = held.get(c.membershipId);
    const entryId = holders.get(c.membershipId);
    const person = entryId === undefined ? undefined : people.get(entryId);
    if (row === undefined || entryId === undefined || person === undefined) continue;
    if (owedPeriodOf(row, billsOf.get(row.id) ?? [], today, person.past) !== c.periodIndex) continue;
    rows.push({ id: `bill:${row.id}`, entryId, kind: "bill", typeName: row.typeName, fee: null, why: c.why, via: "app", card: null, amountMinor: c.amountMinor, currency: row.currency, on: c.on, payerName: c.payerName, dueOn: null, finishedAt: c.finishedAt });
  }
  for (const c of checks.fees) {
    const row = held.get(c.membershipId);
    const entryId = holders.get(c.membershipId);
    if (row === undefined || entryId === undefined || !people.has(entryId)) continue;
    rows.push({ id: `fee:${c.feeId}`, entryId, kind: "fee", typeName: row.typeName, fee: c.fee, why: c.why, via: "app", card: null, amountMinor: c.amountMinor, currency: row.currency, on: c.on, payerName: c.payerName, dueOn: null, finishedAt: c.finishedAt });
  }
  for (const c of ended.bills) {
    const row = held.get(c.membershipId);
    const entryId = holders.get(c.membershipId);
    if (row === undefined || entryId === undefined || !people.has(entryId)) continue;
    const said = squareCheckOf(
      newerOf(cardEnds.notRecorded.get(c.billId) ?? null, terminalEnds.notRecorded.get(c.billId) ?? null),
      cardEnds.unchecked.get(c.billId) ?? null,
      terminalEnds.unchecked.get(c.billId) ?? null,
    );
    if (said === null) continue;
    const fee = c.fee === null ? null : memberFeeKindSchema.safeParse(c.fee);
    if (fee !== null && !fee.success) continue;
    const kind = fee === null ? "bill" : "fee";
    rows.push({ id: `square:${c.billId}`, entryId, kind, typeName: row.typeName, fee: fee?.data ?? null, ...said, amountMinor: null, currency: row.currency, payerName: null, dueOn: null, finishedAt: c.at.toISOString() });
  }
  // A period with no bill yet, while it is the one a payment is taken for now, as the person's page says it with `pay`.
  for (const c of ended.periods) {
    const row = held.get(c.membershipId);
    const entryId = holders.get(c.membershipId);
    const person = entryId === undefined ? undefined : people.get(entryId);
    if (row === undefined || entryId === undefined || person === undefined) continue;
    const mine = billsOf.get(row.id) ?? [];
    const owed = owedTargetOf(row, mine, today, person.past);
    if (mine.some((b) => b.periodIndex === c.periodIndex) || owed?.periodIndex !== c.periodIndex) continue;
    const ends = periodEnds.get(periodKey(c.membershipId, c.periodIndex));
    const said = ends === undefined ? null : squareCheckOf(ends.notRecorded, ends.cardUnchecked, ends.terminalUnchecked);
    if (said === null) continue;
    rows.push({
      id: `square:${periodKey(c.membershipId, c.periodIndex)}`,
      entryId,
      kind: "bill",
      typeName: row.typeName,
      fee: null,
      ...said,
      amountMinor: null,
      currency: row.currency,
      payerName: null,
      dueOn: owed.dueOn,
      finishedAt: c.at.toISOString(),
    });
  }
  for (const c of purchases) {
    if (!people.has(c.entryId)) continue;
    rows.push({ id: `purchase:${c.id}`, entryId: c.entryId, kind: "purchase", typeName: c.typeName, fee: null, why: c.why, via: "app", card: null, amountMinor: c.amountMinor, currency: c.currency, on: c.on, payerName: c.payerName, dueOn: null, finishedAt: c.finishedAt });
  }

  const kept = keepNewest(rows, APP_PAYMENT_CHECKS_PEOPLE, APP_PAYMENT_CHECKS_ROWS);
  return appPaymentChecksResponseSchema.parse({
    rows: kept.rows.flatMap((r) => {
      const person = people.get(r.entryId);
      if (person === undefined) return [];
      const { id, entryId, kind, typeName, fee, why, via, card, amountMinor, currency, on, payerName, dueOn } = r;
      return [{ id, entryId, name: person.name, past: person.past, kind, typeName, fee, why, via, card, amountMinor, currency, on, payerName, dueOn }];
    }),
    more: kept.more,
  });
}
