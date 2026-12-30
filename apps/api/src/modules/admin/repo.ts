// The admin page's reads and writes (ROADMAP Stage 2 item 14a-i). Every person on the page is
// read here, and only what running the app needs: no health answer, weight, meal or run. What a
// person saved is counted (14a-iii), never read: what a meal was, what they weighed, where they ran.
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import type { AdminPeopleShow, BlockReason } from "@app/shared";
import type { OwnPlanRow } from "../subscription/repo.js";

type SqlOrTx = Sql | TransactionSql;

export interface PersonRow {
  id: string;
  display_name: string;
  email: string | null;
  created_at: Date;
  /** The sign-up instant in whole microseconds, for the next page's cursor. */
  created_us: string;
  last_active_at: Date | null;
  own: (OwnPlanRow & { sandbox: boolean }) | null;
  gyms: string[];
  blocked_at: Date | null;
  block_reason: BlockReason | null;
  block_note: string | null;
  block_told: boolean | null;
  /** They work at an open business, as its owner or its staff. */
  staff: boolean;
  /** Other accounts at the same mailbox, spelled another way, that are not blocked. */
  same_mailbox: string[];
  /** The open businesses they are an owner of; `alone`: nobody else who can sign in is one. */
  owns: { name: string; alone: boolean }[];
  /** Their address was proved: a sign-in code, Google, Apple or the verification link (`auth/repo.ts` `isEmailVerified`). */
  email_proved: boolean;
}

/** `%`, `_` and the escape itself, taken literally in a search. */
export const likeLiteral = (text: string): string => text.replace(/[\\%_]/g, (c) => `\\${c}`);

/** The one rule for how somebody has the app (14c; a store's test purchase is never "paying"), and for who is blocked (14e), for the list's filter and the counts above it: `u` is the person. The
 *  list's rows say the same from the same rows (`own`, `gyms`); `admin.plans.test.ts` holds the three to one answer. */
const isKind = (sql: SqlOrTx, kind: AdminPeopleShow): PendingQuery<Row[]> => {
  switch (kind) {
    case "blocked":
      return sql`u.blocked_at IS NOT NULL`;
    case "paying":
    case "test":
      return sql`
        EXISTS (SELECT 1 FROM subscriptions s WHERE s.owner_type = 'user' AND s.owner_id = u.id AND s.status IN ('trialing','active','past_due')
                  AND s.sandbox = ${kind === "test"})`;
    case "business":
      return sql`
        EXISTS (SELECT 1 FROM gym_members m JOIN gyms g ON g.id = m.gym_id AND g.status = 'active'
                JOIN subscriptions s ON s.owner_type = 'gym' AND s.owner_id = m.gym_id AND s.status IN ('trialing','active','past_due')
                WHERE m.user_id = u.id AND m.removed_at IS NULL)`;
    case "free":
      return sql`NOT (${isKind(sql, "paying")} OR ${isKind(sql, "test")} OR ${isKind(sql, "business")})`;
  }
};

/** One page of the people using the app, newest sign-up first, all of them or one kind (14c). `mailbox`: the search, where it is a
 *  whole address, which finds that mailbox's accounts however they are spelled (14e). A deleted account is not one.
 *  The page's people are picked first and only theirs is read of the plans, the same live rows the plan check reads
 *  (`entitlements/repo.ts`) and the phone's Settings (`subscription/repo.ts`). */
