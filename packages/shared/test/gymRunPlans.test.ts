// A RUN PLAN A GYM GIVES ITS MEMBERS: what a new plan starts from, and the 10 % line (ROADMAP Stage 2 24c).
//
// The worst thing the builders could do to a real person: hand a whole gym a week in which one run is more
// than 10 % longer than any run in the 30 days before it (Frandsen and colleagues, BJSM 2025), a long run
// past 30 % of the week or the goal's longest, or a week growing more than 10 %. Those blocks come first,
// and every week is added up here from its own days, never from what the builder aimed at.
import { describe, expect, it } from "vitest";
import {
  GYM_RUN_PLAN_WEEKS_MOST, RUN_GOAL_PEAK, c25kParts, gymRunTemplate, gymRunWeeksSchema, runDistanceM, tooLongDays, weekDistanceM,
  type GymRunDay, type GymRunWeeks,
} from "../src/index.js";

const GOALS = ["5k", "10k", "half"] as const;
const days = (w: GymRunWeeks) => w.flat();
/** The week as a member runs it, added up here: easy and long runs by distance, a tempo or interval run's
 *  warm-up and cool-down at 6:40 a kilometre (2.5 m a second) and its repeats. */
const ranM = (week: readonly GymRunDay[]): number =>
  week.reduce((m, d) => {
    if (d === null || d.kind === "rest" || d.kind === "walk_run") return m;
    if ("go" in d) return m + ("m" in d.go ? d.go.m : 0);
    if (!("reps" in d)) return m;
    return m + (d.warmS + d.coolS) * 2.5 + ("m" in d.reps.each ? d.reps.count * d.reps.each.m : 0);
  }, 0);
const isEasier = (w: number) => (w + 1) % 4 === 0;

describe("the builders never hand out a run that jumps, a long run too long or a week that grows too fast", () => {
  for (const goal of GOALS) {
    it(`${goal}: no run more than 10 % past the longest of the 30 days before it`, () => {
      const plan = gymRunTemplate(goal);
      expect(tooLongDays(plan)).toEqual(new Set());
      // Checked by hand too, day by day, over the plan's own 30-day window.
      const flat = days(plan);
      flat.forEach((d, at) => {
        const m = runDistanceM(d);
        const before = flat.slice(Math.max(0, at - 30), at).map(runDistanceM).filter((x): x is number => x !== null);
        if (m !== null && before.length > 0) expect(m, `day ${String(at)}`).toBeLessThanOrEqual(Math.max(...before) * 1.1);
      });
    });

    it(`${goal}: the long run is Sunday's, at most 30 % of the week as built, the goal's longest and 150 minutes, and it stands out`, () => {
      const plan = gymRunTemplate(goal);
      plan.forEach((week, w) => {
        const sunday = week[6];
        expect(sunday?.kind, `week ${String(w + 1)}`).toBe("long");
        const long = runDistanceM(sunday ?? null) ?? 0;
        if (isEasier(w)) expect(long).toBeLessThanOrEqual((runDistanceM(plan[w - 1]?.[6] ?? null) ?? 0) * 0.8);
        expect(long, `week ${String(w + 1)}: ${String(long)} of ${String(ranM(week))}`).toBeLessThanOrEqual(ranM(week) * 0.3);
        expect(long).toBeLessThanOrEqual(RUN_GOAL_PEAK[goal].longM);
        // 150 minutes at a slow 7:30 a kilometre.
        expect(long).toBeLessThanOrEqual(20_000);
        for (const d of week.slice(0, 6)) {
          const m = runDistanceM(d);
          if (m === null) continue;
          expect(m).toBeLessThan(long);
          // From week 2 an easy run is at most 85 % of the long run; week 1's long run has only that
          // week's easy runs before it, so it is 10 % past them at most.
          if (w > 0) expect(m).toBeLessThanOrEqual(long * 0.85);
        }
      });
    });

    it(`${goal}: each week as built grows 10 % at most from the last ordinary week, every fourth is 80 % of the week before`, () => {
      const plan = gymRunTemplate(goal);
      expect(weekDistanceM(plan[0] ?? [])).toBe(ranM(plan[0] ?? []));
      let last = ranM(plan[0] ?? []);
      plan.forEach((week, w) => {
        const m = ranM(week);
        expect(weekDistanceM(week)).toBe(m);
        if (isEasier(w)) {
          expect(m, `week ${String(w + 1)}`).toBeLessThanOrEqual(ranM(plan[w - 1] ?? []) * 0.8);
          return;
        }
        expect(m, `week ${String(w + 1)}: ${String(m)} after ${String(last)}`).toBeLessThanOrEqual(last * 1.1);
        expect(m).toBeLessThanOrEqual(RUN_GOAL_PEAK[goal].weekM);
        last = m;
      });
    });

    it(`${goal}: three rest days, and one tempo or interval run only from 15 km a week, its repeats 10 % or 8 % of the week`, () => {
      gymRunTemplate(goal).forEach((week, w) => {
        expect(week.every((d) => d !== null)).toBe(true);
        expect(week.filter((d) => d?.kind === "rest").length).toBe(3);
        const hard = week.flatMap((d) => (d !== null && (d.kind === "steady" || d.kind === "fast") ? [d] : []));
        expect(hard.length).toBeLessThanOrEqual(1);
        for (const h of hard) {
          const m = ranM(week);
          const repsM = "m" in h.reps.each ? h.reps.count * h.reps.each.m : Infinity;
          expect(m, `week ${String(w + 1)}`).toBeGreaterThanOrEqual(15_000);
          expect(repsM, `week ${String(w + 1)}: ${h.kind} ${String(repsM)} of ${String(m)}`).toBeLessThanOrEqual(m * (h.kind === "steady" ? 0.1 : 0.08));
        }
      });
    });
  }

  it("a week under 15 km has no tempo or interval run: the 5K plan starts with easy runs", () => {
    const first = gymRunTemplate("5k")[0] ?? [];
    expect(ranM(first)).toBeLessThan(15_000);
    expect(first.map((d) => d?.kind)).toEqual(["rest", "easy", "rest", "easy", "easy", "rest", "long"]);
  });
});

