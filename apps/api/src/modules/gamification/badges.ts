// The badges (ROADMAP 45a; Kd's rules of 2026-12-23): what each counts, and where its stages begin. Their names and codes
// are `BADGES` in @app/shared. Pure. Nothing earned is ever taken away: a stage held stays held (`user_achievements`).
import { z } from "zod";
import { BADGES, BADGE_KEYS, badgeStage, type Badge, type BadgeKey, type BadgeTier } from "@app/shared";
import { TIER_XP } from "./xp.js";

/** The figures the badges are judged on. */
export interface BadgeStats {
  workouts: number;
  /** The longest streak ever, which a stage is given on; and the streak now, which "how far along" shows. */
  longestStreak: number;
  currentStreak: number;
  perfectWeeks: number;
  hoursTrained: number;
  kcalBurned: number;
  perfectFormWorkouts: number;
  form90Workouts: number;
  exerciseFamilies: number;
  morningWorkouts: number;
  nightWorkouts: number;
  kmRun: number;
  meals: number;
  photoMeals: number;
  foodDays: number;
  /** Null: Your week in food could not be read, so the badge waits for the next save or read. */
  proteinDays: number | null;
  steps: number;
  gymVisitDays: number;
  classesAttended: number;
  gymChallenges: number;
  weeklyChallenges: number;
  monthsEarned: number;
}

interface BadgeRule {
  stat: keyof BadgeStats;
  /** What "how far along" shows, where it is not what the stage is given on. */
  shows?: keyof BadgeStats;
  /** Where each stage begins, in `BADGES`' own order. */
  from: readonly number[];
  icon: string;
  /** Another member of the person's gym may see it on their profile: training alone, never food, calories or steps
   *  (Kd, 2026-11-01). A badge is the person's alone until it is put here. */
  othersMaySee?: true;
  /** A workout's save can earn it, so the screen after the workout says so. */
  byWorkout?: true;
}

const RULES: Readonly<Record<BadgeKey, BadgeRule>> = {
  workouts: { stat: "workouts", from: [1, 10, 50, 100], icon: "💪", othersMaySee: true, byWorkout: true },
  week_streak: { stat: "longestStreak", shows: "currentStreak", from: [3, 7, 30, 100], icon: "🔥", othersMaySee: true, byWorkout: true },
  perfect_week: { stat: "perfectWeeks", from: [1, 4, 12, 26], icon: "🏋️", byWorkout: true },
  training_time: { stat: "hoursTrained", from: [5, 25, 100, 250], icon: "⏱️", byWorkout: true },
  calories: { stat: "kcalBurned", from: [1_000, 10_000, 50_000, 100_000], icon: "⚡", byWorkout: true },
  perfect_form: { stat: "perfectFormWorkouts", from: [1, 5, 20, 50], icon: "🎨", othersMaySee: true, byWorkout: true },
  form_master: { stat: "form90Workouts", from: [5, 20, 50, 100], icon: "🧘", othersMaySee: true, byWorkout: true },
  variety: { stat: "exerciseFamilies", from: [5, 12], icon: "🎭", othersMaySee: true, byWorkout: true },
  early_bird: { stat: "morningWorkouts", from: [5, 20, 50, 100], icon: "🌅", othersMaySee: true, byWorkout: true },
  night_owl: { stat: "nightWorkouts", from: [5, 20, 50, 100], icon: "🌙", othersMaySee: true, byWorkout: true },
  distance_run: { stat: "kmRun", from: [10, 50, 250, 1_000], icon: "🏃" },
  first_meal: { stat: "meals", from: [1], icon: "🍎" },
  food_days: { stat: "foodDays", from: [7, 30, 100, 365], icon: "🥗" },
  protein_target: { stat: "proteinDays", from: [7, 30, 100, 250], icon: "🥩" },
  first_meal_photo: { stat: "photoMeals", from: [1], icon: "📸" },
  steps: { stat: "steps", from: [100_000, 500_000, 1_000_000, 3_000_000], icon: "👟" },
  gym_visits: { stat: "gymVisitDays", from: [10, 50, 100, 250], icon: "🏢" },
  classes: { stat: "classesAttended", from: [5, 25, 50, 100], icon: "🧑‍🤝‍🧑" },
  gym_challenges: { stat: "gymChallenges", from: [1, 5, 10, 25], icon: "🏅" },
  weekly_challenges: { stat: "weeklyChallenges", from: [5, 25, 50, 100], icon: "🎯", byWorkout: true },
  month_badge: { stat: "monthsEarned", from: [1, 3, 6, 12], icon: "📅", byWorkout: true },
};

