import { BADGES, type Badge, type BadgeKey } from "@app/shared";

// A made-up person's badges as the server sends them, for the rules' tests and the screens'.

const XP = { bronze: 50, silver: 100, gold: 200, platinum: 400 } as const;
/** Where each stage begins on the server, for a list as it sends one. */
export const FROM: Readonly<Record<BadgeKey, readonly number[]>> = {
  workouts: [1, 10, 50, 100], week_streak: [3, 7, 30, 100], perfect_week: [1, 4, 12, 26], training_time: [5, 25, 100, 250],
  calories: [1000, 10_000, 50_000, 100_000], perfect_form: [1, 5, 20, 50], form_master: [5, 20, 50, 100], variety: [5, 12],
  early_bird: [5, 20, 50, 100], night_owl: [5, 20, 50, 100], distance_run: [10, 50, 250, 1000], first_meal: [1], food_days: [7, 30, 100, 365],
  protein_target: [7, 30, 100, 250], first_meal_photo: [1], steps: [100_000, 500_000, 1_000_000, 3_000_000], gym_visits: [10, 50, 100, 250],
  classes: [5, 25, 50, 100], gym_challenges: [1, 5, 10, 25], weekly_challenges: [5, 25, 50, 100], month_badge: [1, 3, 6, 12],
};
/** A badge's rows: its first `held` stages earned, one a day from 1 November, the figure now `count`. */
export const rows = (key: BadgeKey, held: number, count: number): Badge[] =>
  BADGES[key].stages.map(([code, tier], i) => {
    const target = FROM[key][i] ?? 1;
    const earned = i < held;
    return { code, badge: key, tier, xp: XP[tier], earnedAt: earned ? new Date(2026, 10, 1 + i, 12).toISOString() : null, current: earned ? target : Math.min(count, target), target, count };
  });
