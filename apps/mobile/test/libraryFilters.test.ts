// Find exercises (63b). The worst thing it could do is a false count: "Show 2 exercises" that opens 1, or a choice
// saying 3 that leaves 2. So the first test checks every choice's count against the list it then gives, in many
// states, over the real exercise files and exercises made from them.
import { readFileSync } from "node:fs";
import { readPhoneLibrary, type PhoneLibraryEntry } from "@app/shared";
import { describe, expect, it } from "vitest";
import { checkedOf } from "@app/movement";
import { CAMERA_EXERCISES, coaches, type CameraReach } from "../src/camera/cameraExercises";
import {
  applyFilters,
  choicesOf,
  countedBy,
  countWith,
  FILTER_GROUPS,
  drawnMuscle,
  NO_EQUIPMENT,
  NO_FILTERS,
  pickedCount,
  pickedShapes,
  roleOf,
  toggle,
  valuesOf,
  type Filters,
} from "../src/library/filters";

/** A phone with the camera, for a person on KWAZO Pro or whose plan is not known: every exercise the camera counts. The free
 *  plan's starters are `cameraStarters.test.ts`'. */
const PHONE: CameraReach = { here: true, starterOnly: false };
const NO_CAMERA: CameraReach = { here: false, starterOnly: false };

const FOLDER = new URL("../../../packages/shared/library/exercises/", import.meta.url);

function realList(): PhoneLibraryEntry[] {
  // The three these cases were written about, from their real files: the Library grows file by file (job 65).
  const exercises = ["barbell_curl.json", "plank.json", "squat.json"].map((name) => ({ ...(JSON.parse(readFileSync(new URL(name, FOLDER), "utf8")) as object), status: "live", met: 3 }));
  const read = readPhoneLibrary({ fingerprint: "a".repeat(64), version: 1, list: { exercises, camera: [] } });
  if (read === null) throw new Error("the real Library could not be read");
  return read.exercises;
}
const REAL = realList();
const real = (id: string): PhoneLibraryEntry => {
  const found = REAL.find((e) => e.id === id);
  if (found === undefined) throw new Error(`no ${id}`);
  return found;
};
function made(id: string, change: Partial<PhoneLibraryEntry>): PhoneLibraryEntry {
  const p = real("plank");
  return { ...p, ...change, id, text: { en: { ...p.text.en, name: id } } };
}

/** The real three, and exercises that reach the cases they cannot: two pieces of equipment, an advanced level, a
 *  kind and a word this phone does not know, a deep muscle alone, a muscle only steadying. */
const LIST: PhoneLibraryEntry[] = [
  ...REAL,
  made("db_bench", { kind: "strength", level: "advanced", equipment: ["dumbbell", "bench"], muscles: { main: ["upper_chest", "lower_chest"], also: ["front_delts", "triceps_long"], steady: ["abs"] } }),
  made("goblet_squat", { kind: "strength", level: "beginner", equipment: ["kettlebell"], muscles: { main: ["rectus_femoris", "vastus_lateralis", "glute_max"], also: [], steady: [] } }),
  made("cat_cow", { kind: "mobility", level: "beginner", equipment: ["mat"], muscles: { main: ["lower_back"], also: ["abs"], steady: [] } }),
  made("dead_bug", { kind: "pilates", level: "beginner", equipment: [], muscles: { main: ["transverse_abdominis"], also: [], steady: ["hip_flexors"] } }),
  made("sled_push", { kind: "conditioning", level: "elite", equipment: ["sled"], muscles: { main: ["quadratus_lumborum"], also: [], steady: [] } }),
];

