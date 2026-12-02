// A run's long lists read quickly (the two extra passes over running, security H1): every item reads exactly as the
// plain zod tuple read it, faults with the same path and code, and a day's run is read in a few milliseconds.
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { HEART_BPM_LEAST, HEART_BPM_MOST, INDOOR_MOST_STEPS, RUN_MAX_ELAPSED_MS, RUN_MAX_PAUSES, RUN_MAX_POINTS, heartSamplesSchema, runClimbRequestSchema, saveRunRequestSchema } from "../src/index.js";

const ms = z.number().int().min(0).max(RUN_MAX_ELAPSED_MS);
// The lists as they were read before, item by item with zod alone.
const exact = {
  points: z.array(z.tuple([ms, z.number().min(-90).max(90), z.number().min(-180).max(180), z.number().min(0).max(100_000).nullable()])),
  pauses: z.array(z.tuple([ms, ms])),
  heart: z.array(z.tuple([ms, z.number().int().min(HEART_BPM_LEAST).max(HEART_BPM_MOST)])),
  counts: z.array(z.tuple([ms, z.number().int().min(0).max(INDOOR_MOST_STEPS)])),
};

const odd: unknown[] = [0, -0, 1, -1, 0.5, 89.999, 90, 90.0001, -90, -90.0001, 180, 180.5, -180, -181, 100_000, 100_000.5, RUN_MAX_ELAPSED_MS, RUN_MAX_ELAPSED_MS + 1, HEART_BPM_LEAST - 1, HEART_BPM_LEAST, HEART_BPM_MOST, HEART_BPM_MOST + 1, INDOOR_MOST_STEPS, INDOOR_MOST_STEPS + 1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_SAFE_INTEGER + 2, "1", null, undefined, true, [], {}, 1e-320];
const pick = (i: number): unknown => odd[i % odd.length];
// Every pair of odd values, then lists of the wrong length and things that are no list.
const pairs: unknown[] = [];
for (let a = 0; a < odd.length; a++) for (let b = 0; b < odd.length; b++) pairs.push([odd[a], odd[b]]);
const notTwo: unknown[] = [[], [1], [1, 2, 3], "12", 12, null, {}, { 0: 1, 1: 2, length: 2 }, [, 1], [1, ,]];
const fours: unknown[] = [];
for (let i = 0; i < odd.length * 6; i++) fours.push([pick(i), pick(i * 7 + 3), pick(i * 11 + 5), pick(i * 13 + 1)]);
fours.push([0, 40.7, -74, 5], [0, 40.7, -74, null], [0, 40.7, -74], [0, 40.7, -74, 5, 1], [10, -90, -180, 0], [10, 90, 180, 100_000]);

const faults = (r: { success: true } | { success: false; error: z.ZodError }): string =>
  r.success ? "ok" : r.error.issues.map((i) => `${i.path.join(".")}: ${i.code}`).join("; ");

const run = (over: Record<string, unknown>) => ({
  runId: "6f1c0d3e-2a4b-4c5d-8e9f-0a1b2c3d4e5f",
  startedAt: "2026-11-29T08:00:00.000Z",
  elapsedMs: RUN_MAX_ELAPSED_MS,
  name: "Run",
  effort: null,
  note: null,
  points: [],
  pauses: [],
  ...over,
});

