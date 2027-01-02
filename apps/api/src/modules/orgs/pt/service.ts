// PERSONAL TRAINING (spec Part 3 §13.5; ROADMAP 17e-i).
//
// The worst thing this could do to a real person: book two people with one trainer at the
// same time, so one is turned away, or take a session off somebody's pack for a booking
// that never happened. So a booking is one transaction under the gym's lock; what happens
// is decided by the one rule in `@app/shared` (`decidePtBook`, `decidePtCancel`) on what
// is read inside it; the table itself refuses a second session of that trainer that
// overlaps; and a request's key is kept on its session, so the same request again changes
// nothing. A class the trainer coaches takes their time as a session does: it is read from
// the timetable, so nobody has to carve it out of the trainer's hours by hand.
//
// Who may do what: staff holding `schedule.manage` see and change every trainer; anybody
// else on staff has their own hours and their own sessions. Booking also needs
// `members.confirm`, the tick the member list and a person's page need, since it picks a
// person from that list. A stranger gets the 404 of a gym that does not exist.
//
// A trainer's time off (17e-iii-b) takes their time as a session or a class does. The worst
// thing there: somebody booked with a trainer for a time the trainer is away. A booking
// reads the time off, and a time off reads the bookings, each under the gym's lock, so one
// of them always sees the other; a time off over a session or a class already there names
// them and writes nothing until the request confirms exactly those.
//
// A late cancel or a no-show can cost a fee (18h-ii): the worst thing there is a fee on
// somebody who came, on a session the gym called off, or on somebody else's bills. So a fee
// is opened only in the write that makes the session a late cancel or a no-show, on the
// membership the session itself used, by the one rule (`classFeeFor`); a session given
// back is cancelled and costs nothing; Came takes an unpaid fee off; and a late cancel that
// costs one goes through only with the fee the screen showed.
import { createHash } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";
import {
  PT_HORIZON_DAYS,
  PT_KEPT_USED_ERROR,
  PT_MEMBER_CANCEL_WORDS,
  PT_NOT_KEPT_ERROR,
  PT_PAST_DAYS,
  PT_PEOPLE_SHOWN,
  PT_TIME_OFF_OVER_SHOWN,
  PT_WEEK_DAYS,
  PT_WORDS,
  addDays,
  classFeeFor,
  lateCancelFeeWords,
  memberCurrencyForCountry,
  decidePtBook,
  decidePtCancel,
  decidePtMark,
  pickPtCover,
  ptAllowanceOf,
  ptAppointmentSchema,
  ptBusy,
  ptCountedSpan,
  ptFreeTimes,
  ptLimitUsedWords,
  ptOfferedTimes,
  ptPeopleResponseSchema,
  ptTime,
  ptTimeOffOnDay,
  ptTimeOffOverSchema,
  ptTimeOffRefusal,
  ptTrainersResponseSchema,
  ptUsedOn,
  mondayOf,
  ptWeekResponseSchema,
  type AddPtTimeOffRequest,
  type BookPtRequest,
  type CancelPtRequest,
  type ClassFees,
  type MarkPtRequest,
  type PtAppointment,
  type PtBookRefusal,
  type PtHeld,
  type PtPeopleQuery,
  type PtPeopleResponse,
  type PtTimeOffOver,
  type WorkSession,
  type PtTrainersResponse,
  type PtWeekQuery,
  type PtWeekResponse,
  type SavePtTrainerRequest,
  ptMemberWords,
  ptTimeOffOverMessage,
  ptWords,
} from "@app/shared";
import { getOrgById, getStaffAuthority, insertAudit, lockOrgRow, type OrgRow } from "../repo.js";
import { OrgsError, holdsPrivilege, requireWritableGym } from "../service.js";
import { dayInTz } from "../../gamification/streak.js";
import { fullName } from "../leaderboard/rank.js";
import { chargePack, givePackClassBack, heldForPtOf } from "../memberships/heldRepo.js";
import { openPtFees, removePtFees } from "../memberships/feesRepo.js";
import { fillClassSessions } from "../classes/fill.js";
import { marksSessions, overSessions, type Span } from "../staffHours/workRepo.js";
import * as repo from "./repo.js";

export interface PtDeps {
  sql: Sql;
  now: () => Date;
}

/** The route's rate limit, asked after standing: false when it has already answered 429. */
export type Limit = () => Promise<boolean>;

const notFound = (): OrgsError => new OrgsError(404, "org_not_found", "Business not found.");
const forbidden = (): OrgsError => new OrgsError(403, "forbidden", "Your role doesn't allow that.");
const appointmentNotFound = (): OrgsError => new OrgsError(404, "appointment_not_found", PT_WORDS.appointment_not_found);

interface Standing {
  org: OrgRow;
  /** Runs the timetable: every trainer's hours and sessions. */
  manages: boolean;
  /** May read the member list and open a person's page (`members.confirm`). */
  confirms: boolean;
}

/** What this member of staff may do here; 404 for anybody who is not staff of the gym. */
async function standingOf(deps: Pick<PtDeps, "sql">, gymId: string, staffId: string): Promise<Standing> {
  const [org, authority] = await Promise.all([getOrgById(deps.sql, gymId), getStaffAuthority(deps.sql, gymId, staffId)]);
  if (org === null || authority === null) throw notFound();
  const [manages, confirms] = await Promise.all([
    holdsPrivilege(deps, gymId, staffId, "schedule.manage"),
    holdsPrivilege(deps, gymId, staffId, "members.confirm"),
  ]);
  return { org, manages, confirms };
}

