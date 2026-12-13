// One movement under every replay that must hold (scripts/replays.ts): the checks every movement that counts reps shares
// (helpers/heldReplayCases.ts names each movement and what is written on its rows). Since 54x the rows are worked out for
// every movement together, on one group of videos a proof file (helpers/replayProofs.ts), so each check here is made on
// that group's rows: a list written for the whole table is held to the rows of it this group plays.
import { describe, expect, it } from "vitest";
import type { Movement } from "@app/shared/movement";
import { holds, openRow, runMovement, type ProofVideo, type ReplayRow } from "../../scripts/movementCheck.js";
import { isOther } from "../../scripts/movementVideos.js";
import { REPLAYS } from "../../scripts/replays.js";
import type { HeldCase } from "./heldReplayCases.js";

/** The videos one proof file plays, every movement on each. */
export interface Played {
  readonly videos: readonly ProofVideo[];
  readonly labels: ReadonlySet<string>;
}

/** The rows "<replay>: <label>" of a list written for the whole table that this group plays, in the list's own order. */
export const playedOf = (list: readonly string[], played: Played): string[] => list.filter((row) => played.labels.has(row.slice(row.indexOf(": ") + 2)));

/** `all`: the movement's rows on the group's videos, every replay's, tried or not. */
export function heldReplayChecks(c: HeldCase, movement: Movement, all: readonly ReplayRow[], played: Played): void {
  const HELD = REPLAYS.filter((r) => r.hold);
  const rows = all.filter((r) => r.tried);
  // All of a movement's own videos lie in one group (helpers/videoGroups.ts): that group's file holds them.
  const playsOwn = played.videos.some((v) => v.entry.movement === movement.name);
  const open = c.open ?? [];
  const told = c.told ?? [];
  describe(`${movement.name}, under every held replay`, () => {
    it("every held replay is tried on its own videos and on the other movements'", () => {
      expect(new Set(rows.map((r) => r.replay.name))).toEqual(new Set(HELD.map((r) => r.name)));
      if (playsOwn) expect(rows.filter((r) => r.entry.movement === movement.name).length).toBeGreaterThanOrEqual(HELD.length * c.videos - (c.untried?.length ?? 0));
      expect(rows.some((r) => isOther(r.entry, movement.name))).toBe(played.videos.some((v) => v.entry.movement !== movement.name));
      if (playsOwn && c.untried !== undefined) {
        const own = all.filter((r) => r.entry.movement === movement.name);
        expect(own.length).toBe(HELD.length * c.videos);
        expect(own.filter((r) => !r.tried).map((r) => `${r.replay.name}: ${r.label}`)).toEqual(c.untried);
      }
    });

    it("its own videos hold, but the cases written on them", () => {
      const wrong = rows.filter((r) => r.entry.movement === movement.name && !holds(r) && !openRow(r)).map((r) => [r.replay.name, r.label, r.count, r.leftOut]);
      expect(wrong).toEqual([]);
    });

    it("every other movement counts 0 and is told nothing, but the rows written on its videos, which say nothing", () => {
      const others = rows.filter((r) => isOther(r.entry, movement.name));
      expect(others.filter((r) => r.count !== 0 && !openRow(r)).map((r) => [r.replay.name, r.label, r.count])).toEqual([]);
      expect(others.filter(openRow).map((r) => `${r.replay.name}: ${r.label}`)).toEqual(playedOf(open, played));
      if (c.stillCounted === true) expect(others.filter((r) => openRow(r) && r.count === 0).map((r) => `${r.replay.name}: ${r.label}`)).toEqual([]);
      // But the dips written on their videos as told this movement's words (`told`, under it), "<replay>: <label>", each in plain sight.
      expect(others.filter((r) => r.entry.told === undefined).flatMap((r) => r.reps.filter((x) => x.reason !== null).map((x) => [r.replay.name, r.label, x.reason]))).toEqual([]);
      expect(others.filter((r) => r.entry.told !== undefined && r.reps.some((x) => x.reason !== null)).map((r) => `${r.replay.name}: ${r.label}`)).toEqual(playedOf(told, played));
      // A row written as told is told only this movement's own words for a rep short of its line, never another line
      // (54h's review): "Keep your whole body in view." there would be a rep the camera could not see, not the dip written.
      // Or its own words for a rep lost from view (`unseen`, 54m-i: an arm rising like a curl as a man turns round, then out of
      // sight), only where what is written on the video names those words.
      const shorts = new Set(movement.rules.flatMap((r) => (r.role === "count" && r.short !== undefined ? [r.short] : [])));
      const unseen = new Set(movement.rules.flatMap((r) => (r.role === "count" && r.unseen !== undefined ? [r.unseen] : [])));
      const written = (words: string | undefined, reason: string): boolean => shorts.has(reason) || (unseen.has(reason) && words?.includes(reason) === true);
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
        const v = played.videos.find((x) => x.video.label === r.label);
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
