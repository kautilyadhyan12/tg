// The leg raises and the reverse crunch (ROADMAP 54q-i; spec Part 2 §12.5) as a phone standing elsewhere, or a person moving otherwise, would
// give them, on the laptop's reading and the phone's own; a proof file (vitest.config.ts `PROOF_FILES`) beside legRaisesProof.test.ts.
//   - The phone further round either way: 50 degrees for the raises, 24 for the reverse crunch, which is counted side on.
//   - From seven tenths of their time to three times it, twice for the reverse crunch.
//   - The whole body drawn in the picture and sure, where the video cuts a part of it off or the model guesses it.
//   - A leg, a shin or an arm out of sight about the top and the bottom.
//   - Stopped for a second or two on the way down, and lowered only part way before the next (round one, H1 and L1).
import { describe, expect, it } from "vitest";
import { KP, type MovementFrame } from "@app/shared/movement";
import type { MeasureName } from "../src/index.js";
import { runOf } from "../scripts/measureCheck.js";
import { LEAD_IN, runMovement, withLeadIn, type ProofVideo } from "../scripts/movementCheck.js";
import { shaken, tempo } from "../scripts/replays.js";
import { HIDDEN, MOVES, NAMES, SETS, readings, told } from "./helpers/legRaiseSets.js";
import { slowed, turnedBy, wholeInView } from "./helpers/shakenAndTurned.js";

/** How far round the phone is carried and the set must still count: the reverse crunch's hips fold across the picture side on only. */
const ROUND = { "leg-raise": [8, 16, 24, 36, 50], "reverse-crunch": [8, 16, 24] } as const;
/** How many times its own time it may last. At three times, one of Kd's two people who send the legs straight up is told once, as he lowers
 *  them, to curl his hips: six seconds a rep, on the phone's reading alone. */
const TIMES = { "leg-raise": [0.7, 1.5, 3], "reverse-crunch": [0.7, 1.5, 2] } as const;

