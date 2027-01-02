// Staff hours (spec Part 3 §19; ROADMAP Stage 2 item 32a-i): who may clock, who may read whose hours, and when a
// finish is asked for instead of taken.
//
// Two standings and no third. A clock and "my hours" are the signed-in person's own: no route takes somebody else's
// id for them. Everybody's hours, one named person's, Records hours and the week's first day are the owner's
// (`staff.manage`, which only an owner's row can hold). Anybody who is not this gym's staff gets the 404 of a gym
// that is not there.
import type { Sql } from "postgres";
import {
  LONGEST_SHIFT_HOURS,
  STAFF_HOURS_WORDS,
  alreadyFinishedMessage,
  daysInPeriod,
  openClockState,
  orgRoleSchema,
  periodOf,
  type ClockOutRequest,
  type StaffClock,
  type StaffHoursPersonResponse,
  type StaffHoursQuery,
  type StaffHoursResponse,
} from "@app/shared";
import { insertAudit } from "../repo.js";
import { OrgsError, requirePrivilege, requireStaff, requireWritableGym, requireWritablePrivilege } from "../service.js";
import * as repo from "./repo.js";

export interface StaffHoursDeps {
  sql: Sql;
  now: () => Date;
}

const refuse = (code: number, word: keyof typeof STAFF_HOURS_WORDS): OrgsError => new OrgsError(code, word, STAFF_HOURS_WORDS[word]);

/** Whoever reads their own clock or hours: any of this gym's staff. */
export async function requireOwn(deps: StaffHoursDeps, userId: string, gymId: string): Promise<void> {
  await requireStaff(deps, gymId, userId);
}

/** Whoever clocks in or out: any of this gym's staff, where the gym can be changed. */
export async function requireOwnWrite(deps: StaffHoursDeps, userId: string, gymId: string): Promise<void> {
  const { org } = await requireStaff(deps, gymId, userId);
  await requireWritableGym(deps, org);
}

/** Whoever reads everybody's hours: the owner and co-owners. */
export async function requireReader(deps: StaffHoursDeps, userId: string, gymId: string): Promise<void> {
  await requirePrivilege(deps, gymId, userId, "staff.manage");
}

/** Whoever switches Records hours or sets the week's first day: the same people, where the gym can be changed. */
export async function requireManager(deps: StaffHoursDeps, userId: string, gymId: string): Promise<void> {
  await requireWritablePrivilege(deps, gymId, userId, "staff.manage");
}

/** An entry with no clock-out. Somebody no longer on the staff can never clock out, so theirs is missed at once. */
const openNow = (open: repo.OpenEntry | null, now: Date, today: string, onStaff: boolean) =>
  open === null
    ? null
    : {
        clockedInAt: open.clockedInAt.toISOString(),
        workDay: open.workDay,
        missed: !onStaff || openClockState({ clockedInAt: open.clockedInAt, now, workDay: open.workDay, today }) === "missed",
      };

/** The caller's own clock. */
export async function getClock(deps: StaffHoursDeps, userId: string, gymId: string): Promise<StaffClock> {
  const now = deps.now();
  const [{ today }, clock] = await Promise.all([repo.gymClock(deps.sql, gymId, now), repo.clockOf(deps.sql, gymId, userId)]);
  return {
    recordsHours: clock.recordsHours,
    today,
    open:
      clock.open === null
        ? null
        : {
            entryId: clock.open.id,
            clockedInAt: clock.open.clockedInAt.toISOString(),
            workDay: clock.open.workDay,
            state: openClockState({ clockedInAt: clock.open.clockedInAt, now, workDay: clock.open.workDay, today }),
          },
  };
}

/** Clock in: a second press, or one while an entry is open, answers the clock as it stands and starts nothing. */
export async function clockIn(deps: StaffHoursDeps, userId: string, gymId: string, key: string): Promise<{ clock: StaffClock; changed: boolean }> {
  const changed = await repo.clockIn(deps.sql, { gymId, userId, key, now: deps.now() });
  const clock = await getClock(deps, userId, gymId);
  if (!changed && !clock.recordsHours && clock.open === null) throw refuse(409, "not_recording");
  return { clock, changed };
}

/** Clock out as of now, or as of the finish they typed. One open too long is never closed as of now: it is asked. A
 *  typed finish that is not the one the entry already has is refused: the first stands. */
