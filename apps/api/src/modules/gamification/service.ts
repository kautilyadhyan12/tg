// The gamification service (Part 7 §3; ROADMAP 45a). One step, `settle`, works out a person's streak, badges and XP
// together from what the server already holds, at every save and at every read, so no two screens can give two answers and
// a save sent twice changes nothing.
import type { Sql, TransactionSql } from "postgres";
import * as repo from "./repo.js";
import { badgeList, badgeXpForCodes, reachedCodes, stageShown, type BadgeStats } from "./badges.js";
import { XP_REWARDS, WORKOUTS_PAID_A_DAY, computeTotalXp, formBonusXp, xpProgress } from "./xp.js";
import { EMPTY_STREAK, addDays, dayInTz, mondayOf, onNewClock, safeTimeZone, streakOn, type StreakNow } from "./streak.js";
import { daysByWeek, madeWeek, monthBadge, perfectAt, perfectWeeks, plannedByWeek } from "./weeks.js";
import { weeklyChallengeCodeSchema, type BadgeList, type GamificationMe, type MonthBadge, type TrainingWeek, type WeeklyChallengeCode, type WeeklyChallenges } from "@app/shared";
import { personVisitDays } from "../orgs/leaderboard/visits.js";
import { knownTimeZone } from "../timeZones/repo.js";
import { getPlanHealth, getUserFitnessLevel, getUserSyncContext, getUserTrainingDays } from "../users/service.js";
import {
  NO_FACTS,
  challengesDone,
  codesToHold,
  measureChallenge,
  pausedBySafeMode,
  pickChallenges,
  weekOf,
  type WeekFacts,
} from "./challenges.js";

// Part of this module's service interface (R7.1): other modules import these from here.
export { dayInTz, safeTimeZone } from "./streak.js";
// The streak as it stands this week, and what counts, for the streak reminder and the summary (19e-ii).
export { mondayOf, reconcile } from "./streak.js";
export { trainingDaysBetween as trainingDaysIn } from "./repo.js";

export interface GamificationDeps {
  sql: Sql;
}

/** The zone a person's days are read in: one Postgres knows, else UTC. */
const zoneFor = async (sql: Sql, timezone: string | null): Promise<string> => (await knownTimeZone(sql, timezone)) ?? "UTC";

interface SettleOptions {
  now?: Date;
  /** Some training or some food was deleted, or moved to another day. A total falls only for that, and a streak is worked out
   *  afresh only once training was. */
  deleted?: "training" | "food";
  /** Your week in food could not be read: `skip`, a save or a page's read goes on and Protein Target waits for the next
   *  one; `throw`, the badge list says it could not load rather than show 0. */
  foodFails?: "skip" | "throw";
}

interface Settled {
  streak: StreakNow;
  week: TrainingWeek;
  months: MonthBadge;
  stats: BadgeStats;
  earned: repo.EarnedRow[];
  totalXp: number;
  safeMode: boolean;
}

/** Loaded when called: nutrition's service calls this module at a meal's save. */
async function proteinDays(sql: Sql, userId: string, now: Date, foodFails: "skip" | "throw"): Promise<number | null> {
  const { proteinDaysHit } = await import("../nutrition/service.js");
  try {
    return await proteinDaysHit({ sql }, userId, now);
  } catch (err) {
    if (foodFails === "throw") throw err;
    return null;
  }
}

/** Works out the person's streak, badges and XP from their own history and keeps them, under one lock for the person. After a
 *  move to another time zone, first as the old one had it, so that what was just saved or deleted counts for exactly that, and
 *  then in the new one, where the same history on other days adds nothing and takes nothing. */
async function settle(deps: GamificationDeps, userId: string, timezone: string | null, options: SettleOptions = {}): Promise<Settled> {
  const now = options.now ?? new Date();
  const tz = await zoneFor(deps.sql, timezone);
  const protein = await proteinDays(deps.sql, userId, now, options.foodFails ?? "skip");
  return await deps.sql.begin(async (tx) => {
    await repo.lockPerson(tx, userId);
    const before = await repo.workedOutZone(tx, userId);
    const moved = before !== null && before !== tz;
    if (moved) await settleIn(tx, userId, before, { now, protein, deleted: options.deleted, moved: false });
    return await settleIn(tx, userId, tz, { now, protein, deleted: options.deleted, moved });
  });
}

