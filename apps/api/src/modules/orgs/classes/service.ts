// SETTING A GYM'S TIMETABLE — Part 3 §13.3, ROADMAP 17b-i.
//
// **THE WORST THING THIS CARD COULD DO TO A REAL PERSON**, and the sentence the
// first test in `classes.routes.test.ts` was written from: put a class on the
// calendar at the wrong hour, so somebody turns up to a locked room — or show
// one gym's timetable, and the name of its coach, to a different gym. The first
// is the fill's business (`fill.ts` holds the rule and the measurements); the
// second is this file's, and it is the whole reason every function below starts
// on the same gate.
//
// **17b-ii-a ADDS THE OTHER DIRECTION OF THAT SECOND ONE**, and it is this
// card's own worst thing: a repeat now names its own coach, so a request can
// hand the server any uuid on earth and a gym's timetable could say a person
// teaches Tuesday's class who is not that gym's staff at all — another gym's
// trainer, or one who has left. The FK behind the column points at `users` and
// would take it; `coachIsStaff`, asked inside every write under the gym's lock,
// is what refuses it, and the read names a coach only while they are still this
// gym's active staff.
//
// **EVERY ROUTE HERE — THE READ INCLUDED — IS `schedule.manage`.** §13.3 grants
// it to owner and manager, and grants a trainer a look at "the lists of their
// own classes", which is a SCOPE and not a tick: `gym_staff` has no group
// column, so approximating it with this tick would hand a trainer the gym's
// whole timetable AND the power to rewrite it. Gating the read as well is
// narrower than §13.3 strictly needs and is the reversible direction —
// `staff.manage`'s reasoning verbatim. The read a trainer and a member actually
// want is the CALENDAR, and that is 17b-ii's and 17d's, gated on being this
// gym's audience.
//
// **WRITES GO THROUGH `requireWritablePrivilege`, READS THROUGH
// `requirePrivilege`** — §4.2's read-only console, unchanged: a gym with no live
// plan keeps reading its own timetable and cannot change it, exactly like its
// roster and its opening hours. No new refusal vocabulary is invented here.
import type { Sql } from "postgres";
import {
  CLASS_FILL_HORIZON_DAYS,
  classColourSchema,
  classSessionStatusSchema,
  gymClassesResponseSchema,
  gymClassWeekResponseSchema,
  type BulkEditGymClassSchedulesRequest,
  type ClassBookingsEnding,
  type ClassOverSessions,
  type ChangeGymClassSessionRequest,
  type CreateGymClassScheduleRequest,
  type CreateGymClassTypeRequest,
  type GymClassesResponse,
  type GymClassSchedule,
  type GymClassType,
  type GymClassWeekResponse,
  type SetClassOnlineRequest,
  type ClassOnlineAffected,
  classOnlineAffectedSchema,
  type UpdateGymClassScheduleRequest,
  type UpdateGymClassTypeRequest,
} from "@app/shared";
import { fullName } from "../leaderboard/rank.js";
import { OrgsError, requirePrivilege, requireWritablePrivilege } from "../service.js";
import type { EndingPersonRow } from "./bookingsRepo.js";
import * as repo from "./repo.js";
import * as online from "./onlineRepo.js";

/** A person whose booking a change would end, as staff read them: the name as on
 *  Members, never an email. */
export function endingPerson(r: EndingPersonRow): ClassBookingsEnding["people"][number] {
  const named = fullName(r);
  return {
    id: r.bookingId,
    name: named.name,
    initials: named.name === null ? "" : named.initials,
    waiting: r.waiting,
    className: r.className,
    localDate: r.localDate,
    localStartMinute: r.localStartMinute,
  };
}

const toEnding = (h: repo.HasBookings): ClassBookingsEnding => ({ ...h.ending, people: h.ending.people.map(endingPerson) });

/** A change that ends people's bookings answers either with the screen it was made on
 *  or, until the request confirms their number, with who they are: the route turns that
 *  into a 409 `class_has_bookings`, and the screen asks before sending the number back
 *  as `confirmBookings` (17c-ii-a). */
