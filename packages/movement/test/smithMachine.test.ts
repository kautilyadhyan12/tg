// Kd's Smith machine squat and hip thrust (ROADMAP 54f; spec Part 2 §12.3 to §12.5), each a camera file of its research
// file's every mistake, checked by the camera or marked with why (Kd's folder, smith machines/). The squat sits on the
// squat's movement; the hip thrust on its own, counted since 54f by the angle at both hips, which the picture gives from the
// front, where the hips' height is not given. Each reference video, the clip members are shown, sets where the phone stands
// and must be exact there (Kd, 2026-12-03): the squat's half turned, the hip thrust's facing the phone. smithMachineProof.test.ts
// plays each under every replay that must hold and on the phone's own reading. The worst thing: a person doing one properly
// miscounted, or told to change their form, or another movement counted as one of them.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mistakeMark, type ExerciseCamera } from "@app/shared/movement";
import { Coach, MATCH_LIMITS, checkedOf, coachWords } from "../src/index.js";
import { exercisesOf } from "../scripts/formCheck.js";
import { proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { readVoice } from "../scripts/voiceLines.js";

const SQUAT = readMovement("squat");
const HIP_THRUST = readMovement("hip-thrust");
const VIDEOS = proofVideos();
const SQUAT_FILE = readExercise("smith_machine_squat", SQUAT);
const HIP_THRUST_FILE = readExercise("smith_machine_hip_thrust", HIP_THRUST);

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};

describe("the worst thing: a proper rep of each is never miscounted, nor told to change its form", () => {
  // The squat's own Smith machine videos counted by eye (every other squat video runs the squat's checks, the very ones this
  // file makes, in movementFormProof.test.ts); the hip thrust's every judged video, three people, the reference among them.
  it.each([
    ["smith_machine_squat", SQUAT, SQUAT_FILE, [["smith_squat_3", 3], ["smith_squat_4", 2], ["fresh_squat_smith", 0]]],
    ["smith_machine_hip_thrust", HIP_THRUST, HIP_THRUST_FILE, [["hip_thrust_smith_1 0-8.2 s", 2], ["hip_thrust_dumbbell", 3], ["hip_thrust_barbell", 3]]],
  ] as const)("%s: each of its videos counts every rep counted by eye, no mistake is marked, and the coach says nothing", (_id, movement, file, videos) => {
    for (const [label, reps] of videos) {
      const v = videoOf(label);
      expect(v.entry.reps).toBe(reps);
      const run = runMovement(movement, v.video, file);
      const made = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake));
      // Every check spoken, a silent one in its refusal's words: the coach's worst case.
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      expect([label, run.count, made, said]).toEqual([label, reps, [], []]);
      // And the whole coach, the set's own target: the count, praise for form it saw done right, a push when a rep slows.
      const coach = new Coach(speaking(file, movement), coachWords(readVoice()));
      let count = 0;
      const kinds = run.reps.flatMap((r) => {
        if (r.verdict === "counted") count += 1;
        const say = coach.rep(r, count, reps);
        return say === null ? [] : [say.kind];
      });
      expect([label, kinds.filter((k) => k !== "count" && k !== "good form" && k !== "keep pushing")]).toEqual([label, []]);
    }
  });

  // Every other movement's videos under the hip thrust, the squats' and a man standing up from a chair among them, are
  // movementFloorWork.test.ts's (each 0, nothing said, with every person left out too).
  it.each([
    ["the Smith machine squats", ["smith_squat_2", "smith_squat_3", "smith_squat_4"], ["squat-jump", "squat-jack", "lunge", "sit-up", "hip-thrust", "front-raise", "overhead-press"]],
    ["the hip thrusts", ["hip_thrust_smith_1 0-8.2 s", "hip_thrust_dumbbell", "hip_thrust_barbell", "hip_thrust_smith_2"], ["squat", "squat-jump", "squat-jack", "lunge", "sit-up", "front-raise", "overhead-press"]],
  ] as const)("%s count under their own movement alone: 0, and nothing said, under every other", (_what, labels, others) => {
    for (const name of others) {
      const movement = readMovement(name);
      for (const label of labels) {
        const run = runMovement(movement, videoOf(label).video);
        expect([name, label, run.count, run.reps.filter((r) => r.reason !== null).map((r) => r.reason)]).toEqual([name, label, 0, []]);
      }
    }
  });
});

