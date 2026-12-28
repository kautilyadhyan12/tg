// The burpee's proof (ROADMAP 54u; spec Part 2 §12.5), a few minutes on the laptop, so it runs with the other proof files
// (vitest.config.ts `PROOF_FILES`).
//   - Where the phone stands: Bar-Facing Burpee4, side on from the end of the bar, the video its clip is made from. Under every replay
//     that must hold and from a phone on the floor: every rep counted by eye, nothing marked, nothing said.
//   - Every set from a phone on the floor, at each lean a real one stood at.
//   - Every set, on the laptop's reading and the phone's own, with every point shaken twenty times over and with the phone up to 24
//     degrees further round the person either way.
//   - Every burpee video as the phone's own pose model read it (test/phone-points): counted, marked and said as the laptop's reading is.
import { describe, expect, it } from "vitest";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { FLOOR_LENS, REPLAYS, onTheFloor, shaken } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { asWritten, phoneTable } from "../scripts/phoneCounts.js";
import { MOVEMENT_VIDEOS, forMovement, labelOf } from "../scripts/movementVideos.js";
import { phoneFrames, turnedBy } from "./helpers/shakenAndTurned.js";

const BURPEE = readMovement("burpee");
const FILE = readExercise("bar_facing_burpee", BURPEE);
const SETS = proofVideos(MOVEMENT_VIDEOS.filter((e) => e.movement === "burpee")).map((v) => [v.video.label, v] as const);
type Run = ReturnType<typeof runMovement>;
const told = (reps: Run["reps"]): string[] => [...saidOf(reps, speaking(FILE, BURPEE)).map((s) => s.words), ...reps.flatMap((r) => (r.reason === null ? [] : [r.reason]))];

describe("where the phone stands: exact under every replay and from the floor", () => {
  it("burpee_bar_facing_4: 2 burpees counted, nothing said", () => {
    const v = SETS.find(([label]) => label.startsWith("burpee_bar_facing_4"))?.[1];
    if (v === undefined) throw new Error("no burpee_bar_facing_4");
    const filmed = runMovement(BURPEE, v.video, FILE);
    expect([v.entry.reps, filmed.count, told(filmed.reps)]).toEqual([2, 2, []]);
    const rows = replayTable(BURPEE, [v], REPLAYS.filter((r) => r.hold || r.name === "on the floor"), FILE);
    expect(rows.length).toBe(15);
    expect(rows.filter((r) => r.count !== 2 || told(r.reps).length > 0).map((r) => `${r.replay.name} ${String(r.count)}: ${told(r.reps).join(" / ")}`)).toEqual([]);
  });
});

describe("every set from a phone on the floor, at each lean a real one stood at: every rep by eye", () => {
  it.each(SETS)("%s", (_label, v) => {
    const rows = [6.4, 12.6, 14, 14.5].map((lean) => [lean, runMovement(BURPEE, { ...v.video, frames: onTheFloor(FLOOR_LENS, lean)(v.video.frames) }, FILE)] as const);
    expect(rows.filter(([, run]) => run.count !== v.entry.reps || told(run.reps).length > 0).map(([lean, run]) => [lean, run.count, told(run.reps)])).toEqual([]);
  });
});

describe("one burpee is one, and none is lost: shaken, and the phone further round, on both readings", () => {
  const TURNS = [...Array.from({ length: 25 }, (_, k) => 2 * k - 24), -7, -5, -3, 3, 5, 7].filter((d) => d !== 0);
  const readings = (v: (typeof SETS)[number][1]) => {
    const phone = phoneFrames(v.entry);
    if (phone === null) throw new Error(`the phone has not read ${v.video.label}`);
    return [["laptop", v.video.frames], ["phone", phone]] as const;
  };

  it.each(SETS)("%s, every point shaken 1 cm afresh, twenty draws of each reading: its count by eye", (_label, v) => {
    const off = readings(v).flatMap(([by, frames]) => Array.from({ length: 20 }, (_, k) => [by, k + 1, runMovement(BURPEE, { ...v.video, frames: shaken(0.01)(frames, k + 1) }).count] as const));
    expect(off.filter(([, , n]) => n !== v.entry.reps)).toEqual([]);
  });

  it.each(SETS)("%s, the phone to 24 degrees further round either way: its count by eye", (_label, v) => {
    const off = readings(v).flatMap(([by, frames]) => TURNS.map((d) => [by, d, runMovement(BURPEE, { ...v.video, frames: turnedBy(frames, d) }).count] as const));
    expect(off.filter(([, , n]) => n !== v.entry.reps)).toEqual([]);
  });
});

describe("every burpee video, as the phone's own pose model read it", () => {
  it("the phone counts, marks and says what the laptop does", () => {
    const entries = MOVEMENT_VIDEOS.filter((e) => e.movement === "burpee").map((e) => forMovement(e, "burpee"));
    const rows = phoneTable(BURPEE, entries, undefined, FILE);
    expect(rows.map((r) => r.label)).toEqual(entries.map((e) => labelOf(e, e.file.split("/").pop() ?? "")));
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.why])).toEqual([]);
  });
});
