// Kd's calf raises (ROADMAP 54h; spec Part 2 §12.3 to §12.5, §12.8 "The families": the calf raise, new). Its own movement
// (movements/calf-raise.json): the heels lift over their own toes (the drive, `heels lift`) while the body is carried up the
// picture and over the toes, the knees straight, the trunk upright, the hips no higher than a calf raise lifts them and the
// stance held. Three exercises on it, each a camera file of its research file's mistakes: the Smith machine standing calf
// raise, the calf raise and the standing dumbbell calf raise, each with its reference video, the clip members are shown
// (Kd, 2026-12-03 and 2026-12-04): Smith-Machine Standing Calf Raise2 from behind, calf raise1 side on, Standing Dumbbell
// Calf Raise1 from the front and a little turned. calfRaiseProof.test.ts plays them under every replay that must hold and
// on the phone's own reading. The worst thing: a proper calf raise miscounted or told to rise higher, or a person standing,
// squatting, jumping, pressing or turning round counted as one.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SPOKEN_MOST, exerciseCameraSchema, mistakeMark, movementRuleSchema, type ExerciseCamera } from "@app/shared";
import { Coach, coachWords, parseMovement } from "../src/index.js";
import { FOOT_LEAST, MEASURING_FOOT, alsoOf, fit, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { readVoice } from "../scripts/voiceLines.js";

const CALF = readMovement("calf-raise");
const VIDEOS = proofVideos();
const SMITH = readExercise("smith_machine_standing_calf_raise", CALF);
const PLAIN = readExercise("calf_raise", CALF);
const DUMBBELL = readExercise("standing_dumbbell_calf_raise", CALF);

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};

/** The calf raises judged by eye, each under its own exercise's file: the three references first. */
const JUDGED: readonly (readonly [string, number, ExerciseCamera])[] = [
  ["calf_raise_smith_2 0-11.5 s", 2, SMITH],
  ["calf_raise", 3, PLAIN],
  ["fresh_calf_raise_dumbbell_1", 4, DUMBBELL],
  ["calf_raise_smith_1 0-8.7 s", 2, SMITH],
  ["calf_raise_smith_3", 2, SMITH],
  ["fresh_calf_raise_2 0-10.8 s", 2, PLAIN],
];

describe("the worst thing: a proper calf raise is never miscounted, nor told anything but its count", () => {
  it.each(JUDGED)("%s: %i calf raises counted by eye, no reason given, and the coach says only the count", (label, reps, file) => {
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const run = runMovement(CALF, v.video, file);
    expect([label, run.count, run.reps.flatMap((r) => (r.reason === null ? [] : [r.reason])), saidOf(run.reps, speaking(file, CALF))]).toEqual([label, reps, [], []]);
    // And the whole coach, the set's own target: the count alone, since none of the three checks a mistake yet (no praise).
    const coach = new Coach(speaking(file, CALF), coachWords(readVoice()));
    let count = 0;
    const kinds = run.reps.flatMap((r) => {
      if (r.verdict === "counted") count += 1;
      const say = coach.rep(r, count, reps);
      return say === null ? [] : [say.kind];
    });
    expect([label, kinds.filter((k) => k !== "count")]).toEqual([label, []]);
  });

  // The movements nearest a calf raise, each of which once counted under a draft of it (2026-12-04): a squat finished
  // standing up (the foot points settle anew), a press rising onto the toes, a kettlebell snatch's top, a person turning
  // round on the balls of the feet, a step-up, squat jumps, a Romanian deadlift and the support hold. Every other movement
  // of Kd's folders, under every set of numbers made with one person left out, is movementKinds.test.ts's.
  it.each([
    ["squat_reference", "the squat's reference, side on"],
    ["prisoner_squat_1", "a prisoner squat, facing the phone"],
    ["floor_phone_test 22.3-31.4 s", "a man's own squats from a phone on the floor, facing it"],
    ["fresh_overhead_press_barbell", "a barbell press, the heels rising as the bar goes up"],
    ["fresh_snatch_kettlebell", "a kettlebell snatch, up on the toes at its top"],
    ["usual_v03", "a man turning round on the spot, the phone on the floor"],
    ["usual_v12", "a man turning round on the spot, the phone raised"],
    ["fresh_step_up_dumbbell_1", "dumbbell step-ups"],
    ["squat_jump_3 0.69-8.6 s", "squat jumps"],
    ["fresh_romanian_deadlift_dumbbell_1", "a dumbbell Romanian deadlift"],
    ["support_hold_bars", "a support hold on the bars"],
  ])("%s (%s) counts 0 as a calf raise, and is told nothing", (label) => {
    const run = runMovement(CALF, videoOf(label).video, SMITH);
    expect([label, run.count, run.reps.flatMap((r) => (r.reason === null ? [] : [r.reason])), saidOf(run.reps, speaking(SMITH, CALF))]).toEqual([label, 0, [], []]);
  });
});