describe("the hip thrust is counted by its hips opening (54f), which the picture gives from every side", () => {
  /** The longest stretch, ms, in which the picture gives no reading of the measure, after its first. */
  const longestBreak = (label: string, name: "hips height" | "both hips"): number => {
    const { measured } = runOf(videoOf(label).video);
    let longest = 0;
    let last: number | null = null;
    for (const m of measured) {
      if ((m.readings.get(name)?.flat ?? null) === null) continue;
      if (last !== null) longest = Math.max(longest, m.t - last);
      last = m.t;
    }
    return longest;
  };

  it("its drive is the angle at both hips, opening", () => {
    expect(HIP_THRUST.drive).toEqual({ measure: "both hips", toward: "higher" });
  });

  it("facing the phone, as the reference video is filmed, the hips' height is not given for as long as the camera waits for a person gone; their angle always is", () => {
    // Played half as fast again (a held replay, "slower"), a break that long outlasts the wait, and the thrust after it was
    // lost: the open case written on the video until 54f.
    expect(MATCH_LIMITS.lost).toBe(500);
    expect(longestBreak("hip_thrust_smith_1 0-8.2 s", "hips height")).toBeGreaterThanOrEqual(450);
    expect(longestBreak("hip_thrust_smith_1 0-8.2 s", "both hips")).toBeLessThanOrEqual(100);
    // From in front and above, the barbell man's at the top of each thrust: reported until 54f, judged since.
    expect(longestBreak("hip_thrust_barbell", "hips height")).toBeGreaterThan(1000);
    expect(longestBreak("hip_thrust_barbell", "both hips")).toBeLessThanOrEqual(34);
  });

  it("\"back on the bench\" is set from its standard, never from the people: from the front a level trunk reads 56 to 59 on the picture, side on 92", () => {
    const rule = HIP_THRUST.rules.find((r) => r.name === "back on the bench");
    expect([rule?.atLeast, rule?.standard?.at, rule?.standard?.room]).toEqual([49, 49, "none"]);
  });
});

describe("what each one checks, and why the rest is not checked", () => {
  it("the Smith machine squat sits on the squat's movement and checks what the squat checks, to the squat's lines (squatFamily.test.ts holds them the same)", () => {
    expect(exercisesOf(SQUAT).map((f) => f.id)).toContain("smith_machine_squat");
    expect(checkedOf(SQUAT_FILE).map((m) => [m.id, m.view])).toEqual([
      ["knees_cave_in", "front"],
      ["lean_forward", "side"],
    ]);
  });

  it("from its reference video, half turned, neither is read: the camera counts, and says nothing of either (the knees' width is not on the picture there, nor is the body side on)", () => {
    const run = runMovement(SQUAT, videoOf("smith_squat_3").video, SQUAT_FILE);
    expect(run.reps.map((r) => r.form.map((f) => `${f.mistake} ${f.status}`))).toEqual(Array.from({ length: 3 }, () => ["knees_cave_in unseen", "lean_forward unseen"]));
  });

  it("the Smith machine hip thrust checks nothing yet: the camera counts it only (§12.3's second level), and a thrust short of the top is not counted", () => {
    expect(exercisesOf(HIP_THRUST).map((f) => f.id)).toEqual(["barbell_hip_thrust", "dumbbell_hip_thrust", "smith_machine_hip_thrust"]);
    expect(checkedOf(HIP_THRUST_FILE)).toEqual([]);
    const lockout = HIP_THRUST_FILE.mistakes.find((m) => m.id === "lockout_short");
    expect(lockout !== undefined && "rule" in lockout ? lockout.rule : null).toBe("hips open");
    expect(HIP_THRUST.rules.find((r) => r.name === "hips open")?.short).toBe("Push your hips higher to count.");
  });
});

