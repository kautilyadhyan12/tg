// PEOPLE'S OWN PICTURES, in the database (ROADMAP Stage 5 item 44d).
//
// `shownHere` is the one rule for whose picture may be shown at a business, and every read of one goes through it: the
// person is a live member there with an active account, and is not under 18 by the app's one answer.
import type { Sql, TransactionSql } from "postgres";
import { GYM_POST_REPORTS_TO_HIDE, type GymPostReportReason } from "@app/shared";
import { boardUnder18Sql } from "../../users/age.js";

type SqlOrTx = Sql | TransactionSql;

/** Who is asking: a member, who is shown nothing hidden, stopped or blocked but their own; or staff holding the tick. */
export type Reader = { member: string } | "staff";

/** The pictures that may be shown at this business, one row a person, with what stands in the way of each here. */
function shownHere(sql: SqlOrTx, gymId: string, at: Date) {
  return sql`
    SELECT p.id, p.user_id, p.storage_key, p.content_type,
           EXISTS (SELECT 1 FROM user_picture_holds h WHERE h.gym_id = ${gymId} AND h.picture_id = p.id) AS held,
           EXISTS (SELECT 1 FROM gym_post_stops s WHERE s.gym_id = ${gymId} AND s.user_id = p.user_id) AS stopped,
           u.display_name, u.email::text AS email, nullif(btrim(e.full_name), '') AS record_name
    FROM user_pictures p
    JOIN users u ON u.id = p.user_id AND u.status = 'active'
    JOIN gym_members m ON m.gym_id = ${gymId} AND m.user_id = p.user_id AND m.removed_at IS NULL
    LEFT JOIN gym_member_list_entries e ON e.gym_id = m.gym_id AND e.id = m.entry_id
    WHERE NOT ${boardUnder18Sql(sql, at.toISOString())}`;
}

/** Those of `p` (a row of `shownHere`) this reader is shown. */
function seenBy(sql: SqlOrTx, gymId: string, reader: Reader) {
  if (reader === "staff") return sql`true`;
  return sql`(p.user_id = ${reader.member} OR (
    NOT p.held AND NOT p.stopped
    AND NOT EXISTS (
      SELECT 1 FROM gym_post_blocks b
      WHERE b.gym_id = ${gymId} AND b.user_id = ${reader.member} AND b.blocked_user_id = p.user_id)))`;
}

export interface ShownPicture {
  userId: string;
  pictureId: string;
  held: boolean;
  stopped: boolean;
  /** This member has reported it here. */
  reported: boolean;
}

/** The pictures of these people this member is shown at this business. */
export async function picturesOf(sql: SqlOrTx, gymId: string, viewerId: string, userIds: readonly string[], at: Date): Promise<ShownPicture[]> {
  if (userIds.length === 0) return [];
  const rows = await sql<{ id: string; user_id: string; held: boolean; stopped: boolean; reported: boolean }[]>`
    SELECT p.id, p.user_id, p.held, p.stopped,
           EXISTS (SELECT 1 FROM user_picture_reports r WHERE r.gym_id = ${gymId} AND r.picture_id = p.id AND r.user_id = ${viewerId}) AS reported
    FROM (${shownHere(sql, gymId, at)}) p
    WHERE p.user_id = ANY (${[...new Set(userIds)]}::uuid[]) AND ${seenBy(sql, gymId, { member: viewerId })}`;
  return rows.map((r) => ({ userId: r.user_id, pictureId: r.id, held: r.held, stopped: r.stopped, reported: r.reported }));
}

export interface PictureFileRow {
  userId: string;
  storageKey: string;
  contentType: string;
}

/** One picture, for a reader who may be shown it here; null otherwise, whatever the reason. */
export async function pictureHere(sql: SqlOrTx, gymId: string, pictureId: string, reader: Reader, at: Date): Promise<PictureFileRow | null> {
  const rows = await sql<{ user_id: string; storage_key: string; content_type: string }[]>`
    SELECT p.user_id, p.storage_key, p.content_type FROM (${shownHere(sql, gymId, at)}) p
    WHERE p.id = ${pictureId} AND ${seenBy(sql, gymId, reader)}`;
  const r = rows[0];
  return r === undefined ? null : { userId: r.user_id, storageKey: r.storage_key, contentType: r.content_type };
}

/** One of this business's people's picture, for its staff. */
export async function pictureIdOf(sql: SqlOrTx, gymId: string, userId: string, at: Date): Promise<string | null> {
  const rows = await sql<{ id: string }[]>`SELECT p.id FROM (${shownHere(sql, gymId, at)}) p WHERE p.user_id = ${userId}`;
  return rows[0]?.id ?? null;
}

