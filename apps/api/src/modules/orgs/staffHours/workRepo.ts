// The classes and personal training sessions each person on the staff gave (spec Part 3 §19; ROADMAP Stage 2 item 32b-i).
//
// `overClasses` is the one place that decides what a class counts as, and `classWaits` which of them somebody is asked to
// look at. The summary, the items to review, one person's page, the menu's count and the Excel file all read them, so no
// two can disagree. Every statement carries the gym.
import type { PendingQuery, Row, Sql, TransactionSql } from "postgres";
import { ATTENDANCE_DUE_MINUTES, WORK_CLASS_STATES, WORK_HABIT_DAYS, type Teacher, type WorkClass, type WorkClassState } from "@app/shared";

type SqlOrTx = Sql | TransactionSql;

/** The gym and the days read, both ends in them, and the moment they are read at. */
export interface Span {
  gymId: string;
  from: string;
  to: string;
  now: Date;
}

/** Midnight in UTC, `days` from that day: the indexes hold the moment a class starts, and a day on either side covers every
 *  time zone. The day itself is always asked for too. */
const around = (sql: SqlOrTx, day: string, days: number) => sql`((${day}::date + ${days}::int)::timestamp AT TIME ZONE 'UTC')`;

/** Every taught class of these days that is over, and how it stands (`WORK_CLASS_STATES`). Left out: open gym, a class still
 *  running or to come, and one cancelled before it started. One on a day the business was closed stands by itself once
 *  somebody was marked Attended in it, or staff said it took place. */
const overClasses = (sql: SqlOrTx, s: Span, coachId: string | null = null) => sql`
  SELECT x.id, x.schedule_id, x.local_date, x.local_start_minute, x.minutes, x.starts_at, x.coach_user_id, x.covered_for_user_id, t.name,
         c.id IS NOT NULL AS closed, c.note AS closed_note, b.attended, b.no_shows, b.not_marked,
         x.starts_at + make_interval(mins => x.minutes + ${ATTENDANCE_DUE_MINUTES}::int) <= ${s.now}::timestamptz AND NOT x.attendance_left AS marks_due,
         CASE WHEN x.status = 'cancelled' THEN 'not_held'
              WHEN x.coach_user_id IS NULL AND x.confirmed_at IS NULL THEN 'no_coach'
              WHEN c.id IS NOT NULL AND x.confirmed_at IS NULL AND b.attended = 0 THEN 'closed_day'
              ELSE 'counted' END AS state
  FROM gym_class_sessions x
  JOIN gym_class_types t ON t.id = x.class_type_id AND t.gym_id = x.gym_id AND NOT t.open_gym
  LEFT JOIN gym_closures c ON c.gym_id = x.gym_id AND c.day = x.local_date
  CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE k.status = 'attended'))::int AS attended, (count(*) FILTER (WHERE k.status = 'no_show'))::int AS no_shows,
           (count(*) FILTER (WHERE k.status = 'booked'))::int AS not_marked
    FROM gym_class_bookings k WHERE k.gym_id = x.gym_id AND k.session_id = x.id AND k.status IN ('attended','no_show','booked')
  ) b
  WHERE x.gym_id = ${s.gymId} AND x.local_date BETWEEN ${s.from}::date AND ${s.to}::date
    AND x.starts_at >= ${around(sql, s.from, -1)} AND x.starts_at < ${around(sql, s.to, 2)}
    AND x.starts_at + make_interval(mins => x.minutes) <= ${s.now}::timestamptz
    AND (x.status = 'scheduled' OR x.confirmed_at IS NOT NULL) ${coachId === null ? sql`` : sql`AND x.coach_user_id = ${coachId}`}`;

/** Whether this business names coaches on its classes, and marks who attended them, in these days or the month before. One
 *  that does not is never asked to. */
