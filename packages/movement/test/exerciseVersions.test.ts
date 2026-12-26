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
  ["close_grip_kettlebell_floor_press", 5, "31be44b6615fddffa0523b170b4cde83be84abf964151c374428d8863ff68df3"],
  ["decline_barbell_bench_press", 5, "ca1c5476a2230cc77d45251ec72a7cad8ea37bb91f58884fcf0987a1ba638eb1"],
  ["decline_dumbbell_bench_press", 5, "03c521287042f33292758702454510acb25e3d9467061fa8dcced9ec06f41f24"],
  ["decline_dumbbell_chest_fly", 3, "c41621e6370c583423e9540444ccf411f2b7b8fcde1913dcbd59f2b706552c66"],
  ["dumbbell_overhead_triceps_extension", 4, "3cfc6651e80484b938465a790c227e0c0b62774b557250000c8200fb64db9fbd"],
  ["flat_bench_press_close_grip", 5, "a537b3b00ed1ca506073b1e009687fcda754a366f908f63faeb2ac3b0bae0f55"],
  ["flat_bench_press_medium_grip", 5, "a9298f108abe0d0db12a745252ea41ef154732f2fe4d3c0cf62b845a92dec10f"],
  ["flat_bench_press_wide_grip", 5, "3d1ac892fa1771c9aea199cd34b26f5bb6cff5fc36732d577f4b8be118dcbb6b"],
  ["incline_barbell_bench_press", 5, "c1ba834f358cd439d65ae3466e447e36bfe575e931e422f334206137ad0cda00"],
  ["incline_dumbbell_chest_fly", 3, "60bd0f512643f6f6f702d40b00a33e3f426021087579f236f1666a30e7841398"],
  ["incline_dumbbell_triceps_extension", 4, "9b144be47f8f2f89ec2b0689e99f77b0d53d0855801ffca4ba91ae8a57496c1a"],
  ["lying_ez_bar_triceps_extension", 4, "aa769e1f4ad43822550b344b41e9a2d55bdfdd302decff74264cd995e4fc6801"],
] as const;

describe("each camera file's version is raised whenever it or its movement changes", () => {
  it.each(PINS)("%s: its file and its movement's are what version %i was made from: change either and raise it here", (id, version, sha) => {
    expect([readExercise(id).version, madeOf(id)]).toEqual([version, sha]);
  });

  it("every exercise's file is pinned here or beside its own tests", () => {
    const tests = readdirSync(import.meta.dirname).filter((f) => f.endsWith(".test.ts")).map((f) => readFileSync(join(import.meta.dirname, f), "utf8")).join("\n");
    const ids = readdirSync(EXERCISES).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -".json".length));
    expect(ids.length).toBeGreaterThanOrEqual(77);
    expect(ids.filter((id) => !tests.includes(madeOf(id)))).toEqual([]);
  });
});
