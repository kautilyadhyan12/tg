import { describe, expect, it } from "vitest";
import { appWorkoutSchema, type Meal, type RunSummary, type WorkoutListItem } from "@app/shared";
import {
  appWorkoutRow,
  barShare,
  clockDateWords,
  clockWords,
  msToNextDay,
  msToNextSecond,
  challengeProgress,
  challengeWords,
  count,
  dayWords,
  distanceWords,
  hoursWords,
  latestBadges,
  mealRow,
  noActivityWords,
  recentActivity,
  runRow,
  todayTotals,
  waitingToday,
  weekOf,
  weekDaysWords,
  weekLine,
  weekSessions,
  windowWords,
  workoutRow,
  xpToNext,
  eatenOfWords,
} from "../src/screens/dashboard/words";

describe("numbers in words", () => {
  it.each([
    [0, "0"],
    [7, "7"],
    [999, "999"],
    [1000, "1,000"],
    [6420, "6,420"],
    [1234567, "1,234,567"],
    [-1500, "-1,500"],
  ])("%i reads %s", (n, words) => {
    expect(count(n)).toBe(words);
  });

  it("the totals' window: everything, or the plan's own days", () => {
    expect(windowWords(null)).toBe("all time");
    expect(windowWords(90)).toBe("last 90 days");
    expect(windowWords(1)).toBe("last 1 day");
  });

  it.each([
    [0, "0 min"],
    [60_000, "1 min"],
    [59 * 60_000 + 59_999, "59 min"],
    [60 * 60_000, "1h"],
    [380 * 60_000, "6h 20m"],
    [1080 * 60_000, "18h"],
    [119 * 60_000 + 59_999, "1h 59m"],
    [60_005 * 60_000, "1,000h 5m"],
  ])("%i ms trained reads %s", (ms, words) => {
    expect(hoursWords(ms)).toBe(words);
  });

  it("XP to the next level, and the bar never past its ends", () => {
    expect(xpToNext({ level: 7, xpInLevel: 1240, xpForNext: 1500 })).toBe("Level 7 · 1,240/1,500 XP to Level 8");
    expect(xpToNext({ level: 1, xpInLevel: 0, xpForNext: 100 })).toBe("Level 1 · 0/100 XP to Level 2");
    expect([barShare(-5), barShare(0), barShare(83.3), barShare(100), barShare(140), barShare(Number.NaN)]).toEqual([
      0, 0, 83.3, 100, 100, 0,
    ]);
  });
});

describe("under the calories eaten (43h)", () => {
  it.each([
    [2100, "kcal eaten of 2,100"],
    [980, "kcal eaten of 980"],
    [null, "kcal eaten"],
  ])("a daily number of %s", (target, words) => {
    expect(eatenOfWords(target)).toBe(words);
  });
});

