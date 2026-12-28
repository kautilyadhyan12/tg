// Each exercise's camera file names its version, which a saved set keeps (`definitionVersion`): whenever the file or its
// movement's changes, the version is raised, so that sets counted or scored by other numbers are told apart. Most files are
// pinned beside their own tests; here are the ones that were not, and that every file is pinned somewhere (65i-a).
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXERCISES, readExercise } from "../scripts/movementCheck.js";

const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
const madeOf = (id: string): string => createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${readExercise(id).movement}.json`)).digest("hex");

const PINS = [
  ["close_grip_kettlebell_floor_press", 5, "fbbb0ae940d5ccfe8eba3cf68f607051264da01f87f759d807ce7caea6e8833b"],
  ["decline_barbell_bench_press", 5, "496dc39e1750b76551c9681a0ed7d4162ad700b72ca43e20bc5f45930e523467"],
  ["decline_dumbbell_bench_press", 5, "7f577ea37ca0285cf4fa6956a90f150d556ee427384cbfa9fc1d6506901efaf9"],
  ["decline_dumbbell_chest_fly", 3, "04cb82efd34eeb460e651ca63e1be40850059dc6cbd7489daf3b3d94e263ade7"],
  ["dumbbell_overhead_triceps_extension", 4, "cf269126e72ed83a53095eccc850ead8e7a2bc6fc1f893e08cddc5549986b1ac"],
  ["flat_bench_press_close_grip", 5, "1ee00ffbdfaa7861bfd573b9e1b8afe953359d353d536867bb532703a62e2e88"],
  ["flat_bench_press_medium_grip", 5, "cc693232ed7af7eef4db8d472038a980dfdda041fc4233eae130eed67bd7841f"],
  ["flat_bench_press_wide_grip", 5, "b10f503bc8ac3fb40e4d6245a83a8362ce0671d2fb89866cd2366dfa59e781d8"],
  ["incline_barbell_bench_press", 5, "7cc89776c1e9548cac3c51eeb7b3252360ed31a7cea4317b5e35e73b498fa20a"],
  ["incline_dumbbell_chest_fly", 3, "084b813e477e74492600a4c381616e8086afcd1e48891cb84c8b42999a14a6e4"],
  ["incline_dumbbell_triceps_extension", 4, "43cffdd451888eca7c2cfe60786c0c3552cfd0a3f514705d2a5b578679095eb9"],
  ["lying_ez_bar_triceps_extension", 4, "8195d90a9afa002f4e0b954b63362ccdcdd291adf58929174f96d3cee16699b7"],
  ["machine_chest_fly", 1, "efa1992b9c2e02d03ff894ad54a00ca838ee21655c689f9133ce36f987fa0521"],
  ["machine_chest_press", 2, "edec8ce2107aeed83460615d2cca738c5a738575b2bc74c35f9f362dcec01acc"],
  ["bent_over_barbell_row", 1, "5fd125dbf2574cb19e95af3824f66cad18ad630cb0baaefc392402b6c84fc903"],
  ["one_arm_kettlebell_row", 1, "b2ddf2f21e101514ac5a3cf7589a80bbf6d4281f278f57440013c1af03fe8970"],
  ["seated_cable_row", 1, "bc198606cb0745c51d8333825d03639ce16bd41cdb09eda7b4a3a116ebce9f20"],
  ["plate_loaded_low_row", 1, "57547c534820534058cdf1c191aa38ed7d8945e68f1170c8c2725a23cee998a4"],
] as const;

describe("each camera file's version is raised whenever it or its movement changes", () => {
  it.each(PINS)("%s: its file and its movement's are what version %i was made from: change either and raise it here", (id, version, sha) => {
    expect([readExercise(id).version, madeOf(id)]).toEqual([version, sha]);
  });

  it("every exercise's file is pinned here or beside its own tests", () => {
    const tests = readdirSync(import.meta.dirname).filter((f) => f.endsWith(".test.ts")).map((f) => readFileSync(join(import.meta.dirname, f), "utf8")).join("\n");
    const ids = readdirSync(EXERCISES).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -".json".length));
    expect(ids.length).toBeGreaterThanOrEqual(79);
    expect(ids.filter((id) => !tests.includes(madeOf(id)))).toEqual([]);
  });
});