describe("a choice's count is what the list then shows (the worst thing: a false count)", () => {
  // States: nothing picked, one choice, two in one group, choices in two groups, and one that leaves nothing.
  const states: Filters[] = [
    // A choice still on that the list no longer holds (round one's H1: a search took it away).
    { ...NO_FILTERS, equipment: ["sled"], kind: ["yoga"] },
    NO_FILTERS,
    { ...NO_FILTERS, muscle: ["vastus_lateralis"] },
    { ...NO_FILTERS, muscle: ["vastus_lateralis", "biceps"] },
    { ...NO_FILTERS, equipment: [NO_EQUIPMENT], level: ["beginner"] },
    { ...NO_FILTERS, kind: ["strength"], muscle: ["upper_chest"], level: ["advanced"] },
    { ...NO_FILTERS, kind: ["mobility"], equipment: ["barbell"] },
    { ...NO_FILTERS, counted: ["hand"], muscle: ["abs"] },
  ];
  it.each(states.map((s, i) => [i, s] as const))("state %i: every choice of every group", (_i, state) => {
    for (const group of FILTER_GROUPS) {
      for (const value of choicesOf(LIST, group, PHONE, state[group])) {
        const said = countWith(LIST, state, group, value, PHONE);
        // What the list shows once this choice is the group's only one.
        const only: Filters = { ...state, [group]: [value] };
        expect(said, `${group} ${JSON.stringify(value)}`).toBe(applyFilters(LIST, only, PHONE).length);
        // And once it is added to the group's others: never more than the count said plus what they gave.
        const added = state[group].includes(value) ? state : toggle(state, group, value);
        expect(applyFilters(LIST, added, PHONE).length).toBeGreaterThanOrEqual(said);
      }
    }
  });

  it("the button's number is the list's length, and every exercise shown passes every group", () => {
    for (const state of states) {
      const shown = applyFilters(LIST, state, PHONE);
      for (const e of shown) {
        for (const g of FILTER_GROUPS) if (state[g].length > 0) expect(state[g].some((v) => valuesOf(e, g, PHONE).includes(v))).toBe(true);
      }
      const left = LIST.filter((e) => !shown.includes(e));
      for (const e of left) expect(FILTER_GROUPS.some((g) => state[g].length > 0 && !state[g].some((v) => valuesOf(e, g, PHONE).includes(v)))).toBe(true);
    }
  });
});

