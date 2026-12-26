// The coach (ROADMAP 53b-i; spec Part 2 §12.6): what it says, and when. A rule that picks what is said to a person ships
// with a table over every class of case (CLAUDE.md §4). The worst thing first: a person doing it properly is never told to
// change, and another movement is never told anything.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { voiceSchema, type ExerciseCamera } from "@app/shared/movement";
import { COACH_LIMITS, Coach, coachWords, parseExercise, type FormStatus, type HoldFrame, type RepResult, type Say } from "../src/index.js";
import { readExercise, readMovement } from "../scripts/movementCheck.js";
import { VOICE_FILE } from "../scripts/voiceLines.js";

const SQUAT = readMovement("squat");
/** The squat jump's camera file: its research file's every mistake, none checked yet (54a). */
const JUMP_FILE = readExercise("squat_jump");
const EXERCISE = readExercise("squat", SQUAT);
const WORDS = coachWords(voiceSchema.parse(JSON.parse(readFileSync(VOICE_FILE, "utf8"))));
const KNEES = "Keep your knees in line with your toes.";
const CHEST = "Keep your chest up.";
const GOOD = "Good form. Keep it up.";
const PUSH = "Keep pushing. Stay strong.";
const GOING = "Keep going.";
const HOLDING = "Keep holding.";
/** No form the camera saw: a rep that neither earns praise nor breaks a set's great form by a mistake (the count alone). */
const UNSEEN = { lean: "unseen", knees: "unseen" } as const;

/** The squat's camera file with its lean spoken too, so that two spoken corrections can meet in one rep. */
const BOTH: ExerciseCamera = parseExercise(
  { ...EXERCISE, mistakes: EXERCISE.mistakes.map((m) => (m.id === "lean_forward" && m.camera === "checked" ? { ...m, coach: { words: CHEST } } : m)) },
  SQUAT,
);

let clock = 0;
/** A rep judged 3 s after the one before; `form` gives the squat's two checked mistakes in its file's order. */
function rep(verdict: RepResult["verdict"], form: { lean?: FormStatus; knees?: FormStatus } = {}, reason: string | null = null): RepResult {
  clock += 3000;
  const checks = [
    ["lean_forward", form.lean],
    ["knees_cave_in", form.knees],
  ] as const;
  return {
    start: clock - 2000,
    end: clock,
    verdict,
    rule: null,
    reason,
    readings: {},
    standing: {},
    form: verdict === "counted" ? checks.flatMap(([mistake, status]) => (status === undefined ? [] : [{ mistake, reading: status === "unseen" ? null : 1, status }])) : [],
    turn: 0.5,
    side: null,
    bottom: null,
    drive: { stood: 0, arm: null, place: 0, furthestSeen: true, cameBack: true, before: [], other: null },
  };
}

/** What a set says, rep by rep: each rep's line or "-". The count is the counted reps so far. */
function talk(reps: readonly RepResult[], target: number | null = null, exercise: ExerciseCamera | null = EXERCISE): string[] {
  const coach = new Coach(exercise, WORDS);
  let count = 0;
  return reps.map((r) => {
    if (r.verdict === "counted") count += 1;
    return coach.rep(r, count, target)?.words ?? "-";
  });
}

const counted = (n: number, form: { lean?: FormStatus; knees?: FormStatus } = { lean: "fine", knees: "fine" }): RepResult[] => Array.from({ length: n }, () => rep("counted", form));

describe("the worst thing: a proper set is never told to change, and another movement is never told anything", () => {
  // 54a: a proper set may now hear praise for what the camera saw done right, never anything else; and where the camera
  // saw no form at all (from where the phone stands, or an exercise it does not check), not even that: only "Keep going." in
  // a long silence (53j), which says nothing of how the reps were done.
  it.each([
    ["every mistake seen and fine: praise after 3 reps, then 5", { lean: "fine", knees: "fine" }, GOOD, [3, 8]],
    ["every mistake unseen from where the phone stands: no praise", { lean: "unseen", knees: "unseen" }, GOING, [5, 10]],
    ["one fine, one unseen: praise after 3 reps, then 5", { lean: "unseen", knees: "fine" }, GOOD, [3, 8]],
    ["an exercise with no camera file: no form at all, no praise", {}, GOING, [5, 10]],
  ] as const)("%s, twelve reps with no target", (_, form, words, at) => {
    const said = talk(counted(12, form), null);
    expect(said.flatMap((s, i) => (s === "-" ? [] : [[i + 1, s]]))).toEqual(at.map((n) => [n, words]));
  });

  it("another movement, dip after dip, with no reason: nothing, and nothing after", () => {
    expect(talk(Array.from({ length: 10 }, () => rep("other")))).toEqual(Array<string>(10).fill("-"));
  });

  it("a mistake whose correction is silent in its camera file (the squat's lean) is never said, however often it is made", () => {
    expect(talk(counted(8, { lean: "made", knees: "fine" }))).toEqual(Array<string>(8).fill("-"));
  });

  it("a proper set with a target hears the count, and praise where no count line is due, never at its last rep", () => {
    expect(talk(counted(10), 10)).toEqual(["-", "-", GOOD, "-", "Halfway.", "-", "-", "Two more.", "Last one.", "-"]);
  });
});