describe("every judged set, on the laptop's reading and the phone's", () => {
  it.each(SETS)("%s, the phone further round, either way: its own count, nothing said", (_label, name, v) => {
    const got = readings(v).flatMap(([who, frames]) =>
      ROUND[name].flatMap((d) => [-d, d]).map((degrees) => {
        const run = runMovement(MOVES[name], { ...v.video, frames: turnedBy(frames, degrees) });
        return [who, degrees, run.count, told(run.reps)] as const;
      }),
    );
    expect(got.filter(([, , count, said]) => count !== v.entry.reps || said.length > 0)).toEqual([]);
  });

  it.each(SETS)("%s, the whole body in view, straight on and further round: its own count, nothing said", (_label, name, v) => {
    const got = readings(v).flatMap(([who, frames]) =>
      [0, ...ROUND[name].flatMap((d) => [-d, d])].map((degrees) => {
        const run = runMovement(MOVES[name], { ...v.video, frames: turnedBy(wholeInView(frames), degrees) });
        return [who, degrees, run.count, told(run.reps)] as const;
      }),
    );
    expect(got.filter(([, , count, said]) => count !== v.entry.reps || said.length > 0)).toEqual([]);
  });

  it.each(SETS)("%s, faster and slower (`TIMES`), turned 12 degrees and not: its own count, nothing said", (_label, name, v) => {
    const got = readings(v).flatMap(([who, frames]) =>
      TIMES[name].flatMap((k) =>
        [-12, 0, 12].map((degrees) => {
          const run = runMovement(MOVES[name], { ...v.video, frames: turnedBy(tempo(k)(frames), degrees) });
          return [who, k, degrees, run.count, told(run.reps)] as const;
        }),
      ),
    );
    expect(got.filter(([, , , count, said]) => count !== v.entry.reps || said.length > 0)).toEqual([]);
  });

  const LIMBS = [
    [KP.left_hip, KP.left_knee, KP.left_ankle, KP.left_heel, KP.left_foot_index],
    [KP.right_hip, KP.right_knee, KP.right_ankle, KP.right_heel, KP.right_foot_index],
    [KP.left_knee, KP.left_ankle, KP.left_heel, KP.left_foot_index],
    [KP.right_knee, KP.right_ankle, KP.right_heel, KP.right_foot_index],
    [KP.left_elbow, KP.left_wrist],
    [KP.right_elbow, KP.right_wrist],
  ] as const;
  /** These points out of sight for `ms` about each of these moments. */
  const hidden = (frames: readonly MovementFrame[], parts: readonly number[], at: readonly number[], ms: number): MovementFrame[] =>
    frames.map((f) =>
      !at.some((t) => Math.abs(f.t - t) <= ms / 2) ? f : { ...f, people: f.people.map((p) => ({ ...p, points: p.points.map((q, i): typeof q => (parts.includes(i) ? [q[0], q[1], q[2], 0.02, 0.02] : q)) })) },
    );

  it.each(SETS)("%s, a leg, a shin or an arm out of sight for 0.4 and 1 s about the top and the bottom of every rep: never one more, and told nothing but that it was not seen", (_label, name, v) => {
    const got = readings(v).flatMap(([who, frames]) => {
      const reps = runMovement(MOVES[name], { ...v.video, frames }).reps.filter((r) => r.verdict === "counted");
      const moments = [reps.map((r) => (r.start + r.end) / 2 - LEAD_IN), reps.map((r) => r.end - LEAD_IN + 300)];
      // Every moment hides some of the set's own pictures, or nothing would be tried (round one, T1).
      for (const at of moments) expect(at.filter((t) => !frames.some((f) => Math.abs(f.t - t) <= 200)).length).toBeLessThanOrEqual(1);
      return moments.flatMap((at) =>
        LIMBS.flatMap((parts) =>
          [400, 1000].map((ms) => {
            const run = runMovement(MOVES[name], { ...v.video, frames: hidden(frames, parts, at, ms) });
            return [who, parts.length, ms, run.count, told(run.reps).filter((w) => w !== HIDDEN)] as const;
          }),
        ),
      );
    });
    expect(got.length).toBe(48);
    expect(got.filter(([, , , count, said]) => count > (v.entry.reps ?? 0) || said.length > 0)).toEqual([]);
  });

  const STEP = 1000 / 30;
  /** The set with its lead-in, the drive picture by picture, and the pictures of its first counted rep's start, top and end. */
  const firstRep = (name: (typeof NAMES)[number], v: ProofVideo, frames: readonly MovementFrame[]) => {
    const movement = MOVES[name];
    const lead = withLeadIn({ ...v.video, frames });
    const drive = runOf(lead).measured.map((m) => {
      const r = m.readings.get(movement.drive.measure as MeasureName);
      return r === undefined ? null : (r.flat ?? r.world);
    });
    const rep = runMovement(movement, { ...v.video, frames }).reps.find((r) => r.verdict === "counted");
    if (rep === undefined) throw new Error(`${v.video.label} has no rep`);
    const up = movement.drive.toward === "higher" ? 1 : -1;
    const at = lead.frames.flatMap((f, i) => (f.t >= rep.start - 900 && f.t <= rep.end + 900 && drive[i] !== null ? [i] : []));
    const d = (i: number): number => drive[i] ?? 0;
    const top = at.reduce((a, b) => (up * d(b) > up * d(a) ? b : a));
    const before = at.filter((i) => i < top && (lead.frames[i]?.t ?? 0) <= rep.start).map(d).sort((a, b) => a - b);
    const stood = before[Math.floor(before.length / 2)] ?? d(at[0] ?? top);
    /** The first picture after the top, or the last before it, with this share of the way left. */
    const near = (share: number, after: boolean): number | undefined => {
      const line = stood + (d(top) - stood) * share;
      return after ? at.find((i) => i > top && up * d(i) <= up * line) : [...at].reverse().find((i) => i < top && up * d(i) <= up * line);
    };
    return { movement, frames: lead.frames, top, last: at[at.length - 1] ?? top, near };
  };

  it.each(SETS)("%s, its first rep stopped for 1.3 and 2 s on the way down, at a fifth to two thirds of the way: its own count, nothing said", (_label, name, v) => {
    const got = readings(v).flatMap(([who, frames]) => {
      const rep = firstRep(name, v, frames);
      return [1300, 2000].flatMap((ms) =>
        [0.2, 0.3, 0.4, 0.48, 0.55, 0.65].flatMap((share) => {
          const i = rep.near(share, true);
          const still = i === undefined ? undefined : rep.frames[i];
          if (i === undefined || still === undefined) return [];
          const held = shaken(0.004)(Array.from({ length: Math.round(ms / STEP) }, (_, k) => ({ ...still, t: still.t + (k + 1) * STEP })), 3);
          const run = runMovement(rep.movement, { ...v.video, frames: [...rep.frames.slice(0, i + 1), ...held, ...rep.frames.slice(i + 1).map((f) => ({ ...f, t: f.t + ms }))] });
          return [[who, ms, share, run.count, told(run.reps)] as const];
        }),
      );
    });
    expect(got.length).toBeGreaterThanOrEqual(16);
    expect(got.filter(([, , , count, said]) => count !== v.entry.reps || said.length > 0)).toEqual([]);
  });

  // A raise every 1.5 s or slower: turned round in one picture, which no person does, a quicker one is past half way for under a tenth of a second.
  it.each(SETS.filter(([, name]) => name === "leg-raise"))("%s, its first raise lowered a third of the way short of hanging and up again, five times: five, nothing said", (_label, name, v) => {
    const got = readings(v).map(([who, frames]) => {
      const rep = firstRep(name, v, frames);
      const [up, down] = [rep.near(1 / 3, false), rep.near(1 / 3, true)];
      if (up === undefined || down === undefined) throw new Error("never so low");
      const cycle = rep.frames.slice(up, down);
      const end = rep.frames[rep.last];
      if (end === undefined) throw new Error("no end");
      const all = [...rep.frames.slice(0, up), ...Array.from({ length: 5 }, () => cycle).flat(), ...rep.frames.slice(down, rep.last + 1), ...Array.from({ length: 45 }, () => end)].map((f, k) => ({ ...f, t: k * STEP }));
      const run = runMovement(rep.movement, { ...v.video, frames: slowed(all, Math.max(1, 1500 / (cycle.length * STEP))) });
      return [who, run.count, told(run.reps)] as const;
    });
    expect(got).toEqual(readings(v).map(([who]) => [who, 5, []]));
  });
});
