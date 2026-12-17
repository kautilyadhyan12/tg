// WHAT BOOKS AN ONLINE CLASS (ROADMAP Stage 5 item 41l-ii; `iphoneSales.ts` is the rule): the class types with an online
// class on a business's timetable, and what each membership type, or each membership a person holds, lets them book.
// Plain reads, every statement by the business's id. A business with no online class, the usual one, costs one statement.
import type { Sql, TransactionSql } from "postgres";
import { z } from "zod";
import { booksAnOnlineClass, membershipAccessSchema, type ClassCover, type OnlineClassType } from "@app/shared";
import { renewing } from "../payments/cardExpiryRepo.js";

type SqlOrTx = Sql | TransactionSql;

/** A class lasts at most this long (`gym_class_sessions_minutes_check`): one that started earlier has ended. */
const LONGEST_CLASS_MINUTES = 600;

const onlineTypeSchema = z.object({ id: z.uuid(), open_gym: z.boolean() });

/** The business's class types with an online class on its timetable: a class not cancelled that has not ended, or a time
 *  slot not stopped whose last day is not past (it makes online classes as the timetable fills). `today` is the business's
 *  own day. */
export async function onlineClassTypes(sql: SqlOrTx, gymId: string, now: Date, today: string): Promise<OnlineClassType[]> {
  const rows = await sql`
    SELECT ct.id, ct.open_gym FROM gym_class_types ct
    WHERE ct.gym_id = ${gymId}
      AND (
        EXISTS (
          SELECT 1 FROM gym_class_sessions s
          WHERE s.gym_id = ct.gym_id AND s.class_type_id = ct.id AND s.online AND s.status = 'scheduled'
            AND s.starts_at > ${now}::timestamptz - make_interval(mins => ${LONGEST_CLASS_MINUTES})
            AND s.starts_at + make_interval(mins => s.minutes) > ${now})
        OR EXISTS (
          SELECT 1 FROM gym_class_schedules sc
          WHERE sc.gym_id = ct.gym_id AND sc.class_type_id = ct.id AND sc.online AND sc.ended_at IS NULL
            AND (sc.ends_on IS NULL OR sc.ends_on >= ${today}::date))
      )`;
  return rows.map((raw) => {
    const r = onlineTypeSchema.parse(raw);
    return { id: r.id, openGym: r.open_gym };
  });
}

const coverSchema = z.object({ id: z.uuid(), access: membershipAccessSchema, covers_all_classes: z.boolean(), class_type_ids: z.array(z.uuid()) });

const coverOf = (raw: unknown): { id: string; cover: ClassCover } => {
  const r = coverSchema.parse(raw);
  return { id: r.id, cover: { access: r.access, coversAllClasses: r.covers_all_classes, classTypeIds: r.class_type_ids } };
};

/** Of these membership types of the business, the ones that can book an online class on its timetable now. */
export async function typesBookingOnline(sql: SqlOrTx, gymId: string, typeIds: readonly string[], now: Date, today: string): Promise<Set<string>> {
  if (typeIds.length === 0) return new Set();
  const online = await onlineClassTypes(sql, gymId, now, today);
  if (online.length === 0) return new Set();
  const rows = await sql`
    SELECT t.id, t.access, t.covers_all_classes,
           COALESCE(array_agg(c.class_type_id) FILTER (WHERE c.class_type_id IS NOT NULL), '{}'::uuid[]) AS class_type_ids
    FROM gym_membership_types t
    LEFT JOIN gym_membership_type_classes c ON c.gym_id = t.gym_id AND c.membership_type_id = t.id
    WHERE t.gym_id = ${gymId} AND t.id = ANY(${[...typeIds]}::uuid[])
    GROUP BY t.id`;
  return new Set(rows.map(coverOf).flatMap((t) => (booksAnOnlineClass(t.cover, online) ? [t.id] : [])));
}

/** A held membership (alias `h`) with a bill still open, whatever became of the membership since: one that has ended is
 *  still owed for (`overdueOwed`), and staff can still charge a saved card for it. A fee is no such bill: it buys nothing. */
const billOpen = (sql: SqlOrTx) => sql`
      EXISTS (
        SELECT 1 FROM gym_member_bills b
        WHERE b.gym_id = h.gym_id AND b.held_membership_id = h.id AND b.status = 'open' AND b.fee IS NULL)`;

/** Would a card saved for these records pay for a membership that can book an online class on the business's timetable now:
 *  one that renews, as the app's own charges and reminders read it (`renewing`), or one with a bill still open? A pack paid
 *  in full is neither, so it keeps no card out. */
export async function cardPaysForOnline(sql: SqlOrTx, gymId: string, entryIds: readonly string[], now: Date, today: string): Promise<boolean> {
  if (entryIds.length === 0) return false;
  const rows = await sql<{ id: string }[]>`
    SELECT h.id FROM gym_held_memberships h
    WHERE h.gym_id = ${gymId} AND h.entry_id = ANY(${[...entryIds]}::uuid[]) AND ((${renewing(sql, now)}) OR ${billOpen(sql)})`;
  return (await heldBookingOnline(sql, gymId, rows.map((r) => r.id), now, today)).size > 0;
}

/** Does this record still owe for a membership that can book an online class on the business's timetable now? */
export async function owesForOnline(sql: SqlOrTx, gymId: string, entryId: string, now: Date, today: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    SELECT h.id FROM gym_held_memberships h
    WHERE h.gym_id = ${gymId} AND h.entry_id = ${entryId} AND ${billOpen(sql)}`;
  return (await heldBookingOnline(sql, gymId, rows.map((r) => r.id), now, today)).size > 0;
}

/** Of these memberships people hold at the business, the ones whose type can book an online class on its timetable now. */
export async function heldBookingOnline(sql: SqlOrTx, gymId: string, heldIds: readonly string[], now: Date, today: string): Promise<Set<string>> {
  if (heldIds.length === 0) return new Set();
  const online = await onlineClassTypes(sql, gymId, now, today);
  if (online.length === 0) return new Set();
  const rows = await sql`
    SELECT h.id, t.access, t.covers_all_classes,
           COALESCE(array_agg(c.class_type_id) FILTER (WHERE c.class_type_id IS NOT NULL), '{}'::uuid[]) AS class_type_ids
    FROM gym_held_memberships h
    JOIN gym_membership_types t ON t.gym_id = h.gym_id AND t.id = h.membership_type_id
    LEFT JOIN gym_membership_type_classes c ON c.gym_id = t.gym_id AND c.membership_type_id = t.id
    WHERE h.gym_id = ${gymId} AND h.id = ANY(${[...heldIds]}::uuid[])
    GROUP BY h.id, t.id`;
  return new Set(rows.map(coverOf).flatMap((h) => (booksAnOnlineClass(h.cover, online) ? [h.id] : [])));
}
