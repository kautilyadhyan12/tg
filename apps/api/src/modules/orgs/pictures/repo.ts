// PEOPLE'S OWN PICTURES, in the database (ROADMAP Stage 5 item 44d).
//
// `shownHere` is the one rule for whose picture may be shown at a business, and every read of one goes through it: the
// person is a live member there with an active account that Kd has not blocked (14e), and is not under 18 by the app's one
// answer.
import type { Sql, TransactionSql } from "postgres";
import { GYM_POST_REPORTS_TO_HIDE, type GymPostReportReason } from "@app/shared";
import { boardUnder18Sql } from "../../users/age.js";

type SqlOrTx = Sql | TransactionSql;

/** Who is asking: a member, who is shown nothing hidden, stopped or blocked but their own; or staff holding the tick. */
export type Reader = { member: string } | "staff";

/** The pictures that may be shown at this business, one row a person, with what stands in the way of each here: `held` while
 *  enough of its members have reported the person's, `stopped` while its staff have stopped them posting, and `asked` while a
 *  picture the check refused waits for these staff to allow it (44e). */
function shownHere(sql: SqlOrTx, gymId: string, at: Date) {
  return sql`
    SELECT p.id, p.user_id, p.storage_key, p.content_type,
           EXISTS (SELECT 1 FROM user_picture_holds h WHERE h.gym_id = ${gymId} AND h.user_id = p.user_id) AS held,
           EXISTS (SELECT 1 FROM gym_post_stops s WHERE s.gym_id = ${gymId} AND s.user_id = p.user_id) AS stopped,
           p.asked_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM user_picture_allows w WHERE w.gym_id = ${gymId} AND w.picture_id = p.id) AS asked, p.asked_at,
           u.display_name, u.email::text AS email, nullif(btrim(e.full_name), '') AS record_name
    FROM user_pictures p
    JOIN users u ON u.id = p.user_id AND u.status = 'active' AND u.blocked_at IS NULL
    JOIN gym_members m ON m.gym_id = ${gymId} AND m.user_id = p.user_id AND m.removed_at IS NULL
    LEFT JOIN gym_member_list_entries e ON e.gym_id = m.gym_id AND e.id = m.entry_id
    WHERE NOT ${boardUnder18Sql(sql, at.toISOString())}`;
}

/** Those of `p` (a row of `shownHere`) this reader is shown. */
function seenBy(sql: SqlOrTx, gymId: string, reader: Reader) {
  if (reader === "staff") return sql`true`;
  return sql`(p.user_id = ${reader.member} OR (
    NOT p.held AND NOT p.stopped AND NOT p.asked
    AND NOT EXISTS (
      SELECT 1 FROM gym_post_blocks b
      WHERE b.gym_id = ${gymId} AND b.user_id = ${reader.member} AND b.blocked_user_id = p.user_id)))`;
}

export interface ShownPicture {
  userId: string;
  pictureId: string;
  /** Hidden here until the staff decide: reported, or refused by the check. */
  held: boolean;
  stopped: boolean;
  /** This member has reported it here. */
  reported: boolean;
}

/** The pictures of these people this member is shown at this business. */
export async function picturesOf(sql: SqlOrTx, gymId: string, viewerId: string, userIds: readonly string[], at: Date): Promise<ShownPicture[]> {
  if (userIds.length === 0) return [];
  const rows = await sql<{ id: string; user_id: string; held: boolean; stopped: boolean; reported: boolean }[]>`
    SELECT p.id, p.user_id, p.held OR p.asked AS held, p.stopped,
           EXISTS (SELECT 1 FROM user_picture_reports r WHERE r.gym_id = ${gymId} AND r.picture_id = p.id AND r.user_id = ${viewerId}) AS reported
    FROM (${shownHere(sql, gymId, at)}) p
    WHERE p.user_id = ANY (${[...new Set(userIds)]}::uuid[]) AND ${seenBy(sql, gymId, { member: viewerId })}`;
  return rows.map((r) => ({ userId: r.user_id, pictureId: r.id, held: r.held, stopped: r.stopped, reported: r.reported }));
}

