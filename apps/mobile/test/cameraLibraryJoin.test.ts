import { describe, expect, it } from "vitest";
import { CAMERA_EXERCISES, cameraFileOf, cameraFor, type CameraExercise } from "../src/camera/cameraExercises";
import { readFiles, readHeard } from "../../../packages/movement/scripts/voiceLines";
import { checkedOf } from "@app/movement";
import { NAME, exerciseVoiceOf } from "@app/shared";
import { tryClipOf } from "../src/camera/tryHowTos";
import { inNearHand } from "../src/camera/setUpGuide";
import { VOICE, fileOf } from "../src/camera/voice";
import { countedBy } from "../src/library/filters";
import { COUNTED_WORDS } from "../src/library/words";
import { realLibrary } from "./realLibrary";

// Where the Library meets the camera (ROADMAP Stage 5 65a; spec Part 2 §13.3): the squat's family in the Library, each
// exercise's Start and the workout's camera opening exercise folder 1's rules for it.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a member opens one exercise and is shown another's clip, or is counted
// and coached by another exercise's camera rules (Sumo Squat judged as a Squat), and so copies the wrong movement or is told
// to change good form. That comes first, against the real Library files and the real camera files, whatever their number.

const LIBRARY = realLibrary();
const libraryIds = new Set(LIBRARY.map((e) => e.id));
/** Whether the exercise's own camera file checks a mistake (a form score it gives either way, 65i-a). */
const checks = (e: CameraExercise): boolean => checkedOf(e.camera).length > 0;

