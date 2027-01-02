// Owner alerts' reads and writes (migration 0265). Every read of an alert names its row by id or by its link's hash,
// and every person or business it reads is the alert's own.
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import { OWNER_ALERT_KEEP_DAYS, OWNER_ALERT_LINK_DAYS, OWNER_ALERT_SUMMARY_MINUTES, OWNER_ALERT_SUMMARY_SHOWN } from "@app/shared";
import { AT_ONCE_ACTIONS } from "./actions.js";
import { noteAlertsWritten } from "./scope.js";

type SqlOrTx = Sql | TransactionSql;

/** Written in the same step as the kept note it is about (orgs/repo.ts insertAudit), and kept for the request writing
 *  it, which sends it at once; the worker sends it a minute later if that request never did. A change made within
 *  OWNER_ALERT_SUMMARY_MINUTES of an earlier one by the same person at the business is held instead, for one email
 *  listing the run (`claimSummary`); a Square change never is, and never counts as the earlier one. One person's
 *  changes at one business are written in turn (a lock until this step commits), so two at once cannot both be first. */
export async function recordAlerts(
  tx: TransactionSql,
  notes: readonly { auditId: string; gymId: string; actorUserId: string; action: string }[],
): Promise<void> {
  if (notes.length === 0) return;
  const rows = notes.map((n) => ({ audit_id: n.auditId, gym_id: n.gymId, actor_user_id: n.actorUserId, at_once: AT_ONCE_ACTIONS.includes(n.action) }));
  const runs = [...new Set(rows.filter((r) => !r.at_once).map((r) => `owner-alert-run:${r.gym_id}:${r.actor_user_id}`))].sort();
  for (const run of runs) await tx`SELECT pg_advisory_xact_lock(hashtext(${run}))`;
  const written = await tx<{ id: string }[]>`
    INSERT INTO owner_alerts (audit_id, gym_id, actor_user_id, next_try_at, link_until, held)
    SELECT n.audit_id, n.gym_id, n.actor_user_id,
           now() + CASE WHEN h.held THEN make_interval(mins => ${OWNER_ALERT_SUMMARY_MINUTES}) ELSE interval '1 minute' END,
           now() + make_interval(days => ${OWNER_ALERT_LINK_DAYS}), h.held
    FROM jsonb_to_recordset(${tx.json(rows)}) AS n(audit_id bigint, gym_id uuid, actor_user_id uuid, at_once boolean)
    CROSS JOIN LATERAL (
      SELECT NOT n.at_once AND EXISTS (
        SELECT 1 FROM owner_alerts o JOIN audit_log l ON l.id = o.audit_id AND l.gym_id = o.gym_id
        WHERE o.gym_id = n.gym_id AND o.actor_user_id = n.actor_user_id
          AND o.created_at > now() - make_interval(mins => ${OWNER_ALERT_SUMMARY_MINUTES})
          AND l.action <> ALL(${[...AT_ONCE_ACTIONS]}::text[])
      ) AS held
    ) h
    ON CONFLICT (audit_id) DO NOTHING
    RETURNING id`;
  noteAlertsWritten(written.map((r) => r.id));
}

/** The alerts THIS request wrote (scope.ts), taken for its own first try with the browser it was made in: one
 *  statement, so the worker never takes the same one. A held one is only given its browser, for its summary. */
export async function takeForRequest(sql: Sql, alertIds: string[], browser: string | null): Promise<string[]> {
  if (alertIds.length === 0) return [];
  const rows = await sql<{ id: string; held: boolean }[]>`
    UPDATE owner_alerts
    SET browser = ${browser},
        tries = CASE WHEN held THEN tries ELSE 1 END,
        next_try_at = CASE WHEN held THEN next_try_at ELSE now() + interval '5 minutes' END
    WHERE id = ANY(${alertIds}::uuid[]) AND tries = 0
    RETURNING id, held`;
  return rows.filter((r) => !r.held).map((r) => r.id);
}

/** Alerts whose time has come, each taken with its next try set further off before it is sent: a retry, or a second
 *  run at once, never sends the same one twice (5 minutes, doubling, at most 6 hours). */
