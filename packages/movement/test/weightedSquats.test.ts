// Kd's squats with a weight (ROADMAP 54k-i; spec Part 2 §12.3 to §12.5): the barbell back, barbell front, kettlebell front,
// kettlebell goblet, barbell Zercher, PVC front, barbell overhead and PVC overhead squats, each a twin of the squat on its
// movement and a camera file of its research file's every mistake, checked by the camera or marked with why (Kd's folders
// Straight barbell, Kettlebells and crossfit). Each reference video, its clip's source, sets where the phone stands and must be
// exact there (54k-i's plan, Kd's go of 2026-12-08); where it cannot be judged (a moving camera; no whole squat) the video
// proven in its place is named. weightedSquatsProof.test.ts plays each under every replay that must hold and on the phone's
// own reading. The worst thing: a person doing one properly miscounted, or told to change their form, or another movement
// counted as one of them.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mistakeMark, type ExerciseCamera } from "@app/shared";
import { Coach, checkedOf, coachWords } from "../src/index.js";
import { exercisesOf } from "../scripts/formCheck.js";
import { proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { readVoice } from "../scripts/voiceLines.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";

const SQUAT = readMovement("squat");
const VIDEOS = proofVideos();
const IDS = [
  "barbell_back_squat",
  "barbell_front_squat",
  "kettlebell_front_squat",
  "kettlebell_goblet_squat",
  "barbell_zercher_squat",
  "pvc_front_squat",
  "barbell_overhead_squat",
  "pvc_overhead_squat",
] as const;
type Id = (typeof IDS)[number];
const FILES = Object.fromEntries(IDS.map((id) => [id, readExercise(id, SQUAT)])) as Record<Id, ExerciseCamera>;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};

/** Each exercise's judged videos, as filmed: every one Kd's folder holds whose camera stands still, with its reps by eye. */
const JUDGED: Readonly<Record<Id, readonly (readonly [string, number])[]>> = {
  barbell_back_squat: [["back_squat_barbell_2", 2], ["back_squat_barbell_3", 3]],
  barbell_front_squat: [["front_squat_barbell_1", 2], ["fresh_front_squat_barbell", 3]],
  kettlebell_front_squat: [["front_squat_kettlebell_1", 3], ["front_squat_kettlebell_2 0-4.2 s", 0], ["front_squat_kettlebell_3", 2]],
  kettlebell_goblet_squat: [["goblet_squat_kettlebell_0", 1], ["goblet_squat_kettlebell", 2], ["goblet_squat_kettlebell_2", 1]],
  barbell_zercher_squat: [["zercher_squat_1", 4], ["zercher_squat_2", 2]],
  pvc_front_squat: [["front_squat_pvc_1", 3], ["front_squat_pvc_2", 3], ["front_squat_pvc_3 1.75-9.15 s", 3], ["front_squat_pvc_4", 3]],
  barbell_overhead_squat: [["overhead_squat_barbell_1 2.15-12.6 s", 3], ["overhead_squat_barbell_2 0-9.4 s", 3]],
  pvc_overhead_squat: [
    ["overhead_squat_pvc_1", 3],
    ["overhead_squat_pvc_2", 3],
    ["overhead_squat_pvc_3", 3],
    ["overhead_squat_pvc_4 2.2-8.36 s", 2],
    ["overhead_squat_pvc_5", 3],
  ],
};

describe("the worst thing: a proper rep of each is never miscounted, nor told to change its form", () => {
  it.each(IDS)("%s: each of its videos counts every rep counted by eye, no mistake is marked, and the coach says nothing", (id) => {
    const file = FILES[id];
    for (const [label, reps] of JUDGED[id]) {
      const v = videoOf(label);
      expect([label, v.entry.reps]).toEqual([label, reps]);
      const run = runMovement(SQUAT, v.video, file);
      const made = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake));
      // Every check spoken, a silent one in its refusal's words: the coach's worst case.
      const said = saidOf(run.reps, speaking(file, SQUAT)).map((s) => s.words);
      expect([label, run.count, made, said]).toEqual([label, reps, [], []]);
      // And the whole coach, the set's own target: the count, praise for form it saw done right, a push when a rep slows.
      const coach = new Coach(speaking(file, SQUAT), coachWords(readVoice()));
      let count = 0;
      const kinds = run.reps.flatMap((r) => {
        if (r.verdict === "counted") count += 1;
        const say = coach.rep(r, count, reps);
        return say === null ? [] : [say.kind];
      });
      expect([label, kinds.filter((k) => k !== "count" && k !== "good form" && k !== "keep pushing")]).toEqual([label, []]);
    }
  });

  // Every one of the thirty, judged or reported, under every other movement the camera counts by reps: none is any of them
  // (the barbell and PVC overhead squats hold their arms overhead as a press does, and bend their knees, as it never does).
  const ALL = MOVEMENT_VIDEOS.filter((e) => /^movement-points\/(back_squat_barbell|fresh_back_squat|front_squat_|fresh_front_squat_|goblet_squat_kettlebell|zercher_squat|overhead_squat_)/.test(e.file));
  it("thirty videos of the eight", () => {
    expect(ALL.length).toBe(30);
  });
  it.each(["squat-jump", "squat-jack", "lunge", "sit-up", "hip-thrust", "front-raise", "overhead-press", "calf-raise"])("under the %s: each counts 0, and nothing is said", (name) => {
    const movement = readMovement(name);
    const wrong = proofVideos(ALL).flatMap((v) => {
      const run = runMovement(movement, v.video);
      const said = run.reps.filter((r) => r.reason !== null).map((r) => r.reason);
      return run.count === 0 && said.length === 0 ? [] : [`${v.video.label}: ${String(run.count)} ${said.join(" / ")}`];
    });
    expect(wrong).toEqual([]);
  });
});

