// PHONE NOTIFICATIONS: the only file that reads or writes `push_tokens` for sending, and the
// messages' `push_done_at` (ROADMAP Stage 5 item 18b-i).
import { APPLE_PUSH_AGREEMENT, BUSINESS_DOCUMENT_STORED, type PushPlatform } from "@app/shared";
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import type { PhoneKind, PushAddress } from "./sender.js";

type SqlOrTx = Sql | TransactionSql;

/** A sign-in that is still open on a phone: some refresh token of the family is neither ended nor
 *  out of date. Sign out and "signed in on another phone" both end the family. */
const LIVE_PHONE_FAMILY = (sql: SqlOrTx, userId: string, familyId: string, now: Date) => sql`
  EXISTS (
    SELECT 1 FROM refresh_tokens rt
    WHERE rt.user_id = ${userId} AND rt.family_id = ${familyId} AND rt.client = 'phone'
      AND rt.revoked_at IS NULL AND rt.expires_at > ${now}
  )`;

/** Keeps the phone's address for this person and this sign-in. An address another account held
 *  moves to this one (the same phone, somebody else signed in), and the sign-in's older address goes
 *  (Firebase or Apple gave the phone a new one). Nothing is kept for a sign-in that is not an open phone one. */
export async function saveToken(
  sql: Sql,
  input: { userId: string; familyId: string; token: string; platform: PushPlatform; now: Date },
): Promise<boolean> {
  const { userId, familyId, token, platform, now } = input;
  return sql.begin(async (tx) => {
    // The account's row first, the order a sign-in takes it in (`startPhoneSession`, then its addresses): kept last, by
    // the insert's own check, it met a sign-in the other way round and one of the two failed (the two passes, L8).
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR KEY SHARE`;
    // Two calls from one sign-in at once (two openings, two new addresses) end on one address.
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`push-family|${familyId}`}))`;
    const saved = await tx<{ token: string }[]>`
      INSERT INTO push_tokens (user_id, token, platform, family_id, last_seen_at)
      SELECT ${userId}, ${token}, ${platform}, ${familyId}, ${now}
      WHERE ${LIVE_PHONE_FAMILY(tx, userId, familyId, now)}
      ON CONFLICT (token) DO UPDATE
        SET user_id = EXCLUDED.user_id, family_id = EXCLUDED.family_id,
            platform = EXCLUDED.platform, last_seen_at = EXCLUDED.last_seen_at, failed_tries = 0, try_after = NULL
      RETURNING token`;
    if (saved.length === 0) return false;
    await tx`DELETE FROM push_tokens WHERE family_id = ${familyId} AND token <> ${token}`;
    // The person's addresses from sign-ins that have ended: nothing is sent to them, so none is kept.
    await tx`
      DELETE FROM push_tokens p
      WHERE p.user_id = ${userId} AND p.family_id <> ${familyId}
        AND NOT EXISTS (
          SELECT 1 FROM refresh_tokens rt
          WHERE rt.user_id = p.user_id AND rt.family_id = p.family_id AND rt.client = 'phone'
            AND rt.revoked_at IS NULL AND rt.expires_at > ${now}
        )`;
    return true;
  });
}

/** The kinds of phone notification, each with the person's own switch in Settings (Stage 5 19d). A
 *  training reminder's switch is its own row (`training_reminders`, 19e-i), read by its sender. */
export type PushKind = "gym_messages" | "places" | "comments" | "payments" | "training" | "streak" | "badges" | "summary";

/** Fixed kind→column map: the column name is never built from input. */
const SWITCH_COLUMN: Record<PushKind, string | null> = {
  gym_messages: "push_gym_messages",
  places: "push_places",
  comments: "push_comments",
  payments: "push_payments",
  training: null,
  streak: "push_streak",
  badges: "push_badges",
  summary: "push_summary",
};

type Fragment = PendingQuery<Row[]>;