export type BookingsAnswer<T> = { kind: "ok"; body: T } | { kind: "bookings"; ending: ClassBookingsEnding };

/** A change that would put a class over personal training sessions booked with its coach
 *  answers with the sessions until the request confirms their mark: the route turns
 *  that into a 409 `class_over_pt_sessions`, and the screen asks before sending their
 *  mark back as `confirmTrainerSessions` (17e-iii-a). */
export type SessionsAnswer<T> = { kind: "ok"; body: T } | { kind: "sessions"; sessions: ClassOverSessions };

/** The sessions as staff who run the timetable read them: the trainer and the person by
 *  name, never an email where there is a name. */
function toSessions(over: repo.OverSessions): { kind: "sessions"; sessions: ClassOverSessions } {
  return {
    kind: "sessions",
    sessions: {
      count: over.count,
      mark: over.mark,
      shown: over.shown.map((r) => ({
        id: r.appointmentId,
        trainerName: fullName({ displayName: r.trainerName, email: r.trainerEmail, recordName: null }).name ?? r.trainerEmail,
        name: r.personName === null ? null : fullName({ displayName: r.personName, email: null, recordName: null }).name,
        className: r.className,
        localDate: r.localDate,
        localStartMinute: r.localStartMinute,
        minutes: r.minutes,
      })),
    },
  };
}

export interface ClassesDeps {
  sql: Sql;
  /** THE CLOCK, INJECTED. Every date this module writes is worked out from it —
   *  the eight-week horizon, "which sessions are in the future", the archive
   *  stamp — so a test that cannot move it can only prove the calendar by
   *  waiting for a summer-time weekend. */
  now: () => Date;
}

/** The module's standing 404, for a class type AND for a repeat. Identical in
 *  wording to the orgs module's, and deliberately so: a class that does not
 *  exist and a class belonging to somebody else's gym must be
 *  indistinguishable, and a second sentence here would be the difference a
 *  stranger could read. One sentence covers both for the same reason — "that
 *  repeat was not found" beside "that class was not found" would tell a caller
 *  which of the two ids it guessed right. */
const NOT_FOUND_MESSAGE = "That class was not found.";

/** A date the user typed, made real before it reaches Postgres.
 *
 *  `2026-02-31` matches the wire schema's pattern and is not a day; Postgres
 *  refusing the `::date` cast is a 500 nobody can act on. Same split, same
 *  reason, as `requireCalendarDate` one module up — written here rather than
 *  imported because that one is not exported and duplicating a four-line
 *  calendar check is cheaper than widening another module's surface.
 *
 *  **`Date.UTC` and not `new Date(text)`** — the second is timezone-dependent
 *  parsing, and the question being asked ("is 2026-02-31 a date at all") has no
 *  timezone in it. The year-zero hole is closed by the wire pattern's four
 *  digits plus the round-trip below. */
function requireCalendarDate(text: string, field: string): string {
  const parts = text.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const made = new Date(Date.UTC(year, month - 1, day));
  if (
    !Number.isInteger(year) ||
    made.getUTCFullYear() !== year ||
    made.getUTCMonth() !== month - 1 ||
    made.getUTCDate() !== day
  ) {
    throw new OrgsError(400, "validation_error", `${field}: not a real date`);
  }
  return text;
}

function toClassType(row: repo.ClassTypeRow): GymClassType {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    minutes: row.minutes,
    places: row.places,
    coachUserId: row.coachUserId,
    coachName: row.coachName,
    // PARSED, NOT CAST (R2.3, and CLAUDE.md §4's no-`as` rule outside adapters).
    // The column's CHECK holds the same list as `CLASS_COLOURS`, so this can
    // only fail if the two have drifted — and a `as ClassColour` there would
    // paint a colour the web has never heard of into a gym's calendar rather
    // than saying so.
    colour: classColourSchema.parse(row.colour),
    openGym: row.openGym,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
  };
}