describe("a low camera's feet: a known wrong count, written on its video, mended in the reading of the feet", () => {
  // From so low the pose model guesses his right foot's toe point up to 27 cm away at the bottom of each squat, its heel up
  // to 12 cm, where the shoes are in plain view: the floor's foot wander (52a-ii-b-i), worse. Set with him among the people,
  // "feet stay in place" moved to 0.17 and a kettlebell snatch and two squat jumps counted under the replays that must hold,
  // so the line stays and 54w reads the feet.
  const low = videoOf("overhead_squat_pvc_6");
  const travel = runMovement(SQUAT, low.video).reps.map((r) => Math.round((r.readings["feet stay in place"] ?? 0) * 1000) / 1000);

  it("his five proper squats read the feet 6 to 13 cm moved, four past the squat's 0.07: 1 of 5 counted, written open, never set from him", () => {
    expect(SQUAT.rules.find((r) => r.name === "feet stay in place")?.atMost).toBe(0.07);
    expect(travel.length).toBe(5);
    expect(travel.every((t) => t >= 0.06 && t <= 0.13)).toBe(true);
    expect(travel.filter((t) => t > 0.07).length).toBe(4);
    expect([runMovement(SQUAT, low.video).count, low.entry.reps, low.entry.sets]).toEqual([1, 5, false]);
    expect(low.entry.open).toMatch(/^54w, a low phone's foot points: /);
  });
});

describe("a video that begins at the bottom of a squat, cut from a set, is played from where the person first stands", () => {
  // A live set begins with the person standing: until the camera has seen them stand still it counts nothing and says "Hold
  // still so the camera can find you." (54a). Played whole, each man stands under a second before his first squat.
  it.each([
    ["overhead_squat_barbell_1", "overhead_squat_barbell_1 2.15-12.6 s", 2],
    ["front_squat_pvc_3", "front_squat_pvc_3 1.75-9.15 s", 2],
  ] as const)("%s: played whole %i of 3, from his first standing 3 of 3", (file, label, whole) => {
    const cut = videoOf(label);
    const entry = MOVEMENT_VIDEOS.find((e) => e.file === `movement-points/${file}`);
    if (entry === undefined) throw new Error(file);
    const [played] = proofVideos([{ file: entry.file, movement: entry.movement, person: entry.person, view: entry.view, reps: entry.reps, sets: entry.sets, seen: entry.seen }]);
    if (played === undefined) throw new Error(file);
    expect([runMovement(SQUAT, played.video).count, runMovement(SQUAT, cut.video).count]).toEqual([whole, 3]);
  });
});

describe("what each one checks, and why the rest is not checked", () => {
  it("each sits on the squat's movement and checks what the squat checks, to the squat's lines (squatFamily.test.ts holds them the same)", () => {
    expect(exercisesOf(SQUAT).map((f) => f.id)).toEqual(expect.arrayContaining([...IDS]));
    for (const id of IDS) expect([id, checkedOf(FILES[id]).map((m) => [m.id, m.view]).sort()]).toEqual([id, [["knees_cave_in", "front"], ["lean_forward", "side"]]]);
  });

  it("from each reference's place, what it reads: the goblet squat's, side on, its lean; the others', facing the phone or half turned, the knees where the picture shows their width", () => {
    const marks = (id: Id, label: string) => runMovement(SQUAT, videoOf(label).video, FILES[id]).reps.filter((r) => r.verdict === "counted").map((r) => r.form.map((f) => `${f.mistake} ${f.status}`).join(", "));
    expect(marks("kettlebell_goblet_squat", "goblet_squat_kettlebell_0")).toEqual(["knees_cave_in unseen, lean_forward fine"]);
    expect(marks("kettlebell_front_squat", "front_squat_kettlebell_1")).toEqual(Array.from({ length: 3 }, () => "knees_cave_in fine, lean_forward unseen"));
    expect(marks("pvc_overhead_squat", "overhead_squat_pvc_5")).toEqual(Array.from({ length: 3 }, () => "knees_cave_in unseen, lean_forward unseen"));
  });
});

// Each research file's own list, as Kd's PDF writes it (read with pdftotext, 2026-12-08), against the id the camera file keeps
// it under: one mistake has one id and one name in every exercise (squatFamily.test.ts). A heading that names two mistakes
// is kept under both, each its own row ("Chest dropping and hips rising first": the lean is checked, the hips rising first is
// not; "Bent elbows or shrugged shoulders": the bend is not checked, the shrug cannot be seen).
describe("every mistake of each research file is in its camera file, each marked", () => {
  it.each([
    ["barbell_back_squat", [
      ["Knees caving inward", "knees_cave_in", "checked"],
      ["Heels lifting", "heels_lift", "cannot see"],
      ["Lower back rounding at the bottom", "back_rounds", "cannot see"],
      ["Chest dropping and hips rising first", "lean_forward", "checked"],
      ["Chest dropping and hips rising first", "hips_rise_first", "not checked"],
      ["Skipping depth", "quarter_reps", "counting"],
      ["Looking up too far", "neck_crank", "cannot see"],
      ["Squatting without safeties", "safety_stops", "cannot see"],
      ["Going too heavy too soon", "too_heavy", "cannot see"],
    ]],
    ["barbell_front_squat", [
      ["Elbows dropping", "rack_elbows_drop", "not checked"],
      ["Torso leaning forward", "lean_forward", "checked"],
      ["Heels lifting", "heels_lift", "cannot see"],
      ["Knees caving in", "knees_cave_in", "checked"],
      ["Rounding the upper back", "upper_back_rounds", "cannot see"],
      ["Wrist pain", "wrist_strain", "cannot see"],
    ]],
    ["kettlebell_front_squat", [
      ["Knees caving inward", "knees_cave_in", "checked"],
      ["Heels lifting off the floor", "heels_lift", "cannot see"],
      ["Leaning forward or rounding the upper back", "lean_forward", "checked"],
      ["Leaning forward or rounding the upper back", "upper_back_rounds", "cannot see"],
      ["Elbows flaring out or dropping", "rack_elbows_flare", "not checked"],
      ["Bent wrists", "bent_wrists", "cannot see"],
      ["Bells bruising your forearms or wrists", "bells_bruise", "cannot see"],
      ["Lower back rounding at the bottom", "back_rounds", "cannot see"],
      ["Dropping into the bottom", "drops_into_bottom", "not checked"],
      ["Pressing the bells against your throat", "bells_throat", "cannot see"],
      ["Going too heavy", "too_heavy", "cannot see"],
    ]],
    ["kettlebell_goblet_squat", [
      ["Knees caving inward", "knees_cave_in", "checked"],
      ["Heels lifting off the floor", "heels_lift", "cannot see"],
      ["Rounding the upper back or leaning forward", "lean_forward", "checked"],
      ["Rounding the upper back or leaning forward", "upper_back_rounds", "cannot see"],
      ["Lower back rounding at the bottom", "back_rounds", "cannot see"],
      // Not in the research file's list: the Library's own line for it, the counting's (round one, L1).
      ["Squat stops well above parallel", "quarter_reps", "counting"],
      ["Letting the bell drift away from your chest", "bell_drifts", "not checked"],
      ["Bell bumping your chin or collarbone", "bell_bumps_chin", "cannot see"],
      ["Dropping into the bottom", "drops_into_bottom", "not checked"],
      ["Rushing the reps", "rushing", "not checked"],
      ["Going too heavy", "too_heavy", "cannot see"],
    ]],
    ["barbell_zercher_squat", [
      ["Chest collapsing forward", "lean_forward", "checked"],
      ["Bar sliding down the arms", "bar_slides", "cannot see"],
      ["Rounded upper back", "upper_back_rounds", "cannot see"],
      ["Hips rising faster than chest", "hips_rise_first", "not checked"],
      ["Heels lifting", "heels_lift", "cannot see"],
      ["Knees caving inward", "knees_cave_in", "checked"],
      ["Squatting too shallow", "quarter_reps", "counting"],
      ["Elbows pointing down or out", "zercher_elbows", "not checked"],
      ["Leaning back at the top", "leans_back_top", "not checked"],
      ["Using no padding when needed", "no_padding", "cannot see"],
      ["Dropping the bar to the floor", "drops_bar", "cannot see"],
    ]],
    ["pvc_front_squat", [
      ["Elbows dropping", "rack_elbows_drop", "not checked"],
      ["Excessive forward lean", "lean_forward", "checked"],
      ["Rounded upper back", "upper_back_rounds", "cannot see"],
      ["Heels lifting", "heels_lift", "cannot see"],
      ["Knees caving in", "knees_cave_in", "checked"],
      ["Gripping the bar tightly with the wrists in pain", "wrist_strain", "cannot see"],
      ["Butt wink", "back_rounds", "cannot see"],
      ["Arching the lower back and flaring the ribs", "rib_flare", "cannot see"],
      ["Shrugging or pushing the head forward", "shoulders_shrug", "cannot see"],
      ["Shrugging or pushing the head forward", "head_forward", "cannot see"],
      ["Rushing the reps or holding your breath", "breath_held", "cannot see"],
      ["Rushing the reps or holding your breath", "rushing", "not checked"],
    ]],
    ["barbell_overhead_squat", [
      ["Bar drifts forward", "bar_drifts", "not checked"],
      ["Excessive forward lean", "lean_forward", "checked"],
      ["Elbows bending", "elbows_bend", "not checked"],
      ["Knees caving inward", "knees_cave_in", "checked"],
      ["Heels lifting off the floor", "heels_lift", "cannot see"],
      ["Lower back rounding", "back_rounds", "cannot see"],
      ["Rib flare and excessive lumbar arch", "rib_flare", "cannot see"],
      ["Shoulder shrug lost", "shrug_lost", "cannot see"],
      ["Narrow grip", "narrow_grip", "not checked"],
      ["Going too heavy too soon", "too_heavy", "cannot see"],
    ]],
    ["pvc_overhead_squat", [
      ["Heels lifting", "heels_lift", "cannot see"],
      ["Knees caving in", "knees_cave_in", "checked"],
      ["Arms falling forward or bar drifting ahead", "bar_drifts", "not checked"],
      ["Excessive forward lean", "lean_forward", "checked"],
      ["Lower back arching or ribs flaring", "rib_flare", "cannot see"],
      ["Butt wink", "back_rounds", "cannot see"],
      ["Bent elbows or shrugged shoulders", "elbows_bend", "not checked"],
      ["Bent elbows or shrugged shoulders", "shoulders_shrug", "cannot see"],
      ["Shifting to one side", "shifts_side", "not checked"],
      ["Head pushed forward", "head_forward", "cannot see"],
      ["Holding your breath or rushing the reps", "breath_held", "cannot see"],
      ["Holding your breath or rushing the reps", "rushing", "not checked"],
    ]],
  ] as const)("%s", (id, table) => {
    const file = FILES[id];
    expect(file.mistakes.map((m) => [m.id, m.camera]).sort()).toEqual(table.map(([, mid, camera]) => [mid, camera]).sort());
    // Each one's source quotes its research file's own words for it.
    for (const [title, mid] of table) expect([mid, file.mistakes.find((m) => m.id === mid)?.source.includes(title)]).toEqual([mid, true]);
    // The two marks a member sees beside each (Kd, 2026-11-23).
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").length).toBe(table.filter(([, , c]) => c === "checked" || c === "counting").length);
  });

  it("each has its how-to, spoken while its first set is set up, in Kd's recorded words", () => {
    const lines = readVoice().lines.flatMap((l) => l.wordings);
    for (const id of IDS) expect([id, lines.includes(FILES[id].cue?.words ?? "")]).toEqual([id, true]);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its merge
// on, any change to it or its movement raises its version here.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["barbell_back_squat", 1, "a5b32b0bcf67d4bb33a493d4c402c6f270fa4f6390f54ed4a123825ffd3ce414"],
    ["barbell_front_squat", 1, "ecff40f866edec906d268b56f4d274e133091a1c9ab955cfafd5e3eaf42ab7c8"],
    ["kettlebell_front_squat", 1, "d1f1eb8e32f24d15dc1ab055ef6e037acb4df00ca03049ef793aaeae4367897b"],
    ["kettlebell_goblet_squat", 1, "0af3d160d4538393f169060a3865aa3a2d3ff551368294c1ffb7ee4dccad43e6"],
    ["barbell_zercher_squat", 1, "fe2b3380717aa289d2f707309fdaa927de695100519c8dde78d54f0609ddf5ba"],
    ["pvc_front_squat", 1, "b53ac47330987a6d69baaeac65b01f8bc46f90db9ef1f2fcfde6c0319fd6cf44"],
    ["barbell_overhead_squat", 1, "6fd839e734124496ad3b2c20aa2bbc5c9a0a554c7353a1f093c0ee23a46c0a1a"],
    ["pvc_overhead_squat", 1, "1788546ed17271d8f649ed1dfa04bb62c78f9738441b07c2f24f99953477a833"],
  ] as const)("%s: its file and the squat's are what version %i was made from: change either and raise it here", (id, version, sha) => {
    const made = createHash("sha256").update(text(`exercises/${id}.json`)).update(text("movements/squat.json")).digest("hex");
    expect([FILES[id].version, made]).toEqual([version, sha]);
  });
});
