// The kettlebell swings' and the kettlebell snatch's proof (ROADMAP 54t-i; spec Part 2 §12.5), a few minutes on the laptop, so it
// runs with the other proof files (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the two-handed swing's Two-Handed Kettlebell Swing.mp4,
//     the one-handed swing's One-Handed Kettlebell Swing2, the snatch's Kettlebell Snatch.mp4, each side on). Under every replay
//     that must hold and from a phone on the floor: every rep counted by eye, nothing marked, nothing said, but what LOST writes.
//   - Every swing and snatch video, as the phone's own pose model read it (test/phone-points): counted, marked and said as the
//     laptop's reading is, under each exercise's file, and under the deadlift and the good morning, the nearest hinges, which
//     count none of them.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const SWING = readMovement("swing");
const SNATCH = readMovement("kettlebell-snatch");
const PLACES = [
  { label: "swing_kettlebell", id: "two_handed_kettlebell_swing", movement: SWING, reps: 3 },
  { label: "swing_one_hand_2 0.6-4.16 s", id: "one_handed_kettlebell_swing", movement: SWING, reps: 2 },
  { label: "fresh_snatch_kettlebell", id: "kettlebell_snatch", movement: SNATCH, reps: 4 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** What each loses under a replay, and what it is told there (measured 2026-12-21): only the swings that a passer-by hides, as
 *  that replay allows, each silently: a swing whose arm the camera cannot see after its bottom is another movement ("or another
 *  movement"), never told to step into view. */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  // Her third swing hidden by a passer-by walking past at its bottom.
  swing_kettlebell: ["passer-by at the bottom 2: "],
  // His two swings follow each other with no pause, so a passer-by between them hides one; at a bottom, the same.
  "swing_one_hand_2 0.6-4.16 s": ["passer-by 1: ", "passer-by at the bottom 1: "],
  fresh_snatch_kettlebell: [],
};

describe("where each exercise's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps) => {
    const place = PLACES.find((p) => p.label === label);
    if (place === undefined) throw new Error(label);
    const file: ExerciseCamera = readExercise(id, place.movement);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, place.movement)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    const filmed = runMovement(place.movement, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(place.movement, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    // Every replay that must hold (a passer-by may hide one rep, never add one), and the phone on the floor: nothing marked.
    expect(rows.filter((r) => r.count < r.least || r.count > r.most || made(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")}`)).toEqual([]);
    // Every rep counted, nothing said and nothing told, but what LOST writes, exactly.
    const off = rows.filter((r) => r.count !== reps || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(off.map((r) => `${r.replay.name} ${String(r.count)}: ${[...new Set([...said(r.reps), ...told(r.reps)])].join(" / ")}`)).toEqual(LOST[label]);
  });
});

describe("every swing and snatch video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => [p.id, p.movement] as const))("under %s: the phone counts, marks and says what the laptop does", (id, movement) => {
    const file = readExercise(id, movement);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === movement.name).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });

  it.each(["deadlift", "good-morning"])("under the %s, the phone counts and says of them what the laptop does", (name) => {
    const movement = readMovement(name);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === SWING.name || e.movement === SNATCH.name).map((e) => forMovement(e, name));
    const rows = phoneTable(movement, entries);
    expect(rows.length).toBe(9);
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
