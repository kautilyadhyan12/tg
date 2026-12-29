// Business websites on the admin page (ROADMAP Stage 2 item 29, Q6): found by their address or name, taken down and put
// back. Only a business that has saved its website is listed: taking down one never saved would make it look set up.
import type { Sql } from "postgres";

type SqlOrTx = Sql;

export interface WebsiteRow {
  gym_id: string;
  name: string;
  city: string | null;
  slug: string;
  timezone: string;
  shown: boolean;
  open: boolean;
  live_plan: boolean;
  taken_down_at: Date | null;
}

const COLUMNS = (sql: SqlOrTx) => sql`
  g.id AS gym_id, g.name, g.city, g.slug, g.timezone, p.shown, g.status = 'active' AS open, p.taken_down_at,
  EXISTS (
    SELECT 1 FROM subscriptions s
    WHERE s.owner_type = 'gym' AND s.owner_id = g.id AND s.status IN ('trialing','active','past_due')) AS live_plan`;

/** The business whose website's address is \`slug\` first, then those whose name holds \`pattern\` (a LIKE pattern, its own
 *  signs escaped), by name; at most \`limit\`. */
export async function findWebsites(sql: SqlOrTx, slug: string | null, pattern: string, limit: number): Promise<WebsiteRow[]> {
  return await sql<WebsiteRow[]>`
    SELECT ${COLUMNS(sql)}
    FROM gyms g
    JOIN gym_pages p ON p.gym_id = g.id
    WHERE g.slug = ${slug ?? ""} OR g.name ILIKE ${pattern} ESCAPE '\\'
    ORDER BY (g.slug = ${slug ?? ""}) DESC, lower(g.name), g.id
    LIMIT ${limit}`;
}

/** Every saved website, the one changed most recently first, at most `limit`. */
export async function recentWebsites(sql: SqlOrTx, limit: number): Promise<WebsiteRow[]> {
  return await sql<WebsiteRow[]>`
    SELECT ${COLUMNS(sql)}
    FROM gyms g
    JOIN gym_pages p ON p.gym_id = g.id
    ORDER BY p.updated_at DESC, g.id
    LIMIT ${limit}`;
}

export interface ReportRow extends WebsiteRow {
  report_id: string;
  reason: string;
  details: string;
  reported_at: Date;
}

/** Reports not yet marked done, the newest first, each with its business's website; at most `limit`. */
export async function openReports(sql: SqlOrTx, limit: number): Promise<ReportRow[]> {
  return await sql<ReportRow[]>`
    SELECT r.id AS report_id, r.reason, r.details, r.created_at AS reported_at, ${COLUMNS(sql)}
    FROM website_reports r
    JOIN gyms g ON g.id = r.gym_id
    JOIN gym_pages p ON p.gym_id = g.id
    WHERE r.handled_at IS NULL
    ORDER BY r.created_at DESC, r.id
    LIMIT ${limit}`;
}

/** Marks a report done, with its note for the admin's own list of changes (14c); false where it was done already or is not
 *  there. The note names the business as its target only, never in `gym_id`: the business's own log must not show that
 *  somebody reported its website. */
export async function markReportDone(sql: SqlOrTx, reportId: string, adminId: string): Promise<boolean> {
  const rows = await sql<{ one: number }[]>`
    WITH done AS (
      UPDATE website_reports SET handled_at = now() WHERE id = ${reportId} AND handled_at IS NULL RETURNING gym_id
    )
    INSERT INTO audit_log (actor_user_id, action, target_type, target_id)
    SELECT ${adminId}, 'admin.website_report_done', 'gym', done.gym_id::text FROM done
    RETURNING 1 AS one`;
  return rows.length > 0;
}

export async function websiteOf(sql: SqlOrTx, gymId: string): Promise<WebsiteRow | null> {
  const rows = await sql<WebsiteRow[]>`
    SELECT ${COLUMNS(sql)}
    FROM gyms g
    JOIN gym_pages p ON p.gym_id = g.id
    WHERE g.id = ${gymId}`;
  return rows[0] ?? null;
}

/** Takes the website down at \`at\`, with its note in the business's own log, in one step: of two presses at once only one
 *  takes it down, and only that one is told to email. False where it was down already or has never been saved. */
export async function takeDown(sql: SqlOrTx, gymId: string, adminId: string, at: Date): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const rows = await tx<{ gym_id: string }[]>`
      UPDATE gym_pages SET taken_down_at = ${at}
      WHERE gym_id = ${gymId} AND taken_down_at IS NULL
      RETURNING gym_id`;
    if (rows.length === 0) return false;
    await tx`
      INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
      VALUES (${adminId}, ${gymId}, 'org.page_taken_down', 'gym', ${gymId}, '{}'::jsonb)`;
    return true;
  });
}

/** Puts the website back: shown again wherever the business has it published. False where it was not taken down. */
export async function putBack(sql: SqlOrTx, gymId: string, adminId: string): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const rows = await tx<{ gym_id: string }[]>`
      UPDATE gym_pages SET taken_down_at = NULL
      WHERE gym_id = ${gymId} AND taken_down_at IS NOT NULL
      RETURNING gym_id`;
    if (rows.length === 0) return false;
    await tx`
      INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
      VALUES (${adminId}, ${gymId}, 'org.page_put_back', 'gym', ${gymId}, '{}'::jsonb)`;
    return true;
  });
}