describe("the one case written down: the dumbbell calf raise filmed straight from the front", () => {
  it("its heels, hidden behind its feet, read under the line: it counts 0 of 2, while the dumbbell reference, a little turned, counts all 4", () => {
    const front = videoOf("fresh_calf_raise_dumbbell_2");
    expect(front.entry.under?.["calf-raise"]?.open).toContain("straight from the front");
    expect(runMovement(CALF, front.video, DUMBBELL).count).toBe(0);
    expect(runMovement(CALF, videoOf("fresh_calf_raise_dumbbell_1").video, DUMBBELL).count).toBe(4);
  });
});

describe("a calf raise is told by its drive alone: standing tall holds from its bottom to its top", () => {
  it("its file says so", () => {
    expect(CALF.startPosition).toBe("held all through the rep");
    expect([CALF.drive.measure, CALF.drive.toward]).toEqual(["heels lift", "higher"]);
  });

  it("without it, standing tall at the top of each calf raise would end the rep there and the way back down begin another: the Smith machine's reference counts 4 of its 2", () => {
    const json: unknown = JSON.parse(readFileSync(join(import.meta.dirname, "../movements/calf-raise.json"), "utf8"));
    if (typeof json !== "object" || json === null) throw new Error("not a movement");
    const plain = parseMovement(Object.fromEntries(Object.entries(json).filter(([k]) => k !== "startPosition")));
    for (const label of ["calf_raise_smith_2 0-11.5 s", "calf_raise_smith_3"]) {
      const v = videoOf(label);
      expect([label, runMovement(CALF, v.video, SMITH).count, runMovement(plain, v.video, SMITH).count]).toEqual([label, 2, 4]);
    }
  });
});

describe("how far the heels must rise: never under FOOT_LEAST", () => {
  it("set from the seven people a quarter of the way back from the shallowest calf raise, the line would sit at the heel's own resting wander; it is held at FOOT_LEAST", () => {
    const setting = VIDEOS.filter((v) => v.entry.movement === "calf-raise" && v.video.sets);
    const depth = fit(CALF, setting, alsoOf(CALF, VIDEOS), VIDEOS).find((f) => f.rule === "depth");
    expect(depth?.from).toBeLessThan(FOOT_LEAST);
    expect(depth?.bound).toBe(FOOT_LEAST);
    expect(CALF.rules.find((r) => r.name === "depth")?.atLeast).toBe(FOOT_LEAST);
    // A rep starts at half the line, above the 0.022 of a leg the heel rests above where it first stood; the reps the
    // numbers are set from are found from the measuring step's half.
    expect([FOOT_LEAST, MEASURING_FOOT]).toEqual([0.05, 0.04]);
  });
});

describe("its words and voice", () => {
  it("a calf raise short of the line says \"Rise higher onto your toes to count.\", whose line has both its wordings recorded", () => {
    expect(CALF.rules.find((r) => r.name === "depth")?.short).toBe("Rise higher onto your toes to count.");
    expect(readVoice().lines.find((l) => l.id === "rise_higher")?.wordings).toEqual(["Rise higher onto your toes to count.", "Lift your heels a little higher to count."]);
  });

  it("a how-to, spoken and never shown, may run to SPOKEN_MOST characters; a sentence the screen shows stays within 80", () => {
    const longest = Math.max(...[SMITH, PLAIN, DUMBBELL].map((f) => f.cue?.words.length ?? 0));
    expect([longest > 80, longest <= SPOKEN_MOST, SPOKEN_MOST]).toEqual([true, true, 110]);
    const withCue = (words: string) => exerciseCameraSchema.safeParse({ ...SMITH, cue: { words, source: "x" } }).success;
    expect([withCue(`${"A".repeat(SPOKEN_MOST - 1)}.`), withCue(`${"A".repeat(SPOKEN_MOST)}.`)]).toEqual([true, false]);
    const depth = CALF.rules.find((r) => r.name === "depth");
    const shortSaying = (short: string) => movementRuleSchema.safeParse({ ...depth, short }).success;
    expect([shortSaying(`${"A".repeat(79)}.`), shortSaying(`${"A".repeat(80)}.`)]).toEqual([true, false]);
  });

  it.each([
    ["how_smith_calf_raise", SMITH],
    ["how_calf_raise", PLAIN],
    ["how_dumbbell_calf_raise", DUMBBELL],
  ] as const)("%s is the voice's own line, which its camera file says", (id, file) => {
    expect(readVoice().lines.find((l) => l.id === id)?.wordings).toEqual([file.cue?.words]);
  });
});

