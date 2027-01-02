// The hours staff worked (spec Part 3 §19; ROADMAP Stage 2 item 32a-i): the only file that reads or writes
// `gym_staff_hours`, `gym_staff.records_hours` and `gyms.hours_week_start`. Every statement carries the gym, and
// every clock-in or clock-out carries the person whose own clock it is.
import type { Sql, TransactionSql } from "postgres";
import { gymClockFormatSchema, type GymClockFormat } from "@app/shared";

type SqlOrTx = Sql | TransactionSql;

/** The minutes an entry counts, each end cut to its whole minute, so the sum is the sum of the times shown. */
const minutesOf = (sql: SqlOrTx) =>
  sql`(extract(epoch FROM date_trunc('minute', h.clocked_out_at) - date_trunc('minute', h.clocked_in_at)) / 60)::int`;

export interface OpenEntry {
  id: string;
  clockedInAt: Date;
  workDay: string;
}

export interface GymClock {
  today: string;
  weekStart: number;
}

/** The business's own today, and the day its week starts. */
export async function gymClock(sql: SqlOrTx, gymId: string, now: Date): Promise<GymClock> {
  const [row] = await sql<{ today: string; week_start: number }[]>`
    SELECT ((${now}::timestamptz AT TIME ZONE timezone)::date)::text AS today, hours_week_start AS week_start
    FROM gyms WHERE id = ${gymId}`;
  if (row === undefined) throw new Error("the gym was read a moment ago and is gone");
  return { today: row.today, weekStart: row.week_start };
}

/** Whether they are on this gym's staff and record hours here, and their entry with no clock-out. */
export async function clockOf(sql: SqlOrTx, gymId: string, userId: string): Promise<{ onStaff: boolean; recordsHours: boolean; open: OpenEntry | null }> {
  const [staff] = await sql<{ records_hours: boolean }[]>`
    SELECT records_hours FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId}`;
  const [open] = await sql<{ id: string; clocked_in_at: Date; work_day: string }[]>`
    SELECT id, clocked_in_at, work_day::text AS work_day FROM gym_staff_hours
    WHERE gym_id = ${gymId} AND user_id = ${userId} AND clocked_out_at IS NULL`;
  return {
    onStaff: staff !== undefined,
    recordsHours: staff?.records_hours === true,
    open: open === undefined ? null : { id: open.id, clockedInAt: open.clocked_in_at, workDay: open.work_day },
  };
}

/** Starts an entry, only for somebody whose Records hours is on. One already open, or the same press sent again,
 *  starts nothing: both are the table's own unique indexes. */
export async function clockIn(sql: Sql, input: { gymId: string; userId: string; key: string; now: Date }): Promise<boolean> {
  const rows = await sql`
    INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clock_in_key)
    SELECT s.gym_id, s.user_id, (${input.now}::timestamptz AT TIME ZONE g.timezone)::date, ${input.now}, ${input.key}
    FROM gym_staff s JOIN gyms g ON g.id = s.gym_id
    WHERE s.gym_id = ${input.gymId} AND s.user_id = ${input.userId} AND s.records_hours
    ON CONFLICT DO NOTHING
    RETURNING id`;
  return rows.length > 0;
}

/** A finish as the business's own clock shows it: "2026-12-23", "17:00". */
export interface Finish {
  day: string;
  time: string;
}

export interface OwnEntry {
  clockedInAt: Date;
  workDay: string;
  clockFormat: GymClockFormat;
  /** Null while it has no clock-out. */
  finish: Finish | null;
}

/** One of this person's own entries here; null for anybody else's. */
export async function ownEntry(sql: SqlOrTx, gymId: string, userId: string, entryId: string): Promise<OwnEntry | null> {
  const [row] = await sql<{ clocked_in_at: Date; work_day: string; clock_format: string; out_day: string | null; out_time: string | null }[]>`
    SELECT h.clocked_in_at, h.work_day::text AS work_day, g.clock_format,
           to_char(h.clocked_out_at AT TIME ZONE g.timezone, 'YYYY-MM-DD') AS out_day, to_char(h.clocked_out_at AT TIME ZONE g.timezone, 'HH24:MI') AS out_time
    FROM gym_staff_hours h JOIN gyms g ON g.id = h.gym_id
    WHERE h.id = ${entryId} AND h.gym_id = ${gymId} AND h.user_id = ${userId}`;
  if (row === undefined) return null;
  return {
    clockedInAt: row.clocked_in_at,
    workDay: row.work_day,
    clockFormat: gymClockFormatSchema.parse(row.clock_format),
    finish: row.out_day === null || row.out_time === null ? null : { day: row.out_day, time: row.out_time },
  };
}