describe("a correction: made in two counted reps running, one at a time, never twice in a row, then twice as many each time", () => {
  it.each([
    ["made once: nothing", ["made"], ["-"]],
    ["made twice running: the correction after the second", ["made", "made"], ["-", KNEES]],
    ["made, unseen, made: the unseen rep neither breaks nor adds", ["made", "unseen", "made"], ["-", "-", KNEES]],
    ["made, fine, made: fine breaks the run", ["made", "fine", "made"], ["-", "-", "-"]],
    ["made four times: said after the second only; again only after four more (the camera hunt's B8)", ["made", "made", "made", "made"], ["-", KNEES, "-", "-"]],
    ["corrected, then fine: \"Better.\"", ["made", "made", "fine"], ["-", KNEES, "Better."]],
    ["corrected, unseen, then fine: \"Better.\" when it is seen fine", ["made", "made", "unseen", "fine"], ["-", KNEES, "-", "Better."]],
    ["fine with nothing corrected: no praise", ["fine", "fine"], ["-", "-"]],
  ] as const)("%s", (_, knees, said) => {
    expect(talk(knees.map((k) => rep("counted", { lean: "fine", knees: k })))).toEqual(said);
  });

  it("when it comes back it is said in its next wording", () => {
    const coach = new Coach(EXERCISE, WORDS);
    const knees: FormStatus[] = ["made", "made", "fine", "made", "made", "made", "made"];
    const out = knees.map((k, i) => coach.rep(rep("counted", { knees: k }), i + 1, null));
    expect(out.map((s) => (s === null ? "-" : `${s.words} ${String(s.times)}`))).toEqual(["-", `${KNEES} 0`, "Better. 0", "-", "-", "-", `${KNEES} 1`]);
  });

  it("a mistake kept is not nagged: twenty reps with the knees in, said at the 2nd, the 6th and the 14th, nothing else (the camera hunt's B8)", () => {
    const said = talk(Array.from({ length: 20 }, () => rep("counted", { lean: "fine", knees: "made" })));
    expect(said.flatMap((s, i) => (s === KNEES ? [i + 1] : []))).toEqual([2, 6, 14]);
    expect(said.filter((s) => s !== "-" && s !== KNEES)).toEqual([]);
  });

  it("a rep done right at the 3rd says \"Better.\" and does not take back how often it was said: again only after 4 wrong in a row", () => {
    const knees = ["made", "made", "fine", "made", "made", "made", "made", "made", "made", "made", "made", "made", "made", "made", "made"] as const;
    const said = talk(knees.map((k) => rep("counted", { lean: "fine", knees: k })));
    expect(said.slice(0, 7)).toEqual(["-", KNEES, "Better.", "-", "-", "-", KNEES]);
    // Said twice: the next needs 8 wrong in a row, the 15th rep.
    expect(said.flatMap((s, i) => (s === KNEES ? [i + 1] : []))).toEqual([2, 7, 15]);
  });

  it("each mistake keeps its own count: the lean said twice does not hold back the knees' first", () => {
    const reps = [...Array.from({ length: 6 }, () => rep("counted", { lean: "made", knees: "fine" })), rep("counted", { lean: "fine", knees: "made" }), rep("counted", { lean: "fine", knees: "made" })];
    expect(talk(reps, null, BOTH).flatMap((s, i) => (s === CHEST || s === KNEES ? [[i + 1, s]] : []))).toEqual([[2, CHEST], [6, CHEST], [8, KNEES]]);
  });

  it("two mistakes due on one rep: the camera file's first, then the other on the next rep it is still made", () => {
    const reps = [rep("counted", { lean: "made", knees: "made" }), rep("counted", { lean: "made", knees: "made" }), rep("counted", { lean: "fine", knees: "made" })];
    expect(talk(reps, null, BOTH)).toEqual(["-", CHEST, KNEES]);
  });

  it("a correction outranks the count, and praise outranks it too", () => {
    const reps = [...counted(7), rep("counted", { lean: "fine", knees: "made" }), rep("counted", { lean: "fine", knees: "made" }), rep("counted", { lean: "fine", knees: "fine" })];
    expect(talk(reps, 11)).toEqual(["-", "-", GOOD, "-", "-", "Halfway.", "-", "-", KNEES, "Better."]);
  });
});