export async function listPeople(
  sql: Sql,
  opts: { search: string | null; mailbox: string | null; show: AdminPeopleShow | null; only: string | null; after: { us: string; id: string } | null; limit: number },
): Promise<PersonRow[]> {
  const pattern = opts.search === null ? null : `%${likeLiteral(opts.search)}%`;
  const rows = await sql<(Omit<PersonRow, "own"> & { own: (Omit<NonNullable<PersonRow["own"]>, "periodEnd"> & { periodEnd: string | null }) | null })[]>`
    WITH page AS (
      SELECT u.id, u.display_name, u.email, u.created_at, u.last_active_at, u.blocked_at, u.trial_person_key FROM users u
      WHERE u.status = 'active'
        AND (${opts.only}::uuid IS NULL OR u.id = ${opts.only}::uuid)
        AND (${pattern}::text IS NULL OR u.display_name ILIKE ${pattern} ESCAPE '\\' OR u.email::text ILIKE ${pattern} ESCAPE '\\'
             OR u.trial_person_key = trial_person_key(${opts.mailbox}::text))
        AND (${opts.after?.us ?? null}::bigint IS NULL
             OR (u.created_at, u.id) < (timestamptz 'epoch' + ${opts.after?.us ?? null}::bigint * interval '1 microsecond', ${opts.after?.id ?? null}::uuid))
        ${opts.show === null ? sql`` : sql`AND ${isKind(sql, opts.show)}`}
      ORDER BY u.created_at DESC, u.id DESC
      LIMIT ${opts.limit}
    )
    SELECT u.id, u.display_name, u.email::text AS email, u.created_at, u.last_active_at, u.blocked_at, b.reason AS block_reason, b.note AS block_note, b.told_at IS NOT NULL AS block_told,
           EXISTS (SELECT 1 FROM gym_staff st JOIN gyms g ON g.id = st.gym_id AND g.status = 'active' WHERE st.user_id = u.id) AS staff,
           COALESCE((SELECT json_agg(o.email::text ORDER BY o.created_at, o.id) FROM users o
             WHERE o.trial_person_key = u.trial_person_key AND o.id <> u.id AND o.status = 'active' AND o.blocked_at IS NULL), '[]') AS same_mailbox,
           ((extract(epoch FROM u.created_at) * 1000000)::bigint)::text AS created_us,
           (SELECT json_build_object('provider', s.provider, 'interval', p.interval, 'status', s.status, 'periodEnd', s.current_period_end,
                                     'cancelAtPeriodEnd', s.cancel_at_period_end, 'store', s.store, 'sandbox', s.sandbox)
             FROM subscriptions s JOIN plans p ON p.id = s.plan_id
             WHERE s.owner_type = 'user' AND s.owner_id = u.id AND s.status IN ('trialing','active','past_due')
             ORDER BY s.created_at DESC, s.id LIMIT 1) AS own,
           COALESCE((SELECT array_agg(DISTINCT g.name ORDER BY g.name)
             FROM gym_members m JOIN gyms g ON g.id = m.gym_id AND g.status = 'active'
             WHERE m.user_id = u.id AND m.removed_at IS NULL
               AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.owner_type = 'gym' AND s.owner_id = m.gym_id
                             AND s.status IN ('trialing','active','past_due'))), '{}') AS gyms,
           COALESCE((SELECT json_agg(json_build_object('name', g.name, 'alone', NOT EXISTS (
                                      SELECT 1 FROM gym_staff o JOIN users ou ON ou.id = o.user_id AND ou.status = 'active' AND ou.blocked_at IS NULL
                                      WHERE o.gym_id = g.id AND o.role = 'owner' AND o.user_id <> u.id)) ORDER BY g.name, g.id)
             FROM gym_staff st JOIN gyms g ON g.id = st.gym_id AND g.status = 'active'
             WHERE st.user_id = u.id AND st.role = 'owner'), '[]') AS owns,
           u.email IS NOT NULL AND EXISTS (SELECT 1 FROM one_time_tokens t
             WHERE t.user_id = u.id AND t.purpose = 'verify_email' AND t.used_at IS NOT NULL) AS email_proved
    FROM page u
    LEFT JOIN person_blocks b ON b.user_id = u.id AND b.ended_at IS NULL AND u.blocked_at IS NOT NULL
    ORDER BY u.created_at DESC, u.id DESC`;
  return rows.map((r) => ({ ...r, own: r.own === null ? null : { ...r.own, periodEnd: r.own.periodEnd === null ? null : new Date(r.own.periodEnd) } }));
}

export interface PeopleSummary {
  everyone: number;
  paying: number;
  test: number;
  business: number;
  free: number;
  blocked: number;
}

/** How many people using the app are of each kind; somebody whom a business covers too is counted under both. */
export async function countPeople(sql: SqlOrTx): Promise<PeopleSummary> {
  // Each person's three answers are worked out once (MATERIALIZED), then counted.
  const rows = await sql<PeopleSummary[]>`
    WITH k AS MATERIALIZED (
      SELECT ${isKind(sql, "paying")} AS paying, ${isKind(sql, "test")} AS test, ${isKind(sql, "business")} AS business, ${isKind(sql, "blocked")} AS blocked
      FROM users u WHERE u.status = 'active'
    )
    SELECT count(*)::int AS everyone, count(*) FILTER (WHERE k.paying)::int AS paying,
           count(*) FILTER (WHERE k.test)::int AS test, count(*) FILTER (WHERE k.business)::int AS business,
           count(*) FILTER (WHERE NOT (k.paying OR k.test OR k.business))::int AS free,
           count(*) FILTER (WHERE k.blocked)::int AS blocked
    FROM k`;
  const row = rows[0];
  if (row === undefined) throw new Error("the count of people returned no row");
  return row;
}