export interface PictureFileRow {
  userId: string;
  storageKey: string;
  contentType: string;
  /** It waits for this business's staff to allow it (44e). */
  asked: boolean;
  /** Enough members here have reported the person's picture; the staff have stopped them posting. */
  held: boolean;
  stopped: boolean;
}

/** One picture, for a reader who may be shown it here; null otherwise, whatever the reason. */
export async function pictureHere(sql: SqlOrTx, gymId: string, pictureId: string, reader: Reader, at: Date): Promise<PictureFileRow | null> {
  const rows = await sql<{ user_id: string; storage_key: string; content_type: string; asked: boolean; held: boolean; stopped: boolean }[]>`
    SELECT p.user_id, p.storage_key, p.content_type, p.asked, p.held, p.stopped FROM (${shownHere(sql, gymId, at)}) p
    WHERE p.id = ${pictureId} AND ${seenBy(sql, gymId, reader)}`;
  const r = rows[0];
  return r === undefined ? null : { userId: r.user_id, storageKey: r.storage_key, contentType: r.content_type, asked: r.asked, held: r.held, stopped: r.stopped };
}

/** One of this business's people's picture, for its staff. */
export async function pictureIdOf(sql: SqlOrTx, gymId: string, userId: string, at: Date): Promise<{ pictureId: string; asked: boolean; stopped: boolean } | null> {
  const rows = await sql<{ id: string; asked: boolean; stopped: boolean }[]>`SELECT p.id, p.asked, p.stopped FROM (${shownHere(sql, gymId, at)}) p WHERE p.user_id = ${userId}`;
  const r = rows[0];
  return r === undefined ? null : { pictureId: r.id, asked: r.asked, stopped: r.stopped };
}

// ── PICTURES THE CHECK REFUSED, WAITING FOR THE STAFF (44e) ──

export interface AskedPictureRow {
  pictureId: string;
  userId: string;
  displayName: string;
  email: string | null;
  recordName: string | null;
  askedAt: Date;
  total: number;
}

/** The pictures waiting for this business's staff, longest waiting first. Somebody stopped from posting is shown by letters
 *  whatever is chosen, so theirs waits until they are let back. */
export async function askedPictures(sql: SqlOrTx, gymId: string, at: Date, limit: number): Promise<AskedPictureRow[]> {
  const rows = await sql<{ id: string; user_id: string; display_name: string; email: string | null; record_name: string | null; asked_at: Date; total: number }[]>`
    SELECT p.id, p.user_id, p.display_name, p.email, p.record_name, p.asked_at, count(*) OVER ()::int AS total
    FROM (${shownHere(sql, gymId, at)}) p
    WHERE p.asked AND NOT p.stopped
    ORDER BY p.asked_at, p.id
    LIMIT ${limit}`;
  return rows.map((r) => ({ pictureId: r.id, userId: r.user_id, displayName: r.display_name, email: r.email, recordName: r.record_name, askedAt: r.asked_at, total: r.total }));
}

