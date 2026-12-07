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

/** A refresh learns no new browser or phone once its account holds this many (12f round one, L1): a signed-in session
 *  cannot make the server keep an endless list of keys. A sign-in still adds its own; a known one is still kept fresh.
 *  Two refreshes at the same moment can pass it by one. */
export const KNOWN_BROWSERS_LEARNED_MOST = 20;

/** The phone app's one row for each account, standing for every sign-in from an app that sends no key of its own (the
 *  app before ROADMAP Stage 5 item 12f): no browser's or phone's key hashes to it. */
export const PHONE_APP_KEY_HASH = "0".repeat(64);

/** Whether an alert's device was told apart and was new to the account: a browser always, the phone app when it sent
 *  its own key. A phone app that sent none is told of each sign-in, and its email does not call the phone new. */
export const aboutANewDevice = (alert: { client: SignInAlertClient; keyHash: string }): boolean =>
  alert.client === "web" || alert.keyHash !== PHONE_APP_KEY_HASH;

/** A sign-in, as the alert needs it: the browser's or the phone's key (its SHA-256; null from a phone app that sends
 *  none), how, where, and the alert's own id and link hash, made before the transaction so the link can be worked out
 *  again from the id. */
export interface SignInSeen {
  keyHash: string | null;
  client: SignInAlertClient;
  method: SignInAlertMethod;
  device: string | null;
  alertId: string;
  tokenHash: string;
}

/** Called inside the sign-in's own transaction, under the account's row lock (auth/repo.ts `holdsAddress`), before the
 *  sign-in marks the account used, so two sign-ins of one account at once are told apart in turn. The browser is
 *  remembered; an alert is written when the account does not remember this browser, at most SIGN_IN_ALERTS_PER_DAY a
 *  day. Only an account's very first sign-in is quiet (`last_active_at` still empty): a new account's, or one a business
 *  made for somebody who had not signed in yet. An account signed in before with no browser remembered (signed out
 *  when this was built, or every browser past its days) is told. The phone app is a browser like any other when it sends
 *  its own key (12f); one that sends none (one row, `PHONE_APP_KEY_HASH`) is never known: each of its sign-ins after
 *  the first is told. The alert keeps the address the account has now, where it is sent. The alert's id, or null for
 *  none. */
export async function noteSignIn(tx: TransactionSql, userId: string, seen: SignInSeen): Promise<string | null> {
  const told = seen.keyHash !== null;
  const keyHash = seen.keyHash ?? PHONE_APP_KEY_HASH;
  const [found] = await tx<{ never: boolean; known: boolean; today: number }[]>`
    SELECT
      COALESCE((SELECT last_active_at IS NULL FROM users WHERE id = ${userId}), true) AS never,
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
  if (found.never || (told && found.known)) return null;
  await tx`
    INSERT INTO sign_in_alerts (id, user_id, key_hash, client, method, device, sent_to, token_hash, next_try_at, link_until)
    VALUES (${seen.alertId}, ${userId}, ${keyHash}, ${seen.client}, ${seen.method}, ${seen.device},
            (SELECT email FROM users WHERE id = ${userId}), ${seen.tokenHash},
            now() + interval '1 minute', now() + make_interval(days => ${SIGN_IN_ALERT_LINK_DAYS}))`;
  return seen.alertId;
}

/** A browser, or a phone with its own key, already signed in, on its refresh: remembered as this account's, quietly (it
 *  was signed in already, and told of then if it was new). A new one only while the account holds fewer than
 *  KNOWN_BROWSERS_LEARNED_MOST. Written at most once a day for each browser, and only while the sign-in the refresh
 *  made (`refreshTokenHash`) is still live: a No pressed between the refresh and this has ended it and forgotten the
 *  browser, and the browser stays forgotten. The account's row is taken lightly first, which waits out a No in flight
 *  (it holds the row for update). */
export async function learnBrowser(sql: Sql, userId: string, keyHash: string, refreshTokenHash: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR KEY SHARE`;
    await tx`
      INSERT INTO known_browsers (user_id, key_hash)
      SELECT ${userId}, ${keyHash}
      WHERE EXISTS (
        SELECT 1 FROM refresh_tokens WHERE user_id = ${userId} AND token_hash = ${refreshTokenHash} AND revoked_at IS NULL
      )
      AND (
        EXISTS (SELECT 1 FROM known_browsers WHERE user_id = ${userId} AND key_hash = ${keyHash})
        OR (SELECT count(*) FROM known_browsers WHERE user_id = ${userId}) < ${KNOWN_BROWSERS_LEARNED_MOST}
      )
      ON CONFLICT (user_id, key_hash) DO UPDATE SET last_seen_at = now()
      WHERE known_browsers.last_seen_at < now() - interval '1 day'`;
  });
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
  /** The address the account had when it signed in: where the email goes, and the account its page names. */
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
  SELECT a.id, a.user_id, a.sent_to, u.display_name, u.timezone, u.status, a.key_hash, a.client, a.method, a.device,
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
 *  marked and every sign-in of the account ends, every browser and phone, and the browser or phone it was about is
 *  forgotten, with every one first seen since the account's earliest alert still kept (12f round one and its re-check,
 *  H1): a stranger who swapped their key on a refresh, sent one only after a sign-in that sent none, or signed in again
 *  so that No is pressed on their newer email, is told again at every one. The account's browsers and phones from before
 *  stay remembered; one of its own first seen since is told once more. Pressed again, nothing more is ended (they may have signed in again since).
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
    await tx`
      DELETE FROM known_browsers
      WHERE user_id = ${alert.userId}
        AND (key_hash = ${alert.keyHash}
             OR first_seen_at >= (SELECT min(created_at) FROM sign_in_alerts WHERE user_id = ${alert.userId}))`;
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
