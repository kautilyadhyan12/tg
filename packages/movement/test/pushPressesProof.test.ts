// The push press's and the jerks' proof (ROADMAP 54s-i; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the
// other proof files (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the push press's Barbell Push Press1 and the split
//     jerk's Split Jerk2, turned a little from side on; the kettlebell push press's Kettlebell Push Press2 and the push jerk's
//     Push Jerk1, from the front). Under every replay that must hold and from a phone on the floor: every rep counted by eye,
//     nothing marked, nothing said, but what LOST writes.
//   - Every push press and jerk video, as the phone's own pose model read it (test/phone-points): counted, marked and said as
//     the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const PUSH_PRESS = readMovement("push-press");
const PLACES = [
  { label: "push_press_barbell_1 2.1-8.73 s", id: "barbell_push_press", reps: 3 },
  { label: "push_press_kettlebell_2", id: "kettlebell_push_press", reps: 4 },
  { label: "push_jerk_barbell_1 3-8.6 s", id: "barbell_push_jerk", reps: 1 },
  { label: "split_jerk_barbell_2 0.45-4.76 s", id: "barbell_split_jerk", reps: 1 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** What each loses under a replay, and what it is told there (measured 2026-12-11): only the split jerk's one rep, which a passer-by
 *  between reps hides, as the replay allows. */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  "push_press_barbell_1 2.1-8.73 s": [],
  push_press_kettlebell_2: [],
  "push_jerk_barbell_1 3-8.6 s": [],
  // Her one split jerk, hidden by a passer-by walking past between reps: the rep it covers is not seen, and nothing is said.
  "split_jerk_barbell_2 0.45-4.76 s": ["passer-by 0: "],
};

describe("where each exercise's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id, PUSH_PRESS);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, PUSH_PRESS)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    const filmed = runMovement(PUSH_PRESS, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(PUSH_PRESS, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    // Every replay that must hold (a passer-by may hide one rep, never add one), and the phone on the floor: nothing marked.
    expect(rows.filter((r) => r.count < r.least || r.count > r.most || made(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")}`)).toEqual([]);
    // Every rep counted, nothing said and nothing told, but what LOST writes, exactly.
    const off = rows.filter((r) => r.count !== reps || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(off.map((r) => `${r.replay.name} ${String(r.count)}: ${[...new Set([...said(r.reps), ...told(r.reps)])].join(" / ")}`)).toEqual(LOST[label]);
  });
});

describe("every push press and jerk video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => p.id))("under %s: the phone counts, marks and says what the laptop does", (id) => {
    const file = readExercise(id, PUSH_PRESS);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === PUSH_PRESS.name).map((e) => forMovement(e, PUSH_PRESS.name));
    const rows = phoneTable(PUSH_PRESS, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