const STATUS: Record<PtBookRefusal, number> = {
  trainer_not_offering: 409,
  not_a_time: 409,
  time_passed: 409,
  too_far: 409,
  not_open_yet: 409,
  time_taken: 409,
  trainer_in_class: 409,
  trainer_off: 409,
  person_busy: 409,
  no_membership: 409,
  not_covered: 409,
  pack_used: 409,
  limit_week: 409,
  limit_month: 409,
};

/** These records' memberships in use, read once, with the sessions a limit counts over
 *  every week and month of `days`. The answer gives one record's on one of those days, as
 *  the booking rule needs them: the booking, the list of people to book and a member's own
 *  page all count the same way. */
export async function heldWithUsed(
  sql: Sql | TransactionSql,
  gymId: string,
  entryIds: readonly string[],
  days: readonly string[],
): Promise<(day: string, entryId: string) => (PtHeld & { typeName: string })[]> {
  const rows = await heldForPtOf(sql, gymId, entryIds);
  const span = ptCountedSpan(days);
  const limited = rows.filter((h) => h.ptPeriod !== null).map((h) => h.id);
  const counted = span === null ? [] : await repo.countedSessions(sql, gymId, limited, span.from, span.to);
  return (day, entryId) => rows.filter((h) => h.entryId === entryId).map((h) => ({ ...h, used: ptUsedOn(h, day, counted) }));
}

/** A member of staff's name as colleagues read it: the one they gave, else their address. */
function staffName(row: Pick<repo.TrainerRow, "displayName" | "email">): { name: string | null; initials: string } {
  const named = fullName({ displayName: row.displayName, email: row.email, recordName: null });
  return named.name === null ? { name: row.email, initials: "" } : named;
}

/** What a late cancel and a no-show of a session would cost, by the one rule with personal
 *  training's own amounts; null where neither costs anything, or the gym has no money a
 *  membership is sold in. */
export function ptFeesOfSession(
  gym: { fees: ClassFees; country: string | null },
  session: { heldMembershipId: string | null; packCharged: boolean },
): ClassFees | null {
  if (memberCurrencyForCountry(gym.country) === null) return null;
  // Named one by one: a session row carries a `fee` of its own, which must never stand in for which fee is asked.
  const on = { heldMembershipId: session.heldMembershipId, packCharged: session.packCharged, fees: gym.fees };
  const lateCancelMinor = classFeeFor({ fee: "late_cancel", ...on });
  const noShowMinor = classFeeFor({ fee: "no_show", ...on });
  return lateCancelMinor === 0 && noShowMinor === 0 ? null : { lateCancelMinor, noShowMinor };
}

interface ShownView {
  now: Date;
  freeCancelMinutes: number;
  opens: boolean;
  gym: { fees: ClassFees; country: string | null };
}

function shown(row: repo.AppointmentRow, view: ShownView): PtAppointment {
  const named = row.personName === null ? { name: null, initials: "" } : fullName({ displayName: row.personName, email: null, recordName: null });
  const time = ptTime(view.now.getTime(), row.startsAt.getTime(), view.freeCancelMinutes);
  return ptAppointmentSchema.parse({
    id: row.id,
    trainerId: row.trainerId,
    localDate: row.localDate,
    localStartMinute: row.localStartMinute,
    minutes: row.minutes,
    startsAt: row.startsAt.toISOString(),
    status: row.status,
    name: named.name,
    initials: named.name === null ? "" : named.initials,
    entryId: view.opens ? row.entryId : null,
    // What a person pays with is for staff who may open their page, not for a trainer's list.
    membership: view.opens ? row.membership : null,
    packCharged: row.packCharged,
    usesLimit: row.usesLimit,
    cancel: row.status !== "booked" || time.started ? null : time.freeCancel ? "free" : "late",
    canMark: decidePtMark({ status: row.status, started: time.started, to: "attended" }).kind !== "refuse",
    // A session whose fee stands or was waived gets no other (`openPtFees`): no mark adds one.
    fees: row.fee === null ? ptFeesOfSession(view.gym, row) : null,
    // Whether somebody owes, paid or was let off a fee is money, as what they pay with is.
    fee: view.opens ? row.fee : null,
  });
}

/** Sessions that are over, for Staff hours (32b-i): one trainer's, newest first, or everybody's that nobody has marked, where
 *  this business marks its sessions, oldest first. Who a session was with is named to whoever manages the timetable and to
 *  its own trainer, as on this page; anybody else who reads the hours is told only when it was. */