export async function clockOut(deps: StaffHoursDeps, userId: string, gymId: string, req: ClockOutRequest): Promise<{ clock: StaffClock; changed: boolean }> {
  const now = deps.now();
  const entry = await repo.ownEntry(deps.sql, gymId, userId, req.entryId);
  if (entry === null) throw refuse(404, "entry_not_found");
  const typed = req.finished === undefined ? null : await repo.finishMoment(deps.sql, gymId, req.finished, entry.clockedInAt);
  let changed = false;
  if (entry.finish === null) {
    const at = typed?.at ?? now;
    if (typed === null) {
      const { today } = await repo.gymClock(deps.sql, gymId, now);
      if (openClockState({ clockedInAt: entry.clockedInAt, now, workDay: entry.workDay, today }) === "missed") throw refuse(409, "missed_clock_out");
    } else {
      if (at.getTime() <= entry.clockedInAt.getTime()) throw refuse(409, "finish_before_start");
      if (at.getTime() > now.getTime()) throw refuse(409, "finish_in_future");
      if (at.getTime() - entry.clockedInAt.getTime() > LONGEST_SHIFT_HOURS * 60 * 60_000) throw refuse(409, "finish_too_late");
    }
    changed = await repo.clockOut(deps.sql, { gymId, userId, entryId: req.entryId, at, addedLater: typed !== null });
  }
  if (!changed && typed !== null) {
    // Closed before this press, or by another at the same moment.
    const finish = entry.finish ?? (await repo.ownEntry(deps.sql, gymId, userId, req.entryId))?.finish ?? null;
    if (finish !== null && (finish.day !== typed.finish.day || finish.time !== typed.finish.time)) {
      throw new OrgsError(409, "already_finished", alreadyFinishedMessage(finish, entry.clockFormat));
    }
  }
  return { clock: await getClock(deps, userId, gymId), changed };
}

/** Everybody's hours for a period. */
export async function getHours(deps: StaffHoursDeps, gymId: string, query: StaffHoursQuery): Promise<StaffHoursResponse> {
  const now = deps.now();
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const { from, to } = periodOf(query, today, weekStart);
  const people = await repo.totals(deps.sql, gymId, from, to);
  const days = daysInPeriod(from, to);
  return {
    from,
    to,
    today,
    weekStart,
    people: people.map((p) => {
      const minutes = new Array<number>(days).fill(0);
      p.offsets.forEach((off, i) => {
        minutes[off] = p.minutes[i] ?? 0;
      });
      return {
        userId: p.userId,
        name: p.name,
        role: p.role === null ? null : orgRoleSchema.parse(p.role),
        roleName: p.roleName,
        coOwner: p.coOwner,
        onStaff: p.onStaff,
        recordsHours: p.recordsHours,
        open: openNow(p.open, now, today, p.onStaff),
        minutes,
      };
    }),
  };
}

/** One person's days and entries for a period. The caller is already known to be them, or the owner. */
export async function getPersonHours(deps: StaffHoursDeps, gymId: string, personId: string, query: StaffHoursQuery): Promise<StaffHoursPersonResponse> {
  const now = deps.now();
  const name = await repo.personHere(deps.sql, gymId, personId);
  if (name === null) throw refuse(404, "person_not_found");
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const { from, to } = periodOf(query, today, weekStart);
  const [clock, entries] = await Promise.all([repo.clockOf(deps.sql, gymId, personId), repo.entriesOf(deps.sql, gymId, personId, from, to)]);
  const byDay = new Map<string, StaffHoursPersonResponse["days"][number]>();
  for (const e of entries) {
    const day = byDay.get(e.workDay) ?? { day: e.workDay, minutes: 0, entries: [] };
    day.minutes += e.minutes;
    day.entries.push({
      id: e.id,
      clockedInAt: e.clockedInAt.toISOString(),
      clockedOutAt: e.clockedOutAt?.toISOString() ?? null,
      addedLater: e.addedLater,
      minutes: e.minutes,
    });
    byDay.set(e.workDay, day);
  }
  return {
    from,
    to,
    today,
    weekStart,
    userId: personId,
    name,
    recordsHours: clock.recordsHours,
    open: openNow(clock.open, now, today, clock.onStaff),
    days: [...byDay.values()],
  };
}

/** Records hours, on or off, for one of the staff. Off leaves an open entry open: they are still asked to finish it. */
export async function setRecordsHours(deps: StaffHoursDeps, actorId: string, gymId: string, personId: string, on: boolean): Promise<boolean> {
  const outcome = await deps.sql.begin(async (tx) => {
    const done = await repo.setRecordsHours(tx, gymId, personId, on);
    if (done === "changed") {
      await insertAudit(tx, {
        actorUserId: actorId,
        gymId,
        action: on ? "org.staff_hours_on" : "org.staff_hours_off",
        targetType: "user",
        targetId: personId,
        meta: {},
      });
    }
    return done;
  });
  if (outcome === null) throw refuse(404, "staff_not_found");
  return outcome === "changed";
}

/** The day the business's week starts on the Hours and pay page. */
export async function setWeekStart(deps: StaffHoursDeps, actorId: string, gymId: string, weekStart: number): Promise<boolean> {
  return await deps.sql.begin(async (tx) => {
    const changed = await repo.setWeekStart(tx, gymId, weekStart);
    if (changed) {
      await insertAudit(tx, {
        actorUserId: actorId,
        gymId,
        action: "org.staff_hours_week_start",
        targetType: "gyms",
        targetId: gymId,
        meta: { weekStart: String(weekStart) },
      });
    }
    return changed;
  });
}
