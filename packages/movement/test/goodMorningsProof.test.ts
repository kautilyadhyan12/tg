// The good morning's and the hip extension's proof (ROADMAP 54l-ii; spec Part 2 §12.5), a few minutes on the laptop, so it runs
// with the other proof files (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the video its clip is made from (the good morning's Barbell Good Morning1, turned a
//     little from facing the phone; the hip extension's 45-Degree Hip Extension1, side on). Under every replay that must hold and
//     from a phone on the floor: every rep counted by eye, nothing marked, nothing said, but the hip extension's one rep a passer-by at
//     its bottom hides, told "Keep your whole body in view.".
//   - The hip extension's checked mistake, leaning back past a straight line at the top, under every replay that must hold, with
//     each person left out: never marked on a proper hip extension; on Kd's wrong-form video marked on every rep it counts, and
//     no other, and said once two reps running show it.
//   - Every good morning and hip extension video, as the phone's own pose model read it (test/phone-points): counted, marked and
//     said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { formRows, shownRows } from "../scripts/formCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const STRAIGHT_LINE = "Stop when your body is in a straight line.";
const PLACES = [
  { label: "fresh_good_morning_1", movement: "good-morning", id: "barbell_good_morning", reps: 1 },
  { label: "hip_extension_1 0.53-6.37 s", movement: "hip-extension", id: "hip_extension_45_degree", reps: 1 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** What each loses under a replay, and what it is told there (measured 2026-12-10): only the hip extension's one rep, which a
 *  passer-by at its bottom hides, which the camera could not see and says so, as the engine says of any rep hidden from it. */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  fresh_good_morning_1: [],
  "hip_extension_1 0.53-6.37 s": ["passer-by at the bottom 0: Keep your whole body in view."],
};

describe("where each exercise's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.movement, r.id, r.reps] as const))("%s on the %s under %s: %i reps counted, nothing marked, nothing said", (label, name, id, reps) => {
    const movement = readMovement(name);
    const file: ExerciseCamera = readExercise(id, movement);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, movement)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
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

describe("the hip extension's leaning back past a straight line, under every replay that must hold", () => {
  const HIP_EXTENSION = readMovement("hip-extension");
  const FILE = readExercise("hip_extension_45_degree", HIP_EXTENSION);
  const HELD = REPLAYS.filter((r) => r.hold);

  it("never marked, nor said, on a proper hip extension: Kd's three, as filmed and under every held replay, each person left out too", () => {
    const rows = formRows(HIP_EXTENSION, FILE, HELD, VIDEOS);
    expect(rows.length).toBe(3 * (HELD.length + 1) * 2);
    expect(rows.filter((r) => r.made.length > 0 || r.said.length > 0).map((r) => [r.label, r.replay?.name ?? "as filmed", r.leftOut, r.made.map((m) => m.mistake)])).toEqual([]);
  });

  it("on Kd's wrong-form video: marked on every rep it counts, and nothing else; said once both reps show it", () => {
    const rows = shownRows(HIP_EXTENSION, FILE, HELD, VIDEOS);
    expect(rows.length).toBe((HELD.length + 1) * 2);
    for (const r of rows) {
      const at = `${r.replay?.name ?? "as filmed"}${r.leftOut ? ", left out" : ""}`;
      expect([at, r.made.map((m) => m.mistake)]).toEqual([at, Array.from({ length: r.counted }, () => "leans_back_top")]);
      expect([at, r.said.map((s) => s.words)]).toEqual([at, r.counted === 2 ? [STRAIGHT_LINE] : []]);
    }
    // Only a passer-by at the bottom of a rep hides one of its two reps; every other replay counts both.
    expect(rows.filter((r) => r.counted !== 2).map((r) => r.replay?.name)).toEqual(["passer-by at the bottom", "passer-by at the bottom"]);
  });
});

describe("every good morning and hip extension video, as the phone's own pose model read it", () => {
  it.each(PLACES.map((p) => [p.movement, p.id] as const))("the %s under %s: the phone counts, marks and says what the laptop does", (name, id) => {
    const movement = readMovement(name);
    const file = readExercise(id, movement);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === movement.name).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