export async function workSessions(
  deps: PtDeps,
  ask: Span & { trainerId: string | null; unmarkedOnly: boolean; limit: number },
  reader: { userId: string; corrects: boolean; opens: boolean },
): Promise<WorkSession[]> {
  const which = deps.sql`a.id IN (
    SELECT p.id FROM gym_pt_appointments p WHERE ${overSessions(deps.sql, ask)}
      ${ask.trainerId === null ? deps.sql`` : deps.sql`AND p.trainer_user_id = ${ask.trainerId}`}
      ${ask.unmarkedOnly ? deps.sql`AND p.status = 'booked' AND ${marksSessions(deps.sql, ask)}` : deps.sql``})`;
  const order = ask.unmarkedOnly ? deps.sql`a.starts_at, a.id` : deps.sql`a.starts_at DESC, a.id`;
  const [rows, clock] = await Promise.all([repo.namedAppointments(deps.sql, ask.gymId, which, order, ask.limit), repo.gymClock(deps.sql, ask.gymId)]);
  if (clock === null) throw notFound();
  return rows.map((row) => {
    const named = reader.corrects || row.trainerId === reader.userId;
    const view = { now: ask.now, freeCancelMinutes: clock.freeCancelMinutes, opens: named && reader.opens, gym: clock };
    return {
      ...shown(named ? row : { ...row, personName: null }, view),
      trainer: row.trainerId === null || row.trainerName === null ? null : { userId: row.trainerId, name: row.trainerName },
      markedBy: row.markedBy,
    };
  });
}

/** The gym's staff and their hours: everybody for staff who run the timetable, the
 *  reader's own row for anybody else. */
export async function getTrainers(deps: PtDeps, staffId: string, gymId: string, limit: Limit): Promise<PtTrainersResponse | null> {
  const standing = await standingOf(deps, gymId, staffId);
  if (!(await limit())) return null;
  const only = standing.manages ? null : staffId;
  const now = deps.now();
  const [clock, rows, timeOff, setup] = await Promise.all([
    repo.gymClock(deps.sql, gymId),
    repo.staffTrainers(deps.sql, gymId, only),
    repo.timeOffComing(deps.sql, gymId, only, now),
    // The steps are set up by whoever runs the timetable; nobody else is sent them.
    standing.manages ? repo.setupOf(deps.sql, gymId, now) : null,
  ]);
  if (clock === null) throw notFound();
  return ptTrainersResponseSchema.parse({
    timezone: clock.timezone,
    canManage: standing.manages,
    canBook: standing.confirms,
    freeCancelMinutes: clock.freeCancelMinutes,
    gymHasTypes: clock.hasTypes,
    setup,
    trainers: rows.map((r) => ({
      userId: r.userId,
      ...staffName(r),
      offers: r.offers,
      sessionMinutes: r.sessionMinutes,
      hours: r.hours,
      timeOff: timeOff
        .filter((o) => o.userId === r.userId)
        .map((o) => ({ id: o.id, fromDate: o.fromDate, toDate: o.toDate, fromMinute: o.fromMinute, toMinute: o.toMinute })),
      mine: r.userId === staffId,
    })),
  });
}

/** A trainer's hours and session length, replaced whole. Sessions already booked stay as
 *  they are, whatever the new hours. */
export async function saveTrainer(
  deps: PtDeps,
  staffId: string,
  gymId: string,
  trainerId: string,
  req: SavePtTrainerRequest,
  limit: Limit,
): Promise<PtTrainersResponse | null> {
  const standing = await standingOf(deps, gymId, staffId);
  if (!standing.manages && trainerId !== staffId) throw forbidden();
  await requireWritableGym(deps, standing.org);
  if (!(await limit())) return null;
  const saved = await deps.sql.begin(async (tx) => {
    await lockOrgRow(tx, gymId);
    const [before] = await repo.staffTrainers(tx, gymId, trainerId);
    if (before === undefined) return false;
    await repo.saveTrainer(tx, { gymId, userId: trainerId, ...req, now: deps.now() });
    await insertAudit(tx, {
      actorUserId: staffId,
      gymId,
      action: "org.trainer_hours_saved",
      targetType: "user",
      targetId: trainerId,
      meta: {
        offers: String(req.offers),
        sessionMinutes: String(req.sessionMinutes),
        ranges: String(req.hours.length),
        rangesBefore: String(before.hours.length),
      },
    });
    return true;
  });
  if (!saved) throw new OrgsError(404, "trainer_not_found", PT_WORDS.trainer_not_found);
  return await getTrainers(deps, staffId, gymId, () => Promise.resolve(true));
}

