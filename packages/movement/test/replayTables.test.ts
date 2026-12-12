// The worst thing (ROADMAP 54x): a row left out or changed by working every movement's table out together lets the proof
// pass where it failed, and a member is counted wrong. So every row worked out together (`replayTables`: each replayed video
// read once, every movement counted on that reading) is the very row worked out alone, as each table was until 54x (one
// movement, each replayed video made and read for itself), with none missing and in the same order: a movement whose two
// people set its numbers, one set from the squat's people too, the squat's camera file on every other movement, and the
// weight-plate lunge's under every replay, held or shown. One of the proof files (vitest.config.ts).
import { describe, expect, it } from "vitest";
import type { ExerciseCamera, Movement } from "@app/shared/movement";
import { alsoOf, asRead, fitAfresh, otherRepsOfEach, proofList, readExercise, readMovement, replayed, replayTable, replayTables, withNumbers, type ProofVideo, type ReplayRow, type TableOf } from "../scripts/movementCheck.js";
import { forMovement } from "../scripts/movementVideos.js";
import { REPLAYS, type Replay } from "../scripts/replays.js";

const VIDEOS = proofList();
const HELD = REPLAYS.filter((r) => r.hold);

/** A copy of a movement that nothing has been kept for: what is read for it is read now, for it alone. The numbers set for
 *  several movements together are kept by the movement itself and by what they were set from, so the movement the tables
 *  were given would be handed back the very numbers under test (round one, T1). */
const copies = new Map<Movement, Movement>();
function afresh(movement: Movement): Movement {
  const known = copies.get(movement) ?? { ...movement };
  copies.set(movement, known);
  return known;
}

/** `replayTable` as it was until 54x, line for line: one movement, every row made and read for itself (`replayed`), its
 *  numbers with a person left out set for it alone and never taken from what was set before (`fitAfresh`, on `afresh`). */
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
    const m = withNumbers(movement, fitAfresh(afresh(movement), setting.filter((v) => v.entry.person !== person), also, every));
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

  it("the other movements' reps a movement's numbers are kept clear of, read for several movements off one reading of each video, are those read for it alone", () => {
    // What the tables above kept for the two movements, read together; then each read alone, as `otherRepsOf` always read them.
    const both = otherRepsOfEach([SOTS, JACK], VIDEOS);
    expect(both.map((reps) => reps.length > 0)).toEqual([true, true]);
    expect(both[0]).toEqual(otherRepsOfEach([afresh(SOTS)], VIDEOS)[0]);
    expect(both[1]).toEqual(otherRepsOfEach([afresh(JACK)], VIDEOS)[0]);
    expect(both[0]).not.toEqual(both[1]);
  });

  it("one table asked for by itself is the same table", () => {
    expect(replayTable(SOTS, videos, HELD).map(plain)).toEqual((together[0] ?? []).map(plain));
  });

  it("a table whose own replays are not some of those given, in their order, is refused, never played short", () => {
    const shown = REPLAYS.filter((r) => !r.hold);
    expect(() => replayTables([{ movement: SOTS, replays: shown }], videos, HELD)).toThrow(/not some of the replays given/);
    expect(() => replayTables([{ movement: SOTS, replays: [...HELD].reverse() }], videos, HELD)).toThrow(/in their order/);
  });
});
