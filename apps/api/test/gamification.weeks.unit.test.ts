// The streak in weeks, the perfect week, the month badge and the points (ROADMAP 45a). Pure: dates in, answers out.
// The worst things: a streak broken by a rest, a perfect week that needs all seven days, one taken away by a number
// changed later, and a workout told it earned what another did.
import { describe, expect, it } from "vitest";
import { EMPTY_STREAK, addDays, mondayOf, reconcile, replayDays, streakOn, weeksOf, type StreakState } from "../src/modules/gamification/streak.js";
import { daysByWeek, madeWeek, monthsEarned, perfectAt, perfectWeeks, plannedByWeek, type TrainingItem } from "../src/modules/gamification/weeks.js";
import { computeTotalXp, formBonusXp, type XpCounts } from "../src/modules/gamification/xp.js";

const W1 = "2026-11-02"; // a Monday
/** The Monday `n` weeks after the first, and a day in that week (0 Monday to 6 Sunday). */
const week = (n: number): string => addDays(W1, n * 7);
const day = (n: number, weekday: number): string => addDays(week(n), weekday);
const weeks = (...ns: number[]): string[] => ns.map((n) => day(n, 2));
const state = (s: Partial<StreakState>): StreakState => ({ ...EMPTY_STREAK, ...s });

describe("a week", () => {
  it.each([
    ["2026-11-02", "2026-11-02"], ["2026-11-08", "2026-11-02"], ["2026-11-09", "2026-11-09"],
    ["2026-01-01", "2025-12-29"], ["2028-02-29", "2028-02-28"], ["2026-03-29", "2026-03-23"],
  ])("%s is in the week of %s", (one, monday) => {
    expect(mondayOf(one)).toBe(monday);
  });
  it("days in one week are one week, whatever their order", () => {
    expect(weeksOf([day(1, 6), day(0, 0), day(1, 0), day(0, 6)])).toEqual([week(0), week(1)]);
  });
});

describe("the streak: training once a week keeps it, and a rest day never breaks it", () => {
  it.each([
    { name: "never trained", days: [], today: day(3, 0), current: 0, longest: 0, freezes: 0, thisWeek: false },
    { name: "one workout this week", days: [day(0, 0)], today: day(0, 6), current: 1, longest: 1, freezes: 0, thisWeek: true },
    { name: "six rest days between: Monday, then the next Sunday", days: [day(0, 0), day(1, 6)], today: day(1, 6), current: 2, longest: 2, freezes: 0, thisWeek: true },
    { name: "every day of one week is still one", days: [0, 1, 2, 3, 4, 5, 6].map((d) => day(0, d)), today: day(0, 6), current: 1, longest: 1, freezes: 0, thisWeek: true },
    { name: "this week still open: last week stands to Sunday night", days: weeks(0, 1, 2), today: day(3, 6), current: 3, longest: 3, freezes: 0, thisWeek: false },
    { name: "a week missed with no freeze: over", days: weeks(0, 1, 2), today: day(4, 0), current: 0, longest: 3, freezes: 0, thisWeek: false },
    { name: "a freeze after four weeks", days: weeks(0, 1, 2, 3), today: day(3, 6), current: 4, longest: 4, freezes: 1, thisWeek: true },
    { name: "the freeze covers one missed week, and adds nothing", days: weeks(0, 1, 2, 3), today: day(5, 0), current: 4, longest: 4, freezes: 0, thisWeek: false },
    { name: "back after a covered week: it goes on", days: weeks(0, 1, 2, 3, 5), today: day(5, 3), current: 5, longest: 5, freezes: 0, thisWeek: true },
    { name: "two missed, one freeze: over, and the freeze is kept", days: weeks(0, 1, 2, 3), today: day(6, 0), current: 0, longest: 4, freezes: 1, thisWeek: false },
    { name: "eight weeks hold two freezes", days: weeks(0, 1, 2, 3, 4, 5, 6, 7), today: day(7, 6), current: 8, longest: 8, freezes: 2, thisWeek: true },
    { name: "never more than two", days: weeks(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11), today: day(11, 6), current: 12, longest: 12, freezes: 2, thisWeek: true },
    { name: "two freezes cover two weeks", days: weeks(0, 1, 2, 3, 4, 5, 6, 7), today: day(10, 0), current: 8, longest: 8, freezes: 0, thisWeek: false },
    { name: "starts again at 1", days: weeks(0, 1, 5), today: day(5, 6), current: 1, longest: 2, freezes: 0, thisWeek: true },
  ])("$name", ({ days, today, current, longest, freezes, thisWeek }) => {
    const got = streakOn(days, today);
    expect(got.state).toMatchObject({ current, longest, freezesAvailable: freezes });
    expect(got.thisWeek).toBe(thisWeek);
  });

  it("a workout that reaches the server late brings a lost streak back", () => {
    expect(replayDays(weeks(0, 1, 3)).current).toBe(1);
    expect(replayDays(weeks(3, 0, 2, 1)).current).toBe(4);
  });

  it("says a freeze covered last week only when one did", () => {
    const four = weeks(0, 1, 2, 3);
    expect(streakOn(four, day(4, 2)).freezeLastWeek).toBe(false); // last week trained
    expect(streakOn(four, day(5, 2)).freezeLastWeek).toBe(true); // last week covered, this one open
    expect(streakOn([...four, day(5, 1)], day(5, 2)).freezeLastWeek).toBe(true); // covered, and trained since
    expect(streakOn(four, day(6, 2)).freezeLastWeek).toBe(false); // over
    expect(streakOn(weeks(0, 1, 3), day(3, 2)).freezeLastWeek).toBe(false); // missed with none: started again
    expect(streakOn([], day(3, 2)).freezeLastWeek).toBe(false);
  });

  it("the stored streak, brought to this week, is what the whole history gives (the reminder reads the stored one)", () => {
    for (const missed of [0, 1, 2, 3]) {
      const days = weeks(0, 1, 2, 3, 4, 5, 6, 7);
      const today = day(8 + missed, 3);
      expect(reconcile(replayDays(days), mondayOf(today))).toEqual(streakOn(days, today).state);
    }
    expect(reconcile(state({ current: 2, longest: 2, lastWeek: week(3) }), week(2))).toMatchObject({ current: 2 }); // a clock behind
  });
});

