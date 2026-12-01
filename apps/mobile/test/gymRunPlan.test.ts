// A gym's run plan on the phone (ROADMAP Stage 5 37w): its words, the console's own, and today's run said step
// by step, a run or its repeats set by time as well as by distance. The voice saying run while the plan says
// recover, or a cool-down that never ends, is the guide's worst; each line is checked at its second.
import { describe, expect, it } from "vitest";
import { c25kParts, type GymRunDay, type GymRunToDo, type KeptRunGuide } from "@app/shared";
import { beginLine, guideAdvance, guideOf, guideSchedule, gymGuideOf, leftWords, nextWords, stepName } from "../src/screens/running/runGuide";
import { finishedLine, gymMinutes, gymPlanSub, gymRunParts, gymRunTitle, gymWeekLine, mondayWords, startsLine } from "../src/screens/running/gymRunWords";
import { weekLeftLine } from "../src/screens/running/runPlanWords";

const easyS = (s: number, effort: "easy" | "steady" | "hard" = "easy"): GymRunToDo => ({ kind: "easy", go: { s }, effort, note: "" });
const easyM = (m: number): GymRunToDo => ({ kind: "easy", go: { m }, effort: "easy", note: "" });
const fastS = (count: number, s: number, restS: number, warmS = 600, coolS = 600): GymRunToDo => ({ kind: "fast", warmS, reps: { count, each: { s }, restS }, coolS, effort: "hard", note: "" });
const DONE = "Today's run is complete. Well done. To save it, pause, then press Finish.";
/** The step the run is on, by its name. */
const nameAt = (g: KeptRunGuide): string => {
  const step = g.steps[g.at.index];
  return step === undefined ? "complete" : stepName(step);
};

describe("a gym's run in words, as the console writes it", () => {
  const cases: [string, GymRunDay, "metric" | "imperial", string, string | null][] = [
    ["an easy run by distance", easyM(5000), "metric", "Easy run · 5 km", null],
    ["an easy run by distance, in miles: a coach's 3 miles (4,900 m) reads 3 mi", easyM(4900), "imperial", "Easy run · 3 mi", null],
    ["an easy run by time", easyS(1800), "metric", "Easy run · 30 min", null],
    ["a long run of an hour and a half", { kind: "long", go: { s: 5400 }, effort: "easy", note: "" }, "metric", "Long run · 1 h 30 min", null],
    ["intervals by time", fastS(6, 120, 90), "metric", "Interval run · 6 × 2 min", "10 min warm-up, 6 × 2 min with 1 min 30 s recovery, 10 min cool-down"],
    ["intervals by distance, no warm-up", { kind: "fast", warmS: 0, reps: { count: 8, each: { m: 400 }, restS: 90 }, coolS: 600, effort: "hard", note: "" }, "metric", "Interval run · 8 × 400 m", "8 × 400 m with 1 min 30 s recovery, 10 min cool-down"],
    ["a tempo run of one repeat", { kind: "steady", warmS: 600, reps: { count: 1, each: { m: 3000 }, restS: 60 }, coolS: 600, effort: "steady", note: "" }, "metric", "Tempo run · 1 × 3 km", "10 min warm-up, 1 × 3 km, 10 min cool-down"],
    ["repeats of 45 seconds, no rest", fastS(10, 45, 0), "metric", "Interval run · 10 × 45 s", "10 min warm-up, 10 × 45 s, 10 min cool-down"],
    ["Couch to 5K's first run", { kind: "walk_run", index: 0, effort: "easy", note: "" }, "metric", "Walk and run · Week 1 · Run 1 · 28½ min", "5 min warm-up walk, then alternate 1 min running and 1½ min walking (8 runs), then 5 min cool-down walk"],
    ["a rest day", { kind: "rest" }, "metric", "Rest day", null],
    ["a day not planned yet", null, "metric", "Not planned yet", null],
  ];
  it.each(cases)("%s", (_, run, units, title, parts) => {
    expect(gymRunTitle(run, units)).toBe(title);
    expect(gymRunParts(run)).toBe(parts);
  });

  it("an hour, and hours and minutes, as the console says them", () => {
    expect(gymMinutes(3600)).toBe("1 h");
    expect(gymMinutes(14_400)).toBe("4 h");
    expect(gymMinutes(90)).toBe("1½ min");
    expect(gymMinutes(30)).toBe("½ min");
  });

  it("a week ahead in one line", () => {
    expect(gymWeekLine([{ kind: "rest" }, fastS(7, 120, 90), null, easyS(1800), null, easyM(5000), { kind: "long", go: { m: 11_000 }, effort: "easy", note: "" }], "metric")).toBe(
      "Intervals 7 × 2 min, easy 30 min, easy 5 km, long 11 km",
    );
    expect(gymWeekLine([null, null, null, null, null, null, null], "metric")).toBe("Not planned yet");
    expect(gymWeekLine([{ kind: "rest" }, null, null, null, null, null, null], "metric")).toBe("Rest week");
  });

  it("who wrote it and where the member is in it", () => {
    expect(gymPlanSub({ writtenBy: "Maya Okafor", week: 3, weeks: 10 })).toBe("By Maya Okafor · Week 3 of 10");
    expect(gymPlanSub({ writtenBy: "Maya Okafor", week: null, weeks: 10 })).toBe("By Maya Okafor · 10 weeks");
    expect(gymPlanSub({ writtenBy: null, week: 1, weeks: 1 })).toBe("Week 1 of 1");
    expect(gymPlanSub({ writtenBy: null, week: null, weeks: 1 })).toBe("1 week");
  });

  it("all runs done this week only when every run of the week is done; a missed one is never called done", () => {
    expect(weekLeftLine([true, true, true])).toBe("All runs done this week.");
    expect(weekLeftLine([true, false, false])).toBe("No more runs this week.");
    expect(weekLeftLine([false, false])).toBe("No more runs this week.");
    expect(weekLeftLine([])).toBe("No more runs this week.");
  });

  it("after the last week, the plan's end is said, never that its runs were done", () => {
    expect(finishedLine("10K builder")).toBe("You’ve reached the end of 10K builder.");
  });

  it("when week 1 starts, as a date is said", () => {
    expect(mondayWords("2026-12-07")).toBe("Monday 7 December");
    expect(startsLine("2027-01-04")).toBe("Starts Monday 4 January");
  });
});

