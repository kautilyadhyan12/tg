// XP and levels (ROADMAP 45a, Kd's points of 2026-12-23). Pure: counts in, numbers out.
//
// The total is worked out again from the person's own history at every save and read, never added to, so a save sent
// twice never pays twice. The level curve is the old app's, unchanged.
import type { BadgeTier } from "@app/shared";

/** A run counts for the streak, badges and XP from this many metres (ROADMAP 37a): an accidental Start
 *  and Finish, or a phone left lying while its signal wanders, earns nothing. Only a run this app
 *  recorded and worked out counts (`run_calc_version`): one imported from before never added XP
 *  on the old app, and never adds it unseen now (round one of 37a, L6). */
export const RUN_COUNTS_FROM_M = 200;
/** A workout counts for the streak, badges, weekly challenges and XP from this much time trained (Kd, 2026-12-30). A
 *  shorter one stays in History and keeps its records. */
export const WORKOUT_COUNTS_FROM_MS = 5 * 60_000;
/** Workouts in one day that earn XP: the first two saved. */
export const WORKOUTS_PAID_A_DAY = 2;
/** Steps earn at most this much a day. */
export const STEP_XP_MOST_A_DAY = 10;

export const XP_REWARDS = {
  workout: 50,
  run: 50,
  /** A form score of 80 or more; of 100 instead, `form_perfect`. */
  form_excellent: 20,
  form_perfect: 50,
  week_counted: 30,
  perfect_week: 100,
  food_day: 10,
  /** Each 1,000 steps of a day. */
  thousand_steps: 1,
  gym_visit_day: 20,
  class_attended: 10,
  gym_challenge: 100,
} as const;

/** What a badge stage gives. */
export const TIER_XP: Readonly<Record<BadgeTier, number>> = { bronze: 50, silver: 100, gold: 200, platinum: 400 };

/** XP needed to reach `level`. */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  return Math.floor(100 * Math.pow(level - 1, 1.8));
}

export function levelForXp(xp: number): number {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) {
    level += 1;
    if (level > 200) break;
  }
  return level;
}

export interface XpProgress {
  level: number;
  xp: number;
  xpInLevel: number;
  xpForNext: number;
  progressPct: number;
  nextLevelAt: number;
}

export function xpProgress(xp: number): XpProgress {
  const current = levelForXp(xp);
  const base = xpForLevel(current);
  const next = xpForLevel(current + 1);
  const span = Math.max(next - base, 1);
  return {
    level: current,
    xp,
    xpInLevel: xp - base,
    xpForNext: next - base,
    progressPct: Math.round(((xp - base) / span) * 100 * 10) / 10,
    nextLevelAt: next,
  };
}

export interface XpCounts {
  /** Workouts that earn: at most `WORKOUTS_PAID_A_DAY` a day. Of them, `excellentForm` scored 80 to 99, `perfectForm` 100. */
  paidWorkouts: number;
  excellentForm: number;
  perfectForm: number;
  runs: number;
  weeksCounted: number;
  perfectWeeks: number;
  foodDays: number;
  /** Already held to `STEP_XP_MOST_A_DAY` a day. */
  stepThousands: number;
  gymVisitDays: number;
  classesAttended: number;
  gymChallenges: number;
  /** From weekly challenges done, and from badge stages held. */
  weeklyChallengeXp: number;
  badgeXp: number;
}

export function computeTotalXp(c: XpCounts): number {
  return (
    XP_REWARDS.workout * c.paidWorkouts +
    XP_REWARDS.form_excellent * c.excellentForm +
    XP_REWARDS.form_perfect * c.perfectForm +
    XP_REWARDS.run * c.runs +
    XP_REWARDS.week_counted * c.weeksCounted +
    XP_REWARDS.perfect_week * c.perfectWeeks +
    XP_REWARDS.food_day * c.foodDays +
    XP_REWARDS.thousand_steps * c.stepThousands +
    XP_REWARDS.gym_visit_day * c.gymVisitDays +
    XP_REWARDS.class_attended * c.classesAttended +
    XP_REWARDS.gym_challenge * c.gymChallenges +
    c.weeklyChallengeXp +
    c.badgeXp
  );
}

/** A workout's form bonus: 50 for a form score of 100, 20 for 80 or more, none under 80 or with no score. */
export function formBonusXp(avgFormScore: number | null): number {
  if (avgFormScore === null) return 0;
  if (avgFormScore >= 100) return XP_REWARDS.form_perfect;
  return avgFormScore >= 80 ? XP_REWARDS.form_excellent : 0;
}
