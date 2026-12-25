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
  ["close_grip_kettlebell_floor_press", 4, "13dd2cf2fd889f11136610cb0d2fb7801806755ac6d0453156345e59787cafd3"],
  ["decline_barbell_bench_press", 4, "a99379f62fbe70dffc1ab31ab198b09c3c358dee4a6d4fa4c20850d5a8deca22"],
  ["decline_dumbbell_bench_press", 4, "56d832fd50bae0cde9e9263407a2b5e5e42ff8de45f6fd33d6e0c0e5c532bc0a"],
  ["decline_dumbbell_chest_fly", 2, "e3e342cdb117d4aaad2db0d0b208c6e191b99b1ab85797c7d6dc7ace6594c13c"],
  ["dumbbell_overhead_triceps_extension", 3, "8f87f6da0f18ce78c12d44cf2fdec13c5f4d47b22bc7c9ceae10a8d929964d71"],
  ["flat_bench_press_close_grip", 4, "d079dddc6dab8f68bf63b5862ce57de2d4c60d0aa7476dc67cc1e8ab5f2c26bf"],
  ["flat_bench_press_medium_grip", 4, "4e00e31d8875c2a00731fe1370b1bc3549b94209e296a1a8c18e311b6fb69b0f"],
  ["flat_bench_press_wide_grip", 4, "4f3c2fc51c0ee95b3cbbbcd7f59cfb23e5a27454ab005347a053658920b5e832"],
  ["incline_barbell_bench_press", 4, "2a80bd6d164e8b1bd7a9659bb41d961d6d4381274c9230674293dc8d7eed727f"],
  ["incline_dumbbell_chest_fly", 2, "c012a7734d8142d0b9de0a83f98fdf3616d16f8f7903595ff0b08921baeecb7e"],
  ["incline_dumbbell_triceps_extension", 3, "caa29e3e4b8e268da2e3015a245cf31a21de50535d846a65451c3f666290d827"],
  ["lying_ez_bar_triceps_extension", 3, "91098b7805e4e314d90f4c8f4bfbacb7a5e181fffc281bebd575bd0624792a3f"],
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
