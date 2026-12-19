// WHAT A GYM SELLS IN THE APP: THE READ (ROADMAP 18k-i). The live lines of one gym's price list ticked "Sell in the
// app", with each one's tax rates as they are now. Every read names the gym.
import type { Sql, TransactionSql } from "postgres";
import { z } from "zod";
import {
  MEMBERSHIP_TYPES_MAX,
  contractThenSchema,
  membershipAccessSchema,
  membershipKindSchema,
  membershipLimitPeriodSchema,
  membershipTermUnitSchema,
  type ForSaleIncluded,
  type ForSaleType,
  type HeldTax,
} from "@app/shared";
import { ratesOfJson, typeTaxesSql } from "../memberships/taxesSql.js";

// Parsed, not cast: `kind`, the units and `contract_then` are text columns under a CHECK.
const rowSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  kind: membershipKindSchema,
  price_minor: z.number().int(),
  currency: z.string(),
  term_count: z.number().int().nullable(),
  term_unit: membershipTermUnitSchema.nullable(),
  pack_classes: z.number().int().nullable(),
  pack_days: z.number().int().nullable(),
  joining_fee_minor: z.number().int(),
  contract_periods: z.number().int().nullable(),
  contract_then: contractThenSchema.nullable(),
  notice_days: z.number().int().nullable(),
  leave_fee_minor: z.number().int().nullable(),
  cooling_off_days: z.number().int().nullable(),
  access: membershipAccessSchema,
  bookings_limit: z.number().int().nullable(),
  bookings_period: membershipLimitPeriodSchema.nullable(),
  includes_pt: z.boolean(),
  pt_limit: z.number().int().nullable(),
  pt_period: membershipLimitPeriodSchema.nullable(),
  class_names: z.array(z.string()).nullable(),
  org_type: z.string().nullable(),
  taxes: z.unknown(),
});

const LINE = (sql: Sql | TransactionSql) => sql`
    t.id, t.name, t.description, t.kind, t.price_minor, t.currency, t.term_count, t.term_unit, t.pack_classes, t.pack_days,
    t.joining_fee_minor, t.contract_periods, t.contract_then, t.notice_days, t.leave_fee_minor, t.cooling_off_days,
    t.access, t.bookings_limit, t.bookings_period, t.includes_pt, t.pt_limit, t.pt_period,
    CASE WHEN t.covers_all_classes THEN NULL ELSE ARRAY(
      SELECT ct.name FROM gym_membership_type_classes c
      JOIN gym_class_types ct ON ct.gym_id = c.gym_id AND ct.id = c.class_type_id
      WHERE c.gym_id = t.gym_id AND c.membership_type_id = t.id
      ORDER BY lower(ct.name), ct.id) END AS class_names,
    (SELECT g.org_type FROM gyms g WHERE g.id = t.gym_id) AS org_type,
    ${typeTaxesSql(sql)} AS taxes`;

/** A line sold in the app: the line, its tax rates, and what it gives with the kind of place (20g). */
export interface SoldLine {
  type: ForSaleType;
  taxes: HeldTax[];
  included: { lines: ForSaleIncluded; orgType: string | null };
}

/** The gym's live lines sold in the app, by name, each with its rates in its own order. At most the price list's cap. */
export async function soldInApp(sql: Sql, gymId: string): Promise<SoldLine[]> {
  const rows = await sql`
    SELECT ${LINE(sql)}
    FROM gym_membership_types t
    WHERE t.gym_id = ${gymId} AND t.sold_in_app AND t.archived_at IS NULL
    ORDER BY lower(t.name), t.id
    LIMIT ${MEMBERSHIP_TYPES_MAX}`;
  return rows.map(lineOf);
}

/** One live line sold in the app, as the list reads it, for buying it (18k-iii-a); null where it is not one. */
export async function soldInAppLine(sql: Sql | TransactionSql, gymId: string, typeId: string): Promise<SoldLine | null> {
  const [row] = await sql`
    SELECT ${LINE(sql)} FROM gym_membership_types t
    WHERE t.gym_id = ${gymId} AND t.id = ${typeId} AND t.sold_in_app AND t.archived_at IS NULL`;
  return row === undefined ? null : lineOf(row);
}

