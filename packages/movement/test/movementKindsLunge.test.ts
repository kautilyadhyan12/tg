// The lunge, one side at a time (ROADMAP 52c-i; spec Part 2 §12.3), and the calf raise (54h), each under every movement Kd's folders
// hold: a file of its own since 54s-i, when the four tables movementKinds.test.ts held together ran its worker past its 4 GB. The
// worst thing they could do to a person: count a rep nobody did, or give a lunge to the wrong leg. So the first tests are every other
// movement, which must count 0 and be told nothing under each (but a split jerk's landing, written on its video), with its own
// numbers and with every set of numbers made with one person left out; and every lunge counted, given the leg the pictures show in front.
import { beforeAll, describe, expect, it } from "vitest";
import type { MovementFrame, SeenPerson } from "@app/shared/movement";
import type { RepResult } from "../src/index.js";
import type { Video } from "../scripts/bodyCheck.js";
import { LEAD_IN, proofTable, proofVideos, readMovement, runMovement } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS, isOther } from "../scripts/movementVideos.js";
import { asWritten, phoneRowsFor, type PhoneRow } from "../scripts/phoneCounts.js";

const LUNGE = readMovement("lunge");
const CALF_RAISE = readMovement("calf-raise");
const VIDEOS = proofVideos();
const TABLES = new Map([LUNGE, CALF_RAISE].map((m) => [m.name, proofTable(m, VIDEOS)]));
const tableOf = (m: { readonly name: string }) => {
  const t = TABLES.get(m.name);
  if (t === undefined) throw new Error(`no table for ${m.name}`);
  return t;
};
const counted = (r: { readonly reps: readonly RepResult[] }): RepResult[] => r.reps.filter((x) => x.verdict === "counted");
const videoOf = (label: string): Video => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no video ${label}`);
  return v.video;
};

describe.each([LUNGE, CALF_RAISE])("the worst thing: no other movement is counted as a $name, or told anything", (movement) => {
  const rows = tableOf(movement).rows;
  const others = rows.filter((r) => isOther(r.entry, movement.name));

  it("every movement Kd's folders hold but this one is tried, from every side: the squat's own videos among them", () => {
    expect(others.length).toBeGreaterThanOrEqual(85);
    expect(new Set(others.map((r) => r.entry.view))).toEqual(new Set(["side", "front", "between"]));
    expect(others.filter((r) => r.entry.movement === "squat").length).toBeGreaterThanOrEqual(25);
  });

  it("each counts 0, but the open cases written on their videos", () => {
    const wrong = others.filter((r) => r.entry.open === undefined && r.count !== 0).map((r) => [r.label, r.count]);
    expect(wrong).toEqual([]);
  });

  it("and each is told nothing at all, its open cases included: no word for a dip of another movement, but the one written on its video", () => {
    const said = others.filter((r) => r.entry.told === undefined).flatMap((r) => r.reps.filter((x) => x.reason !== null).map((x) => [r.label, (x.start - LEAD_IN) / 1000, x.reason]));
    expect(said).toEqual([]);
    // Written (54s-i): a split jerk's split landing, told this movement's own words for a rep short of its line, never counted.
    const shorts = new Set(movement.rules.flatMap((r) => (r.role === "count" && r.short !== undefined ? [r.short] : [])));
    for (const r of others.filter((x) => x.entry.told !== undefined)) {
      expect([r.label, r.count, r.reps.flatMap((x) => (x.reason === null || shorts.has(x.reason) ? [] : [x.reason]))]).toEqual([r.label, 0, []]);
    }
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(tableOf(movement).worstOther).toBe(0);
  });
});

describe("the open cases, each in plain sight", () => {
  it("the lunge has one since 54g, the split squat whose camera moves: a rep starts from the split stance too, so the Smith machine split squats, which never stand tall between reps, count every rep by eye", () => {
    expect(tableOf(LUNGE).rows.filter((r) => r.entry.open !== undefined).map((r) => r.label)).toEqual(["fresh_split_squat_smith_3"]);
    const split = tableOf(LUNGE).rows.filter((r) => r.label.includes("split_squat_smith"));
    expect(split.map((r) => [r.label, r.entry.reps, r.count])).toEqual([
      ["split_squat_smith", 1, 1],
      ["fresh_split_squat_smith_0 0-8.63 s", 3, 3],
      ["fresh_split_squat_smith_2", 3, 3],
      // Its camera moving (54j's video check), his far leg hidden: open, and nothing counted.
      ["fresh_split_squat_smith_3", 2, 0],
    ]);
  });
});

describe("every lunge counted is given the leg in front, as the pictures show it", () => {
  const lunges = tableOf(LUNGE).rows.filter((r) => r.entry.movement === "lunge" && r.entry.sides !== undefined);

  it("eight people's lunges, both legs, some taking turns and some one leg each time", () => {
    expect(lunges.length).toBeGreaterThanOrEqual(9);
    const sides = lunges.flatMap((r) => r.entry.sides ?? []);
    expect(sides.filter((s) => s === "left").length).toBeGreaterThanOrEqual(8);
    expect(sides.filter((s) => s === "right").length).toBeGreaterThanOrEqual(8);
  });

  it.each(lunges.map((r) => [r.label, r] as const))("%s: each counted lunge's leg", (_label, r) => {
    expect(counted(r).map((x) => x.side)).toEqual(r.entry.sides);
  });

  it("in a mirror (the selfie camera's picture, as the phone gives it to the model) every leg is the other: the side is the picture's own, and the camera screen turns it back (53)", () => {
    const label = "fresh_lunge_forward_kettlebell_0";
    const r = lunges.find((x) => x.label === label);
    const mirrored = runMovement(LUNGE, mirror(videoOf(label)));
    expect(counted(mirrored).map((x) => x.side)).toEqual((r?.entry.sides ?? []).map((s) => (s === "left" ? "right" : "left")));
  });
});

describe("the lunge counts every rep a person counts by eye", () => {
  it.each(tableOf(LUNGE).rows.filter((r) => r.entry.movement === LUNGE.name && r.entry.reps !== null && r.entry.open === undefined).map((r) => [r.label, r] as const))("%s", (_label, r) => {
    expect(r.count).toBe(r.entry.reps);
    // With the person's own videos left out of the numbers: the same, or the case written on the video, never more.
    if (r.leftOut !== null) {
      if (r.entry.leftOutOpen?.fewer === true) expect(r.leftOut).toBeLessThan(r.entry.reps ?? 0);
      else expect(r.leftOut).toBe(r.entry.reps);
    }
  });

  it("the narrowest side-on lunger, who counted 0 with his own videos left out until 54g, counts both: the split squats set \"legs split\" without him", () => {
    const row = tableOf(LUNGE).rows.find((r) => r.label === "lunge_forward_barbell");
    expect([row?.count, row?.leftOut]).toEqual([2, 2]);
  });
});

describe("the phone's own runs of every proof video (test/phone-points), judged under the lunge by what a person would be told", () => {
  let rows: PhoneRow[] = [];
  beforeAll(() => {
    rows = phoneRowsFor(LUNGE);
  }, 600_000);

  it("under the lunge the phone counts and says what the laptop does on every video", () => {
    expect(rows).toHaveLength(MOVEMENT_VIDEOS.length);
    expect(rows.filter((r) => r.verdict !== "same" && !(r.entry.phoneOpen !== undefined && asWritten(r))).map((r) => [r.label, r.laptop.count, r.phone?.count])).toEqual([]);
  });
});

/** A video as a mirror shows it: the picture flipped left to right and the model's left and right swapped, in the picture
 *  and in 3D, as the pose model gives a mirrored picture. */
function mirror(video: Video): Video {
  const swap = [0, 4, 5, 6, 1, 2, 3, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15, 18, 17, 20, 19, 22, 21, 24, 23, 26, 25, 28, 27, 30, 29, 32, 31];
  const flip = (p: SeenPerson): SeenPerson => ({
    points: swap.map((k) => {
      const [x, y, z, v, pr] = p.points[k] ?? [0, 0, 0, 0, 0];
      return [1 - x, y, z, v, pr];
    }),
    world:
      p.world === null
        ? null
        : swap.map((k) => {
            const [x, y, z] = p.world?.[k] ?? [0, 0, 0];
            return [-x, y, z];
          }),
  });
  return { ...video, frames: video.frames.map((f): MovementFrame => ({ ...f, down: f.down === null ? null : [-f.down[0], f.down[1], f.down[2]], people: f.people.map(flip) })) };
}