describe("65a, the worst thing: each Library exercise opens its own camera rules, never another's", () => {
  it.each([
    ["prisoner_squat", "prisoner-squat"],
    ["sumo_squat", "sumo-squat"],
    ["squat_jump", "squat-jump"],
    ["squat_jack", "squat-jack"],
    ["squat", "squat"],
  ])("%s opens its own camera file, which names it", (libraryId, key) => {
    const camera = cameraFor(libraryId, "reps");
    expect(camera?.key).toBe(key);
    expect(camera?.camera?.id).toBe(libraryId);
    expect(cameraFileOf(libraryId)?.id).toBe(libraryId);
  });

  it("every camera exercise that names a Library exercise names a real one, measured the same way, and a camera file names that same exercise", () => {
    const named = CAMERA_EXERCISES.filter((e) => e.libraryId !== null);
    for (const e of named) {
      const entry = LIBRARY.find((l) => l.id === e.libraryId);
      expect(entry, `${e.key} names ${String(e.libraryId)}, which the Library does not hold`).toBeDefined();
      expect(entry?.set.measuredIn, e.key).toBe(e.measuredIn);
      if (e.camera !== null) expect(e.camera.id, e.key).toBe(e.libraryId);
    }
  });

  it("a joined exercise with camera data shows its camera file's mistakes, the same ids in the same order, never a list of its own (spec §13.3)", () => {
    const joined = CAMERA_EXERCISES.filter((e) => e.libraryId !== null && e.camera !== null);
    expect(joined.map((e) => e.libraryId)).toEqual(
      expect.arrayContaining([
        "squat",
        "prisoner_squat",
        "sumo_squat",
        "squat_jump",
        "squat_jack",
        "smith_machine_squat",
        "smith_machine_hip_thrust",
        "smith_machine_split_squat",
        "smith_machine_standing_calf_raise",
        "calf_raise",
        "standing_dumbbell_calf_raise",
        "dumbbell_romanian_deadlift",
        "barbell_curl",
      ]),
    );
    for (const e of joined) {
      const page = LIBRARY.find((l) => l.id === e.libraryId)?.text.en.mistakes.map((m) => m.id);
      expect(page, String(e.libraryId)).toEqual(e.camera?.mistakes.map((m) => m.id));
    }
  });

  it("a Library exercise whose camera file says how to do it has the coach say it in a workout's rest, later ones too (53j)", () => {
    const files = readFiles().exercises.filter((e) => e.cue !== undefined && libraryIds.has(e.id));
    expect(files.length).toBeGreaterThan(10);
    const heard = readHeard();
    if (heard === null) throw new Error("nothing recorded");
    for (const e of files) {
      const file = exerciseVoiceOf(heard, e.id, e.cue?.words ?? null)?.howTo;
      expect(heard.clips.find((c) => `${c.sha256}.m4a` === file)?.words, e.id).toBe(e.cue?.words);
    }
  });

  it("every Library exercise has its name recorded for the coach, and no name is of an exercise that is not (53j)", () => {
    expect(LIBRARY.filter((e) => !VOICE.lines.some((l) => l.id === `${NAME}${e.id}`)).map((e) => `${e.id}: record its name (a "${NAME}${e.id}" line in packages/movement/voice/lines.json)`)).toEqual([]);
    const known = new Set([...LIBRARY.map((e) => e.id), ...readFiles().exercises.map((e) => e.id)]);
    expect(VOICE.lines.filter((l) => l.when === "name" && !known.has(l.id.slice(NAME.length))).map((l) => l.id)).toEqual([]);
  });

  // 53k's review, T1: a name line recorded for one exercise with another's name would be said just before the lift.
  it("the name the coach says is the exercise's own, as it is written in the Library and in Try the camera", () => {
    /** Written one way and said another, so that the voice says it right: each looked at by hand. */
    const SAID_AS: Readonly<Record<string, string>> = {
      "45-Degree Hip Extension": "Forty-five degree hip extension.",
      "Standing EZ-Bar Curl": "Standing easy bar curl.",
      "EZ-Bar Preacher Curl": "Easy bar preacher curl.",
      "Lying EZ-Bar Triceps Extension": "Lying easy bar triceps extension.",
    };
    const plain = (words: string): string => words.toLowerCase().replace(/[^a-z0-9]/g, "");
    const written = [
      ...LIBRARY.map((e) => [e.id, e.text.en.name] as const),
      ...CAMERA_EXERCISES.flatMap((e) => (e.camera === null ? [] : [[e.camera.id, e.name] as const])),
    ];
    expect(written.length).toBeGreaterThan(LIBRARY.length + 60);
    const wrong = written.flatMap(([id, name]) => {
      const said = VOICE.lines.find((l) => l.id === `${NAME}${id}`)?.wordings[0] ?? "nothing";
      return plain(said) === plain(SAID_AS[name] ?? name) ? [] : [`${id} is written "${name}" and said "${said}": record its name again, or where it is only said another way, add it to SAID_AS`];
    });
    expect(wrong).toEqual([]);
  });

  it("Try the camera says the how-to of the exercise being tried, by its own line's clip, and nothing where it has none (53k's review, T3)", () => {
    // Every how-to line a number of its own.
    const built = Object.fromEntries(VOICE.lines.filter((l) => l.id.startsWith("how_")).map((l, i) => [l.id, [1000 + i]]));
    const tried = CAMERA_EXERCISES.flatMap((e) => (e.camera?.cue === undefined ? [] : [e.camera.cue.words]));
    expect(tried.length).toBeGreaterThan(60);
    for (const words of tried) {
      const line = VOICE.lines.find((l) => l.wordings[0] === words);
      const say = { words, kind: "how to", times: 0, t: 0 } as const;
      expect(tryClipOf(say, built)?.from, words).toBe(built[line?.id ?? ""]?.[0]);
      expect(tryClipOf(say, null), words).toBeNull();
    }
  });

  it("the player is handed the exercise's downloaded file, one of the app's own for a shared line, and nothing for a clip nobody has (T2)", () => {
    const own = { rest: [7, 8], how_squat: [9] };
    expect(fileOf({ id: "name_squat", index: 0, from: "file:///kept/name.m4a" }, own)).toBe("file:///kept/name.m4a");
    expect(fileOf({ id: "how_squat", index: 0, from: "file:///kept/how.m4a" }, own)).toBe("file:///kept/how.m4a");
    expect(fileOf({ id: "rest", index: 1 }, own)).toBe(8);
    expect(fileOf({ id: "name_squat", index: 0 }, own)).toBeUndefined();
    expect(fileOf({ id: "rest", index: 5 }, own)).toBeUndefined();
  });

  it("no two camera exercises name one Library exercise, so the first found is never a stand-in for the right one", () => {
    const ids = CAMERA_EXERCISES.flatMap((e) => (e.libraryId === null ? [] : [e.libraryId]));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("a camera file whose exercise the Library holds is joined to it: none is left only in Try the camera", () => {
    const unjoined = CAMERA_EXERCISES.filter((e) => e.camera !== null && e.libraryId === null && libraryIds.has(e.camera.id)).map((e) => e.key);
    expect(unjoined).toEqual([]);
  });

  it("each of the squat's family shows its own clip and picture, none shared with another exercise", () => {
    const family = ["squat", "prisoner_squat", "sumo_squat", "squat_jump", "squat_jack"].map((id) => LIBRARY.find((e) => e.id === id));
    const files = family.flatMap((e) => [e?.clip?.file, e?.picture?.file]);
    expect(files.every((f) => typeof f === "string")).toBe(true);
    const everyFile = LIBRARY.flatMap((e) => [e.clip?.file, e.picture?.file]).filter((f): f is string => typeof f === "string");
    expect(new Set(everyFile).size).toBe(everyFile.length);
  });

  it("the camera coaches the prisoner and sumo squats and only counts the two jumps, as their camera files say", () => {
    const level = (id: string) => {
      const e = cameraFor(id, "reps");
      return e === null ? "hand" : checks(e) ? "coaches" : "counts";
    };
    expect(["prisoner_squat", "sumo_squat", "squat_jump", "squat_jack"].map(level)).toEqual(["coaches", "coaches", "counts", "counts"]);
  });

  it("65b, the worst thing: each Smith machine exercise and each of the three calf raises opens its own camera file, never a twin's", () => {
    const pairs = [
      ["smith_machine_squat", "smith-squat"],
      ["smith_machine_hip_thrust", "smith-hip-thrust"],
      ["smith_machine_split_squat", "smith-split-squat"],
      ["smith_machine_standing_calf_raise", "smith-calf-raise"],
      ["calf_raise", "calf-raise"],
      ["standing_dumbbell_calf_raise", "dumbbell-calf-raise"],
    ] as const;
    for (const [libraryId, key] of pairs) {
      expect(LIBRARY.find((l) => l.id === libraryId)?.id, `${libraryId} is in the Library`).toBe(libraryId);
      expect([cameraFor(libraryId, "reps")?.key, cameraFor(libraryId, "reps")?.camera?.id, cameraFileOf(libraryId)?.id], libraryId).toEqual([key, libraryId, libraryId]);
    }
  });

  it("65b: the Smith machine squat and split squat are coached, the hip thrust and the three calf raises only counted, as their camera files say", () => {
    const level = (id: string) => {
      const e = cameraFor(id, "reps");
      return e === null ? "hand" : checks(e) ? "coaches" : "counts";
    };
    const ids = ["smith_machine_squat", "smith_machine_split_squat", "smith_machine_hip_thrust", "smith_machine_standing_calf_raise", "calf_raise", "standing_dumbbell_calf_raise"];
    expect(ids.map(level)).toEqual(["coaches", "coaches", "counts", "counts", "counts", "counts"]);
  });

  it("65b: each new page shows its own clip and picture, and no two calf raises share a name, an other name, a clip or a picture", () => {
    const ids = ["smith_machine_squat", "smith_machine_hip_thrust", "smith_machine_split_squat", "smith_machine_standing_calf_raise", "calf_raise"];
    for (const id of ids) {
      const e = LIBRARY.find((l) => l.id === id);
      expect([typeof e?.clip?.file, typeof e?.picture?.file], id).toEqual(["string", "string"]);
    }
    // Twelve files for the five new pages and the dumbbell calf raise, every one of them different.
    const files = [...ids, "standing_dumbbell_calf_raise"].flatMap((id) => {
      const e = LIBRARY.find((l) => l.id === id);
      return [e?.clip?.file, e?.picture?.file];
    });
    expect(files.every((f) => typeof f === "string")).toBe(true);
    expect(new Set(files).size).toBe(12);
    const calves = ["smith_machine_standing_calf_raise", "calf_raise", "standing_dumbbell_calf_raise"].map((id) => LIBRARY.find((l) => l.id === id));
    const names = calves.flatMap((e) => [e?.text.en.name, ...(e?.text.en.otherNames ?? [])].map((n) => n?.toLowerCase()));
    expect(new Set(names).size).toBe(names.length);
  });

  // 65c: eight squats and five lunges and step-ups, many of them one movement with other equipment, so a mixed-up join would
  // still look right on the page and count.
  const SIXTY_FIVE_C = [
    ["barbell_back_squat", "back-squat", "Barbell Back Squat", "coaches"],
    ["barbell_front_squat", "front-squat", "Barbell Front Squat", "coaches"],
    ["barbell_overhead_squat", "overhead-squat", "Barbell Overhead Squat", "coaches"],
    ["barbell_zercher_squat", "zercher-squat", "Barbell Zercher Squat", "coaches"],
    ["kettlebell_front_squat", "kettlebell-front-squat", "Kettlebell Front Squat", "coaches"],
    ["pvc_front_squat", "pvc-front-squat", "PVC Front Squat", "coaches"],
    ["pvc_overhead_squat", "pvc-overhead-squat", "PVC Overhead Squat", "coaches"],
    ["weight_plate_goblet_squat", "plate-goblet-squat", "Plate Goblet Squat", "coaches"],
    ["barbell_forward_lunge", "barbell-forward-lunge", "Barbell Forward Lunge", "coaches"],
    ["dumbbell_reverse_lunge", "dumbbell-reverse-lunge", "Dumbbell Reverse Lunge", "coaches"],
    ["kettlebell_forward_lunge", "kettlebell-forward-lunge", "Kettlebell Forward Lunge", "coaches"],
    ["weight_plate_forward_lunge", "plate-lunge", "Plate Forward Lunge", "coaches"],
    ["dumbbell_step_up", "dumbbell-step-up", "Dumbbell Step-Up", "counts"],
  ] as const;

  it.each(SIXTY_FIVE_C)("65c, the worst thing: %s opens its own camera file, never a twin's with other equipment", (libraryId, key, name, level) => {
    const page = LIBRARY.find((l) => l.id === libraryId);
    expect(page?.text.en.name, `${libraryId} is in the Library`).toBe(name);
    const e = cameraFor(libraryId, "reps");
    expect([e?.key, e?.name, e?.camera?.id, cameraFileOf(libraryId)?.id, e === null ? "hand" : checks(e) ? "coaches" : "counts"]).toEqual([key, name, libraryId, libraryId, level]);
  });

  // 65d: seven deadlifts are one movement with other equipment, three hip thrusts another and two sit-ups a third, so a mixed-up join
  // would still look right on the page and count.
  const SIXTY_FIVE_D = [
    ["barbell_good_morning", "good-morning", "Barbell Good Morning", "counts"],
    ["barbell_hip_thrust", "barbell-hip-thrust", "Barbell Hip Thrust", "counts"],
    ["barbell_rack_pull", "rack-pull", "Barbell Rack Pull", "counts"],
    ["barbell_romanian_deadlift", "barbell-romanian-deadlift", "Barbell Romanian Deadlift", "counts"],
    ["conventional_barbell_deadlift", "conventional-deadlift", "Conventional Barbell Deadlift", "counts"],
    ["decline_sit_up", "decline-sit-up", "Decline Sit-Up", "counts"],
    ["dumbbell_hip_thrust", "dumbbell-hip-thrust", "Dumbbell Hip Thrust", "counts"],
    ["hip_extension_45_degree", "hip-extension", "45-Degree Hip Extension", "coaches"],
    ["kettlebell_deadlift", "kettlebell-deadlift", "Kettlebell Deadlift", "counts"],
    ["pvc_snatch_grip_deadlift", "pvc-snatch-grip-deadlift", "PVC Snatch-Grip Deadlift", "counts"],
    ["sumo_barbell_deadlift", "sumo-deadlift", "Sumo Barbell Deadlift", "counts"],
    ["weight_plate_sit_up", "weighted-sit-up", "Weighted Sit-Up", "counts"],
  ] as const;

  it.each(SIXTY_FIVE_D)("65d, the worst thing: %s opens its own camera file, never a twin's with other equipment", (libraryId, key, name, level) => {
    const page = LIBRARY.find((l) => l.id === libraryId);
    expect(page?.text.en.name, `${libraryId} is in the Library`).toBe(name);
    const e = cameraFor(libraryId, "reps");
    expect([e?.key, e?.name, e?.camera?.id, cameraFileOf(libraryId)?.id, e === null ? "hand" : checks(e) ? "coaches" : "counts"]).toEqual([key, name, libraryId, libraryId, level]);
  });

  it("65d: the good morning, the hip extension and the weighted sit-up are the starters of their movements, and no other of the twelve is one", () => {
    expect(SIXTY_FIVE_D.map(([id]) => id).filter((id) => LIBRARY.find((l) => l.id === id)?.starter === true)).toEqual(["barbell_good_morning", "hip_extension_45_degree", "weight_plate_sit_up"]);
  });

  // 65e: four overhead presses are one movement with other equipment, seven bench and floor presses another (three of them the same bar and
  // bench, told apart by the hands alone) and two flies a third, so a mixed-up join would still look right on the page and count.
  const SIXTY_FIVE_E = [
    ["barbell_overhead_press", "barbell-overhead-press", "Barbell Overhead Press", "counts"],
    ["close_grip_kettlebell_floor_press", "kettlebell-floor-press", "Close-Grip Kettlebell Floor Press", "counts"],
    ["decline_barbell_bench_press", "decline-barbell-bench-press", "Decline Barbell Bench Press", "counts"],
    ["decline_dumbbell_bench_press", "decline-dumbbell-bench-press", "Decline Dumbbell Bench Press", "counts"],
    ["decline_dumbbell_chest_fly", "decline-dumbbell-chest-fly", "Decline Dumbbell Chest Fly", "counts"],
    ["dumbbell_shoulder_press", "dumbbell-shoulder-press", "Dumbbell Shoulder Press", "counts"],
    ["flat_bench_press_close_grip", "flat-bench-press-close-grip", "Flat Bench Press, Close Grip", "counts"],
    ["flat_bench_press_medium_grip", "flat-bench-press-medium-grip", "Flat Bench Press, Medium Grip", "counts"],
    ["flat_bench_press_wide_grip", "flat-bench-press-wide-grip", "Flat Bench Press, Wide Grip", "counts"],
    ["incline_barbell_bench_press", "incline-barbell-bench-press", "Incline Barbell Bench Press", "counts"],
    ["incline_dumbbell_chest_fly", "incline-dumbbell-chest-fly", "Incline Dumbbell Chest Fly", "counts"],
    ["kettlebell_overhead_press", "kettlebell-overhead-press", "Kettlebell Overhead Press", "counts"],
    ["weight_plate_front_raise", "plate-front-raise", "Plate Front Raise", "counts"],
    ["weight_plate_overhead_press", "plate-overhead-press", "Plate Overhead Press", "counts"],
  ] as const;

  it.each(SIXTY_FIVE_E)("65e, the worst thing: %s opens its own camera file, never a twin's with other equipment or another grip", (libraryId, key, name, level) => {
    const page = LIBRARY.find((l) => l.id === libraryId);
    expect(page?.text.en.name, `${libraryId} is in the Library`).toBe(name);
    const e = cameraFor(libraryId, "reps");
    expect([e?.key, e?.name, e?.camera?.id, cameraFileOf(libraryId)?.id, e === null ? "hand" : checks(e) ? "coaches" : "counts"]).toEqual([key, name, libraryId, libraryId, level]);
  });

  it("65e: one starter for each of the four movements it brings, the shoulder press, the plate raise, the medium-grip bench press and the incline fly", () => {
    expect(SIXTY_FIVE_E.map(([id]) => id).filter((id) => LIBRARY.find((l) => l.id === id)?.starter === true)).toEqual([
      "dumbbell_shoulder_press",
      "flat_bench_press_medium_grip",
      "incline_dumbbell_chest_fly",
      "weight_plate_front_raise",
    ]);
  });

  // 65f: eight curls are one movement (four of them at the same sloped pad, two of those one arm with the same dumbbell, told apart by the
  // thumb alone) and the triceps extensions another, so a mixed-up join would still look right on the page and count.
  const SIXTY_FIVE_F = [
    ["cable_preacher_curl", "cable-preacher-curl", "Cable Preacher Curl"],
    ["dumbbell_hammer_preacher_curl", "hammer-preacher-curl", "Dumbbell Hammer Preacher Curl"],
    ["dumbbell_overhead_triceps_extension", "overhead-triceps-extension", "Dumbbell Overhead Triceps Extension"],
    ["dumbbell_preacher_curl", "dumbbell-preacher-curl", "Dumbbell Preacher Curl"],
    ["ez_bar_preacher_curl", "ez-bar-preacher-curl", "EZ-Bar Preacher Curl"],
    ["incline_dumbbell_curl", "incline-dumbbell-curl", "Incline Dumbbell Curl"],
    ["incline_dumbbell_triceps_extension", "incline-triceps-extension", "Incline Dumbbell Triceps Extension"],
    ["seated_dumbbell_curl", "seated-dumbbell-curl", "Seated Dumbbell Curl"],
    ["standing_ez_bar_curl", "standing-ez-bar-curl", "Standing EZ-Bar Curl"],
  ] as const;

  it.each(SIXTY_FIVE_F)("65f, the worst thing: %s opens its own camera file, never a twin's at the same pad or with another weight", (libraryId, key, name) => {
    const page = LIBRARY.find((l) => l.id === libraryId);
    expect(page?.text.en.name, `${libraryId} is in the Library`).toBe(name);
    const e = cameraFor(libraryId, "reps");
    expect([e?.key, e?.name, e?.camera?.id, cameraFileOf(libraryId)?.id]).toEqual([key, name, libraryId, libraryId]);
  });

  it("65f: the Lying EZ-Bar Triceps Extension is in the Library and counted by hand (Kd, 2026-12-12): no camera opens for it, a twin's least of all", () => {
    expect(LIBRARY.find((l) => l.id === "lying_ez_bar_triceps_extension")?.text.en.name).toBe("Lying EZ-Bar Triceps Extension");
    expect([cameraFor("lying_ez_bar_triceps_extension", "reps"), cameraFileOf("lying_ez_bar_triceps_extension")]).toEqual([null, null]);
  });

  it("65i-a: every page whose reps the camera counts says form check, since each now gives a form score (Kd, 2026-12-25), and no other page does", () => {
    const camera = LIBRARY.flatMap((l) => {
      const e = cameraFor(l.id, l.set.measuredIn);
      return e === null ? [] : [{ id: l.id, said: COUNTED_WORDS[countedBy(l, { here: true, starterOnly: true })] }];
    });
    expect(camera.length).toBeGreaterThanOrEqual(76);
    expect(camera.filter((c) => c.said !== "Auto rep count & form check")).toEqual([]);
    const byHand = LIBRARY.filter((l) => cameraFor(l.id, l.set.measuredIn) === null);
    expect(byHand.length).toBeGreaterThan(0);
    expect(byHand.map((l) => COUNTED_WORDS[countedBy(l, { here: true, starterOnly: true })]).filter((w) => w !== "Manual tracking")).toEqual([]);
  });

  it("65f: the overhead triceps extension is the starter of its movement, and no other of the ten is one (the curl's is the Barbell Curl)", () => {
    const ten = [...SIXTY_FIVE_F.map(([id]) => id), "lying_ez_bar_triceps_extension"];
    expect(ten.filter((id) => LIBRARY.find((l) => l.id === id)?.starter === true)).toEqual(["dumbbell_overhead_triceps_extension"]);
  });

  // 65g: the fast lifts. Four presses from the rack are one movement, told apart by what the feet and knees do after the drive; the two swings by
  // one hand or two; the two cleans by the weight. A mixed-up join would still look right on the page and still count something.
  const SIXTY_FIVE_G = [
    ["barbell_clean_and_jerk", "barbell-clean-and-jerk", "Barbell Clean and Jerk", "clean-and-jerk"],
    ["barbell_hang_power_clean", "barbell-hang-power-clean", "Barbell Hang Power Clean", "clean"],
    ["barbell_push_jerk", "barbell-push-jerk", "Barbell Push Jerk", "push-press"],
    ["barbell_push_press", "barbell-push-press", "Barbell Push Press", "push-press"],
    ["barbell_sots_press", "barbell-sots-press", "Barbell Sots Press", "sots-press"],
    ["barbell_split_jerk", "barbell-split-jerk", "Barbell Split Jerk", "push-press"],
    ["barbell_sumo_deadlift_high_pull", "barbell-sumo-deadlift-high-pull", "Barbell Sumo Deadlift High Pull", "high-pull"],
    ["barbell_thruster", "barbell-thruster", "Barbell Thruster", "thruster"],
    ["dumbbell_power_clean", "dumbbell-power-clean", "Dumbbell Power Clean", "clean"],
    ["kettlebell_push_press", "kettlebell-push-press", "Kettlebell Push Press", "push-press"],
    ["kettlebell_snatch", "kettlebell-snatch", "Kettlebell Snatch", "kettlebell-snatch"],
    ["kettlebell_thruster", "kettlebell-thruster", "Kettlebell Thruster", "thruster"],
    ["one_handed_kettlebell_swing", "one-handed-kettlebell-swing", "One-Handed Kettlebell Swing", "swing"],
    ["two_handed_kettlebell_swing", "two-handed-kettlebell-swing", "Two-Handed Kettlebell Swing", "swing"],
  ] as const;

  it.each(SIXTY_FIVE_G)("65g, the worst thing: %s opens its own camera file on its own movement, never a twin's", (libraryId, key, name, movement) => {
    const page = LIBRARY.find((l) => l.id === libraryId);
    expect(page?.text.en.name, `${libraryId} is in the Library`).toBe(name);
    const e = cameraFor(libraryId, "reps");
    expect([e?.key, e?.name, e?.camera?.id, cameraFileOf(libraryId)?.id]).toEqual([key, name, libraryId, libraryId]);
    expect(e !== null && "movement" in e.counts ? e.counts.movement.name : null).toBe(movement);
  });

  // 54t-iii: three snatches caught lower or higher, or with a bar or a dumbbell, and a fourth begun on the back: a twin's camera would refuse
  // a proper power snatch for not being a full squat.
  const SNATCHES = [
    ["barbell_power_snatch", "barbell-power-snatch", "Barbell Power Snatch", "snatch"],
    ["barbell_snatch_balance", "barbell-snatch-balance", "Barbell Snatch Balance", "snatch-balance"],
    ["barbell_squat_snatch", "barbell-squat-snatch", "Barbell Squat Snatch", "squat-snatch"],
    ["dumbbell_squat_snatch", "dumbbell-squat-snatch", "Dumbbell Squat Snatch", "squat-snatch"],
  ] as const;

  it.each(SNATCHES)("54t-iii, the worst thing: %s opens its own camera file on its own movement, never a twin's", (libraryId, key, name, movement) => {
    expect(LIBRARY.find((l) => l.id === libraryId)?.text.en.name, `${libraryId} is in the Library`).toBe(name);
    const e = cameraFor(libraryId, "reps");
    expect([e?.key, e?.name, e?.camera?.id, cameraFileOf(libraryId)?.id]).toEqual([key, name, libraryId, libraryId]);
    expect(e !== null && "movement" in e.counts ? e.counts.movement.name : null).toBe(movement);
  });

  it("54t-iii: one starter for each of the three movements it brings (the plan Kd said go to, 2026-12-27)", () => {
    expect(SNATCHES.map(([id]) => id).filter((id) => LIBRARY.find((l) => l.id === id)?.starter === true)).toEqual(["barbell_power_snatch", "barbell_snatch_balance", "dumbbell_squat_snatch"]);
  });

  it("65g: one starter for each of the eight movements it brings (the plan Kd said go to, 2026-12-25)", () => {
    expect(SIXTY_FIVE_G.map(([id]) => id).filter((id) => LIBRARY.find((l) => l.id === id)?.starter === true)).toEqual([
      "barbell_clean_and_jerk",
      "barbell_push_press",
      "barbell_sots_press",
      "barbell_sumo_deadlift_high_pull",
      "dumbbell_power_clean",
      "kettlebell_snatch",
      "kettlebell_thruster",
      "two_handed_kettlebell_swing",
    ]);
  });

  it("65g's review, H1 and T1: the high pull's page, its coach's how-to and its line to count all stop at the upper chest, the elbows at the shoulders", () => {
    // Pulled to the chin the elbows go over the shoulders, which can pinch the joint (Schoenfeld, Kolber and Haimes, 2011).
    const e = cameraFor("barbell_sumo_deadlift_high_pull", "reps");
    const page = LIBRARY.find((l) => l.id === "barbell_sumo_deadlift_high_pull")?.text.en;
    const counts = e !== null && "movement" in e.counts ? e.counts.movement.rules.flatMap((r) => ("short" in r && typeof r.short === "string" ? [r.short] : [])) : [];
    const said = [e?.camera?.cue?.words ?? "", ...counts, ...VOICE.lines.filter((l) => l.id === "pull_to_chest").flatMap((l) => l.wordings)];
    expect(said.filter((w) => /upper chest/.test(w)).length).toBeGreaterThanOrEqual(4);
    expect([...said, ...(page?.steps ?? []), ...(page?.mistakes ?? []).map((m) => m.says)].filter((w) => /\bchin\b|elbows high/i.test(w))).toEqual([]);
    expect(page?.cautions[0]).toMatch(/^Keep your elbows no higher than your shoulders/);
  });

  it("65g: a lift the camera counts only with the weight in the hand nearer the phone is one hand a set, never half each side within one", () => {
    const nearHand = CAMERA_EXERCISES.filter((e) => inNearHand(e.side) && e.libraryId !== null);
    expect(nearHand.map((e) => e.libraryId).sort()).toEqual(["dumbbell_squat_snatch", "kettlebell_snatch", "one_arm_kettlebell_row", "one_handed_kettlebell_swing"]);
    for (const e of nearHand) {
      const set = LIBRARY.find((l) => l.id === e.libraryId)?.set;
      expect([set?.changeHandsEachSet, set?.eachSide, set?.sidesTakeTurns], String(e.libraryId)).toEqual([true, false, false]);
    }
  });

  // 54n-iii: a machine fly and a machine press are both done sat at a machine and look alike from the side: a mixed-up join would count
  // nothing for a member doing it right.
  it.each([
    ["machine_chest_fly", "machine-chest-fly", "Machine Chest Fly", "machine-fly"],
    ["machine_chest_press", "machine-chest-press", "Machine Chest Press", "machine-press"],
  ] as const)("54n-iii, the worst thing: %s opens its own camera file on its own movement, never the other's, and is its movement's starter", (libraryId, key, name, movement) => {
    const page = LIBRARY.find((l) => l.id === libraryId);
    const e = cameraFor(libraryId, "reps");
    expect([page?.text.en.name, page?.starter, e?.key, e?.name, e?.camera?.id, cameraFileOf(libraryId)?.id]).toEqual([name, true, key, name, libraryId, libraryId]);
    expect(e !== null && "movement" in e.counts ? e.counts.movement.name : null).toBe(movement);
  });

  // 65l: the four rows and the burpee. Two rows are done bent over and two sat at a machine, each pair one movement: a mixed-up join would count
  // a member's rows by the other pair's rules, which count nothing of theirs, or show them the other's clip.
  const SIXTY_FIVE_L = [
    ["bar_facing_burpee", "bar-facing-burpee", "Bar-Facing Burpee", "burpee"],
    ["bent_over_barbell_row", "bent-over-barbell-row", "Bent-Over Barbell Row", "bent-over-row"],
    ["one_arm_kettlebell_row", "one-arm-kettlebell-row", "One-Arm Kettlebell Row", "bent-over-row"],
    ["plate_loaded_low_row", "plate-loaded-low-row", "Plate-Loaded Low Row", "seated-row"],
    ["seated_cable_row", "seated-cable-row", "Seated Cable Row", "seated-row"],
  ] as const;

  it.each(SIXTY_FIVE_L)("65l, the worst thing: %s opens its own camera file on its own movement, never another row's", (libraryId, key, name, movement) => {
    expect(LIBRARY.find((l) => l.id === libraryId)?.text.en.name, `${libraryId} is in the Library`).toBe(name);
    const e = cameraFor(libraryId, "reps");
    expect([e?.key, e?.name, e?.camera?.id, cameraFileOf(libraryId)?.id]).toEqual([key, name, libraryId, libraryId]);
    expect(e !== null && "movement" in e.counts ? e.counts.movement.name : null).toBe(movement);
  });

  it("65l: one starter for each of the three movements, the ones their camera jobs chose (Kd's go, 2026-12-28)", () => {
    expect(SIXTY_FIVE_L.map(([id]) => id).filter((id) => LIBRARY.find((l) => l.id === id)?.starter === true)).toEqual(["bar_facing_burpee", "one_arm_kettlebell_row", "seated_cable_row"]);
  });

  it("65l: the kettlebell row's page says how to keep the bell in the hand nearer the phone when hands change: at a bench, turning round is not enough", () => {
    expect(LIBRARY.find((l) => l.id === "one_arm_kettlebell_row")?.text.en.steps.at(-1)).toBe(
      "With the camera, keep the kettlebell in the hand nearer your phone: to change hands, go to the other end of the bench and face the other way. With no bench, just turn round. Check that your phone still sees you.",
    );
  });

  // The first characters of the names of each exercise's clip, picture, small picture and question picture, written here once they were looked
  // at beside its name (the three flat bench presses' questions have no lines, so nothing else tells a twin's apart)
  // (62d, 2026-12-24: all made again with KWAZO on the wall behind the person): a clip swapped with a twin's is caught, and one made
  // again is looked at and written here again.
  const LOOKED_AT: readonly (readonly [string, string, string, string, string])[] = [
    ["bar_facing_burpee", "27b045a0", "6bf3fc04", "05593d56", "5f53a16c"],
    ["barbell_back_squat", "48dd2dde", "fa91a86a", "415bf002", "667a84b6"],
    ["barbell_clean_and_jerk", "8931328a", "ce9fd5b2", "643506a7", "a1cb9c2a"],
    ["barbell_curl", "fdd63094", "10877f0c", "c0864ff9", "37072b58"],
    ["barbell_forward_lunge", "be424aa6", "509760ab", "9e4705e1", "aa8bf96c"],
    ["barbell_front_squat", "484b58f1", "ea6c8b39", "18e0cf71", "ce6dd6d8"],
    ["barbell_good_morning", "3f86290c", "42e2d497", "d3cf4a53", "0b863a74"],
    ["barbell_hang_power_clean", "949e35f5", "18d4bf0b", "a2e65af8", "ab8007b2"],
    ["barbell_hip_thrust", "30cfba3e", "aa372a20", "5da844f4", "569fecc1"],
    ["barbell_overhead_press", "b796aa3e", "765ef765", "329d7db1", "5d433af2"],
    ["barbell_overhead_squat", "0614360d", "c7675ae6", "ee04248b", "037262b8"],
    ["barbell_power_snatch", "aa9c5668", "5ff8599c", "815b7e7a", "9e432edc"],
    ["barbell_push_jerk", "e5bb8ed5", "8c2a2824", "50925e2e", "227e61e0"],
    ["barbell_push_press", "b8995b12", "ba21ce90", "dacd4e92", "358c32ed"],
    ["barbell_rack_pull", "a9141265", "bfe512c9", "16590e85", "473c960c"],
    ["barbell_romanian_deadlift", "3e498d74", "6e88e8b8", "4599dee3", "6fce57ca"],
    ["barbell_snatch_balance", "27c392a8", "e61c34a5", "67db261d", "3cf0aafc"],
    ["barbell_sots_press", "c441acd2", "838b051f", "5f3ffe08", "f8e5f594"],
    ["barbell_split_jerk", "46e9e290", "7f454ad0", "cde0172d", "be16b6d1"],
    ["barbell_squat_snatch", "76d4fd63", "c5e1f7d1", "1cbf4ea7", "87925bae"],
    ["barbell_sumo_deadlift_high_pull", "d43f4a31", "ad7da2db", "56639135", "0507a62c"],
    ["barbell_thruster", "774fa6fc", "8e36584e", "9ebf6223", "6a1df2fd"],
    ["barbell_zercher_squat", "59ec41a7", "8b9144c5", "816553b9", "1e14fda8"],
    ["bent_over_barbell_row", "fc1bc90b", "994a4aa6", "9d93bee3", "3b129da3"],
    ["cable_preacher_curl", "439a875f", "3a3c81ae", "a172a638", "5a7ac0e1"],
    ["calf_raise", "c27ed331", "178e6f4d", "50d51734", "1d733d20"],
    ["close_grip_kettlebell_floor_press", "16239f5a", "36ad44a1", "0d48b948", "dc445046"],
    ["conventional_barbell_deadlift", "252e7af0", "550a335d", "2fd07f57", "c2bcc0a3"],
    ["decline_barbell_bench_press", "3ec9d9d5", "4f24d4c0", "4d50c09b", "dee082bd"],
    ["decline_dumbbell_bench_press", "6069237c", "8cc21d81", "6b16d51f", "94d69547"],
    ["decline_dumbbell_chest_fly", "12c6442f", "7c8e1e89", "657dd899", "1a67acad"],
    ["decline_sit_up", "945eff84", "ddf3e56d", "1bba4b62", "39f82131"],
    ["dumbbell_hammer_preacher_curl", "8bd83b43", "da618afc", "95978b88", "f4d545ef"],
    ["dumbbell_hip_thrust", "7d6af662", "23f4c6d8", "2a6706a2", "a491c2b1"],
    ["dumbbell_overhead_triceps_extension", "c860946c", "53a41e6c", "170ce6b6", "3b93a61d"],
    ["dumbbell_power_clean", "39c92922", "ea93e5ba", "577e6003", "7c33f216"],
    ["dumbbell_preacher_curl", "64238b1b", "295288b0", "4dfcdddd", "55c24918"],
    ["dumbbell_reverse_lunge", "05ede055", "48a23224", "581b8598", "509a492e"],
    ["dumbbell_romanian_deadlift", "90d7747b", "7af3c473", "cd9f24fc", "a81312af"],
    ["dumbbell_shoulder_press", "40fea0ab", "30df5c67", "b9dced67", "ffe9b540"],
    ["dumbbell_squat_snatch", "646c8b0e", "6fa5a75b", "69a6b4f7", "b1ca29d7"],
    ["dumbbell_step_up", "6028b8fe", "95da88e6", "99dfed9f", "d09833dd"],
    ["ez_bar_preacher_curl", "559d15c5", "5fef273a", "6893dc2e", "829f0127"],
    ["flat_bench_press_close_grip", "9cde281e", "9802e063", "74afe1ee", "37d33db1"],
    ["flat_bench_press_medium_grip", "7d26524f", "378e6eec", "1be52031", "d0b52e9b"],
    ["flat_bench_press_wide_grip", "a0dd8ba9", "664cfcf3", "81a38d1e", "0a0780fd"],
    ["hip_extension_45_degree", "24980eee", "3e2c87cc", "6bc4d3ac", "42cb7ce1"],
    ["incline_barbell_bench_press", "a53f7cbb", "d1196d99", "f66328fe", "8f24b2b3"],
    ["incline_dumbbell_chest_fly", "ade47cc4", "2158fb44", "2b5a2e50", "a25e49cb"],
    ["incline_dumbbell_curl", "23d66ecd", "147c311f", "5948f6ff", "16aa0524"],
    ["incline_dumbbell_triceps_extension", "79f4e73c", "690d0beb", "81685c88", "0967b7f8"],
    ["kettlebell_deadlift", "dbcf4e0f", "0cc978c1", "90175759", "d6b6edc6"],
    ["kettlebell_forward_lunge", "7f011eda", "6f6c3796", "aca42722", "ab2cfb2c"],
    ["kettlebell_front_squat", "45b89d45", "027a48e7", "f536fb78", "f6624f73"],
    ["kettlebell_goblet_squat", "468659ba", "4ca91617", "d113d698", "3bbaaa29"],
    ["kettlebell_overhead_press", "f4f24154", "03f00f80", "89ff42f2", "7331b2b9"],
    ["kettlebell_push_press", "a82117d9", "3682b073", "111d5631", "f1381fb5"],
    ["kettlebell_snatch", "1854b754", "9f039864", "4bfff646", "c35b5368"],
    ["kettlebell_thruster", "591e0a9f", "bd5c7a13", "f6eb45a9", "a5d962c5"],
    ["lying_ez_bar_triceps_extension", "5cd5c38a", "3863d148", "5a1af623", "3ec90be9"],
    ["machine_chest_fly", "8b2a5aa7", "5087dc35", "f84f55c4", "8fbf6554"],
    ["machine_chest_press", "08e8a4c9", "9bb201d1", "8b6d1860", "9f40a028"],
    ["one_arm_kettlebell_row", "66302cdb", "a40ba584", "a4215581", "9a115de1"],
    ["one_handed_kettlebell_swing", "e4f2ad8b", "8820fd6d", "5041f2f6", "08b87779"],
    ["plate_loaded_low_row", "3aaf6d1c", "1af611e6", "826dbe82", "b2adb895"],
    ["prisoner_squat", "d563ad5a", "894897f8", "a7bbdf7e", "377a0d79"],
    ["pvc_front_squat", "11dfe689", "e685105c", "6bf8df17", "88239c2f"],
    ["pvc_overhead_squat", "762a89f7", "986f2b2a", "f1d9aec6", "bc3973e9"],
    ["pvc_snatch_grip_deadlift", "451c769c", "04a4377a", "48b853a7", "02e81c67"],
    ["seated_cable_row", "8b6c7531", "88a17ffb", "c29e5c8e", "d5cdb7a3"],
    ["seated_dumbbell_curl", "6be5d2f1", "96d9d671", "38462291", "3e67a75b"],
    ["smith_machine_hip_thrust", "d4185819", "e2aebde1", "96f395b7", "6409ffea"],
    ["smith_machine_split_squat", "82777de5", "35e35967", "cc668859", "5404a9d5"],
    ["smith_machine_squat", "5bb9c289", "cd7a34ea", "bf5a7563", "53535548"],
    ["smith_machine_standing_calf_raise", "09d74c68", "ae9d58a2", "4bbfad32", "349b49dc"],
    ["squat", "3bf8c46d", "1b9cf02c", "2ecb7005", "3f39425c"],
    ["squat_jack", "4fd0fc13", "b74a75eb", "0c6cfae3", "8083df72"],
    ["squat_jump", "64f5369d", "18bc95b8", "c3db66ea", "70ddcb65"],
    ["standing_dumbbell_calf_raise", "5a623201", "c2cbb513", "e9183ac8", "84ffbc71"],
    ["standing_ez_bar_curl", "71af841d", "573855f9", "06799415", "31300a20"],
    ["sumo_barbell_deadlift", "438d97b0", "19281468", "d7369207", "7d82d3ac"],
    ["sumo_squat", "bb864771", "f9aec100", "5381de9d", "44fdc8dc"],
    ["two_handed_kettlebell_swing", "d455947e", "f81d5d61", "1512ccf3", "4663464a"],
    ["weight_plate_forward_lunge", "55112e94", "675878d1", "7a12a155", "344e3701"],
    ["weight_plate_front_raise", "14c2540e", "4c7ae9e0", "c8865aa1", "4c0a80e0"],
    ["weight_plate_goblet_squat", "1529031d", "78e82261", "c4177745", "9c468c9d"],
    ["weight_plate_overhead_press", "86f03f64", "984bfece", "0b2c740a", "1edc59a5"],
    ["weight_plate_sit_up", "3594ce82", "32760d4d", "71d78473", "96e95054"],
  ];

  it("the worst thing: every exercise with a clip shows its own clip, picture, small picture and question picture, no two the same", () => {
    const shown = LIBRARY.filter((e) => (e.clip ?? null) !== null);
    const files = shown.flatMap((e) => [e.clip?.file, e.picture?.file, e.picture?.small?.file, e.tracked?.file]);
    expect(files.filter((f) => typeof f !== "string")).toEqual([]);
    expect(new Set(files).size).toBe(4 * LOOKED_AT.length);
    const byId = (a: readonly string[], b: readonly string[]) => (a[0] ?? "").localeCompare(b[0] ?? "");
    expect(shown.map((e) => [e.id, e.clip?.file.slice(0, 8) ?? "", e.picture?.file.slice(0, 8) ?? "", e.picture?.small?.file.slice(0, 8) ?? "", e.tracked?.file.slice(0, 8) ?? ""]).sort(byId)).toEqual(LOOKED_AT.map((row) => [...row]).sort(byId));
  });

  it("65c: the Dumbbell Step-Up is the starter of its movement, and no other of the thirteen is one (their movements have theirs)", () => {
    expect(SIXTY_FIVE_C.map(([id]) => id).filter((id) => LIBRARY.find((l) => l.id === id)?.starter === true)).toEqual(["dumbbell_step_up"]);
  });

  it("54m-i: the Library's Barbell Curl opens its own camera file, which coaches since 54m-i-b (its elbows), its page showing that file's six mistakes", () => {
    const e = cameraFor("barbell_curl", "reps");
    expect([e?.key, e?.camera?.id, e === null ? "hand" : checks(e) ? "coaches" : "counts"]).toEqual(["barbell-curl", "barbell_curl", "coaches"]);
    expect(LIBRARY.find((l) => l.id === "barbell_curl")?.text.en.mistakes.map((m) => m.id)).toEqual(e?.camera?.mistakes.map((m) => m.id));
    expect(e?.camera?.mistakes).toHaveLength(6);
  });

  it("54l: the Library's Dumbbell Romanian Deadlift opens its own camera file, which counts, its page showing that file's seven mistakes", () => {
    const e = cameraFor("dumbbell_romanian_deadlift", "reps");
    expect([e?.key, e?.camera?.id, e === null ? "hand" : checks(e) ? "coaches" : "counts"]).toEqual(["dumbbell-romanian-deadlift", "dumbbell_romanian_deadlift", "counts"]);
    expect(LIBRARY.find((l) => l.id === "dumbbell_romanian_deadlift")?.text.en.mistakes.map((m) => m.id)).toEqual(e?.camera?.mistakes.map((m) => m.id));
    expect(e?.camera?.mistakes).toHaveLength(7);
  });

  it("the Library's Standing Dumbbell Calf Raise opens its camera, which counts (54h's review, H2): never only in Try the camera", () => {
    const e = cameraFor("standing_dumbbell_calf_raise", "reps");
    expect([e?.key, e === null ? "hand" : checks(e) ? "coaches" : "counts"]).toEqual(["dumbbell-calf-raise", "counts"]);
    expect(LIBRARY.find((l) => l.id === "standing_dumbbell_calf_raise")?.text.en.mistakes.map((m) => m.id)).toEqual(e?.camera?.mistakes.map((m) => m.id));
  });
});