interface SettleInOptions {
  now: Date;
  protein: number | null;
  deleted: SettleOptions["deleted"];
  /** The history was just worked out in another time zone. */
  moved: boolean;
}

/** One working-out, in one time zone, inside settle's lock. */
async function settleIn(tx: TransactionSql, userId: string, tz: string, { now, protein, deleted, moved }: SettleInOptions): Promise<Settled> {
  const today = dayInTz(now, tz);
  const thisWeek = mondayOf(today);
  const [health, planned, stored, days, kept, workouts, other, visitDays] = await Promise.all([
    getPlanHealth(tx, userId),
    getUserTrainingDays(tx, userId),
    repo.getStreak(tx, userId),
    repo.trainingDays(tx, userId, tz),
    repo.keptPlannedDays(tx, userId),
    repo.workoutFigures(tx, userId, tz),
    repo.otherFigures(tx, userId, tz, now),
    personVisitDays(tx, userId),
  ]);
  const safeMode = health?.safeMode === true;

  const on = streakOn(days, today, deleted === "training" ? EMPTY_STREAK : moved ? onNewClock(stored, days) : stored);
  // The longest is shown for ever (Part 7 §3.2), whatever is deleted since.
  const streak: StreakNow = { ...on, state: { ...on.state, longest: Math.max(on.state.longest, stored.longest) } };
  await repo.upsertStreak(tx, userId, streak.state);

  const byWeek = daysByWeek(days);
  const plan = plannedByWeek(byWeek, kept, planned, thisWeek);
  await repo.keepPlannedDays(tx, userId, [...plan].filter(([week, n]) => !kept.has(week) || kept.get(week) !== n));
  const perfect = perfectWeeks(byWeek, plan);

  if (safeMode) await holdThisWeek(tx, userId, thisWeek);
  const challenges = await weeklyChallengesDone(tx, userId);
  const months = monthBadge(days, today);

  const stats: BadgeStats = {
    workouts: workouts.workouts,
    longestStreak: streak.state.longest,
    currentStreak: streak.state.current,
    perfectWeeks: perfect.length,
    hoursTrained: (workouts.trainedMs / 1000 + other.runSeconds) / 3600,
    kcalBurned: workouts.kcal,
    perfectFormWorkouts: workouts.perfectForm,
    form90Workouts: workouts.form90,
    exerciseFamilies: other.exerciseFamilies,
    morningWorkouts: workouts.morning,
    nightWorkouts: workouts.night,
    kmRun: other.runMetres / 1000,
    meals: other.meals,
    photoMeals: other.photoMeals,
    foodDays: other.foodDays,
    proteinDays: protein,
    steps: other.steps,
    gymVisitDays: visitDays,
    classesAttended: other.classesAttended,
    gymChallenges: other.gymChallenges,
    weeklyChallenges: challenges.done,
    monthsEarned: months.earned.length,
  };
  await repo.awardAchievements(tx, userId, reachedCodes(stats, safeMode));
  const earned = await repo.listEarned(tx, userId);
  // A stage Safe mode pauses is not named on the phone either.
  const hidden = earned.filter((e) => !stageShown(e.code, safeMode)).map((e) => e.code);
  if (hidden.length > 0) await repo.markTold(tx, userId, hidden);

  const totalXp = await repo.upsertXp(
    tx,
    userId,
    computeTotalXp({
      paidWorkouts: workouts.paid,
      excellentForm: workouts.paidExcellent,
      perfectForm: workouts.paidPerfect,
      runs: other.runs,
      weeksCounted: byWeek.size,
      perfectWeeks: perfect.length,
      foodDays: other.foodDays,
      stepThousands: other.stepThousands,
      gymVisitDays: visitDays,
      classesAttended: other.classesAttended,
      gymChallenges: other.gymChallenges,
      weeklyChallengeXp: challenges.xp,
      badgeXp: badgeXpForCodes(earned.map((e) => e.code)),
    }),
    tz,
    moved ? "moved" : deleted === undefined ? null : "deleted",
  );
  const plannedNow = plan.get(thisWeek) ?? planned;
  return {
    streak,
    week: {
      weekStart: thisWeek,
      trainingDays: byWeek.get(thisWeek) ?? 0,
      days: days.filter((day) => mondayOf(day) === thisWeek),
      plannedDays: plannedNow,
      perfect: plannedNow !== null && (byWeek.get(thisWeek) ?? 0) >= perfectAt(plannedNow),
    },
    months,
    stats,
    earned,
    totalXp,
    safeMode,
  };
}