// 43a: the Dashboard's Today is today's, and the worst thing they could do is show yesterday's training as today's.
describe("today's training, by the person's own day", () => {
  const keyAt = (now: Date) => weekOf(now).find((day) => day.today)?.key ?? "";
  const point = (date: string, workouts: number, minutes: number, kcal: number) => ({ date, workouts, durationMs: minutes * 60_000, kcal });
  const ran = (day: string, minutes: number, kcalPoint: number | null) => ({ day, durationS: minutes * 60, kcalPoint });

  const none = { sessions: 0, sums: { durationMs: 0, kcal: 0 } };
  it.each([
    ["a minute after midnight, yesterday's is not today's", new Date(2026, 11, 21, 0, 1), none],
    ["a minute before midnight, it is still today's", new Date(2026, 11, 20, 23, 59), { sessions: 3, sums: { durationMs: 73 * 60_000, kcal: 610 } }],
    ["a Monday does not take Sunday's", new Date(2026, 11, 21, 9), none],
  ] as const)("%s", (_name, now, totals) => {
    const week = { points: [point("2026-12-20", 2, 42, 310)], runDays: [{ date: "2026-12-20", runs: 1 }] };
    expect(todayTotals(week, [ran("2026-12-20", 31, 300)], keyAt(now))).toEqual(totals);
  });

  const today = "2026-12-20";
  it.each([
    ["nothing today", [], [], [], none],
    ["a workout and no run needs no run list", [point(today, 1, 42, 310)], [], null, { sessions: 1, sums: { durationMs: 42 * 60_000, kcal: 310 } }],
    ["a run alone", [], [1], [ran(today, 31, 300)], { sessions: 1, sums: { durationMs: 31 * 60_000, kcal: 300 } }],
    ["a run nobody measured: its time, and no calories, never 0", [], [1], [ran(today, 31, null)], { sessions: 1, sums: { durationMs: 31 * 60_000, kcal: null } }],
    ["a watch's workout the server sent as 0 calories: not measured", [point(today, 1, 40, 0)], [], [], { sessions: 1, sums: { durationMs: 40 * 60_000, kcal: null } }],
    ["yesterday's workout and run are left out", [point("2026-12-19", 4, 99, 999), point(today, 1, 42, 310)], [], [ran("2026-12-19", 31, 300)], { sessions: 1, sums: { durationMs: 42 * 60_000, kcal: 310 } }],
    ["a run, and no list yet: the session counts, its time and calories wait", [point(today, 1, 42, 310)], [1], null, { sessions: 2, sums: null }],
    ["the list is behind the week", [], [2], [ran(today, 31, 300)], null],
    ["the week is behind the list", [], [], [ran(today, 31, 300)], null],
  ] as const)("%s", (_name, points, runs, list, totals) => {
    expect(todayTotals({ points, runDays: runs.map((n) => ({ date: today, runs: n })) }, list, today)).toEqual(totals);
  });

  it("what waits on the phone counts when it was done today, by the phone's calendar", () => {
    const now = new Date(2026, 11, 21, 0, 30);
    const at = (d: Date) => ({ startedAt: d.toISOString() });
    expect(waitingToday([at(new Date(2026, 11, 21, 0, 5)), at(new Date(2026, 11, 20, 23, 50)), at(new Date(2026, 11, 14, 0, 5))], now)).toBe(1);
    expect(waitingToday([], now)).toBe(0);
  });

  it("the time left until the next day", () => {
    expect(msToNextDay(new Date(2026, 11, 20, 23, 59, 30))).toBe(30_000);
    expect(msToNextDay(new Date(2026, 11, 31, 12))).toBe(12 * 3_600_000);
    expect(msToNextDay(new Date(2026, 11, 21))).toBe(24 * 3_600_000);
  });
});