describe("a rep not counted: its reason in the screen's own words", () => {
  const lower = "Go lower to count.";
  const view = "Keep your whole body in view.";
  it.each([
    ["short: said on the first, every other one after", ["short", "short", "short", "short"], [lower, "-", lower, "-"]],
    ["unseen: from the second running, every other one after", ["unseen", "unseen", "unseen", "unseen"], ["-", view, "-", view]],
    ["short, then counted: \"That one counts.\"", ["short", "counted"], [lower, "That one counts."]],
    ["short, short (silent), then counted: still \"That one counts.\"", ["short", "short", "counted"], [lower, "-", "That one counts."]],
    ["unseen said, then counted: no praise, nothing was wrong with the rep", ["unseen", "unseen", "counted"], ["-", view, "-"]],
    ["a counted rep breaks the run: short again is said again", ["short", "counted", "short"], [lower, "That one counts.", lower]],
    ["another movement between two short reps leaves the run as it was", ["short", "other", "short"], [lower, "-", "-"]],
  ] as const)("%s", (_, verdicts, said) => {
    const reps = verdicts.map((v) => (v === "counted" ? rep("counted", { lean: "fine", knees: "fine" }) : v === "other" ? rep("other") : rep(v, {}, v === "short" ? lower : view)));
    expect(talk(reps)).toEqual(said);
  });

  it("a rep refused for its chest says the refusal's words, and the next counted rep \"That one counts.\"", () => {
    expect(talk([rep("refused", {}, CHEST), rep("counted", { lean: "fine", knees: "fine" })])).toEqual([CHEST, "That one counts."]);
  });
});

describe("the count against the set's target", () => {
  it.each([
    [10, ["-", "-", "-", "-", "Halfway.", "-", "-", "Two more.", "Last one.", "-"]],
    [8, ["-", "-", "-", "Halfway.", "-", "Two more.", "Last one.", "-"]],
    [7, ["-", "-", "-", "-", "Two more.", "Last one.", "-"]],
    [4, ["-", "Two more.", "Last one.", "-"]],
    [3, ["-", "Last one.", "-"]],
    [1, ["-"]],
  ] as const)("a target of %i", (target, said) => {
    expect(talk(counted(target, UNSEEN), target)).toEqual(said);
  });

  it("the count is the one the screen shows: with a rep added by hand, \"Last one.\" comes a rep earlier", () => {
    const coach = new Coach(EXERCISE, WORDS);
    const shown = [2, 3, 4].map((c) => coach.rep(rep("counted", { lean: "fine", knees: "fine" }), c, 5)?.words ?? "-");
    expect(shown).toEqual(["-", "Two more.", "Last one."]);
  });

  it("a line that only encourages is left out within 0.8 s of the line before; a correction never is", () => {
    const coach = new Coach(EXERCISE, WORDS);
    const at = (r: RepResult, t: number): RepResult => ({ ...r, end: t });
    const said = [
      coach.rep(at(rep("counted", { knees: "made" }), 1000), 1, 4),
      coach.rep(at(rep("counted", { knees: "made" }), 2000), 2, 4),
      coach.rep(at(rep("counted", { knees: "fine" }), 2500), 3, 4),
      coach.rep(at(rep("counted", { knees: "made" }), 6000), 4, 9),
      coach.rep(at(rep("counted", { knees: "made" }), 7000), 5, 9),
      coach.rep(at(rep("counted", { knees: "made" }), 7200), 6, 9),
      coach.rep(at(rep("counted", { knees: "made" }), 7400), 7, 9),
    ].map((s) => s?.words ?? "-");
    expect(COACH_LIMITS.quiet).toBe(800);
    // Said once already, the correction needs four reps running the second time (the camera hunt's B8): it comes 0.4 s after
    // "Halfway.", and is said all the same.
    expect(said).toEqual(["-", KNEES, "-", "-", "Halfway.", "-", KNEES]);
  });

  it("\"Set complete.\" once, when the set ends", () => {
    const coach = new Coach(EXERCISE, WORDS);
    expect([coach.end(1000)?.words, coach.end(2000)]).toEqual(["Set complete.", null]);
  });
});