// Each research file's own list, as Kd's PDF writes it (read with pdftotext, 2026-12-04), against the id the camera file
// keeps it under and its mark. None is checked by the camera yet: short reps are the count's own rule and a bent knee
// another movement's, so the camera counts the three and coaches none.
describe("every mistake of the three research files is in its camera file, each marked", () => {
  it.each([
    [
      "smith_machine_standing_calf_raise",
      SMITH,
      [
        ["Bouncing out of the bottom", "bounce", "not checked"],
        ["Short range of motion", "short_range", "counting"],
        ["Bending the knees on each rep", "knees_bend", "counting"],
        ["Locking the knees hard", "knees_lock", "cannot see"],
        ["Rolling the ankles outward or inward", "ankles_roll", "cannot see"],
        ["Leaning forward or backward", "lean", "not checked"],
        ["Bar on the neck", "bar_on_neck", "cannot see"],
        ["Step too high or unstable", "step_unstable", "cannot see"],
        ["Loading too heavy", "too_heavy", "cannot see"],
        ["Rushing the reps", "rushing", "not checked"],
        ["Holding your breath", "breath_held", "cannot see"],
        ["Forgetting to rack the bar", "rack_forgotten", "cannot see"],
      ],
    ],
    [
      "calf_raise",
      PLAIN,
      [
        ["Short range of motion", "short_range", "counting"],
        ["Bouncing", "bounce", "not checked"],
        ["Going too heavy", "too_heavy", "cannot see"],
        ["Bending the knees or swinging the hips", "knees_bend", "counting"],
        ["Rolling the ankles outward or inward", "ankles_roll", "cannot see"],
        ["Rushing", "rushing", "not checked"],
      ],
    ],
    [
      "standing_dumbbell_calf_raise",
      DUMBBELL,
      [
        ["Short range of motion", "short_range", "counting"],
        ["Bouncing", "bounce", "not checked"],
        ["Bending the knees or swinging the hips", "knees_bend", "counting"],
        ["Rolling the ankles outward or inward", "ankles_roll", "cannot see"],
        ["Leaning forward or back", "lean", "not checked"],
        ["Going too heavy", "too_heavy", "cannot see"],
        ["Rushing", "rushing", "not checked"],
      ],
    ],
  ] as const)("%s: each with its research file's words and the camera's mark", (_id, file, table) => {
    expect(file.mistakes.map((m) => [m.id, m.camera]).sort()).toEqual(table.map(([, id, camera]) => [id, camera]).sort());
    for (const [title, id] of table) expect([id, file.mistakes.find((m) => m.id === id)?.source.includes(title)]).toEqual([id, true]);
    // Counted by the camera: short reps (the count's line) and a bent knee (another movement), the two marks a member sees.
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id).sort()).toEqual(["knees_bend", "short_range"]);
    expect(file.mistakes.flatMap((m) => (m.camera === "counting" ? [m.rule] : [])).sort()).toEqual(["depth", "knees straight"]);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its
// merge on, any change to it or its movement raises its version here.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  const made = (id: string): string => createHash("sha256").update(text(`exercises/${id}.json`)).update(text("movements/calf-raise.json")).digest("hex");
  it.each([
    ["smith_machine_standing_calf_raise", SMITH, "8956a331b7edcee5766056dcc1cf1f033b293af1b0f568c8fe77714997f61f14"],
    ["calf_raise", PLAIN, "10223172cc13aa0f5cfda1b4658a655dc327ab2db2a336d18c606897961c3a38"],
    ["standing_dumbbell_calf_raise", DUMBBELL, "26be8122666221467b3be3ee1b14559911e3e51fa54edff69a0ef783517a625d"],
  ] as const)("%s, on the calf raise: its file and its movement's are what version 1 was made from", (id, file, pin) => {
    expect([file.version, made(id)]).toEqual([1, pin]);
  });
});