const classHabits = (sql: SqlOrTx, s: Span) => sql`
  SELECT EXISTS (SELECT 1 FROM gym_class_sessions y WHERE y.gym_id = ${s.gymId} AND y.coach_user_id IS NOT NULL
                   AND y.starts_at >= ${around(sql, s.from, -WORK_HABIT_DAYS)} AND y.starts_at < ${around(sql, s.to, 2)}) AS names_coaches,
         EXISTS (SELECT 1 FROM gym_class_sessions y
                 WHERE y.gym_id = ${s.gymId} AND y.starts_at >= ${around(sql, s.from, -WORK_HABIT_DAYS)} AND y.starts_at < ${around(sql, s.to, 2)}
                   AND EXISTS (SELECT 1 FROM gym_class_bookings k WHERE k.gym_id = y.gym_id AND k.session_id = y.id AND k.status IN ('attended','no_show'))) AS marks_attendance`;

/** A class somebody is asked to look at: who taught it, whether it took place, or who attended. */
const classWaits = (sql: SqlOrTx) => sql`(
  (o.state = 'no_coach' AND h.names_coaches) OR o.state = 'closed_day'
  OR (o.state = 'counted' AND o.not_marked > 0 AND o.marks_due AND h.marks_attendance))`;

export interface ClassTotals {
  /** What counts for each coach. `attendees`: null where nobody is marked in any of their classes. */
  byCoach: Map<string, { classes: number; attendees: number | null }>;
  toReview: number;
  /** The day of the oldest of those; null for none. */
  firstDay: string | null;
  notHeld: number;
  noCoachAnywhere: number;
}

const earliest = (days: readonly (string | null)[]): string | null => days.reduce((a, b) => (a === null ? b : b === null || a < b ? a : b), null);

/** The classes of these days, added up by the database: everybody's, or one person's alone. */
export async function classTotals(sql: Sql, s: Span, coachId: string | null = null): Promise<ClassTotals> {
  const rows = await sql<{ coach_user_id: string | null; classes: number; attendees: number | null; to_review: number; first_day: string | null; not_held: number; no_coach: number }[]>`
    WITH h AS (${classHabits(sql, s)}), o AS MATERIALIZED (${overClasses(sql, s, coachId)})
    SELECT o.coach_user_id, (count(*) FILTER (WHERE o.state = 'counted'))::int AS classes,
           (sum(o.attended) FILTER (WHERE o.state = 'counted' AND o.attended + o.no_shows > 0))::int AS attendees,
           (count(*) FILTER (WHERE ${classWaits(sql)}))::int AS to_review, (min(o.local_date) FILTER (WHERE ${classWaits(sql)}))::text AS first_day,
           (count(*) FILTER (WHERE o.state = 'not_held'))::int AS not_held,
           (count(*) FILTER (WHERE o.state = 'no_coach' AND NOT h.names_coaches))::int AS no_coach
    FROM o CROSS JOIN h GROUP BY o.coach_user_id`;
  const byCoach = new Map<string, { classes: number; attendees: number | null }>();
  for (const r of rows) if (r.coach_user_id !== null && r.classes > 0) byCoach.set(r.coach_user_id, { classes: r.classes, attendees: r.attendees });
  const sum = (of: (r: (typeof rows)[number]) => number): number => rows.reduce((n, r) => n + of(r), 0);
  return {
    byCoach,
    toReview: sum((r) => r.to_review),
    firstDay: earliest(rows.map((r) => r.first_day)),
    notHeld: sum((r) => r.not_held),
    noCoachAnywhere: sum((r) => r.no_coach),
  };
}

/** Every personal training session `p` of these days that is over and was not cancelled in time or given back. */
export const overSessions = (sql: SqlOrTx, s: Span) => sql`
  p.gym_id = ${s.gymId} AND p.local_date BETWEEN ${s.from}::date AND ${s.to}::date
  AND p.starts_at >= ${around(sql, s.from, -1)} AND p.starts_at < ${around(sql, s.to, 2)}
  AND p.ends_at <= ${s.now}::timestamptz AND p.status IN ('booked','attended','no_show','late_cancelled')`;

/** Whether this business marks its sessions at all: one that does not is never asked to. */
export const marksSessions = (sql: SqlOrTx, s: Span) => sql`
  EXISTS (SELECT 1 FROM gym_pt_appointments y WHERE y.gym_id = ${s.gymId} AND y.status IN ('attended','no_show')
            AND y.starts_at >= ${around(sql, s.from, -WORK_HABIT_DAYS)} AND y.starts_at < ${around(sql, s.to, 2)})`;

