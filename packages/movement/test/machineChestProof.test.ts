// The machine chest fly's and press's proof (ROADMAP 54n-iii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the
// other proof files (vitest.config.ts `PROOF_FILES`).
//   - Every judged set under every replay that must hold: each rep counted by eye (a passer-by hides at most one), nothing said, none
//     counted as the other's; and from a phone on the floor, shown, never more than by eye.
//   - Real reps turned round part way: far enough counts, short of it is told how to make it count.
//   - Real sets done three and four times as slowly: one rep stays one.
//   - Every video of both, as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { Movement, MovementFrame } from "@app/shared/movement";
import { LEAD_IN, proofVideos, readExercise, readMovement, replayTables, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { turnedRound } from "./helpers/flies.js";

const FLY = readMovement("machine-fly");
const PRESS = readMovement("machine-press");
const HELD = REPLAYS.filter((r) => r.hold);
const FLOOR = REPLAYS.filter((r) => r.name === "on the floor");
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judged = (name: string): ProofVideo[] =>
  proofVideos().filter((v) => {
    const e = forMovement(v.entry, name);
    return e.movement === name && e.reps !== null && e.open === undefined;
  });
const SETS: (readonly [string, Movement, Movement, ProofVideo])[] = [
  ...judged(FLY.name).map((v) => [v.video.label, FLY, PRESS, v] as const),
  ...judged(PRESS.name).map((v) => [v.video.label, PRESS, FLY, v] as const),
];

describe("under every replay that must hold", () => {
  it.each(SETS)("%s: every rep counted as its own movement, none as the other, nothing said", (_label, own, other, v) => {
    const [mine = [], theirs = []] = replayTables([{ movement: own, exercise: null }, { movement: other, exercise: null }], [v], HELD);
    expect([mine.length, theirs.length]).toEqual([HELD.length, HELD.length]);
    const wrong = mine.filter((r) => r.count < r.least || r.count > r.most || (r.leftOut !== null && (r.leftOut < r.least || r.leftOut > r.most)) || told(r.reps).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)}, left out ${String(r.leftOut)} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(theirs.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`)).toEqual([]);
  });

  it("from a phone on the floor (shown, not held): all but one rep of the twelve count, none too many, nothing said", () => {
    const rows = SETS.map(([label, own, , v]) => {
      const [[row] = []] = replayTables([{ movement: own, exercise: null }], [v], FLOOR);
      return [label, row?.count, v.entry.reps, told(row?.reps ?? [])];
    });
    expect(rows).toEqual([
      ["fly_machine_5", 3, 3, []],
      ["chest_press_machine_1 0.4-7.4 s", 2, 2, []],
      ["chest_press_machine_2", 3, 4, []],
      ["chest_press_machine_3 6-15.15 s", 3, 3, []],
    ]);
  });
});

describe("a real rep turned round part way", () => {
  /** Every third picture of the way out of every judged rep, turned round there after a third of a second's hold. */
  const turned = SETS.flatMap(([label, own, , v]) => {
    const frames = v.video.frames;
    const depth = own.rules.find((r) => r.name === "depth")?.atLeast ?? Number.NaN;
    return runMovement(own, v.video)
      .reps.filter((r) => r.verdict === "counted")
      .flatMap((r, k) => {
        const start = r.start - LEAD_IN;
        const out = frames.filter((f) => f.t >= Math.max(frames[0]?.t ?? 0, start - 500) && f.t <= (r.bottom ?? r.end) - LEAD_IN);
        return out.flatMap((_, n) => {
          if (n < 8 || n % 3 !== 0) return [];
          const reps = runMovement(own, { ...v.video, frames: turnedRound(out, n, 10) }).reps.filter((x) => (x.readings["depth"] ?? 0) >= 0.78 * depth);
          const only = reps[0];
          return reps.length === 1 && only !== undefined ? [{ at: `${label} rep ${String(k + 1)}, ${(only.readings["depth"] ?? 0).toFixed(2)} of ${String(depth)}`, rep: only, own }] : [];
        });
      });
  });
  const reached = (x: (typeof turned)[number]): boolean =>
    x.own.rules.every((r) => {
      const v = x.rep.readings[r.name] ?? null;
      return r.role !== "count" || (v !== null && (r.atLeast === undefined || v >= r.atLeast) && (r.atMost === undefined || v <= r.atMost));
    });

  it("as far as the movement asks: every one counts", () => {
    const far = turned.filter(reached);
    expect(far.length).toBeGreaterThan(15);
    expect(far.filter((x) => x.rep.verdict !== "counted").map((x) => [x.at, x.rep.rule])).toEqual([]);
  });

  it("short of it: none counts, and none is told anything but how to make it count", () => {
    const short = turned.filter((x) => !reached(x));
    expect(short.length).toBeGreaterThan(5);
    expect(short.filter((x) => x.rep.verdict === "counted" || (x.rep.reason !== null && x.rep.verdict !== "short")).map((x) => [x.at, x.rep.verdict, x.rep.reason])).toEqual([]);
    expect(short.some((x) => x.rep.verdict === "short")).toBe(true);
  });
});

describe("done slowly", () => {
  /** The set at `k` times its own time, a picture every thirtieth of a second, each point on the line between the two it lies between. */
  const slowed = (frames: readonly MovementFrame[], k: number): MovementFrame[] => {
    const first = frames[0];
    const last = frames[frames.length - 1];
    if (first === undefined || last === undefined) return [];
    let i = 0;
    return Array.from({ length: Math.floor(((last.t - first.t) * k) / (1000 / 30)) }, (_, n) => {
      const at = first.t + (n * (1000 / 30)) / k;
      while (i < frames.length - 2 && (frames[i + 1]?.t ?? 0) < at) i++;
      const a = frames[i] ?? first;
      const b = frames[i + 1] ?? a;
      const w = b.t > a.t ? Math.min(1, Math.max(0, (at - a.t) / (b.t - a.t))) : 0;
      const mix = <P extends readonly number[]>(x: readonly P[], y: readonly P[]): P[] => x.map((p, q) => p.map((v, z) => v + ((y[q]?.[z] ?? v) - v) * w) as unknown as P);
      const t = Math.round((first.t + n * (1000 / 30)) * 10) / 10;
      const people = a.people.map((p, q) => {
        const to = b.people[q];
        return to === undefined ? p : { ...p, points: mix(p.points, to.points), world: p.world === null || to.world === null ? null : mix(p.world, to.world) };
      });
      return { ...a, t, people };
    });
  };

  it.each(SETS)("%s, three and four times as slowly: its own count, nothing said", (_label, own, _other, v) => {
    const got = [3, 4].map((k) => runMovement(own, { ...v.video, frames: slowed(v.video.frames, k) }));
    expect(got.map((r) => [r.count, told(r.reps)])).toEqual([
      [v.entry.reps, []],
      [v.entry.reps, []],
    ]);
  });
});

describe("every video of both, as the phone's own pose model read it", () => {
  it.each([
    ["machine_chest_fly", FLY],
    ["machine_chest_press", PRESS],
  ] as const)("under %s: the phone counts and says what the laptop does", (id, movement) => {
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === FLY.name || e.movement === PRESS.name).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, readExercise(id, movement));
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
