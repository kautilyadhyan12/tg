// The lunges' and the step-up's proof (ROADMAP 54k-iii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the
// other proof files (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the kettlebell's Kettlebell Forward Lunge1; the
//     barbell's, Barbell Forward Lunge2's second take; the reverse lunge's, Dumbbell Reverse Lunge.mp4; the step-up's, Dumbbell
//     Step-Up1). Under every replay that must hold and from a phone on the floor: every rep counted by eye (a passer-by hides
//     at most one), nothing marked, nothing said.
//   - Every lunge and step-up video, as the phone's own pose model read it (test/phone-points): counted, marked and said as
//     the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const LUNGE = readMovement("lunge");
const STEP_UP = readMovement("step-up");
const VIDEOS = proofVideos();
const PLACES = [
  { label: "lunge_forward_kettlebell", movement: LUNGE, id: "kettlebell_forward_lunge", reps: 3 },
  { label: "fresh_lunge_forward_barbell_2 4.33-11.3 s", movement: LUNGE, id: "barbell_forward_lunge", reps: 3 },
  { label: "lunge_reverse_dumbbell", movement: LUNGE, id: "dumbbell_reverse_lunge", reps: 2 },
  { label: "fresh_step_up_dumbbell_1", movement: STEP_UP, id: "dumbbell_step_up", reps: 2 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** The reps each loses under a replay: none (measured 2026-12-09). */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  lunge_forward_kettlebell: [],
  "fresh_lunge_forward_barbell_2 4.33-11.3 s": [],
  lunge_reverse_dumbbell: [],
  fresh_step_up_dumbbell_1: [],
};

describe("where each lunge's and the step-up's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps, r.movement] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps, movement: Movement) => {
    const file: ExerciseCamera = readExercise(id, movement);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, movement)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    const filmed = runMovement(movement, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(movement, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const wrong = rows.filter((r) => r.count < r.least || r.count > r.most || made(r.reps).length > 0 || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });
});

describe("every lunge and step-up video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => [p.id, p.movement] as const))("under %s: the phone counts, marks and says what the laptop does", (id, movement: Movement) => {
    const file = readExercise(id, movement);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === movement.name).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    // The same on both, but a difference written on its video (its `phoneOpen`), exactly as written.
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
