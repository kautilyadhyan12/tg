// The summary of what each person on the staff did, the items to review, and one person's classes and sessions (spec Part 3
// §19; ROADMAP Stage 2 item 32b-i).
//
// Everybody's and one named person's are `hours.manage`'s, as the hours are; "mine" takes nobody's id, so nobody reads
// another person's through it. Correcting a class is whoever manages the timetable (`schedule.manage`), and who a session
// was with is named only to them and to its own trainer.
import {
  NO_WORK,
  STAFF_REVIEW_LIST_MAX,
  STAFF_WORK_LIST_MAX,
  STAFF_HOURS_DAYS_MAX,
  STAFF_HOURS_WORDS,
  memberCurrencyForCountry,
  orgRoleSchema,
  periodOf,
  weekStartOf,
  type OrgPrivilege,
  type PersonWorkResponse,
  type StaffHoursQuery,
  type StaffReviewResponse,
  type StaffWorkResponse,
  type StaffWorkRow,
  type ToReview,
  type WorkTotals,
} from "@app/shared";
import { workSessions } from "../pt/service.js";
import { OrgsError, requirePrivilege, requireStaff } from "../service.js";
import * as repo from "./repo.js";
import { openNow, ownerApproves, type StaffHoursDeps } from "./service.js";
import * as work from "./workRepo.js";

/** Whoever reads it, and what else they may do here. */
export interface WorkReader extends repo.Checker {
  /** Manages the timetable: corrects any class and marks any session. */
  corrects: boolean;
  /** May open a member's page. */
  opens: boolean;
  country: string | null;
}

const readerOf = (userId: string, org: { country: string | null }, role: string, privileges: readonly OrgPrivilege[]): WorkReader => ({
  userId,
  owner: role === "owner",
  corrects: privileges.includes("schedule.manage"),
  opens: privileges.includes("members.confirm"),
  country: org.country,
});

/** Whoever reads everybody's: the owner, co-owners and whoever the owner ticks. */
export async function requireWorkReader(deps: StaffHoursDeps, userId: string, gymId: string): Promise<WorkReader> {
  const { org, role, privileges } = await requirePrivilege(deps, gymId, userId, "hours.manage");
  return readerOf(userId, org, role, privileges);
}

/** Whoever reads their own: any of this gym's staff. */
export async function requireOwnWork(deps: StaffHoursDeps, userId: string, gymId: string): Promise<WorkReader> {
  const { org, role, privileges } = await requireStaff(deps, gymId, userId);
  return readerOf(userId, org, role, privileges);
}

interface Gathered {
  people: StaffWorkRow[];
  classes: work.ClassTotals;
  sessions: work.SessionTotals;
}

const totalsOf = (classes: work.ClassTotals, sessions: work.SessionTotals, userId: string): WorkTotals => ({
  ...NO_WORK,
  ...classes.byCoach.get(userId),
  ...sessions.byTrainer.get(userId),
});

/** Everybody who worked in these days, by hours, classes or sessions, and everybody who records hours. */
async function gather(deps: StaffHoursDeps, s: work.Span, today: string, reader: WorkReader): Promise<Gathered> {
  const [hours, classes, sessions] = await Promise.all([
    repo.totals(deps.sql, s.gymId, s.from, s.to, reader),
    work.classTotals(deps.sql, s),
    work.sessionTotals(deps.sql, s),
  ]);
  const people: StaffWorkRow[] = hours.people.map((p) => {
    const minutes = p.minutes.reduce((n, m) => n + m, 0);
    return {
      userId: p.userId,
      name: p.name,
      role: p.role === null ? null : orgRoleSchema.parse(p.role),
      roleName: p.roleName,
      coOwner: p.coOwner,
      onStaff: p.onStaff,
      recordsHours: p.recordsHours,
      open: openNow(p.open, s.now, today, p.onStaff),
      waiting: p.waiting,
      own: p.userId === reader.userId,
      ownerApproves: ownerApproves(reader, p),
      minutes: minutes === 0 && !p.recordsHours ? null : minutes,
      work: totalsOf(classes, sessions, p.userId),
    };
  });
  const listed = new Set(people.map((p) => p.userId));
  const others = [...new Set([...classes.byCoach.keys(), ...sessions.byTrainer.keys()])].filter((id) => !listed.has(id));
  for (const p of await work.whoAre(deps.sql, s.gymId, others)) {
    people.push({
      userId: p.userId,
      name: p.name,
      role: p.role === null ? null : orgRoleSchema.parse(p.role),
      roleName: p.roleName,
      coOwner: p.coOwner,
      onStaff: p.onStaff,
      recordsHours: false,
      open: null,
      waiting: { entries: 0, minutes: 0, check: 0 },
      own: p.userId === reader.userId,
      ownerApproves: false,
      minutes: null,
      work: totalsOf(classes, sessions, p.userId),
    });
  }
  const order = (p: StaffWorkRow): string => `${p.onStaff ? "0" : "1"}${p.name.toLowerCase()}`;
  people.sort((a, b) => order(a).localeCompare(order(b), "en") || (a.userId < b.userId ? -1 : 1));
  return { people, classes, sessions };
}

