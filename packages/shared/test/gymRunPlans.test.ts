// A RUN PLAN A GYM GIVES ITS MEMBERS: what a new plan starts from, and the 10 % line (ROADMAP Stage 2 24c).
//
// The worst thing the builders could do to a real person: hand a whole gym a week in which one run is more
// than 10 % longer than any run in the 30 days before it (Frandsen and colleagues, BJSM 2025), a long run
// past 30 % of the week or the goal's longest, or a week growing more than 10 %. Those blocks come first.
import { describe, expect, it } from "vitest";
import {
  GYM_RUN_PLAN_WEEKS_MOST, LONG_SHARE, RUN_GOAL_PEAK, builderWeeksM, c25kParts, gymRunTemplate, gymRunWeeksSchema, runDistanceM, tooLongDays,
  type GymRunDay, type GymRunWeeks,
} from "../src/index.js";

const GOALS = ["5k", "10k", "half"] as const;
const days = (w: GymRunWeeks) => w.flat();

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

    it(`${goal}: the long run is Sunday's, at most 30 % of the week and the goal's longest, and no easy run is longer`, () => {
      const plan = gymRunTemplate(goal);
      const targets = builderWeeksM(goal);
      plan.forEach((week, w) => {
        const sunday = week[6];
        expect(sunday?.kind).toBe("long");
        const long = runDistanceM(sunday ?? null) ?? 0;
        // Every fourth week is easier, its long run too.
        if ((w + 1) % 4 === 0) expect(long).toBeLessThan(runDistanceM(plan[w - 1]?.[6] ?? null) ?? 0);
        expect(long).toBeLessThanOrEqual((targets[w] ?? 0) * LONG_SHARE);
        expect(long).toBeLessThanOrEqual(RUN_GOAL_PEAK[goal].longM);
        for (const d of week.slice(0, 6)) {
          const m = runDistanceM(d);
          if (m !== null) expect(m).toBeLessThanOrEqual(long);
        }
      });
    });

    it(`${goal}: each week grows 10 % at most from the last ordinary week, every fourth is easier`, () => {
      const t = builderWeeksM(goal);
      let last = t[0] ?? 0;
      t.forEach((m, w) => {
        if ((w + 1) % 4 === 0) {
          expect(m).toBeLessThan(last);
          return;
        }
        expect(m).toBeLessThanOrEqual(Math.ceil(last * 1.1));
        expect(m).toBeLessThanOrEqual(RUN_GOAL_PEAK[goal].weekM);
        last = m;
      });
    });

    it(`${goal}: rest days between the runs, and a tempo or interval run only once the week carries it`, () => {
      for (const week of gymRunTemplate(goal)) {
        const hard = week.filter((d) => d !== null && (d.kind === "steady" || d.kind === "fast"));
        expect(hard.length).toBeLessThanOrEqual(1);
        expect(week.every((d) => d !== null)).toBe(true);
        expect(week.filter((d) => d?.kind === "rest").length).toBeGreaterThanOrEqual(3);
      }
    });
  }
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
