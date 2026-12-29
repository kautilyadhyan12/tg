import { readPhoneLibrary, type PhoneLibraryEntry } from "@app/shared";
import { describe, expect, it } from "vitest";
import { CAMERA_EXERCISES, cameraFor, cameraHere, cameraLocked, cameraWithPro, type CameraReach } from "../src/camera/cameraExercises";
import { countedBy } from "../src/library/filters";
import { realLibrary } from "./realLibrary";

// The camera's starter exercises (ROADMAP Stage 5 21e-iv-b; Kd, rulings/2026-12-14-21e-iv-b.md): on the free plan the camera
// counts one starter exercise of each movement, marked on its Library file; on KWAZO Pro, a paying business's plan, and
// while the plan is not known, every exercise it counts. A rule that decides what a person gets, so it is tested over every
// real Library file and every kind of person before anything else.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: Ravi pays for KWAZO Pro and the camera no longer counts his Sumo
// Squat; or he opens the app with no signal at the gym and his camera is gone. Those come first.

const LIBRARY = realLibrary();
const PRO: CameraReach = { here: true, starterOnly: false };
const NOT_KNOWN: CameraReach = { here: true, starterOnly: false };
const FREE: CameraReach = { here: true, starterOnly: true };
const NO_CAMERA: CameraReach = { here: false, starterOnly: false };

/** Kd's starters, one of each movement the Library holds: his eight of 2026-12-14, the Dumbbell Step-Up of 65c, 65d's three, 65e's four, 65f's one, 65g's eight, 54n-iii's two, 54t-iii's three and 65l's three. */
const KDS_STARTERS = ["bar_facing_burpee", "barbell_clean_and_jerk", "barbell_curl", "barbell_good_morning", "barbell_power_snatch", "barbell_push_press", "barbell_snatch_balance", "barbell_sots_press", "barbell_sumo_deadlift_high_pull", "calf_raise", "dumbbell_overhead_triceps_extension", "dumbbell_power_clean", "dumbbell_romanian_deadlift", "dumbbell_shoulder_press", "dumbbell_squat_snatch", "dumbbell_step_up", "flat_bench_press_medium_grip", "hip_extension_45_degree", "incline_dumbbell_chest_fly", "kettlebell_snatch", "kettlebell_thruster", "machine_chest_fly", "machine_chest_press", "one_arm_kettlebell_row", "seated_cable_row", "smith_machine_hip_thrust", "smith_machine_split_squat", "squat", "squat_jack", "squat_jump", "two_handed_kettlebell_swing", "weight_plate_front_raise", "weight_plate_sit_up"];
/** The rest the camera counts, by hand on the free plan. */
const BY_HAND_ON_FREE = [
  "barbell_back_squat",
  "barbell_forward_lunge",
  "barbell_front_squat",
  "barbell_hang_power_clean",
  "barbell_hip_thrust",
  "barbell_overhead_press",
  "barbell_overhead_squat",
  "barbell_push_jerk",
  "barbell_rack_pull",
  "barbell_romanian_deadlift",
  "barbell_split_jerk",
  "barbell_squat_snatch",
  "barbell_thruster",
  "barbell_zercher_squat",
  "bent_over_barbell_row",
  "cable_preacher_curl",
  "close_grip_kettlebell_floor_press",
  "conventional_barbell_deadlift",
  "decline_barbell_bench_press",
  "decline_dumbbell_bench_press",
  "decline_dumbbell_chest_fly",
  "decline_sit_up",
  "dumbbell_hammer_preacher_curl",
  "dumbbell_hip_thrust",
  "dumbbell_preacher_curl",
  "dumbbell_reverse_lunge",
  "ez_bar_preacher_curl",
  "flat_bench_press_close_grip",
  "flat_bench_press_wide_grip",
  "incline_barbell_bench_press",
  "incline_dumbbell_curl",
  "incline_dumbbell_triceps_extension",
  "kettlebell_deadlift",
  "kettlebell_forward_lunge",
  "kettlebell_front_squat",
  "kettlebell_goblet_squat",
  "kettlebell_overhead_press",
  "kettlebell_push_press",
  "one_handed_kettlebell_swing",
  "plate_loaded_low_row",
  "prisoner_squat",
  "pvc_front_squat",
  "pvc_overhead_squat",
  "pvc_snatch_grip_deadlift",
  "seated_dumbbell_curl",
  "smith_machine_squat",
  "smith_machine_standing_calf_raise",
  "standing_dumbbell_calf_raise",
  "standing_ez_bar_curl",
  "sumo_barbell_deadlift",
  "sumo_squat",
  "weight_plate_forward_lunge",
  "weight_plate_goblet_squat",
  "weight_plate_overhead_press",
];

const entry = (id: string): PhoneLibraryEntry => {
  const found = LIBRARY.find((e) => e.id === id);
  if (found === undefined) throw new Error(`the Library holds no ${id}`);
  return found;
};
const counted = (e: PhoneLibraryEntry, reach: CameraReach) => cameraHere(reach, e, e.set.measuredIn) !== null;
const cameraCounted = LIBRARY.filter((e) => cameraFor(e.id, e.set.measuredIn) !== null);
const movementOf = (libraryId: string): string => {
  const e = CAMERA_EXERCISES.find((c) => c.libraryId === libraryId);
  if (e === undefined) throw new Error(`the camera counts no ${libraryId}`);
  return "movement" in e.counts ? e.counts.movement.name : e.counts.hold.name;
};

