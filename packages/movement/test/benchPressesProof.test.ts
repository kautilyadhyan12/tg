// The bench presses' proof (ROADMAP 54n-i; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof
// files (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the videos its clips are made from (the flat bench press's three grips, each a rep of
//     Flat Barbell Bench Press's second take, from the foot of the bench and above; the incline's Incline Barbell Bench Press
//     (with a suitable rack)2, from his front right; the decline barbell's top half of Decline Barbell Bench Press (with a
//     suitable rack)3 and the decline dumbbell's Decline Dumbbell Bench Press1, from the head of the bench and above; the floor
//     press's Close-Grip Kettlebell Floor Press, side on). Under every replay that must hold and from a phone on the floor: every
//     rep counted by eye (a passer-by hides at most one), nothing marked, nothing said, but the rows written here.
//   - Every bench video, as the phone's own pose model read it (test/phone-points): counted, marked and said as the laptop's
//     reading is.
//   - Every judged bench set redrawn as a phone on the floor would see it (shown, not held: movementFloorView.test.ts): each
//     counts by eye but the ones written here with the rule that loses each, and nothing is said.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { BENCH_IDS } from "./helpers/bench.js";

const BENCH = readMovement("bench-press");
const VIDEOS = proofVideos();
const PLACES = [
  { label: "bench_flat_barbell 6.25-8.5 s", id: "flat_bench_press_close_grip", reps: 1 },
  { label: "bench_flat_barbell 8.7-10.85 s", id: "flat_bench_press_medium_grip", reps: 1 },
  { label: "bench_flat_barbell 10.85-12.8 s", id: "flat_bench_press_wide_grip", reps: 1 },
  { label: "bench_incline_barbell_2", id: "incline_barbell_bench_press", reps: 3 },
  { label: "bench_decline_barbell_3_head", id: "decline_barbell_bench_press", reps: 4 },
  { label: "bench_decline_dumbbell_1 2.1-5.46 s", id: "decline_dumbbell_bench_press", reps: 1 },
  { label: "floor_press_kettlebell_0", id: "close_grip_kettlebell_floor_press", reps: 4 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** The reps each loses under a replay, "<replay> <count>" (measured 2026-12-12), each written with why in the spec. */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  "bench_flat_barbell 6.25-8.5 s": [],
  "bench_flat_barbell 8.7-10.85 s": [],
  "bench_flat_barbell 10.85-12.8 s": [],
  bench_incline_barbell_2: [],
  bench_decline_barbell_3_head: [],
  "bench_decline_dumbbell_1 2.1-5.46 s": [],
  floor_press_kettlebell_0: [],
};

describe("where each bench press's phone stands: exact under every replay, on the floor and on the phone", () => {
  it("every exercise has its place", () => {
    expect(PLACES.map((p) => p.id).sort()).toEqual([...BENCH_IDS].sort());
  });

  it.each(PLACES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id, BENCH);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, BENCH)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    const filmed = runMovement(BENCH, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(BENCH, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const lost = (r: (typeof rows)[number]): boolean => LOST[label].includes(`${r.replay.name} ${String(r.count)}`);
    const wrong = rows.filter((r) => (!lost(r) && (r.count < r.least || r.count > r.most)) || made(r.reps).length > 0 || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });
});

/** Of every judged bench set, the reps a phone on the floor loses, each "<label> <count> of <eye>: <the rule that loses it>"
 *  (measured 2026-12-12). The floor's redraw is shown, not held (movementFloorView.test.ts); written here so that none is lost
 *  unseen. */
const FLOOR_LOST: string[] = [];

describe("every judged bench set from a phone on the floor (shown, not held)", () => {
  it("counts every rep by eye, but the ones written, and says nothing", () => {
    const floor = REPLAYS.filter((r) => r.name === "on the floor");
    const judged = VIDEOS.filter((v) => {
      const e = forMovement(v.entry, BENCH.name);
      return e.movement === BENCH.name && e.reps !== null && e.open === undefined && e.floor !== true;
    });
    const rows = replayTable(BENCH, judged, floor);
    const why = (r: (typeof rows)[number]): string => r.reps.find((x) => x.verdict !== "counted")?.rule ?? "no rep begins";
    expect(rows.filter((r) => r.count < r.most).map((r) => `${r.label} ${String(r.count)} of ${String(r.most)}: ${why(r)}`)).toEqual(FLOOR_LOST);
    expect(rows.filter((r) => r.count > r.most).map((r) => r.label)).toEqual([]);
    expect(rows.flatMap((r) => r.reps.flatMap((x) => (x.reason === null ? [] : [`${r.label}: ${x.reason}`])))).toEqual([]);
  });
});

describe("every bench video, as the phone's own pose model read it", () => {
  it.each(BENCH_IDS)("under %s: the phone counts, marks and says what the laptop does", (id) => {
    const file = readExercise(id, BENCH);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === BENCH.name).map((e) => forMovement(e, BENCH.name));
    const rows = phoneTable(BENCH, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    // The same on both, but a difference written on its video (its `phoneOpen`), exactly as written.
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
