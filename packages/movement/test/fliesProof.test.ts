// The dumbbell chest flies' proof (ROADMAP 54n-ii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof
// files (vitest.config.ts `PROOF_FILES`).
//   - Every judged fly under every replay that must hold and from a phone on the floor: each rep counted by eye (a passer-by hides
//     at most one), nothing said. The decline flies are filmed where their phone stands, at the head of the bench; the incline flies
//     where theirs does, in front of it.
//   - A fly and a bench press are never counted as each other, nor told each other's words, under those same replays.
//   - Every fly, as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import { proofVideos, readExercise, readMovement, replayTables } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { FLY_IDS } from "./helpers/flies.js";

const FLY = readMovement("chest-fly");
const BENCH = readMovement("bench-press");
const TABLES = [
  { movement: FLY, exercise: null },
  { movement: BENCH, exercise: null },
];
const HELD = REPLAYS.filter((r) => r.hold || r.name === "on the floor");
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judged = (name: string) =>
  proofVideos().filter((v) => {
    const e = forMovement(v.entry, name);
    return e.movement === name && e.reps !== null && e.open === undefined;
  });

describe("under every replay that must hold, and from a phone on the floor", () => {
  it.each(judged(FLY.name).map((v) => [v.video.label, v] as const))("%s: every rep counted as a fly, none as a bench press, nothing said", (_label, v) => {
    const [fly = [], bench = []] = replayTables(TABLES, [v], HELD);
    expect([fly.length, bench.length]).toEqual([15, 15]);
    expect(fly.filter((r) => r.count < r.least || r.count > r.most || told(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(bench.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`)).toEqual([]);
  });

  it.each(judged(BENCH.name).map((v) => [v.video.label, v] as const))("%s: a bench press, never counted as a fly, nor told its words", (_label, v) => {
    const [fly = []] = replayTables([{ movement: FLY, exercise: null }], [v], HELD);
    expect(fly.length).toBeGreaterThan(0);
    expect(fly.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`)).toEqual([]);
  });
});

describe("every fly, as the phone's own pose model read it", () => {
  it.each(FLY_IDS)("under %s: the phone counts and says what the laptop does", (id) => {
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === FLY.name).map((e) => forMovement(e, FLY.name));
    const rows = phoneTable(FLY, entries, undefined, readExercise(id, FLY));
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
