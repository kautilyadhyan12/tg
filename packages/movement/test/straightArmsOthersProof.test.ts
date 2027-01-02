// The straight arms' proof, its tables (ROADMAP 54p; spec Part 2 §12.5): every other movement's video, as filmed, counted 0 under the three and
// told nothing, and each set its count by eye, with each person left out of the numbers too. A file of its own beside
// straightArmsProof.test.ts: the three tables are minutes long, and the two files run side by side.
import { describe, expect, it } from "vitest";
import { proofTable, readMovement } from "../scripts/movementCheck.js";
import { isOther } from "../scripts/movementVideos.js";

const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));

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
