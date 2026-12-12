// One movement under every replay that must hold (scripts/replays.ts): the checks the squat jump, the lunge and the squat
// jack share.
// Each has a proof file of its own (vitest.config.ts): one table takes about 8 minutes, and GitHub gives each a machine.
import { beforeAll, describe, expect, it } from "vitest";
import { holds, openRow, proofVideos, readMovement, replayTable, runMovement, type ReplayRow } from "../../scripts/movementCheck.js";
import { isOther } from "../../scripts/movementVideos.js";
import { REPLAYS } from "../../scripts/replays.js";

/** `videos`: how many of its own videos it has at least, each tried under every held replay. `open`: the rows of
 *  another movement's video written as known cases under this movement (`replayOpen`), "<replay>: <label>", in plain sight.
 *  `untried`, where given: its own videos are exactly `videos`, and these, "<replay>: <label>", are exactly the rows of them a
 *  replay leaves unchanged (`Replay.tried`), so no other row can stop being tried unseen. `told`: the rows of another
 *  movement's video written as told this movement's words (`told`, under it), "<replay>: <label>". `stillCounted`: each row
 *  written in `open` still counts, so that none stays written once it no longer does (the curl's, since its round one). */
/** `part`: its own videos and every other movement's ("all"), or one share of them in a file of its own ("own", "others"; 54s-ii: the
 *  thruster's whole table, read a second after each rep, ran past a test's 4 GB), or every other video in turn of the other
 *  movements' ("others 1 of 2", "others 2 of 2"; 54s-ii: the lunge's others ran past GitHub's 25 minutes). The numbers are set from
 *  every video either way. */