// ── THE PERSON'S OWN ──

export interface OwnPicture {
  id: string;
  pictureKey: string;
  storageKey: string;
  contentType: string;
}

export async function ownPicture(sql: SqlOrTx, userId: string): Promise<OwnPicture | null> {
  const rows = await sql<{ id: string; picture_key: string; storage_key: string; content_type: string }[]>`
    SELECT id, picture_key, storage_key, content_type FROM user_pictures WHERE user_id = ${userId}`;
  const r = rows[0];
  return r === undefined ? null : { id: r.id, pictureKey: r.picture_key, storageKey: r.storage_key, contentType: r.content_type };
}

/** Holds the person's account to the end of the transaction, so their picture is changed one request at a time and never
 *  added to an account being deleted. False when the account is not active. */
export async function lockPerson(tx: TransactionSql, userId: string): Promise<boolean> {
  const rows = await tx<{ ok: number }[]>`SELECT 1 AS ok FROM users WHERE id = ${userId} AND status = 'active' FOR UPDATE`;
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
}

export async function insertPicture(tx: TransactionSql, userId: string, p: NewPicture, at: Date): Promise<void> {
  await tx`
    INSERT INTO user_pictures (id, user_id, picture_key, storage_key, content_type, byte_size, width, height, created_at)
    VALUES (${p.id}, ${userId}, ${p.pictureKey}, ${p.storageKey}, ${p.contentType}, ${p.byteSize}, ${p.width}, ${p.height}, ${at})`;
}

/** Takes the person's picture away everywhere, with every report of it; its file's key, or null when they had none.
 *  `pictureId`: only that one, so a picture changed since it was looked at is never taken for it. */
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

// ── REPORTS ──

/** Holds the picture to the end of the transaction, so reports of it and the staff's Keep are taken one at a time. */
export async function holdPicture(tx: TransactionSql, pictureId: string): Promise<boolean> {
  const rows = await tx<{ ok: number }[]>`SELECT 1 AS ok FROM user_pictures WHERE id = ${pictureId} FOR UPDATE`;
  return rows.length > 0;
}

/** The person's one report of this picture here; made again, nothing changes. */
export async function insertReport(tx: TransactionSql, gymId: string, pictureId: string, userId: string, reason: GymPostReportReason, note: string | null, at: Date): Promise<void> {
  await tx`
    INSERT INTO user_picture_reports (gym_id, picture_id, user_id, reason, note, created_at)
    VALUES (${gymId}, ${pictureId}, ${userId}, ${reason}, ${note}, ${at})
    ON CONFLICT (gym_id, picture_id, user_id) DO NOTHING`;
}

const waiting = (sql: SqlOrTx, gymId: string, pictureId: string) =>
  sql`(SELECT count(*) FROM user_picture_reports r WHERE r.gym_id = ${gymId} AND r.picture_id = ${pictureId} AND r.closed_at IS NULL)`;

/** Hides the picture from this business's members once five reports of it are waiting here. */
export async function hideIfReported(tx: TransactionSql, gymId: string, pictureId: string, at: Date): Promise<void> {
  await tx`
    INSERT INTO user_picture_holds (gym_id, picture_id, created_at)
    SELECT ${gymId}, ${pictureId}, ${at} WHERE ${waiting(tx, gymId, pictureId)} >= ${GYM_POST_REPORTS_TO_HIDE}
    ON CONFLICT (gym_id, picture_id) DO NOTHING`;
}

/** Whether this person's report is on a picture now hidden from them: sent again after a lost reply, it is answered as
 *  the first was. */
export async function reportedHidden(sql: SqlOrTx, gymId: string, pictureId: string, userId: string): Promise<boolean> {
  const rows = await sql<{ ok: number }[]>`
    SELECT 1 AS ok FROM user_picture_reports r
    JOIN user_picture_holds h ON h.gym_id = r.gym_id AND h.picture_id = r.picture_id
    WHERE r.gym_id = ${gymId} AND r.picture_id = ${pictureId} AND r.user_id = ${userId}`;
  return rows.length > 0;
}

/** One value for exactly the reports of a picture here nobody has answered. */
const reportsMark = (sql: SqlOrTx) => sql`md5(coalesce(string_agg(a.id::text, ',' ORDER BY a.id), ''))`;

/** Answers the picture's open reports here, only while they are exactly the ones the staff were shown; how many. One
 *  statement, with the picture held (`holdPicture`), so one that lands meanwhile is neither compared nor answered. */
