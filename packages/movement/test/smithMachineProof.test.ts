// The Smith machine squat's and hip thrust's proof (ROADMAP 54f; spec Part 2 §12.5), a few minutes on the laptop, so it
// runs with the other proof files (vitest.config.ts `PROOF_FILES`, GitHub's "references-squats" part).
//   - Each exercise's reference video, the clip members are shown and so where they stand the phone (Kd, 2026-12-03:
//     "make sure things from these direction is proper accurate"), under every replay that must hold, from a phone on the
//     floor and on the phone's own reading: every rep counted by eye, nothing marked, nothing said.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const REFERENCES = [
  { label: "smith_squat_3", id: "smith_machine_squat", reps: 3 },
  { label: "hip_thrust_smith_1 0-8.2 s", id: "smith_machine_hip_thrust", reps: 2 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

describe("each Smith machine reference video, where members stand the phone: exact under every replay, on the floor and on the phone", () => {
  it.each(REFERENCES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id);
    const movement: Movement = readMovement(file.movement);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const filmed = runMovement(movement, v.video, file);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, movement)).map((s) => s.words);
    expect([filmed.count, made(filmed.reps), said(filmed.reps)]).toEqual([reps, [], []]);
    // Every replay that must hold (a passer-by at the bottom may hide one rep, never add one), and the phone on the floor.
    const rows = replayTable(movement, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const wrong = rows.filter((r) => r.count < r.least || r.count > r.most || made(r.reps).length > 0 || said(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")}`)).toEqual([]);
    expect(rows.find((r) => r.replay.name === "on the floor")?.count).toBe(reps);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });

  it.each(REFERENCES.map((r) => [r.label, r.id] as const))("%s under %s: the phone's own reading counts, marks and says what the laptop does", (label, id) => {
    const file = readExercise(id);
    const movement = readMovement(file.movement);
    const entry = MOVEMENT_VIDEOS.find((e) => labelOf(e, e.file.split("/").pop() ?? "") === label);
    if (entry === undefined) throw new Error(`no entry ${label}`);
    const [row] = phoneTable(movement, [forMovement(entry, movement.name)], undefined, file);
    expect([row?.verdict, row?.why]).toEqual(["same", []]);
  });
});

/** The reps each reference loses under a replay: only ever one hidden by a passer-by at the bottom, whose legs hide that
 *  rep's bottom, so it is another movement and silent, as 54c's goblet squat loses its hidden squat. */
const LOST: Record<(typeof REFERENCES)[number]["label"], string[]> = {
  smith_squat_3: ["passer-by at the bottom 2"],
  "hip_thrust_smith_1 0-8.2 s": [],
};
