// The squat's family, the first exercises of job 54 (ROADMAP 54a and 54b; spec Part 2 §12.3 to §12.5): the prisoner squat
// and the sumo squat on the squat's movement, the squat jump and the squat jack each on its own, each a camera file of its
// research file's every mistake, checked by the camera or marked with why (Kd's folder, squat/: "Prisoner Squat Guide",
// "Sumo Squat Guide", "Squat Jump Guide", "Squat Jack Guide"). The worst thing: a person doing one of them properly
// miscounted, or told to change their form.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mistakeMark, type CheckedMistake, type ExerciseCamera } from "@app/shared/movement";
import { Coach, checkedOf, coachWords } from "../src/index.js";
import { exercisesOf } from "../scripts/formCheck.js";
import { EXERCISES, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { readVoice } from "../scripts/voiceLines.js";

const SQUAT = readMovement("squat");
const JUMP = readMovement("squat-jump");
const JACK = readMovement("squat-jack");
const MOVEMENTS = { squat: SQUAT, "squat-jump": JUMP, "squat-jack": JACK } as const;
const VIDEOS = proofVideos();
const FILES: Readonly<Record<string, ExerciseCamera>> = {
  prisoner_squat: readExercise("prisoner_squat", SQUAT),
  sumo_squat: readExercise("sumo_squat", SQUAT),
  squat_jump: readExercise("squat_jump", JUMP),
  squat_jack: readExercise("squat_jack", JACK),
};
const fileOf = (id: string): ExerciseCamera => {
  const f = FILES[id];
  if (f === undefined) throw new Error(`no camera file ${id}`);
  return f;
};

describe("the worst thing: a proper rep of each is never told to change its form", () => {
  // As filmed, each exercise's own good-form videos under its own file. Under every replay that must hold, and with each
  // person left out of the numbers, movementFormProof.test.ts runs the very checks these two squats make on every good-form
  // squat video, theirs among them: each check is one the squat makes, to the same line (below).
  it.each([
    ["prisoner_squat", "squat", ["prisoner_squat_1", "prisoner_squat_2", "prisoner_squat_3", "prisoner_squat_4"]],
    ["sumo_squat", "squat", ["sumo_squat_2a", "sumo_squat_2b"]],
    ["squat_jump", "squat-jump", ["squat_jump_1 0.69-6.7 s", "squat_jump_2 1.86-7.2 s", "squat_jump_3 0.69-8.6 s", "squat_jump_4 0.42-5.4 s"]],
    // Kd's two squat jacks, each man standing up between jacks, as Kd ruled a squat jack is done (2026-12-02): 5 and 4.
    ["squat_jack", "squat-jack", ["squat_jack_1", "squat_jack_2 1.3-7.4 s"]],
  ] as const)("%s: its videos count every rep counted by eye, no mistake is marked, and the coach says nothing", (id, movementName, labels) => {
    const movement = MOVEMENTS[movementName];
    const file = fileOf(id);
    for (const label of labels) {
      const v = VIDEOS.find((x) => x.video.label === label);
      if (v === undefined) throw new Error(`no proof video ${label}`);
      const run = runMovement(movement, v.video, file);
      const made = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake));
      // Every check spoken, a silent one in its own name: the coach's worst case.
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      expect([label, run.count, made, said]).toEqual([label, v.entry.reps, [], []]);
      // And the whole coach, its count's target the set's own, encouragement and all (54a): the count, praise for form it
      // saw done right, a push when a rep slows, never anything else.
      const coach = new Coach(speaking(file, movement), coachWords(readVoice()));
      let n = 0;
      const kinds = run.reps.flatMap((r) => {
        if (r.verdict === "counted") n += 1;
        const say = coach.rep(r, n, v.entry.reps);
        return say === null ? [] : [say.kind];
      });
      expect([label, kinds.filter((k) => k !== "count" && k !== "good form" && k !== "keep pushing")]).toEqual([label, []]);
    }
  });
});

