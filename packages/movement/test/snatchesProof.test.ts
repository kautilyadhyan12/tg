// The snatches' proof (ROADMAP 54t-iii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof files
// (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the power snatch's Barbell Power Snatch1 and the snatch
//     balance's Barbell Snatch Balance1, facing; the squat snatch's Barbell Squat Snatch1, half turned; the dumbbell's Dumbbell Squat
//     Snatch4, side on). Under every replay that must hold and from a phone on the floor: every rep counted by eye, nothing marked,
//     nothing said, but what LOST writes.
//   - Every judged set from a phone on the floor, at each lean a real one stood at.
//   - Every judged set, on the laptop's reading and the phone's own, with every point shaken twenty times over and with the phone up to
//     24 degrees further round the person either way (round one, T2: one snatch counted as two, and one was never begun).
//   - Every snatch video as the phone's own pose model read it (test/phone-points): counted, marked and said as the laptop's
//     reading is, under each exercise's file, and under the movements nearest to them.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { FLOOR_LENS, REPLAYS, onTheFloor, shaken } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { phoneFrames, turnedBy } from "./helpers/shakenAndTurned.js";

const VIDEOS = proofVideos();
const SNATCH = readMovement("snatch");
const SQUAT_SNATCH = readMovement("squat-snatch");
const BALANCE = readMovement("snatch-balance");
const PLACES = [
  { label: "snatch_power_barbell_1", id: "barbell_power_snatch", movement: SNATCH, reps: 1 },
  { label: "snatch_squat_barbell_1 0-9.85 s", id: "barbell_squat_snatch", movement: SQUAT_SNATCH, reps: 2 },
  { label: "snatch_squat_dumbbell_4 0-5.9 s", id: "dumbbell_squat_snatch", movement: SQUAT_SNATCH, reps: 1 },
  { label: "snatch_balance_barbell_1 0-7.9 s", id: "barbell_snatch_balance", movement: BALANCE, reps: 1 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** What each loses under a replay, and what it is told there (measured 2026-12-27). */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  snatch_power_barbell_1: [],
  "snatch_squat_barbell_1 0-9.85 s": [],
  "snatch_squat_dumbbell_4 0-5.9 s": [],
  "snatch_balance_barbell_1 0-7.9 s": [],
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

// The phone on the floor is where most members stand it (Kd, 2026-11-20; 54t-ii's round one, H1): every judged set, at four of the
// leans his own floor phone stood at (6.4 to 14.5 degrees, scripts/replays.ts).
describe("every judged set from a phone on the floor, at each lean a real one stood at: every rep by eye", () => {
  it.each([SNATCH, SQUAT_SNATCH, BALANCE].map((m) => [m.name, m] as const))("%s", (_name, movement) => {
    const judged = VIDEOS.filter((v) => v.entry.movement === movement.name && v.entry.reps !== null);
    expect(judged.length).toBeGreaterThanOrEqual(2);
    const rows = judged.flatMap((v) => [6.4, 12.6, 14, 14.5].map((lean) => [v.video.label, lean, runMovement(movement, { ...v.video, frames: onTheFloor(FLOOR_LENS, lean)(v.video.frames) }), v.entry.reps] as const));
    expect(rows.filter(([, , run, reps]) => run.count !== reps || run.reps.some((r) => r.reason !== null)).map(([label, lean, run]) => [label, lean, run.count])).toEqual([]);
  });
});

// The held replays shake a set once and never turn the phone (helpers/shakenAndTurned.ts). Turned 18 to 26 degrees, Barbell Squat Snatch1
// counted 3 of its 2; turned 3 to 8, in steps no wider than 2, Dumbbell Squat Snatch4 counted 0 of its 1, and at 12 it was right again.
describe("one snatch is one, and none is lost: shaken, and the phone further round, on both readings", () => {
  const SETS = VIDEOS.filter((v) => v.entry.reps !== null).flatMap((v) => {
    const own = [SNATCH, SQUAT_SNATCH, BALANCE].find((m) => m.name === v.entry.movement);
    return own === undefined ? [] : [[v.video.label, own, v] as const];
  });
  const TURNS = [...Array.from({ length: 25 }, (_, k) => 2 * k - 24), -7, -5, -3, 3, 5, 7].filter((d) => d !== 0);
  const readings = (v: (typeof SETS)[number][2]) => {
    const phone = phoneFrames(v.entry);
    if (phone === null) throw new Error(`the phone has not read ${v.video.label}`);
    return [["laptop", v.video.frames], ["phone", phone]] as const;
  };

  it("tries every judged set: 2 of the power snatch, 7 of the squat snatch, 4 of the snatch balance", () => {
    expect([SNATCH, SQUAT_SNATCH, BALANCE].map((m) => SETS.filter(([, own]) => own === m).length)).toEqual([2, 7, 4]);
  });

  it.each(SETS)("%s, every point shaken 1 cm afresh, twenty draws of each reading: its count by eye", (_label, own, v) => {
    const off = readings(v).flatMap(([by, frames]) => Array.from({ length: 20 }, (_, k) => [by, k + 1, runMovement(own, { ...v.video, frames: shaken(0.01)(frames, k + 1) }).count] as const));
    expect(off.filter(([, , n]) => n !== v.entry.reps)).toEqual([]);
  });

  it.each(SETS)("%s, the phone to 24 degrees further round either way: its count by eye", (_label, own, v) => {
    const off = readings(v).flatMap(([by, frames]) => TURNS.map((d) => [by, d, runMovement(own, { ...v.video, frames: turnedBy(frames, d) }).count] as const));
    expect(off.filter(([, , n]) => n !== v.entry.reps)).toEqual([]);
  });
});

describe("every snatch and snatch balance video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => [p.id, p.movement] as const))("under %s: the phone counts, marks and says what the laptop does", (id, movement) => {
    const file = readExercise(id, movement);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === movement.name).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });

  // Round one's re-check, L5: the one video of the 323 whose count or words under the two snatches the phone's own reading changes.
  it.each([SNATCH, SQUAT_SNATCH].map((m) => [m.name, m] as const))("under the %s, a split jerk the phone reads as hanging first: only what is written on it", (name, movement) => {
    const rows = phoneTable(movement, MOVEMENT_VIDEOS.filter((e) => e.file === "movement-points/split_jerk_barbell_7").map((e) => forMovement(e, name)));
    expect(rows.map((r) => [r.verdict, r.entry.phoneOpen !== undefined && asWritten(r)])).toEqual([["differs", true]]);
  });

  it.each(["clean-and-jerk", "clean", "push-press", "kettlebell-snatch", "squat"])("under the %s, the phone counts and says of them what the laptop does", (name) => {
    const movement = readMovement(name);
    const mine = new Set([SNATCH.name, SQUAT_SNATCH.name, BALANCE.name]);
    const entries = MOVEMENT_VIDEOS.filter((e) => mine.has(e.movement ?? "")).map((e) => forMovement(e, name));
    const rows = phoneTable(movement, entries);
    expect(rows.length).toBe(15);
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