interface Removed {
  removed?: boolean;
}

/** After a workout, a run or a watch's workout is saved, on every send, so a send whose first try failed here heals on
 *  the next; or after one is deleted (`removed`). */
export async function onWorkoutSynced(deps: GamificationDeps, userId: string, timezone: string | null, { removed = false }: Removed = {}): Promise<void> {
  await settle(deps, userId, timezone, removed ? { deleted: "training" } : {});
}

/** After a meal is saved or its foods changed; or deleted, or moved to another day, which can leave a day with none (`removed`). */
export async function onMealLogged(deps: GamificationDeps, userId: string, timezone: string | null, { removed = false }: Removed = {}): Promise<void> {
  await settle(deps, userId, timezone, removed ? { deleted: "food" } : {});
}

/** After a visit is written or removed. The caller has saved the visit already, and a failure here never loses it. */
export async function onAttendanceMarked(deps: GamificationDeps, userId: string, timezone: string | null, { removed = false }: Removed = {}): Promise<void> {
  await settle(deps, userId, timezone, removed ? { deleted: "training" } : {});
}

/** The person's time zone changed, and with it which day their old meals and workouts fall on. Settled at once, so that the
 *  next save is told, and adds, what it earned on the new clock. */
export async function onTimeZoneChanged(deps: GamificationDeps, userId: string): Promise<void> {
  await settle(deps, userId, (await getUserSyncContext(deps.sql, userId)).timezone);
}

/** Works a person's rewards out with nothing told on their phone: for the switch to new rules, which can bring many
 *  badges at once that no workout of theirs earned that day (`tools/settle-rewards.ts`). */
export async function settleQuietly(deps: GamificationDeps, userId: string): Promise<void> {
  await settle(deps, userId, (await getUserSyncContext(deps.sql, userId)).timezone);
  await repo.markTold(deps.sql, userId, null);
}

/** After a business's challenge the person reached or came in the first three of was written down. */
export async function onChallengeFinished(deps: GamificationDeps, userId: string, timezone: string | null): Promise<void> {
  await settle(deps, userId, timezone);
}

/** The health answer was saved (ROADMAP 35b): if Safe mode is on now, this week's challenges but the gentle two are
 *  paused, so a paused one pays nothing. */
export async function onHealthAnswered(deps: GamificationDeps, userId: string): Promise<void> {
  await settle(deps, userId, (await getUserSyncContext(deps.sql, userId)).timezone);
}

/** The person's training days from one day to another: the one list the streak and the perfect week read. */
export async function trainingDaysBetween(deps: GamificationDeps, userId: string, timezone: string | null, from: string, to: string): Promise<string[]> {
  return await repo.trainingDaysBetween(deps.sql, userId, await zoneFor(deps.sql, timezone), from, to);
}

/** The person's streak now, in weeks. */
export async function currentStreak(deps: GamificationDeps, userId: string, timezone: string | null): Promise<{ current: number; longest: number }> {
  return (await settle(deps, userId, timezone)).streak.state;
}

export async function getMe(deps: GamificationDeps, userId: string, timezone: string | null, now: Date = new Date()): Promise<GamificationMe> {
  const { streak, week, earned, totalXp, safeMode } = await settle(deps, userId, timezone, { now });
  const p = xpProgress(totalXp);
  return {
    streak: {
      current: streak.state.current,
      longest: streak.state.longest,
      freezesAvailable: streak.state.freezesAvailable,
      thisWeek: streak.thisWeek,
      freezeLastWeek: streak.freezeLastWeek,
    },
    week,
    xp: {
      total: p.xp,
      level: p.level,
      xpInLevel: p.xpInLevel,
      xpForNext: p.xpForNext,
      progressPct: p.progressPct,
      nextLevelAt: p.nextLevelAt,
    },
    // What Safe mode pauses is held and counted, and not shown until it is off.
    achievements: earned.filter((e) => stageShown(e.code, safeMode)).map((e) => ({ code: e.code, earnedAt: e.earnedAt.toISOString() })),
    safeMode,
  };
}

