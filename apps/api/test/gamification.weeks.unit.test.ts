// The streak in weeks, the perfect week, the month badge and the points (ROADMAP 45a). Pure: dates in, answers out.
// The worst things: a streak broken by a rest, a perfect week that needs all seven days, one taken away by a number
// changed later, and a workout told it earned what another did.
import { describe, expect, it } from "vitest";
import { EMPTY_STREAK, addDays, mondayOf, reconcile, replayDays, streakOn, weeksOf, type StreakState } from "../src/modules/gamification/streak.js";
import { daysByWeek, madeWeek, monthBadge, perfectAt, perfectWeeks, plannedByWeek } from "../src/modules/gamification/weeks.js";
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
    { name: "never answered: each week is written down as having had no number", kept: [], planned: null, out: [null, null, null] },
    { name: "first answered later: only this week is judged by it (round one, L2)", kept: [null, null, null], planned: 1, out: [null, null, 1] },
    { name: "the answer emptied: nothing lost", kept: [4, 2, 5], planned: null, out: [4, 2, 5] },
  ])("$name", ({ kept, planned, out }) => {
    const had = new Map(kept.map((n, i) => [week(i), n]));
    const got = plannedByWeek(byWeek, had, planned, now);
    expect([0, 1, 2].slice(0, out.length).map((i) => got.get(week(i)))).toEqual(out);
    expect(got.size).toBe(out.length);
  });

  it("a week with no number is never perfect, however much was trained", () => {
    expect(perfectWeeks(new Map([[week(0), 7]]), new Map([[week(0), null]]))).toEqual([]);
  });
});

describe("the month badge: 12 training days in a month, earned afresh each month", () => {
  const days = (month: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
  it.each([
    [[], 0], [days("2026-10", 11), 0], [days("2026-10", 12), 1], [days("2026-10", 28), 1],
    [[...days("2026-10", 12), ...days("2026-11", 11)], 1], [[...days("2026-10", 12), ...days("2026-11", 12), ...days("2027-10", 12)], 3],
    [[...days("2026-10", 6), ...days("2026-10", 6)], 0],
  ])("case %#", (all, months) => {
    expect(monthBadge(all, "2026-12-30").earned).toHaveLength(months);
  });

  it("says this month so far, and each month earned with its days, the newest first", () => {
    const all = [...days("2026-08", 17), ...days("2026-09", 11), ...days("2026-10", 12), ...days("2026-12", 9), ...days("2025-12", 14)];
    expect(monthBadge(all, "2026-12-30")).toEqual({
      needed: 12,
      now: { month: "2026-12", days: 9, left: 2 },
      earned: [{ month: "2026-10", days: 12 }, { month: "2026-08", days: 17 }, { month: "2025-12", days: 14 }],
    });
    // The first day of a month nobody has trained in yet, and a month that is earned while it still runs.
    expect(monthBadge(all, "2027-01-01").now).toEqual({ month: "2027-01", days: 0, left: 31 });
    expect(monthBadge(days("2026-12", 12), "2026-12-13")).toMatchObject({ now: { month: "2026-12", days: 12 }, earned: [{ month: "2026-12", days: 12 }] });
  });

  it("how many days could still be added: today until it is trained, and every day after it (round one, L1)", () => {
    const left = (trained: string[], today: string) => monthBadge(trained, today).now.left;
    expect([left([], "2028-02-29"), left(["2028-02-29"], "2028-02-29"), left(["2028-02-28"], "2028-02-28"), left([], "2026-02-01")]).toEqual([1, 0, 1, 28]);
    expect(left(days("2026-12", 9), "2026-12-09")).toBe(22);
  });
});

describe("what one workout made of its week, from the days saved before it", () => {
  it.each([
    { name: "the first thing saved made the week count", before: [], own: day(0, 0), planned: null, counted: true, perfect: false },
    { name: "a visit saved before it did", before: [day(0, 1)], own: day(0, 0), planned: null, counted: false, perfect: false },
    { name: "the one that reached the planned days made it perfect", before: [day(0, 0), day(0, 2)], own: day(0, 4), planned: 3, counted: false, perfect: true },
    { name: "a second on a day already trained did not", before: [day(0, 0), day(0, 2)], own: day(0, 2), planned: 3, counted: false, perfect: false },
    { name: "nor one after it was perfect", before: [day(0, 0), day(0, 2), day(0, 3)], own: day(0, 4), planned: 3, counted: false, perfect: false },
    { name: "seven planned: the sixth day", before: [0, 1, 2, 3, 4].map((n) => day(0, n)), own: day(0, 6), planned: 7, counted: false, perfect: true },
    { name: "one planned: the first is both", before: [], own: day(0, 5), planned: 1, counted: true, perfect: true },
  ])("$name", ({ before, own, planned, counted, perfect }) => {
    expect(madeWeek(before, own, planned)).toEqual({ counted, perfect });
  });
});

describe("a running streak never ends because more was trained (round one, L1)", () => {
  /** Weeks 0 to 11 as the reviewer had them, trained (1) or not. */
  const days = (pattern: string): string[] => Array.from(pattern).flatMap((mark, n) => (mark === "1" ? [day(n, 2)] : []));
  const today = day(14, 0);
  it("one late workout for an old week: the streak it would have ended goes on, and is carried on from there", () => {
    const shown = streakOn(days("11110011111100"), today).state;
    expect(shown.current).toBe(6);
    const late = days("11111011111100");
    expect(streakOn(late, today).state.current).toBe(0); // the whole history alone
    const kept = streakOn(late, today, shown).state;
    expect([kept.current, kept.longest]).toEqual([6, 11]);
    expect(streakOn([...late, day(14, 3)], day(14, 4), kept).state.current).toBe(7);
    // Still a streak like any other: missed weeks end it.
    expect(streakOn(late, day(19, 0), kept).state.current).toBe(0);
  });
  it("every history of ten weeks, one more week trained late: the streak is never less than it was", () => {
    let kept = 0;
    for (let history = 0; history < 1024; history++) {
      const pattern = history.toString(2).padStart(10, "0");
      const before = streakOn(days(pattern), day(10, 0)).state;
      for (let n = 0; n < 10; n++) {
        if (pattern[n] === "1") continue;
        const more = days(`${pattern.slice(0, n)}1${pattern.slice(n + 1)}`);
        const after = streakOn(more, day(10, 0), before).state;
        expect(after.current, `${pattern} and week ${String(n)}`).toBeGreaterThanOrEqual(before.current);
        if (streakOn(more, day(10, 0)).state.current < before.current) kept++;
      }
    }
    expect(kept).toBeGreaterThan(0); // it does happen, so the rule is needed
  });
  it("a late workout still brings a lost streak back", () => {
    const lost = streakOn(days("1101"), day(3, 6)).state;
    expect([lost.current, streakOn(days("1111"), day(3, 6), lost).state.current]).toEqual([1, 4]);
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
