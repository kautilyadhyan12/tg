// The overhead presses' proof (ROADMAP 54k-ii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other
// proof files (vitest.config.ts `PROOF_FILES`, GitHub's "overhead-press" part).
//   - Where each exercise's phone stands (54k-ii's plan, Kd's "a" of 2026-12-08): the video its clip is made from. The
//     barbell's, Barbell Overhead Press.mp4; the kettlebell's, Kettlebell Overhead Press.mp4; the dumbbell's, both of its
//     clips' sources (Dumbbell Shoulder Press standing1, played from 2.2 s where she first stands, and Dumbbell Strict Shoulder Press1's side-on take).
//     Under every replay that must hold and from a phone on the floor: every press counted by eye (a passer-by hides at most
//     one), nothing marked, nothing said.
//   - Every press video of the three, as the phone's own pose model read it (test/phone-points): counted, marked and said as
//     the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const PRESS = readMovement("overhead-press");
const VIDEOS = proofVideos();
const PLACES = [
  { label: "fresh_overhead_press_barbell", id: "barbell_overhead_press", reps: 3 },
  { label: "overhead_press_kettlebell", id: "kettlebell_overhead_press", reps: 3 },
  { label: "shoulder_press_dumbbell_1 2.2-7 s", id: "dumbbell_shoulder_press", reps: 1 },
  { label: "strict_press_dumbbell_1 0-3.1 s", id: "dumbbell_shoulder_press", reps: 1 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** The reps each loses under a replay: only ever the one a passer-by hides, which is then another movement or unseen, and
 *  silent. */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  fresh_overhead_press_barbell: ["passer-by 2", "passer-by at the bottom 2"],
  overhead_press_kettlebell: ["passer-by at the bottom 2"],
  "shoulder_press_dumbbell_1 2.2-7 s": ["passer-by at the bottom 0"],
  "strict_press_dumbbell_1 0-3.1 s": ["passer-by 0", "passer-by at the bottom 0"],
};

describe("where each overhead press's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i presses counted, nothing marked, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id, PRESS);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, PRESS)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    const filmed = runMovement(PRESS, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(PRESS, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const wrong = rows.filter((r) => r.count < r.least || r.count > r.most || made(r.reps).length > 0 || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });
});

describe("every press video of the three, as the phone's own pose model read it", () => {
  const press = MOVEMENT_VIDEOS.filter((e) => e.movement === PRESS.name && e.file.match(/strict_press|shoulder_press_dumbbell|overhead_press_kettlebell_2|overhead_press_barbell_1/) !== null);
  it.each(PLACES.map((p) => [p.id] as const).filter((x, k, all) => all.findIndex((y) => y[0] === x[0]) === k))("under %s: the phone counts, marks and says what the laptop does", (id) => {
    const file = readExercise(id, PRESS);
    const entries = press.map((e) => forMovement(e, PRESS.name));
    const rows = phoneTable(PRESS, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    // The same on both, but a difference written on its video (its `phoneOpen`), exactly as written.
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
    expect(rows.filter((r) => r.entry.phoneOpen !== undefined).map((r) => r.label)).toEqual(["strict_press_barbell_1 0-7.33 s"]);
  });
});
