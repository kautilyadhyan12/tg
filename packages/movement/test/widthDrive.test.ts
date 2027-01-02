// Two things the engine has since the machine chest fly and press (ROADMAP 54n-iii): a rep counted by how far apart two parts are, and
// the straighter of the two elbows, a body measure of its own. What each decides on a rep is drawn in machineChest.test.ts.
import { describe, expect, it } from "vitest";
import type { Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MovementMatcher } from "../src/index.js";
import { checkMovement } from "../src/movement/matcher.js";
import { proofVideos, readMovement } from "../scripts/movementCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { shaken } from "../scripts/replays.js";
import { phoneFrames } from "./helpers/shakenAndTurned.js";

const FLY = readMovement("machine-fly");
const SQUAT = readMovement("squat");
const drivenBy = (measure: string, over: Partial<Movement> = {}): Movement => ({ ...FLY, ...over, drive: { measure, toward: "lower" } });

describe("a drive on a width", () => {
  it.each(["hands apart", "feet apart", "knees apart"])("%s may drive a rep", (measure) => {
    expect(() => new MovementMatcher(drivenBy(measure))).not.toThrow();
  });

  it.each(["hips apart", "knees, left against right", "wrist heights, left against right"])("%s may not: only a turn of the body, or one side against the other, changes it", (measure) => {
    expect(() => {
      checkMovement(drivenBy(measure));
    }).toThrow(`the drive, ${measure}, is not a height, an angle or a width`);
  });

  it("its own stillness is bound in trunks, as a height's is in legs", () => {
    const still = (at: number): (() => void) => () => {
      checkMovement(drivenBy("hands apart", { still: { at, from: "This test." } }));
    };
    expect(still(0.5)).not.toThrow();
    expect(still(0.6)).toThrow("its stillness, 0.6, is more than 0.5 of a trunk");
    // The same length either way: 0.03 of a leg and 0.05 of a trunk about 0.6 of one.
    expect(MATCH_LIMITS.stillWidth * 0.6).toBeCloseTo(MATCH_LIMITS.still, 6);
    expect(SQUAT.still).toBeUndefined();
  });
});

describe("the straighter elbow", () => {
  const VIDEOS = proofVideos();
  const readOf = (label: string) => VIDEOS.filter((v) => v.video.label.startsWith(label)).flatMap((v) => runOf(v.video).measured).map((m) => {
    const get = (name: "left elbow" | "right elbow" | "both elbows" | "straighter elbow") => m.readings.get(name) ?? { flat: null, world: null, shown: null, off: null };
    return { t: m.t, left: get("left elbow"), right: get("right elbow"), both: get("both elbows"), straighter: get("straighter elbow") };
  });
  const read = readOf("chest_press_machine_3");

  it("on a real press: the straighter of the elbows the picture gives, that elbow's own reading; where it gives neither, both in 3D", () => {
    const pictured = read.filter((r) => r.left.flat !== null || r.right.flat !== null);
    // Kd's second press loses both elbows on the picture as his far arm hides, resting with the handles at his chest.
    const neither = readOf("chest_press_machine_2").filter((r) => r.left.flat === null && r.right.flat === null && r.both.world !== null);
    expect([pictured.length > 200, neither.length > 0]).toEqual([true, true]);
    const given = pictured.filter((r) => r.straighter.flat !== null);
    for (const r of given) {
      const best = Math.max(r.left.flat ?? 0, r.right.flat ?? 0);
      expect(r.straighter).toEqual(r.left.flat === best ? r.left : r.right);
    }
    // Not given only while an arm is unread on the picture (`straighterNow`), and never for as long as a rep is waited for.
    const held = pictured.filter((r) => r.straighter.flat === null);
    expect(held.filter((r) => r.straighter.world !== null || (r.left.flat !== null && r.right.flat !== null))).toEqual([]);
    expect(held.length).toBeGreaterThan(0);
    let since: number | null = null;
    const breaks = pictured.map((r) => {
      since = r.straighter.flat === null ? (since ?? r.t) : null;
      return since === null ? 0 : r.t - since;
    });
    expect(Math.max(...breaks)).toBeLessThan(MATCH_LIMITS.lost - 100);
    for (const r of neither) expect(r.straighter).toEqual(r.both);
  });

  it("holds steady where the near arm, pointing at the lens, throws the middle of the two", () => {
    const throws = read.filter((r) => r.left.flat !== null && r.right.flat !== null && Math.abs(r.left.flat - r.right.flat) > 40);
    expect(throws.length).toBeGreaterThan(0);
    for (const r of throws) expect((r.straighter.flat ?? 0) - (r.both.flat ?? 0)).toBeGreaterThan(20);
  });

  // Round one, H1: the far arm, still straight, unread for a moment on the way back, and the near one read instead: 162, then 105, then 145.
  it("never falls as no arm bends, from one picture to the next, where the straighter arm is lost for a moment: a press filmed, as the phone read it, and shaken", () => {
    const videos = VIDEOS.filter((v) => /^chest_press_machine_[123]/.test(v.video.label));
    expect(videos.length).toBe(3);
    const falls = videos.flatMap((v) => {
      const phone = phoneFrames(v.entry) ?? [];
      return [v.video.frames, phone, ...[1, 2, 3, 4, 5, 6].map((seed) => shaken(0.01)(phone, seed))].map((frames) => {
        const given = runOf({ ...v.video, frames: [...frames] }).measured.flatMap((m) => {
          const at = m.readings.get("straighter elbow")?.flat ?? null;
          return at === null ? [] : [{ t: m.t, at }];
        });
        return Math.max(...given.map((g, k) => (k > 0 && g.t - (given[k - 1]?.t ?? 0) <= 100 ? (given[k - 1]?.at ?? 0) - g.at : 0)));
      });
    });
    expect(falls.length).toBe(24);
    expect(falls.filter((fall) => fall > 25)).toEqual([]);
  });
});