/** What AI has cost since the month began in `zone`, in micro-dollars: the ledger's rows priced by tokens (a route plan is
 *  not AI). */
export async function aiCostThisMonth(sql: SqlOrTx, zone: string): Promise<string> {
  const rows = await sql<{ micro: string }[]>`
    SELECT COALESCE(sum(cost_micro), 0)::bigint::text AS micro FROM api_cost_events
    WHERE at >= (date_trunc('month', now() AT TIME ZONE ${zone}) AT TIME ZONE ${zone}) AND unit_type = 'tokens'`;
  return rows[0]?.micro ?? "0";
}

/** What "What you did" lists (14c), and the page's word for each. A door opened or a wrong password is not a change. A
 *  person's own numbers could be set until 14c, and those presses are still listed. */
export const CHANGE_KINDS = {
  "admin.usage_limit_set": "limit",
  "org.page_taken_down": "website_taken_down",
  "org.page_put_back": "website_put_back",
  "admin.website_report_done": "report_done",
  "admin.trial_day_set": "trial_day",
  "admin.trial_started_again": "trial_again",
  "admin.trial_codes_made": "codes_made",
  "admin.trial_code_cancelled": "code_cancelled",
  "admin.person_blocked": "person_blocked",
  "admin.person_unblocked": "person_unblocked",
  "admin.sign_in_unblocked": "sign_in_unblocked",
  "admin.business_closed": "business_closed",
  "admin.business_opened": "business_opened",
  "admin.look_cleared": "look_cleared",
} as const;
export type ChangeAction = keyof typeof CHANGE_KINDS;

export interface ChangeRow {
  id: string;
  at: Date;
  action: ChangeAction;
  /** The person changed, and null when their account was deleted. */
  person: { name: string; email: string | null } | null;
  business: string | null;
  feature: "meal_scan" | "route_gen" | null;
  per_day: number | null;
  /** A free trial's last day before and after (14d). */
  day_from: string | null;
  day_to: string | null;
  /** The free trial codes made by one press, or the one cancelled (14d). */
  code_count: number | null;
  code_days: number | null;
  code_letters: string | null;
  code_note: string | null;
  /** The reason a person was blocked for, and Kd's note, which go with their account (14e). */
  block_reason: string | null;
  block_note: string | null;
  /** The reason a business was closed for, and Kd's note (14b). */
  close_reason: string | null;
  close_note: string | null;
}

/** The changes this admin made on the admin page, newest first, before the row `before`. */
export async function listChanges(sql: Sql, opts: { actorUserId: string; before: string | null; limit: number }): Promise<ChangeRow[]> {
  return await sql<ChangeRow[]>`
    WITH page AS (
      SELECT a.id, a.at, a.action, a.target_type, a.target_id, a.meta FROM audit_log a
      WHERE a.actor_user_id = ${opts.actorUserId}
        AND (a.action LIKE 'admin.%' OR a.action IN ('org.page_taken_down', 'org.page_put_back'))
        AND a.action = ANY(${Object.keys(CHANGE_KINDS)}::text[])
        AND (${opts.before}::bigint IS NULL OR a.id < ${opts.before}::bigint)
      ORDER BY a.id DESC
      LIMIT ${opts.limit}
    )
    SELECT a.id::text AS id, a.at, a.action,
           CASE WHEN u.id IS NOT NULL THEN json_build_object('name', u.display_name, 'email', u.email::text) END AS person,
           g.name AS business, a.meta->>'feature' AS feature,
           CASE WHEN a.action = 'admin.usage_limit_set' THEN (a.meta->>'to')::int END AS per_day,
           CASE WHEN a.target_type = 'gym' THEN a.meta->>'from' END AS day_from, CASE WHEN a.target_type = 'gym' THEN a.meta->>'to' END AS day_to,
           (a.meta->>'count')::int AS code_count, c.trial_days AS code_days, c.first_letters AS code_letters, c.note AS code_note,
           b.reason AS block_reason, b.note AS block_note, k.reason AS close_reason, k.note AS close_note
    FROM page a
    LEFT JOIN users u ON u.id = CASE WHEN a.target_type = 'user' THEN a.target_id::uuid END AND u.status = 'active'
    LEFT JOIN gyms g ON g.id = CASE WHEN a.target_type = 'gym' THEN a.target_id::uuid END
    LEFT JOIN person_blocks b ON b.id = CASE WHEN a.action = 'admin.person_blocked' THEN (a.meta->>'block')::uuid END
    LEFT JOIN admin_closures k ON k.id = CASE WHEN a.action = 'admin.business_closed' THEN (a.meta->>'closure')::uuid END
    -- A press's codes are alike but for their letters, so its first says what they are; a cancelled code is named itself.
    LEFT JOIN second_trial_codes c ON c.id = CASE WHEN a.target_type = 'trial_code' THEN a.target_id::uuid END
      OR (c.batch_id = CASE WHEN a.target_type = 'trial_codes' THEN a.target_id::uuid END AND c.batch_number = 1)
    ORDER BY a.id DESC`;
}