/** One week of one trainer, Monday to Sunday: the free times, the sessions booked and the classes they coach. */
export async function getWeek(deps: PtDeps, staffId: string, gymId: string, query: PtWeekQuery, limit: Limit): Promise<PtWeekResponse | null> {
  const standing = await standingOf(deps, gymId, staffId);
  if (!standing.manages && query.trainer !== staffId) throw forbidden();
  if (!(await limit())) return null;
  const [clock, trainers] = await Promise.all([repo.gymClock(deps.sql, gymId), repo.staffTrainers(deps.sql, gymId, query.trainer)]);
  const trainer = trainers[0];
  if (clock === null) throw notFound();
  if (trainer === undefined) throw new OrgsError(404, "trainer_not_found", PT_WORDS.trainer_not_found);

  const now = deps.now();
  const today = dayInTz(now, clock.timezone);
  const lastDay = addDays(today, PT_HORIZON_DAYS - 1);
  // Days gone by are read too, for marking who came; nothing on them is free.
  const firstDay = addDays(today, -PT_PAST_DAYS);
  const wanted = query.from === undefined ? today : query.from < firstDay ? firstDay : query.from > lastDay ? lastDay : query.from;
  const from = mondayOf(wanted);
  const to = addDays(from, PT_WEEK_DAYS - 1);
  const days = Array.from({ length: PT_WEEK_DAYS }, (_, n) => addDays(from, n));

  const offered =
    trainer.offers && trainer.sessionMinutes !== null
      ? ptOfferedTimes(trainer.hours, trainer.sessionMinutes, days.filter((day) => day >= today && day <= lastDay))
      : [];
  const [slots, appointments, coached, timeOff] = await Promise.all([
    repo.instantsOf(deps.sql, clock.timezone, offered),
    repo.appointmentsOf(deps.sql, gymId, trainer.userId, from, to),
    repo.classesCoached(deps.sql, gymId, trainer.userId, clock.timezone, from, to),
    repo.timeOffOn(deps.sql, gymId, trainer.userId, from, to),
  ]);
  // What takes the trainer's time: the sessions booked with them, the classes they coach
  // and their time off.
  const taken = [
    ...appointments.map((a) => ({ fromMs: a.startsAt.getTime(), toMs: a.startsAt.getTime() + a.minutes * 60_000 })),
    ...coached,
    ...timeOff,
  ];
  const free = ptFreeTimes(slots, { minutes: trainer.sessionMinutes ?? 0, taken, nowMs: now.getTime() });
  const view = { now, freeCancelMinutes: clock.freeCancelMinutes, opens: standing.confirms, gym: clock };
  return ptWeekResponseSchema.parse({
    trainerId: trainer.userId,
    timezone: clock.timezone,
    today,
    from,
    to,
    lastDay,
    firstDay,
    freeCancelMinutes: clock.freeCancelMinutes,
    currency: memberCurrencyForCountry(clock.country),
    sessionMinutes: trainer.sessionMinutes,
    offers: trainer.offers,
    days: days.map((localDate) => ({
      localDate,
      free: free.filter((t) => t.localDate === localDate).map((t) => t.startMinute),
      appointments: appointments.filter((a) => a.localDate === localDate).map((a) => shown(a, view)),
      classes: coached
        .filter((c) => c.localDate === localDate)
        .map((c) => ({ name: c.name, localStartMinute: c.localStartMinute, minutes: c.minutes })),
      timeOff: timeOff.flatMap((o) => {
        const on = ptTimeOffOnDay(o, localDate);
        return on === null ? [] : [{ id: o.id, ...on }];
      }),
    })),
  });
}

/** The people a session can be booked for, for staff who may read the member list. What
 *  each of them would be booked on is the booking's own rule, run for the session's day:
 *  the list never says a pack the booking would not charge. */
export async function getPeople(deps: PtDeps, staffId: string, gymId: string, query: PtPeopleQuery, limit: Limit): Promise<PtPeopleResponse | null> {
  const standing = await standingOf(deps, gymId, staffId);
  if (!standing.confirms) throw forbidden();
  if (!(await limit())) return null;
  const clock = await repo.gymClock(deps.sql, gymId);
  if (clock === null) throw notFound();
  const day = query.day ?? dayInTz(deps.now(), clock.timezone);
  const rows = await repo.peopleFor(deps.sql, gymId, query.query ?? "", day, PT_PEOPLE_SHOWN + 1);
  const page = rows.slice(0, PT_PEOPLE_SHOWN);
  const heldOn = clock.hasTypes ? await heldWithUsed(deps.sql, gymId, page.map((r) => r.entryId), [day]) : null;
  const people = page.map((r) => {
    const theirs = heldOn === null ? [] : heldOn(day, r.entryId);
    const cover = pickPtCover({ gymHasTypes: clock.hasTypes, day, held: theirs });
    const paying = cover.ok ? theirs.find((h) => h.id === cover.membershipId) : undefined;
    return {
      entryId: r.entryId,
      name: r.fullName,
      pt: paying === undefined ? null : { membership: paying.typeName, sessionsLeft: paying.membership.kind === "pack" ? paying.membership.classesLeft : null },
      limit: ptAllowanceOf(cover, theirs),
    };
  });
  // The people a session can be booked for first, then by name; the statement's order
  // only chose who is on the page.
  const byName = (a: string, b: string): number => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0);
  people.sort((a, b) => Number(a.pt === null) - Number(b.pt === null) || byName(a.name, b.name) || (a.entryId < b.entryId ? -1 : 1));
  return ptPeopleResponseSchema.parse({ gymHasTypes: clock.hasTypes, people, more: rows.length > PT_PEOPLE_SHOWN });
}
const DAY_MS = 24 * 60 * 60_000;

/** Who is booking or cancelling: staff, or a member of the app doing their own (17e-ii). */
export interface PtActor {
  userId: string;
  member: boolean;
}

/** Book a session for a person on the member list. */
export async function book(deps: PtDeps, staffId: string, gymId: string, req: BookPtRequest, limit: Limit): Promise<PtAppointment | null> {
  const standing = await standingOf(deps, gymId, staffId);
  if ((!standing.manages && req.trainerId !== staffId) || !standing.confirms) throw forbidden();
  await requireWritableGym(deps, standing.org);
  if (!(await limit())) return null;

  const outcome = await deps.sql.begin(async (tx): Promise<OrgsError | string> => {
    await lockOrgRow(tx, gymId);
    return await bookUnderLock(tx, deps.now(), gymId, req, { userId: staffId, member: false });
  });
  if (typeof outcome !== "string") throw outcome;
  return await appointmentView(deps, standing, gymId, outcome);
}

