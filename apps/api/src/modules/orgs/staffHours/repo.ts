// The hours staff worked (spec Part 3 §19; ROADMAP Stage 2 items 32a-i and 32a-ii): the only file that reads or writes
// `gym_staff_hours`, its approvals and its corrections, `gym_staff.records_hours` and `gyms.hours_week_start`. Every
// statement carries the gym, every clock-in or clock-out the person whose own clock it is, and every correction the person
// whose hours they are.
import type { Sql, TransactionSql } from "postgres";
import { LONG_SHIFT_HOURS, MISSED_CLOCK_OUT_HOURS, gymClockFormatSchema, type GymClockFormat, type WallTime } from "@app/shared";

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

/** Whoever looks after everybody's hours: the owners, and whoever one gave `hours.manage`. No role but the owner's has it by
 *  default, so a NULL set is without it. */
const looksAfterHours = (sql: SqlOrTx) => sql`(s.role = 'owner' OR COALESCE(s.privileges @> ARRAY['hours.manage']::text[], false))`;

/** Whether they are on this gym's staff, record hours here and look after everybody's, and their entry with no clock-out. */
export async function clockOf(
  sql: SqlOrTx,
  gymId: string,
  userId: string,
): Promise<{ onStaff: boolean; recordsHours: boolean; looksAfterHours: boolean; open: OpenEntry | null }> {
  const [staff] = await sql<{ records_hours: boolean; looks_after: boolean }[]>`
    SELECT s.records_hours, ${looksAfterHours(sql)} AS looks_after FROM gym_staff s WHERE s.gym_id = ${gymId} AND s.user_id = ${userId}`;
  const [open] = await sql<{ id: string; clocked_in_at: Date; work_day: string }[]>`
    SELECT id, clocked_in_at, work_day::text AS work_day FROM gym_staff_hours
    WHERE gym_id = ${gymId} AND user_id = ${userId} AND clocked_out_at IS NULL`;
  return {
    onStaff: staff !== undefined,
    recordsHours: staff?.records_hours === true,
    looksAfterHours: staff?.looks_after === true,
    open: open === undefined ? null : { id: open.id, clockedInAt: open.clocked_in_at, workDay: open.work_day },
  };
}

/** One write to a person's hours here at a time, until this transaction ends: two that run into each other then wait in turn,
 *  instead of each for the other (0311's no-overlap rule). */
export async function holdPerson(tx: TransactionSql, gymId: string, userId: string): Promise<void> {
  await tx`SELECT pg_advisory_xact_lock(hashtext(${`staff-hours:${gymId}:${userId}`}))`;
}

/** Starts an entry, only for somebody whose Records hours is on. One already open, or the same press sent again,
 *  starts nothing: both are the table's own unique indexes. */
export async function clockIn(tx: TransactionSql, input: { gymId: string; userId: string; key: string; now: Date }): Promise<boolean> {
  const rows = await tx`
    INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clock_in_key)
    SELECT s.gym_id, s.user_id, (${input.now}::timestamptz AT TIME ZONE g.timezone)::date, ${input.now}, ${input.key}
    FROM gym_staff s JOIN gyms g ON g.id = s.gym_id
    WHERE s.gym_id = ${input.gymId} AND s.user_id = ${input.userId} AND s.records_hours
    ON CONFLICT DO NOTHING
    RETURNING id`;
  return rows.length > 0;
}