describe("the rule, case by case", () => {
  const ids = (f: Filters) => applyFilters(LIST, f, PHONE).map((e) => e.id).sort();
  it.each<[string, Filters, string[]]>([
    ["nothing picked: every exercise", NO_FILTERS, LIST.map((e) => e.id).sort()],
    ["two choices in one group mean either", { ...NO_FILTERS, level: ["advanced", "elite"] }, ["db_bench", "sled_push"]],
    ["choices in two groups mean both", { ...NO_FILTERS, level: ["beginner"], equipment: [NO_EQUIPMENT] }, ["dead_bug", "squat"]],
    ["No equipment is only the exercises that need none", { ...NO_FILTERS, equipment: [NO_EQUIPMENT] }, ["dead_bug", "plank", "squat"]],
    ["an exercise with two pieces is found by either", { ...NO_FILTERS, equipment: ["bench"] }, ["db_bench"]],
    ["a muscle finds the exercises that work it, main or also", { ...NO_FILTERS, muscle: ["triceps_long"] }, ["db_bench"]],
    ["the exact muscle tapped, never its whole group: the vastus medialis", { ...NO_FILTERS, muscle: ["vastus_medialis"] }, ["squat"]],
    ["the vastus lateralis is worked by both squats", { ...NO_FILTERS, muscle: ["vastus_lateralis"] }, ["goblet_squat", "squat"]],
    ["the other triceps head is not the long head", { ...NO_FILTERS, muscle: ["triceps_lateral"] }, []],
    ["a muscle only steadying does not count: a bench press is not an abs exercise", { ...NO_FILTERS, muscle: ["abs"] }, ["cat_cow", "dead_bug", "plank"]],
    ["a deep muscle counts under the drawn one over it", { ...NO_FILTERS, muscle: ["abs"], kind: ["pilates"] }, ["dead_bug"]],
    ["a word this phone does not know is still a choice", { ...NO_FILTERS, kind: ["conditioning"] }, ["sled_push"]],
    ["a choice that leaves nothing shows nothing", { ...NO_FILTERS, kind: ["mobility"], equipment: ["barbell"] }, []],
    // The one list the workout reads (64b-ii): the squat's form is checked by the camera; a made-up "goblet_squat" is no Library id.
    ["all but the squat and the barbell curl are counted by hand", { ...NO_FILTERS, counted: ["hand"] }, LIST.map((e) => e.id).filter((id) => id !== "squat" && id !== "barbell_curl").sort()],
    // 54m-i-b: the barbell curl's camera file checks its elbows drifting forward, so the camera coaches it as it does the squat.
    ["the squat and the barbell curl are the ones the camera checks", { ...NO_FILTERS, counted: ["camera_coaches"] }, ["barbell_curl", "squat"]],
    ["none of the Library's is counted by the camera with no form rules", { ...NO_FILTERS, counted: ["camera_counts"] }, []],
  ])("%s", (_name, filters, expected) => {
    expect(ids(filters)).toEqual(expected);
  });

  it("on a phone without the camera, every exercise is counted by hand, as its workout will be (64b-ii round one, L3)", () => {
    expect(LIST.map((e) => countedBy(e, NO_CAMERA))).toEqual(LIST.map(() => "hand"));
    expect(choicesOf(LIST, "counted", NO_CAMERA)).toEqual(["hand"]);
    expect(applyFilters(LIST, { ...NO_FILTERS, counted: ["camera_coaches"] }, NO_CAMERA)).toEqual([]);
    expect(countWith(LIST, NO_FILTERS, "counted", "hand", NO_CAMERA)).toBe(LIST.length);
    // The same list, on a phone with it.
    expect(countedBy(real("squat"), PHONE)).toBe("camera_coaches");
  });

  it("the camera gives a form score to every exercise it counts in reps by a camera file of its own (65i-a), and to no other: a hold, or one with no file", () => {
    expect(CAMERA_EXERCISES.filter((e) => !coaches(e)).map((e) => e.key)).toEqual(["lunge", "sit-up", "hip-thrust", "l-sit"]);
    expect(CAMERA_EXERCISES.filter(coaches).length).toBe(CAMERA_EXERCISES.length - 4);
  });

  it("the camera corrects only where its file checks a mistake: a file whose every mistake is marked not checked never does (54a, the squat jump)", () => {
    const level = Object.fromEntries(CAMERA_EXERCISES.map((e) => [e.key, checkedOf(e.camera).length > 0 ? "coaches" : "counts"]));
    expect(level).toEqual({
      squat: "coaches",
      // 54k-i: the kettlebell goblet squat and the six other squats with a weight check what the squat checks.
      goblet: "coaches",
      "back-squat": "coaches",
      "front-squat": "coaches",
      "kettlebell-front-squat": "coaches",
      "zercher-squat": "coaches",
      "pvc-front-squat": "coaches",
      "overhead-squat": "coaches",
      "pvc-overhead-squat": "coaches",
      "plate-goblet-squat": "coaches",
      // 54f: the Smith machine squat checks what the squat checks; its hip thrust nothing yet.
      "smith-squat": "coaches",
      "prisoner-squat": "coaches",
      "sumo-squat": "coaches",
      "squat-jump": "counts",
      "squat-jack": "counts",
      lunge: "counts",
      // 54c: the plate lunge checks its lean side on, as its reference video is filmed; the weighted sit-up nothing yet.
      "plate-lunge": "coaches",
      // 54g: the Smith machine split squat checks the lunge's lean side on.
      "smith-split-squat": "coaches",
      // 54k-iii: the three lunges check the lunge's lean side on; the step-up checks nothing yet, so the camera counts it only.
      "kettlebell-forward-lunge": "coaches",
      "barbell-forward-lunge": "coaches",
      "dumbbell-reverse-lunge": "coaches",
      "dumbbell-step-up": "counts",
      "sit-up": "counts",
      "weighted-sit-up": "counts",
      // 54k-iv: the decline sit-up and the two hip thrusts check nothing yet, so the camera counts them only.
      "decline-sit-up": "counts",
      // 54d and 54k-ii: the plate front raise and the four presses check nothing yet, so the camera counts them only.
      "plate-front-raise": "counts",
      "plate-overhead-press": "counts",
      "barbell-overhead-press": "counts",
      "kettlebell-overhead-press": "counts",
      "dumbbell-shoulder-press": "counts",
      "hip-thrust": "counts",
      "barbell-hip-thrust": "counts",
      "dumbbell-hip-thrust": "counts",
      "smith-hip-thrust": "counts",
      // 54h: the three calf raises check nothing yet, so the camera counts them only.
      "smith-calf-raise": "counts",
      "calf-raise": "counts",
      "dumbbell-calf-raise": "counts",
      // 54l: the five deadlifts and the two Romanian deadlifts check nothing yet, so the camera counts them only.
      "conventional-deadlift": "counts",
      "sumo-deadlift": "counts",
      "kettlebell-deadlift": "counts",
      "rack-pull": "counts",
      "pvc-snatch-grip-deadlift": "counts",
      "barbell-romanian-deadlift": "counts",
      "dumbbell-romanian-deadlift": "counts",
      // 54l-ii: the good morning checks nothing yet, so the camera counts it only; the hip extension checks leaning back at
      // the top, and coaches it.
      "good-morning": "counts",
      "hip-extension": "coaches",
      // 54m-i: the eight curls checked nothing; since 54m-i-b the four without a pad check the elbows drifting forward, and
      // the four at a preacher pad, which holds the elbows, still count only.
      "barbell-curl": "coaches",
      "standing-ez-bar-curl": "coaches",
      "seated-dumbbell-curl": "coaches",
      "incline-dumbbell-curl": "coaches",
      "ez-bar-preacher-curl": "counts",
      "dumbbell-preacher-curl": "counts",
      "hammer-preacher-curl": "counts",
      "cable-preacher-curl": "counts",
      // 54m-ii: the overhead and incline triceps extensions check nothing yet, so the camera counts them only; the lying one
      // is counted by hand for now (Kd, 2026-12-12).
      "overhead-triceps-extension": "counts",
      "incline-triceps-extension": "counts",
      // 54n-i: the bench presses check nothing yet, so the camera counts them only.
      "flat-bench-press-close-grip": "counts",
      "flat-bench-press-medium-grip": "counts",
      "flat-bench-press-wide-grip": "counts",
      "incline-barbell-bench-press": "counts",
      "decline-barbell-bench-press": "counts",
      "decline-dumbbell-bench-press": "counts",
      "kettlebell-floor-press": "counts",
      // 54n-ii: the flies check nothing yet either.
      "decline-dumbbell-chest-fly": "counts",
      "incline-dumbbell-chest-fly": "counts",
      // 54n-iii: the machine chest fly and press check nothing yet either.
      "machine-chest-fly": "counts",
      "machine-chest-press": "counts",
      // 54o-i: the two bent-over rows check standing up as you pull; the two seated ones check nothing yet.
      "bent-over-barbell-row": "coaches",
      "one-arm-kettlebell-row": "coaches",
      "seated-cable-row": "counts",
      "plate-loaded-low-row": "counts",
      // 54r: of the leg machines the lying leg curl alone checks a mistake, the hips lifting off the bench.
      "leg-extension": "counts",
      "lying-leg-curl": "coaches",
      "standing-leg-curl": "counts",
      "horizontal-leg-press": "counts",
      // 54o-ii: the lat pulldowns check a back that swings, the straight-arm pulldown bent elbows, the face pull elbows that drop.
      "lat-pulldown": "coaches",
      "reverse-grip-lat-pulldown": "coaches",
      "straight-arm-lat-pulldown": "coaches",
      "cable-face-pull": "coaches",
      // 54p: the halos check a torso that leans, the pass-through and the reverse fly elbows that bend.
      "weight-plate-halo": "coaches",
      "kettlebell-halo": "coaches",
      "pvc-shoulder-pass-through": "coaches",
      "chest-supported-reverse-fly": "coaches",
      // 54q-ii: the dips check the legs swinging.
      "parallel-bar-dip": "coaches",
      "band-assisted-parallel-bar-dip": "coaches",
      "weighted-parallel-bar-dip": "coaches",
      // 54q-i: the two straight-leg raises check the knees bending; the others check a rep that stops short, the count's own.
      "captains-chair-knee-raise": "counts",
      "captains-chair-oblique-knee-raise": "counts",
      "captains-chair-straight-leg-raise": "coaches",
      "parallel-bar-knee-raise": "counts",
      "parallel-bar-leg-raise": "coaches",
      "decline-bench-reverse-crunch": "counts",
      // 54s-i: the push presses and the jerks check nothing yet, so the camera counts them only.
      "barbell-push-press": "counts",
      "kettlebell-push-press": "counts",
      "barbell-push-jerk": "counts",
      "barbell-split-jerk": "counts",
      // 54s-ii: the thrusters and the Sots press check nothing yet, so the camera counts them only.
      "barbell-thruster": "counts",
      "kettlebell-thruster": "counts",
      "barbell-sots-press": "counts",
      // 54t-i: the kettlebell swings and the snatch check nothing yet, so the camera counts them only.
      "two-handed-kettlebell-swing": "counts",
      "one-handed-kettlebell-swing": "counts",
      "kettlebell-snatch": "counts",
      // 54t-ii: the cleans, the high pull and the clean and jerk check nothing yet, so the camera counts them only.
      "barbell-hang-power-clean": "counts",
      "dumbbell-power-clean": "counts",
      "barbell-sumo-deadlift-high-pull": "counts",
      "barbell-clean-and-jerk": "counts",
      // 54t-iii: the snatches and the snatch balance check nothing yet, so the camera counts them only.
      "barbell-power-snatch": "counts",
      "barbell-squat-snatch": "counts",
      "dumbbell-squat-snatch": "counts",
      "barbell-snatch-balance": "counts",
      "bar-facing-burpee": "counts",
      "l-sit": "counts",
    });
    // The squat jump has a camera file now, its research file's every mistake marked, none checked yet.
    expect(CAMERA_EXERCISES.find((e) => e.key === "squat-jump")?.camera?.mistakes.length).toBe(10);
    // The squat jack's too (54b): nine, its research file's ten but standing up between jacks, which Kd ruled is how it is done.
    expect(CAMERA_EXERCISES.find((e) => e.key === "squat-jack")?.camera?.mistakes.length).toBe(9);
  });

  it("a choice that is on is always offered, even when the list no longer holds it, so it can be seen and let go", () => {
    const plankOnly = [real("plank")];
    expect(choicesOf(plankOnly, "equipment", PHONE, ["barbell"])).toEqual([NO_EQUIPMENT, "barbell"]);
    expect(choicesOf(plankOnly, "kind", PHONE, ["mobility"])).toEqual(["strength", "mobility"]);
    expect(countWith(plankOnly, { ...NO_FILTERS, equipment: ["barbell"] }, "equipment", "barbell", PHONE)).toBe(0);
  });

  it("the choices offered are only what the Library holds, in the lists' order, unknown words after", () => {
    expect(choicesOf(LIST, "equipment", PHONE)).toEqual([NO_EQUIPMENT, "barbell", "dumbbell", "kettlebell", "bench", "mat", "sled"]);
    expect(choicesOf(LIST, "level", PHONE)).toEqual(["beginner", "intermediate", "advanced", "elite"]);
    expect(choicesOf(LIST, "kind", PHONE)).toEqual(["strength", "mobility", "pilates", "conditioning"]);
    // No exercise of these is counted by the camera alone since 54m-i-b (the barbell curl's form is checked), so that choice is not offered.
    expect(choicesOf(LIST, "counted", PHONE)).toEqual(["camera_coaches", "hand"]);
    expect(choicesOf(REAL, "muscle", PHONE)).toEqual(expect.arrayContaining(["abs", "biceps", "vastus_lateralis", "glute_max"]));
    expect(choicesOf(REAL, "muscle", PHONE)).not.toContain("transverse_abdominis");
  });

  it("a muscle is picked as itself; a deep one as the drawn muscle over it", () => {
    expect(drawnMuscle("vastus_medialis")).toBe("vastus_medialis");
    expect(drawnMuscle("transverse_abdominis")).toBe("abs");
    expect(drawnMuscle("rotator_cuff")).toBe("infraspinatus");
    expect([...pickedShapes({ ...NO_FILTERS, muscle: ["vastus_lateralis"] }).entries()]).toEqual([["vastus_lateralis", "main"]]);
  });

  it("an exercise says whether it works the muscle mainly or also", () => {
    expect(roleOf(real("squat"), "vastus_lateralis")).toBe("Primary");
    expect(roleOf(real("squat"), "biceps_femoris")).toBe("Secondary");
    expect(roleOf(real("plank"), "abs")).toBe("Primary");
  });

  it("toggle picks and lets go; the badge counts every choice", () => {
    const once = toggle(NO_FILTERS, "level", "beginner");
    expect(once.level).toEqual(["beginner"]);
    expect(toggle(once, "level", "beginner").level).toEqual([]);
    expect(pickedCount(toggle(toggle(once, "muscle", "abs"), "equipment", NO_EQUIPMENT))).toBe(3);
    expect(pickedCount(NO_FILTERS)).toBe(0);
  });
});