function toSchedule(row: repo.ClassScheduleRow): GymClassSchedule {
  return {
    id: row.id,
    classTypeId: row.classTypeId,
    weekdays: row.weekdays,
    startMinute: row.startMinute,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    minutes: row.minutes,
    places: row.places,
    coachUserId: row.coachUserId,
    coachName: row.coachName,
    nextDates: row.nextDates,
    sessionsAhead: row.sessionsAhead,
    datesComplete: row.datesComplete,
    finished: row.finished,
    startedToday: row.startedToday,
    online: row.online,
    onlineLink: row.onlineLink,
  };
}

/** ONE PLACE TURNS THE ROWS INTO THE ANSWER, so the six routes that all reply
 *  with the whole timetable cannot each shape it slightly differently.
 *
 *  **ARCHIVED TYPES ARE A SEPARATE LIST ALL THE WAY DOWN TO THE STATEMENT THAT
 *  READS THEM**, because they are a different question and a different bound:
 *  the live list is what the gym runs and is capped, the archived list is what
 *  it used to run and is a PAGE of an unbounded set. Round one's C/H-2 is what
 *  moved the split from here into the repo. Their repeats are stopped by
 *  construction (the archive does it in the same transaction), so they carry
 *  none. */
function toResponse(row: repo.TimetableRow): GymClassesResponse {
  const schedulesByType = new Map<string, GymClassSchedule[]>();
  for (const s of row.schedules) {
    const list = schedulesByType.get(s.classTypeId) ?? [];
    list.push(toSchedule(s));
    schedulesByType.set(s.classTypeId, list);
  }
  return gymClassesResponseSchema.parse({
    timezone: row.timezone,
    clockFormat: row.clockFormat,
    horizonDays: CLASS_FILL_HORIZON_DAYS,
    // THE TWO LISTS ARE THE REPO'S, NOT A FILTER OVER ONE. They were one array
    // split by `archivedAt` here, which is what let round one's C/H-2 hide: a
    // truncated read looks exactly like a gym with fewer archived classes.
    entries: row.types.map((t) => ({
      type: toClassType(t),
      schedules: schedulesByType.get(t.id) ?? [],
    })),
    archived: row.archived.map(toClassType),
    archivedTotal: row.archivedTotal,
  });
}

async function readOr404(deps: ClassesDeps, gymId: string): Promise<GymClassesResponse> {
  const row = await repo.readTimetable(deps.sql, gymId, { now: deps.now() });
  // Unreachable in practice — the gate above every caller has already read the
  // org — but a gym deleted between that read and this one must not surface as
  // a 500.
  if (row === null) throw new OrgsError(404, "org_not_found", "Organisation not found.");
  return toResponse(row);
}

/** WHAT DOES THIS GYM RUN — the console's Classes screen, whole. */
export async function getTimetable(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
): Promise<GymClassesResponse> {
  await requirePrivilege(deps, gymId, userId, "schedule.manage");
  return await readOr404(deps, gymId);
}

/** The class's limit of time slots running at once, for a new one and a change. */
const slotLimitText = (cap: number) =>
  `This class is at its limit of ${String(cap)} time slots. Cancel one you no longer run first.`;

/** The class's limit of time slots listed. It fills only while changes from a
 *  date wait to start, so it never asks the gym to cancel anything. */
const listedLimitText = (cap: number) =>
  `This class can list ${String(cap)} time slots, counting ones changed from a date that has not come yet`;

/** Turn a repo outcome into this module's refusals, in ONE place: six routes
 *  share four outcomes, and a `switch` per route is four chances for one of them
 *  to answer 200 on a failure nobody mapped. */
