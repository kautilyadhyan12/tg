// The rows' proof (ROADMAP 54o-i; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof files
// (vitest.config.ts `PROOF_FILES`).
//   - Every judged set under every replay that must hold: each row counted by eye (a passer-by hides at most one), nothing said, none
//     counted as the other row, a machine press or a curl; and from a phone on the floor.
//   - The laptop's and the phone's readings with every point shaken 1 cm, twenty draws of each, and with the phone further round: no
//     row is ever counted as two.
//   - Real sets done three and four times as slowly: one row stays one.
//   - "Keep your torso still as you pull.", drawn on real rows: said past its line, never short of it.
//   - Every row video, as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { Movement, MovementFrame } from "@app/shared/movement";
import { proofVideos, readExercise, readMovement, replayTables, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS, shaken } from "../scripts/replays.js";
import { saidOf } from "../scripts/coachCheck.js";
import { armsRaised, drawnTo, perRep, standUpPulling } from "../scripts/mistakes.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { phoneFrames, turnedBy } from "./helpers/shakenAndTurned.js";

const BENT = readMovement("bent-over-row");
const SEATED = readMovement("seated-row");
const PRESS = readMovement("machine-press");
const CURL = readMovement("curl");
const HELD = REPLAYS.filter((r) => r.hold);
const FLOOR = REPLAYS.filter((r) => r.name === "on the floor");
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judged = (name: string): ProofVideo[] =>
  proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === name)).filter((v) => {
    const e = forMovement(v.entry, name);
    return e.reps !== null && e.open === undefined;
  });
const SETS: (readonly [string, Movement, Movement, ProofVideo])[] = [
  ...judged(BENT.name).map((v) => [v.video.label, BENT, SEATED, v] as const),
  ...judged(SEATED.name).map((v) => [v.video.label, SEATED, BENT, v] as const),
];