/** The admin door's password hash, or null before one is made. */
export async function getDoorPassword(sql: Sql, userId: string): Promise<{ hash: string; algo: "bcrypt" | "argon2id" } | null> {
  const rows = await sql<{ password_hash: string; hash_algo: "bcrypt" | "argon2id" }[]>`
    SELECT password_hash, hash_algo FROM admin_passwords WHERE user_id = ${userId}`;
  const row = rows[0];
  return row === undefined ? null : { hash: row.password_hash, algo: row.hash_algo };
}

/** Makes the first password; false when one is made already (two first presses at once: one wins). */
export async function createDoorPassword(sql: Sql, userId: string, hash: string, algo: "bcrypt" | "argon2id"): Promise<boolean> {
  return await sql.begin(async (tx) => {
    const rows = await tx`
      INSERT INTO admin_passwords (user_id, password_hash, hash_algo) VALUES (${userId}, ${hash}, ${algo})
      ON CONFLICT (user_id) DO NOTHING RETURNING user_id`;
    if (rows.length === 0) return false;
    await tx`INSERT INTO audit_log (actor_user_id, action, target_type, target_id) VALUES (${userId}, 'admin.door_password_made', 'user', ${userId})`;
    return true;
  });
}

/** The door opened, or a wrong password at it: written down with when. */
export async function auditDoor(sql: Sql, userId: string, action: "admin.door_opened" | "admin.door_open_failed" | "admin.door_wrong_password"): Promise<void> {
  await sql`INSERT INTO audit_log (actor_user_id, action, target_type, target_id) VALUES (${userId}, ${action}, 'user', ${userId})`;
}

// ── Each person's days (ROADMAP Stage 2 item 14a-ii) ─────────────────────────
// A person's day is their own, in the time zone their phone sent with its latest minutes; somebody whose
// phone has sent none is read in the admin's zone. A day's meal scans and route plans are the uses
// their limit counted (metered_uses), its cost what the ledger paid for them (api_cost_events). What
// they saved (14a-iii) is on the day it reached the server, each kind from its own table: a meal from
// a photo's scan or by hand (meal_logs.origin), a pack's label, a run, a workout, a body measurement.
// What is counted is what they still keep: a deleted meal, run or measurement is gone, and a label
// removed is too. A weight typed in Get started or Settings ('self_reported') is not a Progress save,
// and rows brought over from the old app (legacy_mongo_id, a workout's 'legacy-py') were not saved in
// this one: neither is counted.

/** Saved that day, by kind (14a-iii). */
export interface SavedCounts {
  photo: number;
  label: number;
  hand: number;
  run: number;
  workout: number;
  body: number;
}

/** Each thing saved whose server time lies from `lo` to before `hi`, one row a thing with its owner,
 *  kind and when, only `owner`'s when one is named (14a-iii): the one list that a person's days and
 *  By day both count. `lo`, `hi` and `owner` are columns of the query it is put in. */