// 54a, Kd 2026-12-01: "a human coach would also give encouragements". Each only for what the camera saw.
describe("encouragement: good form, keeping going, a great set", () => {
  /** A counted rep of `ms`, the knees and the lean as given, ending 3 s after the one before. */
  const timed = (ms: number, form: { lean?: FormStatus; knees?: FormStatus } = { lean: "fine", knees: "fine" }): RepResult => {
    const r = rep("counted", form);
    return { ...r, start: r.end - ms };
  };
  const ends = (reps: readonly RepResult[], exercise: ExerciseCamera | null = EXERCISE): string | undefined => {
    const coach = new Coach(exercise, WORDS);
    reps.forEach((r, i) => coach.rep(r, i + 1, null));
    return coach.end(clock + 1000)?.words;
  };

  it.each([
    ["three done right in a row: praise at the third", ["fine", "fine", "fine"], ["-", "-", GOOD]],
    ["a mistake made breaks the run: three more needed", ["fine", "fine", "made", "fine", "fine", "fine"], ["-", "-", "-", "-", "-", GOOD]],
    ["a rep the camera saw no form of breaks it too", ["fine", "fine", "unseen", "fine", "fine", "fine"], ["-", "-", "-", "-", "-", GOOD]],
    ["after the first praise, five more in a row", ["fine", "fine", "fine", "fine", "fine", "fine", "fine", "fine"], ["-", "-", GOOD, "-", "-", "-", "-", GOOD]],
  ] as const)("%s", (_, knees, said) => {
    expect(talk(knees.map((k) => rep("counted", { knees: k })))).toEqual(said);
  });

  it("a quarter rep between (\"Go lower to count.\", the camera file's own mistake) breaks the run: three more needed (round one, H1)", () => {
    const lower = "Go lower to count.";
    const reps = [rep("counted", { knees: "fine" }), rep("counted", { knees: "fine" }), rep("short", {}, lower), rep("counted", { knees: "fine" }), rep("counted", { knees: "fine" }), rep("counted", { knees: "fine" })];
    expect(talk(reps)).toEqual(["-", "-", lower, "That one counts.", "-", GOOD]);
  });

  it("an exercise whose form the camera does not check never hears \"Good form.\": with no camera file, and with the squat jump's own, whose every mistake is marked not checked (54a)", () => {
    expect(talk(counted(12, {}), null, null).filter((s) => s !== "-")).toEqual([GOING, GOING]);
    expect(talk(counted(12, {}), null, JUMP_FILE).filter((s) => s !== "-")).toEqual([GOING, GOING]);
  });

  it("praise left out within the quiet after another line is said at the next rep done right", () => {
    const coach = new Coach(EXERCISE, WORDS);
    const at = (r: RepResult, t: number): RepResult => ({ ...r, end: t });
    const steps: [number, FormStatus][] = [
      [1000, "made"],
      [2000, "made"],
      [3000, "fine"],
      [3200, "fine"],
      [3500, "fine"],
      [5000, "fine"],
    ];
    const said = steps.map(([t, knees], i) => coach.rep(at(rep("counted", { knees }), t), i + 1, null)?.words ?? "-");
    // The third rep done right in a row comes 0.5 s after "Better.": left out; the fourth says it.
    expect(said).toEqual(["-", KNEES, "Better.", "-", "-", GOOD]);
  });

  it.each([
    ["a rep half as long again as the first three's middle: once", [1000, 1000, 1000, 1500, 1600], ["-", "-", "-", PUSH, "-"]],
    ["a rep 1.4 times as long: nothing", [1000, 1000, 1000, 1400], ["-", "-", "-", "-"]],
    ["the pace is the middle of the first three, one slow among them is not it", [1000, 1700, 900, 1500], ["-", "-", "-", PUSH]],
    ["slow from the start: the person's own pace, nothing", [3000, 3000, 3000, 3000], ["-", "-", "-", "-"]],
    ["three reps only: no pace yet", [1000, 1000, 3000], ["-", "-", "-"]],
  ] as const)("keep pushing: %s", (_, times, said) => {
    expect(talk(times.map((ms) => timed(ms, UNSEEN)))).toEqual(said);
  });

  it("the count outranks keeping going, which outranks praise; and praise gives way to a count line on the next rep (53j)", () => {
    const reps = [timed(1000), timed(1000), timed(1000), timed(1600), timed(1600)];
    // A target of 6: "Two more." at the 4th, slow; "Last one." at the 5th. Praise, due at the 3rd, would be talk on two running.
    expect(talk(reps, 6)).toEqual(["-", "-", "-", "Two more.", "Last one."]);
    // Praised at the 3rd, the slow 4th is quiet, and the slow 5th is told to keep pushing.
    expect(talk(reps)).toEqual(["-", "-", GOOD, "-", PUSH]);
    // Slow and done right at once: keeping going first, praise two reps later.
    expect(talk([timed(1000, UNSEEN), timed(1000), timed(1000), timed(1600), timed(1000), timed(1000)])).toEqual(["-", "-", "-", PUSH, "-", GOOD]);
  });

  it.each([
    ["every counted rep done right: great form", [timed(1000), timed(1000)], EXERCISE, "Set complete. Great form."],
    ["one rep's mistake made: the plain line", [timed(1000), timed(1000, { lean: "fine", knees: "made" })], EXERCISE, "Set complete."],
    ["a rep the camera saw no form of: the plain line", [timed(1000), timed(1000, UNSEEN)], EXERCISE, "Set complete."],
    ["a rep refused for its chest: the plain line", [timed(1000), rep("refused", {}, CHEST), timed(1000)], EXERCISE, "Set complete."],
    ["a quarter rep told \"Go lower to count.\": the plain line (round one, H1)", [timed(1000), rep("short", {}, "Go lower to count."), timed(1000)], EXERCISE, "Set complete."],
    ["another movement between, said nothing of: great form still", [timed(1000), rep("other"), timed(1000)], EXERCISE, "Set complete. Great form."],
    ["one counted rep only: the plain line", [timed(1000)], EXERCISE, "Set complete."],
    ["an exercise whose form the camera does not check: the plain line", [timed(1000, {}), timed(1000, {})], null, "Set complete."],
    ["the squat jump's own file, nothing checked: the plain line", [timed(1000, {}), timed(1000, {})], JUMP_FILE, "Set complete."],
  ] as const)("the set's end: %s", (_, reps, exercise, words) => {
    expect(ends(reps, exercise)).toBe(words);
  });

  it("\"Great form.\" only for a count that is the camera's alone: the same set with the count changed by hand ends \"Set complete.\" (the camera hunt's B7)", () => {
    const reps = [timed(1000), timed(1000)];
    expect(ends(reps)).toBe("Set complete. Great form.");
    const coach = new Coach(EXERCISE, WORDS);
    reps.forEach((r, i) => coach.rep(r, i + 1, null));
    expect(coach.end(clock + 1000, true)?.words).toBe("Set complete.");
  });
});

