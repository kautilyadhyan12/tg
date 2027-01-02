// The streak, XP, badges and weekly challenges (Part 7 §3). The server works every value out from the
// person's own history; a screen only shows them.
import { z } from "zod";

/** The streak, in weeks (ROADMAP 45a): Monday to Sunday in the person's own time zone. */
export const streakViewSchema = z.object({
  /** Weeks in a row. A week a freeze covered neither adds nor breaks. */
  current: z.number().int().nonnegative(),
  longest: z.number().int().nonnegative(),
  freezesAvailable: z.number().int().nonnegative(),
  /** Whether this week counts already. */
  thisWeek: z.boolean(),
  /** Whether a freeze covered last week. */
  freezeLastWeek: z.boolean(),
});
export type StreakView = z.infer<typeof streakViewSchema>;

/** This week against the days the person planned. */
export const trainingWeekSchema = z.object({
  /** Its Monday, in the person's own time zone: an answer read last week is told from this week's, days or none. */
  weekStart: z.iso.date(),
  /** Days trained this week: a workout, a run, a visit to their gym, or a gym workout from a watch. */
  trainingDays: z.number().int().min(0).max(7),
  /** Which days those are, the first first: the week's ticks, its count and the streak are one list. */
  days: z.array(z.iso.date()).max(7),
  /** The training days a week they chose in setup; null while not chosen. */
  plannedDays: z.number().int().min(1).max(7).nullable(),
  perfect: z.boolean(),
});
export type TrainingWeek = z.infer<typeof trainingWeekSchema>;

/** XP and the level. Every other field is worked out from `total`, so a screen does no maths. */
export const xpViewSchema = z.object({
  total: z.number().int(),
  level: z.number().int(),
  xpInLevel: z.number().int(),
  xpForNext: z.number().int(),
  progressPct: z.number(),
  nextLevelAt: z.number().int(),
});
export type XpView = z.infer<typeof xpViewSchema>;

export const earnedAchievementSchema = z.object({
  code: z.string(),
  earnedAt: z.string(),
});

export const gamificationMeSchema = z.object({
  streak: streakViewSchema,
  week: trainingWeekSchema,
  xp: xpViewSchema,
  achievements: z.array(earnedAchievementSchema),
  /** Safe mode is on: no line asks for one more day of training. */
  safeMode: z.boolean(),
});
export type GamificationMe = z.infer<typeof gamificationMeSchema>;

// ── Weekly challenges (ROADMAP 35b) ─────────────────────────────────────────
// Three a week, Monday to Sunday in the person's own time zone, picked by the
// server and kept for the week. Each is measured on every read from what the
// server already holds; the words are the screen's, keyed on `code`.

export const weeklyChallengeCodeSchema = z.enum([
  "train_days_3",
  "train_days_5",
  "train_days_6",
  // No longer given (Kd, 2026-12-30: it paid for never resting); a week that has it keeps it.
  "train_days_7",
  "burn_kcal_1500",
  "burn_kcal_3000",
  "train_minutes_120",
  "train_minutes_300",
  "form_80_workouts_3",
  "form_90_workouts_3",
  "families_3",
  "families_5",
  "food_days_5",
  "food_days_7",
]);
export type WeeklyChallengeCode = z.infer<typeof weeklyChallengeCodeSchema>;

/** What a challenge counts. `form_80_workouts` and `form_90_workouts` count workouts the
 *  camera scored at least that well; `families` counts the exercise families tried. */
export const weeklyChallengeMeasureSchema = z.enum([
  "training_days",
  "kcal_burned",
  "training_minutes",
  "form_80_workouts",
  "form_90_workouts",
  "families",
  "food_days",
]);
export type WeeklyChallengeMeasure = z.infer<typeof weeklyChallengeMeasureSchema>;

export const weeklyChallengeDifficultySchema = z.enum(["easy", "medium", "hard"]);
export type WeeklyChallengeDifficulty = z.infer<typeof weeklyChallengeDifficultySchema>;

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const weeklyChallengeSchema = z.object({
  code: weeklyChallengeCodeSchema,
  measure: weeklyChallengeMeasureSchema,
  difficulty: weeklyChallengeDifficultySchema,
  target: z.number().int().positive(),
  /** This week so far; 0 when nothing counts yet. */
  current: z.number().int().nonnegative(),
  done: z.boolean(),
  /** The XP it gives when done, once. */
  xp: z.number().int().positive(),
  /** Safe mode came on after the week's challenges were picked: this one asks for more
   *  effort than Safe mode allows, so the screen does not urge it. */
  held: z.object({ code: z.literal("safe_mode") }).nullable(),
});
export type WeeklyChallenge = z.infer<typeof weeklyChallengeSchema>;

export const weeklyChallengesQuerySchema = z.object({}).strict();

export const weeklyChallengesSchema = z.object({
  weekStart: isoDay, // Monday, in the person's own time zone
  weekEnd: isoDay, // Sunday
  challenges: z.array(weeklyChallengeSchema).min(1).max(3),
  /** XP from this week's done challenges. */
  xpThisWeek: z.number().int().nonnegative(),
});
export type WeeklyChallenges = z.infer<typeof weeklyChallengesSchema>;

// ── Every badge's stages, earned or not (ROADMAP 35c-iii, 45a) ──────────────
// The person's own: one row a stage, a badge's stages together, lowest first. A badge the
// person cannot earn is left out: the gym's for somebody with no gym, calories in Safe mode.
// `code` and `badge` are plain strings so an app older than a new badge still reads the list;
// the screen keeps the words and skips what it does not know.

export const badgeTierSchema = z.enum(["bronze", "silver", "gold", "platinum"]);
export type BadgeTier = z.infer<typeof badgeTierSchema>;

export const badgeSchema = z.object({
  code: z.string().min(1),
  /** The badge the stage belongs to (`BADGES`). */
  badge: z.string().min(1),
  tier: badgeTierSchema,
  xp: z.number().int().positive(),
  /** When it was earned; null while it is not. */
  earnedAt: z.string().nullable(),
  /** How far along, never above `target`; what it counts is the badge's own. */
  current: z.number().int().nonnegative(),
  target: z.number().int().positive(),
  /** The badge's whole figure now, past the target too: every month earned, every kilometre run. */
  count: z.number().int().nonnegative(),
});
export type Badge = z.infer<typeof badgeSchema>;

/** A calendar month in the person's own time zone, "2026-12", and its training days. */
const monthDaysSchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), days: z.number().int().min(0).max(31) });
export type MonthDays = z.infer<typeof monthDaysSchema>;

/** The Month Badge's own page: this month so far, and every month earned, the newest first. */
export const monthBadgeSchema = z.object({
  /** Training days that earn a month. */
  needed: z.number().int().positive(),
  /** `left`: how many more days it could still reach, today among them until it is trained. */
  now: monthDaysSchema.extend({ left: z.number().int().min(0).max(31) }),
  earned: z.array(monthDaysSchema),
});
export type MonthBadge = z.infer<typeof monthBadgeSchema>;

export const badgeListSchema = z.object({
  badges: z.array(badgeSchema),
  months: monthBadgeSchema,
  /** The streak's freezes held now, for the Week Streak's own page. */
  freezesAvailable: z.number().int().nonnegative(),
  /** The server's time as it answered: how long ago a badge was earned is measured from it, never from the phone's clock. */
  asOf: z.iso.datetime(),
});
export type BadgeList = z.infer<typeof badgeListSchema>;

export const badgeListQuerySchema = z.object({}).strict();
