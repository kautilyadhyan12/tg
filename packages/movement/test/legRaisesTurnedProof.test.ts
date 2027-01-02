// The leg raises and the reverse crunch (ROADMAP 54q-i; spec Part 2 §12.5) as a phone standing elsewhere, or a person moving otherwise, would
// give them, on the laptop's reading and the phone's own; a proof file (vitest.config.ts `PROOF_FILES`) beside legRaisesProof.test.ts.
//   - The phone further round either way: 50 degrees for the raises, 24 for the reverse crunch, which is counted side on.
//   - From seven tenths of their time to three times it, twice for the reverse crunch.
//   - The whole body drawn in the picture and sure, where the video cuts a part of it off or the model guesses it.
//   - A leg, a shin or an arm out of sight about the top and the bottom.
import { describe, expect, it } from "vitest";
import { KP, type MovementFrame } from "@app/shared/movement";
import { LEAD_IN, runMovement } from "../scripts/movementCheck.js";
import { tempo } from "../scripts/replays.js";
import { HIDDEN, MOVES, SETS, readings, told } from "./helpers/legRaiseSets.js";
import { turnedBy, wholeInView } from "./helpers/shakenAndTurned.js";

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
      const t0 = frames[0]?.t ?? 0;
      const reps = runMovement(MOVES[name], { ...v.video, frames }).reps.filter((r) => r.verdict === "counted");
      const moments = [reps.map((r) => t0 + (r.start + r.end) / 2 - LEAD_IN), reps.map((r) => t0 + r.end - LEAD_IN + 300)];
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
});
