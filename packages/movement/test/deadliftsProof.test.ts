// The deadlifts' proof (ROADMAP 54l-i; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof files
// (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the conventional deadlift's Conventional Barbell
//     Deadlift.mp4, the sumo's Sumo Barbell Deadlift2, the kettlebell's Kettlebell Deadlift.mp4, the rack pull's Barbell Rack
//     Pull1 where its camera only drifts, the PVC's PVC Snatch-Grip Deadlift.mp4, the dumbbell Romanian deadlift's Dumbbell
//     Romanian Deadlift1); the barbell Romanian deadlift's, Barbell Romanian Deadlift1, holds no whole rep and its camera moves,
//     so Barbell Romanian Deadlift2, half turned, is proven in its place. Under every replay that must hold and from a phone on
//     the floor: every rep counted by eye (a passer-by hides at most one), nothing marked, nothing said.
//   - Every deadlift video, as the phone's own pose model read it (test/phone-points): counted, marked and said as the
//     laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const DEADLIFT = readMovement("deadlift");
const VIDEOS = proofVideos();
const PLACES = [
  { label: "fresh_deadlift_barbell_0", id: "conventional_barbell_deadlift", reps: 3 },
  { label: "deadlift_sumo_2 2.7-15.1 s", id: "sumo_barbell_deadlift", reps: 2 },
  { label: "deadlift_kettlebell", id: "kettlebell_deadlift", reps: 3 },
  { label: "fresh_rack_pull_barbell 3.1-8.1 s", id: "barbell_rack_pull", reps: 1 },
  { label: "deadlift_snatch_grip_pvc_1 0-4.4 s", id: "pvc_snatch_grip_deadlift", reps: 1 },
  { label: "fresh_romanian_deadlift_barbell_2 0-17.6 s", id: "barbell_romanian_deadlift", reps: 2 },
  { label: "fresh_romanian_deadlift_dumbbell_1", id: "dumbbell_romanian_deadlift", reps: 3 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** The reps each loses under a replay (measured 2026-12-10). */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  fresh_deadlift_barbell_0: [],
  "deadlift_sumo_2 2.7-15.1 s": [],
  deadlift_kettlebell: [],
  // Its one rep in the part played is the one a passer-by between reps walks in front of: hidden, never counted, nothing said.
  "fresh_rack_pull_barbell 3.1-8.1 s": ["passer-by 0"],
  "deadlift_snatch_grip_pvc_1 0-4.4 s": [],
  "fresh_romanian_deadlift_barbell_2 0-17.6 s": [],
  fresh_romanian_deadlift_dumbbell_1: [],
};

describe("where each deadlift's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id, DEADLIFT);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, DEADLIFT)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    const filmed = runMovement(DEADLIFT, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(DEADLIFT, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const wrong = rows.filter((r) => r.count < r.least || r.count > r.most || made(r.reps).length > 0 || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });
});

describe("every deadlift video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => p.id))("under %s: the phone counts, marks and says what the laptop does", (id) => {
    const file = readExercise(id, DEADLIFT);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === DEADLIFT.name).map((e) => forMovement(e, DEADLIFT.name));
    const rows = phoneTable(DEADLIFT, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    // The same on both, but a difference written on its video (its `phoneOpen`), exactly as written.
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
