// Staff hours (spec Part 3 §19; ROADMAP Stage 2 items 32a-i and 32a-ii): who may clock, who may read, approve and correct
// whose hours, and when a finish is asked for instead of taken.
//
// Three standings. A clock and "my hours" are the signed-in person's own: no route takes somebody else's id for them.
// Everybody's hours, one named person's, their approval, correction and file are `hours.manage`'s: the owner and whoever
// the owner ticks; the hours of any of those an owner alone approves (`Checker`). Records hours and the week's first day are the
// owner's (`staff.manage`). Anybody who is not this gym's staff gets the 404 of a gym that is not there.
import type { Sql, TransactionSql } from "postgres";
import {
  LONGEST_SHIFT_HOURS,
  STAFF_HOURS_DAYS_MAX,
  STAFF_HOURS_WORDS,
  alreadyFinishedMessage,
  daysInPeriod,
  openClockState,
  orgRoleSchema,
  overlapMessage,
  periodOf,
  weekStartOf,
  type AddHoursRequest,
  type ApproveHoursRequest,
  type ApproveHoursResponse,
  type Attention,
  type ChangeHoursRequest,
  type ClockOutRequest,
  type GymClockFormat,
  type HoursChange,
  type RemoveHoursRequest,
  type StaffClock,
  type StaffHoursPersonResponse,
  type StaffHoursQuery,
  type StaffHoursResponse,
  type WallTime,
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

/** Whoever looks after the hours, and the clock this business reads its times on. */
export interface HoursChecker extends repo.Checker {
  clock: GymClockFormat;
}

/** Whoever reads everybody's hours: the owner, co-owners and whoever the owner ticks. */
export async function requireReader(deps: StaffHoursDeps, userId: string, gymId: string): Promise<HoursChecker> {
  const { org, role } = await requirePrivilege(deps, gymId, userId, "hours.manage");
  return { userId, owner: role === "owner", clock: org.clockFormat };
}

/** Whoever approves and corrects them: the same people, where the gym can be changed. */
export async function requireChecker(deps: StaffHoursDeps, userId: string, gymId: string): Promise<HoursChecker> {
  const { org, role } = await requireWritablePrivilege(deps, gymId, userId, "hours.manage");
  return { userId, owner: role === "owner", clock: org.clockFormat };
}

/** Whoever switches Records hours or sets the week's first day: the owner and co-owners, where the gym can be changed. */
export async function requireManager(deps: StaffHoursDeps, userId: string, gymId: string): Promise<void> {
  await requireWritablePrivilege(deps, gymId, userId, "staff.manage");
}

/** Does it once more when Postgres stopped it to end a deadlock: an approval and a correction can each wait for a shift the
 *  other holds. Every write here is safe to do again. */
async function againIfStopped<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    if (!repo.isDeadlock(err)) throw err;
    return await work();
  }
}

/** One write to one person's hours, whole or not at all, and never beside another to theirs. */
const writeTheirs = <T>(deps: StaffHoursDeps, gymId: string, userId: string, work: (tx: TransactionSql) => Promise<T>): Promise<T> =>
  againIfStopped(async () => {
    // Boxed: postgres.js types a transaction's own answer as what an array of queries would give.
    const { done } = await deps.sql.begin(async (tx) => {
      await repo.holdPerson(tx, gymId, userId);
      return { done: await work(tx) };
    });
    return done;
  });

/** Whether only an owner approves this person's hours, and this checker is not one: their own, an owner's, or anybody's who
 *  looks after the hours too. */
const ownerApproves = (checker: repo.Checker, person: { userId: string; looksAfterHours: boolean }): boolean =>
  !checker.owner && (person.userId === checker.userId || person.looksAfterHours);