export interface SessionSums {
  sessions: number;
  noShows: number;
  lateCancels: number;
  notMarked: number;
}
export interface SessionTotals {
  byTrainer: Map<string, SessionSums>;
  /** Over and marked neither way, where this business marks its sessions. */
  toReview: number;
  firstDay: string | null;
}

/** The personal training sessions of these days, added up by the database: everybody's, or one trainer's alone. */
export async function sessionTotals(sql: Sql, s: Span, trainerId: string | null = null): Promise<SessionTotals> {
  const rows = await sql<{ trainer_user_id: string | null; sessions: number; no_shows: number; late: number; not_marked: number; first_day: string | null; marks: boolean }[]>`
    SELECT p.trainer_user_id, (count(*) FILTER (WHERE p.status = 'attended'))::int AS sessions, (count(*) FILTER (WHERE p.status = 'no_show'))::int AS no_shows,
           (count(*) FILTER (WHERE p.status = 'late_cancelled'))::int AS late, (count(*) FILTER (WHERE p.status = 'booked'))::int AS not_marked,
           (min(p.local_date) FILTER (WHERE p.status = 'booked'))::text AS first_day, ${marksSessions(sql, s)} AS marks
    FROM gym_pt_appointments p WHERE ${overSessions(sql, s)} ${trainerId === null ? sql`` : sql`AND p.trainer_user_id = ${trainerId}`} GROUP BY p.trainer_user_id`;
  const byTrainer = new Map<string, SessionSums>();
  for (const r of rows) if (r.trainer_user_id !== null) byTrainer.set(r.trainer_user_id, { sessions: r.sessions, noShows: r.no_shows, lateCancels: r.late, notMarked: r.not_marked });
  const marked = rows[0]?.marks === true;
  return { byTrainer, toReview: marked ? rows.reduce((n, r) => n + r.not_marked, 0) : 0, firstDay: marked ? earliest(rows.map((r) => r.first_day)) : null };
}

interface RawClass {
  id: string;
  name: string;
  day: string;
  local_start_minute: number;
  minutes: number;
  schedule_id: string | null;
  coach_user_id: string | null;
  coach_name: string | null;
  covered_for: string | null;
  state: string;
  closed: boolean;
  closed_note: string | null;
  attended: number;
  no_shows: number;
  not_marked: number;
}

const CLASS = (sql: SqlOrTx) => sql`
  o.id, o.name, o.local_date::text AS day, o.local_start_minute, o.minutes, o.schedule_id, o.coach_user_id, u.display_name AS coach_name,
  f.display_name AS covered_for, o.state, o.closed, o.closed_note, o.attended, o.no_shows, o.not_marked`;
const NAMED = (sql: SqlOrTx) => sql`LEFT JOIN users u ON u.id = o.coach_user_id LEFT JOIN users f ON f.id = o.covered_for_user_id`;

function stateOf(text: string): WorkClassState {
  const state = WORK_CLASS_STATES.find((s) => s === text);
  if (state === undefined) throw new Error(`a class cannot stand as ${text}`);
  return state;
}

const toClass = (r: RawClass): WorkClass => ({
  id: r.id,
  name: r.name,
  day: r.day,
  startMinute: r.local_start_minute,
  minutes: r.minutes,
  slot: r.schedule_id,
  coach: r.coach_user_id === null || r.coach_name === null ? null : { userId: r.coach_user_id, name: r.coach_name },
  coveredFor: r.covered_for,
  state: stateOf(r.state),
  closed: r.closed ? { note: r.closed_note } : null,
  attended: r.attended,
  noShows: r.no_shows,
  notMarked: r.not_marked,
});

