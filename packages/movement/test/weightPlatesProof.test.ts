// The weight-plate exercises' proof (ROADMAP 54c; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other
// proof files (vitest.config.ts `PROOF_FILES`, GitHub's "lunge" part).
//   - Each exercise's reference video, the clip members are shown and so where they stand the phone (Kd, 2026-12-02), under
//     every replay that must hold, from a phone on the floor and on the phone's own reading: every rep counted by eye,
//     nothing marked, nothing said.
//   - The lunge's lean, its one new check: its line is what form-check sets; no proper lunge is marked under any replay,
//     with each person left out too; drawn onto the real lunges just past its line it is marked, just short of it it is
//     not, and past the lunge's own "chest up" the rep is told "Keep your chest up." once the set has counted one.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement } from "@app/shared/movement";
import { fitForm, formRows } from "../scripts/formCheck.js";
import { drawnTo, leanForward, type DrawnRep } from "../scripts/mistakes.js";
import { LEAD_IN, proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { countOf } from "../scripts/videoCounts.js";

const VIDEOS = proofVideos();
const LUNGE = readMovement("lunge");
const LUNGE_FILE = readExercise("weight_plate_forward_lunge", LUNGE);
const REFERENCES = [
  { label: "fresh_goblet_squat_plate", id: "weight_plate_goblet_squat", reps: 4 },
  // From 3.1 s, where he stands tall before his next lunge, as a live set begins (Kd, 2026-12-04; the entry says why).
  { label: "fresh_lunge_forward_plate 3.1-15.1 s", id: "weight_plate_forward_lunge", reps: 3 },
  { label: "sit_up_plate_1", id: "weight_plate_sit_up", reps: 2 },
] as const;

const videoOf = (label: string) => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v;
};
const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

