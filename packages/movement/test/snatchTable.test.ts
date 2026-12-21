// The kettlebell snatch's proof table (ROADMAP 54t-i): its numbers set again with each person left out: every set still counts by eye, and
// no other movement's video is counted as one, nor told anything, with every set of numbers. A file of its own: a table reads
// every kept video under every fold, and two in one file ran past a test's 4 GB.
import { describe, expect, it } from "vitest";
import { proofTable, proofVideos, readMovement } from "../scripts/movementCheck.js";
import { isOther } from "../scripts/movementVideos.js";

const VIDEOS = proofVideos();
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));

describe("the worst thing: with each person left out of the numbers, a proper snatch still counts by eye", () => {
  it("the kettlebell snatch, with each person left out of the numbers: every set still counts by eye", () => {
    const movement = readMovement("kettlebell-snatch");
    const table = proofTable(movement, VIDEOS);
    const mine = table.rows.filter((r) => r.entry.movement === movement.name && r.entry.reps !== null && r.entry.open === undefined);
    expect(mine.length).toBe(1);
    expect(mine.filter((r) => r.count !== r.entry.reps || (r.leftOut !== null && r.leftOut !== r.entry.reps)).map((r) => [r.label, r.count, r.leftOut])).toEqual([]);
    // The worst thing next (a video written as told this movement's words, never a count, aside): no other movement is counted as a snatch, nor told anything, with every set of numbers: the swings, the presses
    // and the thrusters among them.
    const others = table.rows.filter((r) => isOther(r.entry, movement.name) && r.entry.open === undefined);
    expect(others.filter((r) => r.count !== 0 || (told(r.reps).length > 0 && r.entry.told === undefined) || (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.count, r.leftOut, told(r.reps)])).toEqual([]);
    expect(table.worstOther).toBe(0);
  });
});
