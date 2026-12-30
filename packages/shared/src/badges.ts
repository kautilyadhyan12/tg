// THE BADGES (ROADMAP Stage 5 item 45; Kd's rules of 2026-12-23): each badge's name and its stages, lowest first, by
// the codes the server keeps. What a stage counts and where it begins is the server's (`gamification/badges.ts`).
// A code is never renamed: people hold them.
import type { BadgeTier } from "./gamification.js";

interface BadgeEntry {
  name: string;
  stages: readonly (readonly [code: string, tier: BadgeTier])[];
}

const four = (a: string, b: string, c: string, d: string): BadgeEntry["stages"] => [
  [a, "bronze"],
  [b, "silver"],
  [c, "gold"],
  [d, "platinum"],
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
  workouts: { name: "Workouts", stages: four("first_workout", "ten_workouts", "fifty_workouts", "hundred_workouts") },
  week_streak: { name: "Week Streak", stages: four("streak_3", "streak_7", "streak_30", "streak_100") },
  perfect_week: { name: "Perfect Week", stages: four("perfect_week_1", "perfect_week_4", "perfect_week_12", "perfect_week_26") },
  training_time: { name: "Training Time", stages: four("hours_5", "hours_25", "hours_100", "hours_250") },
  calories: { name: "Calories Burned", stages: four("calorie_1k", "calorie_10k", "calorie_50k", "calorie_100k") },
  perfect_form: { name: "Perfect Form", stages: four("form_perfect", "form_perfect_5", "form_perfect_20", "form_perfect_50") },
  form_master: { name: "Form Master", stages: four("form_master", "form_master_20", "form_master_50", "form_master_100") },
  variety: { name: "Variety", stages: [["variety_5", "silver"], ["variety_all", "gold"]] },
  early_bird: { name: "Early Bird", stages: four("early_bird", "early_bird_20", "early_bird_50", "early_bird_100") },
  night_owl: { name: "Night Owl", stages: four("night_owl", "night_owl_20", "night_owl_50", "night_owl_100") },
  distance_run: { name: "Distance Run", stages: four("run_10k", "run_50k", "run_250k", "run_1000k") },
  first_meal: { name: "First Meal Logged", stages: [["first_meal", "bronze"]] },
  food_days: { name: "Food Days", stages: four("food_logged_7", "food_logged_30", "food_logged_100", "food_logged_365") },
  protein_target: { name: "Protein Target", stages: four("macro_master", "protein_days_30", "protein_days_100", "protein_days_250") },
  first_meal_photo: { name: "First Meal Photo", stages: [["photo_meal", "bronze"]] },
  steps: { name: "Steps", stages: four("steps_100k", "steps_500k", "steps_1m", "steps_3m") },
  gym_visits: { name: "Gym Visits", stages: four("visits_10", "visits_50", "visits_100", "visits_250") },
  classes: { name: "Classes", stages: four("classes_5", "classes_25", "classes_50", "classes_100") },
  gym_challenges: { name: "Gym Challenges", stages: four("gym_challenges_1", "gym_challenges_5", "gym_challenges_10", "gym_challenges_25") },
  weekly_challenges: { name: "Weekly Challenges", stages: four("weekly_challenges_5", "weekly_challenges_25", "weekly_challenges_50", "weekly_challenges_100") },
  month_badge: { name: "Month Badge", stages: four("months_1", "months_3", "months_6", "months_12") },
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

export const isBadgeKey = (key: string): key is BadgeKey => Object.hasOwn(BADGES, key);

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
