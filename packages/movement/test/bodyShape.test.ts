import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { exerciseCameraSchema, wideExercisesSchema, type MovementFrame, type SeenPoint } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { VIDEOS_OF, WIDE, exercisesOf, isWide, shapeOf, videosOf, widthForHeight } from "../scripts/bodyShape.js";
import { proofVideos } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";

// Which exercises lie wide on the picture (ROADMAP 53q-ii), worked out from their real videos: the file the app reads is what the videos
// say today, and a new exercise is red here until its videos are named.

const ROOT = join(import.meta.dirname, "..");
const FILES = readdirSync(join(ROOT, "exercises")).map((f) => exerciseCameraSchema.parse(JSON.parse(readFileSync(join(ROOT, "exercises", f), "utf8"))));
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => v.movement !== null));

describe("the app's file is what the videos say", () => {
  const shapes = Object.keys(VIDEOS_OF).map((e) => shapeOf(e, VIDEOS));

  it("wide-exercises.json holds the wide ones, and no other (`body-shape --write` puts it right)", () => {
    const kept = wideExercisesSchema.parse(JSON.parse(readFileSync(join(ROOT, "wide-exercises.json"), "utf8")));
    expect(kept).toEqual(shapes.filter(isWide).map((s) => s.exercise).sort());
  });

  // What anybody would say of them, from outside the numbers: somebody lying down is wide, somebody standing is not.
  it.each(["decline_sit_up", "weight_plate_sit_up", "close_grip_kettlebell_floor_press", "dumbbell_hip_thrust", "bar_facing_burpee", "hip_extension_45_degree"])("%s, lying or on the hands and feet: wide", (e) => {
    expect(shapes.find((s) => s.exercise === e)?.ratio ?? 0).toBeGreaterThan(WIDE);
  });
  it.each(["squat", "barbell_back_squat", "conventional_barbell_deadlift", "barbell_overhead_press", "barbell_curl", "calf_raise", "barbell_split_jerk", "two_handed_kettlebell_swing", "bent_over_barbell_row", "barbell_forward_lunge"])("%s, standing: never", (e) => {
    expect(shapes.find((s) => s.exercise === e)?.ratio ?? 9).toBeLessThan(0.8);
  });

  it("every exercise has at least one video that holds its whole body", () => {
    expect(shapes.filter((s) => s.ratio === null).map((s) => s.exercise)).toEqual([]);
  });
});

describe("whose video is whose", () => {
  it("every camera file, and the hold in Try the camera, has its videos named, each showing its own movement", () => {
    const wrong = FILES.flatMap((file) => {
      const own = videosOf(file.id, VIDEOS);
      if (own.length === 0) return [`${file.id}: name its videos in scripts/bodyShape.ts VIDEOS_OF, then body-shape --write`];
      return own.filter((v) => v.entry.movement !== file.movement).map((v) => `${file.id}: ${v.video.label} shows the ${String(v.entry.movement)}`);
    });
    expect(wrong).toEqual([]);
    expect(Object.keys(VIDEOS_OF).filter((e) => e !== "l-sit" && !FILES.some((f) => f.id === e))).toEqual([]);
  });

  it("every name finds a video, and the longest name wins", () => {
    const files = MOVEMENT_VIDEOS.map((v) => v.file.split("/").at(-1) ?? "");
    expect(Object.values(VIDEOS_OF).flat().filter((n) => !files.some((f) => f.startsWith(n)))).toEqual([]);
    expect(exercisesOf("movement-points/calf_raise")).toEqual(["calf_raise"]);
    expect(exercisesOf("movement-points/calf_raise_smith_1")).toEqual(["smith_machine_standing_calf_raise"]);
    expect(exercisesOf("movement-points/bench_flat_barbell")).toHaveLength(3);
    expect(exercisesOf("movement-points/usual_v02")).toEqual([]);
  });
});

describe("how wide for how tall", () => {
  /** A frame whose parts all lie on the corners of this box, in shares of a picture this wide for its height. */
  const frame = (t: number, box: readonly [number, number, number, number], aspect: number, present = 0.99): MovementFrame => ({
    t,
    aspect,
    down: null,
    people: [{ points: Array.from({ length: 33 }, (_, i): SeenPoint => [i % 2 === 0 ? box[0] : box[1], i % 4 < 2 ? box[2] : box[3], 0, 0.99, present]), world: null }],
  });
  const many = (n: number, of: (i: number) => MovementFrame) => Array.from({ length: n }, (_, i) => of(i));

  it("read in true sizes, whatever the picture's own shape", () => {
    expect(widthForHeight(many(50, (i) => frame(i, [0.2, 0.8, 0.4, 0.6], 1)))).toBeCloseTo(3);
    expect(widthForHeight(many(50, (i) => frame(i, [0.2, 0.8, 0.4, 0.6], 0.5)))).toBeCloseTo(1.5);
  });
  it("over the whole set: somebody who stands, then lies across the picture, takes both", () => {
    expect(widthForHeight(many(100, (i) => (i < 50 ? frame(i, [0.1, 0.2, 0.1, 0.9], 2) : frame(i, [0.1, 0.9, 0.8, 0.9], 2))))).toBeCloseTo(2);
  });
  it("one frame's wrong guess is no part of it", () => {
    expect(widthForHeight(many(100, (i) => frame(i, i === 40 ? [0, 1, 0.4, 0.6] : [0.4, 0.6, 0.4, 0.6], 1)))).toBeCloseTo(1);
  });
  it("a body off the picture in most frames, or not there, says nothing; and nothing is never wide", () => {
    expect(widthForHeight(many(50, (i) => frame(i, [-0.2, 0.8, 0.4, 0.6], 1)))).toBeNull();
    expect(widthForHeight(many(50, (i) => frame(i, [0.2, 0.8, 0.4, 0.6], 1, 0.1)))).toBeNull();
    expect(isWide({ exercise: "x", ratio: null, people: 0, videos: [] })).toBe(false);
    expect([isWide({ exercise: "x", ratio: 1.09, people: 1, videos: [] }), isWide({ exercise: "x", ratio: 1.1, people: 1, videos: [] })]).toEqual([false, true]);
  });
});