function throwOnFailure(outcome: repo.ClassWriteOutcome): void {
  switch (outcome.kind) {
    case "ok":
      return;
    case "not_found":
      throw new OrgsError(404, "class_not_found", NOT_FOUND_MESSAGE);
    case "coach_not_staff":
      // 400 and not 404: the caller is allowed to know that the person they
      // picked is not on this gym's staff — they can see the staff list — and a
      // 404 here would look like the CLASS was missing.
      throw new OrgsError(
        400,
        "coach_not_staff",
        "Pick somebody on your staff, or leave it blank.",
      );
    case "clashes":
      // 409 and not 400: the request is well formed and would have been fine a
      // moment ago or with a different time. It names what to do about it,
      // because "already exists" without that is a dead end.
      throw new OrgsError(
        409,
        "repeat_clashes",
        "This class already has a time slot at this time on one of those days. Cancel that time slot first, or pick another time.",
      );
    case "name_taken":
      throw new OrgsError(409, "class_name_taken", "You already have a class with this name. Pick another name.");
    case "too_many":
      throw new OrgsError(
        409,
        "too_many_classes",
        `You're at the limit of ${String(outcome.cap)} classes. Archive one you no longer run first.`,
      );
    case "too_many_slots":
      throw new OrgsError(409, "too_many_classes", slotLimitText(outcome.cap));
    case "too_many_listed":
      throw new OrgsError(
        409,
        "too_many_listed",
        `${listedLimitText(outcome.cap)}, and already has ${String(outcome.would - 1)}. Add this one once those dates have passed.`,
      );
    default: {
      // Exhaustive: a fifth outcome added to the repo fails to compile here
      // rather than falling through to a 200.
      const never: never = outcome;
      throw new Error(`unhandled class write outcome: ${JSON.stringify(never)}`);
    }
  }
}

/** `UpdateGymClassTypeRequest` IS `CreateGymClassTypeRequest` today — the update
 *  is a replace, not a merge — so this takes the one type rather than a union of
 *  two names for it. Both call sites still pass their own named type, which is
 *  what keeps the day they diverge a compile error here rather than a silent
 *  widening. */
function typeInput(req: CreateGymClassTypeRequest): repo.ClassTypeInput {
  const description = req.description ?? "";
  return {
    name: req.name,
    // An empty box means "no description", not an empty one — a screen that then
    // rendered "" under a dangling heading is `closeGymDayRequestSchema`'s
    // lesson, one table over.
    description: description.length === 0 ? null : description,
    minutes: req.minutes,
    places: req.places ?? null,
    coachUserId: req.coachUserId ?? null,
    colour: req.colour,
    openGym: req.openGym ?? false,
  };
}

export async function createClassType(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  req: CreateGymClassTypeRequest,
): Promise<GymClassesResponse> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  throwOnFailure(
    await repo.createClassType(deps.sql, { ...typeInput(req), gymId, actorUserId: userId }),
  );
  return await readOr404(deps, gymId);
}

export async function updateClassType(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  classTypeId: string,
  req: UpdateGymClassTypeRequest,
): Promise<SessionsAnswer<GymClassesResponse>> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const outcome = await repo.updateClassType(deps.sql, {
    ...typeInput(req),
    gymId,
    classTypeId,
    confirmTrainerSessions: req.confirmTrainerSessions ?? null,
    actorUserId: userId,
    now: deps.now(),
    clock: deps.now,
  });
  if (outcome.kind === "over_sessions") return toSessions(outcome);
  throwOnFailure(outcome);
  return { kind: "ok", body: await readOr404(deps, gymId) };
}

export async function archiveClassType(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  classTypeId: string,
  confirmBookings: string | null,
): Promise<BookingsAnswer<GymClassesResponse>> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const outcome = await repo.archiveClassType(deps.sql, {
    gymId,
    classTypeId,
    confirmBookings,
    actorUserId: userId,
    now: deps.now(),
    clock: deps.now,
  });
  if (outcome.kind === "has_bookings") return { kind: "bookings", ending: toEnding(outcome) };
  throwOnFailure(outcome);
  return { kind: "ok", body: await readOr404(deps, gymId) };
}

/** BRING A CLASS BACK (Kd, 2026-09-22 — Mindbody's way, not TeamUp's; the repo
 *  carries the ruling). A write, so the read-only console refuses it like every
 *  other change. */