export async function countAskedPictures(sql: SqlOrTx, gymId: string, at: Date): Promise<number> {
  const rows = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM (${shownHere(sql, gymId, at)}) p WHERE p.asked AND NOT p.stopped`;
  return rows[0]?.n ?? 0;
}

/** This business's staff allow the picture for its own members; false when they had already. */
export async function allowPicture(tx: TransactionSql, gymId: string, pictureId: string, at: Date): Promise<boolean> {
  const rows = await tx<{ picture_id: string }[]>`
    INSERT INTO user_picture_allows (gym_id, picture_id, created_at) VALUES (${gymId}, ${pictureId}, ${at})
    ON CONFLICT (gym_id, picture_id) DO NOTHING RETURNING picture_id`;
  return rows.length === 1;
}

// ── THE PERSON'S OWN ──

export interface OwnPicture {
  id: string;
  pictureKey: string;
  storageKey: string;
  contentType: string;
  /** Asked of the staff (44e) and not allowed: at "all" the businesses that can answer, or at "some". */
  waiting: "all" | "some" | null;
}

/** The businesses whose staff can answer for this person's picture: they are a member, it is open and on a live plan (a
 *  lapsed one's staff can change nothing), and it has not stopped them posting (it shows their letters whatever is chosen). */
const canAnswer = (sql: SqlOrTx, userId: string) => sql`
  SELECT m.gym_id FROM gym_members m
  JOIN gyms g ON g.id = m.gym_id AND g.status = 'active'
  WHERE m.user_id = ${userId} AND m.removed_at IS NULL
    AND EXISTS (SELECT 1 FROM subscriptions s WHERE s.owner_type = 'gym' AND s.owner_id = m.gym_id AND s.status IN ('trialing','active','past_due'))
    AND NOT EXISTS (SELECT 1 FROM gym_post_stops t WHERE t.gym_id = m.gym_id AND t.user_id = m.user_id)`;

/** Whether there is anybody to ask about a picture the check refused. */
export async function hasStaffToAsk(sql: SqlOrTx, userId: string): Promise<boolean> {
  const rows = await sql<{ ok: boolean }[]>`SELECT EXISTS (${canAnswer(sql, userId)}) AS ok`;
  return rows[0]?.ok ?? false;
}

export async function ownPicture(sql: SqlOrTx, userId: string): Promise<OwnPicture | null> {
  const rows = await sql<{ id: string; picture_key: string; storage_key: string; content_type: string; waiting: "all" | "some" | null }[]>`
    SELECT p.id, p.picture_key, p.storage_key, p.content_type,
           CASE WHEN p.asked_at IS NULL OR a.places = a.allowed THEN NULL WHEN a.allowed = 0 THEN 'all' ELSE 'some' END AS waiting
    FROM user_pictures p
    CROSS JOIN LATERAL (
      SELECT count(*) AS places, count(w.gym_id) AS allowed
      FROM (${canAnswer(sql, userId)}) c LEFT JOIN user_picture_allows w ON w.gym_id = c.gym_id AND w.picture_id = p.id) a
    WHERE p.user_id = ${userId}`;
  const r = rows[0];
  return r === undefined ? null : { id: r.id, pictureKey: r.picture_key, storageKey: r.storage_key, contentType: r.content_type, waiting: r.waiting };
}

/** What a photo being sent under `pictureKey` finds: the person's picture now, how many they have ever had, and whether one of
 *  those was this very one. Any added or taken away since is a different answer, even where they had none before and none now. */
export interface PictureState {
  id: string | null;
  pictureKey: string | null;
  kept: number;
  again: boolean;
}

export async function pictureState(sql: SqlOrTx, userId: string, pictureKey: string): Promise<PictureState> {
  const rows = await sql<{ id: string | null; picture_key: string | null; kept: number; again: boolean }[]>`
    SELECT p.id, p.picture_key, k.kept, k.again
    FROM (SELECT count(*)::int AS kept, coalesce(bool_or(picture_key = ${pictureKey}), false) AS again FROM user_picture_keys WHERE user_id = ${userId}) k
    LEFT JOIN user_pictures p ON p.user_id = ${userId}`;
  const r = rows[0];
  return r === undefined ? { id: null, pictureKey: null, kept: 0, again: false } : { id: r.id, pictureKey: r.picture_key, kept: r.kept, again: r.again };
}

/** Holds the person's account to the end of the transaction, so their picture is changed one request at a time and never
 *  added to an account being deleted. A report of their picture names their account and does not wait for this. False when
 *  the account is not active. */
export async function lockPerson(tx: TransactionSql, userId: string): Promise<boolean> {
  const rows = await tx<{ ok: number }[]>`SELECT 1 AS ok FROM users WHERE id = ${userId} AND status = 'active' FOR NO KEY UPDATE`;
  return rows.length > 0;
}

/** Holds the person's account as a row that names it does, so that it is not purged under a report of their picture. Asked
 *  before the picture: the purge takes them in that order too. False when the account is not active. */
export async function holdAccount(tx: TransactionSql, userId: string): Promise<boolean> {
  const rows = await tx<{ ok: number }[]>`SELECT 1 AS ok FROM users WHERE id = ${userId} AND status = 'active' FOR KEY SHARE`;
  return rows.length > 0;
}

export interface NewPicture {
  id: string;
  pictureKey: string;
  storageKey: string;
  contentType: string;
  byteSize: number;
  width: number;
  height: number;
  /** The check refused it and its person asked the staff. */
  asked: boolean;
}

export async function insertPicture(tx: TransactionSql, userId: string, p: NewPicture, at: Date): Promise<void> {
  await tx`
    INSERT INTO user_pictures (id, user_id, picture_key, storage_key, content_type, byte_size, width, height, asked_at, created_at)
    VALUES (${p.id}, ${userId}, ${p.pictureKey}, ${p.storageKey}, ${p.contentType}, ${p.byteSize}, ${p.width}, ${p.height}, ${p.asked ? at : null}, ${at})`;
  await tx`INSERT INTO user_picture_keys (user_id, picture_key, created_at) VALUES (${userId}, ${p.pictureKey}, ${at})`;
}

/** Takes the person's picture away everywhere; its file's key, or null when they had none. The reports of it stand until each
 *  business's staff answer them. `pictureId`: only that one, so a picture changed since it was looked at is never taken for it. */
export async function deletePicture(tx: TransactionSql, userId: string, pictureId: string | null = null): Promise<string | null> {
  const only = pictureId === null ? tx`` : tx`AND id = ${pictureId}`;
  const rows = await tx<{ storage_key: string }[]>`DELETE FROM user_pictures WHERE user_id = ${userId} ${only} RETURNING storage_key`;
  return rows[0]?.storage_key ?? null;
}

/** The store keys of the newest pictures anybody has. */
export async function newestPictureKeys(sql: SqlOrTx, limit: number): Promise<string[]> {
  const rows = await sql<{ storage_key: string }[]>`SELECT storage_key FROM user_pictures ORDER BY created_at DESC, id LIMIT ${limit}`;
  return rows.map((r) => r.storage_key);
}

/** The people with a picture, or a photo on a post they wrote as a member, who look under 18 now, a day on the side of asking
 *  again (`boardUnder18Sql`). */
export async function photoOwnersUnder18(sql: SqlOrTx, at: Date): Promise<string[]> {
  const rows = await sql<{ user_id: string }[]>`
    SELECT p.user_id
    FROM (
      SELECT user_id FROM user_pictures
      UNION
      SELECT g.author_user_id FROM gym_post_photos ph JOIN gym_posts g ON g.gym_id = ph.gym_id AND g.id = ph.post_id WHERE g.by_member) p
    JOIN users u ON u.id = p.user_id AND u.status = 'active'
    WHERE ${boardUnder18Sql(sql, at.toISOString())}`;
  return rows.map((r) => r.user_id);
}

// ── REPORTS ──
//
// A report and a hold are one business's, and stand by the PERSON: somebody who changes their picture, or takes it away and
// adds it again, is still on the staff's list and still hidden there until the staff keep it or remove it.

/** Holds the picture to the end of the transaction, so reports of its person and the staff's Keep are taken one at a time.
 *  False when it is not there any more. */
export async function holdPicture(tx: TransactionSql, pictureId: string): Promise<boolean> {
  const rows = await tx<{ ok: number }[]>`SELECT 1 AS ok FROM user_pictures WHERE id = ${pictureId} FOR UPDATE`;
  return rows.length > 0;
}

/** The person's one report of this picture here; made again, nothing changes. Their open report of an earlier picture of the
 *  same person gives way to it, so that five open reports are always five people. */
export async function insertReport(tx: TransactionSql, gymId: string, picture: { id: string; userId: string }, reporterId: string, reason: GymPostReportReason, note: string | null, at: Date): Promise<void> {
  await tx`
    DELETE FROM user_picture_reports
    WHERE gym_id = ${gymId} AND person_user_id = ${picture.userId} AND user_id = ${reporterId} AND closed_at IS NULL AND picture_id <> ${picture.id}`;
  await tx`
    INSERT INTO user_picture_reports (gym_id, person_user_id, picture_id, user_id, reason, note, created_at)
    VALUES (${gymId}, ${picture.userId}, ${picture.id}, ${reporterId}, ${reason}, ${note}, ${at})
    ON CONFLICT (gym_id, picture_id, user_id) DO NOTHING`;
}

const waiting = (sql: SqlOrTx, gymId: string, personId: string) =>
  sql`(SELECT count(*) FROM user_picture_reports r WHERE r.gym_id = ${gymId} AND r.person_user_id = ${personId} AND r.closed_at IS NULL)`;

/** Hides the person's picture from this business's members once five reports are waiting here. */
export async function hideIfReported(tx: TransactionSql, gymId: string, personId: string, at: Date): Promise<void> {
  await tx`
    INSERT INTO user_picture_holds (gym_id, user_id, created_at)
    SELECT ${gymId}, ${personId}, ${at} WHERE ${waiting(tx, gymId, personId)} >= ${GYM_POST_REPORTS_TO_HIDE}
    ON CONFLICT (gym_id, user_id) DO NOTHING`;
}

/** Whether this person's report is on a picture now hidden from them: sent again after a lost reply, it is answered as
 *  the first was. */
export async function reportedHidden(sql: SqlOrTx, gymId: string, pictureId: string, reporterId: string): Promise<boolean> {
  const rows = await sql<{ ok: number }[]>`
    SELECT 1 AS ok FROM user_picture_reports r
    JOIN user_picture_holds h ON h.gym_id = r.gym_id AND h.user_id = r.person_user_id
    WHERE r.gym_id = ${gymId} AND r.picture_id = ${pictureId} AND r.user_id = ${reporterId}`;
  return rows.length > 0;
}

/** One value for exactly the reports of a person's picture here nobody has answered. */
const reportsMark = (sql: SqlOrTx) => sql`md5(coalesce(string_agg(a.id::text, ',' ORDER BY a.id), ''))`;

/** Answers the open reports of a person's picture here; how many. `shown`: only while they are exactly the ones the staff
 *  were shown. One statement, with the picture held (`holdPicture`), so one that lands meanwhile is neither compared nor
 *  answered. */
export async function closeReports(tx: TransactionSql, gymId: string, personId: string, at: Date, shown: string | null = null): Promise<number> {
  const seen =
    shown === null
      ? tx``
      : tx`AND (SELECT ${reportsMark(tx)} FROM user_picture_reports a WHERE a.gym_id = ${gymId} AND a.person_user_id = ${personId} AND a.closed_at IS NULL) = ${shown}`;
  const rows = await tx<{ id: string }[]>`
    UPDATE user_picture_reports SET closed_at = ${at}
    WHERE gym_id = ${gymId} AND person_user_id = ${personId} AND closed_at IS NULL ${seen}
    RETURNING id`;
  return rows.length;
}

export async function openReports(tx: TransactionSql, gymId: string, personId: string): Promise<number> {
  const rows = await tx<{ n: number }[]>`SELECT ${waiting(tx, gymId, personId)}::int AS n`;
  return rows[0]?.n ?? 0;
}

/** The staff have decided: this business's members see the person's picture, whichever it is, again. */
export async function endHold(tx: TransactionSql, gymId: string, personId: string): Promise<void> {
  await tx`DELETE FROM user_picture_holds WHERE gym_id = ${gymId} AND user_id = ${personId}`;
}

export interface ReportedPictureRow {
  pictureId: string;
  userId: string;
  displayName: string;
  email: string | null;
  recordName: string | null;
  hidden: boolean;
  stopped: boolean;
  /** An open report here is of a picture they had before this one. */
  changed: boolean;
  reports: number;
  reportsMark: string;
  firstAt: Date;
  lastAt: Date;
  total: number;
}

const waitingHere = (sql: SqlOrTx, gymId: string) => sql`
  SELECT a.person_user_id, count(*)::int AS reports, ${reportsMark(sql)} AS reports_mark, min(a.created_at) AS first_at, max(a.created_at) AS last_at,
         array_agg(a.picture_id) AS pictures
  FROM user_picture_reports a WHERE a.gym_id = ${gymId} AND a.closed_at IS NULL
  GROUP BY a.person_user_id`;

/** The pictures of people with a report here nobody has answered, longest waiting first. One the check refused is on the
 *  list of those alone until the staff allow it, where it is covered. */
export async function reportedPictures(sql: SqlOrTx, gymId: string, at: Date, limit: number): Promise<ReportedPictureRow[]> {
  const rows = await sql<
    { id: string; user_id: string; display_name: string; email: string | null; record_name: string | null; held: boolean; stopped: boolean; changed: boolean; reports: number; reports_mark: string; first_at: Date; last_at: Date; total: number }[]
  >`
    SELECT p.id, p.user_id, p.display_name, p.email, p.record_name, p.held, p.stopped, p.id <> ANY (r.pictures) AS changed,
           r.reports, r.reports_mark, r.first_at, r.last_at, count(*) OVER ()::int AS total
    FROM (${waitingHere(sql, gymId)}) r
    JOIN (${shownHere(sql, gymId, at)}) p ON p.user_id = r.person_user_id AND NOT p.asked
    ORDER BY r.first_at, p.id
    LIMIT ${limit}`;
  return rows.map((r) => ({
    pictureId: r.id,
    userId: r.user_id,
    displayName: r.display_name,
    email: r.email,
    recordName: r.record_name,
    hidden: r.held,
    stopped: r.stopped,
    changed: r.changed,
    reports: r.reports,
    reportsMark: r.reports_mark,
    firstAt: r.first_at,
    lastAt: r.last_at,
    total: r.total,
  }));
}

/** How many people's pictures have a report here nobody has answered. */
export async function countReportedPictures(sql: SqlOrTx, gymId: string, at: Date): Promise<number> {
  const rows = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM (${waitingHere(sql, gymId)}) r JOIN (${shownHere(sql, gymId, at)}) p ON p.user_id = r.person_user_id AND NOT p.asked`;
  return rows[0]?.n ?? 0;
}