describe("under every replay that must hold", () => {
  it.each(SETS)("%s: every row counted as its own movement, none as the other, a machine press or a curl, nothing said", (_label, own, other, v) => {
    const [mine = [], ...theirs] = replayTables([own, other, PRESS, CURL].map((movement) => ({ movement, exercise: null })), [v], HELD);
    expect([mine.length, ...theirs.map((t) => t.length)]).toEqual([HELD.length, HELD.length, HELD.length, HELD.length]);
    const written = forMovement(v.entry, own.name).replayOpen?.replays ?? [];
    const wrong = mine.filter((r) => r.count < r.least || r.count > r.most || (r.leftOut !== null && (r.leftOut < r.least || r.leftOut > r.most)) || told(r.reps).length > 0);
    expect(wrong.filter((r) => !written.includes(r.replay.name)).map((r) => `${r.replay.name}: ${String(r.count)}, left out ${String(r.leftOut)} ${told(r.reps).join(" / ")}`)).toEqual([]);
    // A known case is still one, never more than by eye, and told nothing.
    expect(wrong.filter((r) => written.includes(r.replay.name)).map((r) => [r.replay.name, r.most - r.count, told(r.reps)])).toEqual(written.map((name) => [name, 1, []]));
    const theirWrong = theirs.flat().filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`);
    // The curl's one word on the rope rows, written on their video (helpers/heldReplayCases.ts has the row).
    expect(theirWrong).toEqual(forMovement(v.entry, CURL.name).told === undefined ? [] : ["twice as slow: 0 Keep your upper body in view."]);
  });

  it("from a phone on the floor: every row of every set counts, nothing said", () => {
    const rows = SETS.map(([label, own, , v]) => {
      const [[row] = []] = replayTables([{ movement: own, exercise: null }], [v], FLOOR);
      return [label, row?.count, told(row?.reps ?? [])];
    });
    expect(rows).toEqual(SETS.map(([label, , , v]) => [label, v.entry.reps, []]));
  });
});

describe("one row never counts as two, and none is lost unseen: shaken, and the phone further round", () => {
  /** How many of its draws a set may give one row fewer than by eye: his green machine's rows, his far arm hidden. */
  const MISSED: Readonly<Record<string, number>> = { "row_plate_4 0-16.2 s": 6 };

  it.each(SETS)("%s, every point shaken 1 cm afresh, twenty draws of the laptop's reading and twenty of the phone's: its own count", (label, own, _other, v) => {
    const phone = phoneFrames(v.entry);
    expect(phone).not.toBeNull();
    const counts = [v.video.frames, phone ?? []].flatMap((frames) => Array.from({ length: 20 }, (_, k) => runMovement(own, { ...v.video, frames: shaken(0.01)(frames, k + 1) }).count));
    const eye = v.entry.reps ?? 0;
    expect(counts.filter((n) => n > eye)).toEqual([]);
    const fewer = counts.filter((n) => n < eye);
    expect([fewer.length <= (MISSED[label] ?? 0), fewer.filter((n) => n < eye - 1)]).toEqual([true, []]);
  });

  // Round one: the best of the angles alone was held to the eye's count, and none past 16 degrees tried: from 28 on seven rows counted
  // eleven, and a set could have lost every row but at one angle unseen.
  /** Every angle at which a set counts fewer than by eye, or says a word, and how many it counts there. His far-round places are really
   *  further round still: each video was filmed up to 35 degrees off side on already (spec §12.5, the rows' limits). */
  const FEWER: Readonly<Record<string, readonly string[]>> = {
    row_cable_3: ["laptop 35: 0", "phone 35: 0"],
    // His elbows come up high and out: from in front his forearm points at the phone as he pulls.
    row_cable_rope: ["laptop 12: 2", "laptop 16: 2", "laptop 25: 1", "laptop 35: 0", "phone 16: 3", "phone 25: 0", "phone 35: 0"],
    "row_plate_1 0-12.65 s": ["laptop 35: 3", "phone 35: 2"],
    "row_plate_4 0-16.2 s": ["laptop 8: 4", "laptop 12: 4", "laptop 16: 4", "laptop 25: 4", "laptop 35: 2, told", "phone 8: 4", "phone 12: 4", "phone 16: 4", "phone 25: 4", "phone 35: 2, told"],
  };
  const readings = (v: (typeof SETS)[number][3]) => [["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]] as const;

  it.each(SETS)("%s, the phone 8 to 35 degrees further round, either way: its own count, never more, but where written", (label, own, _other, v) => {
    const got = readings(v).flatMap(([who, frames]) =>
      [-35, -25, -16, -12, -8, 8, 12, 16, 25, 35].map((degrees) => {
        const run = runMovement(own, { ...v.video, frames: turnedBy(frames, degrees) });
        return { at: `${who} ${String(degrees)}: ${String(run.count)}${told(run.reps).length > 0 ? ", told" : ""}`, count: run.count, said: told(run.reps) };
      }),
    );
    expect(got.filter((g) => g.count > (v.entry.reps ?? 0)).map((g) => g.at)).toEqual([]);
    expect(got.filter((g) => g.count !== v.entry.reps || g.said.length > 0).map((g) => g.at)).toEqual(FEWER[label] ?? []);
  });
});

describe("a machine whose handles start higher or lower than Kd's (round one, H1)", () => {
  /** His green machine is the lowest of the four, his far arm hidden: 10 lower still loses one of its five. */
  const FEWER: Readonly<Record<string, readonly string[]>> = { "row_plate_4 0-16.2 s": ["laptop -14: 4", "laptop -10: 4", "phone -14: 2", "phone -10: 4"] };

  it.each(SETS.filter(([, own]) => own.name === "seated-row"))("%s, both arms held 10 and 14 degrees higher and lower all through: its own count, nothing said, but where written", (label, own, _other, v) => {
    const got = ([["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]] as const).flatMap(([who, frames]) =>
      [-14, -10, 10, 14].map((degrees) => {
        const run = runMovement(own, { ...v.video, frames: armsRaised(degrees)(frames) });
        return { at: `${who} ${String(degrees)}: ${String(run.count)}`, right: run.count === v.entry.reps, said: told(run.reps) };
      }),
    );
    expect(got.flatMap((g) => g.said)).toEqual([]);
    expect(got.filter((g) => !g.right).map((g) => g.at)).toEqual(FEWER[label] ?? []);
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

  it.each(SETS)("%s, three and four times as slowly: its own count, nothing said", (_label, own, _other, v) => {
    const got = [3, 4].map((k) => runMovement(own, { ...v.video, frames: slowed(v.video.frames, k) }));
    expect(got.map((r) => [r.count, told(r.reps)])).toEqual([
      [v.entry.reps, []],
      [v.entry.reps, []],
    ]);
  });
});

describe("standing up as you pull, drawn on Kd's proper side-on rows", () => {
  const STILL = "Keep your torso still as you pull.";
  const file = readExercise("bent_over_barbell_row", BENT);
  /** Every counted row drawn to stand up this much from where it began; then the set as the coach hears it. A row just past the line is
   *  not always marked: the judge allows for how far the body is turned, which shortens what the picture shows (27 drawn, the first row of
   *  each set is left unseen). */
  const drawnSet = (label: string, target: number) => {
    const v = judged(BENT.name).find((x) => x.video.label === label);
    if (v === undefined) throw new Error(label);
    const reps = drawnTo(BENT, file, v.video, "rises_as_pulls", standUpPulling, target, 70, 1.5);
    const frames = standUpPulling(perRep(reps.map((r) => ({ start: r.start, end: r.end, size: r.size }))))(v.video.frames);
    const run = runMovement(BENT, { ...v.video, frames }, file);
    return { eye: v.entry.reps, reps, count: run.count, said: saidOf(run.reps, file).map((x) => x.words) };
  };
  const SIDE_ON = ["row_barbell_3 0-4.37 s", "fresh_row_kettlebell 0-5.5 s", "row_kettlebell_2"];

  it.each(SIDE_ON)("%s: each row drawn to rise 30 degrees (past 23) still counts, is marked, and the coach says it after the second", (label) => {
    const { eye, reps, count, said } = drawnSet(label, -30);
    expect([count, reps.map((r) => r.made)]).toEqual([eye, reps.map(() => ["rises_as_pulls"])]);
    expect(said).toEqual([STILL]);
  });

  it.each(SIDE_ON)("%s: each row drawn to rise 19.5 degrees counts, and nothing is marked or said", (label) => {
    const { eye, reps, count, said } = drawnSet(label, -19.5);
    expect([count, reps.map((r) => r.made), said]).toEqual([eye, reps.map(() => []), []]);
  });
});

describe("every row video, as the phone's own pose model read it", () => {
  it.each([
    ["bent_over_barbell_row", BENT],
    ["one_arm_kettlebell_row", BENT],
    ["seated_cable_row", SEATED],
    ["plate_loaded_low_row", SEATED],
  ] as const)("under %s: the phone counts and says what the laptop does", (id, movement) => {
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === BENT.name || e.movement === SEATED.name).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, readExercise(id, movement));
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