/** An address `p` whose phone sign-in is still open. */
const LIVE_ADDRESS = (sql: SqlOrTx, now: Date): Fragment => sql`EXISTS (
  SELECT 1 FROM refresh_tokens rt
  WHERE rt.user_id = p.user_id AND rt.family_id = p.family_id AND rt.client = 'phone'
    AND rt.revoked_at IS NULL AND rt.expires_at > ${now})`;

/** Whether `userId` (a column of the run's own query) is told by the runs for this kind of phone, and may be now. An
 *  iPhone's runs take everybody with an iPhone signed in; Android's take everybody else, those with no phone among them,
 *  whose notices are taken off with no send. Nobody is in either while every address of theirs waits after a failure
 *  (`noteNotTaken`). `phones` undefined: both kinds in one run, for the tests of what a run says. */
export function inRunFor(sql: SqlOrTx, userId: Fragment, phones: PhoneKind | undefined, now: Date): Fragment {
  const iphone = sql`EXISTS (SELECT 1 FROM push_tokens p WHERE p.user_id = ${userId} AND p.platform <> 'android' AND ${LIVE_ADDRESS(sql, now)})`;
  const kind = phones === undefined ? sql`TRUE` : phones === "iphone" ? iphone : sql`NOT ${iphone}`;
  return sql`(${kind} AND NOT COALESCE((
    SELECT bool_and(COALESCE(p.try_after > ${now}, false)) FROM push_tokens p WHERE p.user_id = ${userId} AND ${LIVE_ADDRESS(sql, now)}), false))`;
}

/** Whether Apple may carry this business's own notifications today: the Data Processing Agreement names Apple from its
 *  version 2, so only once an owner accepted that version, or the day it takes effect for the business has come: the day
 *  its owners were emailed (15d), or the document's own for a business that never accepted an earlier one. A business that
 *  accepted version 1 and has been told nothing yet is not (the two passes, security H1). */
const APPLE_AGREED = (sql: SqlOrTx, gymId: string, now: Date): Fragment => {
  const document = BUSINESS_DOCUMENT_STORED.dataAgreement;
  const names = (version: Fragment) => sql`split_part(${version}, '.', 1)::int >= ${APPLE_PUSH_AGREEMENT.version}`;
  const today = sql`(${now}::timestamptz AT TIME ZONE g.timezone)::date`;
  return sql`EXISTS (
    SELECT 1 FROM gyms g WHERE g.id = ${gymId} AND (
      EXISTS (SELECT 1 FROM gym_business_agreements a WHERE a.gym_id = g.id AND a.document = ${document} AND ${names(sql`a.version`)})
      OR EXISTS (
        SELECT 1 FROM gym_business_notices n
        WHERE n.gym_id = g.id AND n.document = ${document} AND ${names(sql`n.version`)} AND n.sent_at IS NOT NULL AND n.takes_effect_on <= ${today})
      OR (${today} >= ${APPLE_PUSH_AGREEMENT.from}::date
          AND NOT EXISTS (SELECT 1 FROM gym_business_agreements a WHERE a.gym_id = g.id AND a.document = ${document}))))`;
};

/** The addresses a notification of this kind for this person may go to now: none while the person has
 *  switched that kind off, else only those given under a phone sign-in that is still open. On an iPhone this is
 *  the only check: Apple draws the notification itself, whoever is signed in there now (41j-ii). `gymId`: the business
 *  whose notification it is, whose agreement must let Apple carry it, and which sends none while Kd has it closed (14b); null for the person's own (training, badges). */