export async function takeDue(sql: Sql, limit: number): Promise<{ id: string; tries: number; held: boolean; summaryOf: string | null }[]> {
  return await sql<{ id: string; tries: number; held: boolean; summaryOf: string | null }[]>`
    WITH due AS (
      SELECT id FROM owner_alerts
      WHERE next_try_at <= now()
      ORDER BY next_try_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE owner_alerts AS a
    SET tries = a.tries + 1,
        next_try_at = now() + make_interval(mins => LEAST(5 * power(2, a.tries)::int, 360))
    FROM due WHERE a.id = due.id
    RETURNING a.id, a.tries, a.held, a.summary_of AS "summaryOf"`;
}

/** A held alert whose time has come gathers every held one of the same person's at the business that no summary has
 *  yet, itself included: one statement, the rows taken in one order, so two runs at once never gather the same alert
 *  twice. The others are never sent alone. false when another summary has gathered this one already. */
export async function claimSummary(sql: Sql, leadId: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    WITH lead AS (SELECT gym_id, actor_user_id FROM owner_alerts WHERE id = ${leadId}),
    run AS (
      SELECT o.id FROM owner_alerts o, lead
      WHERE o.gym_id = lead.gym_id AND o.actor_user_id = lead.actor_user_id AND o.held AND o.summary_of IS NULL
      ORDER BY o.id
      FOR UPDATE OF o
    )
    UPDATE owner_alerts AS a
    SET summary_of = ${leadId},
        next_try_at = CASE WHEN a.id = ${leadId} THEN a.next_try_at ELSE NULL END
    FROM run
    WHERE a.id = run.id AND EXISTS (SELECT 1 FROM run WHERE run.id = ${leadId})
    RETURNING a.id`;
  return rows.length > 0;
}

/** Sent to every owner, or given up on: no more tries. */
export async function alertDone(sql: Sql, id: string): Promise<void> {
  await sql`UPDATE owner_alerts SET next_try_at = NULL WHERE id = ${id}`;
}

/** Alerts past their days, deleted with their emails. */
export async function dropOld(sql: Sql): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    DELETE FROM owner_alerts WHERE created_at < now() - make_interval(days => ${OWNER_ALERT_KEEP_DAYS}) RETURNING id`;
  return rows.length;
}

export interface AlertRow {
  id: string;
  /** The summary whose email lists it: itself for the alert that sends one; null for an alert sent on its own. */
  summaryOf: string | null;
  gymId: string;
  actorUserId: string;
  actorName: string;
  browser: string | null;
  linkUntil: Date;
  stoppedAt: Date | null;
  stoppedBy: string | null;
  stoppedByName: string | null;
  /** The kept note it is about. */
  action: string;
  targetType: string | null;
  targetId: string | null;
  meta: Record<string, unknown>;
  at: Date;
}

interface AlertDbRow {
  id: string;
  summary_of: string | null;
  gym_id: string;
  actor_user_id: string;
  actor_name: string | null;
  browser: string | null;
  link_until: Date;
  stopped_at: Date | null;
  stopped_by: string | null;
  stopped_by_name: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  meta: Record<string, unknown> | null;
  at: Date;
}

const alertColumns = (r: AlertDbRow): AlertRow => ({
  id: r.id,
  summaryOf: r.summary_of,
  gymId: r.gym_id,
  actorUserId: r.actor_user_id,
  actorName: r.actor_name ?? "",
  browser: r.browser,
  linkUntil: r.link_until,
  stoppedAt: r.stopped_at,
  stoppedBy: r.stopped_by,
  stoppedByName: r.stopped_by_name,
  action: r.action,
  targetType: r.target_type,
  targetId: r.target_id,
  meta: r.meta ?? {},
  at: r.at,
});

/** An alert, or a summary's alerts, with the kept note each is about. */
const alertsWhere = (sql: SqlOrTx, where: PendingQuery<Row[]>) => sql<AlertDbRow[]>`
    SELECT a.id, a.summary_of, a.gym_id, a.actor_user_id, actor.display_name AS actor_name, a.browser, a.link_until, a.stopped_at,
           a.stopped_by, stopper.display_name AS stopped_by_name, l.action, l.target_type, l.target_id, l.meta, l.at
    FROM owner_alerts a
    JOIN audit_log l ON l.id = a.audit_id AND l.gym_id = a.gym_id
    JOIN users actor ON actor.id = a.actor_user_id
    LEFT JOIN users stopper ON stopper.id = a.stopped_by
    ${where}`;

export async function readAlert(sql: SqlOrTx, id: string): Promise<AlertRow | null> {
  const rows = await alertsWhere(sql, sql`WHERE a.id = ${id}`);
  return rows[0] === undefined ? null : alertColumns(rows[0]);
}