describe("one mistake, one line: a mistake two exercises of a movement check is read and judged the same way in each", () => {
  const same = (m: CheckedMistake) => ({ read: m.read, at: m.at, view: m.view, against: m.against, atLeast: m.atLeast, atMost: m.atMost, standard: m.standard?.at, refused: m.refused, coach: m.coach });

  it("the squat's movement: the squat, the prisoner squat, the sumo squat, the plate goblet squat (54c), the Smith machine squat (54f) and the eight squats with a weight (54k-i)", () => {
    const files = exercisesOf(SQUAT);
    expect(files.map((f) => f.id)).toEqual([
      "barbell_back_squat",
      "barbell_front_squat",
      "barbell_overhead_squat",
      "barbell_zercher_squat",
      "kettlebell_front_squat",
      "kettlebell_goblet_squat",
      "prisoner_squat",
      "pvc_front_squat",
      "pvc_overhead_squat",
      "smith_machine_squat",
      "squat",
      "sumo_squat",
      "weight_plate_goblet_squat",
    ]);
    const squat = files.find((f) => f.id === "squat");
    if (squat === undefined) throw new Error("no squat file");
    for (const f of files) {
      for (const m of checkedOf(f)) {
        const own = checkedOf(squat).find((x) => x.id === m.id);
        // Every mistake the camera checks on these two is one the squat checks: no line rests on their few videos alone.
        expect([f.id, m.id, own === undefined ? null : same(own)]).toEqual([f.id, m.id, same(m)]);
      }
    }
    expect(checkedOf(fileOf("prisoner_squat")).map((m) => m.id)).toEqual(["knees_cave_in", "lean_forward"]);
    // The sumo squat's own lean is 10 to 20 degrees, the squat's 30 to 45: it is not checked to the squat's line (round
    // one, H3), and none of its videos is side on, where a lean is read.
    expect(checkedOf(fileOf("sumo_squat")).map((m) => m.id)).toEqual(["knees_cave_in"]);
  });

  it("the squat jump checks nothing yet: the camera counts it only (§12.3's second level)", () => {
    expect(exercisesOf(JUMP).map((f) => f.id)).toEqual(["squat_jump"]);
    expect(checkedOf(fileOf("squat_jump"))).toEqual([]);
  });

  it("nor does the squat jack (54b): the camera counts it only, and never tells a man standing up between jacks to stay low", () => {
    expect(exercisesOf(JACK).map((f) => f.id)).toEqual(["squat_jack"]);
    expect(checkedOf(fileOf("squat_jack"))).toEqual([]);
    // The research file's "Standing up between jumps" is how Kd's videos do it, and he ruled they are followed (2026-12-02).
    expect(fileOf("squat_jack").mistakes.map((m) => m.name).filter((n) => /stand/i.test(n))).toEqual([]);
    expect(fileOf("squat_jack").research).toContain("Standing up between jumps");
    expect(readVoice().lines.flatMap((l) => l.wordings).filter((w) => /stay low/i.test(w))).toEqual([]);
  });
});

