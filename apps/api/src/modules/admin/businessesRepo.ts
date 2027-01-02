// Businesses and their plans on the admin page (ROADMAP Stage 2 item 14d): the list, its counts, and Kd's change to a free
// trial's last day. What a business is read as here is decided once, in `classified`: the list, its filter and the counts
// all read it.
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import type { AdminBusinessKind } from "@app/shared";
import { GRACE_EXPIRED } from "../billing/repo.js";
import { CANCEL_LEAD_MS } from "../billing/service.js";
import { insertFreeTrial, lockOrgRow, trialPlanFor } from "../orgs/repo.js";
import { lastMomentOf } from "../timeZones/repo.js";
import { likeLiteral } from "./repo.js";

type SqlOrTx = Sql | TransactionSql;

/** Every business with where its plan stands and its plan's facts: `live` is its one live plan, `past` what its ended plans and trials
 *  say (a payment set aside was never its plan: it has neither a trial's end nor a payment). A payment in a provider's test
 *  mode took no money, so it is never "paying" and never "paid". */
const classified = (sql: SqlOrTx): PendingQuery<Row[]> => sql`
  SELECT g.id, g.name, g.city, g.timezone, g.created_at, g.owner_user_id,
         live.id AS live_id, live.status, live.trial_ends_at, live.current_period_end, live.cancel_at_period_end, live.cancel_sent_at, live.handed_over_at,
         past.ended_at, COALESCE(past.paid, false) AS paid, COALESCE(past.owes, false) AS owes,
         g.status <> 'active' AS closed, g.archived_at,
         CASE WHEN live.id IS NOT NULL AND live.provider IN ('none','pilot') THEN 'trial'
              WHEN live.id IS NOT NULL AND live.sandbox THEN 'test'
              WHEN live.id IS NOT NULL THEN 'paying'
              WHEN past.had THEN 'ended'
              ELSE 'none' END AS stands
  FROM gyms g
  LEFT JOIN LATERAL (
    SELECT s.id, s.status, s.provider, s.sandbox, s.trial_ends_at, s.current_period_end, s.cancel_at_period_end, s.cancel_sent_at, s.handed_over_at
    FROM subscriptions s
    WHERE s.owner_type = 'gym' AND s.owner_id = g.id AND s.status IN ('trialing','active','past_due')
    LIMIT 1
  ) live ON true
  LEFT JOIN LATERAL (
    -- Our own free trial ended on its last day, though the nightly run that ends it comes some hours after.
    SELECT count(*) > 0 AS had,
           max(CASE WHEN s.provider IN ('none','pilot') THEN LEAST(s.ended_at, s.trial_ends_at) ELSE COALESCE(s.ended_at, s.trial_ends_at) END) AS ended_at,
           bool_or(s.paid_at IS NOT NULL AND NOT s.sandbox) AS paid, bool_or(s.cancel_reason = ${GRACE_EXPIRED}) AS owes
    FROM subscriptions s
    WHERE live.id IS NULL AND s.owner_type = 'gym' AND s.owner_id = g.id AND (s.trial_ends_at IS NOT NULL OR s.paid_at IS NOT NULL)
  ) past ON true`;

/** The one kind a business of `classified` is counted and filtered as: closed (14b), whatever its plan. */
const kindOf = (sql: SqlOrTx): PendingQuery<Row[]> => sql`CASE WHEN b.closed THEN 'closed' ELSE b.stands END`;

export interface BusinessRow {
  id: string;
  name: string;
  city: string | null;
  /** Null: the owner's account was deleted. */
  owner_id: string | null;
  owner_name: string | null;
  owner_email: string | null;
  created_at: Date;
  /** The sign-up instant in whole microseconds, for the next page's cursor. */
  created_us: string;
  members: number;
  /** Where its plan stands, whether or not the business is closed. */
  stands: Exclude<AdminBusinessKind, "closed">;
  closed: boolean;
  /** The closing (14b), and null while it is open; the reason and note are empty for one closed before they were kept. */
  closed_at: Date | null;
  close_reason: string | null;
  close_note: string | null;
  close_told: boolean;
  /** Opened now, the plan the closing set to end would carry on. */
  carries_on: boolean;
  /** Everybody with the owner role, and how many of them can be emailed. */
  owners: string[];
  owners_emailed: number;
  /** The live plan's, and null without one. Days are the business's own, in its time zone. */
  status: "trialing" | "active" | "past_due" | null;
  trial_day: string | null;
  period_day: string | null;
  cancel_at_period_end: boolean | null;
  ended_day: string | null;
  paid: boolean;
  owes: boolean;
  today: string;
}

