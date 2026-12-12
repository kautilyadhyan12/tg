// Kd's weight-plate exercises on movements the camera already counts (ROADMAP 54c; spec Part 2 §12.3 to §12.5): the plate
// goblet squat on the squat's movement, the plate forward lunge on the lunge's, the weighted sit-up on the sit-up's, each a
// camera file of its research file's every mistake, checked by the camera or marked with why (Kd's folder, Weight plates/).
// Each exercise's reference video, the clip members are shown, is filmed side on, and the camera must be exact from there
// (Kd, 2026-12-02): weightPlatesProof.test.ts plays each under every replay and on the phone's own reading. The worst
// thing: a person doing one of them properly miscounted, or told to change their form.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mistakeMark, type ExerciseCamera } from "@app/shared/movement";
import { Coach, checkedOf, coachWords } from "../src/index.js";
import { exercisesOf } from "../scripts/formCheck.js";
import { proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { readVoice } from "../scripts/voiceLines.js";

const SQUAT = readMovement("squat");
const LUNGE = readMovement("lunge");
const SIT_UP = readMovement("sit-up");
const VIDEOS = proofVideos();
const PLATES = [
  { id: "weight_plate_goblet_squat", movement: SQUAT },
  { id: "weight_plate_forward_lunge", movement: LUNGE },
  { id: "weight_plate_sit_up", movement: SIT_UP },
] as const;
const FILES: Readonly<Record<string, ExerciseCamera>> = Object.fromEntries(PLATES.map((p) => [p.id, readExercise(p.id, p.movement)]));
const fileOf = (id: string): ExerciseCamera => {
  const f = FILES[id];
  if (f === undefined) throw new Error(`no camera file ${id}`);
  return f;
};

/** The videos each exercise is proven on as filmed, every one a good-form video counted by eye with no open case under its
 *  movement: the goblet squat's own three (every other squat video runs its checks, the squat's own, in
 *  movementFormProof.test.ts), and every lunge and sit-up, the plate's among them. */
const goodOf = (movement: string, only?: readonly string[]) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement);
    return e.movement === movement && e.reps !== null && e.open === undefined && (only === undefined || only.includes(v.video.label));
  });

describe("the worst thing: a proper rep of each is never miscounted, nor told to change its form", () => {
  it.each([
    ["weight_plate_goblet_squat", SQUAT, goodOf("squat", ["fresh_goblet_squat_plate", "goblet_squat_plate_1", "goblet_squat_plate_2"]), 3],
    // 12 since 54g: the Smith machine split squats judged on the lunge join them.
    ["weight_plate_forward_lunge", LUNGE, goodOf("lunge"), 12],
    ["weight_plate_sit_up", SIT_UP, goodOf("sit-up"), 7],
  ] as const)("%s: each of its videos counts every rep counted by eye, no mistake is marked, and the coach says nothing", (id, movement, videos, n) => {
    expect(videos.length).toBe(n);
    const file = fileOf(id);
    for (const v of videos) {
      const run = runMovement(movement, v.video, file);
      const made = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake));
      // Every check spoken, a silent one in its refusal's words: the coach's worst case.
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      expect([v.video.label, run.count, made, said]).toEqual([v.video.label, v.entry.reps, [], []]);
      // And the whole coach, the set's own target, encouragement and all: the count, praise for form it saw done right, a
      // push when a rep slows, never anything else.
      const coach = new Coach(speaking(file, movement), coachWords(readVoice()));
      let count = 0;
      const kinds = run.reps.flatMap((r) => {
        if (r.verdict === "counted") count += 1;
        const say = coach.rep(r, count, v.entry.reps);
        return say === null ? [] : [say.kind];
      });
      expect([v.video.label, kinds.filter((k) => k !== "count" && k !== "good form" && k !== "keep pushing")]).toEqual([v.video.label, []]);
    }
  });

  it("the two goblet squats measured for 54c count under the squat alone: 0, and nothing said, under every other movement", () => {
    const fresh = VIDEOS.filter((v) => v.video.label === "goblet_squat_plate_1" || v.video.label === "goblet_squat_plate_2");
    expect(fresh.length).toBe(2);
    for (const name of ["squat-jump", "squat-jack", "lunge", "sit-up", "hip-thrust"]) {
      const movement = readMovement(name);
      for (const v of fresh) {
        const run = runMovement(movement, v.video);
        expect([name, v.video.label, run.count, run.reps.filter((r) => r.reason !== null).map((r) => r.reason)]).toEqual([name, v.video.label, 0, []]);
      }
    }
  });
});