/** What one email is about: the alert alone, or every change its summary gathered. */
export interface AlertGroup {
  /** The changes listed, oldest first: at most OWNER_ALERT_SUMMARY_SHOWN, the first of each kind among them. */
  shown: AlertRow[];
  /** All of them, listed or not. */
  total: number;
  lastAt: Date;
  /** Every change's kind, once each. */
  actions: string[];
  /** The devices the changes were made on, once each, oldest first. */
  browsers: string[];
}

export async function readGroup(sql: SqlOrTx, alert: AlertRow): Promise<AlertGroup> {
  if (alert.summaryOf !== alert.id) {
    return { shown: [alert], total: 1, lastAt: alert.at, actions: [alert.action], browsers: alert.browser === null ? [] : [alert.browser] };
  }
  // The first change of each kind is listed before any repeat, so repeats never push a different change (a member
  // list downloaded) out of the email; then the rest, oldest first.
  const shown = await alertsWhere(
    sql,
    sql`WHERE a.id IN (
          SELECT k.id FROM (
            SELECT ka.id, kl.at, row_number() OVER (PARTITION BY kl.action ORDER BY kl.at, ka.id) AS nth
            FROM owner_alerts ka JOIN audit_log kl ON kl.id = ka.audit_id AND kl.gym_id = ka.gym_id
            WHERE ka.summary_of = ${alert.id}
          ) k
          ORDER BY k.nth = 1 DESC, k.at, k.id
          LIMIT ${OWNER_ALERT_SUMMARY_SHOWN})
        ORDER BY l.at, a.id`,
  );
  const [all] = await sql<{ total: number; last_at: Date | null; actions: string[] | null; browsers: string[] | null }[]>`
    SELECT count(*)::int AS total, max(l.at) AS last_at, array_agg(DISTINCT l.action) AS actions,
           (SELECT array_agg(b.browser ORDER BY b.first_at) FROM (
              SELECT browser, min(created_at) AS first_at FROM owner_alerts
              WHERE summary_of = ${alert.id} AND browser IS NOT NULL GROUP BY browser
            ) b) AS browsers
    FROM owner_alerts a JOIN audit_log l ON l.id = a.audit_id AND l.gym_id = a.gym_id
    WHERE a.summary_of = ${alert.id}`;
  const rows = shown.map(alertColumns);
  if (rows.length === 0 || all === undefined) return { shown: [alert], total: 1, lastAt: alert.at, actions: [alert.action], browsers: alert.browser === null ? [] : [alert.browser] };
  return { shown: rows, total: all.total, lastAt: all.last_at ?? alert.at, actions: all.actions ?? [alert.action], browsers: all.browsers ?? [] };
}

/** The owners an alert went to, with each one's link hash (made once: the same owner keeps the same link). */
export async function addRecipients(sql: Sql, alertId: string, owners: readonly { ownerUserId: string; tokenHash: string }[]): Promise<void> {
  if (owners.length === 0) return;
  await sql`
    INSERT INTO owner_alert_emails (alert_id, owner_user_id, token_hash)
    SELECT ${alertId}, r.owner_user_id, r.token_hash
    FROM jsonb_to_recordset(${sql.json(owners.map((o) => ({ owner_user_id: o.ownerUserId, token_hash: o.tokenHash })))})
      AS r(owner_user_id uuid, token_hash text)
    ON CONFLICT (alert_id, owner_user_id) DO NOTHING`;
}

/** Of these people, those KWAZO has blocked. */
export async function blockedAmong(sql: Sql, userIds: readonly string[]): Promise<Set<string>> {
  const rows = await sql<{ id: string }[]>`SELECT id FROM users WHERE id = ANY(${[...userIds]}::uuid[]) AND blocked_at IS NOT NULL`;
  return new Set(rows.map((r) => r.id));
}

/** The owners this alert's email has reached already. */
export async function reachedOwners(sql: Sql, alertId: string): Promise<Set<string>> {
  const rows = await sql<{ owner_user_id: string }[]>`
    SELECT owner_user_id FROM owner_alert_emails WHERE alert_id = ${alertId} AND sent_at IS NOT NULL`;
  return new Set(rows.map((r) => r.owner_user_id));
}

