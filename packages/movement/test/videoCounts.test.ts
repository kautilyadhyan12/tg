// The tests' video counts, written by a command (ROADMAP 54j; scripts/videoCounts.ts). A quick test, outside the proof:
// a job that changes the video list and forgets `video-counts` fails here at once, on the laptop, naming the command.
import { describe, expect, it } from "vitest";
import { MOVEMENT_VIDEOS, type MovementVideo } from "../scripts/movementVideos.js";
import { COUNTS_COMMAND, COUNT_NAMES, countOf, countsText, readCounts, videoCounts } from "../scripts/videoCounts.js";

const asObject = (counts: ReadonlyMap<string, number>): Record<string, number> => Object.fromEntries(counts);

describe("the worst thing: a proof table that quietly lost or gained a video still passes", () => {
  it(`test/video-counts.json holds what the video list holds now (if not: ${COUNTS_COMMAND}, and read what it says changed)`, () => {
    expect(asObject(readCounts())).toEqual(asObject(videoCounts()));
  });

  it("a squat set taken out of the list changes the squat's counts, so every table pinned to them fails until the command is run", () => {
    const squat = MOVEMENT_VIDEOS.findIndex((e) => e.movement === "squat" && e.reps !== null && e.open === undefined && e.sets);
    expect(squat).toBeGreaterThanOrEqual(0);
    const fewer = videoCounts(MOVEMENT_VIDEOS.filter((_, i) => i !== squat));
    const changed = COUNT_NAMES.filter((n) => fewer.get(n) !== countOf(n));
    expect(changed).toEqual(expect.arrayContaining(["proof videos", "squat sets with a count by eye", "squat sets judged", "squat runs as filmed"]));
  });

  it("a video of a new movement added to the list changes the counts of everything the squat is tried on", () => {
    const added: MovementVideo = { file: "movement-points/new", movement: "calf-raise", person: "somebody new", view: "side", reps: 3, sets: false, seen: "a test" };
    const more = videoCounts([...MOVEMENT_VIDEOS, added]);
    expect(COUNT_NAMES.filter((n) => more.get(n) !== countOf(n))).toEqual(["proof videos", "other videos judged under the squat", "other videos the floor view tries"]);
  });
});

describe("the file is the command's own", () => {
  const text = countsText(videoCounts());

  it("read back, it gives every count it was written with", () => {
    expect(asObject(readCounts(text))).toEqual(asObject(videoCounts()));
  });

  it("refuses a file missing a count, naming one the list does not have, or with a count that is not a whole number, and says the command", () => {
    const rows = COUNT_NAMES.map((name) => ({ name, count: videoCounts().get(name) ?? 0 }));
    const without = JSON.stringify({ counts: rows.slice(1) });
    const unknown = JSON.stringify({ counts: [...rows, { name: "squats on the moon", count: 1 }] });
    const half = JSON.stringify({ counts: rows.map((r, i) => (i === 0 ? { ...r, count: 1.5 } : r)) });
    for (const bad of [without, unknown, half, "{}"]) expect(() => readCounts(bad)).toThrow(COUNTS_COMMAND);
  });
});