describe("this week, Monday to Sunday on the phone's own calendar", () => {
  it.each([
    // [today, the Monday, which index is today]
    [new Date(2026, 9, 26, 9), "2026-10-26", 0], // a Monday
    [new Date(2026, 9, 27, 23, 59), "2026-10-26", 1], // Tuesday, a minute before midnight
    [new Date(2026, 10, 1, 0, 1), "2026-10-26", 6], // Sunday, a minute after midnight
    [new Date(2026, 10, 2, 12), "2026-11-02", 0], // the next Monday
    [new Date(2027, 0, 1, 12), "2026-12-28", 4], // across a new year
    [new Date(2028, 1, 29, 12), "2028-02-28", 1], // a leap day
  ])("on %s the week starts %s", (now, monday, todayAt) => {
    const week = weekOf(now);
    expect(week.map((d) => d.name)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(week[0]?.key).toBe(monday);
    expect(week.findIndex((d) => d.today)).toBe(todayAt);
    expect(week.filter((d) => d.future)).toHaveLength(6 - todayAt);
  });

  it("workouts and runs this week; days outside the week count nothing", () => {
    const week = weekOf(new Date(2026, 9, 28, 12)); // Wednesday
    const points = [
      { date: "2026-10-25", workouts: 4 }, // last Sunday
      { date: "2026-10-26", workouts: 2 },
      { date: "2026-10-27", workouts: 0 },
      { date: "2026-10-28", workouts: 1 },
      { date: "2026-10-28", workouts: 1 }, // the same day sent twice still adds up
    ];
    expect(weekSessions(points, week)).toBe(4);
    expect(weekSessions(points, week, [{ date: "2026-10-27", runs: 2 }, { date: "2026-10-25", runs: 1 }])).toBe(6);
    expect(weekSessions([], week)).toBe(0);
  });

  it.each([[2, 3, "2 of your 3 days"], [0, 1, "0 of your 1 day"], [4, 3, "4 days, 3 planned"], [3, 3, "3 of your 3 days"], [2, null, "2 of 7 days active"]] as const)("%s days with %s planned: %s", (days, planned, words) => {
    expect(weekDaysWords(days, planned)).toBe(words);
  });
});

// Every kind of week. The worst thing here: a streak said to go on, or a week said to be perfect, when it is not; and
// somebody in Safe mode asked for one more day.
describe("where the week and the streak stand (45b)", () => {
  const at = (over: { current?: number; freezes?: number; thisWeek?: boolean; covered?: boolean; days?: number; planned?: number | null; perfect?: boolean; safeMode?: boolean }) =>
    weekLine({
      streak: { current: over.current ?? 0, longest: 9, freezesAvailable: over.freezes ?? 0, thisWeek: over.thisWeek ?? false, freezeLastWeek: over.covered ?? false },
      week: { weekStart: "2026-12-28", trainingDays: over.days ?? 0, days: [], plannedDays: over.planned === undefined ? 3 : over.planned, perfect: over.perfect ?? false },
      safeMode: over.safeMode ?? false,
    });
  it.each([
    ["never trained", {}, "Train once this week to start your streak.", "orangeLight"],
    ["nothing yet, a streak to keep", { current: 5 }, "Train once this week to keep your 5-week streak.", "orangeLight"],
    ["nothing yet, a freeze would keep it", { current: 5, freezes: 1 }, "Train once this week to make your streak 6 weeks.", "orangeLight"],
    ["nothing yet, after a covered week, no freeze left", { current: 4, covered: true }, "A freeze covered last week. Train once this week to keep your 4-week streak.", "orangeLight"],
    ["nothing yet, after a covered week, one more freeze", { current: 8, covered: true, freezes: 1 }, "A freeze covered last week. Train once this week to make your streak 9 weeks.", "orangeLight"],
    ["the first week", { current: 1, thisWeek: true, days: 1 }, "This week counts. Your streak has started.", "text"],
    ["a week that counts", { current: 6, thisWeek: true, days: 2 }, "Week 6 of your streak. This week counts.", "text"],
    ["back after a covered week", { current: 5, thisWeek: true, covered: true, days: 1 }, "A freeze covered last week. Your 5-week streak goes on.", "text"],
    ["every planned day", { current: 6, thisWeek: true, days: 3, perfect: true }, "Perfect week: all 3 days you planned.", "gold"],
    ["one planned", { current: 1, thisWeek: true, days: 1, planned: 1, perfect: true }, "Perfect week: the day you planned.", "gold"],
    ["seven planned, six done", { current: 2, thisWeek: true, days: 6, planned: 7, perfect: true }, "Perfect week: 6 days trained.", "gold"],
    ["Safe mode, a streak", { current: 5, safeMode: true }, "Your streak is 5 weeks.", "text"],
    ["Safe mode, a streak of one after a covered week", { current: 1, covered: true, safeMode: true }, "A freeze covered last week. Your streak is 1 week.", "text"],
    ["Safe mode, a week that counts", { current: 5, thisWeek: true, safeMode: true }, "Week 5 of your streak. This week counts.", "text"],
  ] as const)("%s", (_, over, words, tone) => {
    expect(at(over)).toEqual({ words, tone });
  });
  it("Safe mode with no streak says nothing, and never asks for training whatever the week", () => {
    expect(at({ safeMode: true })).toBeNull();
    for (const current of [0, 1, 5]) for (const freezes of [0, 1]) for (const covered of [true, false]) for (const thisWeek of [true, false])
      expect(at({ current, freezes, covered, thisWeek, safeMode: true })?.words ?? "").not.toMatch(/Train/);
  });
});

const workout = (more: Partial<WorkoutListItem>): WorkoutListItem => ({
  id: "4f1d2c3b-0a9e-4d8c-b7a6-5e4f3d2c1b0a",
  name: null,
  startedAt: new Date(2026, 9, 26, 18, 30).toISOString(),
  platform: "android",
  setsCount: 4,
  totalReps: 40,
  avgFormScore: 86,
  durationMs: 38 * 60_000,
  kcalPoint: 312,
  kcalCalcVersion: 1,
  qualityFlags: [],
  ...more,
});

const run = (more: Partial<RunSummary>): RunSummary => ({
  id: "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d",
  startedAt: new Date(2026, 9, 27, 7, 0).toISOString(),
  durationS: 31 * 60,
  distanceM: 5230,
  routeName: "Evening run",
  kcalPoint: 310,
  source: "mobile",
  name: "Evening run",
  day: "2026-10-27",
  elapsedS: 31 * 60,
  climbM: null,
  shape: null,
  indoor: false,
  fromApp: null,
  ...more,
});

const totals = { kcalPoint: 540, kcalLow: 480, kcalHigh: 600, proteinG: 30, carbsG: 60, fatG: 18 };
const meal = (more: Partial<Meal>): Meal => ({
  id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
  takenAt: new Date(2026, 9, 27, 13, 0).toISOString(),
  mealType: "lunch",
  mealName: null,
  items: [],
  totals,
  confirmed: true,
  origin: "photo",
  portionSource: "default",
  nutritionSources: [],
  calcVersion: 1,
  itemsVersion: "v1",
  ...more,
});

describe("Recent Activity: everything done lately, whatever kind", () => {
  it("each kind's row, named by its day", () => {
    expect(workoutRow(workout({}))).toMatchObject({ name: "Workout", facts: "Mon 26 Oct · 38 min · 86 form", value: "312 kcal" });
    expect(runRow(run({}))).toMatchObject({ name: "Evening run", facts: "Tue 27 Oct · 31 min", value: "5.2 km" });
    expect(mealRow(meal({}))).toMatchObject({ name: "Lunch", facts: "Tue 27 Oct · Meal scan", value: "540 kcal" });
    expect(mealRow(meal({ mealName: "Dal and rice", origin: "manual" }))).toMatchObject({ name: "Dal and rice", facts: "Tue 27 Oct · Logged" });
    expect(mealRow(meal({ mealType: null })).name).toBe("Meal");
    // The name the person gave it (37c-i), whatever the old app called its route; miles for somebody on miles.
    expect(runRow(run({ name: "Canal loop", routeName: "Old name" })).name).toBe("Canal loop");
    expect(runRow(run({}), "imperial")).toMatchObject({ value: "3.24 mi", runId: run({}).id });
    // A workout says the name the person gave it, as History does, and opens set by set (64a-v); one never named is a Workout.
    expect(workoutRow(workout({ name: "Push day" }))).toMatchObject({ name: "Push day", workoutId: workout({}).id });
    expect(workoutRow(workout({ name: "  " })).name).toBe("Workout");
  });

  // 40d: a gym workout from a watch, named as its page names it, with the app it came from, opening its own page.
  it("a gym workout from a watch: its name, its day, its time without pauses, its app and its calories", () => {
    const w = appWorkoutSchema.parse({
      id: "3c2b1a0f-9e8d-4c7b-8a6f-5e4d3c2b1a0f",
      kind: 70,
      kindName: "Strength training",
      name: "Strength training",
      startedAt: "2026-10-26T07:10:00.000Z",
      endedAt: "2026-10-26T08:10:00.000Z",
      movingS: 50 * 60,
      kcal: 310,
      heartAvg: null,
      heartMax: null,
      fromApp: "Garmin Connect",
    });
    expect(appWorkoutRow(w)).toEqual({ key: `app-workout-${w.id}`, kind: "workout", at: w.startedAt, name: "Strength training", facts: "Mon 26 Oct · 50 min · From Garmin Connect", value: "310 kcal", appWorkoutId: w.id });
    expect(appWorkoutRow({ ...w, kcal: null }).value).toBeNull();
    const rows = recentActivity({ workouts: [workout({ startedAt: "2026-10-25T05:00:00.000Z" })], appWorkouts: [w], runs: [], meals: [] });
    expect(rows.map((row) => row.key)).toEqual([`app-workout-${w.id}`, `workout-${workout({}).id}`]);
  });

  it("what the server does not have is left out, never shown as 0", () => {
    expect(workoutRow(workout({ durationMs: null, kcalPoint: null, avgFormScore: null }))).toMatchObject({ name: "Workout", facts: "Mon 26 Oct", value: null });
    // Under half a minute is still a workout that happened: never "0 min".
    expect(workoutRow(workout({ durationMs: 10_000, avgFormScore: null })).facts).toBe("Mon 26 Oct · 1 min");
    // A date the phone cannot read still names the row.
    expect(workoutRow(workout({ startedAt: "not a date" })).name).toBe("Workout");
    expect(dayWords("not a date")).toBeNull();
  });

  it.each([
    [850, "850 m"],
    [999, "999 m"],
    [1000, "1.0 km"],
    [5230, "5.2 km"],
    [5299, "5.2 km"],
    [42195, "42.1 km"],
  ])("%i m reads %s", (metres, words) => {
    expect(distanceWords(metres)).toBe(words);
  });

  it("the newest three of all kinds together, newest first; a time the phone cannot read goes last", () => {
    const rows = recentActivity({
      workouts: [workout({ id: "00000000-0000-4000-8000-000000000001", startedAt: "2026-10-27T05:00:00.000Z" }), workout({ id: "00000000-0000-4000-8000-000000000002", startedAt: "2026-10-20T05:00:00.000Z" })],
      runs: [run({ startedAt: "2026-10-27T09:00:00.000Z" })],
      meals: [meal({ takenAt: "2026-10-27T07:00:00.000Z" }), meal({ id: "00000000-0000-4000-8000-000000000003", takenAt: "garbled" })],
    });
    expect(rows.map((row) => row.kind)).toEqual(["run", "meal", "workout"]);
    expect(rows.map((row) => row.key)).toEqual([
      "run-7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d",
      "meal-1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
      "workout-00000000-0000-4000-8000-000000000001",
    ]);
    expect(recentActivity({ workouts: [], runs: [], meals: [meal({ takenAt: "garbled" })] }).map((row) => row.kind)).toEqual(["meal"]);
    expect(recentActivity({ workouts: [], runs: [], meals: [] })).toEqual([]);
  });

  it("nothing recent: each person is told what is true for them", () => {
    expect(noActivityWords(false, 90)).toBe("No activity yet.");
    expect(noActivityWords(false, null)).toBe("No activity yet.");
    expect(noActivityWords(true, 90)).toBe("No activity in the last 90 days.");
    expect(noActivityWords(true, null)).toBe("No activity to show.");
    expect(noActivityWords(undefined, 90)).toBe("No activity to show.");
  });
});

describe("weekly challenges in words", () => {
  it.each([
    ["train_days_3", 3, "Train on 3 days"],
    ["train_days_7", 7, "Train on 7 days"],
    ["burn_kcal_1500", 1500, "Burn 1,500 kcal"],
    ["train_minutes_120", 120, "Train for 120 minutes"],
    ["form_80_workouts_3", 3, "3 workouts with form 80 or higher"],
    ["form_90_workouts_3", 3, "3 workouts with form 90 or higher"],
    ["families_3", 3, "Try 3 kinds of exercise"],
    ["food_days_5", 5, "Log your food on 5 days"],
  ] as const)("%s reads %s", (code, target, words) => {
    expect(challengeWords({ code, target })).toBe(words);
  });

  it("progress never reads past its target", () => {
    expect(challengeProgress({ current: 1, target: 3 })).toBe("1 of 3");
    expect(challengeProgress({ current: 4200, target: 3000 })).toBe("3,000 of 3,000");
  });
});

describe("the latest badges", () => {
  it("newest first, two at most, one a badge at its highest stage; a code this phone does not know is never shown raw", () => {
    const earned = [
      { code: "first_workout", earnedAt: "2026-10-01T10:00:00.000Z" },
      { code: "a_badge_from_a_newer_server", earnedAt: "2026-10-26T10:00:00.000Z" },
      { code: "streak_3", earnedAt: "2026-10-20T10:00:00.000Z" },
      { code: "ten_workouts", earnedAt: "2026-10-10T10:00:00.000Z" },
    ];
    expect(latestBadges(earned).map((b) => [b.name, b.tier])).toEqual([["Week Streak", "bronze"], ["Workouts", "silver"]]);
    // Two stages of one badge at the same moment, the lower one first in the list: the higher is shown, once.
    const both = [{ code: "form_perfect", earnedAt: "2026-10-27T10:00:00.000Z" }, { code: "form_perfect_5", earnedAt: "2026-10-27T10:00:00.000Z" }];
    expect(latestBadges([...earned, ...both]).map((b) => b.code)).toEqual(["form_perfect_5", "streak_3"]);
    expect(latestBadges([])).toEqual([]);
  });
});

describe("the clock in the Daily Motivation box", () => {
  it.each([
    [new Date(2026, 9, 27, 10, 20, 11), "10:20:11 am", "Tue, 27 Oct 2026"],
    [new Date(2026, 9, 27, 0, 5, 9), "12:05:09 am", "Tue, 27 Oct 2026"],
    [new Date(2026, 9, 27, 12, 0, 0), "12:00:00 pm", "Tue, 27 Oct 2026"],
    [new Date(2026, 9, 25, 23, 59, 59), "11:59:59 pm", "Sun, 25 Oct 2026"],
    [new Date(2027, 0, 1, 13, 7, 3), "1:07:03 pm", "Fri, 1 Jan 2027"],
  ])("%s reads %s, %s", (now, time, date) => {
    expect(clockWords(now)).toBe(time);
    expect(clockDateWords(now)).toBe(date);
  });

  it("turns over on the phone's own whole second", () => {
    expect(msToNextSecond(new Date(2026, 9, 27, 10, 20, 11, 250))).toBe(750);
    expect(msToNextSecond(new Date(2026, 9, 27, 10, 20, 11, 0))).toBe(1000);
  });
});