describe("the perfect week: every day planned, and never all seven", () => {
  it.each([[1, 1], [2, 2], [5, 5], [6, 6], [7, 6]])("%i planned needs %i", (planned, need) => {
    expect(perfectAt(planned)).toBe(need);
  });

  it("counts days, not workouts, and only weeks that reached their own number", () => {
    const byWeek = daysByWeek([day(0, 0), day(0, 0), day(0, 2), day(0, 4), day(1, 1), day(1, 3)]);
    expect([...byWeek]).toEqual([[week(0), 3], [week(1), 2]]);
    expect(perfectWeeks(byWeek, new Map([[week(0), 3], [week(1), 3]]))).toEqual([week(0)]);
    expect(perfectWeeks(byWeek, new Map())).toEqual([]);
  });

  const byWeek = new Map([[week(0), 4], [week(1), 2], [week(2), 3]]);
  const now = week(2);
  it.each([
    { name: "a new person: each week gets the number now", kept: [], planned: 3, out: [3, 3, 3] },
    { name: "lowered later: no old week becomes perfect", kept: [5, 5, 5], planned: 2, out: [5, 5, 2] },
    { name: "raised later: no old week is lost", kept: [4, 2, 5], planned: 6, out: [4, 2, 6] },
    { name: "raised after this week was perfect: it stays perfect", kept: [4, 2, 3], planned: 5, out: [4, 2, 3] },
    { name: "seven planned, six is perfect: this week follows until then", kept: [4, 2, 7], planned: 4, out: [4, 2, 4] },
    { name: "not answered: nothing given, nothing lost", kept: [4], planned: null, out: [4] },
  ])("$name", ({ kept, planned, out }) => {
    const had = new Map(kept.map((n, i) => [week(i), n]));
    const got = plannedByWeek(byWeek, had, planned, now);
    expect([0, 1, 2].slice(0, out.length).map((i) => got.get(week(i)))).toEqual(out);
    expect(got.size).toBe(out.length);
  });
});

