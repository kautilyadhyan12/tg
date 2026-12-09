import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { insideTheIphoneCheck, setting } from "./iphoneSetting";
import { IPHONE_LIBRARY, MEAN_LIMIT, WORST_LIMIT, judgeTrial, type LaptopReading } from "./poseTrial";

// The iPhone check's pose trial (ROADMAP Stage 5 41a). The judging is tested here, on the laptop and on every push;
// the iPhone's own reading is judged on GitHub's Mac, where the check hands this file its path (IPHONE_POSE_TRIAL).

const FIXTURE = join(__dirname, "fixtures", "pose-trial");
const laptop = JSON.parse(readFileSync(join(FIXTURE, "laptop.json"), "utf8")) as LaptopReading;

/** The iPhone's file as PoseTrial.swift writes it, made from the laptop's reading and changed by `change`. */
function iphoneFile(change: (frames: { t: number; ms: number; people: number[][][] }[]) => void = () => undefined): unknown {
  const frames = laptop.frames.map((f) => ({
    t: f.t,
    ms: 40,
    people: f.points === null ? [] : [f.points.map(([x, y]) => [x, y, -0.1, 0.9, 0.99])],
  }));
  change(frames);
  return { library: IPHONE_LIBRARY, frames };
}

const shift = (by: number) => (frames: { people: number[][][] }[]) => {
  for (const f of frames) for (const person of f.people) for (const p of person) p[0] = (p[0] ?? 0) + by;
};

describe("the laptop's reading of the clip", () => {
  it("is the clip's 30 frames at 15 a second, a person in each", () => {
    expect(laptop.frames).toHaveLength(30);
    expect(laptop.frames.every((f) => f.points?.length === 33)).toBe(true);
    expect(laptop.frames[1]?.t).toBe(66.7);
  });

  it("follows a person who moves across the clip, so a reading stuck on its first frame cannot pass", () => {
    const nose = (k: number): [number, number] => laptop.frames[k]?.points?.[0] ?? [0, 0];
    expect(Math.hypot(nose(29)[0] - nose(0)[0], nose(29)[1] - nose(0)[1])).toBeGreaterThan(WORST_LIMIT / 2);
    const stuck = iphoneFile((frames) => {
      const first = frames[0]?.people;
      for (const f of frames) f.people = structuredClone(first ?? []);
    });
    expect(judgeTrial(laptop, stuck).ok).toBe(false);
  });
});

describe("judging the iPhone's reading", () => {
  it("passes the laptop's own points", () => {
    const verdict = judgeTrial(laptop, iphoneFile());
    expect(verdict).toMatchObject({ ok: true, faults: [], frames: 30, mean: 0, worst: 0, medianMs: 40 });
  });

  it("passes points a little apart, as two computers read the same picture", () => {
    expect(judgeTrial(laptop, iphoneFile(shift(MEAN_LIMIT * 0.9))).ok).toBe(true);
  });

  it.each([
    ["every point moved past the mean limit", iphoneFile(shift(MEAN_LIMIT * 1.5)), /on average/],
    [
      "one point far off",
      iphoneFile((frames) => {
        const p = frames[12]?.people[0]?.[15];
        if (p) p[1] = (p[1] ?? 0) + WORST_LIMIT * 1.2;
      }),
      /A point is/,
    ],
    ["a frame missing", iphoneFile((frames) => void frames.pop()), /read 29 frames/],
    [
      "a frame at another time",
      iphoneFile((frames) => {
        const f = frames[3];
        if (f) f.t += 5;
      }),
      /Frame 4 is at/,
    ],
    [
      "no person found",
      iphoneFile((frames) => {
        const f = frames[7];
        if (f) f.people = [];
      }),
      /Frame 8: the iPhone found 0 people/,
    ],
    [
      "two people found",
      iphoneFile((frames) => {
        const f = frames[7];
        if (f?.people[0]) f.people.push(structuredClone(f.people[0]));
      }),
      /found 2 people/,
    ],
    ["32 points", iphoneFile((frames) => void frames[2]?.people[0]?.pop()), /32 points/],
    [
      "a broken number",
      iphoneFile((frames) => {
        const p = frames[2]?.people[0]?.[4];
        if (p) p[3] = Number.NaN;
      }),
      /not five numbers/,
    ],
    ["the library could not read it", { library: IPHONE_LIBRARY, error: "The clip has no video in it." }, /could not read the clip/],
    ["another library", { library: "MediaPipeTasksVision 0.10.21", frames: [] }, /not MediaPipeTasksVision 1\.0\.0/],
    ["no frames", { library: IPHONE_LIBRARY }, /no frames/],
    ["not an object", "[]", /not an object/],
  ])("fails %s", (_what, file, why) => {
    const verdict = judgeTrial(laptop, file);
    expect(verdict.ok).toBe(false);
    expect(verdict.faults.join("\n")).toMatch(why);
  });
});

const fromTheIphone = setting("IPHONE_POSE_TRIAL");

// Inside the iPhone check this half is never skipped: a setting renamed on one side would otherwise leave the check green
// without judging anything.
it.runIf(insideTheIphoneCheck)("is handed its file by the iPhone check (IPHONE_POSE_TRIAL)", () => {
  expect(fromTheIphone).toBeDefined();
});

describe.runIf(fromTheIphone !== undefined)("the iPhone's own reading, in Apple's simulator", () => {
  it("agrees with the laptop's", () => {
    const verdict = judgeTrial(laptop, JSON.parse(readFileSync(fromTheIphone ?? "", "utf8")));
    console.log(
      `The iPhone read ${String(verdict.frames)} frames; its points are ${verdict.mean.toFixed(4)} of the picture from the ` +
        `laptop's on average (limit ${String(MEAN_LIMIT)}), ${verdict.worst.toFixed(4)} at most (limit ${String(WORST_LIMIT)}); ` +
        `a frame took ${String(verdict.medianMs)} ms at the middle.`,
    );
    expect(verdict.faults).toEqual([]);
  });
});
