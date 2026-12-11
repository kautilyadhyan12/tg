// The hip thrusts' and the decline sit-up's proof (ROADMAP 54k-iv; spec Part 2 §12.5), a few minutes on the laptop, so it runs
// with the other proof files (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the barbell's Barbell Hip Thrust.mp4, from in front
//     of his feet and above; the dumbbell's dumbbell Hip Thrust.mp4, side on; the decline sit-up's decline sit up1.mp4, side
//     on). Under every replay that must hold and from a phone on the floor: every rep counted by eye, nothing marked, nothing
//     said, but the one rep a passer-by at the bottom hides.
//   - Every hip thrust and sit-up video, as the phone's own pose model read it (test/phone-points): counted, marked and said as
//     the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const HIP_THRUST = readMovement("hip-thrust");
const SIT_UP = readMovement("sit-up");
const VIDEOS = proofVideos();
const PLACES = [
  { label: "hip_thrust_barbell", movement: HIP_THRUST, id: "barbell_hip_thrust", reps: 3 },
  { label: "hip_thrust_dumbbell", movement: HIP_THRUST, id: "dumbbell_hip_thrust", reps: 3 },
  { label: "decline_sit_up_1 2.9-9 s", movement: SIT_UP, id: "decline_sit_up", reps: 2 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));

/** What each loses under a replay, and what it is told there (measured 2026-12-09): only the dumbbell thrust a passer-by at its
 *  bottom hides, which the camera could not see and says so, as the engine says of any rep hidden from it. */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  hip_thrust_barbell: [],
  hip_thrust_dumbbell: ["passer-by at the bottom 2: Keep your whole body in view."],
  "decline_sit_up_1 2.9-9 s": [],
};

describe("where each hip thrust's and the decline sit-up's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps, r.movement] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps, movement: Movement) => {
    const file: ExerciseCamera = readExercise(id, movement);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, movement)).map((s) => s.words);
    const filmed = runMovement(movement, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(movement, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    // Every replay that must hold (a passer-by may hide one rep, never add one), and the phone on the floor: nothing marked.
    expect(rows.filter((r) => r.count < r.least || r.count > r.most || made(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")}`)).toEqual([]);
    // Every rep counted, nothing said and nothing told, but what LOST writes, exactly.
    const off = rows.filter((r) => r.count !== reps || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(off.map((r) => `${r.replay.name} ${String(r.count)}: ${[...new Set([...said(r.reps), ...told(r.reps)])].join(" / ")}`)).toEqual(LOST[label]);
  });
});

describe("every hip thrust and sit-up video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => [p.id, p.movement] as const))("under %s: the phone counts, marks and says what the laptop does", (id, movement: Movement) => {
    const file = readExercise(id, movement);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === movement.name).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    // The same on both, but a difference written on its video (its `phoneOpen`), exactly as written.
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
