// The triceps extensions' proof (ROADMAP 54m-ii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other
// proof files (vitest.config.ts `PROOF_FILES`).
//   - Where each exercise's phone stands: the videos its clips are made from (the overhead extension's Dumbbell overhead Triceps
//     Extension2, standing, and 3, seated; the incline extension's Incline Dumbbell Triceps Extension4), and for the lying
//     extension the same drawn man and bench filmed side on as its clip's source, Lying EZ-Bar Triceps Extension wrong (the source
//     itself, Lying EZ-Bar Triceps Extension correct, loses him at each bottom: written on it, tricepsExtensions.test.ts). Under
//     every replay that must hold and from a phone on the floor: every rep counted by eye (a passer-by hides at most one), nothing
//     marked, nothing said.
//   - Every triceps video, as the phone's own pose model read it (test/phone-points): counted, marked and said as the laptop's
//     reading is.
//   - Every judged triceps set redrawn as a phone on the floor would see it (shown, not held: movementFloorView.test.ts): each
//     counts by eye but the ones written here with the rule that loses each, and nothing is said.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";

const TRICEPS = readMovement("triceps-extension");
const VIDEOS = proofVideos();
const PLACES = [
  { label: "triceps_overhead_dumbbell_2", id: "dumbbell_overhead_triceps_extension", reps: 2 },
  { label: "triceps_overhead_dumbbell_3", id: "dumbbell_overhead_triceps_extension", reps: 3 },
  { label: "triceps_incline_dumbbell_4", id: "incline_dumbbell_triceps_extension", reps: 3 },
  { label: "triceps_lying_ez_wrong", id: "lying_ez_bar_triceps_extension", reps: 2 },
] as const;
const IDS = ["dumbbell_overhead_triceps_extension", "incline_dumbbell_triceps_extension", "lying_ez_bar_triceps_extension"] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

/** The reps each loses under a replay (measured 2026-12-12). */
const LOST: Record<(typeof PLACES)[number]["label"], string[]> = {
  triceps_overhead_dumbbell_2: [],
  triceps_overhead_dumbbell_3: [],
  triceps_incline_dumbbell_4: [],
  triceps_lying_ez_wrong: [],
};

describe("where each triceps extension's phone stands: exact under every replay, on the floor and on the phone", () => {
  it.each(PLACES.map((r) => [r.label, r.id, r.reps] as const))("%s under %s: %i reps counted, nothing marked, nothing said", (label, id, reps) => {
    const file: ExerciseCamera = readExercise(id, TRICEPS);
    const v = videoOf(label);
    expect(v.entry.reps).toBe(reps);
    const said = (rs: Parameters<typeof saidOf>[0]): string[] => saidOf(rs, speaking(file, TRICEPS)).map((s) => s.words);
    const told = (rs: readonly { reason: string | null }[]): string[] => rs.flatMap((r) => (r.reason === null ? [] : [r.reason]));
    const filmed = runMovement(TRICEPS, v.video, file);
    expect([filmed.count, made(filmed.reps), said(filmed.reps), told(filmed.reps)]).toEqual([reps, [], [], []]);
    const rows = replayTable(TRICEPS, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), file);
    expect(rows.length).toBe(15);
    const lost = (r: (typeof rows)[number]): boolean => LOST[label].includes(`${r.replay.name} ${String(r.count)}`);
    const wrong = rows.filter((r) => (!lost(r) && (r.count < r.least || r.count > r.most)) || made(r.reps).length > 0 || said(r.reps).length > 0 || told(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${made(r.reps).join(",")} ${said(r.reps).join(" / ")} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(LOST[label]);
  });
});

/** Of every judged triceps set, the reps a phone on the floor loses, each "<label> <count> of <eye>" with the rule that loses it
 *  (measured 2026-12-12). The floor's redraw is shown, not held (movementFloorView.test.ts); written here so that none is lost
 *  unseen. */
const FLOOR_LOST: string[] = [];

describe("every judged triceps set from a phone on the floor (shown, not held)", () => {
  it("counts every rep by eye, but the ones written, and says nothing", () => {
    const floor = REPLAYS.filter((r) => r.name === "on the floor");
    const judged = VIDEOS.filter((v) => {
      const e = forMovement(v.entry, TRICEPS.name);
      return e.movement === TRICEPS.name && e.reps !== null && e.open === undefined && e.floor !== true;
    });
    const rows = replayTable(TRICEPS, judged, floor);
    const why = (r: (typeof rows)[number]): string => r.reps.find((x) => x.verdict !== "counted")?.rule ?? "no rep begins";
    expect(rows.filter((r) => r.count < r.most).map((r) => `${r.label} ${String(r.count)} of ${String(r.most)}: ${why(r)}`)).toEqual(FLOOR_LOST);
    expect(rows.filter((r) => r.count > r.most).map((r) => r.label)).toEqual([]);
    expect(rows.flatMap((r) => r.reps.flatMap((x) => (x.reason === null ? [] : [`${r.label}: ${x.reason}`])))).toEqual([]);
  });
});

describe("every triceps video, as the phone's own pose model read it", () => {
  it.each(IDS)("under %s: the phone counts, marks and says what the laptop does", (id) => {
    const file = readExercise(id, TRICEPS);
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === TRICEPS.name).map((e) => forMovement(e, TRICEPS.name));
    const rows = phoneTable(TRICEPS, entries, undefined, file);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    // The same on both, but a difference written on its video (its `phoneOpen`), exactly as written.
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
