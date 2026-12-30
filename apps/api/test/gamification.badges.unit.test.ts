// The badges (ROADMAP 45a), case by case, against Kd's own table of 2026-12-23. The worst thing is a badge shown as
// earned, or as reached, when it was not, or one taken away: every stage is tried just under, at and over its number.
import { describe, expect, it } from "vitest";
import { BADGES, BADGE_KEYS, TIER_NAMES, badgeStage, type BadgeKey } from "@app/shared";
import { ACHIEVEMENTS, STAGES, badgeList, badgeXpForCodes, stagesOf, medalOthersMaySee, reachedCodes, workoutCanEarn, type BadgeStats } from "../src/modules/gamification/badges.js";

const NONE = new Map<string, Date>();
const ANYONE = { safeMode: false, atAGym: true };
const ZERO: BadgeStats = {
  workouts: 0, longestStreak: 0, currentStreak: 0, perfectWeeks: 0, hoursTrained: 0, kcalBurned: 0, perfectFormWorkouts: 0,
  form90Workouts: 0, exerciseFamilies: 0, morningWorkouts: 0, nightWorkouts: 0, kmRun: 0, meals: 0, photoMeals: 0, foodDays: 0,
  proteinDays: 0, steps: 0, gymVisitDays: 0, classesAttended: 0, gymChallenges: 0, weeklyChallenges: 0, monthsEarned: 0,
};

/** Kd's table, typed again from his paper and not from the code: the figure, then Bronze, Silver, Gold, Platinum. */
const PAPER: Record<BadgeKey, [stat: keyof BadgeStats, name: string, from: [number | null, number | null, number | null, number | null]]> = {
  workouts: ["workouts", "Workouts", [1, 10, 50, 100]],
  week_streak: ["longestStreak", "Week Streak", [3, 7, 30, 100]],
  perfect_week: ["perfectWeeks", "Perfect Week", [1, 4, 12, 26]],
  training_time: ["hoursTrained", "Training Time", [5, 25, 100, 250]],
  calories: ["kcalBurned", "Calories Burned", [1000, 10000, 50000, 100000]],
  perfect_form: ["perfectFormWorkouts", "Perfect Form", [1, 5, 20, 50]],
  form_master: ["form90Workouts", "Form Master", [5, 20, 50, 100]],
  variety: ["exerciseFamilies", "Variety", [null, 5, 12, null]],
  early_bird: ["morningWorkouts", "Early Bird", [5, 20, 50, 100]],
  night_owl: ["nightWorkouts", "Night Owl", [5, 20, 50, 100]],
  distance_run: ["kmRun", "Distance Run", [10, 50, 250, 1000]],
  first_meal: ["meals", "First Meal Logged", [1, null, null, null]],
  food_days: ["foodDays", "Food Days", [7, 30, 100, 365]],
  protein_target: ["proteinDays", "Protein Target", [7, 30, 100, 250]],
  first_meal_photo: ["photoMeals", "First Meal Photo", [1, null, null, null]],
  steps: ["steps", "Steps", [100000, 500000, 1000000, 3000000]],
  gym_visits: ["gymVisitDays", "Gym Visits", [10, 50, 100, 250]],
  classes: ["classesAttended", "Classes", [5, 25, 50, 100]],
  gym_challenges: ["gymChallenges", "Gym Challenges", [1, 5, 10, 25]],
  weekly_challenges: ["weeklyChallenges", "Weekly Challenges", [5, 25, 50, 100]],
  month_badge: ["monthsEarned", "Month Badge", [1, 3, 6, 12]],
};
const TIERS = ["bronze", "silver", "gold", "platinum"] as const;
const ON_PAPER = BADGE_KEYS.flatMap((badge) =>
  PAPER[badge][2].flatMap((gte, i) => (gte === null ? [] : [{ badge, stat: PAPER[badge][0], tier: TIERS[i] ?? "bronze", gte }])),
);

describe("the badges are Kd's paper, stage for stage", () => {
  it("the same 21 badges, 76 stages, metals and numbers", () => {
    expect(Object.keys(PAPER)).toHaveLength(21);
    expect(STAGES.map((s) => ({ badge: s.badge, tier: s.tier, gte: s.gte }))).toEqual(ON_PAPER.map(({ badge, tier, gte }) => ({ badge, tier, gte })));
    for (const badge of BADGE_KEYS) expect(BADGES[badge].name).toBe(PAPER[badge][1]);
  });

  it("every code once, with a name, and a row for the database", () => {
    const codes = STAGES.map((s) => s.code);
    expect(new Set(codes).size).toBe(76);
    expect(ACHIEVEMENTS.map((a) => a.code)).toEqual(codes);
    const names = codes.map((code) => { const s = badgeStage(code); return s === null ? code : `${s.name}, ${TIER_NAMES[s.tier]}`; });
    expect(names).not.toEqual(expect.arrayContaining([expect.stringContaining("_")]));
    expect(new Set(names).size).toBe(76);
  });

  it("the codes people already hold still stand for a stage", () => {
    for (const code of [
      "first_workout", "ten_workouts", "fifty_workouts", "hundred_workouts", "streak_3", "streak_7", "streak_30", "streak_100",
      "form_perfect", "form_master", "calorie_1k", "calorie_10k", "early_bird", "night_owl", "variety_5", "variety_all",
      "first_meal", "macro_master", "photo_meal",
    ]) expect(badgeStage(code), code).not.toBeNull();
  });
});

