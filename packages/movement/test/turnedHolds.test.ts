import { readFileSync } from "node:fs";
import { join } from "node:path";
import { KP, type SeenPerson, type SeenPoint } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { readKept } from "../scripts/bodyCheck.js";
import { VIDEOS_OF, exercisesOf } from "../scripts/bodyShape.js";
import { proofVideos } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { inPicture, turnedHolds, type BodyNeeded } from "../src/index.js";

// Whether a phone turned on its side would hold somebody an upright one cuts off (ROADMAP 53q-ii).
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: tell them to turn the phone where that hides more of them. That comes first: on real
// people's sets, seen through the picture of a phone at many distances and heights, wherever the rule says turned, the turned phone's own
// picture, drawn afresh here, holds every part the exercise needs, and the upright one does not.

/** A phone's picture laid on a video's: its middle and its size, in the video's heights. */
interface Phone {
  readonly x: number;
  readonly y: number;
  readonly wide: number;
  readonly tall: number;
}
/** The person as that phone's picture has them, `aspect` the video's own. */
const through = (p: SeenPerson, aspect: number, phone: Phone): SeenPerson => ({
  ...p,
  points: p.points.map(([x, y, ...rest]): SeenPoint => [(x * aspect - phone.x) / phone.wide + 0.5, (y - phone.y) / phone.tall + 0.5, ...rest]),
});
/** The same phone where it stands, turned on its side. */
const turned = (phone: Phone): Phone => ({ ...phone, wide: phone.tall, tall: phone.wide });

const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => v.movement !== null && (v.reps ?? 0) > 0 && exercisesOf(v.file).length > 0));

describe("the worst thing: nobody is told to turn a phone that would then hold less of them", () => {
  it("every exercise's real sets, from near and far, high and low and to each side: where it says turned, the turned picture holds them all", () => {
    let said = 0;
    const wrong: string[] = [];
    for (const v of VIDEOS) {
      const frames = v.video.frames.filter((_, i) => i % 15 === 0);
      for (const f of frames) {
        const p = f.people[0];
        if (p === undefined) continue;
        const main = [KP.left_shoulder, KP.right_shoulder, KP.left_hip, KP.right_hip, KP.left_ankle, KP.right_ankle].flatMap((i) => (p.points[i] === undefined ? [] : [p.points[i]]));
        const mid = { x: (main.reduce((n, q) => n + q[0], 0) / main.length) * f.aspect, y: main.reduce((n, q) => n + q[1], 0) / main.length };
        for (const tall of [0.3, 0.5, 0.7, 1, 1.4])
          for (const up of [-0.3, -0.15, 0, 0.15, 0.3])
            for (const aside of [-0.3, 0, 0.3]) {
              const phone: Phone = { x: mid.x + aside * tall, y: mid.y + up * tall, wide: tall * 0.75, tall };
              for (const needs of ["whole", "upper"] as const satisfies readonly BodyNeeded[]) {
                const seen = through(p, f.aspect, phone);
                if (!turnedHolds(seen, needs, 0.75)) continue;
                said += 1;
                const side = through(p, f.aspect, turned(phone));
                // A part the model is not sure is there at all is its guess in either picture: only where it lies is asked of it.
                const there: SeenPerson = { ...side, points: side.points.map(([x, y, z, v1]): SeenPoint => [x, y, z, v1, 1]) };
                if (inPicture(seen, needs) || !inPicture(there, needs)) wrong.push(`${v.video.label} ${String(f.t)} ${needs}`);
              }
            }
      }
    }
    expect(wrong).toEqual([]);
    // It is said often enough here for the sweep to mean something.
    expect(said).toBeGreaterThan(2000);
  }, 60_000);

  const cut = (name: string) => readKept(new Uint8Array(readFileSync(join(import.meta.dirname, `cut-points/${name}.bodypoints`)))).frames.flatMap((f) => f.people.slice(0, 1).map((p) => ({ p, aspect: f.aspect })));

  it("her feet under the picture, as the phone's model really reads it: never, whatever the picture's shape", () => {
    const frames = cut("cut_thrust_below");
    expect(frames).toHaveLength(180);
    expect(frames.filter(({ p }) => inPicture(p, "whole"))).toHaveLength(0);
    for (const { p, aspect } of frames) expect([turnedHolds(p, "whole", aspect), turnedHolds(p, "whole", 0.75)]).toEqual([false, false]);
  });

  it("his shoulders past the side of an upright phone's, as the model really reads it: in nine of ten pictures that lack them, the rest leaving no room to move", () => {
    const lacking = cut("cut_floor_near").filter(({ p }) => !inPicture(p, "upper"));
    expect(lacking.length).toBeGreaterThan(90);
    expect(lacking.filter(({ p, aspect }) => turnedHolds(p, "upper", aspect)).length).toBeGreaterThan(lacking.length * 0.9);
  });

  it("a burpee cut off at the side: never in a picture that has all of him, nor where his feet lie further out than a turned phone's reaches", () => {
    const frames = cut("cut_burpee_near");
    const feet = (p: SeenPerson): number => Math.min(...[KP.left_ankle, KP.right_ankle].map((i) => Math.abs((p.points[i]?.[0] ?? 0) - 0.5) * 0.75));
    const told = frames.filter(({ p, aspect }) => turnedHolds(p, "whole", aspect));
    expect(told.length).toBeGreaterThan(20);
    expect(told.filter(({ p }) => inPicture(p, "whole") || feet(p) > 0.5)).toEqual([]);
    expect(frames.filter(({ p }) => feet(p) > 0.5).length).toBeGreaterThan(20);
  });
});

