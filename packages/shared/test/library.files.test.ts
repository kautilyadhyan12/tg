// The real Exercise Library, read from its folder as publishing will read it (spec Part 2 §13.4,
// job 60a). This is the check GitHub runs on every change: a faulty file fails here, and the
// failure lists every fault with its file and fact. Run it alone with
//   corepack pnpm --filter @app/shared exec vitest run test/library.files.test.ts
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkLibrary, faultLine } from "../src/library/check.js";

const LIBRARY = new URL("../library/", import.meta.url);
const EXERCISES = new URL("exercises/", LIBRARY);

function readLibrary() {
  const exerciseFiles = readdirSync(EXERCISES, { withFileTypes: true }).map((entry) => ({
    name: entry.name,
    text: entry.isFile() ? readFileSync(new URL(entry.name, EXERCISES), "utf8") : "",
  }));
  const compendium = { name: "compendium.json", text: readFileSync(new URL("compendium.json", LIBRARY), "utf8") };
  return { exerciseFiles, compendium };
}

describe("the Exercise Library's own files", () => {
  const input = readLibrary();
  const checked = checkLibrary(input);

  it("have no fault", () => {
    expect(checked.faults.map(faultLine)).toEqual([]);
  });

  it("are every file in the folder, each handed on", () => {
    expect(checked.exercises.map((e) => `${e.id}.json`)).toEqual(input.exerciseFiles.map((f) => f.name).sort());
    expect(checked.exercises.length).toBeGreaterThan(0);
  });

  // 65c's review, H2: without the fact, the server estimates a one-rep max from both legs' reps as if one had done them.
  it("a page that says to change sides within a set says so in its facts too, or its number is one side's", () => {
    const changing = checked.exercises.filter((e) => e.text.en.steps.some((s) => /\bchang(?:e|ing) (?:legs|arms|sides)\b|\bother (?:leg|arm|side) on the next rep\b/i.test(s)));
    expect(changing.map((e) => e.id)).toEqual(
      expect.arrayContaining(["barbell_forward_lunge", "dumbbell_reverse_lunge", "kettlebell_forward_lunge", "weight_plate_forward_lunge", "dumbbell_step_up"]),
    );
    // 65f: a one-arm curl's number is for both arms together, since the camera ends a set at it: "each side" would end it after one arm.
    const oneArm = checked.exercises.filter((e) => ["dumbbell_preacher_curl", "dumbbell_hammer_preacher_curl"].includes(e.id));
    expect(oneArm.map((e) => [changing.includes(e), e.set.measuredIn === "reps" && e.set.sidesTakeTurns])).toEqual([[true, true], [true, true]]);
    // 65g: the camera counts a one-handed swing, snatch or row (65l) only with the weight in the hand nearer the phone, so a set is one hand's and the
    // next the other's. An even number of sets, so that both hands do the same.
    const oneHand = checked.exercises.filter((e) => ["dumbbell_squat_snatch", "kettlebell_push_press", "kettlebell_snatch", "one_arm_kettlebell_row", "one_handed_kettlebell_swing"].includes(e.id));
    expect(oneHand.map((e) => [e.set.measuredIn === "reps" && e.set.changeHandsEachSet, e.set.start.sets % 2, e.text.en.steps.some((s) => /\bnext set with the other\b/.test(s))])).toEqual(Array.from({ length: 5 }, () => [true, 0, true]));
    const byTheSet = checked.exercises.filter((e) => e.text.en.steps.some((s) => /\bnext set with the other\b/.test(s)));
    expect(byTheSet).toEqual(oneHand);
    expect(changing.filter((e) => !(e.set.measuredIn === "reps" && (e.set.sidesTakeTurns === true || e.set.eachSide))).map((e) => e.id)).toEqual([]);
  });
});