/** The classes somebody is asked to look at, oldest first, and how many there are. */
export async function classesToReview(sql: Sql, s: Span, limit: number): Promise<{ classes: WorkClass[]; total: number }> {
  const rows = await sql<(RawClass & { total: number })[]>`
    WITH h AS (${classHabits(sql, s)}), o AS MATERIALIZED (${overClasses(sql, s)})
    SELECT ${CLASS(sql)}, (count(*) OVER ())::int AS total
    FROM o CROSS JOIN h ${NAMED(sql)}
    WHERE ${classWaits(sql)} ORDER BY o.starts_at, o.id LIMIT ${limit}`;
  return { classes: rows.map(toClass), total: rows[0]?.total ?? 0 };
}

/** The classes staff said did not take place, newest first. */
export async function classesNotHeld(sql: Sql, s: Span, limit: number): Promise<WorkClass[]> {
  const rows = await sql<RawClass[]>`
    SELECT ${CLASS(sql)} FROM (${overClasses(sql, s)}) o ${NAMED(sql)} WHERE o.state = 'not_held' ORDER BY o.starts_at DESC, o.id LIMIT ${limit}`;
  return rows.map(toClass);
}

/** One person's classes, newest first: the ones that count, and the ones of theirs that do not. */
export async function classesOf(sql: Sql, s: Span, userId: string, limit: number): Promise<WorkClass[]> {
  const rows = await sql<RawClass[]>`
    SELECT ${CLASS(sql)} FROM (${overClasses(sql, s, userId)}) o ${NAMED(sql)} ORDER BY o.starts_at DESC, o.id LIMIT ${limit}`;
  return rows.map(toClass);
}

/** Who these people are here: their role, or that they left. */
export async function whoAre(
  sql: Sql,
  gymId: string,
  userIds: readonly string[],
): Promise<{ userId: string; name: string; role: string | null; roleName: string | null; coOwner: boolean; onStaff: boolean }[]> {
  if (userIds.length === 0) return [];
  const rows = await sql<{ id: string; display_name: string; role: string | null; role_name: string | null; co_owner: boolean; on_staff: boolean }[]>`
    SELECT u.id, u.display_name, s.role, s.role_name, COALESCE(s.role = 'owner' AND g.owner_user_id <> s.user_id, false) AS co_owner, s.user_id IS NOT NULL AS on_staff
    FROM users u JOIN gyms g ON g.id = ${gymId} LEFT JOIN gym_staff s ON s.gym_id = g.id AND s.user_id = u.id
    WHERE u.id = ANY(${[...userIds]}::uuid[])`;
  return rows.map((r) => ({ userId: r.id, name: r.display_name, role: r.role, roleName: r.role_name, coOwner: r.co_owner, onStaff: r.on_staff }));
}

/** Worked here without being on the staff now: coached a class, gave a session or recorded hours. */
const WORKED_HERE = (sql: SqlOrTx, gymId: string) => sql`(
  EXISTS (SELECT 1 FROM gym_class_sessions x WHERE x.gym_id = ${gymId} AND x.coach_user_id = u.id)
  OR EXISTS (SELECT 1 FROM gym_pt_appointments p WHERE p.gym_id = ${gymId} AND p.trainer_user_id = u.id)
  OR EXISTS (SELECT 1 FROM gym_staff_hours h WHERE h.gym_id = ${gymId} AND h.user_id = u.id))`;

/** Everybody who can be named as the one who taught a class that is over: the staff first, then people who worked here. */
export async function teachers(sql: Sql, gymId: string): Promise<Teacher[]> {
  const rows = await sql<{ id: string; display_name: string; on_staff: boolean }[]>`
    WITH here AS (
      SELECT user_id FROM gym_staff WHERE gym_id = ${gymId}
      UNION SELECT coach_user_id FROM gym_class_sessions WHERE gym_id = ${gymId} AND coach_user_id IS NOT NULL
      UNION SELECT trainer_user_id FROM gym_pt_appointments WHERE gym_id = ${gymId} AND trainer_user_id IS NOT NULL
      UNION SELECT user_id FROM gym_staff_hours WHERE gym_id = ${gymId}
    )
    SELECT u.id, u.display_name, s.user_id IS NOT NULL AS on_staff
    FROM here JOIN users u ON u.id = here.user_id LEFT JOIN gym_staff s ON s.gym_id = ${gymId} AND s.user_id = u.id
    WHERE u.status = 'active' OR s.user_id IS NOT NULL
    ORDER BY (s.user_id IS NULL), lower(u.display_name), u.id`;
  return rows.map((r) => ({ userId: r.id, name: r.display_name, onStaff: r.on_staff }));
}