// Each research file's own list, as Kd's PDF writes it (read with pdftotext, 2026-12-01), against the id the camera file
// keeps it under: the same mistake has one id and one name in every exercise (the prisoner squat's "Hips shooting up first"
// is the squat's "Hips rising before the chest").
describe("every mistake of each research file is in its camera file, each marked", () => {
  it.each([
    [
      "prisoner_squat",
      {
        "Pulling on the neck": ["neck_pull", "cannot see"],
        "Elbows dropping forward": ["elbows_drop", "cannot see"],
        "Knees caving inward": ["knees_cave_in", "checked"],
        "Heels lifting": ["heels_lift", "cannot see"],
        'Rounding the lower back ("butt wink")': ["back_rounds", "cannot see"],
        "Leaning too far forward": ["lean_forward", "checked"],
        "Hips shooting up first": ["hips_rise_first", "not checked"],
        "Quarter reps": ["quarter_reps", "counting"],
        "Bouncing out of the bottom": ["bounce", "cannot see"],
        "Holding your breath for the whole rep": ["breath_held", "cannot see"],
      },
    ],
    [
      "sumo_squat",
      {
        "Knees caving inward": ["knees_cave_in", "checked"],
        "Feet too narrow": ["feet_narrow", "not checked"],
        "Toes pointing straight ahead": ["toes_forward", "cannot see"],
        "Rounded or excessively forward-leaning back": ["lean_forward", "not checked"],
        "Heels lifting": ["heels_lift", "cannot see"],
        'Going too deep and tucking the pelvis ("butt wink")': ["back_rounds", "cannot see"],
        "Hips shooting up first": ["hips_rise_first", "not checked"],
        "Locking the knees hard at the top": ["knees_lock", "cannot see"],
        "Bouncing at the bottom": ["bounce", "cannot see"],
        "Holding your breath for the whole rep": ["breath_held", "cannot see"],
      },
    ],
    [
      "squat_jump",
      {
        "Landing with straight or locked knees": ["landing_locked", "not checked"],
        "Landing noisily or flat-footed": ["landing_loud", "cannot see"],
        "Knees caving inward on landing": ["knees_cave_in", "not checked"],
        "Squatting too deep before the jump": ["too_deep", "not checked"],
        "Skipping the arm swing": ["no_arm_swing", "not checked"],
        "Rounding the lower back": ["back_rounds", "cannot see"],
        "Staying on the toes only": ["toes_only", "cannot see"],
        "Pausing too long between reps": ["long_pause", "not checked"],
        "Continuing when fatigued": ["fatigue", "cannot see"],
        "Holding your breath for the whole rep": ["breath_held", "cannot see"],
      },
    ],
    [
      // Its tenth, "Standing up between jumps", is how Kd's two videos do it (his ruling, 2026-12-02): above.
      "squat_jack",
      {
        "Knees caving inward on landing": ["knees_cave_in", "not checked"],
        "Landing with straight or locked knees": ["landing_locked", "not checked"],
        "Landing flat or loudly": ["landing_loud", "cannot see"],
        "Rounded back or collapsing chest": ["back_rounds", "cannot see"],
        "Heels lifting or staying only on the toes": ["heels_lift", "cannot see"],
        "Feet too narrow on the wide landing": ["feet_narrow", "not checked"],
        "Toes pointing straight ahead on the wide landing": ["toes_forward", "cannot see"],
        "Letting the hips sink too deep as you tire": ["sinks_too_deep", "not checked"],
        "Holding your breath": ["breath_held", "cannot see"],
      },
    ],
  ] as const)("%s", (id, table) => {
    const file = fileOf(id);
    const research: Readonly<Record<string, readonly [string, string]>> = table;
    const listed = Object.values(research).map(([mistake, camera]) => [mistake, camera]);
    expect(file.mistakes.map((m) => [m.id, m.camera]).sort()).toEqual([...listed].sort());
    // Each one's source quotes its research file's own words for it.
    for (const [title, [mistake]] of Object.entries(research)) {
      const m = file.mistakes.find((x) => x.id === mistake);
      expect([mistake, m?.source.includes(title.replace(/ \(".*"\)$/, ""))]).toEqual([mistake, true]);
    }
    // The two marks a member sees beside each (Kd, 2026-11-23).
    const marks = file.mistakes.map((m) => mistakeMark(m));
    expect(marks.filter((m) => m === "Checked by the camera").length).toBe(Object.values(research).filter(([, c]) => c === "checked" || c === "counting").length);
  });

  it("one name for one mistake: an id two camera files share has the same name in both, in every camera file there is", () => {
    const all = readdirSync(EXERCISES)
      .filter((f) => f.endsWith(".json"))
      .map((f) => readExercise(f.replace(/\.json$/, "")));
    expect(all.length).toBeGreaterThanOrEqual(8);
    // Knees caving inward is "on landing" for a jump, a jump's knees judged as it lands, a squat's over the rep; and the
    // lunge's "Front knee caving inward" (54c), its front leg's. Those two names alone differ from their id's one name.
    const own = new Set(["Knees caving inward on landing", "Front knee caving inward"]);
    const names = new Map<string, Set<string>>();
    for (const f of all) for (const m of f.mistakes) if (!own.has(m.name)) names.set(m.id, (names.get(m.id) ?? new Set()).add(m.name));
    const twice = [...names].filter(([, n]) => n.size > 1).map(([id, n]) => `${id}: ${[...n].join(" / ")}`);
    expect(twice).toEqual([]);
    expect([...new Set(all.flatMap((f) => f.mistakes.filter((m) => own.has(m.name)).map((m) => m.id)))]).toEqual(["knees_cave_in"]);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its
// merge on, any change to it or its movement raises its version here (round one, L3). Version 2 (54b): each movement's
// "feet stay in line", a squat jack's feet never counted as a squat or a squat jump. The squat jump's version 3 (54t-ii): its
// arms stay low after the bottom, a split jerk's landing with the bar overhead never counted as a squat jump.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["prisoner_squat", "squat", 5, "77f756a95a3561167f6253ed8064e71f86f73ce5416eba640806611f70196494"],
    ["sumo_squat", "squat", 5, "ce4a1b335249e1583f434a81b4de32fd11141f0e7013a71320f79118486dcf5b"],
    ["squat_jump", "squat-jump", 5, "50c9a51ba9f324e2f92726f30213d826b9df0ad968c4eaf6bcfc4aa0e09721bd"],
    ["squat_jack", "squat-jack", 3, "a54db496d908d1e31a18bab48e40c2f254a25ef83d0d9f0235916bc087501742"],
  ] as const)("%s: its file and its movement's are what version %s was made from: change either and raise it here", (id, movement, version, sha) => {
    const made = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([fileOf(id).version, made]).toEqual([version, sha]);
  });
});