// 53j, Kd 2026-12-16: "during reps if it is way too much silent it will be very bad also if talks a lot then will not be good".
describe("never silent for long, never talking on every rep", () => {
  const spoken = (said: readonly string[]): [number, string][] => said.flatMap((s, i): [number, string][] => (s === "-" ? [] : [[i + 1, s]]));
  /** A set of reps each `ms` apart, from the set's own start. */
  const paced = (n: number, ms: number, form: { lean?: FormStatus; knees?: FormStatus } = UNSEEN): RepResult[] =>
    counted(n, form).map((r, i) => ({ ...r, start: i * ms, end: (i + 1) * ms }));

  it.each([
    [20, [[5, GOING], [10, "Halfway."], [15, GOING], [18, "Two more."], [19, "Last one."]]],
    [15, [[5, GOING], [8, "Halfway."], [13, "Two more."], [14, "Last one."]]],
    [12, [[6, "Halfway."], [10, "Two more."], [11, "Last one."]]],
    [10, [[5, "Halfway."], [8, "Two more."], [9, "Last one."]]],
    [30, [[5, GOING], [10, GOING], [15, "Halfway."], [20, GOING], [25, GOING], [28, "Two more."], [29, "Last one."]]],
  ] as const)("a set of %i whose form the camera does not see", (target, said) => {
    expect(spoken(talk(counted(target, UNSEEN), target))).toEqual(said);
  });

  it("every set of 1 to 60, its form seen right or not seen: never more than five counted reps with nothing said, never two running but for \"Last one.\"", () => {
    for (let target = 1; target <= 60; target++) {
      for (const form of [UNSEEN, { lean: "fine", knees: "fine" }] as const) {
        const said = spoken(talk(counted(target, form), target));
        const at = [0, ...said.map(([n]) => n), target];
        const gaps = at.slice(1).map((n, i) => n - (at[i] ?? 0) - 1);
        expect(Math.max(...gaps), `${String(target)}: ${JSON.stringify(said)}`).toBeLessThanOrEqual(5);
        said.forEach(([n, words], i) => {
          if (i > 0 && n - (said[i - 1]?.[0] ?? 0) < 2) expect(words, `${String(target)} at ${String(n)}`).toBe("Last one.");
        });
      }
    }
  });

  it("\"Halfway.\" and \"Two more.\" stay unsaid right after a line; a correction, its answer, a reason and \"Last one.\" never do", () => {
    const fine = { lean: "fine", knees: "fine" } as const;
    const bad = { lean: "fine", knees: "made" } as const;
    // Corrected on the 4th: "Better." answers on the 5th, over "Halfway.".
    expect(talk([rep("counted", UNSEEN), rep("counted", UNSEEN), rep("counted", bad), rep("counted", bad), rep("counted", fine)], 10)).toEqual(["-", "-", "-", KNEES, "Better."]);
    // Corrected on the 7th: the 8th, whose form is not seen, is quiet, not "Two more."; the 9th is "Last one.".
    const seven = [...counted(4, UNSEEN), rep("counted", UNSEEN), rep("counted", bad), rep("counted", bad), rep("counted", UNSEEN), rep("counted", UNSEEN), rep("counted", UNSEEN)];
    expect(spoken(talk(seven, 10))).toEqual([[5, "Halfway."], [7, KNEES], [9, "Last one."]]);
    // A rep that fell short is told at once, right after "Halfway.".
    const short = [...counted(5, UNSEEN), rep("short", {}, "Go lower to count."), rep("counted", UNSEEN)];
    expect(talk(short, 10).slice(4)).toEqual(["Halfway.", "Go lower to count.", "That one counts."]);
  });

  it("a rep the camera saw a mistake in never hears \"Keep going.\", which would be heard as \"that was right\"", () => {
    const silent = { lean: "made", knees: "fine" } as const;
    expect(talk(counted(12, silent)).filter((s) => s !== "-")).toEqual([]);
    expect(spoken(talk([...counted(6, silent), ...counted(1, UNSEEN)]))).toEqual([[7, GOING]]);
  });

  it("reps that do not count fill no silence with it, and are told nothing more than before", () => {
    expect(talk(Array.from({ length: 12 }, () => rep("other"))).filter((s) => s !== "-")).toEqual([]);
  });

  it("fast reps: four quiet ones, and 6 s as well, so a set of jumps is not talked through", () => {
    expect(COACH_LIMITS.fillAfter).toBe(6000);
    expect(spoken(talk(paced(30, 600)))).toEqual([[10, GOING], [20, GOING], [30, GOING]]);
    expect(spoken(talk(paced(12, 1200)))).toEqual([[5, GOING], [10, GOING]]);
    expect(spoken(talk(paced(10, 5000)))).toEqual([[5, GOING], [10, GOING]]);
  });

  it("the how-to, said as the set is set up, is a line like another: the first rep after it is quiet", () => {
    const coach = new Coach(EXERCISE, WORDS);
    coach.howTo(0);
    const said = counted(3, { lean: "fine", knees: "fine" }).map((r, i) => coach.rep({ ...r, end: 9000 + i * 3000 }, i + 1, null)?.words ?? "-");
    expect(said).toEqual(["-", "-", GOOD]);
  });
});