describe("THE WORST THING: a person who pays, or whose plan is not known, loses the camera", () => {
  it.each([
    ["KWAZO Pro or a paying business", PRO],
    ["the plan not known (no signal, an older server)", NOT_KNOWN],
  ])("on %s, the camera counts every exercise it counts, starters or not", (_who, reach) => {
    for (const e of cameraCounted) {
      expect(counted(e, reach), e.id).toBe(true);
      expect(countedBy(e, reach), e.id).not.toBe("hand");
      expect(cameraWithPro(reach, e, e.set.measuredIn), e.id).toBeNull();
    }
    expect(cameraCounted.map((e) => e.id).sort()).toEqual([...KDS_STARTERS, ...BY_HAND_ON_FREE].sort());
  });
});

describe("the free plan: the camera counts the starters alone", () => {
  it.each(KDS_STARTERS)("%s, a starter, is counted by the camera", (id) => {
    expect(counted(entry(id), FREE)).toBe(true);
    expect(countedBy(entry(id), FREE)).not.toBe("hand");
    expect(cameraWithPro(FREE, entry(id), entry(id).set.measuredIn)).toBeNull();
  });

  it.each(BY_HAND_ON_FREE)("%s is counted by hand, and its page says what the camera does for it, as on KWAZO Pro, and that it comes with KWAZO Pro (Kd, 2026-12-25)", (id) => {
    expect(counted(entry(id), FREE)).toBe(false);
    expect(countedBy(entry(id), FREE)).toBe(countedBy(entry(id), PRO));
    expect(countedBy(entry(id), FREE)).not.toBe("hand");
    expect(cameraWithPro(FREE, entry(id), entry(id).set.measuredIn)?.libraryId).toBe(id);
  });

  it("an exercise the camera does not count says nothing of KWAZO Pro: KWAZO Pro would not count it either", () => {
    const byHand = LIBRARY.filter((e) => cameraFor(e.id, e.set.measuredIn) === null);
    expect(byHand.map((e) => e.id)).toContain("plank");
    for (const e of byHand) {
      expect(cameraWithPro(FREE, e, e.set.measuredIn), e.id).toBeNull();
      expect(countedBy(e, PRO), e.id).toBe("hand");
    }
  });

  it("round one L1: a workout kept before the mark, its exercises with no word of a starter, keeps the camera on the free plan; one marked not a starter says KWAZO Pro", () => {
    expect(cameraLocked(FREE, undefined)).toBe(false);
    expect(cameraLocked(FREE, true)).toBe(false);
    expect(cameraLocked(FREE, false)).toBe(true);
    expect(cameraLocked(PRO, false)).toBe(false);
  });

  it("a phone without the camera counts everything by hand and offers no KWAZO Pro for it, whatever the plan", () => {
    for (const reach of [NO_CAMERA, { here: false, starterOnly: true }]) {
      for (const e of LIBRARY) {
        expect(counted(e, reach), e.id).toBe(false);
        expect(cameraWithPro(reach, e, e.set.measuredIn), e.id).toBeNull();
      }
    }
  });

  it("a Library copy published before the mark has no starter: the free plan counts by hand, KWAZO Pro still counts", () => {
    const old = readPhoneLibrary({
      fingerprint: "b".repeat(64),
      version: 1,
      list: {
        exercises: LIBRARY.map((e) => Object.fromEntries(Object.entries(e).filter(([key]) => key !== "starter"))),
        camera: [],
      },
    });
    if (old === null) throw new Error("the old copy could not be read");
    for (const e of old.exercises) {
      expect(e.starter, e.id).toBe(false);
      expect(counted(e, FREE), e.id).toBe(false);
    }
    expect(old.exercises.filter((e) => counted(e, PRO)).map((e) => e.id).sort()).toEqual(cameraCounted.map((e) => e.id).sort());
  });
});

describe("the marks on the Library's files", () => {
  it("are Kd's twenty-five: his eight of 2026-12-14, the Dumbbell Step-Up, 65d's good morning, hip extension and weighted sit-up, and 65e's shoulder press, plate raise, medium-grip bench press and incline fly, 65f's overhead triceps extension, and 65g's eight fast lifts", () => {
    expect(LIBRARY.filter((e) => e.starter).map((e) => e.id).sort()).toEqual(KDS_STARTERS);
  });

  it("are one starter at most for each movement, and only on an exercise the camera counts", () => {
    const starters = LIBRARY.filter((e) => e.starter);
    for (const e of starters) expect(cameraFor(e.id, e.set.measuredIn), e.id).not.toBeNull();
    const byMovement = new Map<string, string[]>();
    for (const e of starters) byMovement.set(movementOf(e.id), [...(byMovement.get(movementOf(e.id)) ?? []), e.id]);
    for (const [movement, ids] of byMovement) expect(ids, movement).toHaveLength(1);
  });

  it("every movement the Library's camera exercises are counted on has its starter today", () => {
    const movements = new Set(cameraCounted.map((e) => movementOf(e.id)));
    const covered = new Set(LIBRARY.filter((e) => e.starter).map((e) => movementOf(e.id)));
    expect([...movements].sort()).toEqual([...covered].sort());
  });
});