describe("what each one checks, and why the rest is not checked", () => {
  it("the goblet squat sits on the squat's movement and checks what the squat checks, to the squat's lines (squatFamily.test.ts holds them the same)", () => {
    expect(exercisesOf(SQUAT).map((f) => f.id)).toContain("weight_plate_goblet_squat");
    expect(checkedOf(fileOf("weight_plate_goblet_squat")).map((m) => [m.id, m.view])).toEqual([
      ["knees_cave_in", "front"],
      ["lean_forward", "side"],
    ]);
  });

  it("the lunge checks its lean side on, as its reference video is filmed, its line no nearer than the squat's range (45 degrees), and past the lunge's own chest rule says \"Keep your chest up.\"", () => {
    expect(exercisesOf(LUNGE).map((f) => f.id)).toEqual(["barbell_forward_lunge", "dumbbell_reverse_lunge", "kettlebell_forward_lunge", "smith_machine_split_squat", "weight_plate_forward_lunge"]);
    const [lean, ...rest] = checkedOf(fileOf("weight_plate_forward_lunge"));
    expect(rest).toEqual([]);
    expect([lean?.id, lean?.view, lean?.at, lean?.atMost, lean?.standard?.at, lean?.refused]).toEqual(["lean_forward", "side", "bottom", 47, 45, { rule: "chest up", words: "Keep your chest up." }]);
    // No source gives a lunge's lean as a number: the camera marks it and says nothing (§12.6: never wrong out loud).
    expect(lean !== undefined && "silent" in lean.coach).toBe(true);
    expect(LUNGE.rules.find((r) => r.name === "chest up")?.atMost).toBe(57);
  });

  it("the weighted sit-up checks nothing yet: the camera counts it only (§12.3's second level)", () => {
    expect(exercisesOf(SIT_UP).map((f) => f.id)).toEqual(["decline_sit_up", "weight_plate_sit_up"]);
    expect(checkedOf(fileOf("weight_plate_sit_up"))).toEqual([]);
  });

  it("where the research file and the videos differ the videos are followed (Kd, 2026-12-02): a plate held up at arm's length, as the sit-up's reference video does, is never marked", () => {
    const far = fileOf("weight_plate_sit_up").mistakes.find((m) => m.id === "plate_far");
    expect(far?.camera).toBe("not checked");
  });
});

// Each research file's own list, as Kd's PDF writes it (read with pdftotext, 2026-12-02), against the id the camera file
// keeps it under: the same mistake has one id and one name in every exercise (the goblet squat's "Rounding the upper back or
// leaning forward" is the squat's "Leaning too far forward").
describe("every mistake of each research file is in its camera file, each marked", () => {
  it.each([
    [
      "weight_plate_goblet_squat",
      {
        "Knees caving inward": ["knees_cave_in", "checked"],
        "Heels lifting off the floor": ["heels_lift", "cannot see"],
        "Rounding the upper back or leaning forward": ["lean_forward", "checked"],
        'Lower back rounding at the bottom ("butt wink")': ["back_rounds", "cannot see"],
        "Letting the plate drift away from the chest": ["plate_drifts", "not checked"],
        "Dropping into the bottom": ["drops_into_bottom", "not checked"],
        "Rushing the reps": ["rushing", "not checked"],
        "Going too heavy": ["too_heavy", "cannot see"],
      },
    ],
    [
      "weight_plate_forward_lunge",
      {
        "Step too short or too long": ["step_length", "not checked"],
        "Front knee caving inward": ["knees_cave_in", "not checked"],
        "Leaning forward": ["lean_forward", "checked"],
        "Front heel lifting": ["front_heel_lifts", "cannot see"],
        "Feet on a tightrope": ["feet_in_line", "cannot see"],
        "Slamming the back knee into the floor": ["knee_slams", "cannot see"],
        "Pushing off the back foot": ["back_foot_push", "cannot see"],
        "Going too heavy": ["too_heavy", "cannot see"],
      },
    ],
    [
      "weight_plate_sit_up",
      {
        "Pulling on your neck": ["neck_pull", "cannot see"],
        "Using momentum": ["momentum", "not checked"],
        "Dropping back down": ["drops_back_down", "not checked"],
        "Hips and lower back doing the work": ["hip_flexors", "cannot see"],
        "Holding the plate too far from your chest": ["plate_far", "not checked"],
        "Going too heavy": ["too_heavy", "cannot see"],
        "Holding your breath": ["breath_held", "cannot see"],
        "Rounding your shoulders or letting the plate drift": ["shoulders_round", "cannot see"],
      },
    ],
  ] as const)("%s", (id, table) => {
    const file = fileOf(id);
    const research: Readonly<Record<string, readonly [string, string]>> = table;
    expect(file.mistakes.map((m) => [m.id, m.camera]).sort()).toEqual(Object.values(research).map(([mistake, camera]) => [mistake, camera]).sort());
    // Each one's source quotes its research file's own words for it.
    for (const [title, [mistake]] of Object.entries(research)) {
      const m = file.mistakes.find((x) => x.id === mistake);
      expect([mistake, m?.source.includes(title.replace(/ \(".*"\)$/, ""))]).toEqual([mistake, true]);
    }
    // The two marks a member sees beside each (Kd, 2026-11-23).
    const marks = file.mistakes.map((m) => mistakeMark(m));
    expect(marks.filter((m) => m === "Checked by the camera").length).toBe(Object.values(research).filter(([, c]) => c === "checked" || c === "counting").length);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its
// merge on, any change to it or its movement raises its version here.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["weight_plate_goblet_squat", "squat", 3, "9906f016056bcb58ba2f6d022807834021e088fb57a9a36e0fbd4904ba42c553"],
    ["weight_plate_forward_lunge", "lunge", 3, "3e0b6d77e1fb41570813b127b2a9cccff7724eb4c8dfe446a08cd8980ac00e6c"],
    ["weight_plate_sit_up", "sit-up", 1, "d11bd2c79712f8e54e8170f6491312a9cb211ea3b21f821a58f9fa8230f1c888"],
  ] as const)("%s, on the %s: its file and its movement's are what version %i was made from: change either and raise it here", (id, movement, version, sha) => {
    const made = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([fileOf(id).version, made]).toEqual([version, sha]);
  });
});