/** The booking itself, for staff and for a member's own: the caller's transaction holds the
 *  gym's lock, and has settled who `req.entryId` is. One rule for both; a member's is also
 *  held to the days the gym's bookings are open, and is answered in a member's words. The
 *  session's id, or the refusal. */
export async function bookUnderLock(tx: TransactionSql, now: Date, gymId: string, req: BookPtRequest, by: PtActor): Promise<OrgsError | string> {
  // The same request again: the session it made stands, and nothing is added.
  const again = await repo.byKey(tx, gymId, req.requestKey);
  if (again !== null) {
    const same =
      again.trainerId === req.trainerId &&
      again.entryId === req.entryId &&
      again.localDate === req.localDate &&
      again.localStartMinute === req.startMinute &&
      again.minutes === req.minutes;
    return same ? again.id : new OrgsError(409, "request_reused", PT_WORDS.request_reused);
  }
  const [clock, trainers, entry] = await Promise.all([
    repo.gymClock(tx, gymId),
    repo.staffTrainers(tx, gymId, req.trainerId),
    repo.currentEntry(tx, gymId, req.entryId),
  ]);
  const trainer = trainers[0];
  if (clock === null) return notFound();
  const words = by.member ? ptMemberWords(clock.orgType) : ptWords(clock.orgType);
  if (trainer === undefined) return new OrgsError(404, "trainer_not_found", by.member ? words.trainer_not_offering : PT_WORDS.trainer_not_found);
  if (entry === null) return new OrgsError(404, "person_not_found", ptWords(clock.orgType).person_not_found);

  const today = dayInTz(now, clock.timezone);
  const minutes = trainer.sessionMinutes;
  const offers = trainer.offers && minutes !== null;
  // The length the screen showed is the one booked: a trainer whose length has changed
  // since offers different times, and this one is no longer theirs.
  const isOffered =
    offers && minutes === req.minutes && ptOfferedTimes(trainer.hours, minutes, [req.localDate]).some((t) => t.startMinute === req.startMinute);
  // The time as an instant; none where the gym's clock skips it on that day.
  const [slot] = isOffered ? await repo.instantsOf(tx, clock.timezone, [{ localDate: req.localDate, startMinute: req.startMinute }]) : [];
  const startsAt = slot === undefined ? null : new Date(slot.startsAtMs);
  const span = startsAt === null || minutes === null ? null : { from: startsAt, to: new Date(startsAt.getTime() + minutes * 60_000) };
  // The calendar's far edge is written by the nightly job. Should it have missed a night,
  // the classes this trainer coaches are written here first for a day in the last week
  // of the window, so no session is booked on a day whose classes are not on the calendar yet.
  if (span !== null && req.localDate > addDays(today, PT_HORIZON_DAYS - 8)) {
    const scheduleIds = await repo.coachedSlotIds(tx, gymId, trainer.userId);
    if (scheduleIds.length > 0) await fillClassSessions(tx, { gymIds: [gymId], scheduleIds, now });
  }
  const [trainerTaken, personTaken, coached, timeOff, heldOn] = await Promise.all([
    span === null ? [] : repo.takenBy(tx, gymId, { trainerId: trainer.userId }, span.from, span.to),
    span === null ? [] : repo.takenBy(tx, gymId, { entryId: req.entryId }, span.from, span.to),
    // The timetable is written under this same lock, so the classes read here stand.
    span === null ? [] : repo.classesCoached(tx, gymId, trainer.userId, clock.timezone, req.localDate, req.localDate),
    // Time off is written under this same lock too.
    span === null ? [] : repo.timeOffOn(tx, gymId, trainer.userId, req.localDate, req.localDate),
    // What they hold, and the sessions already counted in this session's week and month:
    // every booking and cancel is written under this same lock, so the count stands.
    clock.hasTypes ? heldWithUsed(tx, gymId, [req.entryId], [req.localDate]) : null,
  ]);
  const held = heldOn === null ? [] : heldOn(req.localDate, req.entryId);
  const cover = pickPtCover({ gymHasTypes: clock.hasTypes, day: req.localDate, held });
  const busy = (taken: Awaited<ReturnType<typeof repo.takenBy>>) => startsAt !== null && minutes !== null && ptBusy(startsAt.getTime(), minutes, taken);
  const decision = decidePtBook({
    offers,
    offered: startsAt !== null,
    started: startsAt !== null && ptTime(now.getTime(), startsAt.getTime(), clock.freeCancelMinutes).started,
    tooFar: req.localDate > addDays(today, PT_HORIZON_DAYS - 1),
    // A member's own booking opens by personal training's own number of days.
    notOpenYet: by.member && startsAt !== null && startsAt.getTime() - now.getTime() > clock.opensDays * DAY_MS,
    trainerBusy: busy(trainerTaken),
    trainerInClass: busy(coached),
    trainerOff: busy(timeOff),
    personBusy: busy(personTaken),
    cover,
  });
  if (decision.kind === "refuse") {
    // A limit that is used is said with the membership's name and its number.
    const used = decision.reason === "limit_week" || decision.reason === "limit_month" ? ptAllowanceOf(cover, held) : null;
    return new OrgsError(STATUS[decision.reason], decision.reason, used === null ? words[decision.reason] : ptLimitUsedWords(used, by.member));
  }
  if (startsAt === null || minutes === null) throw new Error("a session was decided with no time");

  const id = await repo.insertAppointment(tx, {
    gymId,
    trainerId: trainer.userId,
    entryId: req.entryId,
    heldMembershipId: decision.membershipId,
    localDate: req.localDate,
    startMinute: req.startMinute,
    startsAt,
    minutes,
    packCharged: decision.chargePack,
    requestKey: req.requestKey,
    bookedBy: by.userId,
    now,
  });
  // The table's own refusal: the rule above read the same rows under the same lock, so
  // this is the backstop, answered in the rule's words.
  if (id === null) return new OrgsError(409, "time_taken", words.time_taken);
  // The pack is charged after the session exists, in the same transaction.
  if (decision.chargePack && decision.membershipId !== null && !(await chargePack(tx, gymId, decision.membershipId, now))) {
    throw new Error("a pack the rule chose had no session left");
  }
  await insertAudit(tx, {
    actorUserId: by.userId,
    gymId,
    action: by.member ? "member.pt_booked" : "org.pt_booked",
    targetType: "gym_pt_appointment",
    targetId: id,
    meta: { trainerId: trainer.userId, entryId: req.entryId, on: req.localDate, at: String(req.startMinute), packCharged: String(decision.chargePack) },
  });
  return id;
}