/** Whether this person may be named as a class's coach: on the staff now, or worked here. */
export async function isTeacher(tx: TransactionSql, gymId: string, userId: string): Promise<boolean> {
  const rows = await tx`
    SELECT 1 FROM users u WHERE u.id = ${userId}
      AND (EXISTS (SELECT 1 FROM gym_staff s WHERE s.gym_id = ${gymId} AND s.user_id = u.id) OR (u.status = 'active' AND ${WORKED_HERE(tx, gymId)}))`;
  return rows.length > 0;
}

/** The name of somebody who coached a class or gave a session here; null for anybody else. */
export async function taughtHere(sql: Sql, gymId: string, userId: string): Promise<string | null> {
  const [row] = await sql<{ display_name: string }[]>`SELECT u.display_name FROM users u WHERE u.id = ${userId} AND ${WORKED_HERE(sql, gymId)}`;
  return row?.display_name ?? null;
}

// ── The file ────────────────────────────────────────────────────────────────

/** How many lines one read takes. */
export const WORK_FILE_PAGE = 500;
type After = { at: string; id: string } | null;
// As text: the driver would turn a timestamptz parameter into a JS Date and drop the microseconds.
const past = (sql: Sql, at: PendingQuery<Row[]>, id: PendingQuery<Row[]>, after: After) =>
  after === null ? sql`true` : sql`(${at}, ${id}) > (${after.at}::text::timestamptz, ${after.id}::uuid)`;

/** One page of every class that is over in these days, by day. */
export async function classFilePage(sql: Sql, s: Span, after: After): Promise<(WorkClass & { at: string })[]> {
  const rows = await sql<(RawClass & { at: string })[]>`
    SELECT ${CLASS(sql)}, o.starts_at::text AS at FROM (${overClasses(sql, s)}) o ${NAMED(sql)}
    WHERE ${past(sql, sql`o.starts_at`, sql`o.id`, after)} ORDER BY o.starts_at, o.id LIMIT ${WORK_FILE_PAGE}`;
  return rows.map((r) => ({ ...toClass(r), at: r.at }));
}

export interface SessionFileRow {
  id: string;
  at: string;
  day: string;
  startMinute: number;
  minutes: number;
  trainer: { userId: string; name: string } | null;
  status: "booked" | "attended" | "no_show" | "late_cancelled";
  markedBy: string | null;
}

/** One page of every personal training session that is over in these days, by day. */
export async function sessionFilePage(sql: Sql, s: Span, after: After): Promise<SessionFileRow[]> {
  const rows = await sql<
    { id: string; at: string; day: string; local_start_minute: number; minutes: number; trainer_user_id: string | null; trainer: string | null; status: SessionFileRow["status"]; marked_by: string | null }[]
  >`
    SELECT p.id, p.starts_at::text AS at, p.local_date::text AS day, p.local_start_minute, p.minutes, p.trainer_user_id, u.display_name AS trainer, p.status, m.display_name AS marked_by
    FROM gym_pt_appointments p LEFT JOIN users u ON u.id = p.trainer_user_id LEFT JOIN users m ON m.id = p.marked_by
    WHERE ${overSessions(sql, s)} AND ${past(sql, sql`p.starts_at`, sql`p.id`, after)} ORDER BY p.starts_at, p.id LIMIT ${WORK_FILE_PAGE}`;
  return rows.map((r) => ({
    id: r.id,
    at: r.at,
    day: r.day,
    startMinute: r.local_start_minute,
    minutes: r.minutes,
    trainer: r.trainer_user_id === null || r.trainer === null ? null : { userId: r.trainer_user_id, name: r.trainer },
    status: r.status,
    markedBy: r.marked_by,
  }));
}