/** Why these people's pictures were reported, by reason, and what was typed, oldest first, `limit` a person. */
export async function openReasons(sql: SqlOrTx, gymId: string, personIds: readonly string[]): Promise<{ personId: string; reason: string; count: number }[]> {
  if (personIds.length === 0) return [];
  const rows = await sql<{ person_user_id: string; reason: string; n: number }[]>`
    SELECT person_user_id, reason, count(*)::int AS n FROM user_picture_reports
    WHERE gym_id = ${gymId} AND closed_at IS NULL AND person_user_id = ANY (${[...personIds]}::uuid[])
    GROUP BY person_user_id, reason`;
  return rows.map((r) => ({ personId: r.person_user_id, reason: r.reason, count: r.n }));
}

export async function openNotes(sql: SqlOrTx, gymId: string, personIds: readonly string[], limit: number): Promise<{ personId: string; note: string }[]> {
  if (personIds.length === 0) return [];
  const rows = await sql<{ person_user_id: string; note: string }[]>`
    SELECT person_user_id, note FROM (
      SELECT person_user_id, note, created_at, id, row_number() OVER (PARTITION BY person_user_id ORDER BY created_at, id) AS rn
      FROM user_picture_reports
      WHERE gym_id = ${gymId} AND closed_at IS NULL AND note IS NOT NULL AND person_user_id = ANY (${[...personIds]}::uuid[])
    ) r
    WHERE rn <= ${limit}
    ORDER BY person_user_id, created_at, id`;
  return rows.map((r) => ({ personId: r.person_user_id, note: r.note }));
}