export async function closeReports(tx: TransactionSql, gymId: string, pictureId: string, shown: string, at: Date): Promise<number> {
  const rows = await tx<{ id: string }[]>`
    UPDATE user_picture_reports SET closed_at = ${at}
    WHERE gym_id = ${gymId} AND picture_id = ${pictureId} AND closed_at IS NULL
      AND (SELECT ${reportsMark(tx)} FROM user_picture_reports a WHERE a.gym_id = ${gymId} AND a.picture_id = ${pictureId} AND a.closed_at IS NULL) = ${shown}
    RETURNING id`;
  return rows.length;
}

export async function openReports(tx: TransactionSql, gymId: string, pictureId: string): Promise<number> {
  const rows = await tx<{ n: number }[]>`SELECT ${waiting(tx, gymId, pictureId)}::int AS n`;
  return rows[0]?.n ?? 0;
}

export async function showAgain(tx: TransactionSql, gymId: string, pictureId: string): Promise<void> {
  await tx`DELETE FROM user_picture_holds WHERE gym_id = ${gymId} AND picture_id = ${pictureId}`;
}

export interface ReportedPictureRow {
  pictureId: string;
  userId: string;
  displayName: string;
  email: string | null;
  recordName: string | null;
  hidden: boolean;
  stopped: boolean;
  reports: number;
  reportsMark: string;
  firstAt: Date;
  lastAt: Date;
  total: number;
}

const waitingHere = (sql: SqlOrTx, gymId: string) => sql`
  SELECT a.picture_id, count(*)::int AS reports, ${reportsMark(sql)} AS reports_mark, min(a.created_at) AS first_at, max(a.created_at) AS last_at
  FROM user_picture_reports a WHERE a.gym_id = ${gymId} AND a.closed_at IS NULL
  GROUP BY a.picture_id`;

/** The pictures with a report here nobody has answered, longest waiting first. */
export async function reportedPictures(sql: SqlOrTx, gymId: string, at: Date, limit: number): Promise<ReportedPictureRow[]> {
  const rows = await sql<
    { id: string; user_id: string; display_name: string; email: string | null; record_name: string | null; held: boolean; stopped: boolean; reports: number; reports_mark: string; first_at: Date; last_at: Date; total: number }[]
  >`
    SELECT p.id, p.user_id, p.display_name, p.email, p.record_name, p.held, p.stopped, r.reports, r.reports_mark, r.first_at, r.last_at, count(*) OVER ()::int AS total
    FROM (${waitingHere(sql, gymId)}) r
    JOIN (${shownHere(sql, gymId, at)}) p ON p.id = r.picture_id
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
    reports: r.reports,
    reportsMark: r.reports_mark,
    firstAt: r.first_at,
    lastAt: r.last_at,
    total: r.total,
  }));
}

/** How many pictures have a report here nobody has answered. */
export async function countReportedPictures(sql: SqlOrTx, gymId: string, at: Date): Promise<number> {
  const rows = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM (${waitingHere(sql, gymId)}) r JOIN (${shownHere(sql, gymId, at)}) p ON p.id = r.picture_id`;
  return rows[0]?.n ?? 0;
}

/** Why these pictures' open reports were made, by reason, and what was typed, oldest first, `limit` a picture. */
export async function openReasons(sql: SqlOrTx, gymId: string, pictureIds: readonly string[]): Promise<{ pictureId: string; reason: string; count: number }[]> {
  if (pictureIds.length === 0) return [];
  const rows = await sql<{ picture_id: string; reason: string; n: number }[]>`
    SELECT picture_id, reason, count(*)::int AS n FROM user_picture_reports
    WHERE gym_id = ${gymId} AND closed_at IS NULL AND picture_id = ANY (${[...pictureIds]}::uuid[])
    GROUP BY picture_id, reason`;
  return rows.map((r) => ({ pictureId: r.picture_id, reason: r.reason, count: r.n }));
}

export async function openNotes(sql: SqlOrTx, gymId: string, pictureIds: readonly string[], limit: number): Promise<{ pictureId: string; note: string }[]> {
  if (pictureIds.length === 0) return [];
  const rows = await sql<{ picture_id: string; note: string }[]>`
    SELECT picture_id, note FROM (
      SELECT picture_id, note, created_at, id, row_number() OVER (PARTITION BY picture_id ORDER BY created_at, id) AS rn
      FROM user_picture_reports
      WHERE gym_id = ${gymId} AND closed_at IS NULL AND note IS NOT NULL AND picture_id = ANY (${[...pictureIds]}::uuid[])
    ) r
    WHERE rn <= ${limit}
    ORDER BY picture_id, created_at, id`;
  return rows.map((r) => ({ pictureId: r.picture_id, note: r.note }));
}
