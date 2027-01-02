// The leg raises' and the reverse crunch's proof (ROADMAP 54q-i; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other
// proof files (vitest.config.ts `PROOF_FILES`).
//   - Every judged set under every replay that must hold, and from a phone on the floor, on the laptop's reading and the phone's own.
//   - Both readings with every point shaken 1 cm, twenty draws of each.
//   - "Keep your legs straight.", drawn on real straight-leg raises: said past its line, never short of it.
//   - Every video as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
// The phone further round, the reps slower and faster, and a limb out of sight are legRaisesTurnedProof.test.ts.
import { describe, expect, it } from "vitest";
import { readExercise, replayTables, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS, shaken } from "../scripts/replays.js";
import { saidOf } from "../scripts/coachCheck.js";
import { drawnTo, kneesBent, perRep } from "../scripts/mistakes.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { HIDDEN, MOVES, NAMES, SETS, readings, told } from "./helpers/legRaiseSets.js";
import { turnedBy } from "./helpers/shakenAndTurned.js";

const IDS = { "leg-raise": ["captains_chair_knee_raise", "captains_chair_oblique_knee_raise", "captains_chair_straight_leg_raise", "parallel_bar_knee_raise", "parallel_bar_leg_raise"], "reverse-crunch": ["decline_bench_reverse_crunch"] } as const;

describe("every judged set, on the laptop's reading and the phone's", () => {
  it("fourteen sets of leg raises and three of reverse crunches, each with the phone's own reading", () => {
    expect([SETS.filter(([, name]) => name === "leg-raise").length, SETS.filter(([, name]) => name === "reverse-crunch").length]).toEqual([14, 3]);
    expect(SETS.filter(([, , v]) => !readings(v).every(([, frames]) => frames.length > 40)).map(([label]) => label)).toEqual([]);
  });

  it.each(SETS)("%s, under every replay that must hold and from a phone on the floor: every rep counts, nothing said", (_label, name, v) => {
    const wrong = readings(v).flatMap(([who, frames]) => {
      const replays = REPLAYS.filter((r) => r.hold || r.name === "on the floor");
      const [rows = []] = replayTables([{ movement: MOVES[name], exercise: null }], [{ ...v, video: { ...v.video, frames } }], replays);
      expect(rows.length).toBe(replays.length);
      return rows
        .filter((r) => r.count < r.least || r.count > r.most || (who === "laptop" && r.leftOut !== null && (r.leftOut < r.least || r.leftOut > r.most)) || told(r.reps).some((w) => r.replay.hides === undefined || w !== HIDDEN))
        .map((r) => `${who}, ${r.replay.name}: ${String(r.count)}, left out ${String(r.leftOut)} ${told(r.reps).join(" / ")}`);
    });
    expect(wrong).toEqual([]);
  });

  it.each(SETS)("%s, every point shaken 1 cm afresh, twenty draws of each reading: its own count, nothing said", (_label, name, v) => {
    const got = readings(v).flatMap(([who, frames]) =>
      Array.from({ length: 20 }, (_, k) => {
        const run = runMovement(MOVES[name], { ...v.video, frames: shaken(0.01)(frames, k + 1) });
        return [who, k + 1, run.count, told(run.reps)] as const;
      }),
    );
    expect(got.filter(([, , count, said]) => count !== v.entry.reps || said.length > 0)).toEqual([]);
  });
});

describe("the knees bent, drawn on Kd's proper straight-leg raises", () => {
  const STRAIGHT = "Keep your legs straight.";
  const RAISE = MOVES["leg-raise"];
  const file = readExercise("parallel_bar_leg_raise", RAISE);
  const line = file.mistakes.find((m) => m.id === "knees_bend_too_much");
  const at = line?.camera === "checked" ? (line.atMost ?? 0) : 0;
  const drawnSet = (v: ProofVideo, target: number) => {
    const reps = drawnTo(RAISE, file, v.video, "knees_bend_too_much", kneesBent, target, 120, 2);
    const frames = kneesBent(perRep(reps.map((r) => ({ start: r.start, end: r.end, size: r.size }))))(v.video.frames);
    const run = runMovement(RAISE, { ...v.video, frames }, file);
    return { reps, count: run.count, made: reps.flatMap((r) => r.made), said: saidOf(run.reps, file).map((x) => x.words) };
  };
  const SIDE = SETS.filter(([label]) => label.startsWith("straight_leg_raise_chair") || label.startsWith("parallel_bar_leg_raise_2"));

  it.each(SIDE)("%s: each raise drawn to bend the knees past the line still counts and is marked, and the coach says it after the second", (_label, _name, v) => {
    const { reps, count, made, said } = drawnSet(v, at + 6);
    expect(reps.length).toBe(v.entry.reps);
    expect([count, made, said]).toEqual([v.entry.reps, reps.map(() => "knees_bend_too_much"), [STRAIGHT]]);
  });

  it.each(SIDE)("%s: each raise drawn to bend them short of the line counts, and nothing is marked or said", (_label, _name, v) => {
    const { count, made, said } = drawnSet(v, at - 6);
    expect([count, made, said]).toEqual([v.entry.reps, [], []]);
  });

  const PROPER = SETS.filter(([label]) => /straight_leg|^leg_raise_bars|^parallel_bar_leg_raise/.test(label));
  // The man filmed from the front is turned 20 degrees and no further: his legs point at the lens as they come up, so how far back his shins
  // lie is the model's own guess (74 to 130 degrees bent, where the picture shows them straight), and it is that guess which a turn of 30 or
  // more would show. A phone standing there would see his shins for itself, as it does the four others'.
  const turnsOf = (label: string): number[] => (label.startsWith("captains_chair_straight_leg_raise_3") ? [-20, -10, 10, 20] : [-50, -40, -30, -20, -10, 10, 20, 30, 40, 50]);
  it.each(PROPER)("%s, as it is, on both readings, shaken, and further round (`turnsOf`): never marked", (label, _name, v) => {
    const plays = readings(v).flatMap(([, frames]) => [frames, ...[1, 2, 3, 4, 5].map((k) => shaken(0.01)(frames, k)), ...turnsOf(label).map((d) => turnedBy(frames, d))]);
    const marked = plays.flatMap((frames) => runMovement(RAISE, { ...v.video, frames }, file).reps.flatMap((r) => r.form.filter((f) => f.status === "made")));
    expect(marked).toEqual([]);
  });
});

describe("every video, as the phone's own pose model read it", () => {
  it.each(NAMES.flatMap((name) => IDS[name].map((id) => [id, name] as const)))("under %s: the phone counts, marks and says what the laptop does", (id, name) => {
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === name || e.under?.[name] !== undefined).map((e) => forMovement(e, name));
    const rows = phoneTable(MOVES[name], entries, undefined, readExercise(id, MOVES[name]));
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