/** Whose hours this reader is asked to look at: shifts to approve, or one of these days with no clock-out. */
const asksAbout = (p: StaffWorkRow, from: string, to: string): boolean =>
  !p.ownerApproves && (p.waiting.entries > 0 || (p.open !== null && p.open.missed && p.open.workDay >= from && p.open.workDay <= to));

const WEEKS = Math.floor(STAFF_HOURS_DAYS_MAX / 7);
const dayBack = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/** What waits in the weeks that have ended, and how many of the people have a shift to approve, and how many no clock-out. */
export interface EndedToReview extends ToReview {
  toApprove: number;
  noFinish: number;
  from: string;
  to: string;
}

/** What waits for this reader in the weeks that have ended, for the menu and the bell, and the days to open the page on:
 *  from the week of the oldest item, eight weeks at most. Null for nothing. A class or a session more than eight weeks old
 *  is asked about only beside hours as old. */
export async function endedToReview(deps: StaffHoursDeps, gymId: string, reader: Pick<WorkReader, "userId" | "owner" | "corrects">): Promise<EndedToReview | null> {
  const now = deps.now();
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const thisWeek = weekStartOf(today, weekStart);
  const last = dayBack(thisWeek, 1);
  const first = dayBack(thisWeek, WEEKS * 7);
  const count = async (from: string, to: string) => {
    const span = { gymId, from, to, now };
    const [classes, sessions] = await Promise.all([work.classTotals(deps.sql, span), work.sessionTotals(deps.sql, span)]);
    const [oldest] = [classes.firstDay, sessions.firstDay].filter((d) => d !== null).sort();
    return { classes: classes.toReview, sessions: sessions.toReview, oldest: oldest ?? null };
  };
  const [hours, recent] = await Promise.all([repo.waitingWeeks(deps.sql, gymId, reader, thisWeek, WEEKS, now), reader.corrects ? count(first, last) : null]);
  const theirs = { people: hours?.people ?? 0, toApprove: hours?.toApprove ?? 0, noFinish: hours?.noFinish ?? 0 };
  if (recent === null) return hours === null ? null : { classes: 0, sessions: 0, ...theirs, from: hours.from, to: hours.to };
  // The days the page opens on. What is counted here is counted on exactly those, so the page lists the same items: on the
  // weeks of hours older than the classes looked at, or from the week of the oldest of them all.
  const weeks = [...(recent.oldest === null ? [] : [weekStartOf(recent.oldest, weekStart)]), ...(hours === null ? [] : [hours.from])].sort();
  const from = weeks[0] ?? first;
  const to = from < first && hours !== null ? hours.to : last;
  const found = from === first ? recent : await count(from, to);
  const review = { classes: found.classes, sessions: found.sessions, ...theirs };
  return review.classes + review.sessions + review.people === 0 ? null : { ...review, from, to };
}

