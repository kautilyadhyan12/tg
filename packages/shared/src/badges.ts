// THE BADGES (ROADMAP Stage 5 item 45; Kd's rules of 2026-12-23): each badge's name and its stages, lowest first, by
// the codes the server keeps, and where each begins. Whether somebody has one is the server's alone (`gamification/badges.ts`).
// A code is never renamed: people hold them.
import type { BadgeTier } from "./gamification.js";

interface BadgeEntry {
  name: string;
  stages: readonly (readonly [code: string, tier: BadgeTier, from: number])[];
}

type From = readonly [code: string, from: number];
const four = (a: From, b: From, c: From, d: From): BadgeEntry["stages"] => [
  [a[0], "bronze", a[1]],
  [b[0], "silver", b[1]],
  [c[0], "gold", c[1]],
  [d[0], "platinum", d[1]],
];

export const BADGE_KEYS = [
  "workouts",
  "week_streak",
  "perfect_week",
  "training_time",
  "calories",
  "perfect_form",
  "form_master",
  "variety",
  "early_bird",
  "night_owl",
  "distance_run",
  "first_meal",
  "food_days",
  "protein_target",
  "first_meal_photo",
  "steps",
  "gym_visits",
  "classes",
  "gym_challenges",
  "weekly_challenges",
  "month_badge",
] as const;
export type BadgeKey = (typeof BADGE_KEYS)[number];

export const BADGES: Readonly<Record<BadgeKey, BadgeEntry>> = {
  workouts: { name: "Workouts", stages: four(["first_workout", 1], ["ten_workouts", 10], ["fifty_workouts", 50], ["hundred_workouts", 100]) },
  week_streak: { name: "Week Streak", stages: four(["streak_3", 3], ["streak_7", 7], ["streak_30", 30], ["streak_100", 100]) },
  perfect_week: { name: "Perfect Week", stages: four(["perfect_week_1", 1], ["perfect_week_4", 4], ["perfect_week_12", 12], ["perfect_week_26", 26]) },
  training_time: { name: "Training Time", stages: four(["hours_5", 5], ["hours_25", 25], ["hours_100", 100], ["hours_250", 250]) },
  calories: { name: "Calories Burned", stages: four(["calorie_1k", 1_000], ["calorie_10k", 10_000], ["calorie_50k", 50_000], ["calorie_100k", 100_000]) },
  perfect_form: { name: "Perfect Form", stages: four(["form_perfect", 1], ["form_perfect_5", 5], ["form_perfect_20", 20], ["form_perfect_50", 50]) },
  form_master: { name: "Form Master", stages: four(["form_master", 5], ["form_master_20", 20], ["form_master_50", 50], ["form_master_100", 100]) },
  variety: { name: "Variety", stages: [["variety_5", "silver", 5], ["variety_all", "gold", 12]] },
  early_bird: { name: "Early Bird", stages: four(["early_bird", 5], ["early_bird_20", 20], ["early_bird_50", 50], ["early_bird_100", 100]) },
  night_owl: { name: "Night Owl", stages: four(["night_owl", 5], ["night_owl_20", 20], ["night_owl_50", 50], ["night_owl_100", 100]) },
  distance_run: { name: "Distance Run", stages: four(["run_10k", 10], ["run_50k", 50], ["run_250k", 250], ["run_1000k", 1_000]) },
  first_meal: { name: "First Meal Logged", stages: [["first_meal", "bronze", 1]] },
  food_days: { name: "Food Days", stages: four(["food_logged_7", 7], ["food_logged_30", 30], ["food_logged_100", 100], ["food_logged_365", 365]) },
  protein_target: { name: "Protein Target", stages: four(["macro_master", 7], ["protein_days_30", 30], ["protein_days_100", 100], ["protein_days_250", 250]) },
  first_meal_photo: { name: "First Meal Photo", stages: [["photo_meal", "bronze", 1]] },
  steps: { name: "Steps", stages: four(["steps_100k", 100_000], ["steps_500k", 500_000], ["steps_1m", 1_000_000], ["steps_3m", 3_000_000]) },
  gym_visits: { name: "Gym Visits", stages: four(["visits_10", 10], ["visits_50", 50], ["visits_100", 100], ["visits_250", 250]) },
  classes: { name: "Classes", stages: four(["classes_5", 5], ["classes_25", 25], ["classes_50", 50], ["classes_100", 100]) },
  gym_challenges: { name: "Gym Challenges", stages: four(["gym_challenges_1", 1], ["gym_challenges_5", 5], ["gym_challenges_10", 10], ["gym_challenges_25", 25]) },
  weekly_challenges: { name: "Weekly Challenges", stages: four(["weekly_challenges_5", 5], ["weekly_challenges_25", 25], ["weekly_challenges_50", 50], ["weekly_challenges_100", 100]) },
  month_badge: { name: "Month Badge", stages: four(["months_1", 1], ["months_3", 3], ["months_6", 6], ["months_12", 12]) },
};