describe("each reference video, where members stand the phone: exact under every replay, on the floor and on the phone", () => {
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
    // Hidden by a passer-by at the bottom, the goblet squatter's first squat is the only rep any of them loses.
    expect(rows.filter((r) => r.count !== reps).map((r) => `${r.replay.name} ${String(r.count)}`)).toEqual(label === "fresh_goblet_squat_plate" ? ["passer-by at the bottom 3"] : []);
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

describe("the lunge's lean: never marked on a proper lunge, marked past its line", () => {
  it("its line is what form-check sets: the squat's range moved by the camera's room, 46 to 47 whoever is left out", () => {
    const setting = VIDEOS.filter((v) => v.entry.movement === "lunge" && v.video.sets);
    const people = [...new Set(setting.map((v) => v.entry.person))];
    expect(people.length).toBe(countOf("lunge people who set numbers"));
    expect(fitForm(LUNGE, LUNGE_FILE, setting).map((f) => [f.mistake, f.bound])).toEqual([["lean_forward", 47]]);
    const folds = people.map((p) => fitForm(LUNGE, LUNGE_FILE, setting.filter((v) => v.entry.person !== p))[0]?.bound);
    expect([Math.min(...folds.map(Number)), Math.max(...folds.map(Number))]).toEqual([46, 47]);
  });

  const rows = formRows(LUNGE, LUNGE_FILE, REPLAYS.filter((r) => r.hold), VIDEOS);

  it("every good-form lunge video, as filmed and under the 14 replays that must hold, with its person left out too: nothing marked, told or said", () => {
    expect(rows.length).toBe(15 * countOf("lunge runs as filmed"));
    expect(rows.filter((r) => r.made.length > 0 || r.told.length > 0 || r.said.length > 0).map((r) => `${r.label} ${r.replay?.name ?? "as filmed"}${r.leftOut ? " (left out)" : ""}`)).toEqual([]);
  });

  it("with her own videos left out, the woman whose reverse lunges lean most still counts both, as the lunge's own proof counts them (54c: the movement left out is set from the squat's people too)", () => {
    const hers = rows.filter((r) => r.label === "lunge_reverse_dumbbell" && r.replay === null);
    expect(hers.map((r) => [r.leftOut, r.counted])).toEqual([
      [false, 2],
      [true, 2],
    ]);
  });

  const good = VIDEOS.filter((v) => {
    const e = forMovement(v.entry, "lunge");
    return e.movement === "lunge" && e.reps !== null && e.open === undefined;
  });
  const line = 47;
  const chest = LUNGE.rules.find((r) => r.name === "chest up")?.atMost ?? Number.NaN;
  const at = (r: { label: string; start: number }): string => `${r.label} ${(r.start / 1000).toFixed(1)} s`;
  const draw = (target: number, most: number, want: "counted" | "refused" = "counted", from = 0): (DrawnRep & { label: string })[] =>
    good.flatMap((v) => drawnTo(LUNGE, LUNGE_FILE, v.video, "lean_forward", leanForward, target, most, 0.5, want, from).map((r) => ({ label: v.video.label, ...r })));
  // The barbell man facing right and a little away: drawn further, his lunges leave the picture's side-on view before
  // they read past 41 degrees, so the camera never sees them that far, and they stay counted and unmarked.
  const EDGE = ["lunge_forward_barbell 0.9 s", "lunge_forward_barbell 3.6 s"];

  it("2 degrees past its line: every lunge that reads its lean still counts, and \"Leaning too far forward\" alone is marked", () => {
    const past = draw(line + 2, 70);
    expect(past.length).toBe(14);
    const notMarked = past.filter((r) => r.verdict !== "counted" || r.made.join() !== "lean_forward").map(at);
    expect(notMarked).toEqual(EDGE);
    expect(past.filter((r) => EDGE.includes(at(r))).map((r) => [r.verdict, r.made.length, (r.reading ?? 99) < line])).toEqual([
      ["counted", 0, true],
      ["counted", 0, true],
    ]);
  });

  it("2 degrees short of it: every one counts, and nothing is marked", () => {
    const short = draw(line - 2, 70);
    expect(short.length).toBe(14);
    expect(short.filter((r) => r.verdict !== "counted" || r.made.length > 0 || r.reason !== null).map(at)).toEqual([]);
  });

  it("2 degrees past the lunge's own \"chest up\", each set's first left as filmed: not counted, and told \"Keep your chest up.\"; where the picture cannot see the lean, silent", () => {
    expect(chest).toBe(57);
    const past = draw(chest + 2, 80, "refused", 1);
    const told = past.filter((r) => r.verdict === "refused");
    expect(told.length).toBe(6);
    expect(told.filter((r) => r.rule !== "chest up" || r.reason !== "Keep your chest up." || r.made.join() !== "lean_forward" || r.reading === null || r.reading <= chest).map(at)).toEqual([]);
    // The rest say nothing: a lunge the picture no longer reads side on that far is another movement, never told.
    expect(past.filter((r) => r.verdict !== "refused").map((r) => [at(r), r.verdict, r.reason])).toEqual([
      ["lunge_forward_barbell 3.6 s", "counted", null],
      ["fresh_lunge_forward_barbell_2 4.33-11.3 s 7.1 s", "other", null],
    ]);
  });

  it("every other movement under the lunge, as filmed and under every replay, held or shown: never told to keep the chest up", () => {
    const others = VIDEOS.filter((v) => forMovement(v.entry, "lunge").movement !== "lunge");
    expect(others.length).toBeGreaterThan(100);
    const asFilmed = others.flatMap((v) => runMovement(LUNGE, v.video, LUNGE_FILE).reps.filter((r) => r.verdict === "refused").map((r) => `${v.video.label} ${String(r.start - LEAD_IN)}`));
    expect(asFilmed).toEqual([]);
    const replayed = replayTable(LUNGE, others, REPLAYS, LUNGE_FILE);
    expect(replayed.flatMap((r) => r.reps.filter((x) => x.verdict === "refused").map((x) => `${r.replay.name}: ${r.label} ${((x.start - LEAD_IN) / 1000).toFixed(2)} s`))).toEqual([]);
  });
});
