// The front raise's and the overhead press's proof (ROADMAP 54d; spec Part 2 §12.5), with the proof files (vitest.config.ts
// `PROOF_FILES`, GitHub's "front-raise" part).
//   - Each exercise's reference video, the clip members are shown and so where they stand the phone (Kd, 2026-12-02), under
//     every replay that must hold and from a phone on the floor: every rep counted by eye but the one a passer-by hides,
//     nothing said.
//   - The other plate videos from a phone on the floor: every rep counted.
//   - Every plate video of the two, as the phone's own pose model read it (test/phone-points): counted, marked and said as the
//     laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement } from "@app/shared";
import { openRow, proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const REFERENCES = [
  { label: "front_raise_plate_2", id: "weight_plate_front_raise", reps: 2 },
  { label: "overhead_press_plate_3", id: "weight_plate_overhead_press", reps: 3 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

describe("each reference video, where members stand the phone: exact under every replay and on the floor, but the rep a passer-by hides", () => {
  it.each(REFERENCES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id);
    const movement: Movement = readMovement(file.movement);
    const v = videoOf(label);
    expect([v.entry.reps, v.entry.view]).toEqual([reps, "side"]);
    const filmed = runMovement(movement, v.video, file);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, movement)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    // Every replay that must hold, and the phone on the floor: nothing said or told anywhere (and nothing marked, which neither
    // file can do yet: it checks no mistake; kept so the day one is checked, it is proven here too).
    const rows = replayTable(movement, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const wrong = rows.filter((r) => made(r.reps).length > 0 || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${made(r.reps).join(",")} ${said(r.reps).join(" / ")} ${told(r.reps).join(" / ")}`)).toEqual([]);
    // Every rep counted, on the floor too; but the rep whose top a passer-by hides, legs and all, is not seen, so it is
    // another movement with no word ("legs still" must be seen), as the goblet squat's reference loses its hidden squat (54c).
    // Since 54k-ii the press reads its legs over the half second before each press too, and a passer-by walking past between
    // two presses hides that moment of the next, which is then another movement, silent (a push press a passer-by hid was
    // counted): the press loses that one too.
    const lost = label === "overhead_press_plate_3" ? [`passer-by ${String(reps - 1)}`, `passer-by at the bottom ${String(reps - 1)}`] : [`passer-by at the bottom ${String(reps - 1)}`];
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(lost);
    const hidden = rows.find((r) => r.replay.name === "passer-by at the bottom");
    expect(hidden?.reps.filter((x) => x.verdict !== "counted").map((x) => [x.verdict, x.rule, x.reason])).toEqual([["other", "legs still", null]]);
  });
});

describe("the other plate videos from a phone on the floor", () => {
  it.each([
    ["front-raise", ["front_raise_plate", "front_raise_plate_3 1.65-7 s"], []],
    ["overhead-press", ["overhead_press_plate_1", "overhead_press_plate_2"], []],
  ] as const)("%s: every rep counted, no case written on any video, and nothing said", (name, labels, open) => {
    const movement = readMovement(name);
    // As filmed, each counts what the eye counts (plateArms.test.ts); the table reads each entry for the movement itself.
    const vs = labels.map(videoOf);
    expect(vs.map((v) => runMovement(movement, v.video).count)).toEqual(vs.map((v) => forMovement(v.entry, name).reps));
    const rows = replayTable(movement, vs, REPLAYS.filter((r) => r.name === "on the floor"));
    expect(rows.length).toBe(labels.length);
    expect(rows.filter((r) => r.count !== r.entry.reps && !openRow(r)).map((r) => [r.label, r.count])).toEqual([]);
    expect(rows.filter(openRow).map((r) => r.label)).toEqual(open);
    expect(rows.flatMap((r) => r.reps.filter((x) => x.reason !== null).map((x) => [r.label, x.reason]))).toEqual([]);
  });
});

describe("every plate video of the two, as the phone's own pose model read it", () => {
  it.each([
    ["weight_plate_front_raise", ["front_raise_plate", "front_raise_plate_2", "front_raise_plate_3"]],
    ["weight_plate_overhead_press", ["overhead_press_plate_1", "overhead_press_plate_2", "overhead_press_plate_3"]],
  ] as const)("under %s: the phone counts, marks and says what the laptop does", (id, labels) => {
    const file = readExercise(id);
    const movement = readMovement(file.movement);
    const entries = labels.map((label) => {
      const e = MOVEMENT_VIDEOS.find((x) => x.file.endsWith(`/${label}`));
      if (e === undefined) throw new Error(`no entry ${label}`);
      return forMovement(e, movement.name);
    });
    const rows = phoneTable(movement, entries, undefined, file);
    expect(rows.map((r) => [r.label, r.verdict, r.why])).toEqual(rows.map((r) => [r.label, "same", []]));
    expect(rows.map((r) => r.phone?.count)).toEqual(entries.map((e) => e.reps));
  });
});