export type Part = "all" | "own" | "others" | "others 1 of 2" | "others 2 of 2";
export function underEveryHeldReplay(name: string, videos = 4, open: readonly string[] = [], untried?: readonly string[], told: readonly string[] = [], stillCounted = false, part: Part = "all"): void {
  const HELD = REPLAYS.filter((r) => r.hold);
  const VIDEOS = proofVideos();
  const others = VIDEOS.filter((v) => v.entry.movement !== name);
  const played =
    part === "all" ? VIDEOS : part === "own" ? VIDEOS.filter((v) => v.entry.movement === name) : part === "others" ? others : others.filter((_, i) => i % 2 === (part === "others 1 of 2" ? 0 : 1));
  const playsOwn = part === "all" || part === "own";
  const movement = readMovement(name);
  describe(`${movement.name}, under every held replay`, () => {
    // Worked out when this movement's tests run, so each can be run alone (`-t`): each table takes about 8 minutes.
    let all: ReplayRow[] = [];
    let rows: ReplayRow[] = [];
    beforeAll(() => {
      all = replayTable(movement, played, HELD);
      rows = all.filter((r) => r.tried);
    }, 1_200_000);

    it("every held replay is tried on its own videos and on the other movements'", () => {
      expect(new Set(rows.map((r) => r.replay.name))).toEqual(new Set(HELD.map((r) => r.name)));
      if (playsOwn) expect(rows.filter((r) => r.entry.movement === movement.name).length).toBeGreaterThanOrEqual(HELD.length * videos - (untried?.length ?? 0));
      if (part !== "own") expect(rows.some((r) => isOther(r.entry, movement.name))).toBe(true);
      if (untried !== undefined) {
        const own = all.filter((r) => r.entry.movement === movement.name);
        expect(own.length).toBe(HELD.length * videos);
        expect(own.filter((r) => !r.tried).map((r) => `${r.replay.name}: ${r.label}`)).toEqual(untried);
      }
    });

    it("its own videos hold, but the cases written on them", () => {
      const wrong = rows.filter((r) => r.entry.movement === movement.name && !holds(r) && !openRow(r)).map((r) => [r.replay.name, r.label, r.count, r.leftOut]);
      expect(wrong).toEqual([]);
    });

    it("every other movement counts 0 and is told nothing, but the rows written on its videos, which say nothing", () => {
      const others = rows.filter((r) => isOther(r.entry, movement.name));
      expect(others.filter((r) => r.count !== 0 && !openRow(r)).map((r) => [r.replay.name, r.label, r.count])).toEqual([]);
      expect(others.filter(openRow).map((r) => `${r.replay.name}: ${r.label}`)).toEqual(open);
      if (stillCounted) expect(others.filter((r) => openRow(r) && r.count === 0).map((r) => `${r.replay.name}: ${r.label}`)).toEqual([]);
      // But the dips written on their videos as told this movement's words (`told`, under it), "<replay>: <label>", each in plain sight.
      expect(others.filter((r) => r.entry.told === undefined).flatMap((r) => r.reps.filter((x) => x.reason !== null).map((x) => [r.replay.name, r.label, x.reason]))).toEqual([]);
      expect(others.filter((r) => r.entry.told !== undefined && r.reps.some((x) => x.reason !== null)).map((r) => `${r.replay.name}: ${r.label}`)).toEqual(told);
      // A row written as told is told only this movement's own words for a rep short of its line, never another line
      // (54h's review): "Keep your whole body in view." there would be a rep the camera could not see, not the dip written.
      // Or its own words for a rep lost from view (`unseen`, 54m-i: an arm rising like a curl as a man turns round, then out of
      // sight), only where what is written on the video names those words.
      const shorts = new Set(movement.rules.flatMap((r) => (r.role === "count" && r.short !== undefined ? [r.short] : [])));
      const unseen = new Set(movement.rules.flatMap((r) => (r.role === "count" && r.unseen !== undefined ? [r.unseen] : [])));
      const written = (told: string | undefined, reason: string): boolean => shorts.has(reason) || (unseen.has(reason) && told?.includes(reason) === true);
      expect(others.filter((r) => r.entry.told !== undefined).flatMap((r) => r.reps.flatMap((x) => (x.reason === null || written(r.entry.told, x.reason) ? [] : [[r.replay.name, r.label, x.reason]])))).toEqual([]);
    });

    it("where it counts every lunge, each is given the leg the pictures show in front", () => {
      const own = rows.filter((r) => r.entry.movement === movement.name && r.entry.sides !== undefined);
      const sided = own.filter((r) => r.count === r.entry.sides?.length);
      for (const r of sided) {
        expect([r.replay.name, r.label, r.reps.filter((x) => x.verdict === "counted").map((x) => x.side)]).toEqual([r.replay.name, r.label, r.entry.sides]);
      }
      // Where a replay counts fewer, every lunge it counts is given the leg the eye gave it, never only one of the video's
      // legs (round one, T2): in a video with one leg throughout, that leg; in one whose legs take turns, the leg of the filmed
      // lunge it overlaps in time, which needs a replay that keeps the video's own clock (a passer-by does; the reps done
      // faster or slower do not, and those must count every lunge of such a video).
      const tempo = new Set(["faster", "slower", "twice as slow"]);
      for (const r of own.filter((x) => x.count < (x.entry.sides?.length ?? 0))) {
        const sides = r.entry.sides ?? [];
        const counted = r.reps.filter((y) => y.verdict === "counted");
        if (new Set(sides).size === 1) {
          for (const x of counted) expect([r.replay.name, r.label, x.side]).toEqual([r.replay.name, r.label, sides[0]]);
          continue;
        }
        expect([r.replay.name, r.label, tempo.has(r.replay.name)]).toEqual([r.replay.name, r.label, false]);
        const v = VIDEOS.find((x) => x.video.label === r.label);
        if (v === undefined) throw new Error(`no video ${r.label}`);
        const filmed = runMovement(movement, v.video).reps.filter((x) => x.verdict === "counted");
        expect([r.label, filmed.length]).toEqual([r.label, sides.length]);
        for (const x of counted) {
          const k = filmed.findIndex((f) => Math.min(f.end, x.end) > Math.max(f.start, x.start));
          expect([r.replay.name, r.label, k >= 0, x.side]).toEqual([r.replay.name, r.label, true, sides[k]]);
        }
      }
    });
  });
}
