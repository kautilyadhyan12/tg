// A gym's run plan as its member runs it (ROADMAP Stage 5 37w). Safe mode and who is given a plan are the
// server's (geo.gymRunPlan.routes.test.ts); here the rules that pick and threshold, over every class of case:
// the Monday week 1 starts on, which week a day is in, finished, which runs tick a day, the 10 % line
// (Frandsen and colleagues, BJSM 2025), which plan shows before a pick, and the reply an older app reads.
import { describe, expect, it } from "vitest";
import {
  choiceBefore37w,
  coversGymRun,
  gymPlanStartOf,
  gymRunTemplate,
  memberGymWeek,
  nextGymRun,
  overGymCap,
  planDayPlus,
  putRunChoiceRequestSchema,
  runPickOf,
  runPlanResponseSchema,
  type GymRun,
  type GymRunDay,
  type GymRunWeeks,
  type RunDay,
} from "../src/index.js";

const ran = (day: string, longestM: number, movingS = Math.round(longestM * 0.36)): RunDay => ({ day, distanceM: longestM, longestM, movingS, effort: null });
const easyM = (m: number): GymRun => ({ kind: "easy", go: { m }, effort: "easy", note: "" });
const easyS = (s: number): GymRun => ({ kind: "easy", go: { s }, effort: "easy", note: "" });
const REST: GymRunDay = { kind: "rest" };
/** Easy runs on Tuesday and Thursday, a long run on Sunday, a rest day on Monday, the rest not planned yet. */
const week = (tue: number, thu: number, sun: number): GymRunDay[] => [REST, easyM(tue), null, easyM(thu), null, null, { kind: "long", go: { m: sun }, effort: "easy", note: "" }];
const THREE: GymRunWeeks = [week(4000, 4000, 6000), week(4400, 4400, 6600), week(4800, 4800, 7200)];
const STARTS = "2026-12-07"; // a Monday

describe("week 1 starts on the Monday after the plan first reached the member", () => {
  const cases: [string, string, string][] = [
    ["a Monday: the Monday after, never that day", "2026-11-30", "2026-12-07"],
    ["a Tuesday", "2026-12-01", "2026-12-07"],
    ["a Wednesday", "2026-12-02", "2026-12-07"],
    ["a Thursday", "2026-12-03", "2026-12-07"],
    ["a Friday", "2026-12-04", "2026-12-07"],
    ["a Saturday", "2026-12-05", "2026-12-07"],
    ["a Sunday: the next day", "2026-12-06", "2026-12-07"],
    ["across a year's end", "2026-12-29", "2027-01-04"],
    ["across February in a leap year", "2028-02-27", "2028-02-28"],
    ["the 29th of February", "2028-02-29", "2028-03-06"],
  ];
  it.each(cases)("%s", (_, reached, monday) => {
    expect(gymPlanStartOf(reached)).toBe(monday);
  });
});

