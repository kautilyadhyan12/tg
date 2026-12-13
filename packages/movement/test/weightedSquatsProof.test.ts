// The squats with a weight's proof (ROADMAP 54k-i; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other
// proof files (vitest.config.ts `PROOF_FILES`, GitHub's "references-squats" part).
//   - Where each exercise's phone stands (54k-i's plan, Kd's go of 2026-12-08): its reference video, its clip's source, or,
//     for the back squat and the kettlebell front squat, whose clip sources cannot be judged (a camera that moves; no whole
//     squat), the video proven in its place; under every replay that must hold, from a phone on the floor and on the phone's
//     own reading: every rep counted by eye, nothing marked, nothing said.
//   - The kettlebell front squat's clip source, with no whole squat in it, counts 0 and says nothing under each.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const PLACES = [
  { label: "back_squat_barbell_2", id: "barbell_back_squat", reps: 2 },
  { label: "front_squat_barbell_1", id: "barbell_front_squat", reps: 2 },
  { label: "front_squat_kettlebell_1", id: "kettlebell_front_squat", reps: 3 },
  { label: "goblet_squat_kettlebell_0", id: "kettlebell_goblet_squat", reps: 1 },
  { label: "zercher_squat_1", id: "barbell_zercher_squat", reps: 4 },
  { label: "front_squat_pvc_2", id: "pvc_front_squat", reps: 3 },
  { label: "overhead_squat_barbell_1 2.15-12.6 s", id: "barbell_overhead_squat", reps: 3 },
  { label: "overhead_squat_pvc_5", id: "pvc_overhead_squat", reps: 3 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const rowsOf = (label: string, file: ExerciseCamera) =>
  replayTable(readMovement(file.movement), [videoOf(label)], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);

describe("where each squat with a weight's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id);
    const movement: Movement = readMovement(file.movement);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const filmed = runMovement(movement, v.video, file);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, movement)).map((s) => s.words);
    expect([filmed.count, made(filmed.reps), said(filmed.reps)]).toEqual([reps, [], []]);
    // Every replay that must hold (a passer-by at the bottom may hide one rep, never add one), and the phone on the floor.
    const rows = rowsOf(label, file);
    expect(rows.length).toBe(15);
    const wrong = rows.filter((r) => r.replay.name !== "on the floor" && (r.count < r.least || r.count > r.most || made(r.reps).length > 0 || said(r.reps).length > 0));
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")}`)).toEqual([]);
    const floor = rows.find((r) => r.replay.name === "on the floor");
    expect([floor?.count, made(floor?.reps ?? []), said(floor?.reps ?? [])]).toEqual([FLOOR[label]?.count ?? reps, [], FLOOR[label]?.said ?? []]);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });

  it.each(PLACES.map((r) => [r.label, r.id] as const))("%s under %s: the phone's own reading counts, marks and says what the laptop does", (label, id) => {
    const file = readExercise(id);
    const movement = readMovement(file.movement);
    const entry = MOVEMENT_VIDEOS.find((e) => labelOf(e, e.file.split("/").pop() ?? "") === label);
    if (entry === undefined) throw new Error(`no entry ${label}`);
    const [row] = phoneTable(movement, [forMovement(entry, movement.name)], undefined, file);
    expect([row?.verdict, row?.why]).toEqual(["same", []]);
  });

  it("the kettlebell front squat's clip source, with no whole squat in it, counts 0 and says nothing under every replay that must hold and on the floor", () => {
    const file = readExercise("kettlebell_front_squat");
    const rows = rowsOf("front_squat_kettlebell_2 0-4.2 s", file);
    expect(rows.filter((r) => r.count !== 0 || r.reps.some((x) => x.reason !== null)).map((r) => r.replay.name)).toEqual([]);
  });
});

/** The reps each loses under a replay: only ever one rep a passer-by hides, at the bottom or between reps where the reps run
 *  with no pause, so it is another movement or unseen and silent, as 54c's goblet squat loses its hidden squat; and, on the
 *  floor, what the floor's redraw cannot read (`FLOOR`). */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  back_squat_barbell_2: ["passer-by at the bottom 1"],
  front_squat_barbell_1: ["passer-by at the bottom 1"],
  front_squat_kettlebell_1: ["passer-by 2", "passer-by at the bottom 2"],
  goblet_squat_kettlebell_0: ["passer-by at the bottom 0"],
  zercher_squat_1: ["passer-by 3", "passer-by at the bottom 3", "on the floor 0"],
  front_squat_pvc_2: ["passer-by at the bottom 2"],
  "overhead_squat_barbell_1 2.15-12.6 s": ["passer-by at the bottom 2"],
  overhead_squat_pvc_5: ["passer-by at the bottom 2"],
};

/** On the floor (shown, not held: spec §12.5 "As built, the floor view"), where it is not every rep, and why. The Zercher
 *  squat's knees fold to 47 degrees, the deepest of the eight: through each bottom the redraw's picture and the hip-height
 *  phone's 3D points it keeps put the hips more than 0.15 of a leg apart, past what the picture is trusted within, for 0.8 s,
 *  so the hips' height is not read and each squat is unseen, as the barbell front squat's last is (52a-ii-b-ii-a). As filmed
 *  and under every replay that must hold it counts every squat but one a passer-by hides. */
const FLOOR: Partial<Record<(typeof PLACES)[number]["label"], { readonly count: number; readonly said: readonly string[] }>> = {
  zercher_squat_1: { count: 0, said: ["Keep your whole body in view.", "Keep your whole body in view."] },
};