export interface OwnEntry {
  clockedInAt: Date;
  workDay: string;
  clockFormat: GymClockFormat;
  /** Null while it has no clock-out. */
  finish: WallTime | null;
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

/** A typed time as a moment, and as the business's clock shows that moment (not as typed where the clocks went past
 *  it). Postgres reads a time the clocks go back over as its second one, so the first is looked for, or for a finish the
 *  first `after` the clock-in: zones go back by half an hour, an hour or two. */
export async function momentOf(sql: SqlOrTx, gymId: string, typed: WallTime, after: Date | null): Promise<{ at: Date; shown: WallTime }> {
  const [row] = await sql<{ at: Date; day: string; time: string }[]>`
    SELECT f.at, to_char(f.at AT TIME ZONE f.timezone, 'YYYY-MM-DD') AS day, to_char(f.at AT TIME ZONE f.timezone, 'HH24:MI') AS time
    FROM (
      SELECT t.timezone, COALESCE(
        (SELECT min(t.later - b.back) FROM unnest(ARRAY['0 minutes', '30 minutes', '1 hour', '2 hours']::interval[]) AS b(back)
         WHERE (${after}::timestamptz IS NULL OR t.later - b.back > ${after}::timestamptz) AND (t.later - b.back) AT TIME ZONE t.timezone = t.wall), t.later) AS at
      FROM (
        SELECT timezone, ${typed.day}::date + ${typed.time}::time AS wall, (${typed.day}::date + ${typed.time}::time) AT TIME ZONE timezone AS later
        FROM gyms WHERE id = ${gymId}
      ) t
    ) f`;
  if (row === undefined) throw new Error("the gym was read a moment ago and is gone");
  return { at: row.at, shown: { day: row.day, time: row.time } };
}

/** Closes their own entry once: one already closed keeps the finish it has. */
export async function clockOut(tx: TransactionSql, input: { gymId: string; userId: string; entryId: string; at: Date; addedLater: boolean }): Promise<boolean> {
  const rows = await tx`
    UPDATE gym_staff_hours SET clocked_out_at = ${input.at}, added_later = ${input.addedLater}
    WHERE id = ${input.entryId} AND gym_id = ${input.gymId} AND user_id = ${input.userId} AND clocked_out_at IS NULL
    RETURNING id`;
  return rows.length > 0;
}

/** Whoever reads or approves, and whether they are an owner here. Nobody else approves their own hours, nor those of an
 *  owner or of anybody who looks after the hours as they do (`rulings/2027-01-02-32a-ii.md`). */
export interface Checker {
  userId: string;
  owner: boolean;
}

/** Leaves out the people whose hours only an owner approves, for a checker who is not one. */
const notAnOwners = (sql: SqlOrTx, gymId: string, checker: Checker) =>
  checker.owner
    ? sql``
    : sql`AND h.user_id <> ${checker.userId} AND h.user_id <> ALL (ARRAY(SELECT s.user_id FROM gym_staff s WHERE s.gym_id = ${gymId} AND ${looksAfterHours(sql)}))`;

/** The shifts this checker may approve in the period: closed, not approved, and not for an owner alone. */
const waitingWhere = (sql: SqlOrTx, gymId: string, from: string, to: string, checker: Checker, personId: string | null) => sql`
  h.gym_id = ${gymId} AND h.work_day BETWEEN ${from}::date AND ${to}::date AND h.clocked_out_at IS NOT NULL AND h.approval_id IS NULL
  ${notAnOwners(sql, gymId, checker)}
  ${personId === null ? sql`` : sql`AND h.user_id = ${personId}`}`;

/** One word for exactly these shifts at exactly these times: what was on the screen, held against what is there when
 *  Approve is pressed. */
const markOf = (sql: SqlOrTx) =>
  sql`md5(string_agg(h.id::text || ' ' || extract(epoch FROM h.clocked_in_at)::text || ' ' || extract(epoch FROM h.clocked_out_at)::text, ',' ORDER BY h.id))`;

/** A shift to look at before it is approved: a finish typed in later, a correction, or a long one. */
const worthALook = (sql: SqlOrTx) => sql`(h.added_later OR ${minutesOf(sql)} >= ${LONG_SHIFT_HOURS * 60}
  OR EXISTS (SELECT 1 FROM gym_staff_hours_changes c WHERE c.entry_id = h.id AND c.gym_id = h.gym_id))`;

export interface PersonTotals {
  userId: string;
  name: string;
  role: string | null;
  roleName: string | null;
  coOwner: boolean;
  onStaff: boolean;
  recordsHours: boolean;
  looksAfterHours: boolean;
  open: OpenEntry | null;
  /** The days worked, counted from the period's first (0), and each one's minutes, side by side. */
  offsets: number[];
  minutes: number[];
  /** Shifts not approved yet, their minutes, and how many of them are worth a look first. */
  waiting: { entries: number; minutes: number; check: number };
}

/** Everybody who records hours here, or worked in the period, had hours removed from it, or has an entry open: one
 *  row a person, the adding up done by the database. Staff first, by name, then people no longer on the staff. `mark`:
 *  what this checker may approve of it, read in the same statement; null when nothing waits. */
export async function totals(sql: Sql, gymId: string, from: string, to: string, checker: Checker): Promise<{ people: PersonTotals[]; mark: string | null }> {
  const rows = await sql<
    {
      user_id: string;
      display_name: string;
      role: string | null;
      role_name: string | null;
      co_owner: boolean;
      on_staff: boolean;
      records_hours: boolean;
      looks_after: boolean;
      open_id: string | null;
      open_at: Date | null;
      open_day: string | null;
      offsets: number[] | null;
      minutes: number[] | null;
      waiting_entries: number | null;
      waiting_minutes: number | null;
      waiting_check: number | null;
      mark: string | null;
    }[]
  >`
    WITH days AS (
      SELECT h.user_id, h.work_day - ${from}::date AS off, sum(${minutesOf(sql)})::int AS minutes
      FROM gym_staff_hours h
      WHERE h.gym_id = ${gymId} AND h.work_day BETWEEN ${from}::date AND ${to}::date AND h.clocked_out_at IS NOT NULL
      GROUP BY h.user_id, h.work_day
    ), worked AS (
      SELECT user_id, array_agg(off ORDER BY off) AS offsets, array_agg(minutes ORDER BY off) AS minutes FROM days GROUP BY user_id
    ), waits AS (
      SELECT h.user_id, count(*)::int AS entries, sum(${minutesOf(sql)})::int AS minutes, (count(*) FILTER (WHERE ${worthALook(sql)}))::int AS check_first
      FROM gym_staff_hours h
      WHERE h.gym_id = ${gymId} AND h.work_day BETWEEN ${from}::date AND ${to}::date AND h.clocked_out_at IS NOT NULL AND h.approval_id IS NULL
      GROUP BY h.user_id
    ), marked AS (
      SELECT ${markOf(sql)} AS mark FROM gym_staff_hours h WHERE ${waitingWhere(sql, gymId, from, to, checker, null)}
    ), open AS (
      SELECT id, user_id, clocked_in_at, work_day FROM gym_staff_hours WHERE gym_id = ${gymId} AND clocked_out_at IS NULL
    ), staff AS (
      SELECT s.user_id, s.role, s.role_name, s.records_hours, ${looksAfterHours(sql)} AS looks_after, (s.role = 'owner' AND g.owner_user_id <> s.user_id) AS co_owner
      FROM gym_staff s JOIN gyms g ON g.id = s.gym_id WHERE s.gym_id = ${gymId}
    ), listed AS (
      SELECT user_id FROM staff WHERE records_hours UNION SELECT user_id FROM worked UNION SELECT user_id FROM open
      UNION SELECT user_id FROM gym_staff_hours_changes WHERE gym_id = ${gymId} AND kind = 'removed' AND work_day BETWEEN ${from}::date AND ${to}::date
    )
    SELECT u.id AS user_id, u.display_name, s.role, s.role_name, COALESCE(s.co_owner, false) AS co_owner,
           s.user_id IS NOT NULL AS on_staff, COALESCE(s.records_hours, false) AS records_hours, COALESCE(s.looks_after, false) AS looks_after,
           o.id AS open_id, o.clocked_in_at AS open_at, o.work_day::text AS open_day, w.offsets, w.minutes,
           a.entries AS waiting_entries, a.minutes AS waiting_minutes, a.check_first AS waiting_check, (SELECT mark FROM marked) AS mark
    FROM listed l
    JOIN users u ON u.id = l.user_id
    LEFT JOIN staff s ON s.user_id = l.user_id
    LEFT JOIN worked w ON w.user_id = l.user_id
    LEFT JOIN open o ON o.user_id = l.user_id
    LEFT JOIN waits a ON a.user_id = l.user_id
    ORDER BY (s.user_id IS NULL), lower(u.display_name), u.id`;
  const people = rows.map((r) => ({
    userId: r.user_id,
    name: r.display_name,
    role: r.role,
    roleName: r.role_name,
    coOwner: r.co_owner,
    onStaff: r.on_staff,
    recordsHours: r.records_hours,
    looksAfterHours: r.looks_after,
    open: r.open_id === null || r.open_at === null || r.open_day === null ? null : { id: r.open_id, clockedInAt: r.open_at, workDay: r.open_day },
    offsets: r.offsets ?? [],
    minutes: r.minutes ?? [],
    waiting: { entries: r.waiting_entries ?? 0, minutes: r.waiting_minutes ?? 0, check: r.waiting_check ?? 0 },
  }));
  return { people, mark: rows[0]?.mark ?? null };
}

/** Who made a correction, when and why, and the times before it: null for hours added whole. */
export interface EntryChange {
  by: string;
  at: Date;
  reason: string;
  was: { clockedInAt: Date; clockedOutAt: Date | null } | null;
}

export interface EntryRow {
  id: string;
  workDay: string;
  clockedInAt: Date;
  clockedOutAt: Date | null;
  addedLater: boolean;
  minutes: number;
  approved: boolean;
  approvedBy: string | null;
}

/** One person's entries in the period, oldest first. `waiting`: what this checker may
 *  approve of them, read in the same statement; null when nothing waits, or nobody is approving (`checker` null). */
export async function entriesOf(
  sql: Sql,
  gymId: string,
  userId: string,
  from: string,
  to: string,
  checker: Checker | null,
): Promise<{ entries: EntryRow[]; waiting: { mark: string; entries: number; minutes: number } | null }> {
  const rows = await sql<
    {
      id: string;
      work_day: string;
      clocked_in_at: Date;
      clocked_out_at: Date | null;
      added_later: boolean;
      minutes: number | null;
      approved: boolean;
      approved_by: string | null;
      mark: string | null;
      waiting_entries: number;
      waiting_minutes: number | null;
    }[]
  >`
    WITH waits AS (
      SELECT ${markOf(sql)} AS mark, count(*)::int AS entries, sum(${minutesOf(sql)})::int AS minutes
      FROM gym_staff_hours h WHERE ${checker === null ? sql`false` : waitingWhere(sql, gymId, from, to, checker, userId)}
    )
    SELECT h.id, h.work_day::text AS work_day, h.clocked_in_at, h.clocked_out_at, h.added_later, ${minutesOf(sql)} AS minutes,
           h.approval_id IS NOT NULL AS approved, p.display_name AS approved_by,
           w.mark, w.entries AS waiting_entries, w.minutes AS waiting_minutes
    FROM gym_staff_hours h
    CROSS JOIN waits w
    LEFT JOIN gym_staff_hours_approvals a ON a.id = h.approval_id AND a.gym_id = h.gym_id
    LEFT JOIN users p ON p.id = a.approved_by
    WHERE h.gym_id = ${gymId} AND h.user_id = ${userId} AND h.work_day BETWEEN ${from}::date AND ${to}::date
    ORDER BY h.clocked_in_at, h.id`;
  const first = rows[0];
  return {
    entries: rows.map((r) => ({
      id: r.id,
      workDay: r.work_day,
      clockedInAt: r.clocked_in_at,
      clockedOutAt: r.clocked_out_at,
      addedLater: r.added_later,
      minutes: r.minutes ?? 0,
      approved: r.approved,
      approvedBy: r.approved_by,
    })),
    waiting: first?.mark === undefined || first.mark === null ? null : { mark: first.mark, entries: first.waiting_entries, minutes: first.waiting_minutes ?? 0 },
  };
}

/** Every correction of these shifts of theirs but a removal, by shift, oldest first. */
export async function changesOf(sql: Sql, gymId: string, userId: string, entryIds: readonly string[]): Promise<Map<string, EntryChange[]>> {
  const byEntry = new Map<string, EntryChange[]>();
  if (entryIds.length === 0) return byEntry;
  const rows = await sql<{ entry_id: string; display_name: string; created_at: Date; reason: string; was_in: Date | null; was_out: Date | null }[]>`
    SELECT c.entry_id, u.display_name, c.created_at, c.reason, c.was_in, c.was_out
    FROM gym_staff_hours_changes c JOIN users u ON u.id = c.changed_by
    WHERE c.gym_id = ${gymId} AND c.user_id = ${userId} AND c.entry_id = ANY(${[...entryIds]}::uuid[]) AND c.kind <> 'removed'
    ORDER BY c.created_at, c.id`;
  for (const r of rows) {
    const change = { by: r.display_name, at: r.created_at, reason: r.reason, was: r.was_in === null ? null : { clockedInAt: r.was_in, clockedOutAt: r.was_out } };
    byEntry.set(r.entry_id, [...(byEntry.get(r.entry_id) ?? []), change]);
  }
  return byEntry;
}

export interface RemovedRow {
  id: string;
  /** The shift that was there, by which its earlier corrections are found. */
  entryId: string;
  workDay: string;
  clockedInAt: Date;
  clockedOutAt: Date | null;
  by: string;
  at: Date;
  reason: string;
}

/** The hours removed from one person's days in the period, oldest first. */
export async function removedOf(sql: Sql, gymId: string, userId: string, from: string, to: string): Promise<RemovedRow[]> {
  const rows = await sql<{ id: string; entry_id: string; work_day: string; was_in: Date; was_out: Date | null; display_name: string; created_at: Date; reason: string }[]>`
    SELECT c.id, c.entry_id, c.work_day::text AS work_day, c.was_in, c.was_out, u.display_name, c.created_at, c.reason
    FROM gym_staff_hours_changes c JOIN users u ON u.id = c.changed_by
    WHERE c.gym_id = ${gymId} AND c.user_id = ${userId} AND c.kind = 'removed' AND c.work_day BETWEEN ${from}::date AND ${to}::date
    ORDER BY c.was_in, c.created_at, c.id`;
  return rows.map((r) => ({ id: r.id, entryId: r.entry_id, workDay: r.work_day, clockedInAt: r.was_in, clockedOutAt: r.was_out, by: r.display_name, at: r.created_at, reason: r.reason }));
}

/** Their name, for somebody on this gym's staff now or with hours kept here, removed ones too; null for anybody else. */
export async function personHere(sql: Sql, gymId: string, userId: string): Promise<string | null> {
  const [row] = await sql<{ display_name: string }[]>`
    SELECT u.display_name FROM users u
    WHERE u.id = ${userId}
      AND (EXISTS (SELECT 1 FROM gym_staff s WHERE s.gym_id = ${gymId} AND s.user_id = u.id)
        OR EXISTS (SELECT 1 FROM gym_staff_hours h WHERE h.gym_id = ${gymId} AND h.user_id = u.id)
        OR EXISTS (SELECT 1 FROM gym_staff_hours_changes c WHERE c.gym_id = ${gymId} AND c.user_id = u.id AND c.kind = 'removed'))`;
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

// ── Approving (32a-ii) ──────────────────────────────────────────────────────

export interface Approved {
  people: number;
  entries: number;
  minutes: number;
}

/** Approves exactly the shifts `mark` stands for. The ones there now are locked first, so none of them changes until this
 *  commits; then they are read, held against the mark and approved in one statement, so a shift closed meanwhile either
 *  spoils the mark or is not in it. `again`: this press was taken before, and its answer lost. */
export async function approve(
  tx: TransactionSql,
  input: { gymId: string; key: string; mark: string; from: string; to: string; checker: Checker; personId: string | null; now: Date },
): Promise<({ kind: "approved" | "again" } & Approved) | { kind: "nothing" } | { kind: "changed" }> {
  const { gymId, from, to, checker, personId } = input;
  await tx`
    WITH held AS (SELECT h.id FROM gym_staff_hours h WHERE ${waitingWhere(tx, gymId, from, to, checker, personId)} ORDER BY h.id FOR NO KEY UPDATE)
    SELECT count(*) FROM held`;
  const [before] = await tx<(Approved & { same: boolean })[]>`
    SELECT people, entries, minutes, (user_id IS NOT DISTINCT FROM ${personId}::uuid AND from_day = ${from}::date AND to_day = ${to}::date) AS same
    FROM gym_staff_hours_approvals WHERE gym_id = ${gymId} AND key = ${input.key}`;
  if (before !== undefined) return before.same ? { kind: "again", people: before.people, entries: before.entries, minutes: before.minutes } : { kind: "changed" };
  const [row] = await tx<{ waiting: number; made: boolean; people: number; entries: number; minutes: number; done: number }[]>`
    WITH waits AS (
      SELECT h.id, h.user_id, h.clocked_in_at, h.clocked_out_at FROM gym_staff_hours h WHERE ${waitingWhere(tx, gymId, from, to, checker, personId)}
    ), seen AS (
      SELECT ${markOf(tx)} AS mark, count(*)::int AS entries, count(DISTINCT h.user_id)::int AS people, COALESCE(sum(${minutesOf(tx)}), 0)::int AS minutes FROM waits h
    ), made AS (
      INSERT INTO gym_staff_hours_approvals (gym_id, key, approved_by, user_id, from_day, to_day, people, entries, minutes, created_at)
      SELECT ${gymId}, ${input.key}, ${checker.userId}, ${personId}::uuid, ${from}::date, ${to}::date, s.people, s.entries, s.minutes, ${input.now}
      FROM seen s WHERE s.mark = ${input.mark}
      RETURNING id
    ), done AS (
      UPDATE gym_staff_hours h SET approval_id = m.id FROM made m, waits w WHERE h.id = w.id AND h.gym_id = ${gymId} RETURNING h.id
    )
    SELECT s.entries AS waiting, EXISTS (SELECT 1 FROM made) AS made, s.people, s.entries, s.minutes, (SELECT count(*)::int FROM done) AS done FROM seen s`;
  if (row === undefined || row.waiting === 0) return { kind: "nothing" };
  if (!row.made) return { kind: "changed" };
  if (row.done !== row.entries) throw new Error("an approval did not take every shift it names");
  return { kind: "approved", people: row.people, entries: row.entries, minutes: row.minutes };
}

export interface WaitingWeeks {
  people: number;
  /** How many of them have a finished shift to approve. */
  toApprove: number;
  /** How many of them have a shift with no clock-out. */
  noFinish: number;
  from: string;
  to: string;
}

/** Who still waits in the weeks that have ended, from the first such week: a shift not approved, or one with no clock-out
 *  that its person missed or can no longer finish; never the hours only an owner approves, unless they are one. Past
 *  `weeksMax` weeks, the first that many, so the page can open on them. */
export async function waitingWeeks(sql: Sql, gymId: string, checker: Checker, thisWeek: string, weeksMax: number, now: Date): Promise<WaitingWeeks | null> {
  const missedBefore = new Date(now.getTime() - MISSED_CLOCK_OUT_HOURS * 60 * 60_000);
  const [row] = await sql<{ people: number; to_approve: number; no_finish: number; from_day: string | null; to_day: string | null }[]>`
    WITH waits AS (
      SELECT h.user_id, h.work_day, h.clocked_out_at IS NULL AS no_finish FROM gym_staff_hours h
      WHERE h.gym_id = ${gymId} AND h.approval_id IS NULL AND h.work_day < ${thisWeek}::date
        ${notAnOwners(sql, gymId, checker)}
        AND (h.clocked_out_at IS NOT NULL OR h.clocked_in_at < ${missedBefore}
          OR NOT EXISTS (SELECT 1 FROM gym_staff s WHERE s.gym_id = h.gym_id AND s.user_id = h.user_id))
    ), first AS (
      SELECT ${thisWeek}::date - 7 * ((${thisWeek}::date - min(work_day) + 6) / 7) AS from_day FROM waits
    ), span AS (
      SELECT from_day, LEAST(${thisWeek}::date, from_day + 7 * ${weeksMax}::int) - 1 AS to_day FROM first
    )
    SELECT count(DISTINCT w.user_id)::int AS people, (count(DISTINCT w.user_id) FILTER (WHERE NOT w.no_finish))::int AS to_approve,
           (count(DISTINCT w.user_id) FILTER (WHERE w.no_finish))::int AS no_finish,
           min(s.from_day)::text AS from_day, min(s.to_day)::text AS to_day
    FROM span s LEFT JOIN waits w ON w.work_day BETWEEN s.from_day AND s.to_day`;
  if (row === undefined || row.from_day === null || row.to_day === null || row.people === 0) return null;
  return { people: row.people, toApprove: row.to_approve, noFinish: row.no_finish, from: row.from_day, to: row.to_day };
}

// ── Correcting (32a-ii) ─────────────────────────────────────────────────────

/** An entry as it stands, each end as a moment and as the business's clock shows it. */
export interface HeldEntry {
  workDay: string;
  clockedInAt: Date;
  clockedOutAt: Date | null;
  addedLater: boolean;
  start: WallTime;
  finish: WallTime | null;
}

const wallOf = (day: string | null, time: string | null): WallTime | null => (day === null || time === null ? null : { day, time });

/** One entry of this person's here, held until the correction commits: nobody clocks it out or approves it meanwhile. */
export async function holdEntry(tx: TransactionSql, gymId: string, userId: string, entryId: string): Promise<HeldEntry | null> {
  const [row] = await tx<
    { work_day: string; clocked_in_at: Date; clocked_out_at: Date | null; added_later: boolean; in_day: string; in_time: string; out_day: string | null; out_time: string | null }[]
  >`
    SELECT h.work_day::text AS work_day, h.clocked_in_at, h.clocked_out_at, h.added_later,
           to_char(h.clocked_in_at AT TIME ZONE g.timezone, 'YYYY-MM-DD') AS in_day, to_char(h.clocked_in_at AT TIME ZONE g.timezone, 'HH24:MI') AS in_time,
           to_char(h.clocked_out_at AT TIME ZONE g.timezone, 'YYYY-MM-DD') AS out_day, to_char(h.clocked_out_at AT TIME ZONE g.timezone, 'HH24:MI') AS out_time
    FROM gym_staff_hours h JOIN gyms g ON g.id = h.gym_id
    WHERE h.id = ${entryId} AND h.gym_id = ${gymId} AND h.user_id = ${userId}
    FOR UPDATE OF h`;
  if (row === undefined) return null;
  return {
    workDay: row.work_day,
    clockedInAt: row.clocked_in_at,
    clockedOutAt: row.clocked_out_at,
    addedLater: row.added_later,
    start: { day: row.in_day, time: row.in_time },
    finish: wallOf(row.out_day, row.out_time),
  };
}

export type ChangeKind = "added" | "changed" | "removed";

/** The correction this key was kept with: that press was taken before, and its answer lost. */
export async function correctedWith(sql: SqlOrTx, gymId: string, key: string): Promise<{ kind: string; userId: string; workDay: string } | null> {
  const [row] = await sql<{ kind: string; user_id: string; work_day: string }[]>`
    SELECT kind, user_id, work_day::text AS work_day FROM gym_staff_hours_changes WHERE gym_id = ${gymId} AND key = ${key}`;
  return row === undefined ? null : { kind: row.kind, userId: row.user_id, workDay: row.work_day };
}

export interface Times {
  workDay: string;
  clockedInAt: Date;
  clockedOutAt: Date;
}

/** Adds one entry; null where this press added it already. */
export async function addEntry(tx: TransactionSql, input: { gymId: string; userId: string; key: string } & Times): Promise<string | null> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO gym_staff_hours (gym_id, user_id, work_day, clocked_in_at, clocked_out_at, clock_in_key)
    VALUES (${input.gymId}, ${input.userId}, ${input.workDay}::date, ${input.clockedInAt}, ${input.clockedOutAt}, ${input.key})
    ON CONFLICT ON CONSTRAINT gym_staff_hours_key_uq DO NOTHING
    RETURNING id`;
  return row?.id ?? null;
}

/** New times for a held entry, which waits to be approved again. */
export async function changeEntry(tx: TransactionSql, input: { gymId: string; userId: string; entryId: string; addedLater: boolean } & Times): Promise<void> {
  await tx`
    UPDATE gym_staff_hours
    SET work_day = ${input.workDay}::date, clocked_in_at = ${input.clockedInAt}, clocked_out_at = ${input.clockedOutAt}, added_later = ${input.addedLater}, approval_id = NULL
    WHERE id = ${input.entryId} AND gym_id = ${input.gymId} AND user_id = ${input.userId}`;
}

export async function removeEntry(tx: TransactionSql, gymId: string, userId: string, entryId: string): Promise<void> {
  await tx`DELETE FROM gym_staff_hours WHERE id = ${entryId} AND gym_id = ${gymId} AND user_id = ${userId}`;
}

/** The line kept of a correction. */
export async function keepChange(
  tx: TransactionSql,
  input: {
    gymId: string;
    userId: string;
    entryId: string;
    kind: ChangeKind;
    key: string;
    changedBy: string;
    reason: string;
    workDay: string;
    was: { clockedInAt: Date; clockedOutAt: Date | null } | null;
    now: { clockedInAt: Date; clockedOutAt: Date } | null;
    at: Date;
  },
): Promise<void> {
  await tx`
    INSERT INTO gym_staff_hours_changes (gym_id, user_id, entry_id, kind, key, changed_by, reason, work_day, was_in, was_out, now_in, now_out, created_at)
    VALUES (${input.gymId}, ${input.userId}, ${input.entryId}, ${input.kind}, ${input.key}, ${input.changedBy}, ${input.reason}, ${input.workDay}::date,
            ${input.was?.clockedInAt ?? null}, ${input.was?.clockedOutAt ?? null}, ${input.now?.clockedInAt ?? null}, ${input.now?.clockedOutAt ?? null}, ${input.at})`;
}

/** The table refused two entries of one person's that share a moment (0311). */
export function isOverlap(err: unknown): boolean {
  return (
    typeof err === "object" && err !== null && "code" in err && err.code === "23P01" && "constraint_name" in err && err.constraint_name === "gym_staff_hours_no_overlap"
  );
}

/** Two writes each waited for the other's times, and Postgres stopped this one: nothing of it was saved. */
export function isDeadlock(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "40P01";
}

/** The first of this person's other entries that these times overlap, as the business's clock shows it. */
export async function overlapped(
  sql: Sql,
  input: { gymId: string; userId: string; notEntry: string | null; clockedInAt: Date; clockedOutAt: Date },
): Promise<{ from: WallTime; to: WallTime | null } | null> {
  const [row] = await sql<{ in_day: string; in_time: string; out_day: string | null; out_time: string | null }[]>`
    SELECT to_char(h.clocked_in_at AT TIME ZONE g.timezone, 'YYYY-MM-DD') AS in_day, to_char(h.clocked_in_at AT TIME ZONE g.timezone, 'HH24:MI') AS in_time,
           to_char(h.clocked_out_at AT TIME ZONE g.timezone, 'YYYY-MM-DD') AS out_day, to_char(h.clocked_out_at AT TIME ZONE g.timezone, 'HH24:MI') AS out_time
    FROM gym_staff_hours h JOIN gyms g ON g.id = h.gym_id
    WHERE h.gym_id = ${input.gymId} AND h.user_id = ${input.userId} AND (${input.notEntry}::uuid IS NULL OR h.id <> ${input.notEntry}::uuid)
      AND tstzrange(h.clocked_in_at, h.clocked_out_at) && tstzrange(${input.clockedInAt}, ${input.clockedOutAt})
    ORDER BY h.clocked_in_at LIMIT 1`;
  return row === undefined ? null : { from: { day: row.in_day, time: row.in_time }, to: wallOf(row.out_day, row.out_time) };
}

// ── The file (32a-ii) ───────────────────────────────────────────────────────

/** How many lines one read takes. */
export const FILE_PAGE = 500;

export interface FileRow {
  id: string;
  /** The clock-in to the microsecond, as the next page needs it. */
  at: string;
  workDay: string;
  userId: string;
  name: string;
  start: WallTime;
  finish: WallTime | null;
  minutes: number;
  addedLater: boolean;
  approvedBy: string | null;
  change: { by: string; reason: string; added: boolean } | null;
}

/** One page of everybody's entries in the period, by day. */
export async function filePage(sql: Sql, gymId: string, from: string, to: string, after: { workDay: string; at: string; id: string } | null): Promise<FileRow[]> {
  const rows = await sql<
    {
      id: string;
      at: string;
      work_day: string;
      user_id: string;
      display_name: string;
      in_day: string;
      in_time: string;
      out_day: string | null;
      out_time: string | null;
      minutes: number | null;
      added_later: boolean;
      approved_by: string | null;
      changed_by: string | null;
      reason: string | null;
      added: boolean | null;
    }[]
  >`
    SELECT h.id, h.clocked_in_at::text AS at, h.work_day::text AS work_day, h.user_id, u.display_name,
           to_char(h.clocked_in_at AT TIME ZONE g.timezone, 'YYYY-MM-DD') AS in_day, to_char(h.clocked_in_at AT TIME ZONE g.timezone, 'HH24:MI') AS in_time,
           to_char(h.clocked_out_at AT TIME ZONE g.timezone, 'YYYY-MM-DD') AS out_day, to_char(h.clocked_out_at AT TIME ZONE g.timezone, 'HH24:MI') AS out_time,
           ${minutesOf(sql)} AS minutes, h.added_later, p.display_name AS approved_by, c.display_name AS changed_by, c.reason, c.added
    FROM gym_staff_hours h
    JOIN gyms g ON g.id = h.gym_id
    JOIN users u ON u.id = h.user_id
    LEFT JOIN gym_staff_hours_approvals a ON a.id = h.approval_id AND a.gym_id = h.gym_id
    LEFT JOIN users p ON p.id = a.approved_by
    LEFT JOIN LATERAL (
      SELECT x.reason, x.kind = 'added' AS added, w.display_name FROM gym_staff_hours_changes x JOIN users w ON w.id = x.changed_by
      WHERE x.entry_id = h.id AND x.gym_id = h.gym_id ORDER BY x.created_at DESC, x.id DESC LIMIT 1
    ) c ON true
    WHERE h.gym_id = ${gymId} AND h.work_day BETWEEN ${from}::date AND ${to}::date
      ${
        // As text: the driver would turn a timestamptz parameter into a JS Date and drop the microseconds.
        after === null ? sql`` : sql`AND (h.work_day, h.clocked_in_at, h.id) > (${after.workDay}::date, ${after.at}::text::timestamptz, ${after.id}::uuid)`
      }
    ORDER BY h.work_day, h.clocked_in_at, h.id LIMIT ${FILE_PAGE}`;
  return rows.map((r) => ({
    id: r.id,
    at: r.at,
    workDay: r.work_day,
    userId: r.user_id,
    name: r.display_name,
    start: { day: r.in_day, time: r.in_time },
    finish: wallOf(r.out_day, r.out_time),
    minutes: r.minutes ?? 0,
    addedLater: r.added_later,
    approvedBy: r.approved_by,
    change: r.changed_by === null || r.reason === null ? null : { by: r.changed_by, reason: r.reason, added: r.added === true },
  }));
}
