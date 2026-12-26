// Kd's Smith machine split squat (ROADMAP 54g; spec Part 2 §12.3 to §12.5, §12.8: "the lunge's, staying split between
// reps"). It sits on the lunge's movement, whose rep since 54g starts from the split stance too: the straighter knee within 20
// degrees of straight, the back one bent, as the split squat's reference video stands between its reps. Its camera file holds
// its research file's seventeen mistakes, each checked by the camera or marked with why (Kd's folder, smith machines/
// Smith-Machine Split Squat). The reference video, the clip members are shown, sets where the phone stands and must be exact
// there (Kd, 2026-12-03): facing the phone and half turned. smithSplitSquatProof.test.ts plays it under every replay that must
// hold and on the phone's own reading. The worst thing: proper split squats miscounted, or told to fix good form, or a squat
// or a one-leg stand counted as a split squat.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mistakeMark, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { Coach, checkedOf, coachWords, readPosition, type MeasuredBody } from "../src/index.js";
import { exercisesOf, fitForm } from "../scripts/formCheck.js";
import { proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { readVoice } from "../scripts/voiceLines.js";

const LUNGE = readMovement("lunge");
const VIDEOS = proofVideos();
const FILE = readExercise("smith_machine_split_squat", LUNGE);
const PLATE_LUNGE = readExercise("weight_plate_forward_lunge", LUNGE);

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};

/** The split squats judged by eye: the reference, facing the phone and half turned, never standing tall between reps; a man
 *  side on, his back half to the phone; a woman from behind, from a phone low on the floor, half way up her second as it ends. */
const SPLIT_SQUATS = [
  ["fresh_split_squat_smith_2", 3],
  ["fresh_split_squat_smith_0 0-8.63 s", 3],
  ["split_squat_smith", 1],
] as const;

describe("the worst thing: a proper split squat is never miscounted, nor told to change its form", () => {
  it.each(SPLIT_SQUATS)("%s: every rep counted by eye, each on the leg the pictures show in front, no mistake marked, and the coach says nothing", (label, reps) => {
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const run = runMovement(LUNGE, v.video, FILE);
    const made = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake));
    // Every check spoken, a silent one in its refusal's words: the coach's worst case.
    const said = saidOf(run.reps, speaking(FILE, LUNGE)).map((s) => s.words);
    expect([label, run.count, made, said]).toEqual([label, reps, [], []]);
    expect(run.reps.filter((r) => r.verdict === "counted").map((r) => r.side)).toEqual(v.entry.sides);
    // And the whole coach, the set's own target: the count, praise for form it saw done right, a push when a rep slows.
    const coach = new Coach(speaking(FILE, LUNGE), coachWords(readVoice()));
    let count = 0;
    const kinds = run.reps.flatMap((r) => {
      if (r.verdict === "counted") count += 1;
      const say = coach.rep(r, count, reps);
      return say === null ? [] : [say.kind];
    });
    expect([label, kinds.filter((k) => k !== "count" && k !== "good form" && k !== "keep pushing")]).toEqual([label, []]);
  });

  // The movements a split stance could be mistaken in: squats, a man standing on one leg at a chair from a phone on the floor,
  // and step-ups, one leg straight on the box and the other bent. Every other movement of Kd's folders, under the lunge's
  // numbers and every set made with one person left out, is movementKinds.test.ts's: each 0, nothing said.
  it.each([
    ["squat_reference", "the squat's own reference, side on"],
    ["smith_squat_3", "the Smith machine squat's reference, half turned"],
    ["prisoner_squat_1", "a prisoner squat, facing the phone"],
    ["usual_v09", "a man at a chair, one leg lifted and bent, the phone on the floor"],
    ["step_up_dumbbell", "dumbbell step-ups, side on"],
    ["fresh_step_up_dumbbell_0", "dumbbell step-ups, side on"],
    ["fresh_step_up_dumbbell_1", "dumbbell step-ups, half turned"],
  ])("%s (%s) counts 0 as a split squat, and is told nothing", (label) => {
    const run = runMovement(LUNGE, videoOf(label).video, FILE);
    const said = saidOf(run.reps, speaking(FILE, LUNGE)).map((s) => s.words);
    expect([label, run.count, run.reps.filter((r) => r.reason !== null).map((r) => r.reason), said]).toEqual([label, 0, [], []]);
  });
});