describe("the rule, part by part", () => {
  /** A body lying across the picture, its feet at `x`, all of it at height `y`. */
  const lying = (from: number, to: number, y: number, present = 0.99): SeenPerson => ({
    points: Array.from({ length: 33 }, (_, i): SeenPoint => {
      const share = i <= 10 ? 0 : i <= 16 ? 0.15 : i <= 24 ? 0.45 : i <= 26 ? 0.7 : 1;
      return [from + (to - from) * share, y, 0, 0.99, present];
    }),
    world: null,
  });
  it.each([
    ["all of them in the picture", lying(0.1, 0.9, 0.5), 0.75, false],
    ["both ends past its sides", lying(-0.1, 1.1, 0.5), 0.75, true],
    ["the feet past one side", lying(0.2, 1.1, 0.5), 0.75, true],
    ["the feet further out than the turned picture reaches", lying(0.2, 1.3, 0.5), 0.75, false],
    ["lying so low that the turned picture ends above them", lying(-0.1, 1.1, 0.95), 0.75, false],
    ["inside the turned picture, with a tenth of its height over them", lying(-0.1, 1.1, 0.21), 0.75, true],
    ["inside it, with less room than that to move", lying(-0.1, 1.1, 0.19), 0.75, false],
    ["the phone on its side already", lying(-0.1, 1.1, 0.5), 4 / 3, false],
    ["a square picture, which turning does not change", lying(-0.1, 1.1, 0.5), 1, false],
    ["the feet inside the picture's edge, which the model says are not there", lying(0.05, 0.95, 0.5, 0.2), 0.75, false],
  ] as const)("%s: %#", (_, person, aspect, says) => {
    expect(turnedHolds(person, "whole", aspect)).toBe(says);
  });

  it("only what the exercise needs: the feet past the side of somebody the arms alone are read of", () => {
    expect([turnedHolds(lying(0.2, 1.1, 0.5), "whole", 0.75), turnedHolds(lying(0.2, 1.1, 0.5), "upper", 0.75)]).toEqual([true, false]);
  });

  // The re-check's fly: seen from the feet, his arms open past both sides; they come up and out of a turned phone's lower picture.
  it("open arms, a hand past each side, are no body lying across it; both hands past one side, before somebody seen from the side, are", () => {
    const arms = (left: number, right: number): SeenPerson => ({
      points: Array.from({ length: 33 }, (_, i): SeenPoint => {
        const x = i === KP.left_wrist ? left : i === KP.right_wrist ? right : 0.5;
        return [x, i < 23 ? 0.45 : 0.6, 0, 0.99, 0.99];
      }),
      world: null,
    });
    expect([turnedHolds(arms(1.1, -0.1), "upper", 0.75), turnedHolds(arms(1.1, 1.12), "upper", 0.75), turnedHolds(arms(-0.1, -0.12), "upper", 0.75)]).toEqual([false, true, true]);
    // One hand alone cut off: the other is in the picture, and that is enough to count by.
    expect(turnedHolds(arms(1.1, 0.8), "upper", 0.75)).toBe(false);
  });

  it("every exercise is played above", () => {
    const played = new Set(VIDEOS.flatMap((v) => exercisesOf(v.entry.file)));
    expect(Object.keys(VIDEOS_OF).filter((e) => !played.has(e) && e !== "l-sit")).toEqual([]);
  });
});
