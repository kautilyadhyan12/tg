// The straight arms' proof (ROADMAP 54p; spec Part 2 §12.5), minutes long, so it runs with the other proof files (vitest.config.ts
// `PROOF_FILES`). Every other movement's video under the three is in straightArmsOthersProof.test.ts.
//   - Every judged set under every replay that must hold: each rep counted by eye (a passer-by hides at most one), nothing said, none counted
//     as another of the three, a press, a pull or a row; and from a phone on the floor.
//   - The laptop's and the phone's readings with every point shaken 1 cm, twenty draws of each, and with the phone further round.
//   - From seven tenths of its time to four times it, an arm hidden about the bottom: never one more.
//   - The three corrections, drawn on real sets: said past their lines, never short of them, never on a good rep.
//   - Every video, as the phone's own pose model read it (test/phone-points): counted and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement, MovementFrame } from "@app/shared/movement";
import type { RepResult } from "../src/index.js";
import { LEAD_IN, proofVideos, readExercise, readMovement, replayTables, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS, shaken, tempo } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { forearmsDropped, leanBackArmsUp } from "../scripts/mistakes.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { phoneFrames, slowed, turnedBy } from "./helpers/shakenAndTurned.js";

const HALO = readMovement("halo");
const PASS = readMovement("pass-through");
const FLY = readMovement("reverse-fly");
const MINE = [HALO, PASS, FLY] as const;
const NEAR = ["overhead-press", "lat-pulldown", "straight-arm-pulldown", "bent-over-row"].map(readMovement);
const HELD = REPLAYS.filter((r) => r.hold);
const FLOOR = REPLAYS.filter((r) => r.name === "on the floor");
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
/** The camera file a video's own exercise has: what it marks and says is checked on every proper rep, not the count alone. */
const fileOf = (v: ProofVideo, movement: Movement): ExerciseCamera =>
  readExercise(movement === PASS ? "pvc_shoulder_pass_through" : movement === FLY ? "chest_supported_dumbbell_reverse_fly" : v.video.label.startsWith("halo_plate") ? "weight_plate_halo" : "kettlebell_halo", movement);
/** What a proper rep must never have: a word of the movement's, a mistake marked, a line of the coach's. */
const wrongly = (reps: readonly RepResult[], file: ExerciseCamera, movement: Movement): string[] => [...told(reps), ...reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake)), ...saidOf(reps, speaking(file, movement)).map((s) => s.words)];
const SETS: (readonly [string, Movement, ProofVideo])[] = MINE.flatMap((m) =>
  proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === m.name))
    .filter((v) => {
      const e = forMovement(v.entry, m.name);
      return e.reps !== null && e.open === undefined;
    })
    .map((v) => [v.video.label, m, v] as const),
);
const readings = (v: ProofVideo) => [["laptop", v.video.frames], ["phone", phoneFrames(v.entry) ?? []]] as const;

describe("under every replay that must hold", () => {
  it("every set of the three is tried", () => {
    expect(SETS.length).toBe(13);
  });

  it.each(SETS)("%s: every rep counted as its own movement, none as another of the three, a press, a pull or a row, nothing said", (_label, own, v) => {
    const others = [...MINE.filter((m) => m !== own), ...NEAR];
    const [mine = [], ...theirs] = replayTables([{ movement: own, exercise: fileOf(v, own) }, ...others.map((movement) => ({ movement, exercise: null }))], [v], HELD);
    expect([mine.length, ...theirs.map((t) => t.length)]).toEqual([HELD.length, ...others.map(() => HELD.length)]);
    const wrong = mine.filter((r) => r.count < r.least || r.count > r.most || (r.leftOut !== null && (r.leftOut < r.least || r.leftOut > r.most)) || wrongly(r.reps, fileOf(v, own), own).length > 0);
    expect(wrong.map((r) => `${r.replay.name}: ${String(r.count)}, left out ${String(r.leftOut)} ${wrongly(r.reps, fileOf(v, own), own).join(" / ")}`)).toEqual([]);
    expect(theirs.flat().filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => `${r.replay.name}: ${String(r.count)} ${told(r.reps).join(" / ")}`)).toEqual([]);
  });

  it("from a phone on the floor: every rep of every set counts, nothing said", () => {
    const rows = SETS.map(([label, own, v]) => {
      const [[row] = []] = replayTables([{ movement: own, exercise: fileOf(v, own) }], [v], FLOOR);
      return [label, row?.count, wrongly(row?.reps ?? [], fileOf(v, own), own)];
    });
    expect(rows).toEqual(SETS.map(([label, , v]) => [label, v.entry.reps, []]));
  });
});