describe("a rep starts from the split stance too (54g): the straighter knee, the back one bent", () => {
  /** A body read with only these measures, each on the picture. */
  const body = (readings: Readonly<Record<string, number | null>>): MeasuredBody =>
    ({ readings: new Map(Object.entries(readings).map(([k, v]) => [k, { flat: v, world: null }])) }) as unknown as MeasuredBody;

  it.each([
    ["both knees straight", { "left knee": 172, "right knee": 168 }, 172],
    ["a split stance: the front knee nearly straight, the back one bent", { "left knee": 124, "right knee": 164 }, 164],
    ["one knee not seen: the other alone", { "left knee": null, "right knee": 150 }, 150],
    ["neither seen: nothing decided", { "left knee": null, "right knee": null }, null],
  ] as const)("\"most\" reads the largest of the measures it names: %s", (_what, readings, most) => {
    expect(readPosition({ kind: "most", measures: ["left knee", "right knee"] }, body(readings))).toBe(most);
  });

  it("the lunge stands ready on its straighter knee at the usual 160, and an upright trunk", () => {
    expect(LUNGE.ready.map((r) => [r.read, r.atLeast ?? null, r.atMost ?? null])).toEqual([
      [{ kind: "most", measures: ["left knee", "right knee"] }, 160, null],
      [{ kind: "value", measures: ["trunk lean"] }, null, 20],
    ]);
  });

  it("read on the mean of both knees, as before 54g, the reference counts nothing: its back knee stays bent between reps", () => {
    const mean: Movement = { ...LUNGE, ready: LUNGE.ready.map((r, k) => (k === 0 ? { ...r, read: { kind: "value", measures: ["left knee", "right knee"] } } : r)) };
    expect(runMovement(mean, videoOf("fresh_split_squat_smith_2").video).count).toBe(0);
    expect(runMovement(LUNGE, videoOf("fresh_split_squat_smith_2").video).count).toBe(3);
  });
});

describe("what it checks, and why the rest is not checked", () => {
  it("it sits on the lunge's movement and checks the lunge's lean side on, to the plate lunge's line", () => {
    expect(exercisesOf(LUNGE).map((f) => f.id)).toEqual(["barbell_forward_lunge", "dumbbell_reverse_lunge", "kettlebell_forward_lunge", "smith_machine_split_squat", "weight_plate_forward_lunge"]);
    expect(checkedOf(FILE).map((m) => [m.id, m.view])).toEqual([["lean_forward", "side"]]);
    const setting = VIDEOS.filter((v) => v.entry.movement === "lunge" && v.video.sets);
    const line = (file: ExerciseCamera): number | undefined => fitForm(LUNGE, file, setting).find((f) => f.mistake === "lean_forward")?.bound;
    expect([line(FILE), checkedOf(FILE)[0]?.atMost]).toEqual([47, 47]);
    expect(line(FILE)).toBe(line(PLATE_LUNGE));
  });

  it("from its three videos, the reference among them, the lean is never read: none stands side on enough at the bottom, so the camera counts and says nothing of it", () => {
    for (const [label] of SPLIT_SQUATS) {
      const run = runMovement(LUNGE, videoOf(label).video, FILE);
      const counted = run.reps.filter((r) => r.verdict === "counted");
      expect([label, counted.map((r) => r.form.map((f) => `${f.mistake} ${f.status}`))]).toEqual([label, counted.map(() => ["lean_forward unseen"])]);
      for (const r of counted) expect(r.turn).toBeGreaterThan(0.57);
    }
  });

  it("its how-to is the voice's own line, which this file says", () => {
    const line = readVoice().lines.find((l) => l.id === "how_smith_split_squat");
    expect(line?.wordings).toEqual([FILE.cue?.words]);
    expect(FILE.cue?.words).toBe("Front foot forward, back heel up. Lower your hips straight down, chest up.");
  });
});