describe("which week a day is in", () => {
  const cases: [string, string, number | null, boolean][] = [
    ["the day it reached them, before week 1", "2026-12-01", null, false],
    ["the Sunday before week 1", "2026-12-06", null, false],
    ["week 1's Monday", "2026-12-07", 1, false],
    ["week 1's Sunday", "2026-12-13", 1, false],
    ["week 2's Monday", "2026-12-14", 2, false],
    ["the last week's Sunday", "2026-12-27", 3, false],
    ["the Monday after the last week: finished", "2026-12-28", null, true],
    ["a year on: finished", "2027-12-28", null, true],
  ];
  it.each(cases)("%s", (_, today, weekNo, finished) => {
    const w = memberGymWeek({ weeks: THREE, startsOn: STARTS, today, runs: [], capM: null });
    expect(w.week).toBe(weekNo);
    expect(w.finished).toBe(finished);
    expect(w.days).toHaveLength(finished ? 0 : 7);
    if (finished) expect(w.ahead).toEqual([]);
  });

  it("before week 1 shows week 1 on its own dates, and the weeks after it", () => {
    const w = memberGymWeek({ weeks: THREE, startsOn: STARTS, today: "2026-12-01", runs: [], capM: null });
    expect(w.days.map((d) => d.day)).toEqual(Array.from({ length: 7 }, (_, i) => planDayPlus(STARTS, i)));
    expect(w.days.map((d) => d.run)).toEqual(THREE[0]);
    expect(w.ahead.map((a) => a.week)).toEqual([2, 3]);
  });

  it("each week shows its own runs as written, Monday first, and only the weeks after it ahead", () => {
    const w = memberGymWeek({ weeks: THREE, startsOn: STARTS, today: "2026-12-16", runs: [], capM: null });
    expect(w.week).toBe(2);
    expect(w.days.map((d) => d.weekday)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(w.days[0]?.day).toBe("2026-12-14");
    expect(w.days.map((d) => d.run)).toEqual(THREE[1]);
    expect(w.ahead).toEqual([{ week: 3, days: THREE[2] }]);
  });

  it("a plan the coach makes longer is no longer finished; shorter, it is", () => {
    const after = "2026-12-29";
    expect(memberGymWeek({ weeks: THREE, startsOn: STARTS, today: after, runs: [], capM: null }).finished).toBe(true);
    const longer = memberGymWeek({ weeks: [...THREE, week(5000, 5000, 7900)], startsOn: STARTS, today: after, runs: [], capM: null });
    expect(longer.finished).toBe(false);
    expect(longer.week).toBe(4);
    expect(memberGymWeek({ weeks: THREE.slice(0, 1), startsOn: STARTS, today: "2026-12-14", runs: [], capM: null }).finished).toBe(true);
  });

  it("every builder the console offers runs from week 1 to finished, a week at a time", () => {
    for (const start of ["c25k", "5k", "10k", "half", "blank"] as const) {
      const weeks = gymRunTemplate(start);
      for (let at = 0; at < weeks.length; at++) {
        const w = memberGymWeek({ weeks, startsOn: STARTS, today: planDayPlus(STARTS, at * 7 + 3), runs: [], capM: null });
        expect(w.week).toBe(at + 1);
        expect(w.days.map((d) => d.run)).toEqual(weeks[at]);
        expect(w.ahead).toHaveLength(weeks.length - at - 1);
      }
      expect(memberGymWeek({ weeks, startsOn: STARTS, today: planDayPlus(STARTS, weeks.length * 7), runs: [], capM: null }).finished).toBe(true);
    }
  });
});

describe("which runs a recorded run ticks", () => {
  const fast = (each: { m: number } | { s: number }): GymRun => ({ kind: "fast", warmS: 600, reps: { count: 6, each, restS: 90 }, coolS: 600, effort: "hard", note: "" });
  // Half of each: 2 km; 15 min; 3 km at 2.5 m/s plus 6 × 400 m = 5,400 m, so 2,700 m; 20 min + 12 min + 7½ min = 2,370 s, so 1,185 s.
  const cases: [string, GymRunDay, Pick<RunDay, "longestM" | "movingS">, boolean][] = [
    ["by distance: half of it", easyM(4000), { longestM: 2000, movingS: 600 }, true],
    ["by distance: under half", easyM(4000), { longestM: 1900, movingS: 6000 }, false],
    ["by time: half of it", easyS(1800), { longestM: 100, movingS: 900 }, true],
    ["by time: under half", easyS(1800), { longestM: 90_000, movingS: 899 }, false],
    ["repeats by distance: half of the whole", fast({ m: 400 }), { longestM: 2700, movingS: 1 }, true],
    ["repeats by distance: under half", fast({ m: 400 }), { longestM: 2699, movingS: 99_999 }, false],
    ["repeats by time: half, jogs between counted", fast({ s: 120 }), { longestM: 1, movingS: 1185 }, true],
    ["repeats by time: under half", fast({ s: 120 }), { longestM: 99_999, movingS: 1184 }, false],
    ["walk and run, week 1 run 1: three quarters of its runs and walks", { kind: "walk_run", index: 0, effort: "easy", note: "" }, { longestM: 0, movingS: 833 }, true],
    ["walk and run: under three quarters", { kind: "walk_run", index: 0, effort: "easy", note: "" }, { longestM: 99_999, movingS: 832 }, false],
    ["a rest day is never a run done", REST, { longestM: 99_999, movingS: 99_999 }, false],
    ["a day not planned yet is never a run done", null, { longestM: 99_999, movingS: 99_999 }, false],
  ];
  it.each(cases)("%s", (_, run, r, done) => {
    expect(coversGymRun(run, r)).toBe(done);
  });

  const today = "2026-12-10"; // week 1's Thursday
  const ticked = (runs: RunDay[]) => memberGymWeek({ weeks: THREE, startsOn: STARTS, today, runs, capM: null }).days.filter((d) => d.done).map((d) => d.weekday);

  it("a run on its own day ticks that day", () => {
    expect(ticked([ran("2026-12-08", 4000)])).toEqual([2]);
  });
  it("a run on a day with none planned ticks the nearest run it covers, the earlier of two as near", () => {
    // Wednesday is as near Tuesday as Thursday.
    expect(ticked([ran("2026-12-09", 4000)])).toEqual([2]);
    expect(ticked([ran("2026-12-08", 4000), ran("2026-12-09", 4000)])).toEqual([2, 4]);
  });
  it("a run too short for any run planned ticks none", () => {
    expect(ticked([ran("2026-12-09", 1000)])).toEqual([]);
  });
  it("a run later than today, or before the week, ticks nothing", () => {
    expect(ticked([ran("2026-12-11", 9000), ran("2026-12-06", 9000)])).toEqual([]);
  });
  it("before week 1 nothing is ticked, whatever was run", () => {
    const w = memberGymWeek({ weeks: THREE, startsOn: STARTS, today: "2026-12-03", runs: [ran("2026-12-03", 9000)], capM: null });
    expect(w.days.some((d) => d.done)).toBe(false);
  });
});

describe("the 10 % line beside a run longer than is safe for this member", () => {
  const cases: [string, GymRunDay, number | null, boolean][] = [
    ["a run by distance past the line", easyM(5600), 5500, true],
    ["a run by distance on the line", easyM(5500), 5500, false],
    ["nothing known of the last 30 days", easyM(60_000), null, false],
    ["a run by time: no distance to measure", easyS(14_400), 1000, false],
    ["a rest day", REST, 1000, false],
    ["a day not planned yet", null, 1000, false],
    ["repeats: said by the console for a run by distance only", { kind: "steady", warmS: 1800, reps: { count: 30, each: { m: 10_000 }, restS: 0 }, coolS: 1800, effort: "steady", note: "" }, 1000, false],
  ];
  it.each(cases)("%s", (_, run, capM, over) => {
    expect(overGymCap(run, capM)).toBe(over);
  });

  it("is marked on the member's week, never on a run already done", () => {
    const w = memberGymWeek({ weeks: THREE, startsOn: STARTS, today: "2026-12-13", runs: [ran("2026-12-08", 4000)], capM: 4400 });
    expect(w.days.map((d) => d.over)).toEqual([false, false, false, false, false, false, true]);
    const before = memberGymWeek({ weeks: THREE, startsOn: STARTS, today: "2026-12-01", runs: [], capM: 4400 });
    expect(before.days.filter((d) => d.over).map((d) => d.weekday)).toEqual([7]);
  });
});

describe("the next run to show", () => {
  const days = memberGymWeek({ weeks: THREE, startsOn: STARTS, today: "2026-12-08", runs: [], capM: null }).days;
  it("today's run while it is not done", () => {
    expect(nextGymRun(days, "2026-12-08")).toEqual({ day: days[1], today: true });
  });
  it("on a day with no run, the next one this week", () => {
    expect(nextGymRun(days, "2026-12-09")).toEqual({ day: days[3], today: false });
    expect(nextGymRun(days, "2026-12-07")).toEqual({ day: days[1], today: false });
  });
  it("today's done: the next one; none left: none", () => {
    const done = days.map((d) => (d.weekday === 2 ? { ...d, done: true } : d));
    expect(nextGymRun(done, "2026-12-08")).toEqual({ day: days[3], today: false });
    expect(nextGymRun(days, "2026-12-14")).toBeNull();
  });
});

describe("which plan shows", () => {
  const A = "aaaaaaaa-0000-4000-8000-000000000001";
  const B = "bbbbbbbb-0000-4000-8000-000000000002";
  const gyms: { gymId: string; givenAt: string | null }[] = [
    { gymId: A, givenAt: "2026-11-20T10:00:00.000Z" },
    { gymId: B, givenAt: "2026-11-25T10:00:00.000Z" },
  ];
  const cases: [string, Parameters<typeof runPickOf>[0], typeof gyms, boolean, ReturnType<typeof runPickOf>][] = [
    ["Suggested, picked, stays though a gym gave a plan", { choice: "suggested" }, gyms, true, { choice: "suggested" }],
    ["My plan, picked, stays", { choice: "mine" }, gyms, false, { choice: "mine" }],
    ["a gym picked that gave no plan stays: it says so", { choice: "gym", gymId: A }, [{ gymId: A, givenAt: null }], false, { choice: "gym", gymId: A }],
    ["a gym picked and since left: the gym that gave most recently", { choice: "gym", gymId: "cccccccc-0000-4000-8000-000000000003" }, gyms, true, { choice: "gym", gymId: B }],
    ["no pick: the gym that gave most recently", null, gyms, true, { choice: "gym", gymId: B }],
    ["no pick, two given at one instant: one answer always", null, [{ gymId: A, givenAt: "2026-11-25T10:00:00.000Z" }, { gymId: B, givenAt: "2026-11-25T10:00:00.000Z" }], false, { choice: "gym", gymId: B }],
    ["no pick, a gym that gave none: My plan", null, [{ gymId: A, givenAt: null }], true, { choice: "mine" }],
    ["no pick, no gym, no week of one's own: Suggested", null, [], false, { choice: "suggested" }],
  ];
  it.each(cases)("%s", (_, picked, g, hasOwn, shown) => {
    expect(runPickOf(picked, g, hasOwn)).toEqual(shown);
  });

  it("an app from before 37w is never told a gym", () => {
    expect(choiceBefore37w({ choice: "gym", gymId: A }, true)).toBe("mine");
    expect(choiceBefore37w({ choice: "gym", gymId: A }, false)).toBe("suggested");
    expect(choiceBefore37w({ choice: "suggested" }, true)).toBe("suggested");
    expect(choiceBefore37w(null, true)).toBe("mine");
  });

  it("a pick of a gym names the gym, and only a gym's pick does", () => {
    expect(putRunChoiceRequestSchema.safeParse({ choice: "gym", gymId: A }).success).toBe(true);
    expect(putRunChoiceRequestSchema.safeParse({ choice: "gym" }).success).toBe(false);
    expect(putRunChoiceRequestSchema.safeParse({ choice: "gym", gymId: "not-an-id" }).success).toBe(false);
    expect(putRunChoiceRequestSchema.safeParse({ choice: "mine", gymId: A }).success).toBe(false);
    expect(putRunChoiceRequestSchema.safeParse({ choice: "mine" }).success).toBe(true);
  });
});

describe("the reply", () => {
  const before37w = { answers: null, plan: null, today: "2026-12-01", choice: "suggested", own: null, capM: null };
  it("a reply from a server before 37w reads as no gym", () => {
    const r = runPlanResponseSchema.parse(before37w);
    expect(r.gymChoice).toBeNull();
    expect(r.gyms).toEqual([]);
  });
  it("a field added later is left out, never a reason to refuse the reply", () => {
    const gym = { gymId: "aaaaaaaa-0000-4000-8000-000000000001", name: "Northside", orgType: "gym", contact: { phone: null, email: null }, plan: null, later: 1 };
    const r = runPlanResponseSchema.parse({ ...before37w, gymChoice: gym.gymId, gyms: [gym], later: true });
    expect(r.gyms[0]).not.toHaveProperty("later");
  });
});
