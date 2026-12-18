// WHERE A WEBSITE'S VISITORS CAME FROM (ROADMAP Stage 2 item 29, Q4 with Q5; spec Part 3 §16.11; 0286). A visit, and a Join or
// trial sent or a payment page opened to join, adds one to the business's count for that day and source. Nothing about a
// person is kept. The only file that touches `website_visit_days`.
import type { Sql, TransactionSql } from "postgres";
import {
  addDays,
  WEBSITE_VISIT_SOURCES,
  WEBSITE_VISITS_DAYS,
  websiteSourceOf,
  type WebsiteVisitSource,
  type WebsiteVisits,
} from "@app/shared";
import { dayInTz } from "../../gamification/streak.js";
import { requirePrivilege } from "../service.js";

type SqlOrTx = Sql | TransactionSql;
type Limit = () => Promise<boolean>;

/** One more visit to the website at `slug`, from `from` (any word; one not on the list is "other"), on the business's own day.
 *  One statement, so two visits at once both count; a website that is not on, or not there, counts nothing, and answers the
 *  same. */
export async function countVisit(sql: Sql, slug: string, from: unknown, at: Date): Promise<void> {
  const source: WebsiteVisitSource = websiteSourceOf(from);
  await sql`
    INSERT INTO website_visit_days (gym_id, day, source, opened)
    SELECT g.id, (${at}::timestamptz AT TIME ZONE g.timezone)::date, ${source}, 1
    FROM gyms g
    JOIN gym_pages p ON p.gym_id = g.id
    WHERE g.slug = ${slug} AND p.shown AND p.taken_down_at IS NULL AND g.status = 'active'
    ON CONFLICT (gym_id, day, source) DO UPDATE SET opened = website_visit_days.opened + 1`;
}

/** One more asked to join, from `from`, on the business's own day: a Join or trial sent from its website, or a payment page
 *  opened to join. */
export async function countAsked(sql: SqlOrTx, gymId: string, timezone: string, from: unknown, at: Date): Promise<void> {
  const source: WebsiteVisitSource = websiteSourceOf(from);
  await sql`
    INSERT INTO website_visit_days (gym_id, day, source, asked)
    VALUES (${gymId}, (${at}::timestamptz AT TIME ZONE ${timezone})::date, ${source}, 1)
    ON CONFLICT (gym_id, day, source) DO UPDATE SET asked = website_visit_days.asked + 1`;
}

/** One more asked to join on the website at `slug`: a payment page opened to join, counted once for each payment page however
 *  often it is asked for again: the caller counts each payment page once. */
export async function countJoinAsked(sql: Sql, slug: string, from: unknown, at: Date): Promise<void> {
  const source: WebsiteVisitSource = websiteSourceOf(from);
  await sql`
    INSERT INTO website_visit_days (gym_id, day, source, asked)
    SELECT g.id, (${at}::timestamptz AT TIME ZONE g.timezone)::date, ${source}, 1
    FROM gyms g
    WHERE g.slug = ${slug}
    ON CONFLICT (gym_id, day, source) DO UPDATE SET asked = website_visit_days.asked + 1`;
}

/** Your website's visits for the last 30 days, today in the business's own time zone included: one row for each source, a
 *  zero included, for staff who may see its website. */
export async function websiteVisits(
  deps: { sql: Sql; now: () => Date },
  userId: string,
  gymId: string,
  limit: Limit,
): Promise<WebsiteVisits | null> {
  const { org } = await requirePrivilege(deps, gymId, userId, "members.confirm");
  if (!(await limit())) return null;
  const to = dayInTz(deps.now(), org.timezone);
  const from = addDays(to, 1 - WEBSITE_VISITS_DAYS);
  const rows = await deps.sql<{ source: string; opened: number; asked: number }[]>`
    SELECT source, sum(opened)::int AS opened, sum(asked)::int AS asked
    FROM website_visit_days
    WHERE gym_id = ${gymId} AND day BETWEEN ${from}::date AND ${to}::date
    GROUP BY source`;
  return {
    from,
    to,
    rows: WEBSITE_VISIT_SOURCES.map((source) => {
      const row = rows.find((one) => one.source === source);
      return { source, opened: row?.opened ?? 0, asked: row?.asked ?? 0 };
    }),
  };
}