/** One live line visitors may pay for online on the business's website (Q4: switched on Your website, apart from Sell in the
 *  app), for joining with it; null where it is not one. */
export async function paidOnWebsiteLine(sql: Sql | TransactionSql, gymId: string, typeId: string): Promise<SoldLine | null> {
  const [row] = await sql`
    SELECT ${LINE(sql)} FROM gym_membership_types t
    WHERE t.gym_id = ${gymId} AND t.id = ${typeId} AND t.paid_on_website AND t.archived_at IS NULL`;
  return row === undefined ? null : lineOf(row);
}

function lineOf(raw: unknown): SoldLine {
  const r = rowSchema.parse(raw);
    return {
      type: {
        id: r.id,
        name: r.name,
        description: r.description,
        kind: r.kind,
        priceMinor: r.price_minor,
        currency: r.currency,
        termCount: r.term_count,
        termUnit: r.term_unit,
        packClasses: r.pack_classes,
        packDays: r.pack_days,
        joiningFeeMinor: r.joining_fee_minor,
        contractPeriods: r.contract_periods,
        contractThen: r.contract_then,
        noticeDays: r.notice_days,
        leaveFeeMinor: r.leave_fee_minor,
        coolingOffDays: r.cooling_off_days,
      },
      taxes: ratesOfJson(r.taxes),
      included: {
        lines: {
          access: r.access,
          bookingsLimit: r.bookings_limit,
          bookingsPeriod: r.bookings_period,
          classNames: r.class_names,
          includesPt: r.includes_pt,
          ptLimit: r.pt_limit,
          ptPeriod: r.pt_period,
        },
        orgType: r.org_type,
      },
    };
}

// ── THE BUSINESS'S OWN PAGE (Q1) ──

/** The gym's live lines its own page shows, by name as the phone's list orders them. At most the price list's cap. */
export async function shownOnPage(sql: Sql, gymId: string): Promise<SoldLine[]> {
  const rows = await sql`
    SELECT ${LINE(sql)}
    FROM gym_membership_types t
    WHERE t.gym_id = ${gymId} AND t.shown_on_page AND t.archived_at IS NULL
    ORDER BY lower(t.name), t.id
    LIMIT ${MEMBERSHIP_TYPES_MAX}`;
  return rows.map(lineOf);
}

/** Every live line of the price list, with whether the page shows it, for Your page's ticks. */
export async function priceListForPage(sql: Sql | TransactionSql, gymId: string): Promise<(SoldLine & { shown: boolean; payOnline: boolean })[]> {
  const rows = await sql`
    SELECT ${LINE(sql)}, t.shown_on_page, t.paid_on_website
    FROM gym_membership_types t
    WHERE t.gym_id = ${gymId} AND t.archived_at IS NULL
    ORDER BY lower(t.name), t.id
    LIMIT ${MEMBERSHIP_TYPES_MAX}`;
  return rows.map((row) => {
    const flags = z.object({ shown_on_page: z.boolean(), paid_on_website: z.boolean() }).parse(row);
    return { ...lineOf(row), shown: flags.shown_on_page, payOnline: flags.paid_on_website };
  });
}

/** One line the page shows, for a Join sent from it: its kind and name; null where the page does not show it now. */
export async function shownOnPageLine(sql: Sql | TransactionSql, gymId: string, typeId: string): Promise<{ kind: string; name: string } | null> {
  const [row] = await sql<{ kind: string; name: string }[]>`
    SELECT t.kind, t.name FROM gym_membership_types t
    WHERE t.gym_id = ${gymId} AND t.id = ${typeId} AND t.shown_on_page AND t.archived_at IS NULL
      -- Only while the business's website is live and shows its Memberships (Q3), and KWAZO has not taken it down (Q6).
      AND EXISTS (SELECT 1 FROM gym_pages p WHERE p.gym_id = t.gym_id AND p.shown AND p.taken_down_at IS NULL AND 'memberships' = ANY (p.parts))`;
  return row ?? null;
}