/** Every badge's stages for the person, held or not, with how far along they are (ROADMAP 35c-iii). */
export async function getBadges(deps: GamificationDeps, userId: string, timezone: string | null, now: Date = new Date()): Promise<BadgeList> {
  const { stats, earned, safeMode, months, streak } = await settle(deps, userId, timezone, { now, foodFails: "throw" });
  const atAGym = await repo.atAGym(deps.sql, userId);
  return {
    badges: badgeList(stats, new Map(earned.map((e) => [e.code, e.earnedAt])), { safeMode, atAGym }),
    months,
    freezesAvailable: streak.state.freezesAvailable,
    asOf: now.toISOString(),
  };
}

export interface WorkoutXp {
  forWorkout: number;
  forForm: number;
  forWeek: number;
  forPerfectWeek: number;
  forChallenges: number;
  /** How many weekly challenges it finished. */
  challenges: number;
  unpaid: "two_today" | "short" | null;
}

const NOTHING_EARNED: WorkoutXp = { forWorkout: 0, forForm: 0, forWeek: 0, forPerfectWeek: 0, forChallenges: 0, challenges: 0, unpaid: "short" };

/** What one of the person's workouts earned: exactly what the total gained when it was saved, badges apart, so everything
 *  here reads the week as it stood at that moment. A workout that is not theirs earned nothing. */
export async function workoutXp(deps: GamificationDeps, userId: string, timezone: string | null, workout: { id: string; startedAt: Date; avgFormScore: number | null }): Promise<WorkoutXp> {
  const tz = await zoneFor(deps.sql, timezone);
  const day = dayInTz(workout.startedAt, tz);
  const week = weekOf(day);
  const [place, before, kept, finished] = await Promise.all([
    repo.workoutPlace(deps.sql, userId, tz, workout.id),
    repo.daysBeforeWorkout(deps.sql, userId, tz, week.weekStart, week.weekEnd, workout.id),
    repo.keptPlannedDays(deps.sql, userId),
    challengesFinishedBy(deps.sql, userId, workout, week.weekStart),
  ]);
  if (place === null) return NOTHING_EARNED;
  const made = madeWeek(before, day, kept.get(week.weekStart) ?? null);
  const paid = place <= WORKOUTS_PAID_A_DAY;
  return {
    forWorkout: paid ? XP_REWARDS.workout : 0,
    forForm: paid ? formBonusXp(workout.avgFormScore) : 0,
    forWeek: made.counted ? XP_REWARDS.week_counted : 0,
    forPerfectWeek: made.perfect ? XP_REWARDS.perfect_week : 0,
    forChallenges: finished.xp,
    challenges: finished.done,
    unpaid: paid ? null : "two_today",
  };
}

/** The weekly challenges this workout finished: not done by what was saved before it, and done with it. */
async function challengesFinishedBy(sql: Sql, userId: string, workout: { id: string; startedAt: Date }, monday: string): Promise<{ done: number; xp: number }> {
  const total = { done: 0, xp: 0 };
  // A week is read in the zone it was picked in, where the workout can fall in the week beside.
  for (const pick of await repo.weekPicksBefore(sql, userId, workout.id, [addDays(monday, -7), monday, addDays(monday, 7)])) {
    const zone = safeTimeZone(pick.timeZone);
    if (weekOf(dayInTz(workout.startedAt, zone)).weekStart !== pick.weekStart) continue;
    const [without, withIt] = await Promise.all([false, true].map((it) => repo.weekFacts(sql, userId, zone, [pick.weekStart], { workoutId: workout.id, withIt: it })));
    const week = { weekStart: pick.weekStart, codes: codesOf(pick.codes), heldCodes: codesOf(pick.heldCodes) };
    const [was, is] = [without, withIt].map((facts) => challengesDone([week], new Map((facts ?? []).map((f) => [f.weekStart, f]))));
    total.done += (is?.done ?? 0) - (was?.done ?? 0);
    total.xp += (is?.xp ?? 0) - (was?.xp ?? 0);
  }
  return total;
}

/** The week's codes as kept, minus any the app no longer has. */
const codesOf = (stored: readonly string[]): WeeklyChallengeCode[] =>
  stored.flatMap((c) => {
    const parsed = weeklyChallengeCodeSchema.safeParse(c);
    return parsed.success ? [parsed.data] : [];
  });

/** Safe mode is on: this week's challenges not yet done are paused for the rest of the
 *  week, and one already done keeps its XP (35b). Inside settle's lock. */