export async function liveTokens(sql: SqlOrTx, userId: string, now: Date, kind: PushKind, gymId: string | null): Promise<PushAddress[]> {
  const column = SWITCH_COLUMN[kind];
  const rows = await sql<{ token: string; platform: PushPlatform; family_id: string; failed_tries: number }[]>`
    SELECT p.token, p.platform, p.family_id, p.failed_tries FROM push_tokens p
    JOIN users u ON u.id = p.user_id
    WHERE p.user_id = ${userId} AND ${column === null ? sql`TRUE` : sql`u.${sql(column)}`}
      AND ${LIVE_ADDRESS(sql, now)}
      AND ${gymId === null ? sql`TRUE` : sql`(p.platform = 'android' OR ${APPLE_AGREED(sql, gymId, now)})
        AND EXISTS (SELECT 1 FROM gyms o WHERE o.id = ${gymId} AND o.status = 'active')`}`;
  return rows.map((row) => ({ token: row.token, platform: row.platform, familyId: row.family_id, failedTries: row.failed_tries }));
}

/** The longest an address waits after its service did not take a notification for it. */
const TRY_AGAIN_MOST_MINUTES = 240;

/** Its service did not take a notification for this address: it is asked again after 1, 2, 4 ... minutes, so a service
 *  that took one and answered too late does not show it every minute (the two passes, L7), and addresses that keep
 *  failing leave the run to the others (H2). The app opened there again clears it (`saveToken`). */
export async function noteNotTaken(sql: SqlOrTx, address: Pick<PushAddress, "token" | "familyId">, now: Date): Promise<void> {
  await sql`
    UPDATE push_tokens
    SET failed_tries = LEAST(failed_tries + 1, 20),
        try_after = ${now}::timestamptz + make_interval(mins => LEAST((2 ^ failed_tries)::int, ${TRY_AGAIN_MOST_MINUTES}))
    WHERE token = ${address.token} AND family_id = ${address.familyId}`;
}

/** Its service took one again. */
export async function noteTaken(sql: SqlOrTx, address: Pick<PushAddress, "token" | "familyId">): Promise<void> {
  await sql`UPDATE push_tokens SET failed_tries = 0, try_after = NULL WHERE token = ${address.token} AND family_id = ${address.familyId}`;
}

/** A notification of any kind reached one of the person's phones: kept with the two before it, so the
 *  streak reminder, badges and the summary give way to the others (19e-ii, `roomForNudge`). */
export async function noteReached(sql: SqlOrTx, userId: string, at: Date): Promise<void> {
  await sql`UPDATE users SET recent_pushes = (array_prepend(${at}::timestamptz, recent_pushes))[1:3] WHERE id = ${userId}`;
}

/** An address Firebase or Apple says no longer exists. Only for that person and the sign-in it was read under, so a late
 *  answer never removes one that has since moved to somebody else, or that the same person gave again by signing in again
 *  (the two passes, L5). */
export async function forgetToken(sql: SqlOrTx, userId: string, address: Pick<PushAddress, "token" | "familyId">): Promise<void> {
  await sql`DELETE FROM push_tokens WHERE token = ${address.token} AND user_id = ${userId} AND family_id = ${address.familyId}`;
}

export interface PendingPair {
  userId: string;
  gymId: string;
  gymName: string;
  userZone: string | null;
  gymZone: string;
  /** Some message waiting is unread, still in the inbox and recent enough to tell. */
  fresh: boolean;
  /** Where the next page starts after this pair: its oldest waiting message, to the microsecond. */
  mark: PairMark;
}

export interface PairMark {
  at: string;
  userId: string;
  gymId: string;
}

/** One page of (person, gym) with messages not yet handed to the notifications, oldest first, after
 *  `after`: the run pages on past pairs left for the morning, so they never hold up the rest. */