function savedBetween(sql: SqlOrTx, lo: PendingQuery<Row[]>, hi: PendingQuery<Row[]>, owner: PendingQuery<Row[]> | null): PendingQuery<Row[]> {
  const theirs = (column: PendingQuery<Row[]>) => (owner === null ? sql`` : sql`AND ${column} = ${owner}`);
  return sql`
    SELECT ml.user_id, CASE WHEN ml.origin = 'photo' THEN 'photo' ELSE 'hand' END AS kind, ml.created_at AS at FROM meal_logs ml
    WHERE ml.created_at >= ${lo} AND ml.created_at < ${hi} AND ml.legacy_mongo_id IS NULL ${theirs(sql`ml.user_id`)}
    UNION ALL
    SELECT f.user_id, 'label', f.created_at FROM member_label_foods f
    WHERE f.created_at >= ${lo} AND f.created_at < ${hi} AND f.removed_at IS NULL ${theirs(sql`f.user_id`)}
    UNION ALL
    SELECT r.user_id, 'run', r.created_at FROM runs r
    WHERE r.created_at >= ${lo} AND r.created_at < ${hi} AND r.legacy_mongo_id IS NULL ${theirs(sql`r.user_id`)}
    UNION ALL
    SELECT w.user_id, 'workout', w.created_at FROM workouts w
    WHERE w.created_at >= ${lo} AND w.created_at < ${hi} AND w.engine_version <> 'legacy-py' ${theirs(sql`w.user_id`)}
    UNION ALL
    SELECT bm.user_id, 'body', bm.created_at FROM body_measurements bm
    WHERE bm.created_at >= ${lo} AND bm.created_at < ${hi} AND bm.source = 'manual' AND bm.legacy_mongo_id IS NULL ${theirs(sql`bm.user_id`)}`;
}

/** The counts of `savedBetween`'s rows, read as `s`, by kind. */
const kindCounts = (sql: SqlOrTx): PendingQuery<Row[]> => sql`
  count(*) FILTER (WHERE s.kind = 'photo') AS photo, count(*) FILTER (WHERE s.kind = 'label') AS label,
  count(*) FILTER (WHERE s.kind = 'hand') AS hand, count(*) FILTER (WHERE s.kind = 'run') AS run,
  count(*) FILTER (WHERE s.kind = 'workout') AS workout, count(*) FILTER (WHERE s.kind = 'body') AS body`;

/** Each kind's count from the `saved` row joined in, 0 where there is none. */
const savedColumns = (sql: SqlOrTx): PendingQuery<Row[]> => sql`
  COALESCE(saved.photo, 0)::int AS photo, COALESCE(saved.label, 0)::int AS label, COALESCE(saved.hand, 0)::int AS hand,
  COALESCE(saved.run, 0)::int AS run, COALESCE(saved.workout, 0)::int AS workout, COALESCE(saved.body, 0)::int AS body`;

export interface PersonDaysRow extends SavedCounts {
  id: string;
  display_name: string;
  email: string | null;
  zone: string;
  from_phone: boolean;
  today: string;
  first_shown: string;
  day: string | null;
  minutes: number | null;
  meal: number;
  route: number;
  cost: string;
}
/** Up to `count` of one person's days, newest first, from their today (or the day before `before`)
 *  back to their sign-up day. No rows: no such person using the app. */