// 53j, Kd 2026-12-17: the same words set after set annoy a member who trains every day.
describe("how often a line was said, kept from set to set", () => {
  it("with one map for the workout, each set's lines count on from the set before; without one each set starts again", () => {
    const set = (said?: Map<string, number>): string[] => {
      const coach = new Coach(EXERCISE, WORDS, COACH_LIMITS, said);
      const lines = counted(10, UNSEEN).map((r, i) => coach.rep(r, i + 1, 10));
      return [...lines, coach.end(clock + 1000)].flatMap((s) => (s === null ? [] : [`${s.words} ${String(s.times)}`]));
    };
    const said = new Map<string, number>();
    expect([1, 2, 3].map(() => set(said))).toEqual([0, 1, 2].map((n) => [`Halfway. ${String(n)}`, `Two more. ${String(n)}`, `Last one. ${String(n)}`, `Set complete. ${String(n)}`]));
    expect(set()).toEqual(["Halfway. 0", "Two more. 0", "Last one. 0", "Set complete. 0"]);
  });
});

describe("the exercise's how-to (54a)", () => {
  it("said once, in its camera file's words; an exercise with none says nothing", () => {
    const coach = new Coach(EXERCISE, WORDS);
    const first = coach.howTo(500);
    expect([first?.words, first?.kind, coach.howTo(900)]).toEqual([EXERCISE.cue?.words, "how to", null]);
    expect(EXERCISE.cue?.words).toBe("Feet shoulder-width apart. Push your hips back and keep your chest up.");
    expect(new Coach(null, WORDS).howTo(500)).toBeNull();
  });

  it("said again after three other movements, whether it was said before or not (53n); then no longer owed for the first time", () => {
    const coach = new Coach(EXERCISE, WORDS);
    expect([coach.howTo(500)?.words, coach.howToAgain(20_000)?.words]).toEqual([EXERCISE.cue?.words, EXERCISE.cue?.words]);
    const late = new Coach(EXERCISE, WORDS);
    expect([late.howToAgain(9_000)?.kind, late.howTo(9_500)]).toEqual(["how to", null]);
    expect(new Coach(null, WORDS).howToAgain(500)).toBeNull();
  });
});