describe("the worst thing: a stage not reached", () => {
  const cases = ON_PAPER.flatMap((s, i) => [s.gte - 1, s.gte - 0.01, s.gte, s.gte + 1].map((value) => ({ ...s, code: STAGES[i]?.code ?? "", value })));
  it.each(cases)("$badge $tier at $value of $gte", ({ code, stat, gte, value }) => {
    const stats = { ...ZERO, [stat]: value };
    expect(reachedCodes(stats, false).includes(code)).toBe(value >= gte);
    const one = badgeList(stats, NONE, ANYONE).find((b) => b.code === code);
    // The list never says it is held, and never as full while the figure is under it.
    expect(one).toMatchObject({ earnedAt: null, target: gte });
    if (stat !== "longestStreak") expect(one?.current).toBe(Math.min(Math.max(Math.floor(value), 0), gte));
    if (value < gte) expect(one?.current).toBeLessThan(gte);
  });

  it("one figure earns its own badge's stages and nothing else", () => {
    for (const badge of BADGE_KEYS) {
      const codes = reachedCodes({ ...ZERO, [PAPER[badge][0]]: 1e9 }, false);
      expect(codes.map((c) => badgeStage(c)?.badge), badge).toEqual(BADGES[badge].stages.map(() => badge));
    }
  });

  it("nothing done, nothing reached; a protein figure that could not be read reaches nothing and shows 0", () => {
    expect(reachedCodes(ZERO, false)).toEqual([]);
    expect(reachedCodes({ ...ZERO, proteinDays: null }, false)).toEqual([]);
    expect(badgeList({ ...ZERO, proteinDays: null }, NONE, ANYONE).every((b) => b.current === 0 && b.count === 0)).toBe(true);
  });
});

describe("the worst thing: a stage held is never taken away", () => {
  const day = new Date("2026-10-14T18:30:00.000Z");
  it("a held stage reads full with its day whatever its figure is now, and the next shows how far along", () => {
    const list = badgeList({ ...ZERO, longestStreak: 7, currentStreak: 2 }, new Map([["streak_3", day], ["streak_7", day]]), ANYONE);
    const streak = list.filter((b) => b.badge === "week_streak");
    expect(streak.map((b) => [b.code, b.current, b.target, b.earnedAt === null])).toEqual([
      ["streak_3", 3, 3, false], ["streak_7", 7, 7, false], ["streak_30", 2, 30, true], ["streak_100", 2, 100, true],
    ]);
  });

  it("a gym's badge stays on the shelf of somebody who has left the gym, once a stage of it is held", () => {
    const away = { safeMode: false, atAGym: false };
    const shown = (earned: Map<string, Date>) => new Set(badgeList(ZERO, earned, away).map((b) => b.badge));
    expect(["gym_visits", "classes", "gym_challenges"].filter((b) => shown(NONE).has(b))).toEqual([]);
    expect(shown(NONE).size).toBe(18);
    expect(shown(new Map([["visits_10", day]])).has("gym_visits")).toBe(true);
    expect(shown(new Map([["visits_10", day]])).has("classes")).toBe(false);
  });
});

describe("Safe mode never urges effort", () => {
  it("Calories Burned is not shown, not given, and nothing else changes", () => {
    const stats = { ...ZERO, kcalBurned: 1e6, workouts: 10 };
    expect(reachedCodes(stats, true)).toEqual(["first_workout", "ten_workouts"]);
    const list = badgeList(stats, new Map([["calorie_1k", new Date()]]), { safeMode: true, atAGym: true });
    expect(list.some((b) => b.badge === "calories")).toBe(false);
    expect(new Set(list.map((b) => b.badge)).size).toBe(20);
  });
});

describe("what a stage gives, and who may see it", () => {
  it("50, 100, 200 and 400 by its metal; a code the app does not know gives nothing", () => {
    expect(["first_workout", "ten_workouts", "fifty_workouts", "hundred_workouts"].map((c) => badgeXpForCodes([c]))).toEqual([50, 100, 200, 400]);
    expect(badgeXpForCodes(["first_workout", "streak_3", "not_a_badge"])).toBe(100);
    expect(badgeXpForCodes([])).toBe(0);
    expect(badgeList(ZERO, NONE, ANYONE).every((b) => b.xp === badgeXpForCodes([b.code]))).toBe(true);
  });

  it("the stages a workout moved up are told with where each begins, a badge's lowest first; one the app does not know is left out", () => {
    expect(stagesOf(["ten_workouts", "moon_landing", "early_bird", "first_workout"])).toEqual([
      { code: "first_workout", target: 1 }, { code: "ten_workouts", target: 10 }, { code: "early_bird", target: 5 },
    ]);
    expect(stagesOf([])).toEqual([]);
  });

  it("another member sees only the seven training badges he ruled, never food, calories, steps, visits or one unknown", () => {
    const seen = new Set(STAGES.filter((s) => medalOthersMaySee(s.code)).map((s) => s.badge));
    expect([...seen].sort()).toEqual(["early_bird", "form_master", "night_owl", "perfect_form", "variety", "week_streak", "workouts"]);
    expect(medalOthersMaySee("not_a_badge")).toBe(false);
  });

  it("the screen after a workout claims only what a workout can earn", () => {
    const not = new Set(STAGES.filter((s) => !workoutCanEarn(s.code)).map((s) => s.badge));
    expect([...not].sort()).toEqual(["classes", "distance_run", "first_meal", "first_meal_photo", "food_days", "gym_challenges", "gym_visits", "protein_target", "steps"]);
  });

  it("the month badge's whole count is sent past its last stage: ×15 at 15 months", () => {
    const months = badgeList({ ...ZERO, monthsEarned: 15 }, NONE, ANYONE).filter((b) => b.badge === "month_badge");
    expect(months.map((b) => [b.current, b.count])).toEqual([[1, 15], [3, 15], [6, 15], [12, 15]]);
  });
});