async function appointmentView(deps: PtDeps, standing: Standing, gymId: string, id: string): Promise<PtAppointment> {
  const [row, clock] = await Promise.all([repo.appointmentById(deps.sql, gymId, id, false), repo.gymClock(deps.sql, gymId)]);
  if (row === null || clock === null) throw appointmentNotFound();
  return shown(row, { now: deps.now(), freeCancelMinutes: clock.freeCancelMinutes, opens: standing.confirms, gym: clock });
}

/** The 409 a cancel answers past the free time until staff say which it is, or until the
 *  late cancel says yes to the fee it costs now: `packCharged` says whether a pack's session
 *  is at stake, `feeMinor` what a late cancel's fee is (0 for none, 18h-ii). */
export class PtLateCancel extends Error {
  readonly packCharged: boolean;
  readonly feeMinor: number;
  readonly currency: string;
  constructor(packCharged: boolean, feeMinor = 0, currency = "") {
    super(feeMinor > 0 ? lateCancelFeeWords(feeMinor, currency) : PT_WORDS.late_cancel);
    this.name = "PtLateCancel";
    this.packCharged = packCharged;
    this.feeMinor = feeMinor;
    this.currency = currency;
  }
}

/** Cancel a session. A cancel sent again finds it done. */
export async function cancel(
  deps: PtDeps,
  staffId: string,
  gymId: string,
  appointmentId: string,
  req: CancelPtRequest,
  limit: Limit,
): Promise<PtAppointment | null> {
  const standing = await standingOf(deps, gymId, staffId);
  // Whose session it is decides who may cancel it, so it is read before the lock.
  const seen = await repo.appointmentById(deps.sql, gymId, appointmentId, false);
  if (seen === null) throw appointmentNotFound();
  if (!standing.manages && seen.trainerId !== staffId) throw forbidden();
  await requireWritableGym(deps, standing.org);
  if (!(await limit())) return null;

  const refused = await deps.sql.begin(async (tx): Promise<OrgsError | PtLateCancel | null> => {
    await lockOrgRow(tx, gymId);
    return await cancelUnderLock(tx, deps.now(), gymId, appointmentId, req, { userId: staffId, member: false }, null);
  });
  if (refused !== null) throw refused;
  return await appointmentView(deps, standing, gymId, appointmentId);
}

/** The cancel itself, for staff and for a member's own: the caller's transaction holds the
 *  gym's lock. `onlyEntryId`: the one record whose session this may be (a member's own);
 *  anybody else's is not found. Null where it went through or was already done. */
