// Owner alerts' reads and writes (migration 0265). Every read of an alert names its row by id or by its link's hash,
// and every person or business it reads is the alert's own.
import type { Sql, TransactionSql } from "postgres";
import { OWNER_ALERT_KEEP_DAYS, OWNER_ALERT_LINK_DAYS } from "@app/shared";
import { noteAlertsWritten } from "./scope.js";

type SqlOrTx = Sql | TransactionSql;

/** Written in the same step as the kept note it is about (orgs/repo.ts insertAudit), and kept for the request writing
 *  it, which sends it at once; the worker sends it a minute later if that request never did. */
export async function recordAlerts(tx: TransactionSql, notes: readonly { auditId: string; gymId: string; actorUserId: string }[]): Promise<void> {
  if (notes.length === 0) return;
  const rows = await tx<{ id: string }[]>`
    INSERT INTO owner_alerts (audit_id, gym_id, actor_user_id, next_try_at, link_until)
    SELECT n.audit_id, n.gym_id, n.actor_user_id, now() + interval '1 minute', now() + make_interval(days => ${OWNER_ALERT_LINK_DAYS})
    FROM jsonb_to_recordset(${tx.json(notes.map((n) => ({ audit_id: n.auditId, gym_id: n.gymId, actor_user_id: n.actorUserId })))})
      AS n(audit_id bigint, gym_id uuid, actor_user_id uuid)
    ON CONFLICT (audit_id) DO NOTHING
    RETURNING id`;
  noteAlertsWritten(rows.map((r) => r.id));
}

/** The alerts THIS request wrote (scope.ts), taken for its own first try with the browser it was made in: one
 *  statement, so the worker never takes the same one. */
export async function takeForRequest(sql: Sql, alertIds: string[], browser: string | null): Promise<string[]> {
  if (alertIds.length === 0) return [];
  const rows = await sql<{ id: string }[]>`
    UPDATE owner_alerts
    SET browser = ${browser}, tries = 1, next_try_at = now() + interval '5 minutes'
    WHERE id = ANY(${alertIds}::uuid[]) AND tries = 0
    RETURNING id`;
  return rows.map((r) => r.id);
}

/** Alerts whose time has come, each taken with its next try set further off before it is sent: a retry, or a second
 *  run at once, never sends the same one twice (5 minutes, doubling, at most 6 hours). */
export async function takeDue(sql: Sql, limit: number): Promise<{ id: string; tries: number }[]> {
  return await sql<{ id: string; tries: number }[]>`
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
    RETURNING a.id, a.tries`;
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

export async function readAlert(sql: SqlOrTx, id: string): Promise<AlertRow | null> {
  const rows = await sql<AlertDbRow[]>`
    SELECT a.id, a.gym_id, a.actor_user_id, actor.display_name AS actor_name, a.browser, a.link_until, a.stopped_at,
           a.stopped_by, stopper.display_name AS stopped_by_name, l.action, l.target_type, l.target_id, l.meta, l.at
    FROM owner_alerts a
    JOIN audit_log l ON l.id = a.audit_id AND l.gym_id = a.gym_id
    JOIN users actor ON actor.id = a.actor_user_id
    LEFT JOIN users stopper ON stopper.id = a.stopped_by
    WHERE a.id = ${id}`;
  return rows[0] === undefined ? null : alertColumns(rows[0]);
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
  live: boolean;
}

async function linkRow(sql: SqlOrTx, tokenHash: string, lock: boolean): Promise<LinkRow | null> {
  const found = await sql<{ alert_id: string; owner_user_id: string; still_owner: boolean; live: boolean }[]>`
    SELECT e.alert_id, e.owner_user_id, a.link_until > now() AS live,
           EXISTS (
             SELECT 1 FROM gym_staff s JOIN users u ON u.id = s.user_id
             WHERE s.gym_id = a.gym_id AND s.user_id = e.owner_user_id AND s.role = 'owner' AND u.status = 'active'
           ) AS still_owner
    FROM owner_alert_emails e JOIN owner_alerts a ON a.id = e.alert_id
    WHERE e.token_hash = ${tokenHash}
    ${lock ? sql`FOR UPDATE OF a` : sql``}`;
  const row = found[0];
  if (row === undefined) return null;
  const alert = await readAlert(sql, row.alert_id);
  return alert === null ? null : { alert, ownerUserId: row.owner_user_id, stillOwner: row.still_owner, live: row.live };
}

export async function readLink(sql: Sql, tokenHash: string): Promise<LinkRow | null> {
  return await linkRow(sql, tokenHash, false);
}

/** This wasn't me, in ONE transaction under the alert's row lock: once, while the link is live and its owner still
 *  one, the alert is marked stopped by them and every sign-in of the person who made the change ends — every browser
 *  and phone. Pressed again, or by another owner after, nothing more is ended (they may have signed in again since). */
export async function stop(
  sql: Sql,
  tokenHash: string,
): Promise<{ kind: "unknown" } | { kind: "closed"; link: LinkRow } | { kind: "done"; link: LinkRow; justNow: boolean }> {
  return await sql.begin(async (tx) => {
    const link = await linkRow(tx, tokenHash, true);
    if (link === null) return { kind: "unknown" as const };
    if (link.alert.stoppedAt !== null) return { kind: "done" as const, link, justNow: false };
    if (!link.live || !link.stillOwner) return { kind: "closed" as const, link };
    await tx`UPDATE owner_alerts SET stopped_at = now(), stopped_by = ${link.ownerUserId} WHERE id = ${link.alert.id}`;
    await tx`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ${link.alert.actorUserId} AND revoked_at IS NULL`;
    await tx`
      INSERT INTO audit_log (actor_user_id, gym_id, action, target_type, target_id, meta)
      VALUES (${link.ownerUserId}, ${link.alert.gymId}, 'org.owner_alert_signed_out', 'user', ${link.alert.actorUserId},
              ${tx.json({ alertId: link.alert.id, note: link.alert.action })})`;
    const after = await linkRow(tx, tokenHash, false);
    return { kind: "done" as const, link: after ?? link, justNow: true };
  });
}