export async function personDays(
  sql: Sql,
  opts: { userId: string; zone: string; dayZone: string | null; before: string | null; count: number; now: Date },
): Promise<PersonDaysRow[]> {
  return await sql<PersonDaysRow[]>`
    WITH p AS (
      SELECT u.id, u.display_name, u.email::text AS email, u.created_at,
             (SELECT m.zone FROM app_minutes m WHERE m.user_id = u.id ORDER BY m.updated_at DESC, m.day DESC LIMIT 1) AS phone_zone,
             (SELECT min(m.day) FROM app_minutes m WHERE m.user_id = u.id) AS first_day
      FROM users u WHERE u.id = ${opts.userId} AND u.status = 'active'
    ), z AS (
      SELECT p.*, COALESCE(${opts.dayZone}::text, p.phone_zone, ${opts.zone}) AS zone FROM p
    ), span AS (
      SELECT z.*, (${opts.now}::timestamptz AT TIME ZONE z.zone)::date AS today,
             (z.created_at AT TIME ZONE z.zone)::date AS first_shown
      FROM z
    ), last AS (
      SELECT span.*, LEAST(span.today, COALESCE(${opts.before}::date - 1, span.today)) AS last_day FROM span
    ), b AS (
      SELECT last.id, last.zone, ((last.last_day - ${opts.count - 1}::int)::timestamp AT TIME ZONE last.zone) AS lo,
             ((last.last_day + 1)::timestamp AT TIME ZONE last.zone) AS hi
      FROM last
    ), saved AS (
      SELECT (s.at AT TIME ZONE b.zone)::date AS day, ${kindCounts(sql)}
      FROM b CROSS JOIN LATERAL (${savedBetween(sql, sql`b.lo`, sql`b.hi`, sql`b.id`)}) s
      GROUP BY 1
    )
    SELECT last.id, last.display_name, last.email, last.zone, last.phone_zone IS NOT NULL AS from_phone,
           last.today::text AS today, last.first_shown::text AS first_shown, d.day::text AS day,
           CASE WHEN d.day IS NULL OR last.first_day IS NULL OR d.day < last.first_day THEN NULL
                ELSE COALESCE(m.minutes, 0)::int END AS minutes,
           COALESCE(uses.meal, 0)::int AS meal, COALESCE(uses.route, 0)::int AS route,
           COALESCE(cost.micro, 0)::bigint::text AS cost, ${savedColumns(sql)}
    FROM last
    LEFT JOIN LATERAL (
      SELECT last.last_day - g AS day FROM generate_series(0, ${opts.count - 1}::int) AS g
      WHERE last.last_day - g >= last.first_shown
    ) d ON true
    LEFT JOIN app_minutes m ON m.user_id = last.id AND m.day = d.day
    LEFT JOIN LATERAL (
      SELECT count(*) FILTER (WHERE x.feature = 'meal_scan') AS meal, count(*) FILTER (WHERE x.feature = 'route_gen') AS route
      FROM metered_uses x
      WHERE x.user_id = last.id AND x.at >= (d.day::timestamp AT TIME ZONE last.zone) AND x.at < ((d.day + 1)::timestamp AT TIME ZONE last.zone)
    ) uses ON true
    LEFT JOIN LATERAL (
      SELECT sum(e.cost_micro) AS micro FROM api_cost_events e
      WHERE e.user_id = last.id AND e.at >= (d.day::timestamp AT TIME ZONE last.zone) AND e.at < ((d.day + 1)::timestamp AT TIME ZONE last.zone)
    ) cost ON true
    LEFT JOIN saved ON saved.day = d.day
    ORDER BY d.day DESC NULLS LAST`;
}

export interface DayRow extends SavedCounts {
  id: string;
  display_name: string;
  email: string | null;
  minutes: number | null;
  meal: number;
  route: number;
  cost: string;
}

export interface DayList {
  totals: { people: number; minutes: number; meal: number; route: number; cost: string };
  page: DayRow[];
}

/** Everyone who used the app on `day`, each on their own day: time in the app, a counted scan or
 *  route plan, a cost, or anything saved (14a-iii). The totals are over all of them; the page is `limit` of them from `from`,
 *  most time in the app first. */