export async function restoreClassType(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  classTypeId: string,
): Promise<GymClassesResponse> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  throwOnFailure(
    await repo.restoreClassType(deps.sql, {
      gymId,
      classTypeId,
      actorUserId: userId,
      now: deps.now(),
      clock: deps.now,
    }),
  );
  return await readOr404(deps, gymId);
}

export async function createSchedule(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  classTypeId: string,
  req: CreateGymClassScheduleRequest,
): Promise<SessionsAnswer<GymClassesResponse>> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const outcome = await repo.createSchedule(deps.sql, {
    gymId,
    classTypeId,
    weekdays: req.weekdays,
    startMinute: req.startMinute,
    startsOn: requireCalendarDate(req.startsOn, "startsOn"),
    endsOn:
      req.endsOn === undefined || req.endsOn === null
        ? null
        : requireCalendarDate(req.endsOn, "endsOn"),
    minutes: req.minutes,
    places: req.places,
    coachUserId: req.coachUserId,
    online: req.online ?? false,
    onlineLink: req.onlineLink ?? null,
    confirmTrainerSessions: req.confirmTrainerSessions ?? null,
    actorUserId: userId,
    now: deps.now(),
    clock: deps.now,
  });
  if (outcome.kind === "over_sessions") return toSessions(outcome);
  throwOnFailure(outcome);
  return { kind: "ok", body: await readOr404(deps, gymId) };
}

/** A change from a date answers either with the screen it was made on or, when
 *  a move would replace classes the gym changed or cancelled on their own, with
 *  how many — the route turns that into a 409 carrying the count, and the
 *  screen asks before sending it back as `confirmReplace`. */
export type SlotChangeAnswer<T> = BookingsAnswer<T> | SessionsAnswer<T> | { kind: "replaces"; count: number };

/** A time slot change's refusals, in one place for both of its doors. Returns
 *  the date it was made from, or the count to ask about. */
function slotOutcome(
  outcome: repo.SlotChangeOutcome,
  /** Where the change was made: the Classes list (an Update from date) or
   *  the Calendar's "This and future classes" (a class, no date box). */
  door: "list" | "calendar",
):
  | { kind: "ok"; localDate: string }
  | { kind: "replaces"; count: number }
  | { kind: "bookings"; ending: ClassBookingsEnding }
  | { kind: "sessions"; sessions: ClassOverSessions } {
  switch (outcome.kind) {
    case "ok":
    case "replaces":
      return outcome;
    case "has_bookings":
      return { kind: "bookings", ending: toEnding(outcome) };
    case "over_sessions":
      return toSessions(outcome);
    case "not_found":
      throw new OrgsError(404, "class_not_found", NOT_FOUND_MESSAGE);
    case "coach_not_staff":
      throw new OrgsError(
        400,
        "coach_not_staff",
        "Pick somebody on your staff, or leave it blank.",
      );
    case "clashes":
      throw new OrgsError(
        409,
        "repeat_clashes",
        "This class already has a time slot at this time on one of those days. Cancel that time slot first, or pick another time.",
      );
    case "from_outside":
      throw new OrgsError(
        409,
        "class_update_from",
        outcome.verdict === "past"
          ? "That date has passed. Pick today or a later date."
          : "Pick a date on the calendar while this time slot runs.",
      );
    case "time_passed":
      throw new OrgsError(
        409,
        "class_time_passed",
        "That time has already passed on that day. Pick a later time, or a later date.",
      );
    case "started":
      throw new OrgsError(
        409,
        "class_started",
        "This class has already started, so it can't be changed now.",
      );
    case "cancelled":
      throw new OrgsError(
        409,
        "class_day_cancelled",
        "This class is cancelled. Un-cancel it first, then edit it.",
      );
    case "day_clashes":
      throw new OrgsError(
        409,
        "class_day_clashes",
        "This class already runs at that time on this day. Pick another time.",
      );
    case "too_many":
      throw new OrgsError(409, "too_many_classes", slotLimitText(outcome.cap));
    case "too_many_listed":
      throw new OrgsError(
        409,
        "too_many_listed",
        `${listedLimitText(outcome.cap)}, and this change would make ${String(outcome.would)}. ${
          door === "list" ? "Pick the earliest Update from date" : "Pick an earlier class"
        }, or wait until those dates have passed.`,
      );
    default: {
      const never: never = outcome;
      throw new Error(`unhandled slot change outcome: ${JSON.stringify(never)}`);
    }
  }
}

