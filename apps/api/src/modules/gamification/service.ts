// The gamification service (Part 7 §3; ROADMAP 45a). One step, `settle`, works out a person's streak, badges and XP
// together from what the server already holds, at every save and at every read, so no two screens can give two answers and
// a save sent twice changes nothing.
import type { Sql, TransactionSql } from "postgres";
import * as repo from "./repo.js";
import { badgeList, badgeXpForCodes, reachedCodes, type BadgeStats } from "./badges.js";
import { XP_REWARDS, WORKOUTS_PAID_A_DAY, computeTotalXp, formBonusXp, xpProgress } from "./xp.js";
import { dayInTz, mondayOf, safeTimeZone, streakOn, type StreakNow } from "./streak.js";
import { daysByWeek, madeWeek, monthsEarned, perfectAt, perfectWeeks, plannedByWeek } from "./weeks.js";
import { weeklyChallengeCodeSchema, type BadgeList, type GamificationMe, type TrainingWeek, type WeeklyChallengeCode, type WeeklyChallenges } from "@app/shared";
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
export { RUN_COUNTS_FROM_M } from "./xp.js";
export { trainingItems } from "./repo.js";

export interface GamificationDeps {
  sql: Sql;
}

/** The zone a person's days are read in: one Postgres knows, else UTC. */
const zoneFor = async (sql: Sql, timezone: string | null): Promise<string> => (await knownTimeZone(sql, timezone)) ?? "UTC";

interface SettleOptions {
  now?: Date;
  /** Something of the person's was deleted, so their total may fall: nothing else ever lowers it. */
  removed?: boolean;
  /** Your week in food could not be read: `skip`, a save or a page's read goes on and Protein Target waits for the next
   *  one; `throw`, the badge list says it could not load rather than show 0. */
  foodFails?: "skip" | "throw";
}

interface Settled {
  streak: StreakNow;
  week: TrainingWeek;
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

/** Works out the person's streak, badges and XP from their own history and keeps them, under one lock for the person. */
async function settle(deps: GamificationDeps, userId: string, timezone: string | null, options: SettleOptions = {}): Promise<Settled> {
  const now = options.now ?? new Date();
  const tz = await zoneFor(deps.sql, timezone);
  const today = dayInTz(now, tz);
  const thisWeek = mondayOf(today);
  const protein = await proteinDays(deps.sql, userId, now, options.foodFails ?? "skip");
  return await deps.sql.begin(async (tx) => {
    await repo.lockPerson(tx, userId);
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

    const on = streakOn(days, today);
    // The longest is shown for ever (Part 7 §3.2), whatever is deleted since.
    const streak: StreakNow = { ...on, state: { ...on.state, longest: Math.max(on.state.longest, stored.longest) } };
    await repo.upsertStreak(tx, userId, streak.state);

    const byWeek = daysByWeek(days);
    const plan = plannedByWeek(byWeek, kept, planned, thisWeek);
    await repo.keepPlannedDays(tx, userId, [...plan].filter(([week, n]) => kept.get(week) !== n));
    const perfect = perfectWeeks(byWeek, plan);

    if (safeMode) await holdThisWeek(tx, userId, thisWeek);
    const challenges = await weeklyChallengesDone(tx, userId);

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
      monthsEarned: monthsEarned(days),
    };
    await repo.awardAchievements(tx, userId, reachedCodes(stats, safeMode));
    const earned = await repo.listEarned(tx, userId);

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
      options.removed === true,
    );
    const plannedNow = plan.get(thisWeek) ?? planned;
    return {
      streak,
      week: {
        trainingDays: byWeek.get(thisWeek) ?? 0,
        plannedDays: plannedNow,
        perfect: plannedNow !== null && (byWeek.get(thisWeek) ?? 0) >= perfectAt(plannedNow),
      },
      stats,
      earned,
      totalXp,
      safeMode,
    };
  });
}

/** After a workout, a run or a watch's workout is saved, on every send, so a send whose first try failed here heals on
 *  the next; or after one is deleted (`removed`). */
export async function onWorkoutSynced(deps: GamificationDeps, userId: string, timezone: string | null, options: Pick<SettleOptions, "removed"> = {}): Promise<void> {
  await settle(deps, userId, timezone, options);
}

/** After a meal is saved, changed or deleted: a change can take a day's only meal away. */
export async function onMealLogged(deps: GamificationDeps, userId: string, timezone: string | null, options: Pick<SettleOptions, "removed"> = {}): Promise<void> {
  await settle(deps, userId, timezone, options);
}

/** After a visit is written or removed. The caller has saved the visit already, and a failure here never loses it. */
export async function onAttendanceMarked(deps: GamificationDeps, userId: string, timezone: string | null, options: Pick<SettleOptions, "removed"> = {}): Promise<void> {
  await settle(deps, userId, timezone, options);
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
  const items = await repo.trainingItems(deps.sql, userId, await zoneFor(deps.sql, timezone), from, to);
  return [...new Set(items.map((i) => i.day))];
}

/** The person's streak now, in weeks. */
export async function currentStreak(deps: GamificationDeps, userId: string, timezone: string | null): Promise<{ current: number; longest: number }> {
  return (await settle(deps, userId, timezone)).streak.state;
}

export async function getMe(deps: GamificationDeps, userId: string, timezone: string | null, now: Date = new Date()): Promise<GamificationMe> {
  const { streak, week, earned, totalXp } = await settle(deps, userId, timezone, { now });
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
    achievements: earned.map((e) => ({ code: e.code, earnedAt: e.earnedAt.toISOString() })),
  };
}

/** Every badge's stages for the person, held or not, with how far along they are (ROADMAP 35c-iii). */
export async function getBadges(deps: GamificationDeps, userId: string, timezone: string | null, now: Date = new Date()): Promise<BadgeList> {
  const { stats, earned, safeMode } = await settle(deps, userId, timezone, { now, foodFails: "throw" });
  const atAGym = await repo.atAGym(deps.sql, userId);
  return { badges: badgeList(stats, new Map(earned.map((e) => [e.code, e.earnedAt])), { safeMode, atAGym }) };
}

export interface WorkoutXp {
  forWorkout: number;
  forForm: number;
  forWeek: number;
  forPerfectWeek: number;
  unpaid: "two_today" | "short" | null;
}

/** What one of the person's workouts earned, by the same rules as the total. A workout that is not theirs earned nothing. */
export async function workoutXp(deps: GamificationDeps, userId: string, timezone: string | null, workout: { id: string; startedAt: Date; avgFormScore: number | null }): Promise<WorkoutXp> {
  const tz = await zoneFor(deps.sql, timezone);
  const week = weekOf(dayInTz(workout.startedAt, tz));
  const [place, items, kept] = await Promise.all([
    repo.workoutPlace(deps.sql, userId, tz, workout.id),
    repo.trainingItems(deps.sql, userId, tz, week.weekStart, week.weekEnd),
    repo.keptPlannedDays(deps.sql, userId),
  ]);
  if (place === null) return { forWorkout: 0, forForm: 0, forWeek: 0, forPerfectWeek: 0, unpaid: "short" };
  const made = madeWeek(items, workout.id, kept.get(week.weekStart) ?? null);
  const paid = place <= WORKOUTS_PAID_A_DAY;
  return {
    forWorkout: paid ? XP_REWARDS.workout : 0,
    forForm: paid ? formBonusXp(workout.avgFormScore) : 0,
    forWeek: made.counted ? XP_REWARDS.week_counted : 0,
    forPerfectWeek: made.perfect ? XP_REWARDS.perfect_week : 0,
    unpaid: paid ? null : "two_today",
  };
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
