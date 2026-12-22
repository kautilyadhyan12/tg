// The cleans' proof (ROADMAP 54t-ii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof files
// (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the hang power clean's Barbell Hang Power Clean1, side
//     on; the dumbbell power clean's Dumbbell Power Clean1, facing; the sumo deadlift high pull's Barbell Sumo Deadlift High Pull3
//     and the clean and jerk's Barbell Clean and Jerk4, half turned). Under every replay that must hold and from a phone on the
//     floor: every rep counted by eye, nothing marked, nothing said, but what LOST writes.
//   - Every clean, high pull and clean and jerk video, as the phone's own pose model read it (test/phone-points): counted, marked
//     and said as the laptop's reading is, under each exercise's file, and under the deadlift, the swing, the curl and the push
//     press, the nearest, which count none of them but the cases written on the videos.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { FLOOR_LENS, REPLAYS, onTheFloor } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const CLEAN = readMovement("clean");
const HIGH_PULL = readMovement("high-pull");
const CLEAN_AND_JERK = readMovement("clean-and-jerk");
const PLACES = [
  { label: "hang_power_clean_barbell_1", id: "barbell_hang_power_clean", movement: CLEAN, reps: 2 },
  { label: "power_clean_dumbbell_1 1.5-7.6 s", id: "dumbbell_power_clean", movement: CLEAN, reps: 2 },
  { label: "sumo_deadlift_high_pull_3", id: "barbell_sumo_deadlift_high_pull", movement: HIGH_PULL, reps: 3 },
  { label: "clean_and_jerk_barbell_4 0-11.9 s", id: "barbell_clean_and_jerk", movement: CLEAN_AND_JERK, reps: 1 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** What each loses under a replay, and what it is told there (measured 2026-12-21). */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  hang_power_clean_barbell_1: [],
  "power_clean_dumbbell_1 1.5-7.6 s": [],
  sumo_deadlift_high_pull_3: [],
  "clean_and_jerk_barbell_4 0-11.9 s": [],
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

// Round one, H1: the phone on the floor is where most members stand it (Kd, 2026-11-20), and only the four references were tried.
// Every judged set, at four of the leans his own floor phone stood at (6.4 to 14.5 degrees, scripts/replays.ts).
describe("every judged set from a phone on the floor, at each lean a real one stood at: every rep by eye", () => {
  it.each([CLEAN, HIGH_PULL, CLEAN_AND_JERK].map((m) => [m.name, m] as const))("%s", (_name, movement) => {
    const judged = VIDEOS.filter((v) => v.entry.movement === movement.name && v.entry.reps !== null);
    expect(judged.length).toBeGreaterThanOrEqual(3);
    const rows = judged.flatMap((v) => [6.4, 12.6, 14, 14.5].map((lean) => [v.video.label, lean, runMovement(movement, { ...v.video, frames: onTheFloor(FLOOR_LENS, lean)(v.video.frames) }), v.entry.reps] as const));
    expect(rows.filter(([, , run, reps]) => run.count !== reps || run.reps.some((r) => r.reason !== null)).map(([label, lean, run]) => [label, lean, run.count])).toEqual([]);
  });
});

describe("every clean, high pull and clean and jerk video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => [p.id, p.movement] as const))("under %s: the phone counts, marks and says what the laptop does", (id, movement) => {
    const file = readExercise(id, movement);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === movement.name).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });

  it.each(["deadlift", "swing", "curl", "push-press", "squat"])("under the %s, the phone counts and says of them what the laptop does", (name) => {
    const movement = readMovement(name);
    const mine = new Set([CLEAN.name, HIGH_PULL.name, CLEAN_AND_JERK.name]);
    const entries = MOVEMENT_VIDEOS.filter((e) => mine.has(e.movement ?? "")).map((e) => forMovement(e, name));
    const rows = phoneTable(movement, entries);
    expect(rows.length).toBe(20);
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