/** What a row of `page p` says of its business, for the few picked: only theirs are counted for members and owners. */
const rowFacts = (sql: SqlOrTx, now: Date): PendingQuery<Row[]> => sql`
           p.id, p.name, p.city, p.owner_id, p.owner_name, p.owner_email, p.created_at, p.stands, p.closed, p.status, p.cancel_at_period_end, p.paid, p.owes,
           CASE WHEN p.closed THEN COALESCE(c.closed_at, p.archived_at, p.created_at) END AS closed_at,
           c.reason AS close_reason, c.note AS close_note, c.told_at IS NOT NULL AS close_told,
           -- As opening again would find it (billing/closureRepo.ts): the plan that closing stopped, its cancel not yet out of our hands.
           (c.stopped_subscription_id IS NOT NULL AND c.stopped_subscription_id = p.live_id AND p.status IN ('trialing','active') AND p.handed_over_at IS NULL
             AND p.cancel_sent_at IS NULL AND p.current_period_end > ${now}::timestamptz + ${CANCEL_LEAD_MS} * interval '1 millisecond') IS TRUE AS carries_on,
           COALESCE((SELECT array_agg(COALESCE(NULLIF(btrim(o.display_name), ''), o.email::text, 'An owner with no name') ORDER BY st.created_at, o.id)
             FROM gym_staff st JOIN users o ON o.id = st.user_id AND o.status = 'active' WHERE st.gym_id = p.id AND st.role = 'owner'), '{}') AS owners,
           (SELECT count(*)::int FROM gym_staff st JOIN users o ON o.id = st.user_id AND o.status = 'active' AND o.email IS NOT NULL
             WHERE st.gym_id = p.id AND st.role = 'owner'
               AND EXISTS (SELECT 1 FROM one_time_tokens t WHERE t.user_id = o.id AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL)) AS owners_emailed,
           ((extract(epoch FROM p.created_at) * 1000000)::bigint)::text AS created_us,
           (SELECT count(*)::int FROM gym_members m WHERE m.gym_id = p.id AND m.removed_at IS NULL) AS members,
           (p.trial_ends_at AT TIME ZONE p.timezone)::date::text AS trial_day,
           (p.current_period_end AT TIME ZONE p.timezone)::date::text AS period_day,
           (p.ended_at AT TIME ZONE p.timezone)::date::text AS ended_day,
           (${now}::timestamptz AT TIME ZONE p.timezone)::date::text AS today`;
const CLOSING = (sql: SqlOrTx): PendingQuery<Row[]> => sql`LEFT JOIN admin_closures c ON c.gym_id = p.id AND c.opened_at IS NULL AND p.closed`;

/** These businesses, newest first. */
export async function businessesById(sql: SqlOrTx, ids: readonly string[], now: Date): Promise<BusinessRow[]> {
  return await sql<BusinessRow[]>`
    WITH b AS (${classified(sql)}), page AS (
      SELECT b.*, u.id AS owner_id, u.display_name AS owner_name, u.email::text AS owner_email
      FROM b LEFT JOIN users u ON u.id = b.owner_user_id AND u.status = 'active'
      WHERE b.id = ANY(${[...ids]}::uuid[])
    )
    SELECT ${rowFacts(sql, now)}
    FROM page p ${CLOSING(sql)}
    ORDER BY p.created_at DESC, p.id DESC`;
}

export interface OwnedRow extends BusinessRow {
  owner_user_id: string;
  owner_joined: Date | null;
  owner_blocked: boolean;
  /** Every business they own, found or not. */
  owner_total: number;
  /** The newest of theirs that was found, which the owners are ordered by and the next page starts after. */
  top_us: string;
  top_id: string;
}

