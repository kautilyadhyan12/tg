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
import { SHOWN_MOST, SPOKEN_MOST, exerciseCameraSchema, mistakeMark, movementRuleSchema, voiceLineSchema, type ExerciseCamera } from "@app/shared/movement";
import { Coach, FACING_HIDES_HEELS, MovementMatcher, coachWords, parseMovement } from "../src/index.js";
import { runOf } from "../scripts/measureCheck.js";
import { FOOT_LEAST, LEAD_IN, MEASURING_FOOT, alsoOf, fit, proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { editPeople } from "./helpers/body.js";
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

/** How many of a video's frames the calf raise reads as its person facing the phone too squarely to read their heels
 *  (`MatchFrame.heelsHidden`), and its count, as filmed. */
const heelsHiddenIn = (label: string, movement = CALF): { hidden: number; frames: number } => {
  const { steady, measured } = runOf(videoOf(label).video);
  const m = new MovementMatcher(movement);
  let hidden = 0;
  steady.forEach((b, i) => {
    const me = measured[i];
    if (me !== undefined && m.next(b, me).heelsHidden) hidden++;
  });
  return { hidden, frames: steady.length };
};

describe("facing the phone squarely, the heels are hidden behind the feet: not read, never told to rise higher (54h's review, H3)", () => {
  it("the dumbbell calf raise filmed straight from the front counts 0 of 2, is told nothing, and the camera asks her to turn a little", () => {
    const front = videoOf("fresh_calf_raise_dumbbell_2");
    expect(front.entry.under?.["calf-raise"]?.open).toContain("turn a little to one side");
    const run = runMovement(CALF, front.video, DUMBBELL);
    expect([run.count, run.reps.flatMap((r) => (r.reason === null ? [] : [r.reason])), saidOf(run.reps, speaking(DUMBBELL, CALF))]).toEqual([0, [], []]);
    expect(heelsHiddenIn("fresh_calf_raise_dumbbell_2").hidden).toBeGreaterThan(30);
  });

  it("the references, a little turned, side on and from behind, are never told to turn, and count every calf raise", () => {
    expect(FACING_HIDES_HEELS).toBe(30);
    for (const [label, file, reps] of [
      ["fresh_calf_raise_dumbbell_1", DUMBBELL, 4],
      ["calf_raise", PLAIN, 3],
      ["calf_raise_smith_2 0-11.5 s", SMITH, 2],
      ["calf_raise_smith_3", SMITH, 2],
    ] as const) {
      expect([label, heelsHiddenIn(label).hidden, runMovement(CALF, videoOf(label).video, file).count]).toEqual([label, 0, reps]);
    }
  });

  it("turning to face the phone in the middle of a calf raise: that one is not counted and nothing is said of it; the camera then asks her to turn a little (the re-check, Low 1)", () => {
    const v = videoOf("fresh_calf_raise_dumbbell_1").video;
    const second = runMovement(CALF, v, DUMBBELL).reps.filter((r) => r.verdict === "counted")[1];
    expect(second).toBeDefined();
    // From 0.15 s into her second calf raise, her 3D points turned 44 degrees about "down" (straight down her picture): she
    // faces the phone from then on (measured: -1 to 1 degrees).
    const from = (second?.start ?? 0) - LEAD_IN + 150;
    const a = (44 * Math.PI) / 180;
    const frames = editPeople(v.frames, (p, f) =>
      f.t >= from && p.world !== null ? { ...p, world: p.world.map(([x, y, z]) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)]) } : p,
    );
    const run = runMovement(CALF, { ...v, frames }, DUMBBELL);
    expect([run.count, run.reps.flatMap((r) => (r.reason === null ? [] : [r.reason])), saidOf(run.reps, speaking(DUMBBELL, CALF))]).toEqual([1, [], []]);
    const { steady, measured } = runOf({ ...v, frames });
    const m = new MovementMatcher(CALF);
    const hidden = steady.filter((b, i) => {
      const me = measured[i];
      return me !== undefined && m.next(b, me).heelsHidden;
    }).length;
    expect(hidden).toBeGreaterThan(30);
  });

  it("only a movement driven by the heels is held so: the squat, facing the phone, is never told to turn", () => {
    expect(heelsHiddenIn("squat_reference", readMovement("squat"))).toMatchObject({ hidden: 0 });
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

describe("a man's own squats from a phone on the floor, facing it, played twice as slowly (54h's review)", () => {
  // The case "a standing needs the hips still" was written for (matcher.ts `stillStanding`): standing up slowly his heels
  // are still while his hips rise. In the proof part alone until the review; here too, so that every push plays it. Facing
  // the phone his heels are not read (`FACING_HIDES_HEELS`), so the hips' stillness no longer decides it: measured with
  // that rule taken out, still 0.
  it("0 calf raises, nothing said", () => {
    const rows = replayTable(CALF, [videoOf("floor_phone_test 22.3-31.4 s")], REPLAYS.filter((r) => r.name === "twice as slow"), SMITH);
    expect(rows.map((r) => [r.replay.name, r.count, saidOf(r.reps, speaking(SMITH, CALF)).length])).toEqual([["twice as slow", 0, 0]]);
  });
});

describe("how far the heels must rise: never under FOOT_LEAST", () => {
  it("set from the seven people a quarter of the way back from the shallowest calf raise, rounded the forgiving way: 0.05, which FOOT_LEAST holds as its floor", () => {
    const setting = VIDEOS.filter((v) => v.entry.movement === "calf-raise" && v.video.sets);
    const depth = fit(CALF, setting, alsoOf(CALF, VIDEOS), VIDEOS).find((f) => f.rule === "depth");
    // With the dumbbell calf raise filmed straight from the front read (its hidden heels 0.042 to 0.048), the line came to
    // 0.03, within the 0.022 of a leg a heel rests above where it first stood: so FOOT_LEAST. Since its heels are not read
    // facing the phone (FACING_HIDES_HEELS, 54h's review), the people's shallowest gives 0.055, rounded to the floor.
    expect(depth?.from).toBeGreaterThanOrEqual(FOOT_LEAST);
    expect(depth?.from).toBeLessThan(FOOT_LEAST + 0.01);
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
    expect([longest > 80, longest <= SPOKEN_MOST, SPOKEN_MOST]).toEqual([true, true, 120]);
    const withCue = (words: string) => exerciseCameraSchema.safeParse({ ...SMITH, cue: { words, source: "x" } }).success;
    expect([withCue(`${"A".repeat(SPOKEN_MOST - 1)}.`), withCue(`${"A".repeat(SPOKEN_MOST)}.`)]).toEqual([true, false]);
    const depth = CALF.rules.find((r) => r.name === "depth");
    const shortSaying = (short: string) => movementRuleSchema.safeParse({ ...depth, short }).success;
    expect([shortSaying(`${"A".repeat(79)}.`), shortSaying(`${"A".repeat(80)}.`)]).toEqual([true, false]);
  });

  it("a voice line the screen may show stays within SHOWN_MOST; only a how-to's (how_...), and \"no reps\", which the screen says shorter (53l), run to SPOKEN_MOST (54h's review, L2)", () => {
    const line = (id: string, words: string) => voiceLineSchema.safeParse({ id, when: "rule", wordings: [words] }).success;
    const long = `${"A".repeat(SHOWN_MOST)}.`;
    expect([SHOWN_MOST, line("rise_higher", `${"A".repeat(SHOWN_MOST - 1)}.`), line("rise_higher", long), line("how_calf_raise", long)]).toEqual([80, true, false, true]);
    expect(readVoice().lines.filter((l) => !l.id.startsWith("how_") && l.when !== "no reps" && l.wordings.some((w) => w.length > SHOWN_MOST))).toEqual([]);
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
    ["smith_machine_standing_calf_raise", SMITH, "176b791a3b56fa7c828977f60b1e926d654c3252962c5ce08ae6554bc523b9a7"],
    ["calf_raise", PLAIN, "bd37fda439bc1b78f7264624c0fc5a9f21f4d2fd21957a72e4e28d033c762fb9"],
    ["standing_dumbbell_calf_raise", DUMBBELL, "451312d1d33a73d868127c85bc820e9bc530da39826c19a4a4e88efb255fc5f4"],
  ] as const)("%s, on the calf raise: its file and its movement's are what version 1 was made from", (id, file, pin) => {
    expect([file.version, made(id)]).toEqual([1, pin]);
  });
});