describe("the person lost", () => {
  it("said once while lost, not again within 10 s, again after", () => {
    const coach = new Coach(EXERCISE, WORDS);
    const steps: [number, boolean][] = [
      [1000, false],
      [3000, true],
      [3100, true],
      [5000, false],
      [8000, true],
      [9000, false],
      [14_000, true],
    ];
    const out = steps.map(([t, lost]) => coach.seen(t, lost));
    expect(out.map((s) => (s === null ? "-" : `${s.words} ${String(s.times)}`))).toEqual(["-", "The camera can't see you. 0", "-", "-", "-", "-", "The camera can't see you. 1"]);
  });
});

describe("the phone moving (53c)", () => {
  it("said once while it moves, not again within 10 s, again after; in its next wording", () => {
    const coach = new Coach(EXERCISE, WORDS);
    const steps: [number, boolean][] = [
      [1000, false],
      [3000, true],
      [3100, true],
      [5000, false],
      [8000, true],
      [9000, false],
      [14_000, true],
    ];
    const out = steps.map(([t, moving]) => coach.moved(t, moving));
    expect(out.map((s) => (s === null ? "-" : `${s.words} ${s.kind} ${String(s.times)}`))).toEqual(["-", "Keep the phone still. moved 0", "-", "-", "-", "-", "Keep the phone still. moved 1"]);
  });

  it("it is no line that only encourages: said at once, even right after another line", () => {
    const coach = new Coach(EXERCISE, WORDS);
    expect(coach.seen(1000, true)?.words).toBe("The camera can't see you.");
    expect(coach.moved(1100, true)?.words).toBe("Keep the phone still.");
  });
});

// 54a, Kd 2026-12-01: a wait said aloud, so that nobody takes it for a fault. Each once while it lasts, never again within
// 10 s, in its next wording when it comes back; and neither is a line that only encourages, so it is never left out for
// coming right after another line.
describe("the camera waiting for the person: to hold still, or in their place", () => {
  const steps: [number, boolean][] = [
    [1000, false],
    [3000, true],
    [3100, true],
    [5000, false],
    [8000, true],
    [9000, false],
    [14_000, true],
    [14_100, true],
  ];
  it.each([
    ["settling", "Hold still so the camera can find you.", "hold still"],
    ["waiting", "Stand still where you started.", "waiting"],
    ["facing", "Turn to face the phone.", "face the phone"],
  ] as const)("%s: said once while it lasts, not again within 10 s, again after", (method, words, kind) => {
    const coach = new Coach(EXERCISE, WORDS);
    const out = steps.map(([t, on]) => coach[method](t, on));
    expect(out.map((s) => (s === null ? "-" : `${s.words} ${s.kind} ${String(s.times)}`))).toEqual(["-", `${words} ${kind} 0`, "-", "-", "-", "-", `${words} ${kind} 1`, "-"]);
  });

  it("each keeps its own time: a wait in the place right after a wait to hold still is said, and the person lost after both", () => {
    const coach = new Coach(EXERCISE, WORDS);
    expect(coach.settling(1000, true)?.words).toBe("Hold still so the camera can find you.");
    expect(coach.waiting(1100, true)?.words).toBe("Stand still where you started.");
    expect(coach.facing(1150, true)?.words).toBe("Turn to face the phone.");
    expect(coach.seen(1200, true)?.words).toBe("The camera can't see you.");
  });
});