describe("the month badge: 12 training days in a month, earned afresh each month", () => {
  const days = (month: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  it.each([
    [[], 0], [days("2026-10", 11), 0], [days("2026-10", 12), 1], [days("2026-10", 28), 1],
    [[...days("2026-10", 12), ...days("2026-11", 11)], 1], [[...days("2026-10", 12), ...days("2026-11", 12), ...days("2027-10", 12)], 3],
    [[...days("2026-10", 6), ...days("2026-10", 6)], 0],
  ])("case %#", (all, months) => {
    expect(monthsEarned(all)).toBe(months);
  });
});

describe("what one workout made of its week", () => {
  const at = (n: number, weekday: number, hour: number) => new Date(`${day(n, weekday)}T${String(hour).padStart(2, "0")}:00:00Z`);
  const item = (weekday: number, hour: number, id: string | null = null): TrainingItem => ({ day: day(0, weekday), at: at(0, weekday, hour), id });
  it("the first thing done in a week made it count: a run, a visit or a workout before it takes that", () => {
    expect(madeWeek([item(0, 9, "a"), item(1, 9, "b")], "a", null)).toEqual({ counted: true, perfect: false });
    expect(madeWeek([item(0, 9, "a"), item(1, 9, "b")], "b", null).counted).toBe(false);
    expect(madeWeek([item(0, 8), item(0, 9, "a")], "a", null).counted).toBe(false);
  });
  it("the workout that reached the planned days made it perfect, once", () => {
    const all = [item(0, 9, "a"), item(2, 9, "b"), item(2, 18, "c"), item(4, 9, "d"), item(5, 9, "e")];
    expect(all.filter((i) => madeWeek(all, i.id ?? "", 3).perfect).map((i) => i.id)).toEqual(["d"]);
    expect(all.filter((i) => madeWeek(all, i.id ?? "", 7).perfect)).toEqual([]);
    expect(madeWeek(all, "a", 1)).toEqual({ counted: true, perfect: true });
  });
  it("two at the very same moment: one of them, never both or neither", () => {
    const both = [item(0, 9, "a"), item(0, 9, "b")];
    expect(both.filter((i) => madeWeek(both, i.id ?? "", null).counted)).toHaveLength(1);
  });
  it("a workout that is not in the week made nothing", () => {
    expect(madeWeek([item(0, 9, "a")], "zz", 1)).toEqual({ counted: false, perfect: false });
  });
});

describe("the points, against Kd's paper", () => {
  const NOTHING: XpCounts = {
    paidWorkouts: 0, excellentForm: 0, perfectForm: 0, runs: 0, weeksCounted: 0, perfectWeeks: 0, foodDays: 0, stepThousands: 0,
    gymVisitDays: 0, classesAttended: 0, gymChallenges: 0, weeklyChallengeXp: 0, badgeXp: 0,
  };
  it.each([
    ["paidWorkouts", 50], ["excellentForm", 20], ["perfectForm", 50], ["runs", 50], ["weeksCounted", 30], ["perfectWeeks", 100],
    ["foodDays", 10], ["stepThousands", 1], ["gymVisitDays", 20], ["classesAttended", 10], ["gymChallenges", 100],
  ] as const)("one of %s gives %i", (key, xp) => {
    expect(computeTotalXp({ ...NOTHING, [key]: 1 })).toBe(xp);
    expect(computeTotalXp({ ...NOTHING, [key]: 3 })).toBe(3 * xp);
  });

  it("his example week comes to his own 822", () => {
    // Four training days, all he planned, with good form; food on six days, three gym visits, 6,000 steps a day, an easy
    // and a medium challenge.
    expect(
      computeTotalXp({ ...NOTHING, paidWorkouts: 4, excellentForm: 4, weeksCounted: 1, perfectWeeks: 1, foodDays: 6, stepThousands: 42, gymVisitDays: 3, weeklyChallengeXp: 250 }),
    ).toBe(822);
  });

  it.each([[null, 0], [0, 0], [79, 0], [80, 20], [99, 20], [100, 50]])("form %s gives %i", (score, xp) => {
    expect(formBonusXp(score)).toBe(xp);
  });
});
