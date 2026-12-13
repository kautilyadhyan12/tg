// The replay tables are worked out one group of videos a proof file (ROADMAP 54x; helpers/replayProofs.ts), so what each
// movement's own table held in one place is held here for the groups together: no video in no group, no group without its
// file, no movement without its table, no row written for a whole table that no file would check, and as many other
// movements' videos under each table as its own file asked for.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MOVEMENTS, proofVideos } from "../scripts/movementCheck.js";
import { forMovement } from "../scripts/movementVideos.js";
import { REPLAYS } from "../scripts/replays.js";
import { PROOF_FILES } from "../vitest.config.js";
import { FLOOR_CASES, HELD_CASES, SQUAT_OTHERS_OPEN } from "./helpers/heldReplayCases.js";
import { GROUPS, VIDEO_GROUPS, groupOf } from "./helpers/videoGroups.js";

const VIDEOS = proofVideos();
const HELD = REPLAYS.filter((r) => r.hold).map((r) => r.name);
const judgedUnder = (movement: string) =>
  VIDEOS.filter((v) => {
    const entry = forMovement(v.entry, movement);
    return entry.reps !== null && entry.open === undefined;
  });
const fileOf = (group: string): string => `test/replaysOn${group.split("-").map((w) => `${w.charAt(0).toUpperCase()}${w.slice(1)}`).join("")}.test.ts`;

describe("the worst thing: a video, a movement or a written row that no proof file plays", () => {
  it("every video is in one group, every group holds videos, and each has its proof file, which plays that group and no other", () => {
    expect(new Set(VIDEOS.map((v) => groupOf(v.entry)))).toEqual(new Set(GROUPS));
    for (const group of GROUPS) {
      expect(PROOF_FILES).toContain(fileOf(group));
      expect([group, readFileSync(join(import.meta.dirname, "..", fileOf(group)), "utf8").match(/replayProofOn\("([^"]*)"\)/g)]).toEqual([group, [`replayProofOn("${group}")`]]);
    }
    expect(PROOF_FILES.filter((f) => f.startsWith("test/replaysOn")).sort()).toEqual(GROUPS.map(fileOf).sort());
  });

  it("a movement's own videos lie in one group, and no movement is named for two", () => {
    const named = Object.values(VIDEO_GROUPS).flat();
    expect(new Set(named).size).toBe(named.length);
    for (const movement of new Set(VIDEOS.flatMap((v) => (v.entry.movement === null ? [] : [v.entry.movement])))) {
      expect([movement, new Set(VIDEOS.filter((v) => v.entry.movement === movement).map((v) => groupOf(v.entry))).size]).toEqual([movement, 1]);
    }
  });

  it("every video has a label of its own: a written row names one video", () => {
    const labels = VIDEOS.map((v) => v.video.label);
    expect(labels.filter((l, k) => labels.indexOf(l) !== k)).toEqual([]);
  });

  it("every movement that counts reps has its table: the squat's, floor work's, or a case of its own", () => {
    const counting = readdirSync(MOVEMENTS)
      .filter((f) => f.endsWith(".json"))
      .flatMap((f) => {
        const json: unknown = JSON.parse(readFileSync(join(MOVEMENTS, f), "utf8"));
        const kind = typeof json === "object" && json !== null && "counting" in json ? json.counting : undefined;
        return kind === "hold" || kind === "timed only" ? [] : [f.replace(".json", "")];
      });
    expect(counting.length).toBeGreaterThanOrEqual(18);
    expect([...HELD_CASES.map((c) => c.name), ...FLOOR_CASES, "squat"].sort()).toEqual(counting.sort());
  });

  it.each(HELD_CASES.map((c) => [c.name, c] as const))("%s: every row written for its table names a replay that must hold and a video it judges, its own or another's as written", (_name, c) => {
    const judged = judgedUnder(c.name);
    const own = new Set(judged.filter((v) => v.entry.movement === c.name).map((v) => v.video.label));
    const others = new Set(judged.filter((v) => v.entry.movement !== c.name).map((v) => v.video.label));
    const check = (list: readonly string[], among: ReadonlySet<string>): void => {
      expect(new Set(list).size).toBe(list.length);
      for (const row of list) {
        const at = row.indexOf(": ");
        expect([row, HELD.includes(row.slice(0, at)), among.has(row.slice(at + 2))]).toEqual([row, true, true]);
      }
    };
    check(c.open ?? [], others);
    check(c.told ?? [], others);
    check(c.untried ?? [], own);
    // What its own file asked of the whole table: its own videos, and other movements' under it.
    expect(own.size).toBeGreaterThanOrEqual(c.videos);
    if (c.untried !== undefined) expect(own.size).toBe(c.videos);
    expect(others.size).toBeGreaterThan(0);
  });

  it("every row written on another movement's video under the squat names a replay that must hold and a video the squat judges", () => {
    const others = new Set(judgedUnder("squat").filter((v) => v.entry.movement !== "squat").map((v) => v.video.label));
    expect(new Set(SQUAT_OTHERS_OPEN).size).toBe(SQUAT_OTHERS_OPEN.length);
    for (const row of SQUAT_OTHERS_OPEN) {
      const at = row.indexOf(": ");
      expect([row, HELD.includes(row.slice(0, at)), others.has(row.slice(at + 2))]).toEqual([row, true, true]);
    }
  });

  it("as many other movements' videos under the squat, floor work and the weight-plate lunge as their own files asked for", () => {
    expect(judgedUnder("squat").filter((v) => v.entry.movement !== "squat").length).toBeGreaterThanOrEqual(30);
    for (const name of FLOOR_CASES) {
      expect(judgedUnder(name).filter((v) => v.entry.movement === name).length).toBeGreaterThanOrEqual(2);
      expect(judgedUnder(name).filter((v) => v.entry.movement !== name).length).toBeGreaterThanOrEqual(100);
    }
    expect(VIDEOS.filter((v) => forMovement(v.entry, "lunge").movement !== "lunge").length).toBeGreaterThan(100);
  });
});