/** CHANGE A TIME SLOT FROM A DATE — its days, start time, length, size and
 *  coach (§13.3's "this day and later"; `repo.changeSlotFrom` says what each
 *  class from that date gets). */
export async function updateSchedule(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  scheduleId: string,
  req: UpdateGymClassScheduleRequest,
): Promise<SlotChangeAnswer<GymClassesResponse>> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const done = slotOutcome(
    await repo.changeSlotFrom(deps.sql, {
      gymId,
      target: {
        by: "slot",
        scheduleId,
        updateFrom: requireCalendarDate(req.updateFrom, "updateFrom"),
        weekdays: req.weekdays,
      },
      startMinute: req.startMinute,
      minutes: req.minutes,
      places: req.places,
      coachUserId: req.coachUserId,
      confirmReplace: req.confirmReplace ?? null,
      confirmBookings: req.confirmBookings ?? null,
      confirmTrainerSessions: req.confirmTrainerSessions ?? null,
      actorUserId: userId,
      now: deps.now(),
      clock: deps.now,
    }),
    "list",
  );
  if (done.kind !== "ok") return done;
  return { kind: "ok", body: await readOr404(deps, gymId) };
}

/** BULK EDIT — a new length, size or coach for several time slots of one class
 *  from one date (`repo.bulkChangeSlots`). */
export async function bulkEditSchedules(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  classTypeId: string,
  req: BulkEditGymClassSchedulesRequest,
): Promise<SessionsAnswer<GymClassesResponse>> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const outcome = await repo.bulkChangeSlots(deps.sql, {
    gymId,
    classTypeId,
    scheduleIds: req.scheduleIds,
    updateFrom: requireCalendarDate(req.updateFrom, "updateFrom"),
    set: req.set,
    confirmTrainerSessions: req.confirmTrainerSessions ?? null,
    actorUserId: userId,
    now: deps.now(),
    clock: deps.now,
  });
  if (outcome.kind === "from_outside" && outcome.verdict !== "past") {
    throw new OrgsError(
      409,
      "class_update_from",
      "Pick a date on the calendar while every ticked time slot runs.",
    );
  }
  const done = slotOutcome(outcome, "list");
  if (done.kind === "sessions") return done;
  return { kind: "ok", body: await readOr404(deps, gymId) };
}

// ── THE WEEK VIEW AND "THIS DAY ONLY" (17b-ii-b-i) ──────────────────────────

async function readWeekOr404(
  deps: ClassesDeps,
  gymId: string,
  week: string | null,
): Promise<GymClassWeekResponse> {
  const row = await repo.readWeek(deps.sql, gymId, { week, now: deps.now() });
  if (row === null) throw new OrgsError(404, "org_not_found", "Organisation not found.");
  return gymClassWeekResponseSchema.parse({
    timezone: row.timezone,
    clockFormat: row.clockFormat,
    today: row.today,
    weekStart: row.weekStart,
    lastWeekStart: row.lastWeekStart,
    nextClassDay: row.nextClassDay,
    sessions: row.sessions.map((s) => ({
      id: s.id,
      classTypeId: s.classTypeId,
      scheduleId: s.scheduleId,
      name: s.name,
      colour: classColourSchema.parse(s.colour),
      openGym: s.openGym,
      localDate: s.localDate,
      startMinute: s.startMinute,
      startsAt: s.startsAt.toISOString(),
      minutes: s.minutes,
      places: s.places,
      coachUserId: s.coachUserId,
      coachName: s.coachName,
      status: classSessionStatusSchema.parse(s.status),
      changedAlone: s.changedAlone,
      online: s.online,
      onlineLink: s.onlineLink,
      onlineAlone: s.onlineAlone,
      ended: s.ended,
      started: s.started,
    })),
  });
}