export async function cancelUnderLock(
  tx: TransactionSql,
  now: Date,
  gymId: string,
  appointmentId: string,
  req: CancelPtRequest,
  by: PtActor,
  onlyEntryId: string | null,
): Promise<OrgsError | PtLateCancel | null> {
  const [row, clock] = await Promise.all([repo.appointmentById(tx, gymId, appointmentId, true), repo.gymClock(tx, gymId)]);
  if (row === null || clock === null) return appointmentNotFound();
  if (by.member && (onlyEntryId === null || row.entryId !== onlyEntryId)) return appointmentNotFound();
  // A late cancel that keeps the session used costs its fee: it goes through only where the
  // request says yes to that fee, the one it costs now. One given back costs nothing.
  const fee = ptFeesOfSession(clock, row)?.lateCancelMinor ?? 0;
  const feeSeen = req.giveBack || fee === 0 || req.feeMinor === fee;
  const decision = decidePtCancel({
    status: row.status,
    ...ptTime(now.getTime(), row.startsAt.getTime(), clock.freeCancelMinutes),
    packCharged: row.packCharged,
    // Only a session still booked can be charged; a cancel sent again is answered as before.
    lateOk: req.lateOk && (row.status !== "booked" || feeSeen),
    giveBack: req.giveBack,
  });
  if (decision.kind === "already") return null;
  if (decision.kind === "refuse") {
    if (decision.reason === "late_cancel") return new PtLateCancel(row.packCharged, fee, memberCurrencyForCountry(clock.country) ?? "");
    const words = by.member ? PT_MEMBER_CANCEL_WORDS : PT_WORDS;
    if (decision.reason === "kept_used") return new OrgsError(409, PT_KEPT_USED_ERROR, words.kept_used);
    if (decision.reason === "not_kept") return new OrgsError(409, PT_NOT_KEPT_ERROR, words.not_kept);
    return new OrgsError(409, "started", words.started);
  }
  await repo.markCancelled(tx, { gymId, id: row.id, status: decision.status, packCharged: row.packCharged && !decision.refundPack, now });
  if (decision.refundPack && row.heldMembershipId !== null) await givePackClassBack(tx, gymId, row.heldMembershipId, now);
  if (decision.status === "late_cancelled") await openPtFees(tx, gymId, [row.id], "late_cancel", now);
  await insertAudit(tx, {
    actorUserId: by.userId,
    gymId,
    action: by.member ? "member.pt_cancelled" : "org.pt_cancelled",
    targetType: "gym_pt_appointment",
    targetId: row.id,
    meta: { status: decision.status, packSessionBack: String(decision.refundPack) },
  });
  return null;
}

// ── CAME OR NO-SHOW (17e-iv-b) ──

/** Mark a session that has started: the person came, or did not. Whoever runs the timetable
 *  marks any trainer's; a trainer marks their own. The same mark again changes nothing, and
 *  a mark can be changed to the other. The session stays used either way, so no pack and
 *  no limit moves. */
export async function mark(
  deps: PtDeps,
  staffId: string,
  gymId: string,
  appointmentId: string,
  req: MarkPtRequest,
  limit: Limit,
): Promise<PtAppointment | null> {
  const standing = await standingOf(deps, gymId, staffId);
  // Whose session it is decides who may mark it, so it is read before the lock.
  const seen = await repo.appointmentById(deps.sql, gymId, appointmentId, false);
  if (seen === null) throw appointmentNotFound();
  if (!standing.manages && seen.trainerId !== staffId) throw forbidden();
  await requireWritableGym(deps, standing.org);
  if (!(await limit())) return null;

  const refused = await deps.sql.begin(async (tx): Promise<OrgsError | null> => {
    await lockOrgRow(tx, gymId);
    const now = deps.now();
    const [row, clock] = await Promise.all([repo.appointmentById(tx, gymId, appointmentId, true), repo.gymClock(tx, gymId)]);
    if (row === null || clock === null) return appointmentNotFound();
    const decision = decidePtMark({
      status: row.status,
      started: ptTime(now.getTime(), row.startsAt.getTime(), clock.freeCancelMinutes).started,
      to: req.status,
    });
    if (decision.kind === "already") return null;
    if (decision.kind === "refuse") return new OrgsError(409, decision.reason, PT_WORDS[decision.reason]);
    await repo.markAttendance(tx, { gymId, id: row.id, status: req.status, by: staffId });
    // A no-show opens its fee; came takes an unpaid one off (18h-ii).
    if (req.status === "no_show") await openPtFees(tx, gymId, [row.id], "no_show", now);
    else await removePtFees(tx, gymId, [row.id], now);
    await insertAudit(tx, {
      actorUserId: staffId,
      gymId,
      action: "org.pt_marked",
      targetType: "gym_pt_appointment",
      targetId: row.id,
      meta: { status: req.status, was: row.status },
    });
    return null;
  });
  if (refused !== null) throw refused;
  return await appointmentView(deps, standing, gymId, appointmentId);
}

// ── A TRAINER'S TIME OFF (17e-iii-b) ──

/** The 409 a time off answers while sessions or classes in it are not confirmed. */
export class PtTimeOffAsk extends Error {
  readonly over: PtTimeOffOver;
  constructor(over: PtTimeOffOver, orgType: unknown) {
    super(ptTimeOffOverMessage(orgType));
    this.name = "PtTimeOffAsk";
    this.over = over;
  }
}

/** One value for exactly these sessions and classes. */
const timeOffMark = (sessions: readonly repo.InTimeOff[], classes: readonly repo.InTimeOff[]): string =>
  createHash("sha256")
    .update(`s:${sessions.map((x) => x.id).sort().join(",")}|c:${classes.map((x) => x.id).sort().join(",")}`)
    .digest("hex");

/** Time off for a trainer: whole days, or some hours of one day. Sessions already booked
 *  with them in it, and classes they coach in it, are named first and nothing is written;
 *  confirmed, they stay as they are, since the app never cancels a paid session by itself. */