describe("one rep never counts as two, and none is lost unseen: shaken, and the phone further round", () => {
  it.each(SETS)("%s, every point shaken 1 cm afresh, twenty draws of the laptop's reading and twenty of the phone's: its own count", (_label, own, v) => {
    expect(phoneFrames(v.entry)).not.toBeNull();
    const file = fileOf(v, own);
    const runs = readings(v).flatMap(([who, frames]) => Array.from({ length: 20 }, (_, k) => ({ who, ...runMovement(own, { ...v.video, frames: shaken(0.01)(frames, k + 1) }, file) })));
    expect([...new Set(runs.map((r) => `${r.who} ${String(r.count)}`))]).toEqual([`laptop ${String(v.entry.reps)}`, `phone ${String(v.entry.reps)}`]);
    expect(runs.flatMap((r) => wrongly(r.reps, file, own))).toEqual([]);
  });

  /** Every angle tried at which a set counts fewer than by eye, or says a word. */
  const FEWER: Readonly<Record<string, readonly string[]>> = {};
  const ANGLES = [-35, -30, -24, -16, -12, -8, -4, 4, 8, 12, 16, 24, 30, 35];

  it.each(SETS)("%s, the phone at fourteen angles 4 to 35 degrees further round, either way: its own count, never more, nothing said, but where written", (label, own, v) => {
    const file = fileOf(v, own);
    const got = readings(v).flatMap(([who, frames]) =>
      ANGLES.map((degrees) => {
        const run = runMovement(own, { ...v.video, frames: turnedBy(frames, degrees) }, file);
        const said = wrongly(run.reps, file, own);
        return { at: `${who} ${String(degrees)}: ${String(run.count)}${said.length > 0 ? ", told" : ""}`, count: run.count, said };
      }),
    );
    expect(got.filter((g) => g.count > (v.entry.reps ?? 0)).map((g) => g.at)).toEqual([]);
    expect(got.filter((g) => g.count !== v.entry.reps || g.said.length > 0).map((g) => g.at)).toEqual(FEWER[label] ?? []);
  });
});

describe("done slowly, quickly, or with an arm out of sight for a moment", () => {
  it.each(SETS)("%s, three and four times as slowly: its own count, nothing said (a pass-through's 30 seconds is the longest a rep may take)", (_label, own, v) => {
    const got = [3, 4].map((k) => runMovement(own, { ...v.video, frames: slowed(v.video.frames, k) }, fileOf(v, own)));
    expect(got.map((r) => [r.count, wrongly(r.reps, fileOf(v, own), own)])).toEqual([
      [v.entry.reps, []],
      [v.entry.reps, []],
    ]);
  });

  it.each(SETS)("%s, from seven tenths of its time to four times it, on both readings, turned 12 degrees and not: never one more", (_label, own, v) => {
    const more = readings(v).flatMap(([who, frames]) =>
      [0.7, 0.9, 1.7, 3, 4].flatMap((k) =>
        [-12, 0, 12].flatMap((degrees) => {
          const { count } = runMovement(own, { ...v.video, frames: turnedBy(tempo(k)(frames), degrees) });
          return count > (v.entry.reps ?? 0) ? [`${who}, ${String(k)} times, ${String(degrees)} degrees: ${String(count)}`] : [];
        }),
      ),
    );
    expect(more).toEqual([]);
  });

  /** An arm's points from the elbow on, left and right. */
  const ARMS = [[13, 15, 17, 19, 21], [14, 16, 18, 20, 22]] as const;

  it.each(SETS)("%s, one arm or both out of sight about the bottom for 0.2 to 1 s, on both readings: never one more, and told nothing but that it was not seen", (_label, own, v) => {
    const unseen = own.rules.flatMap((r) => r.unseen ?? []);
    const runs = readings(v).flatMap(([, frames]) => {
      const first = frames[0]?.t ?? 0;
      // A rep's own clock runs from the second its first picture is held for (`withLeadIn`).
      const middles = runMovement(own, { ...v.video, frames }).reps.flatMap((r) => (r.verdict === "counted" ? [(r.start + r.end) / 2 - LEAD_IN + first] : []));
      return [200, 400, 600, 800, 1000].flatMap((ms) =>
        [[0], [1], [0, 1]].map((arms) => {
          const gone = new Set<number>(arms.flatMap((a) => ARMS[a] ?? []));
          const hidden = frames.map((f) =>
            middles.some((t) => Math.abs(f.t - t) <= ms / 2) ? { ...f, people: f.people.map((p, n) => (n > 0 ? p : { ...p, points: p.points.map((q, i): typeof q => (gone.has(i) ? [q[0], q[1], q[2], 0.02, 0.02] : q)) })) } : f,
          );
          return runMovement(own, { ...v.video, frames: hidden });
        }),
      );
    });
    expect(runs.filter((r) => r.count > (v.entry.reps ?? 0)).length).toBe(0);
    expect([...new Set(runs.flatMap((r) => told(r.reps)))].filter((w) => !unseen.includes(w))).toEqual([]);
  });
});