const sameWall = (a: WallTime, b: WallTime): boolean => a.day === b.day && a.time === b.time;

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
  const now = deps.now();
  const changed = await writeTheirs(deps, gymId, userId, (tx) => repo.clockIn(tx, { gymId, userId, key, now }));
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
  const typed = req.finished === undefined ? null : await repo.momentOf(deps.sql, gymId, req.finished, entry.clockedInAt);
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
    changed = await writeTheirs(deps, gymId, userId, (tx) => repo.clockOut(tx, { gymId, userId, entryId: req.entryId, at, addedLater: typed !== null }));
  }
  if (!changed) {
    // Closed before this press, or closed or removed by another at the same moment.
    const held = entry.finish === null ? await repo.ownEntry(deps.sql, gymId, userId, req.entryId) : entry;
    if (held === null) throw refuse(404, "entry_not_found");
    if (typed !== null && held.finish !== null && !sameWall(held.finish, typed.shown)) {
      throw new OrgsError(409, "already_finished", alreadyFinishedMessage(held.finish, entry.clockFormat));
    }
  }
  return { clock: await getClock(deps, userId, gymId), changed };
}

/** Everybody's hours for a period, and what of them this checker may approve. */
export async function getHours(deps: StaffHoursDeps, gymId: string, checker: repo.Checker, query: StaffHoursQuery): Promise<StaffHoursResponse> {
  const now = deps.now();
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const { from, to } = periodOf(query, today, weekStart);
  const { people, mark } = await repo.totals(deps.sql, gymId, from, to, checker);
  const days = daysInPeriod(from, to);
  const waiting = people.filter((p) => p.waiting.entries > 0 && !ownerApproves(checker, p));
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
        waiting: p.waiting,
        own: p.userId === checker.userId,
        ownerApproves: ownerApproves(checker, p),
      };
    }),
    toApprove:
      mark === null
        ? null
        : {
            mark,
            people: waiting.length,
            entries: waiting.reduce((n, p) => n + p.waiting.entries, 0),
            minutes: waiting.reduce((n, p) => n + p.waiting.minutes, 0),
          },
  };
}

/** One person's days and entries for a period. The caller is already known to be them (`checker` null: their own page,
 *  where nothing is approved), or to look after the hours. */
