// The leg machines' proof (ROADMAP 54r; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof files
// (vitest.config.ts `PROOF_FILES`).
//   - Every judged set under every replay that must hold: each rep counted by eye (a passer-by hides at most one), none counted as
//     another machine's; and from a phone on the floor.
//   - The laptop's and the phone's readings with every point shaken 1 cm, twenty draws of each, and with the phone further round, in steps
//     of 4 degrees and less: no rep is ever counted as two.
//   - Real sets done three and four times as slowly: one rep stays one.
//   - "Keep your hips down on the bench.", drawn on real curls: said past its line, never short of it.
//   - Every leg machine video, as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { Movement, MovementFrame } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTables, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS, shaken, tempo } from "../scripts/replays.js";
import { saidOf } from "../scripts/coachCheck.js";
import { drawnTo, hipsLifted, perRep } from "../scripts/mistakes.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { phoneFrames, turnedBy } from "./helpers/shakenAndTurned.js";

const MACHINES = ["leg-extension", "lying-leg-curl", "standing-leg-curl", "leg-press"].map(readMovement);
const LYING = readMovement("lying-leg-curl");
const HELD = REPLAYS.filter((r) => r.hold);
const FLOOR = REPLAYS.filter((r) => r.name === "on the floor");
const HIDDEN = "Keep your whole body in view.";
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const SETS: (readonly [string, Movement, ProofVideo])[] = MACHINES.flatMap((m) =>
  proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === m.name)).flatMap((v) => {
    const e = forMovement(v.entry, m.name);
    return e.reps !== null && e.open === undefined ? [[v.video.label, m, v] as const] : [];
  }),
);

