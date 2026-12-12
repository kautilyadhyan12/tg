// The replay tables, video by video (ROADMAP 54x; spec Part 2 §12.5 "As built, each replayed video read once"). Reading a
// replayed video's body is 95 in 100 of a row's time and is the same whatever the movement, so each proof file here plays
// one group of videos under every replay and counts every movement on that one reading (scripts/movementCheck.ts
// `replayTables`), where each movement's own file read every video again for itself: the same rows, the same checks.
// Measured 2026-12-12 on 1,008 rows: 231 s the old way, 20 s this way, no row different.
//
// helpers/videoGroups.ts says which videos each file plays; replayProofParts.test.ts holds the groups, their files and the
// lists written for whole tables.
import { describe, expect, it } from "vitest";
import { LEAD_IN, openRow, proofList, readExercise, readMovement, replayTables, runMovement, type ProofVideo, type ReplayRow, type TableOf } from "../../scripts/movementCheck.js";
import { saidOf, speaking } from "../../scripts/coachCheck.js";
import { forMovement } from "../../scripts/movementVideos.js";
import { REPLAYS } from "../../scripts/replays.js";
import { floorWorkChecks } from "./floorWorkReplays.js";
import { FLOOR_CASES, HELD_CASES } from "./heldReplayCases.js";
import { heldReplayChecks, playedOf, type Played } from "./kindsReplays.js";
import { GROUPS, groupOf } from "./videoGroups.js";

const HELD = REPLAYS.filter((r) => r.hold);
const judgedUnder = (v: ProofVideo, movement: string): boolean => {
  const entry = forMovement(v.entry, movement);
  return entry.reps !== null && entry.open === undefined;
};

/** The worst thing (ROADMAP 52a-ii-a): a rep nobody did, counted because the world changed how the camera saw them, goes
 *  to a person's records and the boards. Every other movement Kd's folders hold, under each replay that must hold, counts 0
 *  and is given no word. The squat's camera file rides along, so a rep refused for its chest would be told "Keep your chest
 *  up." here, and every other movement's rows prove it never is (ROADMAP 52b-ii-b). */
function squatOthersChecks(rows: readonly ReplayRow[], played: Played): void {
  /** The squat's camera file with every mistake it checks spoken (53b-i): the coach's worst case. */
  const LOUD = speaking(readExercise("squat"), readMovement("squat"));
  const others = played.videos.filter((v) => v.entry.movement !== "squat" && judgedUnder(v, "squat"));
  describe("the worst thing: no other movement is counted as a squat however the world changes it", () => {
    it("tries every other movement under each replay that must hold, the paces too", () => {
      expect(HELD.map((r) => r.name)).toEqual(["nearer", "farther", "tilted left", "tilted right", "15 a second", "8 a second", "uneven", "shaky", "chip's gap", "passer-by", "passer-by at the bottom", "faster", "slower", "twice as slow"]);
      expect(rows.length).toBe(others.length * HELD.length);
    });

    it("the passer-by acts on every other movement too: in each video it hides points it saw", () => {
      for (const replay of HELD.filter((r) => r.name.startsWith("passer-by"))) {
        for (const v of others) {
          const out = replay.edit(v.video.frames, 1, []);
          const hid = out.some((f, i) => (f.people[0]?.points ?? []).some((q, k) => q[3] < 0.5 && (v.video.frames[i]?.people[0]?.points[k]?.[3] ?? 0) >= 0.5));
          expect([replay.name, v.video.label, hid]).toEqual([replay.name, v.video.label, true]);
        }
      }
    });

    const judged = rows.filter((r) => r.tried && !openRow(r)).map((r) => [`${r.replay.name}: ${r.label}`, r] as const);
    if (judged.length > 0) {
      it.each(judged)("%s counts 0, is never told to go lower or to keep the chest up, and says only what the camera could not see", (_name, r) => {
        expect(r.count).toBe(0);
        // The worst thing of 52b-ii-b: another movement's dip told "Keep your chest up." (the squat's camera file rides along).
        expect(r.reps.filter((x) => x.verdict === "refused").map((x) => x.reason)).toEqual([]);
        // The push presses' dips, a quarter squat to the camera, may be told to go lower as a quarter squat is (their videos say
        // so), never anything else; a replay that hides or thins a dip may leave it told nothing (54k-ii's barbell push press at 8
        // pictures a second and under a passer-by at the bottom).
        if (r.entry.told === undefined) expect(r.reps.filter((x) => x.verdict === "short").length).toBe(0);
        else expect(r.reps.filter((x) => x.verdict === "short" && x.reason !== "Go lower to count.").map((x) => x.reason)).toEqual([]);
        // Round one: a dip the camera could not judge says what it could not see; whatever else another movement does says
        // nothing (13 dips of 6 videos under all the held replays speak so, none as filmed: movementMatcher.test.ts).
        const spoken = r.reps.filter((x) => x.reason !== null && !(r.entry.told !== undefined && x.verdict === "short"));
        expect(spoken.map((x) => [x.verdict, x.reason])).toEqual(spoken.map(() => ["unseen", "Keep your whole body in view."]));
        // 53b-i: the coach says no more than the screen does, never a correction, praise or the count, every mistake spoken.
        const said = saidOf(r.reps, LOUD);
        expect(said.filter((s) => s.kind !== "reason").map((s) => s.words)).toEqual([]);
        expect(said.filter((s) => s.words !== "Keep your whole body in view." && !(r.entry.told !== undefined && s.words === "Go lower to count.")).map((s) => s.words)).toEqual([]);
      });
    }

    it("the rows open today are listed here, each with the job that closes it, and say nothing", () => {
      const open = rows.filter(openRow);
      // 54l's review (H1): a sumo deadlift filmed facing the phone, its hips low, moves as a sumo squat holding a weight between the legs
      // does, and with pictures dropped unevenly the squat counts its first pull; written on the video until such a squat is filmed (54).
      // None other since 54b: Kd's second squat jack, done 1.5 or 2 times as slowly, was counted two and one squats until the
      // squat's "feet stay in line" read its feet jumping out. His sit-and-stand on a chair (usual_v08), open under every
      // replay since 52d-i, is out of this table: onePerson.test.ts.
      expect(open.map((r) => `${r.replay.name}: ${r.label}`)).toEqual(playedOf(["uneven: deadlift_sumo_3 1-8.1 s"], played));
      for (const r of open) expect(r.count).toBeLessThanOrEqual(1);
      for (const r of open) expect(r.reps.filter((x) => x.verdict === "short" || x.verdict === "refused").length).toBe(0);
    });
  });
}