/** A typed finish as a moment, and as the business's clock shows that moment (not as typed where the clocks went past
 *  it). Postgres reads a time the clocks go back over as its second one, so the first after `clockedInAt` is looked
 *  for: zones go back by half an hour, an hour or two. */
export async function finishMoment(sql: SqlOrTx, gymId: string, typed: Finish, clockedInAt: Date): Promise<{ at: Date; finish: Finish }> {
  const [row] = await sql<{ at: Date; day: string; time: string }[]>`
    SELECT f.at, to_char(f.at AT TIME ZONE f.timezone, 'YYYY-MM-DD') AS day, to_char(f.at AT TIME ZONE f.timezone, 'HH24:MI') AS time
    FROM (
      SELECT t.timezone, COALESCE(
        (SELECT min(t.later - b.back) FROM unnest(ARRAY['0 minutes', '30 minutes', '1 hour', '2 hours']::interval[]) AS b(back)
         WHERE t.later - b.back > ${clockedInAt} AND (t.later - b.back) AT TIME ZONE t.timezone = t.wall), t.later) AS at
      FROM (
        SELECT timezone, ${typed.day}::date + ${typed.time}::time AS wall, (${typed.day}::date + ${typed.time}::time) AT TIME ZONE timezone AS later
        FROM gyms WHERE id = ${gymId}
      ) t
    ) f`;
  if (row === undefined) throw new Error("the gym was read a moment ago and is gone");
  return { at: row.at, finish: { day: row.day, time: row.time } };
}

/** Closes their own entry once: one already closed keeps the finish it has. */
export async function clockOut(sql: Sql, input: { gymId: string; userId: string; entryId: string; at: Date; addedLater: boolean }): Promise<boolean> {
  const rows = await sql`
    UPDATE gym_staff_hours SET clocked_out_at = ${input.at}, added_later = ${input.addedLater}
    WHERE id = ${input.entryId} AND gym_id = ${input.gymId} AND user_id = ${input.userId} AND clocked_out_at IS NULL
    RETURNING id`;
  return rows.length > 0;
}

export interface PersonTotals {
  userId: string;
  name: string;
  role: string | null;
  roleName: string | null;
  coOwner: boolean;
  onStaff: boolean;
  recordsHours: boolean;
  open: OpenEntry | null;
  /** The days worked, counted from the period's first (0), and each one's minutes, side by side. */
  offsets: number[];
  minutes: number[];
}

/** Everybody who records hours here, or worked in the period, or has an entry open: one row a person, the adding up
 *  done by the database. Staff first, by name, then people no longer on the staff. */
export async function totals(sql: Sql, gymId: string, from: string, to: string): Promise<PersonTotals[]> {
  const rows = await sql<
    {
      user_id: string;
      display_name: string;
      role: string | null;
      role_name: string | null;
      co_owner: boolean;
      on_staff: boolean;
      records_hours: boolean;
      open_id: string | null;
      open_at: Date | null;
      open_day: string | null;
      offsets: number[] | null;
      minutes: number[] | null;
    }[]
  >`
    WITH days AS (
      SELECT h.user_id, h.work_day - ${from}::date AS off, sum(${minutesOf(sql)})::int AS minutes
      FROM gym_staff_hours h
      WHERE h.gym_id = ${gymId} AND h.work_day BETWEEN ${from}::date AND ${to}::date AND h.clocked_out_at IS NOT NULL
      GROUP BY h.user_id, h.work_day
    ), worked AS (
      SELECT user_id, array_agg(off ORDER BY off) AS offsets, array_agg(minutes ORDER BY off) AS minutes FROM days GROUP BY user_id
    ), open AS (
      SELECT id, user_id, clocked_in_at, work_day FROM gym_staff_hours WHERE gym_id = ${gymId} AND clocked_out_at IS NULL
    ), staff AS (
      SELECT s.user_id, s.role, s.role_name, s.records_hours, (s.role = 'owner' AND g.owner_user_id <> s.user_id) AS co_owner
      FROM gym_staff s JOIN gyms g ON g.id = s.gym_id WHERE s.gym_id = ${gymId}
    ), listed AS (
      SELECT user_id FROM staff WHERE records_hours UNION SELECT user_id FROM worked UNION SELECT user_id FROM open
    )
    SELECT u.id AS user_id, u.display_name, s.role, s.role_name, COALESCE(s.co_owner, false) AS co_owner,
           s.user_id IS NOT NULL AS on_staff, COALESCE(s.records_hours, false) AS records_hours,
           o.id AS open_id, o.clocked_in_at AS open_at, o.work_day::text AS open_day, w.offsets, w.minutes
    FROM listed l
    JOIN users u ON u.id = l.user_id
    LEFT JOIN staff s ON s.user_id = l.user_id
    LEFT JOIN worked w ON w.user_id = l.user_id
    LEFT JOIN open o ON o.user_id = l.user_id
    ORDER BY (s.user_id IS NULL), lower(u.display_name), u.id`;
  return rows.map((r) => ({
    userId: r.user_id,
    name: r.display_name,
    role: r.role,
    roleName: r.role_name,
    coOwner: r.co_owner,
    onStaff: r.on_staff,
    recordsHours: r.records_hours,
    open: r.open_id === null || r.open_at === null || r.open_day === null ? null : { id: r.open_id, clockedInAt: r.open_at, workDay: r.open_day },
    offsets: r.offsets ?? [],
    minutes: r.minutes ?? [],
  }));
}