describe("today's run said step by step", () => {
  it("an easy run by time: one step, ended by the clock, at the coach's effort", () => {
    const g = gymGuideOf(easyS(1800, "steady"), "Easy run · 30 min");
    expect(g.steps).toEqual([{ kind: "easy", until: { s: 1800 }, rep: null }]);
    expect(beginLine(g, 0, "metric")).toBe("Today's run: 30 minutes at a steady effort.");
    expect(guideSchedule(g, 0, "metric")).toEqual([{ inMs: 1_800_000, text: DONE }]);
    expect(beginLine(gymGuideOf(easyS(1800), "x"), 0, "metric")).toBe("Today's run: 30 minutes at an easy pace.");
    expect(beginLine(gymGuideOf(easyS(1800, "hard"), "x"), 0, "metric")).toBe("Today's run: 30 minutes at a hard effort.");
  });

  it("an easy run by distance: as the app's own plan says it, its whole distance", () => {
    const g = gymGuideOf(easyM(5000), "Easy run · 5 km");
    expect(g.steps).toEqual([{ kind: "easy", until: { m: 5000 }, rep: null }]);
    expect(beginLine(g, 0, "metric")).toBe("Today's run: 5 kilometres at an easy pace.");
  });

  it("intervals by time: every line handed to the phone's voice at its second, the jogs between, the cool-down's length, then done", () => {
    const g = gymGuideOf(fastS(3, 120, 90), "Interval run · 3 × 2 min");
    expect(g.steps.map((s) => [stepName(s), "s" in s.until ? s.until.s : null])).toEqual([
      ["Warm-up", 600],
      ["Interval 1 of 3", 120],
      ["Recovery jog", 90],
      ["Interval 2 of 3", 120],
      ["Recovery jog", 90],
      ["Interval 3 of 3", 120],
      ["Cool-down", 600],
    ]);
    expect(beginLine(g, 0, "metric")).toBe("Warm up with easy running for 10 minutes.");
    expect(guideSchedule(g, 0, "metric").map((l) => [l.inMs / 1000, l.text])).toEqual([
      [600, "Repeat 1 of 3. Run 2 minutes at a hard effort."],
      [720, "Jog easy for 1 and a half minutes to recover."],
      [810, "Repeat 2 of 3. Run 2 minutes at a hard effort."],
      [930, "Jog easy for 1 and a half minutes to recover."],
      [1020, "Repeat 3 of 3. Run 2 minutes at a hard effort."],
      [1140, "Now cool down with easy running for 10 minutes."],
      [1740, DONE],
    ]);
    // The clock moves the card on by itself, with no GPS (a treadmill): 13 minutes in, the second repeat.
    const at13 = guideAdvance(g, 780_000, () => 0).guide;
    expect(nameAt(at13)).toBe("Recovery jog");
    expect(leftWords(at13, 780_000, 0, "metric")).toBe("0:30 left");
    expect(nextWords(at13, "metric")).toBe("Next: Interval 2 of 3 2 min");
  });

  it("no warm-up, no rest between and no cool-down where the coach set none", () => {
    const g = gymGuideOf(fastS(2, 60, 0, 0, 0), "Interval run · 2 × 1 min");
    expect(g.steps.map((s) => s.kind)).toEqual(["fast", "fast"]);
    expect(beginLine(g, 0, "metric")).toBe("Repeat 1 of 2. Run 1 minute at a hard effort.");
    expect(guideSchedule(g, 0, "metric").map((l) => [l.inMs / 1000, l.text])).toEqual([
      [60, "Repeat 2 of 2. Run 1 minute at a hard effort."],
      [120, DONE],
    ]);
  });

  it("repeats by distance after a warm-up by time: the clock ends the warm-up, the distance each repeat", () => {
    const g = gymGuideOf({ kind: "fast", warmS: 600, reps: { count: 2, each: { m: 400 }, restS: 90 }, coolS: 300, effort: "hard", note: "" }, "Interval run · 2 × 400 m");
    expect(guideSchedule(g, 0, "metric").map((l) => [l.inMs / 1000, l.text])).toEqual([[600, "Repeat 1 of 2. Run 400 metres at a hard effort."]]);
    // Ten minutes in, 1.6 km run: the first repeat counts from there; 400 m later, the jog.
    const onRep = guideAdvance(g, 600_000, () => 1600, () => 600_000, () => 1600).guide;
    expect(onRep.at).toEqual({ index: 1, fromMs: 600_000, fromM: 1600 });
    const onJog = guideAdvance(onRep, 700_000, () => 2000, () => 690_000).guide;
    expect(nameAt(onJog)).toBe("Recovery jog");
    expect(onJog.at.fromMs).toBe(690_000);
    expect(beginLine(g, g.steps.length - 1, "metric")).toBe("Now cool down with easy running for 5 minutes.");
  });

  it("a repeat is said at the coach's effort, as the screen shows it; the app's own plans keep their paces", () => {
    const steadyIntervals: GymRunToDo = { kind: "fast", warmS: 0, reps: { count: 2, each: { s: 60 }, restS: 0 }, coolS: 0, effort: "steady", note: "" };
    expect(beginLine(gymGuideOf(steadyIntervals, "x"), 0, "metric")).toBe("Repeat 1 of 2. Run 1 minute at a steady effort.");
    const easyTempo: GymRunToDo = { kind: "steady", warmS: 0, reps: { count: 1, each: { m: 3000 }, restS: 0 }, coolS: 0, effort: "easy", note: "" };
    expect(beginLine(gymGuideOf(easyTempo, "x"), 0, "metric")).toBe("Run 3 kilometres at an easy pace.");
    const own = guideOf({ kind: "fast", m: 6000, reps: { count: 2, m: 800, restS: 180 } }, "Interval run");
    expect(beginLine(own, 1, "metric")).toBe("Repeat 1 of 2. Run 800 metres at interval pace.");
  });

  it("a walk and run is Couch to 5K's own guide", () => {
    const g = gymGuideOf({ kind: "walk_run", index: 4, effort: "easy", note: "" }, "Walk and run · Week 2 · Run 2 · 31½ min");
    expect(g).toEqual(guideOf({ kind: "walk_run", week: 2, run: 2, parts: c25kParts(4) }, "Walk and run · Week 2 · Run 2 · 31½ min"));
    expect(g.walkRun).toBe(true);
  });

  it("the most repeats a coach can write fit the guide", () => {
    const g = gymGuideOf(fastS(30, 3600, 600, 1800, 1800), "Interval run · 30 × 1 h");
    expect(g.steps).toHaveLength(61);
  });
});
