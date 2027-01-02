// The dips' proof (ROADMAP 54q-ii; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof files
// (vitest.config.ts `PROOF_FILES`).
//   - Every judged set under every replay that must hold, and from a phone on the floor, on the laptop's reading and the phone's own.
//   - Both readings with every point shaken 1 cm, twenty draws of each, and with the phone to 50 degrees further round.
//   - Both readings from six tenths of their time to four times it; and the near arm out of sight about the bottom and the top.
//   - "Keep your legs still.", drawn on real dips: said past its line, never short of it.
//   - Every dip video as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import { KP, type MovementFrame } from "@app/shared/movement";
import { LEAD_IN, proofVideos, readExercise, readMovement, replayTables, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS, shaken, tempo } from "../scripts/replays.js";
import { saidOf } from "../scripts/coachCheck.js";
import { drawnTo, legsSwung, perRep } from "../scripts/mistakes.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { phoneFrames, turnedBy } from "./helpers/shakenAndTurned.js";

const DIP = readMovement("dip");
const IDS = ["parallel_bar_dip", "band_assisted_parallel_bar_dip", "weighted_parallel_bar_dip"] as const;
const HIDDEN = "Keep your upper body in view.";
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const SETS = proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === "dip" && e.reps !== null)).map((v) => [v.video.label, v] as const);
/** A set as the laptop read it, and as the phone's own pose model did. */
const readings = (v: ProofVideo): (readonly ["laptop" | "phone", readonly MovementFrame[]])[] => [["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]];

describe("every judged set, on the laptop's reading and the phone's", () => {
  it("four sets, each with the phone's own reading", () => {
    expect(SETS.map(([label, v]) => [label, v.entry.reps, readings(v).every(([, frames]) => frames.length > 100)])).toEqual([
      ["parallel_bar_dip_1", 3, true],
      ["band_assisted_dip_1 4.4-9.4 s", 2, true],
      ["band_assisted_dip_2", 4, true],
      ["weighted_dip_1", 3, true],
    ]);
  });

  it.each(SETS)("%s, under every replay that must hold and from a phone on the floor: every dip counts, nothing said", (_label, v) => {
    const wrong = readings(v).flatMap(([who, frames]) => {
      const replays = REPLAYS.filter((r) => r.hold || r.name === "on the floor");
      const [rows = []] = replayTables([{ movement: DIP, exercise: null }], [{ ...v, video: { ...v.video, frames } }], replays);
      expect(rows.length).toBe(replays.length);
      return rows
        .filter((r) => r.count < r.least || r.count > r.most || (who === "laptop" && r.leftOut !== null && (r.leftOut < r.least || r.leftOut > r.most)) || told(r.reps).some((w) => r.replay.hides === undefined || w !== HIDDEN))
        .map((r) => `${who}, ${r.replay.name}: ${String(r.count)}, left out ${String(r.leftOut)} ${told(r.reps).join(" / ")}`);
    });
    expect(wrong).toEqual([]);
  });

  it.each(SETS)("%s, every point shaken 1 cm afresh, twenty draws of each reading: its own count, nothing said", (_label, v) => {
    const got = readings(v).flatMap(([who, frames]) =>
      Array.from({ length: 20 }, (_, k) => {
        const run = runMovement(DIP, { ...v.video, frames: shaken(0.01)(frames, k + 1) });
        return [who, k + 1, run.count, told(run.reps)] as const;
      }),
    );
    expect(got.filter(([, , count, said]) => count !== v.entry.reps || said.length > 0)).toEqual([]);
  });

  it.each(SETS)("%s, the phone to 50 degrees further round, either way: its own count, nothing said", (_label, v) => {
    const got = readings(v).flatMap(([who, frames]) =>
      [2, 4, 6, 8, 12, 16, 20, 24, 28, 32, 40, 50].flatMap((d) => [-d, d]).map((degrees) => {
        const run = runMovement(DIP, { ...v.video, frames: turnedBy(frames, degrees) });
        return [who, degrees, run.count, told(run.reps)] as const;
      }),
    );
    expect(got.filter(([, , count, said]) => count !== v.entry.reps || said.length > 0)).toEqual([]);
  });

  it.each(SETS)("%s, from six tenths of its time to four times it, turned 12 degrees and not: its own count, nothing said", (_label, v) => {
    const got = readings(v).flatMap(([who, frames]) =>
      [0.6, 0.7, 0.75, 0.9, 1.5, 1.7, 2, 3, 4].flatMap((k) =>
        [-12, 0, 12].map((degrees) => {
          const run = runMovement(DIP, { ...v.video, frames: turnedBy(tempo(k)(frames), degrees) });
          return [who, k, degrees, run.count, told(run.reps)] as const;
        }),
      ),
    );
    expect(got.filter(([, , , count, said]) => count !== v.entry.reps || said.length > 0)).toEqual([]);
  });

  const ARMS = [[KP.left_shoulder, KP.left_elbow, KP.left_wrist], [KP.right_shoulder, KP.right_elbow, KP.right_wrist]] as const;
  /** These points out of sight for `ms` about each of these moments. */
  const hidden = (frames: readonly MovementFrame[], parts: readonly number[], at: readonly number[], ms: number): MovementFrame[] =>
    frames.map((f) =>
      !at.some((t) => Math.abs(f.t - t) <= ms / 2) ? f : { ...f, people: f.people.map((p) => ({ ...p, points: p.points.map((q, i): typeof q => (parts.includes(i) ? [q[0], q[1], q[2], 0.02, 0.02] : q)) })) },
    );

  it.each(SETS)("%s, an arm, or its hand, out of sight for 0.2 to 1 s about the bottom and the top of every dip: never one more, and told nothing but that it was not seen", (_label, v) => {
    const got = readings(v).flatMap(([who, frames]) => {
      const t0 = frames[0]?.t ?? 0;
      const reps = runMovement(DIP, { ...v.video, frames }).reps.filter((r) => r.verdict === "counted");
      const moments = [reps.map((r) => t0 + (r.start + r.end) / 2 - LEAD_IN), reps.map((r) => t0 + r.end - LEAD_IN + 300)];
      return moments.flatMap((at) =>
        ARMS.flatMap((arm) =>
          [arm, [arm[2]]].flatMap((parts) =>
            [200, 400, 600, 800, 1000].map((ms) => {
              const run = runMovement(DIP, { ...v.video, frames: hidden(frames, parts, at, ms) });
              return [who, parts.length, ms, run.count, told(run.reps).filter((w) => w !== HIDDEN)] as const;
            }),
          ),
        ),
      );
    });
    expect(got.length).toBe(80);
    expect(got.filter(([, , , count, said]) => count > (v.entry.reps ?? 0) || said.length > 0)).toEqual([]);
  });
});

describe("the legs swung, drawn on Kd's proper dips", () => {
  const LEGS = "Keep your legs still.";
  const file = readExercise("parallel_bar_dip", DIP);
  const line = file.mistakes.find((m) => m.id === "legs_swing");
  const at = line?.camera === "checked" ? (line.atMost ?? 0) : 0;
  const drawnSet = (v: ProofVideo, target: number) => {
    const reps = drawnTo(DIP, file, v.video, "legs_swing", legsSwung, target, 120, 2);
    const frames = legsSwung(perRep(reps.map((r) => ({ start: r.start, end: r.end, size: r.size }))))(v.video.frames);
    const run = runMovement(DIP, { ...v.video, frames }, file);
    return { reps, count: run.count, made: reps.flatMap((r) => r.made), said: saidOf(run.reps, file).map((x) => x.words) };
  };
  /** The two people filmed side on: from half in front a leg swung forward comes at the camera, and it says nothing. */
  const SIDE = SETS.filter(([label]) => label.startsWith("band_assisted_dip_1") || label.startsWith("weighted_dip_1"));

  it.each(SIDE)("%s: each dip drawn to swing the legs past the line still counts and is marked, and the coach says it after the second", (_label, v) => {
    const { reps, count, made, said } = drawnSet(v, at + 6);
    expect(reps.length).toBe(v.entry.reps);
    expect([count, made, said]).toEqual([v.entry.reps, reps.map(() => "legs_swing"), [LEGS]]);
  });

  it.each(SIDE)("%s: each dip drawn to swing them short of the line counts, and nothing is marked or said", (_label, v) => {
    const { count, made, said } = drawnSet(v, at - 6);
    expect([count, made, said]).toEqual([v.entry.reps, [], []]);
  });

  it.each(SETS)("%s, as it is, on both readings, shaken, and turned to 50 degrees: never marked", (_label, v) => {
    const plays = readings(v).flatMap(([, frames]) => [frames, ...[1, 2, 3, 4, 5].map((k) => shaken(0.01)(frames, k)), ...[-50, -40, -30, -20, -10, 10, 20, 30, 40, 50].map((d) => turnedBy(frames, d))]);
    const marked = plays.flatMap((frames) => runMovement(DIP, { ...v.video, frames }, file).reps.flatMap((r) => r.form.filter((f) => f.status === "made")));
    expect(marked).toEqual([]);
  });
});

describe("every dip video, as the phone's own pose model read it", () => {
  it.each(IDS)("under %s: the phone counts, marks and says what the laptop does", (id) => {
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === "dip").map((e) => forMovement(e, "dip"));
    const rows = phoneTable(DIP, entries, undefined, readExercise(id, DIP));
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