/** ONE WEEK OF THE GYM'S CALENDAR. `schedule.manage`, like the rest of Classes. */
export async function getWeek(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  week: string | undefined,
): Promise<GymClassWeekResponse> {
  await requirePrivilege(deps, gymId, userId, "schedule.manage");
  return await readWeekOr404(
    deps,
    gymId,
    week === undefined ? null : requireCalendarDate(week, "week"),
  );
}

async function writeDay(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  sessionId: string,
  input: repo.ClassDayInput,
  confirmTrainerSessions: string | null = null,
): Promise<BookingsAnswer<GymClassWeekResponse> | SessionsAnswer<GymClassWeekResponse>> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const outcome = await repo.changeSession(deps.sql, {
    ...input,
    gymId,
    sessionId,
    confirmTrainerSessions,
    actorUserId: userId,
    now: deps.now(),
    clock: deps.now,
  });
  switch (outcome.kind) {
    case "ok":
      // The week the date is in, so the screen redraws what it is looking at.
      return { kind: "ok", body: await readWeekOr404(deps, gymId, outcome.localDate) };
    case "has_bookings":
      return { kind: "bookings", ending: toEnding(outcome) };
    case "over_sessions":
      return toSessions(outcome);
    case "not_found":
      throw new OrgsError(404, "class_not_found", NOT_FOUND_MESSAGE);
    case "coach_not_staff":
      throw new OrgsError(
        400,
        "coach_not_staff",
        "Pick somebody on your staff, or leave it blank.",
      );
    case "started":
      throw new OrgsError(
        409,
        "class_started",
        "This class has already started, so it can't be changed now.",
      );
    case "cancelled":
      throw new OrgsError(
        409,
        "class_day_cancelled",
        "This class is cancelled. Un-cancel it first, then edit it.",
      );
    case "time_passed":
      throw new OrgsError(
        409,
        "class_time_passed",
        "That time has already passed on this day. Pick a later one.",
      );
    case "time_missing":
      throw new OrgsError(
        409,
        "class_time_missing",
        "The clocks go forward on this day, so that time doesn't exist. Pick another time.",
      );
    case "clashes":
      throw new OrgsError(
        409,
        "class_day_clashes",
        // Un-cancel has no time to pick, so its refusal names the way out.
        input.action === "restore"
          ? "This class already runs at this time on this day. Edit or cancel that one first."
          : "This class already runs at that time on this day. Pick another time.",
      );
    default: {
      const never: never = outcome;
      throw new Error(`unhandled class day outcome: ${JSON.stringify(never)}`);
    }
  }
}

/** EDIT ONE CLASS: its start time, length, places and coach, for this class
 *  only, or for this one and every future one of its time slot — the time
 *  slot's own change, made from this class's date. */
export async function changeClassSession(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  sessionId: string,
  req: ChangeGymClassSessionRequest,
): Promise<SlotChangeAnswer<GymClassWeekResponse>> {
  if (req.scope === "this") {
    return await writeDay(
      deps,
      userId,
      gymId,
      sessionId,
      { action: "change", startMinute: req.startMinute, minutes: req.minutes, places: req.places, coachUserId: req.coachUserId },
      req.confirmTrainerSessions ?? null,
    );
  }
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const done = slotOutcome(
    await repo.changeSlotFrom(deps.sql, {
      gymId,
      target: { by: "session", sessionId },
      startMinute: req.startMinute,
      minutes: req.minutes,
      places: req.places,
      coachUserId: req.coachUserId,
      confirmReplace: req.confirmReplace ?? null,
      confirmBookings: req.confirmBookings ?? null,
      confirmTrainerSessions: req.confirmTrainerSessions ?? null,
      actorUserId: userId,
      now: deps.now(),
      clock: deps.now,
    }),
    "calendar",
  );
  if (done.kind !== "ok") return done;
  return { kind: "ok", body: await readWeekOr404(deps, gymId, done.localDate) };
}

