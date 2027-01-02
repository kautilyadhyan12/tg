import { readPhoneLibrary, type PhoneLibraryEntry } from "@app/shared";
import { describe, expect, it } from "vitest";
import { cameraFor, cameraHere, cameraLocked, cameraWithPro, type CameraReach } from "../src/camera/cameraExercises";
import { countedBy } from "../src/library/filters";
import { realLibrary } from "./realLibrary";

// The camera's free exercises (ROADMAP Stage 5 21e-iv-b, and 63h; Kd, rulings/2026-12-29-no-card-until-pro.md and
// rulings/2026-12-29-63h.md): on the free plan the camera counts a fixed list of 20, marked `starter` on their Library files;
// on KWAZO Pro, a paying business's plan, and while the plan is not known, every exercise it counts. A rule that decides what a
// person gets, so it is tested over every real Library file and every kind of person before anything else.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: Ravi pays for KWAZO Pro and the camera no longer counts his Machine
// Chest Fly; or he opens the app with no signal at the gym and his camera is gone. Those come first.

const LIBRARY = realLibrary();
const PRO: CameraReach = { here: true, starterOnly: false };
const NOT_KNOWN: CameraReach = { here: true, starterOnly: false };
const FREE: CameraReach = { here: true, starterOnly: true };
const NO_CAMERA: CameraReach = { here: false, starterOnly: false };

/** Kd's 20 (2026-12-29: "ok then 6 no equipment rest 14 with equipment with free"; "go with the rows", which put the two rows
 *  in the places of the Machine Chest Fly and the Barbell Clean and Jerk). It changes only by his word. */
const NO_EQUIPMENT = ["calf_raise", "prisoner_squat", "squat", "squat_jack", "squat_jump", "sumo_squat"];
const WITH_EQUIPMENT = [
  "barbell_back_squat",
  "barbell_curl",
  "barbell_front_squat",
  "barbell_hip_thrust",
  "barbell_overhead_press",
  "barbell_romanian_deadlift",
  "bent_over_barbell_row",
  "conventional_barbell_deadlift",
  "dumbbell_shoulder_press",
  "flat_bench_press_medium_grip",
  "incline_barbell_bench_press",
  "machine_chest_press",
  "seated_cable_row",
  "sumo_barbell_deadlift",
];
const FREE_TWENTY = [...NO_EQUIPMENT, ...WITH_EQUIPMENT].sort();

const entry = (id: string): PhoneLibraryEntry => {
  const found = LIBRARY.find((e) => e.id === id);
  if (found === undefined) throw new Error(`the Library holds no ${id}`);
  return found;
};
const counted = (e: PhoneLibraryEntry, reach: CameraReach) => cameraHere(reach, e, e.set.measuredIn) !== null;
const cameraCounted = LIBRARY.filter((e) => cameraFor(e.id, e.set.measuredIn) !== null);
/** The rest the camera counts, by hand on the free plan. */
const BY_HAND_ON_FREE = cameraCounted.map((e) => e.id).filter((id) => !FREE_TWENTY.includes(id));

describe("THE WORST THING: a person who pays, or whose plan is not known, loses the camera", () => {
  it.each([
    ["KWAZO Pro or a paying business", PRO],
    ["the plan not known (no signal, an older server)", NOT_KNOWN],
  ])("on %s, the camera counts every exercise it counts, the free ones or not", (_who, reach) => {
    for (const e of cameraCounted) {
      expect(counted(e, reach), e.id).toBe(true);
      expect(countedBy(e, reach), e.id).not.toBe("hand");
      expect(cameraWithPro(reach, e, e.set.measuredIn), e.id).toBeNull();
    }
    expect(cameraCounted.length).toBeGreaterThanOrEqual(87);
  });
});

describe("the free plan: the camera counts the 20 free exercises alone", () => {
  it.each(FREE_TWENTY)("%s, one of the 20, is counted by the camera", (id) => {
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

  it("round one L1: a workout kept before the mark, its exercises with no word of it, keeps the camera on the free plan; one marked not free says KWAZO Pro", () => {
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

  it("a Library copy published before the mark has none free: the free plan counts by hand, KWAZO Pro still counts", () => {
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
  it("are Kd's 20 by name, and no other: a new exercise is never free by itself", () => {
    expect(LIBRARY.filter((e) => e.starter).map((e) => e.id).sort()).toEqual(FREE_TWENTY);
    expect(FREE_TWENTY).toHaveLength(20);
  });

  it("are on 6 that need no equipment and 14 that do, each with a page the camera counts from", () => {
    expect(LIBRARY.filter((e) => e.starter && e.equipment.length === 0).map((e) => e.id).sort()).toEqual(NO_EQUIPMENT);
    expect(LIBRARY.filter((e) => e.starter && e.equipment.length > 0).map((e) => e.id).sort()).toEqual(WITH_EQUIPMENT);
    for (const id of FREE_TWENTY) expect([id, entry(id).status, cameraFor(id, entry(id).set.measuredIn)?.libraryId]).toEqual([id, "live", id]);
  });
});
