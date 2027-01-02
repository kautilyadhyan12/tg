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
  ["bent_over_barbell_row", 1, "e7e0d3c3ffe3a2cdd81a7b32de7c7efc3fc63c9533a21ac6f8f502bb736f0590"],
  ["one_arm_kettlebell_row", 1, "5cd2e7fc08b5c36928af689559fefa9053812960a3b267f26e4d13e775e45eba"],
  ["seated_cable_row", 1, "393f386a31822f8bf96dd67a67e2b1f52406b7aed8055edb9ee45f8adab48cbe"],
  ["lat_pulldown", 1, "7861c32dbe11cf7ac0d549267ea65adad5995f20016771ec469a2195198ce209"],
  ["reverse_grip_lat_pulldown", 1, "c649ca69e5e0f885002468144cec60161477b6dfed3960378b0bae4bbdedcf5b"],
  ["straight_arm_lat_pulldown", 2, "7a66e4bdb0ea3a3e6f6b19b889ecebcf9f44eb15fbd13677433afe34e24d40be"],
  ["weight_plate_halo", 1, "f33e72360d659a1d666aaba40b1dfa0359e3f79d56b1d9ccd525a4484a6e4fd8"],
  ["kettlebell_halo", 1, "2036e9e85be05b32b9a8840028d6467aca1b8d4a2380eb5d4c23ee54b2f0e9e0"],
  ["pvc_shoulder_pass_through", 1, "9573c961f7949856b4d7055f479e50b8a555fccae70b8ff8a89fd745c92290f0"],
  ["chest_supported_dumbbell_reverse_fly", 1, "1c18d38aff1bd5f40c892375bf6ce5eeafc4b5c324f9f5ecd059afa9ee8bd4ab"],
  ["cable_face_pull", 1, "bf633898f71a7e572a3c130a3de54d2d84b6c3d5cb4d8d124fe684edde319106"],
  ["plate_loaded_low_row", 1, "018dc34a6b5dec3c966d6592e7d94bfb4cc64ce61e1650b62f87e689e5fe307c"],
  ["leg_extension", 1, "65179f4f3df676567712a78070839cd4510f85fe97e82eb31ca0b80eafe819af"],
  ["lying_leg_curl", 1, "801c4a322372e8f9d6a0ef0e279c39c898a4a4326f77d7855f12498f8e80d00b"],
  ["standing_leg_curl", 1, "3fff8a8e57d9f7ae3513349b02e9bdf44296703285b3d2d90b75cbb8fce97cdc"],
  ["horizontal_leg_press", 1, "15846b5fbeb71bd3d5e0dcd5ac93a6b3fc62b61abcd42983ec509d6657487fc9"],
  ["parallel_bar_dip", 1, "272e016e786b0fb4954fca4b62a715cb71aaa1cc18158a6b571cacce5f08ab69"],
  ["band_assisted_parallel_bar_dip", 1, "b452be300d025675d5a6ea6b415cdb6ce81bb85dd72ce422e5d9dbf9cf5654e1"],
  ["weighted_parallel_bar_dip", 1, "ce7e85fe4b670abda8ccda1ff77e1c58c63d8e0e3d14a6eb9793ed71a74f8ca9"],
  ["captains_chair_knee_raise", 1, "ca187dce13dc1b203ae412ba663a6457babfec9f9d33c41399e0d8f381f8d2aa"],
  ["captains_chair_oblique_knee_raise", 1, "0c6db48f37c21533a4d1eea15863374eb5b5baf500fc79daba76b9185153b9a0"],
  ["captains_chair_straight_leg_raise", 1, "8ad9277c7216624d341cf1a5730ae670f60db187c9ac6d06c937546f02dce3be"],
  ["parallel_bar_knee_raise", 1, "df74f0ac188b591da9ec82187b3f6385d9542bb75f4b31920e96fc4de607676f"],
  ["parallel_bar_leg_raise", 1, "bcd387a0aacfb7a482d3a52e39b660ed6d1cfbf1a7722483c0795ffdc26b96b2"],
  ["decline_bench_reverse_crunch", 1, "034a8afbdd891bfd3ff41a14d57e64214d0d96f2cdf0fee2ff1d7f9953dc1fc7"],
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