export async function markSent(sql: Sql, alertId: string, ownerUserId: string): Promise<void> {
  await sql`UPDATE owner_alert_emails SET sent_at = now() WHERE alert_id = ${alertId} AND owner_user_id = ${ownerUserId} AND sent_at IS NULL`;
}

/** A link, as its page shows it: the alert, whose link it is, whether that person is still an owner of the business. */
export interface LinkRow {
  alert: AlertRow;
  ownerUserId: string;
  stillOwner: boolean;
  /** KWAZO has closed the business (14b), or blocked that person (14e): the link shows and does nothing while it lasts. */
  shut: boolean;
  live: boolean;
}

async function linkRow(sql: SqlOrTx, tokenHash: string, lock: boolean): Promise<LinkRow | null> {
  const found = await sql<{ alert_id: string; owner_user_id: string; still_owner: boolean; shut: boolean; live: boolean }[]>`
    SELECT e.alert_id, e.owner_user_id, a.link_until > now() AS live,
           EXISTS (
             SELECT 1 FROM gym_staff s JOIN users u ON u.id = s.user_id
             WHERE s.gym_id = a.gym_id AND s.user_id = e.owner_user_id AND s.role = 'owner' AND u.status = 'active'
           ) AS still_owner,
           NOT EXISTS (SELECT 1 FROM gyms g WHERE g.id = a.gym_id AND g.status = 'active')
             OR EXISTS (SELECT 1 FROM users b WHERE b.id = e.owner_user_id AND b.blocked_at IS NOT NULL) AS shut
    FROM owner_alert_emails e JOIN owner_alerts a ON a.id = e.alert_id
    WHERE e.token_hash = ${tokenHash}
    ${lock ? sql`FOR UPDATE OF a` : sql``}`;
  const row = found[0];
  if (row === undefined) return null;
  const alert = await readAlert(sql, row.alert_id);
  return alert === null ? null : { alert, ownerUserId: row.owner_user_id, stillOwner: row.still_owner, shut: row.shut, live: row.live };
}

export async function readLink(sql: Sql, tokenHash: string): Promise<LinkRow | null> {
  return await linkRow(sql, tokenHash, false);
}

/** This wasn't me, in ONE transaction: once, while the link is live and its owner still one, the alert is marked stopped
 *  by them and every sign-in of the person who made the change ends — every browser and phone, with the phone's
 *  notification addresses. The person's account row is taken first, then the alert's, the order every ending of
 *  sign-ins and a refresh take it in: a refresh part-way through is waited out, and the sign-in it made is ended too.
 *  Pressed again, or by another owner after, nothing more is ended (they may have signed in again since). */
export async function stop(
  sql: Sql,
  tokenHash: string,
): Promise<{ kind: "unknown" } | { kind: "closed"; link: LinkRow } | { kind: "done"; link: LinkRow; justNow: boolean }> {
  return await sql.begin(async (tx) => {
    // Whose sign-ins would end: an alert's person never changes, so it is read before any lock.
    const [whose] = await tx<{ actor_user_id: string }[]>`
      SELECT a.actor_user_id FROM owner_alert_emails e JOIN owner_alerts a ON a.id = e.alert_id WHERE e.token_hash = ${tokenHash}`;
    if (whose === undefined) return { kind: "unknown" as const };
    await tx`SELECT 1 FROM users WHERE id = ${whose.actor_user_id} FOR UPDATE`;
    const link = await linkRow(tx, tokenHash, true);
    if (link === null) return { kind: "unknown" as const };
    if (link.alert.stoppedAt !== null) return { kind: "done" as const, link, justNow: false };
    if (!link.live || link.shut || !link.stillOwner) return { kind: "closed" as const, link };
    await tx`UPDATE owner_alerts SET stopped_at = now(), stopped_by = ${link.ownerUserId} WHERE id = ${link.alert.id}`;
    await tx`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ${link.alert.actorUserId} AND revoked_at IS NULL`;
    await tx`DELETE FROM push_tokens WHERE user_id = ${link.alert.actorUserId}`;
    await tx`
      INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
      VALUES (${link.ownerUserId}, ${link.alert.gymId}, 'org.owner_alert_signed_out', 'user', ${link.alert.actorUserId},
              ${tx.json({ alertId: link.alert.id, note: link.alert.action })})`;
    const after = await linkRow(tx, tokenHash, false);
    return { kind: "done" as const, link: after ?? link, justNow: true };
  });
}