describe("a hold", () => {
  const frame = (t: number, holding: boolean, heldMs: number, unseen = false): HoldFrame => ({ t, holding, heldMs, unseen, reason: unseen ? "Keep your whole body in view." : null, hold: null });
  it("its reason once the position has been unread 2 s, and again only after it was held again; \"Halfway.\" at half its time, after the quiet", () => {
    const coach = new Coach(null, WORDS);
    const steps = [
      frame(0, true, 0),
      frame(1000, false, 1000, true),
      frame(2900, false, 1000, true),
      frame(3000, false, 1000, true),
      frame(4000, false, 1000, true),
      frame(5000, true, 1100),
      frame(6000, false, 2000, true),
      frame(8000, false, 2000, true),
      // Half of 30 s held 0.5 s after the reason: within the quiet, so it waits, and is said at the next frame past it.
      frame(8500, true, 15_000),
      frame(9500, true, 16_000),
      frame(10_500, true, 17_000),
    ];
    expect(steps.map((f) => coach.hold(f, 30)?.words ?? "-")).toEqual(["-", "-", "-", "Keep your whole body in view.", "-", "-", "-", "Keep your whole body in view.", "-", "Halfway.", "-"]);
  });

  /** A hold of `seconds`, a frame every half second: when each line was said, in seconds held. */
  const held = (seconds: number, target: number | null): [number, string][] => {
    const coach = new Coach(null, WORDS);
    return Array.from({ length: seconds * 2 }, (_, i) => i * 500).flatMap((t): [number, string][] => {
      const s = coach.hold(frame(t, true, t), target);
      return s === null ? [] : [[t / 1000, s.words]];
    });
  };
  it.each([
    [20, [[10, "Halfway."]]],
    [30, [[15, "Halfway."]]],
    [60, [[15, HOLDING], [30, "Halfway."], [45, HOLDING]]],
    [90, [[15, HOLDING], [30, HOLDING], [45, "Halfway."], [60, HOLDING], [75, HOLDING]]],
    // Not within 5 s of "Halfway." to come, nor of the end.
    [36, [[18, "Halfway."]]],
    [15, []],
  ] as const)("a hold of %i s: \"Keep holding.\" after 15 quiet seconds (53j)", (seconds, said) => {
    expect(held(seconds, seconds)).toEqual(said);
  });

  it("\"Keep holding.\" with no target every 15 s, and never while the position is not held", () => {
    expect(held(40, null)).toEqual([[15, HOLDING], [30, HOLDING]]);
    const coach = new Coach(null, WORDS);
    coach.hold(frame(0, true, 0), 60);
    expect([16_000, 20_000].map((t) => coach.hold(frame(t, false, 3000), 60))).toEqual([null, null]);
    expect(coach.hold(frame(21_000, true, 3000), 60)?.words).toBe(HOLDING);
  });

  it("no \"Halfway.\" for a hold under 20 s", () => {
    const coach = new Coach(null, WORDS);
    expect([frame(0, true, 0), frame(5000, true, 5000), frame(9000, true, 9000)].map((f) => coach.hold(f, 10)?.words ?? "-")).toEqual(["-", "-", "-"]);
  });
});

describe("a camera file's corrections", () => {
  it("a correction and the words of a rep its mistake refuses are one phrase", () => {
    const other = { ...EXERCISE, mistakes: EXERCISE.mistakes.map((m) => (m.id === "lean_forward" && m.camera === "checked" ? { ...m, coach: { words: "Lift your chest." } } : m)) };
    expect(() => parseExercise(other, SQUAT)).toThrow(/one phrase for one thing/);
  });

  it("every mistake the camera checks says its correction or why it is silent, never neither", () => {
    const none = { ...EXERCISE, mistakes: EXERCISE.mistakes.map((m) => (m.camera === "checked" ? { ...m, coach: undefined } : m)) };
    expect(() => parseExercise(none, SQUAT)).toThrow();
  });
});

describe("the voice file holds every line the coach says", () => {
  it("its own lines are found by their first wording", () => {
    expect(Object.values(WORDS).sort()).toEqual([
      "Better.",
      "Good form. Keep it up.",
      "Halfway.",
      "Hold still so the camera can find you.",
      "Keep going.",
      "Keep holding.",
      "Keep pushing. Stay strong.",
      "Keep the phone still.",
      "Last one.",
      "Set complete.",
      "Set complete. Great form.",
      "Stand still where you started.",
      "That one counts.",
      "The camera can't see you.",
      "Turn to face the phone.",
      "Two more.",
    ]);
  });

  it("a voice file without one of them is refused", () => {
    const voice = voiceSchema.parse(JSON.parse(readFileSync(VOICE_FILE, "utf8")));
    expect(() => coachWords({ ...voice, lines: voice.lines.filter((l) => l.when !== "better") })).toThrow(/better/);
  });
});

// A type-only check that `Say` stays what the app reads.
const said: Say = { words: "Halfway.", kind: "count", times: 0, t: 0 };
void said;