describe("the corrections, drawn on Kd's proper sets: none short of its line, said after the second rep past it, and the rep still counted", () => {
  const drawnOn = (label: string, draw: (frames: readonly MovementFrame[]) => readonly MovementFrame[]) => {
    const [, own, v] = SETS.find(([l]) => l.startsWith(label)) ?? [];
    if (own === undefined || v === undefined) throw new Error(label);
    const file = fileOf(v, own);
    const run = runMovement(own, { ...v.video, frames: draw(v.video.frames) }, file);
    return { all: run.count === v.entry.reps, made: run.reps.map((r) => r.form.filter((f) => f.status === "made").length), said: saidOf(run.reps, speaking(file, own)).map((s) => s.words) };
  };

  it("the torso leaning back as the plate goes behind the head, seen side on: 30 degrees told, 10 not", () => {
    const at = (k: number) => drawnOn("halo_plate_1", leanBackArmsUp(() => k));
    expect([at(10), at(30)]).toEqual([
      { all: true, made: [0, 0], said: [] },
      { all: true, made: [1, 1], said: ["Keep your torso still."] },
    ]);
  });

  it("the elbows bending as the pipe goes behind the head: 40 degrees told, 20 not", () => {
    const at = (k: number) => drawnOn("pass_through_1", forearmsDropped(() => k, "behind"));
    expect([at(20), at(40)]).toEqual([
      { all: true, made: [0, 0, 0], said: [] },
      { all: true, made: [1, 1, 1], said: ["Keep your arms straight."] },
    ]);
  });

  it.each(["reverse_fly_1", "reverse_fly_2"])("%s: the elbows bending as in a row, seen from in front: 50 degrees told, 20 not", (label) => {
    const at = (k: number) => drawnOn(label, forearmsDropped(() => k));
    const reps = label === "reverse_fly_1" ? 2 : 3;
    expect([at(20), at(50)]).toEqual([
      { all: true, made: Array.from({ length: reps }, () => 0), said: [] },
      { all: true, made: Array.from({ length: reps }, () => 1), said: ["Keep your arms almost straight."] },
    ]);
  });
});

describe("every video of the three, as the phone's own pose model read it", () => {
  it.each([
    ["weight_plate_halo", HALO],
    ["kettlebell_halo", HALO],
    ["pvc_shoulder_pass_through", PASS],
    ["chest_supported_dumbbell_reverse_fly", FLY],
  ] as const)("under %s: the phone counts and says what the laptop does", (id, movement) => {
    const entries = MOVEMENT_VIDEOS.filter((e) => MINE.some((m) => m.name === e.movement)).map((e) => forMovement(e, movement.name));
    const rows = phoneTable(movement, entries, undefined, readExercise(id, movement));
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