describe("under every replay that must hold", () => {
  it("every judged set is here", () => {
    expect(SETS.length).toBe(10);
  });

  it.each(SETS)("%s: every rep counted as its own movement, none as another machine's, nothing said", (_label, own, v) => {
    const others = MACHINES.filter((m) => m !== own);
    const [mine = [], ...theirs] = replayTables([own, ...others].map((movement) => ({ movement, exercise: null })), [v], HELD);
    expect([mine.length, ...theirs.map((t) => t.length)]).toEqual(MACHINES.map(() => HELD.length));
    // A rep somebody walked in front of says so, as in every movement: it was not seen whole.
    const wrong = mine.filter((r) => r.count < r.least || r.count > r.most || (r.leftOut !== null && (r.leftOut < r.least || r.leftOut > r.most)) || told(r.reps).some((w) => r.replay.hides === undefined || w !== HIDDEN));
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)}, left out ${String(r.leftOut)} ${told(r.reps).join(" / ")}`)).toEqual([]);
    expect(theirs.flat().filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`)).toEqual([]);
  });

  it.each(SETS)("%s, as the phone's own pose model read it: every rep counted, nothing said", (_label, own, v) => {
    const frames = phoneFrames(v.entry) ?? [];
    expect(frames.length).toBeGreaterThan(100);
    const [rows = []] = replayTables([{ movement: own, exercise: null }], [{ ...v, video: { ...v.video, frames } }], HELD);
    expect(rows.length).toBe(HELD.length);
    const wrong = rows.filter((r) => r.count < r.least || r.count > r.most || told(r.reps).some((w) => r.replay.hides === undefined || w !== HIDDEN));
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`)).toEqual([]);
  });

  it("from a phone on the floor: every rep of every set counts, nothing said", () => {
    const rows = SETS.map(([label, own, v]) => {
      const [[row] = []] = replayTables([{ movement: own, exercise: null }], [v], FLOOR);
      return [label, row?.count, told(row?.reps ?? [])];
    });
    expect(rows).toEqual(SETS.map(([label, , v]) => [label, v.entry.reps, []]));
  });
});

describe("one rep never counts as two, and none is lost unseen: shaken, and the phone further round", () => {
  it.each(SETS)("%s, every point shaken 1 cm afresh, twenty draws of the laptop's reading and twenty of the phone's: its own count", (_label, own, v) => {
    const phone = phoneFrames(v.entry);
    expect(phone).not.toBeNull();
    const counts = [v.video.frames, phone ?? []].flatMap((frames) => Array.from({ length: 20 }, (_, k) => runMovement(own, { ...v.video, frames: shaken(0.01)(frames, k + 1) }).count));
    expect(counts.filter((n) => n !== v.entry.reps)).toEqual([]);
  });

  /** Every angle at which a set counts otherwise than by eye, and how many it counts there. */
  const FEWER: Readonly<Record<string, readonly string[]>> = {
    // Filmed a little from his front: further round that way he is half in front, where the roller hides the feet (leg extension1).
    "leg_extension_2 1.6-7.5 s": ["laptop -8: 1", "laptop -12: 1", "laptop -16: 0", "laptop -20: 0", "laptop -24: 0", "laptop -28: 0", "laptop -32: 0", "laptop 32: 1", "phone -12: 1", "phone -16: 0", "phone -20: 0", "phone -24: 0", "phone -28: 0", "phone -32: 0"],
    "leg_extension_3 2.6-8.7 s": ["laptop -32: 0", "phone -32: 0"],
    "leg_curl_lying_3 0-6.95 s": ["laptop -32: 1", "phone -32: 1"],
    // His video ends at the top of a second curl, the curled leg out of sight behind the standing one.
    leg_curl_standing_1: ["laptop -20: 1, told", "laptop -24: 1, told", "laptop -28: 1, told", "phone -20: 1, told", "phone -24: 1, told", "phone -28: 1, told"],
  };
  const ANGLES = [2, 4, 6, 8, 12, 16, 20, 24, 28, 32].flatMap((d) => [-d, d]);

  it.each(SETS)("%s, the phone to 32 degrees further round, either way: its own count, never more, and nothing said, but where written", (label, own, v) => {
    const got = ([["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]] as const).flatMap(([who, frames]) =>
      ANGLES.map((degrees) => {
        const run = runMovement(own, { ...v.video, frames: turnedBy(frames, degrees) });
        return { at: `${who} ${String(degrees)}: ${String(run.count)}${told(run.reps).length > 0 ? ", told" : ""}`, count: run.count, said: told(run.reps) };
      }),
    );
    expect(got.filter((g) => g.count > (v.entry.reps ?? 0)).map((g) => g.at)).toEqual([]);
    expect(got.filter((g) => g.count !== v.entry.reps || g.said.length > 0).map((g) => g.at)).toEqual(FEWER[label] ?? []);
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
      const mix = <P extends readonly number[]>(x: readonly P[], y: readonly P[]): P[] => x.map((p, q) => p.map((c, z) => c + ((y[q]?.[z] ?? c) - c) * w) as unknown as P);
      const t = Math.round((first.t + n * (1000 / 30)) * 10) / 10;
      const people = a.people.map((p, q) => {
        const to = b.people[q];
        return to === undefined ? p : { ...p, points: mix(p.points, to.points), world: p.world === null || to.world === null ? null : mix(p.world, to.world) };
      });
      return { ...a, t, people };
    });
  };

  it.each(SETS)("%s, three and four times as slowly, on the laptop's reading and the phone's: its own count, nothing said", (_label, own, v) => {
    const got = [v.video.frames, phoneFrames(v.entry) ?? []].flatMap((frames) => [3, 4].map((k) => runMovement(own, { ...v.video, frames: slowed(frames, k) })));
    expect(got.map((r) => [r.count, told(r.reps)])).toEqual(got.map(() => [v.entry.reps, []]));
  });

  /** The same pictures closer together or further apart (`tempo`), the model's misreadings with them, and the phone to 12 degrees further round. */
  it.each(SETS)("%s, from seven tenths of its time to four times it, on both readings, turned and not: never one more", (_label, own, v) => {
    const more = ([["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]] as const).flatMap(([who, frames]) =>
      [0.7, 0.75, 0.9, 1.5, 1.75, 2, 3, 4].flatMap((k) =>
        [-12, 0, 12].flatMap((degrees) => {
          const { count } = runMovement(own, { ...v.video, frames: turnedBy(tempo(k)(frames), degrees) });
          return count > (v.entry.reps ?? 0) ? [`${who}, ${String(k)} times, ${String(degrees)} degrees: ${String(count)}`] : [];
        }),
      ),
    );
    expect(more).toEqual([]);
  });
});

describe("the hips lifted off the bench, drawn on Kd's proper lying curls", () => {
  const DOWN = "Keep your hips down on the bench.";
  const file = readExercise("lying_leg_curl", LYING);
  const drawnSet = (v: ProofVideo, target: number) => {
    const reps = drawnTo(LYING, file, v.video, "hips_off_bench", hipsLifted, target, 60, 1);
    const frames = hipsLifted(perRep(reps.map((r) => ({ start: r.start, end: r.end, size: r.size }))))(v.video.frames);
    const run = runMovement(LYING, { ...v.video, frames }, file);
    return { reps, count: run.count, made: reps.flatMap((r) => r.made), said: saidOf(run.reps, file).map((x) => x.words) };
  };
  const CURLS = SETS.filter(([, own]) => own.name === LYING.name);

  it.each(CURLS)("%s: each curl drawn to tilt the trunk 18 degrees (past 13) still counts and is marked, and the coach says it after the second", (_label, _own, v) => {
    const { reps, count, made, said } = drawnSet(v, 18);
    expect(reps.length).toBeGreaterThan(0);
    expect([count, made]).toEqual([v.entry.reps, reps.map(() => "hips_off_bench")]);
    expect(said).toEqual(reps.length >= 2 ? [DOWN] : []);
  });

  it.each(CURLS)("%s: each curl drawn to tilt it 11 degrees counts, and nothing is marked or said", (_label, _own, v) => {
    const { count, made, said } = drawnSet(v, 11);
    expect([count, made, said]).toEqual([v.entry.reps, [], []]);
  });
});

describe("every leg machine video, as the phone's own pose model read it", () => {
  it.each([
    ["leg_extension", "leg-extension"],
    ["lying_leg_curl", "lying-leg-curl"],
    ["standing_leg_curl", "standing-leg-curl"],
    ["horizontal_leg_press", "leg-press"],
  ] as const)("under %s: the phone counts and says what the laptop does", (id, name) => {
    const movement = readMovement(name);
    const entries = MOVEMENT_VIDEOS.filter((e) => MACHINES.some((m) => m.name === e.movement)).map((e) => forMovement(e, name));
    const rows = phoneTable(movement, entries, undefined, readExercise(id, movement));
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