/** Shown only to a member of a business, or to somebody who has earned a stage of it. */
const AT_A_GYM: ReadonlySet<BadgeKey> = new Set(["gym_visits", "classes", "gym_challenges"]);

/** criteria jsonb shape (Part 4 §3.8). */
export const criteriaSchema = z.object({ stat: z.string().min(1), gte: z.number() }).strict();

interface Stage {
  code: string;
  badge: BadgeKey;
  tier: BadgeTier;
  gte: number;
}

/** Every stage of every badge, in the shelves' order. */
export const STAGES: readonly Stage[] = BADGE_KEYS.flatMap((badge) => {
  const { from } = RULES[badge];
  const { stages } = BADGES[badge];
  if (from.length !== stages.length) throw new Error(`the badge ${badge} has ${String(stages.length)} stages and ${String(from.length)} numbers`);
  return stages.map(([code, tier], i) => ({ code, badge, tier, gte: from[i] ?? Infinity }));
});

/** The `achievements` table's rows (`db/seed.ts`). */
export const ACHIEVEMENTS = STAGES.map((s) => ({
  code: s.code,
  nameKey: `achievement.${s.code}`,
  icon: RULES[s.badge].icon,
  criteria: { stat: RULES[s.badge].stat, gte: s.gte },
}));

export function medalOthersMaySee(code: string): boolean {
  const stage = badgeStage(code);
  return stage !== null && RULES[stage.badge].othersMaySee === true;
}

export function workoutCanEarn(code: string): boolean {
  const stage = badgeStage(code);
  return stage !== null && RULES[stage.badge].byWorkout === true;
}

/** These stages with where each begins, in the shelves' order, a badge's lowest first; a code the app does not know is left out. */
export const stagesOf = (codes: readonly string[]): { code: string; target: number }[] =>
  STAGES.filter((s) => codes.includes(s.code)).map((s) => ({ code: s.code, target: s.gte }));

/** The XP these stages give. A code the app does not know gives none. */
export const badgeXpForCodes = (codes: readonly string[]): number =>
  codes.reduce((sum, code) => {
    const stage = badgeStage(code);
    return stage === null ? sum : sum + TIER_XP[stage.tier];
  }, 0);

/** Safe mode never urges effort: Calories Burned is neither shown nor given while it is on, as the weekly calorie
 *  challenges are not. A stage already held stays held. */
const paused = (badge: BadgeKey, safeMode: boolean): boolean => safeMode && badge === "calories";

/** Whether the person is shown a stage they hold: not one Safe mode pauses, which is back once it is off. */
export function stageShown(code: string, safeMode: boolean): boolean {
  const stage = badgeStage(code);
  return stage === null || !paused(stage.badge, safeMode);
}

/** The stages these figures reach. */
export function reachedCodes(stats: BadgeStats, safeMode: boolean): string[] {
  return STAGES.filter((s) => !paused(s.badge, safeMode) && (stats[RULES[s.badge].stat] ?? 0) >= s.gte).map((s) => s.code);
}

/** Every badge's stages for the person: a stage held with its day, the rest with how far along they are, floored, so 9.9
 *  hours of 10 never reads as reached. */
export function badgeList(stats: BadgeStats, earned: ReadonlyMap<string, Date>, who: { safeMode: boolean; atAGym: boolean }): Badge[] {
  const holds = new Set(STAGES.filter((s) => earned.has(s.code)).map((s) => s.badge));
  return STAGES.filter((s) => !paused(s.badge, who.safeMode) && (!AT_A_GYM.has(s.badge) || who.atAGym || holds.has(s.badge))).map((s): Badge => {
    const rule = RULES[s.badge];
    const at = earned.get(s.code);
    const count = Math.max(0, Math.floor(stats[rule.shows ?? rule.stat] ?? 0));
    return {
      code: s.code,
      badge: s.badge,
      tier: s.tier,
      xp: TIER_XP[s.tier],
      earnedAt: at === undefined ? null : at.toISOString(),
      current: at === undefined ? Math.min(count, s.gte) : s.gte,
      target: s.gte,
      count,
    };
  });
}
