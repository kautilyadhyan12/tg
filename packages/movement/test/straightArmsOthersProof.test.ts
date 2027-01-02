// The straight arms' proof, its tables (ROADMAP 54p; spec Part 2 §12.5), a file of its own beside straightArmsProof.test.ts so that the two
// run side by side, each half the minutes:
//   - Every judged set under every replay that must hold: each rep counted by eye (a passer-by hides at most one), nothing said, none counted
//     as another of the three, a press, a pull or a row; and from a phone on the floor.
//   - Every other movement's video, as filmed, counted 0 under the three and told nothing, and each set its count by eye, with each person left
//     out of the numbers too.
import { describe, expect, it } from "vitest";
import { proofTable, readMovement, replayTables } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { isOther } from "../scripts/movementVideos.js";
import { fileOf, MINE, SETS, told, wrongly } from "./helpers/straightArms.js";

const NEAR = ["overhead-press", "lat-pulldown", "straight-arm-pulldown", "bent-over-row"].map(readMovement);
const HELD = REPLAYS.filter((r) => r.hold);
const FLOOR = REPLAYS.filter((r) => r.name === "on the floor");

describe.each(["halo", "pass-through", "reverse-fly"])("%s: every other movement's video", (name) => {
  const movement = readMovement(name);
  const table = proofTable(movement);

  it("counts 0 and is told nothing, with each person left out of the numbers too", () => {
    const others = table.rows.filter((r) => isOther(r.entry, movement.name));
    expect(others.length).toBeGreaterThan(350);
    expect(others.filter((r) => r.count !== 0 || (r.leftOut ?? 0) !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count])).toEqual([]);
    expect(table.worstOther).toBe(0);
  });

  it("its own count by eye with their person left out", () => {
    const mine = table.rows.filter((r) => r.entry.movement === movement.name && r.entry.reps !== null && r.entry.open === undefined);
    expect(mine.length).toBeGreaterThan(2);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
  });
});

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