export interface EntryRow {
  id: string;
  workDay: string;
  clockedInAt: Date;
  clockedOutAt: Date | null;
  addedLater: boolean;
  minutes: number;
}

/** One person's entries in the period, oldest first. */
export async function entriesOf(sql: Sql, gymId: string, userId: string, from: string, to: string): Promise<EntryRow[]> {
  const rows = await sql<{ id: string; work_day: string; clocked_in_at: Date; clocked_out_at: Date | null; added_later: boolean; minutes: number | null }[]>`
    SELECT h.id, h.work_day::text AS work_day, h.clocked_in_at, h.clocked_out_at, h.added_later, ${minutesOf(sql)} AS minutes
    FROM gym_staff_hours h
    WHERE h.gym_id = ${gymId} AND h.user_id = ${userId} AND h.work_day BETWEEN ${from}::date AND ${to}::date
    ORDER BY h.clocked_in_at, h.id`;
  return rows.map((r) => ({
    id: r.id,
    workDay: r.work_day,
    clockedInAt: r.clocked_in_at,
    clockedOutAt: r.clocked_out_at,
    addedLater: r.added_later,
    minutes: r.minutes ?? 0,
  }));
}

/** Their name, for somebody on this gym's staff now or with hours kept here; null for anybody else. */
export async function personHere(sql: Sql, gymId: string, userId: string): Promise<string | null> {
  const [row] = await sql<{ display_name: string }[]>`
    SELECT u.display_name FROM users u
    WHERE u.id = ${userId}
      AND (EXISTS (SELECT 1 FROM gym_staff s WHERE s.gym_id = ${gymId} AND s.user_id = u.id)
        OR EXISTS (SELECT 1 FROM gym_staff_hours h WHERE h.gym_id = ${gymId} AND h.user_id = u.id))`;
  return row?.display_name ?? null;
}

/** Turns Records hours on or off for one of the gym's staff: "unchanged" where it already was, null where they are
 *  not on this gym's staff. */
export async function setRecordsHours(tx: TransactionSql, gymId: string, userId: string, on: boolean): Promise<"changed" | "unchanged" | null> {
  const [before] = await tx<{ records_hours: boolean }[]>`
    SELECT records_hours FROM gym_staff WHERE gym_id = ${gymId} AND user_id = ${userId} FOR NO KEY UPDATE`;
  if (before === undefined) return null;
  if (before.records_hours === on) return "unchanged";
  await tx`UPDATE gym_staff SET records_hours = ${on} WHERE gym_id = ${gymId} AND user_id = ${userId}`;
  return "changed";
}

/** Sets the day the business's week starts; false where it already was. */
export async function setWeekStart(tx: TransactionSql, gymId: string, weekStart: number): Promise<boolean> {
  const rows = await tx`
    UPDATE gyms SET hours_week_start = ${weekStart} WHERE id = ${gymId} AND hours_week_start <> ${weekStart} RETURNING id`;
  return rows.length > 0;
}