export async function dayList(sql: Sql, opts: { day: string; zone: string; from: number; limit: number }): Promise<DayList> {
  // Every zone's day lies within the UTC day before and the day after it (UTC-12 to UTC+14): the
  // rows of those three UTC days are read once, and each person's are kept to their own day. The
  // people are worked out once (MATERIALIZED), never once for every account. Postgres guesses far
  // more rows than these joins make and would compile the query first (JIT): measured at 10,000
  // people on a day, 1.26 s of a 1.74 s read (tools/measure-admin-days-cost.ts), so not for this one.
  const rows = await sql.begin(async (tx) => {
    await tx`SET LOCAL jit = off`;
    return await tx<{ totals: DayList["totals"]; page: DayRow[] | null }[]>`
    WITH span AS (
      SELECT ((${opts.day}::date - 1)::timestamp AT TIME ZONE 'UTC') AS lo, ((${opts.day}::date + 2)::timestamp AT TIME ZONE 'UTC') AS hi
    ), uses_near AS MATERIALIZED (
      SELECT x.user_id, x.feature, x.at FROM metered_uses x, span WHERE x.at >= span.lo AND x.at < span.hi
    ), costs_near AS MATERIALIZED (
      SELECT e.user_id, e.cost_micro, e.at FROM api_cost_events e, span WHERE e.user_id IS NOT NULL AND e.at >= span.lo AND e.at < span.hi
    ), saved_near AS MATERIALIZED (
      SELECT s.* FROM span CROSS JOIN LATERAL (${savedBetween(tx, tx`span.lo`, tx`span.hi`, null)}) s
    ), cand AS (
      SELECT user_id FROM app_minutes WHERE day = ${opts.day}::date
      UNION SELECT user_id FROM uses_near
      UNION SELECT user_id FROM costs_near
      UNION SELECT user_id FROM saved_near
    ), z AS MATERIALIZED (
      SELECT u.id, u.display_name, u.email::text AS email,
             (${opts.day}::date::timestamp AT TIME ZONE zn.zone) AS lo, ((${opts.day}::date + 1)::timestamp AT TIME ZONE zn.zone) AS hi,
             EXISTS (SELECT 1 FROM app_minutes m WHERE m.user_id = u.id AND m.day <= ${opts.day}::date) AS recorded
      FROM cand JOIN users u ON u.id = cand.user_id AND u.status = 'active'
      CROSS JOIN LATERAL (
        SELECT COALESCE((SELECT m.zone FROM app_minutes m WHERE m.user_id = u.id ORDER BY m.updated_at DESC, m.day DESC LIMIT 1), ${opts.zone}) AS zone
      ) zn
    ), uses AS (
      SELECT x.user_id, count(*) FILTER (WHERE x.feature = 'meal_scan') AS meal, count(*) FILTER (WHERE x.feature = 'route_gen') AS route
      FROM uses_near x JOIN z ON z.id = x.user_id AND x.at >= z.lo AND x.at < z.hi
      GROUP BY x.user_id
    ), costs AS (
      SELECT e.user_id, sum(e.cost_micro) AS micro
      FROM costs_near e JOIN z ON z.id = e.user_id AND e.at >= z.lo AND e.at < z.hi
      GROUP BY e.user_id
    ), saved AS (
      SELECT s.user_id, ${kindCounts(tx)}
      FROM saved_near s JOIN z ON z.id = s.user_id AND s.at >= z.lo AND s.at < z.hi
      GROUP BY s.user_id
    ), n AS (
      SELECT z.id, z.display_name, z.email,
             CASE WHEN z.recorded THEN COALESCE(mm.minutes, 0)::int END AS minutes,
             COALESCE(uses.meal, 0)::int AS meal, COALESCE(uses.route, 0)::int AS route, COALESCE(costs.micro, 0)::bigint AS cost,
             ${savedColumns(tx)}
      FROM z
      LEFT JOIN app_minutes mm ON mm.user_id = z.id AND mm.day = ${opts.day}::date
      LEFT JOIN uses ON uses.user_id = z.id
      LEFT JOIN costs ON costs.user_id = z.id
      LEFT JOIN saved ON saved.user_id = z.id
    ), used AS (
      SELECT n.*, n.photo + n.label + n.hand + n.run + n.workout + n.body AS saved_all FROM n
      WHERE COALESCE(n.minutes, 0) > 0 OR n.meal > 0 OR n.route > 0 OR n.cost > 0
         OR n.photo + n.label + n.hand + n.run + n.workout + n.body > 0
    )
    SELECT
      (SELECT json_build_object('people', count(*)::int, 'minutes', COALESCE(sum(COALESCE(minutes, 0)), 0)::int,
                                'meal', COALESCE(sum(meal), 0)::int, 'route', COALESCE(sum(route), 0)::int,
                                'cost', COALESCE(sum(cost), 0)::bigint::text) FROM used) AS totals,
      (SELECT json_agg(json_build_object('id', p.id, 'display_name', p.display_name, 'email', p.email, 'minutes', p.minutes,
                                         'meal', p.meal, 'route', p.route, 'cost', p.cost::text,
                                         'photo', p.photo, 'label', p.label, 'hand', p.hand, 'run', p.run,
                                         'workout', p.workout, 'body', p.body) ORDER BY p.at)
       FROM (SELECT used.*, row_number() OVER (ORDER BY used.minutes DESC NULLS LAST, used.meal DESC, used.route DESC, used.cost DESC, used.saved_all DESC, used.id) AS at
             FROM used ORDER BY at OFFSET ${opts.from} LIMIT ${opts.limit}) p) AS page`;
  });
  const row = rows[0];
  if (row === undefined) throw new Error("the day's totals query returned no row");
  return { totals: row.totals, page: row.page ?? [] };
}
