// The dumbbell chest flies' proof (ROADMAP 54n-ii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof
// files (vitest.config.ts `PROOF_FILES`).
//   - Every judged fly under every replay that must hold and from a phone on the floor: each rep counted by eye (a passer-by hides
//     at most one), nothing said. The decline flies are filmed where their phone stands, at the head of the bench; the incline flies
//     where theirs does, in front of it.
//   - A fly and a bench press are never counted as each other, nor told each other's words, under those same replays.
//   - The real flies turned round part way down: far enough counts, short of it is told so (the reviewer's H2).
//   - The real presses on a wider grip, and the dumbbell ones with the bells touching at the top: each counts as it did before the
//     rule that keeps flies out, and none is a fly (the reviewer's H1).
//   - Every fly, as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import { LEAD_IN, proofVideos, readExercise, readMovement, replayTables, runMovement } from "../scripts/movementCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { FLY_IDS, gripped, turnedRound } from "./helpers/flies.js";

const FLY = readMovement("chest-fly");
const BENCH = readMovement("bench-press");
const TABLES = [
  { movement: FLY, exercise: null },
  { movement: BENCH, exercise: null },
];
const HELD = REPLAYS.filter((r) => r.hold || r.name === "on the floor");
const DEPTH = FLY.rules.find((r) => r.name === "depth")?.atLeast ?? Number.NaN;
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

describe("a real fly turned round part way down", () => {
  /** Every third picture of the way down of every judged fly's reps, turned round there after a third of a second's hold. */
  const turned = judged(FLY.name).flatMap((v) => {
    const frames = v.video.frames;
    return runMovement(FLY, v.video)
      .reps.filter((r) => r.verdict === "counted")
      .flatMap((r, k) => {
        const start = r.start - LEAD_IN;
        const down = frames.filter((f) => f.t >= Math.max(frames[0]?.t ?? 0, start - 700) && f.t <= start + (r.end - r.start) * 0.62);
        return down.flatMap((_, n) => {
          if (n < 8 || n % 3 !== 0) return [];
          const reps = runMovement(FLY, { ...v.video, frames: turnedRound(down, n, 10) }).reps.filter((x) => (x.readings["depth"] ?? 0) >= 43);
          const only = reps[0];
          return reps.length === 1 && only !== undefined ? [{ at: `${v.video.label} rep ${String(k + 1)}, ${String(Math.round(only.readings["depth"] ?? 0))} down`, deep: (only.readings["depth"] ?? 0) >= DEPTH, rep: only }] : [];
        });
      });
  });
  const DEEP_LEAST = 60;
  const SHORT_LEAST = 15;

  it("lowered as far as the movement's depth: every one counts", () => {
    const deep = turned.filter((x) => x.deep);
    expect(deep.length).toBeGreaterThan(DEEP_LEAST);
    expect(deep.filter((x) => x.rep.verdict !== "counted").map((x) => [x.at, x.rep.rule])).toEqual([]);
  });

  // Every third picture is tried. Of every picture, 6 of 85 short ones get no word, 45 to 47 degrees down (spec Part 2 §12.5).
  it("short of it: each one tried is told to go lower", () => {
    const short = turned.filter((x) => !x.deep);
    expect(short.length).toBeGreaterThan(SHORT_LEAST);
    expect(short.filter((x) => x.rep.reason !== "Go lower to count.").map((x) => [x.at, x.rep.rule])).toEqual([]);
  });
});

describe("a real press on a wider grip, or its dumbbells touching at the top", () => {
  const RULE = "hands do not open";
  const before = { ...BENCH, rules: BENCH.rules.filter((r) => r.name !== RULE) };
  // Kd's narrow-grip rep is left out: its hands read 0.11 of a trunk apart at the top, so a wider grip drawn on it opens as a fly does.
  const presses = judged(BENCH.name).filter((v) => v.video.label !== "bench_flat_barbell 6.25-8.5 s");

  it("the rule is the bench press's own, and every press but the narrow grip is tried", () => {
    expect([before.rules.length, presses.length]).toEqual([BENCH.rules.length - 1, 13]);
  });

  it.each(presses.map((v) => [v.video.label, v] as const))("%s: on a grip 0.1 to 0.4 of the shoulders wider each side, no rep lost to the rule", (_label, v) => {
    for (const k of [0.1, 0.15, 0.2, 0.25, 0.4]) {
      const video = { ...v.video, frames: gripped(v.video.frames, () => k) };
      expect([k, runMovement(BENCH, video).count]).toEqual([k, runMovement(before, video).count]);
    }
  });

  it.each(presses.filter((v) => v.video.label.includes("dumbbell")).map((v) => [v.video.label, v] as const))("%s: the bells touching at the top, every rep a press, never a fly", (_label, v) => {
    let up = 1;
    const lean = runOf(v.video).measured.map((m) => {
      const r = m.readings.get("upper arms lean");
      const at = r?.flat ?? r?.world ?? null;
      if (at !== null) up = Math.min(1, Math.max(0, (at - 105) / 50));
      return up;
    });
    const video = { ...v.video, frames: gripped(v.video.frames, (i) => -0.3 * (lean[i] ?? 0)) };
    const fly = runMovement(FLY, video);
    expect([runMovement(BENCH, video).count, fly.count, told(fly.reps)]).toEqual([v.entry.reps, 0, []]);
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