async function holdThisWeek(tx: TransactionSql, userId: string, weekStart: string): Promise<void> {
  const week = await repo.getWeekPicks(tx, userId, weekStart);
  if (week === null) return;
  const [facts] = await repo.weekFacts(tx, userId, safeTimeZone(week.timeZone), [weekStart]);
  const held = codesToHold(codesOf(week.codes), codesOf(week.heldCodes), facts ?? NO_FACTS);
  if (held.length !== week.heldCodes.length) await repo.setHeldCodes(tx, userId, weekStart, held);
}

/** Every week's done challenges and their XP (ROADMAP 35b), worked out again from the person's own workouts and meals,
 *  so a workout sent twice never pays twice. Each week is read in the zone it was picked in. Inside settle's lock. */
async function weeklyChallengesDone(tx: TransactionSql, userId: string): Promise<{ done: number; xp: number }> {
  const weeks = await repo.listWeekPicks(tx, userId);
  const facts = new Map<string, WeekFacts>();
  for (const zone of new Set(weeks.map((w) => w.timeZone))) {
    const inZone = weeks.filter((w) => w.timeZone === zone).map((w) => w.weekStart);
    for (const f of await repo.weekFacts(tx, userId, safeTimeZone(zone), inZone)) facts.set(f.weekStart, f);
  }
  return challengesDone(
    weeks.map((w) => ({ weekStart: w.weekStart, codes: codesOf(w.codes), heldCodes: codesOf(w.heldCodes) })),
    facts,
  );
}

const CAMERA_LOOKBACK_MS = 28 * 86_400_000;

/** This week's challenges (ROADMAP 35b): picked on the first read of the week and kept
 *  until Sunday, then measured from the person's own workouts and meals. */
export async function getWeeklyChallenges(
  deps: GamificationDeps,
  userId: string,
  now: Date = new Date(),
): Promise<WeeklyChallenges> {
  const ctx = await getUserSyncContext(deps.sql, userId);
  const tz = safeTimeZone(ctx.timezone);
  const { weekStart, weekEnd } = weekOf(dayInTz(now, tz));
  const safeMode = (await getPlanHealth(deps.sql, userId))?.safeMode === true;
  const pick = async (): Promise<WeeklyChallengeCode[]> =>
    pickChallenges({
      userId,
      weekStart,
      fitnessLevel: await getUserFitnessLevel(deps.sql, userId),
      safeMode,
      weightKnown: ctx.weightKg !== null,
      usedCamera: await repo.usedCameraBetween(deps.sql, userId, new Date(now.getTime() - CAMERA_LOOKBACK_MS), now),
    });

  const kept = await repo.getWeekPicks(deps.sql, userId, weekStart);
  // A week already part done pays at once, not at the next workout; and Safe mode pauses
  // this week's other challenges before any of them is shown or paid.
  let changed = false;
  if (kept === null) {
    changed = await repo.insertWeekPicks(deps.sql, userId, weekStart, tz, await pick());
  } else if (codesOf(kept.codes).length === 0) {
    // Every challenge kept for the week is one the app no longer has.
    await repo.replaceWeekPicks(deps.sql, userId, weekStart, kept.codes, tz, await pick());
    changed = true;
  } else if (safeMode) {
    const [before] = await repo.weekFacts(deps.sql, userId, safeTimeZone(kept.timeZone), [weekStart]);
    const held = codesOf(kept.heldCodes);
    changed = codesToHold(codesOf(kept.codes), held, before ?? NO_FACTS).length !== held.length;
  }
  if (changed) await settle(deps, userId, ctx.timezone, { now });
  const week = await repo.getWeekPicks(deps.sql, userId, weekStart);
  if (week === null) throw new Error("the week's challenges were not kept");

  const [facts] = await repo.weekFacts(deps.sql, userId, safeTimeZone(week.timeZone), [weekStart]);
  const held = codesOf(week.heldCodes);
  const challenges = codesOf(week.codes).map((code) => {
    const done = measureChallenge(code, facts ?? NO_FACTS, false).done;
    return measureChallenge(code, facts ?? NO_FACTS, held.includes(code) || (safeMode && pausedBySafeMode(code) && !done));
  });
  return {
    weekStart,
    weekEnd,
    challenges,
    xpThisWeek: challenges.reduce((sum, c) => sum + (c.done && c.held === null ? c.xp : 0), 0),
  };
}