export async function pendingPairs(
  sql: SqlOrTx,
  input: { now: Date; since: Date; claimedBefore: Date; limit: number; after: PairMark | null; phones?: PhoneKind | undefined; gymIds?: readonly string[] | undefined },
): Promise<PendingPair[]> {
  const { now, since, claimedBefore, limit, after, phones, gymIds } = input;
  const rows = await sql<{ user_id: string; gym_id: string; gym_name: string; user_zone: string | null; gym_zone: string; fresh: boolean; first: string }[]>`
    SELECT x.user_id, x.gym_id, g.name AS gym_name, u.timezone AS user_zone, g.timezone AS gym_zone,
           bool_or(x.read_at IS NULL AND x.expires_at > ${now} AND x.sent_at >= ${since}) AS fresh,
           min(x.sent_at)::text AS first
    FROM gym_member_messages x
    JOIN users u ON u.id = x.user_id
    JOIN gyms g ON g.id = x.gym_id
    WHERE x.push_done_at IS NULL AND x.sent_at <= ${now}
      AND (x.push_claimed_at IS NULL OR x.push_claimed_at < ${claimedBefore})
      ${gymIds === undefined ? sql`` : sql`AND x.gym_id IN ${sql(gymIds)}`}
    GROUP BY x.user_id, x.gym_id, g.name, u.timezone, g.timezone
    HAVING ${inRunFor(sql, sql`x.user_id`, phones, now)}
      ${after === null ? sql`` : sql`AND (min(x.sent_at), x.user_id, x.gym_id) > (${after.at}::timestamptz, ${after.userId}::uuid, ${after.gymId}::uuid)`}
    ORDER BY min(x.sent_at), x.user_id, x.gym_id
    LIMIT ${limit}`;
  return rows.map((row) => ({
    userId: row.user_id,
    gymId: row.gym_id,
    gymName: row.gym_name,
    userZone: row.user_zone,
    gymZone: row.gym_zone,
    fresh: row.fresh,
    mark: { at: row.first, userId: row.user_id, gymId: row.gym_id },
  }));
}

/** The newest message still waiting to be read in this gym's inbox. */
export async function newestUnread(sql: SqlOrTx, userId: string, gymId: string, now: Date): Promise<string | null> {
  const rows = await sql<{ body: string }[]>`
    SELECT x.body FROM gym_member_messages x
    WHERE x.user_id = ${userId} AND x.gym_id = ${gymId} AND x.read_at IS NULL
      AND x.sent_at <= ${now} AND x.expires_at > ${now}
    ORDER BY x.sent_at DESC
    LIMIT 1`;
  return rows[0]?.body ?? null;
}

/** How long a run's claim holds a notification. A run that stops between taking it and finishing (the
 *  worker restarted, its process killed) leaves it owed, and past this the next run takes it again; a
 *  run's own send ends long before (Firebase is given 10 seconds an address). */
export const PUSH_CLAIM_MINUTES = 5;

/** Puts back a pair's messages that this run claimed and could not hand to Firebase, so the next run
 *  tries again while they are still fresh. */
export async function unclaim(sql: SqlOrTx, userId: string, gymId: string, claimedAt: Date): Promise<void> {
  await sql`
    UPDATE gym_member_messages SET push_claimed_at = NULL
    WHERE user_id = ${userId} AND gym_id = ${gymId} AND push_claimed_at = ${claimedAt} AND push_done_at IS NULL`;
}

/** Takes the pair's waiting messages, once: a second run at the same instant gets none back and sends
 *  nothing. They stay owed until `settle`. */
export async function claim(sql: SqlOrTx, userId: string, gymId: string, input: { now: Date; claimedAt: Date; claimedBefore: Date }): Promise<number> {
  const rows = await sql<{ id: string }[]>`
    UPDATE gym_member_messages SET push_claimed_at = ${input.claimedAt}
    WHERE user_id = ${userId} AND gym_id = ${gymId} AND push_done_at IS NULL AND sent_at <= ${input.now}
      AND (push_claimed_at IS NULL OR push_claimed_at < ${input.claimedBefore})
    RETURNING id`;
  return rows.length;
}

/** What this run took is handled: a phone has it, or nothing was still true to send. */
export async function settle(sql: SqlOrTx, userId: string, gymId: string, claimedAt: Date, now: Date): Promise<void> {
  await sql`
    UPDATE gym_member_messages SET push_done_at = ${now}, push_claimed_at = NULL
    WHERE user_id = ${userId} AND gym_id = ${gymId} AND push_claimed_at = ${claimedAt} AND push_done_at IS NULL`;
}
