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
  // saw no form at all (from where the phone stands, or an exercise it does not check), not even that.
  it.each([
    ["every mistake seen and fine: praise after 3 reps, then 5", { lean: "fine", knees: "fine" }, [3, 8]],
    ["every mistake unseen from where the phone stands: nothing", { lean: "unseen", knees: "unseen" }, []],
    ["one fine, one unseen: praise after 3 reps, then 5", { lean: "unseen", knees: "fine" }, [3, 8]],
    ["an exercise with no camera file: no form at all, nothing", {}, []],
  ] as const)("%s, twelve reps with no target", (_, form, praised) => {
    const said = talk(counted(12, form), null);
    expect(said.flatMap((s, i) => (s === "-" ? [] : [[i + 1, s]]))).toEqual(praised.map((n) => [n, GOOD]));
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
    expect(talk(counted(12, {}), null, null).filter((s) => s !== "-")).toEqual([]);
    expect(talk(counted(12, {}), null, JUMP_FILE).filter((s) => s !== "-")).toEqual([]);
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

  it("the count outranks keeping going, which outranks praise", () => {
    const reps = [timed(1000), timed(1000), timed(1000), timed(1600), timed(1600)];
    // A target of 6: "Two more." at the 4th, slow; "Last one." at the 5th.
    expect(talk(reps, 6)).toEqual(["-", "-", GOOD, "Two more.", "Last one."]);
    expect(talk([timed(1000), timed(1000), timed(1000), timed(1600)])).toEqual(["-", "-", GOOD, PUSH]);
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

describe("the exercise's how-to (54a)", () => {
  it("said once, in its camera file's words; an exercise with none says nothing", () => {
    const coach = new Coach(EXERCISE, WORDS);
    const first = coach.howTo(500);
    expect([first?.words, first?.kind, coach.howTo(900)]).toEqual([EXERCISE.cue?.words, "how to", null]);
    expect(EXERCISE.cue?.words).toBe("Feet shoulder-width apart. Push your hips back and keep your chest up.");
    expect(new Coach(null, WORDS).howTo(500)).toBeNull();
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