export async function getSummary(deps: StaffHoursDeps, gymId: string, reader: WorkReader, query: StaffHoursQuery): Promise<StaffWorkResponse> {
  const now = deps.now();
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const { from, to } = periodOf(query, today, weekStart);
  const [{ people, classes, sessions }, ended] = await Promise.all([gather(deps, { gymId, from, to, now }, today, reader), endedToReview(deps, gymId, reader)]);
  const found = { classes: classes.toReview, sessions: sessions.toReview };
  return {
    from,
    to,
    today,
    weekStart,
    people,
    review: { ...(reader.corrects ? found : { classes: 0, sessions: 0 }), people: people.filter((p) => asksAbout(p, from, to)).length },
    forOthers: reader.corrects ? { classes: 0, sessions: 0 } : found,
    ended: ended === null ? null : { classes: ended.classes, sessions: ended.sessions, people: ended.people, from: ended.from, to: ended.to },
    notHeld: classes.notHeld,
    noCoachAnywhere: classes.noCoachAnywhere,
  };
}

/** What a reader needs to correct a class or mark a session, and nothing of it for anybody who may not. */
async function correcting(deps: StaffHoursDeps, gymId: string, reader: WorkReader) {
  return {
    canCorrect: reader.corrects,
    teachers: reader.corrects ? await work.teachers(deps.sql, gymId) : [],
    currency: memberCurrencyForCountry(reader.country),
  };
}

export async function getReview(deps: StaffHoursDeps, gymId: string, reader: WorkReader, query: StaffHoursQuery): Promise<StaffReviewResponse> {
  const now = deps.now();
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const { from, to } = periodOf(query, today, weekStart);
  const span = { gymId, from, to, now };
  const [{ people, sessions }, classes, notHeld, unmarked, rest] = await Promise.all([
    gather(deps, span, today, reader),
    work.classesToReview(deps.sql, span, STAFF_REVIEW_LIST_MAX),
    work.classesNotHeld(deps.sql, span, STAFF_REVIEW_LIST_MAX),
    workSessions(deps, { ...span, trainerId: null, unmarkedOnly: true, limit: STAFF_REVIEW_LIST_MAX }, reader),
    correcting(deps, gymId, reader),
  ]);
  return {
    from,
    to,
    today,
    weekStart,
    ...rest,
    classes: classes.classes,
    classesTotal: classes.total,
    sessions: unmarked,
    sessionsTotal: sessions.toReview,
    people: people
      .filter((p) => asksAbout(p, from, to))
      .map((p) => ({ userId: p.userId, name: p.name, open: p.open, waiting: p.waiting, own: p.own, ownerApproves: p.ownerApproves })),
    notHeld,
  };
}

/** One person's classes and sessions. The caller is already known to be them, or to look after the hours. */
export async function getPersonWork(deps: StaffHoursDeps, gymId: string, personId: string, reader: WorkReader, query: StaffHoursQuery): Promise<PersonWorkResponse> {
  const now = deps.now();
  const name = (await repo.personHere(deps.sql, gymId, personId)) ?? (await work.taughtHere(deps.sql, gymId, personId));
  if (name === null) throw new OrgsError(404, "person_not_found", STAFF_HOURS_WORDS.person_not_found);
  const { today, weekStart } = await repo.gymClock(deps.sql, gymId, now);
  const { from, to } = periodOf(query, today, weekStart);
  const span = { gymId, from, to, now };
  const [clock, classTotals, sessionTotals, classes, sessions, rest] = await Promise.all([
    repo.clockOf(deps.sql, gymId, personId),
    work.classTotals(deps.sql, span, personId),
    work.sessionTotals(deps.sql, span, personId),
    work.classesOf(deps.sql, span, personId, STAFF_WORK_LIST_MAX),
    workSessions(deps, { ...span, trainerId: personId, unmarkedOnly: false, limit: STAFF_WORK_LIST_MAX }, reader),
    correcting(deps, gymId, reader),
  ]);
  return { from, to, today, weekStart, ...rest, userId: personId, name, onStaff: clock.onStaff, totals: totalsOf(classTotals, sessionTotals, personId), classes, sessions };
}