/** Who a change to a time slot's online answer (`scheduleId`) or one class's
 *  (`sessionId`) would reach, for the box that asks before Save. */
export async function getOnlineAffected(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  which: { scheduleId: string } | { sessionId: string },
): Promise<ClassOnlineAffected> {
  await requirePrivilege(deps, gymId, userId, "schedule.manage");
  const affected = await online.onlineAffected(deps.sql, gymId, which, deps.now());
  if (affected === null) throw new OrgsError(404, "class_not_found", NOT_FOUND_MESSAGE);
  return classOnlineAffectedSchema.parse(affected);
}

/** A time slot is online or not, with the gym's own link: the time slot and each of its
 *  classes that has not ended, except one whose own was set on its own. */
export async function setScheduleOnline(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  scheduleId: string,
  req: SetClassOnlineRequest,
): Promise<GymClassesResponse> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const outcome = await online.setSlotOnline(deps.sql, { gymId, scheduleId, online: req.online, onlineLink: req.onlineLink, actorUserId: userId, now: deps.now(), clock: deps.now });
  if (outcome.kind === "not_found") throw new OrgsError(404, "class_not_found", NOT_FOUND_MESSAGE);
  return await readOr404(deps, gymId);
}

/** One class is online or not, with its own link, until it ends. */
export async function setSessionOnline(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  sessionId: string,
  req: SetClassOnlineRequest,
): Promise<GymClassWeekResponse> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const outcome = await online.setClassOnline(deps.sql, { gymId, sessionId, online: req.online, onlineLink: req.onlineLink, actorUserId: userId, now: deps.now(), clock: deps.now });
  switch (outcome.kind) {
    case "ok":
      return await readWeekOr404(deps, gymId, outcome.localDate);
    case "not_found":
      throw new OrgsError(404, "class_not_found", NOT_FOUND_MESSAGE);
    case "ended":
      throw new OrgsError(409, "class_ended", "This class is over, so its link can't be changed now.");
    case "cancelled":
      throw new OrgsError(409, "class_day_cancelled", "This class is cancelled. Un-cancel it first, then change its link.");
    default: {
      const never: never = outcome;
      throw new Error(`unhandled class online outcome: ${JSON.stringify(never)}`);
    }
  }
}

export async function cancelClassSession(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  sessionId: string,
  confirmBookings: string | null,
): Promise<BookingsAnswer<GymClassWeekResponse>> {
  const done = await writeDay(deps, userId, gymId, sessionId, { action: "cancel", confirmBookings });
  if (done.kind === "sessions") throw new Error("cancelling a class asked about a trainer's sessions");
  return done;
}

export async function restoreClassSession(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  sessionId: string,
  confirmTrainerSessions: string | null,
): Promise<SessionsAnswer<GymClassWeekResponse>> {
  const done = await writeDay(deps, userId, gymId, sessionId, { action: "restore" }, confirmTrainerSessions);
  if (done.kind === "bookings") throw new Error("putting a class back asked about bookings");
  return done;
}

export async function endSchedule(
  deps: ClassesDeps,
  userId: string,
  gymId: string,
  scheduleId: string,
  confirmBookings: string | null,
): Promise<BookingsAnswer<GymClassesResponse>> {
  await requireWritablePrivilege(deps, gymId, userId, "schedule.manage");
  const outcome = await repo.endSchedule(deps.sql, {
    gymId,
    scheduleId,
    confirmBookings,
    actorUserId: userId,
    now: deps.now(),
    clock: deps.now,
  });
  if (outcome.kind === "has_bookings") return { kind: "bookings", ending: toEnding(outcome) };
  throwOnFailure(outcome);
  return { kind: "ok", body: await readOr404(deps, gymId) };
}