describe("a run's lists read quickly read as zod alone read them", () => {
  it("every point: the same items pass, and a fault has the same path and code", () => {
    let passed = 0;
    for (const item of [...fours, ...pairs, ...notTwo]) {
      const quick = faults(saveRunRequestSchema.safeParse(run({ points: [[0, 1, 1, 1], item] })));
      const plain = faults(z.object({ points: exact.points }).safeParse({ points: [[0, 1, 1, 1], item] }));
      expect(quick, JSON.stringify(item)).toBe(plain);
      if (plain === "ok") passed++;
    }
    expect(passed).toBeGreaterThan(5);
  });

  it("every pause, still stretch, heart rate and step count", () => {
    for (const item of [...pairs, ...notTwo]) {
      const label = JSON.stringify(item);
      expect(faults(saveRunRequestSchema.safeParse(run({ pauses: [item] }))), label).toBe(faults(z.object({ pauses: exact.pauses }).safeParse({ pauses: [item] })));
      // A still stretch is read as a pause is, and then has to go forwards inside the run.
      const still = faults(saveRunRequestSchema.safeParse(run({ still: [item] })));
      const stillPlain = faults(z.object({ still: exact.pauses }).safeParse({ still: [item] }));
      if (stillPlain !== "ok") expect(still, label).toBe(stillPlain);
      expect(faults(heartSamplesSchema.safeParse([item])), label).toBe(faults(exact.heart.safeParse([item])));
      const counts = faults(saveRunRequestSchema.safeParse(run({ indoor: { counts: [item], treadmillM: null } })));
      expect(counts, label).toBe(faults(z.object({ indoor: z.object({ counts: exact.counts }) }).safeParse({ indoor: { counts: [item] } })));
    }
  });

  it("too many items, or no list at all, are refused as before, before an item is read", () => {
    const tooMany = Array.from({ length: RUN_MAX_POINTS + 1 }, () => "not a point");
    expect(faults(saveRunRequestSchema.safeParse(run({ points: tooMany })))).toBe("points: custom");
    expect(faults(saveRunRequestSchema.safeParse(run({ pauses: Array.from({ length: RUN_MAX_PAUSES + 1 }, () => 0) })))).toBe("pauses: custom");
    expect(faults(saveRunRequestSchema.safeParse(run({ points: "x" })))).toBe("points: invalid_type");
    expect(faults(heartSamplesSchema.safeParse({}))).toBe(": invalid_type");
  });
});

describe("a day's run is read in a few milliseconds", () => {
  // Measured against zod alone on the same machine, never against a fixed number of milliseconds: GitHub's machines
  // are slower than the laptop, and a fixed 40 ms went red there twice (47 ms on 2026-11-30, 46 ms on 2026-12-02)
  // while the quick read stayed far quicker than zod alone (on the laptop, 2026-12-02, best of five: about 10 ms
  // against 115 ms). Half of zod's time keeps a wide margin and still fails were the lists read by zod alone again.
  const best = (read: () => void): number => {
    let fastest = Infinity;
    for (let i = 0; i < 5; i++) {
      const started = performance.now();
      read();
      fastest = Math.min(fastest, performance.now() - started);
    }
    return fastest;
  };

  it("the biggest run a phone may send is read in under half the time zod alone takes for its lists", () => {
    const points = Array.from({ length: RUN_MAX_POINTS }, (_, i) => [i * 1000, 40.7 + i * 1e-6, -74 + i * 1e-6, 5]);
    const pauses = Array.from({ length: RUN_MAX_PAUSES }, (_, i) => [i * 20_000 + 1000, i * 20_000 + 3000]);
    const still = Array.from({ length: RUN_MAX_PAUSES }, (_, i) => [i * 20_000 + 5000, i * 20_000 + 7000]);
    const heart = Array.from({ length: RUN_MAX_POINTS }, (_, i) => [i * 1000, 120]);
    const body = run({ elapsedMs: RUN_MAX_POINTS * 1000, points, pauses, still, heart });
    const climb = { elapsedMs: RUN_MAX_POINTS * 1000, points, pauses, still };
    const read = saveRunRequestSchema.parse(body);
    expect(read.points).toHaveLength(RUN_MAX_POINTS);
    expect(read.heart).toHaveLength(RUN_MAX_POINTS);
    const quick = best(() => {
      saveRunRequestSchema.parse(body);
      runClimbRequestSchema.parse(climb);
    });
    // The same lists, each read by zod alone, as they were before: the run's, then the climb's.
    const zodAlone = best(() => {
      exact.points.parse(points);
      exact.pauses.parse(pauses);
      exact.pauses.parse(still);
      exact.heart.parse(heart);
      exact.points.parse(points);
      exact.pauses.parse(pauses);
      exact.pauses.parse(still);
    });
    expect(quick).toBeLessThan(zodAlone / 2);
  });
});