/** One page of owners with their businesses: the owner whose newest business found is newest comes first, and each owner's are
 *  together, at most `each` of them. Found: all of them, one kind, or those whose name, city or owner matches. `owner`: theirs alone. */
export async function listOwned(
  sql: SqlOrTx,
  opts: { search: string | null; kind: AdminBusinessKind | null; owner: string | null; after: { us: string; id: string } | null; owners: number; each: number; now: Date },
): Promise<OwnedRow[]> {
  const pattern = opts.search === null ? null : `%${likeLiteral(opts.search)}%`;
  return await sql<OwnedRow[]>`
    WITH b AS (${classified(sql)}), found AS (
      SELECT b.*, u.id AS owner_id, u.display_name AS owner_name, u.email::text AS owner_email, u.created_at AS owner_joined, u.blocked_at IS NOT NULL AS owner_blocked,
             row_number() OVER (PARTITION BY b.owner_user_id ORDER BY b.created_at DESC, b.id DESC) AS nth
      FROM b LEFT JOIN users u ON u.id = b.owner_user_id AND u.status = 'active'
      WHERE (${opts.owner}::uuid IS NULL OR b.owner_user_id = ${opts.owner}::uuid)
        AND (${opts.kind}::text IS NULL OR ${kindOf(sql)} = ${opts.kind}::text)
        AND (${pattern}::text IS NULL OR b.name ILIKE ${pattern} ESCAPE '\\' OR b.city ILIKE ${pattern} ESCAPE '\\'
             OR u.display_name ILIKE ${pattern} ESCAPE '\\' OR u.email::text ILIKE ${pattern} ESCAPE '\\')
    ), tops AS (
      SELECT f.owner_user_id, f.created_at AS top_at, f.id AS top_id FROM found f
      WHERE f.nth = 1
        AND (${opts.after?.us ?? null}::bigint IS NULL
             OR (f.created_at, f.id) < (timestamptz 'epoch' + ${opts.after?.us ?? null}::bigint * interval '1 microsecond', ${opts.after?.id ?? null}::uuid))
      ORDER BY f.created_at DESC, f.id DESC
      LIMIT ${opts.owners}
    ), page AS (
      SELECT f.*, t.top_at, t.top_id FROM found f JOIN tops t ON t.owner_user_id = f.owner_user_id WHERE f.nth <= ${opts.each}
    )
    SELECT ${rowFacts(sql, opts.now)},
           p.owner_user_id, p.owner_joined, COALESCE(p.owner_blocked, false) AS owner_blocked,
           (SELECT count(*)::int FROM gyms o WHERE o.owner_user_id = p.owner_user_id) AS owner_total,
           ((extract(epoch FROM p.top_at) * 1000000)::bigint)::text AS top_us, p.top_id
    FROM page p ${CLOSING(sql)}
    ORDER BY p.top_at DESC, p.top_id DESC, p.nth`;
}

/** How many businesses there are of each kind. */
export async function countBusinesses(sql: SqlOrTx): Promise<Map<AdminBusinessKind, number>> {
  const rows = await sql<{ kind: AdminBusinessKind; n: number }[]>`SELECT ${kindOf(sql)} AS kind, count(*)::int AS n FROM (${classified(sql)}) b GROUP BY 1`;
  return new Map(rows.map((r) => [r.kind, r.n]));
}

export type TrialDayOutcome =
  | { kind: "done" }
  | { kind: "not_found" }
  /** Not a day from the business's own today to `daysMost` ahead. */
  | { kind: "day_not_allowed" }
  | { kind: "closed" }
  | { kind: "paying" }
  | { kind: "paid_before" }
  | { kind: "never_started" }
  /** The page showed something else: a trial that has since ended, moved, or started again. */
  | { kind: "changed" }
  | { kind: "no_plan" };

/** Kd sets a free trial's last day: the running one's, or, where it ended and the business never paid, by starting it again.
 *  The business chosen and no other: every read and write names it. A plan somebody pays for is never touched, whatever the
 *  page showed. The trial ends with that day, on the business's own clock. A press sent twice finds the day set and changes
 *  nothing more. */