export async function getPersonHours(
  deps: StaffHoursDeps,
  gymId: string,
  personId: string,
  checker: repo.Checker | null,
  query: StaffHoursQuery,
): Promise<StaffHoursPersonResponse> {
  const now = deps.now();
  const name = await repo.personHere(deps.sql, gymId, personId);
  if (name === null) throw refuse(404, "person_not_found");
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const { from, to } = periodOf(query, today, weekStart);
  const [clock, { entries, waiting }, removed] = await Promise.all([
    repo.clockOf(deps.sql, gymId, personId),
    repo.entriesOf(deps.sql, gymId, personId, from, to, checker),
    repo.removedOf(deps.sql, gymId, personId, from, to),
  ]);
  const changes = await repo.changesOf(deps.sql, gymId, personId, [...entries.map((e) => e.id), ...removed.map((r) => r.entryId)]);
  const changesTo = (entryId: string): HoursChange[] =>
    (changes.get(entryId) ?? []).map((c) => ({
      by: c.by,
      at: c.at.toISOString(),
      reason: c.reason,
      was: c.was === null ? null : { clockedInAt: c.was.clockedInAt.toISOString(), clockedOutAt: c.was.clockedOutAt?.toISOString() ?? null },
    }));
  const byDay = new Map<string, StaffHoursPersonResponse["days"][number]>();
  const dayOf = (day: string): StaffHoursPersonResponse["days"][number] => byDay.get(day) ?? { day, minutes: 0, removed: [], entries: [] };
  for (const r of removed) {
    const day = dayOf(r.workDay);
    day.removed.push({
      id: r.id,
      clockedInAt: r.clockedInAt.toISOString(),
      clockedOutAt: r.clockedOutAt?.toISOString() ?? null,
      by: r.by,
      at: r.at.toISOString(),
      reason: r.reason,
      changes: changesTo(r.entryId),
    });
    byDay.set(r.workDay, day);
  }
  for (const e of entries) {
    const day = dayOf(e.workDay);
    day.minutes += e.minutes;
    day.entries.push({
      id: e.id,
      clockedInAt: e.clockedInAt.toISOString(),
      clockedOutAt: e.clockedOutAt?.toISOString() ?? null,
      addedLater: e.addedLater,
      minutes: e.minutes,
      approved: e.approved,
      approvedBy: e.approvedBy,
      changes: changesTo(e.id),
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
    toApprove: waiting,
    own: checker === null || checker.userId === personId,
    ownerApproves: checker !== null && ownerApproves(checker, { userId: personId, looksAfterHours: clock.looksAfterHours }),
    days: [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)),
  };
}

/** Approves the hours that were on the checker's screen: one person's, or everybody's they may approve. */
export async function approveHours(deps: StaffHoursDeps, gymId: string, checker: repo.Checker, req: ApproveHoursRequest): Promise<{ done: ApproveHoursResponse; changed: boolean }> {
  const personId = req.userId ?? null;
  if (personId !== null) {
    if (personId === checker.userId && !checker.owner) throw refuse(403, "own_hours");
    const [name, { looksAfterHours }] = await Promise.all([repo.personHere(deps.sql, gymId, personId), repo.clockOf(deps.sql, gymId, personId)]);
    if (name === null) throw refuse(404, "person_not_found");
    if (ownerApproves(checker, { userId: personId, looksAfterHours })) throw refuse(403, "owner_approves");
  }
  const now = deps.now();
  const approval = async (tx: TransactionSql) => {
    const approved = await repo.approve(tx, { gymId, key: req.key, mark: req.mark, from: req.from, to: req.to, checker, personId, now });
    if (approved.kind === "approved") {
      await insertAudit(tx, {
        actorUserId: checker.userId,
        gymId,
        action: "org.staff_hours_approved",
        targetType: personId === null ? "gyms" : "user",
        targetId: personId ?? gymId,
        meta: { from: req.from, to: req.to, people: String(approved.people), entries: String(approved.entries), minutes: String(approved.minutes) },
      });
    }
    return approved;
  };
  const outcome = await againIfStopped(() => deps.sql.begin(approval));
  if (outcome.kind === "nothing") throw refuse(409, "nothing_to_approve");
  if (outcome.kind === "changed") throw refuse(409, "hours_changed");
  return { done: { people: outcome.people, entries: outcome.entries, minutes: outcome.minutes }, changed: outcome.kind === "approved" };
}

/** Who waits to be approved in the weeks that have ended, for the bell and the menu: null when nobody does. */
export async function hoursToApprove(deps: StaffHoursDeps, gymId: string, checker: repo.Checker): Promise<NonNullable<Attention["staffHours"]> | null> {
  const now = deps.now();
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const waiting = await repo.waitingWeeks(deps.sql, gymId, checker, weekStartOf(today, weekStart), Math.floor(STAFF_HOURS_DAYS_MAX / 7), now);
  return waiting === null ? null : { count: waiting.people, toApprove: waiting.toApprove, noFinish: waiting.noFinish, from: waiting.from, to: waiting.to };
}

interface Corrected {
  workDay: string;
  changed: boolean;
}

/** A press with this key that was taken before; one kept for something else is refused. */
function sentBefore(kept: Awaited<ReturnType<typeof repo.correctedWith>>, kind: repo.ChangeKind, personId: string): Corrected | null {
  if (kept === null) return null;
  if (kept.kind !== kind || kept.userId !== personId) throw refuse(409, "entry_changed");
  return { workDay: kept.workDay, changed: false };
}

/** What every corrected shift keeps to: it ends after it starts, in the past, within `LONGEST_SHIFT_HOURS`. */
function checkTimes(start: Date, finish: Date, now: Date): void {
  if (finish.getTime() <= start.getTime()) throw refuse(409, "times_backwards");
  if (finish.getTime() > now.getTime()) throw refuse(409, "times_in_future");
  if (finish.getTime() - start.getTime() > LONGEST_SHIFT_HOURS * 60 * 60_000) throw refuse(409, "shift_too_long");
}

/** One correction, whole or not at all. Times over another shift of theirs are refused by the table itself, and the shift
 *  they run into is named. */
async function correct(
  deps: StaffHoursDeps,
  gymId: string,
  checker: HoursChecker,
  personId: string,
  ask: { kind: repo.ChangeKind; key: string; entryId: string | null },
  work: (tx: TransactionSql, tried: (times: { clockedInAt: Date; clockedOutAt: Date }) => void) => Promise<Corrected>,
): Promise<Corrected> {
  const asked: { times: { clockedInAt: Date; clockedOutAt: Date } | null } = { times: null };
  try {
    return await writeTheirs(deps, gymId, personId, (tx) =>
      work(tx, (t) => {
        asked.times = t;
      }),
    );
  } catch (err) {
    if (!repo.isOverlap(err) || asked.times === null) throw err;
    // The same press twice at one moment: the first has it, and the second ran into it.
    const sent = sentBefore(await repo.correctedWith(deps.sql, gymId, ask.key), ask.kind, personId);
    if (sent !== null) return sent;
    const other = await repo.overlapped(deps.sql, { gymId, userId: personId, notEntry: ask.entryId, ...asked.times });
    throw other === null ? refuse(409, "hours_overlap") : new OrgsError(409, "hours_overlap", overlapMessage(other, checker.clock));
  }
}

const shownAs = (prefix: string, times: { start: WallTime; finish: WallTime | null }): Record<string, string | null> => ({
  [`${prefix}Day`]: times.start.day,
  [`${prefix}From`]: times.start.time,
  [`${prefix}ToDay`]: times.finish?.day ?? null,
  [`${prefix}To`]: times.finish?.time ?? null,
});

/** Adds hours somebody did not clock. They wait to be approved, whoever adds them. */
export async function addHours(deps: StaffHoursDeps, gymId: string, checker: HoursChecker, personId: string, req: AddHoursRequest): Promise<Corrected> {
  const now = deps.now();
  if ((await repo.personHere(deps.sql, gymId, personId)) === null) throw refuse(404, "person_not_found");
  return await correct(deps, gymId, checker, personId, { kind: "added", key: req.key, entryId: null }, async (tx, tried) => {
    const sent = sentBefore(await repo.correctedWith(tx, gymId, req.key), "added", personId);
    if (sent !== null) return sent;
    const start = await repo.momentOf(tx, gymId, req.start, null);
    const finish = await repo.momentOf(tx, gymId, req.finish, start.at);
    checkTimes(start.at, finish.at, now);
    const times = { clockedInAt: start.at, clockedOutAt: finish.at };
    tried(times);
    const workDay = start.shown.day;
    const entryId = await repo.addEntry(tx, { gymId, userId: personId, key: req.key, workDay, ...times });
    if (entryId === null) {
      const same = sentBefore(await repo.correctedWith(tx, gymId, req.key), "added", personId);
      if (same === null) throw refuse(409, "entry_changed");
      return same;
    }
    await repo.keepChange(tx, { gymId, userId: personId, entryId, kind: "added", key: req.key, changedBy: checker.userId, reason: req.reason, workDay, was: null, now: times, at: now });
    await insertAudit(tx, {
      actorUserId: checker.userId,
      gymId,
      action: "org.staff_hours_added",
      targetType: "user",
      targetId: personId,
      meta: shownAs("now", { start: start.shown, finish: finish.shown }),
    });
    return { workDay, changed: true };
  });
}

const sameTimes = (held: repo.HeldEntry, seen: ChangeHoursRequest["seen"]): boolean =>
  held.clockedInAt.getTime() === Date.parse(seen.clockedInAt) &&
  (held.clockedOutAt?.getTime() ?? null) === (seen.clockedOutAt === null ? null : Date.parse(seen.clockedOutAt));

/** New times for one entry, which waits to be approved again. An end left at the minute it had keeps its own seconds. */
export async function changeHours(deps: StaffHoursDeps, gymId: string, checker: HoursChecker, personId: string, entryId: string, req: ChangeHoursRequest): Promise<Corrected> {
  const now = deps.now();
  return await correct(deps, gymId, checker, personId, { kind: "changed", key: req.key, entryId }, async (tx, tried) => {
    const held = await repo.holdEntry(tx, gymId, personId, entryId);
    const sent = sentBefore(await repo.correctedWith(tx, gymId, req.key), "changed", personId);
    if (sent !== null) return sent;
    if (held === null) throw refuse(404, "entry_gone");
    if (!sameTimes(held, req.seen)) throw refuse(409, "entry_changed");
    const start = sameWall(held.start, req.start) ? { at: held.clockedInAt, shown: held.start } : await repo.momentOf(tx, gymId, req.start, null);
    const keptFinish = held.finish !== null && held.clockedOutAt !== null && sameWall(held.finish, req.finish) ? { at: held.clockedOutAt, shown: held.finish } : null;
    const finish = keptFinish ?? (await repo.momentOf(tx, gymId, req.finish, start.at));
    if (start.at.getTime() === held.clockedInAt.getTime() && finish.at.getTime() === held.clockedOutAt?.getTime()) throw refuse(409, "no_change");
    checkTimes(start.at, finish.at, now);
    const times = { clockedInAt: start.at, clockedOutAt: finish.at };
    tried(times);
    const workDay = start.shown.day;
    // A finish its person typed in later is still theirs only while it stands.
    await repo.changeEntry(tx, { gymId, userId: personId, entryId, addedLater: held.addedLater && keptFinish !== null, workDay, ...times });
    await repo.keepChange(tx, {
      gymId,
      userId: personId,
      entryId,
      kind: "changed",
      key: req.key,
      changedBy: checker.userId,
      reason: req.reason,
      workDay,
      was: { clockedInAt: held.clockedInAt, clockedOutAt: held.clockedOutAt },
      now: times,
      at: now,
    });
    await insertAudit(tx, {
      actorUserId: checker.userId,
      gymId,
      action: "org.staff_hours_changed",
      targetType: "user",
      targetId: personId,
      meta: { ...shownAs("was", held), ...shownAs("now", { start: start.shown, finish: finish.shown }) },
    });
    return { workDay, changed: true };
  });
}

/** Takes one entry away. Its times, who removed it and why stay on that day, counting nothing. */
export async function removeHours(deps: StaffHoursDeps, gymId: string, checker: HoursChecker, personId: string, entryId: string, req: RemoveHoursRequest): Promise<Corrected> {
  const now = deps.now();
  return await correct(deps, gymId, checker, personId, { kind: "removed", key: req.key, entryId }, async (tx) => {
    const held = await repo.holdEntry(tx, gymId, personId, entryId);
    const sent = sentBefore(await repo.correctedWith(tx, gymId, req.key), "removed", personId);
    if (sent !== null) return sent;
    if (held === null) throw refuse(404, "entry_gone");
    if (!sameTimes(held, req.seen)) throw refuse(409, "entry_changed");
    await repo.removeEntry(tx, gymId, personId, entryId);
    await repo.keepChange(tx, {
      gymId,
      userId: personId,
      entryId,
      kind: "removed",
      key: req.key,
      changedBy: checker.userId,
      reason: req.reason,
      workDay: held.workDay,
      was: { clockedInAt: held.clockedInAt, clockedOutAt: held.clockedOutAt },
      now: null,
      at: now,
    });
    await insertAudit(tx, { actorUserId: checker.userId, gymId, action: "org.staff_hours_removed", targetType: "user", targetId: personId, meta: shownAs("was", held) });
    return { workDay: held.workDay, changed: true };
  });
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
