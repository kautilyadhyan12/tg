// PAYMENTS TO REVIEW, ON OVERVIEW (ROADMAP 18k-vi; Kd, rulings/2026-11-12-20g.md; M5): every payment Square may have taken
// that is on no bill or gave nothing, as the person's page says it, with a button to them: in the app, from the card on file or
// on the Terminal (M5). The rows are the person's page's own: a bill's while that bill is owed, a fee's while it is owed, a
// purchase's until it is marked as resolved.
import { z } from "zod";
import { cardSeenSchema } from "./cardCharges.js";
import { cardName } from "./memberCards.js";
import { MEMBER_FEE_WORDS, memberFeeKindSchema } from "./memberBills.js";

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The people read at most, the newest first: beyond them the card says there are more. */
export const APP_PAYMENT_CHECKS_PEOPLE = 100;
/** Rows sent at most: past them, the newest are sent and the card says there are more. */
export const APP_PAYMENT_CHECKS_ROWS = 2000;
/** Rows drawn at first, and added by each Show more. */
export const APP_PAYMENT_CHECKS_SHOWN = 10;

export const appPaymentCheckRowSchema = z
  .object({
    /** The row's own key: the purchase's id, or the bill's or fee's. */
    id: z.string().min(1).max(80),
    entryId: z.uuid(),
    /** Their name on the gym's list. */
    name: z.string(),
    past: z.boolean(),
    kind: z.enum(["bill", "fee", "purchase"]),
    /** The membership the bill or fee is on, or the line bought. */
    typeName: z.string(),
    fee: memberFeeKindSchema.nullable(),
    why: z.enum(["taken", "unknown"]),
    /** How it was paid (M5): in the app, from the card on file, or on the Terminal. */
    via: z.enum(["app", "card", "terminal"]).default("app"),
    /** The card on file charged, for `card`; null otherwise. */
    card: cardSeenSchema.nullable().default(null),
    /** What Square took, where it said; null where it is not known. */
    amountMinor: z.number().int().min(0).max(99_999_999).nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** The gym's day it ended. */
    on: daySchema,
    /** Who paid in the app, by their record's name; null where it is not known. */
    payerName: z.string().nullable(),
    /** A period with no bill yet (M5): the day its payment is due, which the row names in place of a bill; null otherwise. */
    dueOn: daySchema.nullable().default(null),
  })
  .strict();
export type AppPaymentCheckRow = z.infer<typeof appPaymentCheckRowSchema>;

export const appPaymentChecksResponseSchema = z
  .object({
    rows: z.array(appPaymentCheckRowSchema).max(APP_PAYMENT_CHECKS_ROWS),
    /** More people, or more rows, than were sent: the newest are shown. */
    more: z.boolean(),
  })
  .strict();
export type AppPaymentChecksResponse = z.infer<typeof appPaymentChecksResponseSchema>;

export const APP_PAYMENT_CHECKS_WORDS = {
  title: "Payments to review",
  intro: "Square may have charged these members, but the payments weren't applied here. Review each one in your Square Dashboard, then resolve it on the member's page.",
  open: "Review payment",
  more: `Showing the ${String(APP_PAYMENT_CHECKS_PEOPLE)} most recent members. More appear here as you resolve these.`,
  showMore: "Show more",
} as const;

/** "1 payment to review", "3 payments to review"; null for none. */
export function appPaymentChecksHeadline(count: number): string | null {
  if (count <= 0) return null;
  return count === 1 ? "1 payment to review" : `${String(count)} payments to review`;
}

/** What it was for: "Gold Monthly · Membership payment", "Gold Monthly · Late cancel fee", "10-class pack · App purchase". */
export function appPaymentCheckWhat(row: Pick<AppPaymentCheckRow, "kind" | "typeName" | "fee">): string {
  if (row.kind === "purchase") return `${row.typeName} · App purchase`;
  if (row.kind === "fee" && row.fee !== null) return `${row.typeName} · ${MEMBER_FEE_WORDS[row.fee]}`;
  return `${row.typeName} · Membership payment`;
}

/** Where it stands, in one sentence: "Charged $54.99 on 13 November 2026, but not applied to the bill.", "Charged to Visa
 *  ending 1111 on …", "Taken on the Terminal on …", or "Not confirmed by Square on 13 November 2026. The member may have been
 *  charged."; who paid where it was somebody else. `money`: the amount in the gym's words, or null where Square did not say;
 *  `day`: the day it ended, as the member's page writes it. */
export function appPaymentCheckStatus(
  row: Pick<AppPaymentCheckRow, "kind" | "typeName" | "why" | "name" | "payerName"> & Partial<Pick<AppPaymentCheckRow, "via" | "card">>,
  money: string | null,
  day: string,
  /** `dueOn` in words, for a period with no bill yet: "the payment due 2 January 2027" in place of "the bill". */
  due: string | null = null,
  /** What the business calls one of its people. */
  person = "member",
): string {
  const charged =
    row.via === "terminal"
      ? `Taken on the Terminal on ${day}`
      : row.via === "card" && row.card != null
        ? `Charged to ${cardName(row.card)} on ${day}`
        : `Charged${money === null ? "" : ` ${money}`} on ${day}`;
  const status =
    row.why === "unknown"
      ? `Not confirmed by Square on ${day}. The ${person} may have been charged.`
      : row.kind === "purchase"
        ? `${charged}, but ${row.typeName} wasn't added.`
        : `${charged}, but not applied to the ${row.kind === "fee" ? "fee" : due === null ? "bill" : `payment due ${due}`}.`;
  return row.payerName !== null && row.payerName !== row.name ? `${status} Paid by ${row.payerName}.` : status;
}