export const TIER_NAMES: Readonly<Record<BadgeTier, string>> = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum" };

export interface BadgeStage {
  code: string;
  badge: BadgeKey;
  /** The badge's name, whatever the stage: "Workouts". */
  name: string;
  tier: BadgeTier;
  /** Its place in the badge's stages, from 0. */
  at: number;
}

const STAGE_BY_CODE: ReadonlyMap<string, BadgeStage> = new Map(
  BADGE_KEYS.flatMap((badge) => BADGES[badge].stages.map(([code, tier], at): [string, BadgeStage] => [code, { code, badge, name: BADGES[badge].name, tier, at }])),
);

/** The stage a code stands for; null for a code this app does not know. */
export const badgeStage = (code: string): BadgeStage | null => STAGE_BY_CODE.get(code) ?? null;

/** One line a badge: the highest of its stages among these codes, in the order each badge first comes. A code the app does
 *  not know is left out. */
export function highestStages(codes: readonly string[]): BadgeStage[] {
  const highest = new Map<BadgeKey, BadgeStage>();
  for (const code of codes) {
    const stage = badgeStage(code);
    if (stage === null) continue;
    const had = highest.get(stage.badge);
    if (had === undefined || stage.at > had.at) highest.set(stage.badge, stage);
  }
  return [...highest.values()];
}

/** What stages just earned come to: badges had for the first time, and ones that moved up, each at its highest stage here. */
export function badgeNews(codes: readonly string[]): { fresh: BadgeStage[]; upgraded: BadgeStage[] } {
  const first = new Set(codes.flatMap((code) => (badgeStage(code)?.at === 0 ? [badgeStage(code)?.badge] : [])));
  const all = highestStages(codes);
  return { fresh: all.filter((s) => first.has(s.badge)), upgraded: all.filter((s) => !first.has(s.badge)) };
}

/** "Workouts is now Gold": a badge that moved up, on the phone's notification and on every screen. */
export const nowAt = (s: Pick<BadgeStage, "name" | "tier">): string => `${s.name} is now ${TIER_NAMES[s.tier]}`;

// ── What counts ─────────────────────────────────────────────────────────────
// The server counts by these and the phone's sentences are made from them, so neither can say another number.

/** A workout counts for the streak, badges, weekly challenges and XP from this much time trained (Kd, 2026-12-30). A
 *  shorter one stays in History and keeps its records. */
export const WORKOUT_COUNTS_FROM_MS = 5 * 60_000;
/** A run counts for the streak, badges and XP from this many metres (ROADMAP 37a): an accidental Start
 *  and Finish, or a phone left lying while its signal wanders, earns nothing. Only a run this app
 *  recorded and worked out counts (`run_calc_version`): one imported from before never added XP
 *  on the old app, and never adds it unseen now (round one of 37a, L6). */
export const RUN_COUNTS_FROM_M = 200;
/** Form scores for Perfect Form and Form Master. */
export const PERFECT_FORM_FROM = 100;
export const FORM_MASTER_FROM = 90;
/** Early Bird: started before this hour on the person's clock. Night Owl: at this hour or later. */
export const EARLY_BIRD_BEFORE_HOUR = 8;
export const NIGHT_OWL_FROM_HOUR = 21;
/** No week ever needs all seven days: a rest day is part of training (Kd, 2026-12-30). */
export const PERFECT_WEEK_MOST_DAYS = 6;
/** Training days in a calendar month that earn the Month Badge. */
export const MONTH_BADGE_DAYS = 12;
/** A freeze is earned for every 4 weeks kept, and two can be held. One covers one missed week. */
export const FREEZE_EARN_EVERY = 4;
export const FREEZE_CAP = 2;