// Each research file's own list, as Kd's PDF writes it (read with pdftotext, 2026-12-03), against the id the camera file
// keeps it under: one mistake has one id and one name in every exercise (squatFamily.test.ts). The squat's "Leaning forward or
// letting your hips rise first" is two of the squat's own: the lean is checked, the hips rising first is not.
describe("every mistake of each research file is in its camera file, each marked", () => {
  it.each([
    [
      "smith_machine_squat",
      SQUAT_FILE,
      [
        ["Feet directly under the bar", "feet_under_bar", "not checked"],
        ["Feet too far in front of the bar", "feet_too_far", "not checked"],
        ["Not using or setting the safety stops", "safety_stops", "cannot see"],
        ["Not rotating the hooks to unlock or re-lock the bar", "hooks_not_turned", "cannot see"],
        ["Heels lifting off the floor", "heels_lift", "cannot see"],
        ["Knees caving inward", "knees_cave_in", "checked"],
        ["Rounding the lower back at the bottom", "back_rounds", "cannot see"],
        ["Leaning forward or letting your hips rise first", "lean_forward", "checked"],
        ["Leaning forward or letting your hips rise first", "hips_rise_first", "not checked"],
        ["Going too deep without control", "deep_uncontrolled", "cannot see"],
        ["Not going deep enough", "quarter_reps", "counting"],
        ["Bouncing out of the bottom", "bounce", "cannot see"],
        ["Bar on the neck instead of the upper traps", "bar_on_neck", "cannot see"],
        ["Weights too heavy", "too_heavy", "cannot see"],
        ["Locking the knees hard at the top", "knees_lock", "cannot see"],
        ["Holding your breath for too long", "breath_held", "cannot see"],
        ["Relying on the fixed track to balance", "leans_on_track", "cannot see"],
      ],
    ],
    [
      "smith_machine_hip_thrust",
      HIP_THRUST_FILE,
      [
        ["Arching the lower back at the top", "back_arch", "cannot see"],
        ["Feet too close to the hips", "feet_close", "not checked"],
        ["Feet too far away", "feet_far", "not checked"],
        ["Looking up and cranking the neck", "neck_crank", "not checked"],
        ["No pad on the bar", "no_pad", "cannot see"],
        ["Heels lifting or pushing through the toes", "heels_lift", "cannot see"],
        ["Knees caving inward", "knees_cave_in", "not checked"],
        ["Bench too high or too low", "bench_height", "cannot see"],
        ["Cutting the lockout short", "lockout_short", "counting"],
        ["Bouncing or using momentum", "momentum", "not checked"],
        ["Loading too heavy", "too_heavy", "cannot see"],
        ["Forgetting to rack the bar", "rack_forgotten", "cannot see"],
      ],
    ],
  ] as const)("%s", (_id, file: ExerciseCamera, table) => {
    expect(file.mistakes.map((m) => [m.id, m.camera]).sort()).toEqual(table.map(([, id, camera]) => [id, camera]).sort());
    // Each one's source quotes its research file's own words for it.
    for (const [title, id] of table) expect([id, file.mistakes.find((m) => m.id === id)?.source.includes(title)]).toEqual([id, true]);
    // The two marks a member sees beside each (Kd, 2026-11-23).
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").length).toBe(table.filter(([, , c]) => c === "checked" || c === "counting").length);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its
// merge on, any change to it or its movement raises its version here.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["smith_machine_squat", "squat", 3, "10530176501ae197a10fa7cd109b18a145e7a884be42ffdd514b2d17bee68455"],
    ["smith_machine_hip_thrust", "hip-thrust", 2, "9c750052abdd77329910971a593cae806eb6e990bf0447da63d1b69d85db42d9"],
  ] as const)("%s, on the %s: its file and its movement's are what version %i was made from: change either and raise it here", (id, movement, version, sha) => {
    const made = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    const file: ExerciseCamera = id === "smith_machine_squat" ? SQUAT_FILE : HIP_THRUST_FILE;
    expect([file.version, made]).toEqual([version, sha]);
  });
});