// The research file's own list, as Kd's PDF writes it (read with pdftotext, 2026-12-03), against the id the camera file
// keeps it under: one mistake has one id and one name in every exercise (squatFamily.test.ts holds it for every camera
// file). Three are two each, as the Smith machine squat splits them: the lean and the hips rising first, the safety stops and
// the hooks, rushing and a bounce.
describe("every mistake of the research file is in its camera file, each marked", () => {
  const table = [
    ["Front foot directly under the bar", "front_foot_under_bar", "not checked"],
    ["Stance too long", "stance_too_long", "not checked"],
    ["Stance too short", "stance_too_short", "not checked"],
    ["Feet on a tightrope", "feet_in_line", "not checked"],
    ["Weight shifting onto the back leg", "weight_on_back_leg", "cannot see"],
    ["Pushing hard off the back foot", "back_foot_push", "cannot see"],
    ["Front heel lifting", "front_heel_lifts", "cannot see"],
    ["Front knee caving inward", "knees_cave_in", "not checked"],
    ["Leaning too far forward or letting the hips shoot up first", "lean_forward", "checked"],
    ["Leaning too far forward or letting the hips shoot up first", "hips_rise_first", "not checked"],
    ["Over-arching the lower back at the bottom", "back_arches", "cannot see"],
    ["Back knee slamming into the floor", "knee_slams", "cannot see"],
    ["Safety stops not set or hooks not locked", "safety_stops", "cannot see"],
    ["Safety stops not set or hooks not locked", "hooks_not_turned", "cannot see"],
    ["Weights too heavy", "too_heavy", "cannot see"],
    ["Rushing the reps or bouncing out of the bottom", "rushing", "not checked"],
    ["Rushing the reps or bouncing out of the bottom", "bounce", "cannot see"],
    ["Locking the knees hard at the top", "knees_lock", "cannot see"],
    ["Holding your breath for too long", "breath_held", "cannot see"],
    ["Switching legs mid-set without racking", "switch_legs_mid_set", "cannot see"],
  ] as const;

  it("its seventeen, three of them two each in the camera's list as in the Smith machine squat's, each with its research file's words and the camera's mark", () => {
    expect(new Set(table.map(([title]) => title)).size).toBe(17);
    expect(FILE.mistakes.map((m) => [m.id, m.camera]).sort()).toEqual(table.map(([, id, camera]) => [id, camera]).sort());
    for (const [title, id] of table) expect([id, FILE.mistakes.find((m) => m.id === id)?.source.includes(title)]).toEqual([id, true]);
    // The two marks a member sees beside each (Kd, 2026-11-23).
    expect(FILE.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").length).toBe(1);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its
// merge on, any change to it or its movement raises its version here. Version 2 (54k-i): the lunge's "legs split" at 29, half way to
// a half-turned PVC front squat whose shins read 19.5 apart. Version 3 (54s-ii): at 31, half way to a thruster's squat whose shins
// read 25.2 apart beside a caption printed on the floor. Version 4 (54t-ii): the lunge's arms stay low and its hands climb little,
// so that a clean's catch, the feet apart under the bar, is no lunge.
describe("its camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it("smith_machine_split_squat, on the lunge: its file and its movement's are what version 6 was made from: change either and raise it here", () => {
    const made = createHash("sha256").update(text("exercises/smith_machine_split_squat.json")).update(text("movements/lunge.json")).digest("hex");
    expect([FILE.version, made]).toEqual([6, "d5fb53bd6f8fa1c672a99d05569a5d98a580b205dafc1f61670df47bd2a22853"]);
  });
});