export async function setTrialDay(
  sql: Sql,
  input: { gymId: string; adminId: string; lastDay: string; seen: string | null; daysMost: number; now: Date },
): Promise<TrialDayOutcome> {
  return await sql.begin(async (tx): Promise<TrialDayOutcome> => {
    await lockOrgRow(tx, input.gymId); // the subscription-writer lock: a payment landing now waits, or is seen below
    const gyms = await tx<{ status: string; currency_display: string; allowed: boolean; ends_at: Date }[]>`
      SELECT g.status, g.currency_display,
             ${input.lastDay}::date BETWEEN t.today AND t.today + ${input.daysMost}::int AS allowed,
             ${lastMomentOf(tx, tx`${input.lastDay}::date`, tx`g.timezone`)} AS ends_at
      FROM gyms g CROSS JOIN LATERAL (SELECT (${input.now}::timestamptz AT TIME ZONE g.timezone)::date AS today) t
      WHERE g.id = ${input.gymId}`;
    const gym = gyms[0];
    if (gym === undefined) return { kind: "not_found" };
    if (gym.status !== "active") return { kind: "closed" };

    // The nightly sweep ends trials without the gym's lock, so the plan's own row is locked too.
    const live = (
      await tx<{ id: string; status: string; ours: boolean; day: string | null }[]>`
        SELECT s.id, s.status, s.provider IN ('none','pilot') AS ours, (s.trial_ends_at AT TIME ZONE g.timezone)::date::text AS day
        FROM subscriptions s JOIN gyms g ON g.id = s.owner_id
        WHERE s.owner_type = 'gym' AND s.owner_id = ${input.gymId} AND s.status IN ('trialing','active','past_due')
        FOR UPDATE OF s`
    )[0];
    if (live !== undefined) {
      if (!live.ours || live.status !== "trialing" || live.day === null) return { kind: "paying" };
      if (live.day === input.lastDay) return { kind: "done" };
      if (live.day !== input.seen) return { kind: "changed" };
      if (!gym.allowed) return { kind: "day_not_allowed" };
      await tx`UPDATE subscriptions SET trial_ends_at = ${gym.ends_at}, trial_given_at = ${input.now} WHERE id = ${live.id} AND owner_id = ${input.gymId}`;
      await noteTrial(tx, input, "admin.trial_day_set", { from: live.day, to: input.lastDay });
      return { kind: "done" };
    }

    const past = (
      await tx<{ had: boolean; paid: boolean; owes: boolean }[]>`
        SELECT count(*) > 0 AS had, COALESCE(bool_or(s.paid_at IS NOT NULL AND NOT s.sandbox), false) AS paid,
               COALESCE(bool_or(s.cancel_reason = ${GRACE_EXPIRED}), false) AS owes
        FROM subscriptions s
        WHERE s.owner_type = 'gym' AND s.owner_id = ${input.gymId} AND (s.trial_ends_at IS NOT NULL OR s.paid_at IS NOT NULL)`
    )[0];
    if (past === undefined || !past.had) return { kind: "never_started" };
    if (past.paid || past.owes) return { kind: "paid_before" };
    if (input.seen !== null) return { kind: "changed" };
    if (!gym.allowed) return { kind: "day_not_allowed" };
    // As a new free trial would start today, but for its last day: the trial's own size and its members' scans.
    const plan = await trialPlanFor(tx, gym.currency_display);
    if (plan === null) return { kind: "no_plan" };
    await insertFreeTrial(tx, { gymId: input.gymId, plan, ends: { at: gym.ends_at }, deviceHash: null, givenAt: input.now });
    await noteTrial(tx, input, "admin.trial_started_again", { to: input.lastDay });
    return { kind: "done" };
  });
}

/** Kept for What you did, with the business in `gym_id` too: its own record of why its trial moved. An `admin.` note is on
 *  no staff member's activity. */
async function noteTrial(
  tx: TransactionSql,
  input: { gymId: string; adminId: string },
  action: "admin.trial_day_set" | "admin.trial_started_again",
  meta: { from?: string; to: string },
): Promise<void> {
  await tx`
    INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
    VALUES (${input.adminId}, ${input.gymId}, ${action}, 'gym', ${input.gymId}, ${tx.json(meta)})`;
}