/** The weight-plate lunge's camera file (ROADMAP 54c) under every other movement Kd's folders hold, as filmed and under
 *  every replay, held or shown: never told "Keep your chest up.". */
function plateLungeChecks(rows: readonly ReplayRow[], played: Played): void {
  const LUNGE = readMovement("lunge");
  const LUNGE_FILE = readExercise("weight_plate_forward_lunge", LUNGE);
  describe("the lunge's lean: never marked on a proper lunge, marked past its line", () => {
    it("every other movement under the lunge, as filmed and under every replay, held or shown: never told to keep the chest up", () => {
      const others = played.videos.filter((v) => forMovement(v.entry, "lunge").movement !== "lunge");
      const asFilmed = others.flatMap((v) => runMovement(LUNGE, v.video, LUNGE_FILE).reps.filter((r) => r.verdict === "refused").map((r) => `${v.video.label} ${String(r.start - LEAD_IN)}`));
      expect(asFilmed).toEqual([]);
      expect(rows.length).toBe(others.filter((v) => judgedUnder(v, "lunge")).length * REPLAYS.length);
      expect(rows.flatMap((r) => r.reps.filter((x) => x.verdict === "refused").map((x) => `${r.replay.name}: ${r.label} ${((x.start - LEAD_IN) / 1000).toFixed(2)} s`))).toEqual([]);
    });
  });
}

/** One proof file: the group's videos under every replay, every movement counted on one reading of each. */
export function replayProofOn(group: string): void {
  if (!GROUPS.includes(group)) throw new Error(`"${group}" is no group of videos (helpers/replayProofs.ts)`);
  // The run's one read of the proof list (0.9 GB): the numbers are set from the same one.
  const videos = proofList().filter((v) => groupOf(v.entry) === group);
  const played: Played = { videos, labels: new Set(videos.map((v) => v.video.label)) };
  const SQUAT = readMovement("squat");
  const LUNGE = readMovement("lunge");
  const kinds = HELD_CASES.map((c) => ({ c, movement: readMovement(c.name) }));
  const floor = FLOOR_CASES.map((name) => readMovement(name));
  const tables: readonly TableOf[] = [
    ...kinds.map(({ movement }): TableOf => ({ movement, replays: HELD })),
    ...floor.map((movement): TableOf => ({ movement, replays: HELD })),
    { movement: SQUAT, exercise: readExercise("squat", SQUAT), replays: HELD, on: (v) => v.entry.movement !== "squat" },
    { movement: LUNGE, exercise: readExercise("weight_plate_forward_lunge", LUNGE), on: (v) => forMovement(v.entry, "lunge").movement !== "lunge" },
  ];
  // Worked out as the file is read, as the squat's rows always were: a row is a test of its own below.
  const rows = replayTables(tables, videos, REPLAYS);
  const rowsOf = (k: number): readonly ReplayRow[] => rows[k] ?? [];

  describe(`the ${group} videos, each replay read once for every movement`, () => {
    it("holds videos, and every movement's table has a row for each of them it judges under each of its replays", () => {
      expect(videos.length).toBeGreaterThan(0);
      tables.forEach((t, k) => {
        const judged = videos.filter((v) => (t.on === undefined || t.on(v)) && judgedUnder(v, t.movement.name));
        const replays = t.replays ?? REPLAYS;
        expect([t.movement.name, rowsOf(k).map((r) => `${r.replay.name}: ${r.label}`)]).toEqual([t.movement.name, replays.flatMap((r) => judged.map((v) => `${r.name}: ${v.video.label}`))]);
      });
    });
  });
  kinds.forEach(({ c, movement }, k) => {
    heldReplayChecks(c, movement, rowsOf(k), played);
  });
  floor.forEach((movement, k) => {
    floorWorkChecks(movement, rowsOf(kinds.length + k), played);
  });
  squatOthersChecks(rowsOf(kinds.length + floor.length), played);
  plateLungeChecks(rowsOf(kinds.length + floor.length + 1), played);
}
