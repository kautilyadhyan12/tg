// New sign-in alerts' reads and writes (migration 0267). Every read names its account by id, its alert by id or by its
// link's hash, and every account it reads is the alert's own.
import type { Sql, TransactionSql } from "postgres";
import {
  KNOWN_BROWSER_KEEP_DAYS,
  SIGN_IN_ALERT_KEEP_DAYS,
  SIGN_IN_ALERT_LINK_DAYS,
  SIGN_IN_ALERTS_PER_DAY,
  type SignInAlertClient,
  type SignInAlertMethod,
} from "@app/shared";

type SqlOrTx = Sql | TransactionSql;

/** The phone app's one row for each account, until the app keeps a key of its own (ROADMAP Stage 5 item 12f): no
 *  browser's key hashes to it. */
export const PHONE_APP_KEY_HASH = "0".repeat(64);

/** A sign-in, as the alert needs it: the browser's key (its SHA-256), how, where, and the alert's own id and link hash,
 *  made before the transaction so the link can be worked out again from the id. */
export interface SignInSeen {
  keyHash: string;
  client: SignInAlertClient;
  method: SignInAlertMethod;
  device: string | null;
  alertId: string;
  tokenHash: string;
}

/** Called inside the sign-in's own transaction, under the account's row lock (auth/repo.ts `holdsAddress`), so two
 *  sign-ins of one account at once are told apart in turn. The browser is remembered; an alert is written when the
 *  account has used another browser that is still remembered and not this one, at most SIGN_IN_ALERTS_PER_DAY a day.
 *  An account's first browser is learned quietly: a new account's, and one signed out when this was built. The phone
 *  app (one row, `PHONE_APP_KEY_HASH`) is never known: each of its sign-ins is told once the account has any row. The
 *  alert keeps the address the account has now, where it is sent. The alert's id, or null for none. */
export async function noteSignIn(tx: TransactionSql, userId: string, seen: SignInSeen): Promise<string | null> {
  const phone = seen.client === "phone";
  const keyHash = phone ? PHONE_APP_KEY_HASH : seen.keyHash;
  const [found] = await tx<{ had_other: boolean; had_any: boolean; known: boolean; today: number }[]>`
    SELECT
      EXISTS (
        SELECT 1 FROM known_browsers
        WHERE user_id = ${userId} AND key_hash <> ${keyHash}
          AND last_seen_at > now() - make_interval(days => ${KNOWN_BROWSER_KEEP_DAYS})
      ) AS had_other,
      EXISTS (
        SELECT 1 FROM known_browsers
        WHERE user_id = ${userId} AND last_seen_at > now() - make_interval(days => ${KNOWN_BROWSER_KEEP_DAYS})
      ) AS had_any,
      EXISTS (
        SELECT 1 FROM known_browsers
        WHERE user_id = ${userId} AND key_hash = ${keyHash}
          AND last_seen_at > now() - make_interval(days => ${KNOWN_BROWSER_KEEP_DAYS})
      ) AS known,
      (SELECT count(*)::int FROM sign_in_alerts WHERE user_id = ${userId} AND created_at > now() - interval '1 day') AS today`;
  await tx`
    INSERT INTO known_browsers (user_id, key_hash) VALUES (${userId}, ${keyHash})
    ON CONFLICT (user_id, key_hash) DO UPDATE SET last_seen_at = now()`;
  if (found === undefined || found.today >= SIGN_IN_ALERTS_PER_DAY) return null;
  if (phone ? !found.had_any : found.known || !found.had_other) return null;
  await tx`
    INSERT INTO sign_in_alerts (id, user_id, key_hash, client, method, device, sent_to, token_hash, next_try_at, link_until)
    VALUES (${seen.alertId}, ${userId}, ${keyHash}, ${seen.client}, ${seen.method}, ${seen.device},
            (SELECT email FROM users WHERE id = ${userId}), ${seen.tokenHash},
            now() + interval '1 minute', now() + make_interval(days => ${SIGN_IN_ALERT_LINK_DAYS}))`;
  return seen.alertId;
}

/** A browser already signed in, on its refresh: remembered as this account's, quietly (it was signed in already, and
 *  told of then if it was new). Written at most once a day for each browser. */
export async function learnBrowser(sql: Sql, userId: string, keyHash: string): Promise<void> {
  await sql`
    INSERT INTO known_browsers (user_id, key_hash) VALUES (${userId}, ${keyHash})
    ON CONFLICT (user_id, key_hash) DO UPDATE SET last_seen_at = now()
    WHERE known_browsers.last_seen_at < now() - interval '1 day'`;
}

/** The request's own first try: one statement, so the worker never takes the same alert. */
export async function takeForRequest(sql: Sql, alertId: string): Promise<boolean> {
  const rows = await sql<{ id: string }[]>`
    UPDATE sign_in_alerts SET tries = 1, next_try_at = now() + interval '5 minutes'
    WHERE id = ${alertId} AND tries = 0 AND sent_at IS NULL
    RETURNING id`;
  return rows.length > 0;
}

/** Alerts whose time has come, each taken with its next try set further off before it is sent: a retry, or a second
 *  run at once, never sends the same one twice (5 minutes, doubling, at most 6 hours). */
export async function takeDue(sql: Sql, limit: number): Promise<{ id: string; tries: number }[]> {
  return await sql<{ id: string; tries: number }[]>`
    WITH due AS (
      SELECT id FROM sign_in_alerts
      WHERE next_try_at <= now()
      ORDER BY next_try_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE sign_in_alerts AS a
    SET tries = a.tries + 1,
        next_try_at = now() + make_interval(mins => LEAST(5 * power(2, a.tries)::int, 360))
    FROM due WHERE a.id = due.id
    RETURNING a.id, a.tries`;
}