export async function addTimeOff(
  deps: PtDeps,
  staffId: string,
  gymId: string,
  trainerId: string,
  req: AddPtTimeOffRequest,
  limit: Limit,
): Promise<PtTrainersResponse | null> {
  const standing = await standingOf(deps, gymId, staffId);
  if (!standing.manages && trainerId !== staffId) throw forbidden();
  await requireWritableGym(deps, standing.org);
  if (!(await limit())) return null;

  const refused = await deps.sql.begin(async (tx): Promise<OrgsError | PtTimeOffAsk | null> => {
    await lockOrgRow(tx, gymId);
    // The same request again: the time off it made stands, and nothing is added.
    const again = await repo.timeOffByKey(tx, gymId, req.requestKey);
    if (again !== null) {
      const same =
        again.userId === trainerId &&
        again.fromDate === req.fromDate &&
        again.toDate === req.toDate &&
        again.fromMinute === req.fromMinute &&
        again.toMinute === req.toMinute;
      return same ? null : new OrgsError(409, "request_reused", PT_WORDS.request_reused);
    }
    const [clock, trainers] = await Promise.all([repo.gymClock(tx, gymId), repo.staffTrainers(tx, gymId, trainerId)]);
    const trainer = trainers[0];
    if (clock === null) return notFound();
    if (trainer === undefined) return new OrgsError(404, "trainer_not_found", PT_WORDS.trainer_not_found);
    if (trainer.sessionMinutes === null) return new OrgsError(409, "time_off_no_hours", ptWords(clock.orgType).time_off_no_hours);

    const now = deps.now();
    const today = dayInTz(now, clock.timezone);
    const [span, coming] = await Promise.all([repo.timeOffInstants(tx, clock.timezone, req), repo.timeOffComing(tx, gymId, trainerId, now)]);
    const refusal = ptTimeOffRefusal({
      onTheClock: span.onTheClock,
      over: span.to.getTime() <= now.getTime(),
      today,
      fromDate: req.fromDate,
      coming: coming.length,
    });
    if (refusal !== null) return new OrgsError(409, refusal, ptWords(clock.orgType)[refusal]);

    // The calendar's far edge is written by the nightly job; should it have missed a night,
    // this trainer's classes are written first, so every class in the window can be named.
    const lastDay = addDays(today, PT_HORIZON_DAYS - 1);
    if (req.fromDate <= lastDay && req.toDate > addDays(today, PT_HORIZON_DAYS - 8)) {
      const scheduleIds = await repo.coachedSlotIds(tx, gymId, trainerId);
      if (scheduleIds.length > 0) await fillClassSessions(tx, { gymIds: [gymId], scheduleIds, now });
    }
    // Bookings and the timetable are written under this same lock, so what is read here stands.
    const [sessions, classes] = await Promise.all([
      repo.sessionsInSpan(tx, gymId, trainerId, span.from, span.to, now),
      repo.classesInSpan(tx, gymId, trainerId, span.from, span.to, now),
    ]);
    if (sessions.length + classes.length > 0 && timeOffMark(sessions, classes) !== req.confirm) {
      const named = (rows: readonly repo.InTimeOff[]) => ({
        count: rows.length,
        shown: rows.slice(0, PT_TIME_OFF_OVER_SHOWN).map((r) => ({
          ...r,
          name: r.name === null ? null : fullName({ displayName: r.name, email: null, recordName: null }).name,
        })),
      });
      return new PtTimeOffAsk(
        ptTimeOffOverSchema.parse({
          mark: timeOffMark(sessions, classes),
          sessions: named(sessions),
          classes: { count: classes.length, shown: classes.slice(0, PT_TIME_OFF_OVER_SHOWN) },
          classesUpTo: lastDay,
        }),
        clock.orgType,
      );
    }

    const id = await repo.insertTimeOff(tx, { gymId, userId: trainerId, off: req, from: span.from, to: span.to, requestKey: req.requestKey, createdBy: staffId, now });
    await insertAudit(tx, {
      actorUserId: staffId,
      gymId,
      action: "org.trainer_time_off_added",
      targetType: "user",
      targetId: trainerId,
      meta: {
        timeOffId: id,
        from: req.fromDate,
        to: req.toDate,
        hours: req.fromMinute === null || req.toMinute === null ? "all day" : `${String(req.fromMinute)}-${String(req.toMinute)}`,
        sessionsInIt: String(sessions.length),
        classesInIt: String(classes.length),
      },
    });
    return null;
  });
  if (refused !== null) throw refused;
  return await getTrainers(deps, staffId, gymId, () => Promise.resolve(true));
}

/** One time off removed: the trainer's times are free again. One already gone changes nothing. */
export async function removeTimeOff(
  deps: PtDeps,
  staffId: string,
  gymId: string,
  trainerId: string,
  timeOffId: string,
  limit: Limit,
): Promise<PtTrainersResponse | null> {
  const standing = await standingOf(deps, gymId, staffId);
  if (!standing.manages && trainerId !== staffId) throw forbidden();
  await requireWritableGym(deps, standing.org);
  if (!(await limit())) return null;
  await deps.sql.begin(async (tx) => {
    await lockOrgRow(tx, gymId);
    if (!(await repo.deleteTimeOff(tx, gymId, trainerId, timeOffId))) return;
    await insertAudit(tx, {
      actorUserId: staffId,
      gymId,
      action: "org.trainer_time_off_removed",
      targetType: "user",
      targetId: trainerId,
      meta: { timeOffId },
    });
  });
  return await getTrainers(deps, staffId, gymId, () => Promise.resolve(true));
}