describe("what a new plan starts from", () => {
  it("Couch to 5K is the NHS plan run for run: nine weeks, three runs with a rest day between each", () => {
    const plan = gymRunTemplate("c25k");
    expect(plan).toHaveLength(9);
    const runs = days(plan).flatMap((d) => (d?.kind === "walk_run" ? [d.index] : []));
    expect(runs).toEqual(Array.from({ length: 27 }, (_, i) => i));
    for (const week of plan) {
      expect(week.map((d) => d?.kind)).toEqual(["walk_run", "rest", "walk_run", "rest", "rest", "walk_run", "rest"]);
    }
    // The last run is 30 minutes of running.
    expect(c25kParts(26).filter((p) => p.kind === "run").map((p) => p.s)).toEqual([1800]);
  });

  it("the builders run 8, 10 and 12 weeks; blank is one week with nothing decided", () => {
    expect(gymRunTemplate("5k")).toHaveLength(8);
    expect(gymRunTemplate("10k")).toHaveLength(10);
    expect(gymRunTemplate("half")).toHaveLength(12);
    expect(gymRunTemplate("blank")).toEqual([[null, null, null, null, null, null, null]]);
  });

  it("every start is a plan the server takes as it is", () => {
    for (const start of ["c25k", "5k", "10k", "half", "blank"] as const) expect(gymRunWeeksSchema.safeParse(gymRunTemplate(start)).success, start).toBe(true);
  });
});

