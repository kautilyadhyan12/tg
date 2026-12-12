// The worst thing (ROADMAP 54x): a row left out or changed by working every movement's table out together lets the proof
// pass where it failed, and a member is counted wrong. So every row worked out together (`replayTables`: each replayed video
// read once, every movement counted on that reading) is the very row worked out alone, as each table was until 54x (one
// movement, each replayed video made and read for itself), with none missing and in the same order: a movement whose two
// people set its numbers, one set from the squat's people too, the squat's camera file on every other movement, and the
// weight-plate lunge's under every replay, held or shown. One of the proof files (vitest.config.ts).
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement } from "@app/shared/movement";
import { alsoOf, asRead, fit, proofList, readExercise, readMovement, replayed, replayTable, replayTables, withNumbers, type ProofVideo, type ReplayRow, type TableOf } from "../scripts/movementCheck.js";
import { forMovement } from "../scripts/movementVideos.js";
import { REPLAYS, type Replay } from "../scripts/replays.js";

const VIDEOS = proofList();
const HELD = REPLAYS.filter((r) => r.hold);

/** `replayTable` as it was until 54x, line for line: one movement, every row made and read for itself (`replayed`). */
function alone(movement: Movement, videos: readonly ProofVideo[], replays: readonly Replay[], exercise: ExerciseCamera | null = null): ReplayRow[] {
  const judged = asRead(videos, movement).filter((v) => v.entry.reps !== null && v.entry.open === undefined);
  // The run's one read of the proof list, where each table read it afresh (0.9 GB each): the same videos.
  const every = proofList();
  const setting = every.filter((v) => v.entry.movement === movement.name && v.video.sets);
  const also = alsoOf(movement, every);
  const folds = new Map<string, Movement>();
  const foldOf = (person: string): Movement => {
    const known = folds.get(person);
    if (known !== undefined) return known;
    const m = withNumbers(movement, fit(movement, setting.filter((v) => v.entry.person !== person), also, every));
    folds.set(person, m);
    return m;
  };
  const setsNumbers = (v: ProofVideo): boolean => v.entry.movement === movement.name && setting.some((s) => s.entry.person === v.entry.person);
  return replays.flatMap((replay) => judged.map((v) => replayed(movement, v, replay, setsNumbers(v) ? foldOf(v.entry.person) : null, exercise)));
}

const plain = (r: ReplayRow): unknown => ({ replay: r.replay.name, label: r.label, entry: r.entry, least: r.least, most: r.most, count: r.count, leftOut: r.leftOut, tried: r.tried, reps: r.reps });

describe("the worst thing: every row worked out together is the row worked out alone", () => {
  const SOTS = readMovement("sots-press");
  const JACK = readMovement("squat-jack");
  const SQUAT = readMovement("squat");
  const LUNGE = readMovement("lunge");
  const SQUAT_FILE = readExercise("squat", SQUAT);
  const PLATE_FILE = readExercise("weight_plate_forward_lunge", LUNGE);
  // Both movements' own videos, whose people set their numbers; a squat that sets the squat's; a lunge; a press; an everyday clip.
  const own = VIDEOS.filter((v) => v.entry.movement === "sots-press" || v.entry.movement === "squat-jack");
  const others = ["squat_reference", "fresh_lunge_forward_barbell_2 4.33-11.3 s", "push_press_barbell_3", "usual_v08"].map((label) => {
    const v = VIDEOS.find((x) => x.video.label === label);
    if (v === undefined) throw new Error(`no video ${label}`);
    return v;
  });
  const videos = [...own, ...others];
  const tables: readonly TableOf[] = [
    { movement: SOTS, replays: HELD },
    { movement: JACK, replays: HELD },
    { movement: SQUAT, exercise: SQUAT_FILE, replays: HELD, on: (v) => v.entry.movement !== "squat" },
    { movement: LUNGE, exercise: PLATE_FILE, on: (v) => forMovement(v.entry, "lunge").movement !== "lunge" },
  ];
  const together = replayTables(tables, videos, REPLAYS);

  it.each(tables.map((t, k) => [t.movement.name, t, k] as const))("%s", (_name, t, k) => {
    const expected = alone(t.movement, t.on === undefined ? videos : videos.filter(t.on), t.replays ?? REPLAYS, t.exercise ?? null);
    expect(expected.length).toBeGreaterThanOrEqual((t.replays ?? REPLAYS).length * 4);
    expect((together[k] ?? []).map(plain)).toEqual(expected.map(plain));
  });

  it("the sample holds what could differ: rows with a person left out, rows that count, a passer-by placed by counted reps, rows a replay leaves untried", () => {
    const all = together.flat();
    expect(all.filter((r) => r.leftOut !== null).length).toBeGreaterThan(0);
    expect(all.filter((r) => r.count > 0 && r.replay.byReps === true).length).toBeGreaterThan(0);
    expect(all.filter((r) => r.count === 0 && r.replay.byReps === true).length).toBeGreaterThan(0);
    expect(all.filter((r) => !r.tried).length).toBeGreaterThan(0);
    expect(all.filter((r) => r.reps.some((x) => x.reason !== null)).length).toBeGreaterThan(0);
  });

  it("one table asked for by itself is the same table", () => {
    expect(replayTable(SOTS, videos, HELD).map(plain)).toEqual((together[0] ?? []).map(plain));
  });
});