export interface AlertRow {
  id: string;
  userId: string;
  /** The account's address now, shown on the page; null once it has none. */
  email: string | null;
  /** The address the account had when it signed in, where the email goes. */
  sentTo: string | null;
  name: string | null;
  timeZone: string | null;
  active: boolean;
  keyHash: string;
  client: SignInAlertClient;
  method: SignInAlertMethod;
  device: string | null;
  at: Date;
  live: boolean;
  stoppedAt: Date | null;
}

interface AlertDbRow {
  id: string;
  user_id: string;
  email: string | null;
  sent_to: string | null;
  display_name: string | null;
  timezone: string | null;
  status: string;
  key_hash: string;
  client: SignInAlertClient;
  method: SignInAlertMethod;
  device: string | null;
  created_at: Date;
  live: boolean;
  stopped_at: Date | null;
}

const alertColumns = (r: AlertDbRow): AlertRow => ({
  id: r.id,
  userId: r.user_id,
  email: r.email,
  sentTo: r.sent_to,
  name: r.display_name,
  timeZone: r.timezone,
  active: r.status === "active",
  keyHash: r.key_hash,
  client: r.client,
  method: r.method,
  device: r.device,
  at: r.created_at,
  live: r.live,
  stoppedAt: r.stopped_at,
});

const selectAlert = (sql: SqlOrTx) => sql`
  SELECT a.id, a.user_id, u.email, a.sent_to, u.display_name, u.timezone, u.status, a.key_hash, a.client, a.method, a.device,
         a.created_at, a.link_until > now() AS live, a.stopped_at
  FROM sign_in_alerts a JOIN users u ON u.id = a.user_id`;

export async function readAlert(sql: SqlOrTx, id: string): Promise<AlertRow | null> {
  const rows = await sql<AlertDbRow[]>`${selectAlert(sql)} WHERE a.id = ${id}`;
  return rows[0] === undefined ? null : alertColumns(rows[0]);
}

export async function readLink(sql: Sql, tokenHash: string): Promise<AlertRow | null> {
  const rows = await sql<AlertDbRow[]>`${selectAlert(sql)} WHERE a.token_hash = ${tokenHash}`;
  return rows[0] === undefined ? null : alertColumns(rows[0]);
}

/** The email service took it: no more tries. */
export async function markSent(sql: Sql, id: string): Promise<void> {
  await sql`UPDATE sign_in_alerts SET sent_at = now(), next_try_at = NULL WHERE id = ${id}`;
}

/** Given up on, or nobody to send it to: no more tries. */
export async function alertDone(sql: Sql, id: string): Promise<void> {
  await sql`UPDATE sign_in_alerts SET next_try_at = NULL WHERE id = ${id}`;
}

/** No, in ONE transaction under the account's row lock and then the alert's: once, while the link is live, the alert is
 *  marked and every sign-in of the account ends, every browser and phone, and the browser it was about is forgotten, so
 *  a sign-in there again is told again. The account's other browsers stay remembered, and so does the phone app's row
 *  (each phone sign-in is told anyway). Pressed again, nothing more is ended (they may have signed in again since).
 *  The account's row first, as auth/repo.ts `waitOutRotations` takes it and in the order every sign-in does: a refresh
 *  part-way through has inserted its new token, which an ending that ran now would miss. */
export async function stop(
  sql: Sql,
  tokenHash: string,
): Promise<{ kind: "unknown" } | { kind: "closed" } | { kind: "done"; alert: AlertRow; justNow: boolean }> {
  return await sql.begin(async (tx) => {
    const owner = (await tx<{ user_id: string }[]>`SELECT user_id FROM sign_in_alerts WHERE token_hash = ${tokenHash}`)[0];
    if (owner === undefined) return { kind: "unknown" as const };
    await tx`SELECT 1 FROM users WHERE id = ${owner.user_id} FOR UPDATE`;
    const locked = await tx<{ id: string }[]>`
      SELECT id FROM sign_in_alerts WHERE token_hash = ${tokenHash} AND user_id = ${owner.user_id} FOR UPDATE`;
    const id = locked[0]?.id;
    const alert = id === undefined ? null : await readAlert(tx, id);
    if (alert === null) return { kind: "unknown" as const };
    if (alert.stoppedAt !== null) return { kind: "done" as const, alert, justNow: false };
    if (!alert.live) return { kind: "closed" as const };
    await tx`UPDATE sign_in_alerts SET stopped_at = now() WHERE id = ${alert.id}`;
    await tx`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = ${alert.userId} AND revoked_at IS NULL`;
    // The ended sign-ins' notification addresses: nothing is sent to them again.
    await tx`DELETE FROM push_tokens WHERE user_id = ${alert.userId}`;
    if (alert.client === "web") await tx`DELETE FROM known_browsers WHERE user_id = ${alert.userId} AND key_hash = ${alert.keyHash}`;
    const after = await readAlert(tx, alert.id);
    return { kind: "done" as const, alert: after ?? alert, justNow: true };
  });
}

/** Alerts past their days, and browsers not used for KNOWN_BROWSER_KEEP_DAYS, deleted. */
export async function dropOld(sql: Sql): Promise<{ alerts: number; browsers: number }> {
  const alerts = await sql`
    DELETE FROM sign_in_alerts WHERE created_at < now() - make_interval(days => ${SIGN_IN_ALERT_KEEP_DAYS})`;
  const browsers = await sql`
    DELETE FROM known_browsers WHERE last_seen_at < now() - make_interval(days => ${KNOWN_BROWSER_KEEP_DAYS})`;
  return { alerts: alerts.count, browsers: browsers.count };
}