describe("the 10 % line, every kind of case", () => {
  const run = (m: number): GymRunDay => ({ kind: "long", go: { m }, effort: "easy", note: "" });
  const at = (pairs: [number, GymRunDay][], weeks = 6): GymRunWeeks => {
    const flat: GymRunDay[] = Array.from({ length: weeks * 7 }, () => null);
    for (const [i, d] of pairs) flat[i] = d;
    return Array.from({ length: weeks }, (_, w) => flat.slice(w * 7, w * 7 + 7));
  };
  const cases: [string, GymRunWeeks, string[]][] = [
    ["the plan's first run: nothing before it, nothing said", at([[0, run(20_000)]]), []],
    ["exactly 10 % longer: not past it", at([[0, run(10_000)], [6, run(11_000)]]), []],
    ["100 m past 10 %", at([[0, run(10_000)], [6, run(11_100)]]), ["1:7"]],
    ["30 days after the longest: still compared", at([[0, run(10_000)], [30, run(12_000)]]), ["5:3"]],
    ["31 days after: the longest is out of the window, the next is compared", at([[0, run(10_000)], [20, run(5_000)], [31, run(6_000)]]), ["5:4"]],
    ["nothing in the 30 days before: nothing known", at([[0, run(5_000)], [35, run(20_000)]]), []],
    ["a run by time is not a distance: neither compared nor compared with", at([[0, { kind: "long", go: { s: 3_600 }, effort: "easy", note: "" }], [6, run(9_000)], [13, run(9_900)]]), []],
    ["a tempo run and a rest day are not distances", at([[0, run(5_000)], [2, { kind: "rest" }], [3, { kind: "steady", warmS: 600, reps: { count: 4, each: { m: 1_000 }, restS: 60 }, coolS: 600, effort: "steady", note: "" }], [6, run(5_500)]]), []],
    ["an easy run counts as a long one does", at([[0, { kind: "easy", go: { m: 8_000 }, effort: "easy", note: "" }], [6, run(9_000)]]), ["1:7"]],
  ];
  for (const [name, weeks, flagged] of cases) {
    it(name, () => {
      expect([...tooLongDays(weeks)].sort()).toEqual([...flagged].sort());
    });
  }
});

describe("what the server takes", () => {
  const ok = (w: unknown) => gymRunWeeksSchema.safeParse(w).success;
  const week = (d: unknown) => [d, null, null, null, null, null, null];
  it("a run of every kind, by distance or time, with its effort and the coach's note", () => {
    expect(ok([week({ kind: "easy", go: { m: 5_000 }, effort: "easy", note: "Flat loop round the park." })])).toBe(true);
    expect(ok([week({ kind: "long", go: { s: 5_400 }, effort: "easy", note: "" })])).toBe(true);
    expect(ok([week({ kind: "fast", warmS: 600, reps: { count: 6, each: { m: 400 }, restS: 90 }, coolS: 600, effort: "hard", note: "" })])).toBe(true);
    expect(ok([week({ kind: "steady", warmS: 0, reps: { count: 1, each: { s: 1_200 }, restS: 0 }, coolS: 300, effort: "steady", note: "" })])).toBe(true);
    expect(ok([week({ kind: "walk_run", index: 26, effort: "easy", note: "" })])).toBe(true);
    expect(ok([week({ kind: "rest" })])).toBe(true);
  });
  it("refuses what no plan should hold", () => {
    for (const bad of [
      { kind: "easy", go: { m: 500 }, effort: "easy", note: "" },
      { kind: "easy", go: { m: 5_050 }, effort: "easy", note: "" },
      { kind: "easy", go: { m: 5_000, s: 1_800 }, effort: "easy", note: "" },
      { kind: "long", go: { s: 15_000 }, effort: "easy", note: "" },
      { kind: "easy", go: { m: 5_000 }, effort: "flat out", note: "" },
      { kind: "easy", go: { m: 5_000 }, effort: "easy", note: "x".repeat(281) },
      { kind: "fast", warmS: 600, reps: { count: 31, each: { m: 400 }, restS: 90 }, coolS: 600, effort: "hard", note: "" },
      { kind: "fast", warmS: 30, reps: { count: 6, each: { m: 400 }, restS: 90 }, coolS: 600, effort: "hard", note: "" },
      { kind: "walk_run", index: 27, effort: "easy", note: "" },
      { kind: "rest", note: "" },
      { kind: "sprint", go: { m: 1_000 }, effort: "hard", note: "" },
    ]) {
      expect(ok([week(bad)]), JSON.stringify(bad)).toBe(false);
    }
    expect(ok([])).toBe(false);
    expect(ok(Array.from({ length: GYM_RUN_PLAN_WEEKS_MOST + 1 }, () => week(null)))).toBe(false);
    expect(ok([[null, null, null]])).toBe(false);
  });
});
