// One picture's thrown size before the set has counted (54n-i; spec Part 2 §12.5 "As built, the bench presses"). Seen along a
// bench from its foot, a lying body's size is read from little of it, and Kd's flat bench press video throws it 1.25 to 1.57
// times for single pictures, 13 times in 12.8 s. Before the set had counted, one such picture inside the room at the person's
// place (1.32 times) became their newest look; the next picture, back to their own size, was 1.35 times from it, went on from
// nothing, and the person was withheld as somebody else for up to 2 s, their rep lost. Now a body that goes on from the look
// before the newest is the person too, so one thrown picture decides nothing.
import { describe, expect, it } from "vitest";
import type { MovementFrame } from "@app/shared/movement";
import { OnePerson, lookAt } from "../src/index.js";
import { proofVideos, readMovement, runMovement, withLeadIn } from "../scripts/movementCheck.js";
import type { Video } from "../scripts/bodyCheck.js";

const VIDEOS = proofVideos();
const videoOf = (label: string): Video => {
  const v = VIDEOS.find((x) => x.video.label === label);
  if (v === undefined) throw new Error(`no proof video ${label}`);
  return v.video;
};
const statuses = (frames: readonly MovementFrame[]): string[] => {
  const lock = new OnePerson();
  return frames.map((f) => lock.next(f).status);
};

/** The video with the body of each picture `n` in `scale` drawn `scale[n]` times its size on the picture about its trunk's
 *  middle, its 3D points as they were: the size the lock reads is thrown by that much for that picture alone. */
function thrown(video: Video, scale: ReadonlyMap<number, number>): Video {
  const frames = video.frames.map((f, n) => {
    const k = scale.get(n);
    if (k === undefined) return f;
    return {
      ...f,
      people: f.people.map((p) => {
        const look = lookAt(p, f.aspect, f.t);
        if (look === null) throw new Error(`no size at picture ${String(n)}`);
        const [mx, my] = look.middle;
        return { ...p, points: p.points.map(([x, y, z, v, pr]): [number, number, number, number, number] => [(mx + (x * f.aspect - mx) * k) / f.aspect, my + (y - my) * k, z, v, pr]) };
      }),
    };
  });
  return { ...video, frames };
}

describe("the worst thing: one picture's thrown size never makes the set's person somebody else before the set has counted", () => {
  it("Kd's flat bench press from the foot of the bench, its first take: the man is the person in every picture (59 withheld before)", () => {
    const s = statuses(withLeadIn(videoOf("bench_flat_barbell 0-6.13 s")).frames);
    expect(s.filter((x) => x !== "person").length).toBe(0);
  });

  it("its wide-grip rep: the man is the person in every picture but one thrown 1.57 times, outside the room at his place, and his one rep counts", () => {
    const v = videoOf("bench_flat_barbell 10.85-12.8 s");
    expect(statuses(withLeadIn(v).frames).filter((x) => x !== "person").length).toBe(1);
    expect(runMovement(readMovement("bench-press"), v).count).toBe(1);
  });

  it.each(["squat_normal_2", "prisoner_squat_1", "goblet_squat_kettlebell_0"])(
    "%s with its body drawn 1.33 times the size before in one picture and 1.37 times smaller in the next, before its first squat: followed in every picture, and it counts as before",
    (label) => {
      const squat = readMovement("squat");
      const v = videoOf(label);
      const first = v.frames[0]?.t ?? 0;
      // A third of a second into the set, the person standing ready, long before the first squat counts.
      const i = v.frames.findIndex((f) => f.t - first >= 330);
      const sizeOf = (video: Video, n: number): number => {
        const f = video.frames[n];
        const p = f?.people[0];
        const look = f === undefined || p === undefined ? null : lookAt(p, f.aspect, f.t);
        if (look === null) throw new Error(`no size at picture ${String(n)}`);
        return look.size;
      };
      // Each factor from the sizes as filmed: the thrown picture 1.33 times the one before, the next 1.37 times smaller than it.
      const k = (1.33 * sizeOf(v, i - 1)) / sizeOf(v, i);
      const k2 = ((1.33 / 1.37) * sizeOf(v, i - 1)) / sizeOf(v, i + 1);
      const drawn = thrown(v, new Map([[i, k], [i + 1, k2]]));
      const sizeAt = (n: number): number => {
        const f = drawn.frames[n];
        const p = f?.people[0];
        const look = f === undefined || p === undefined ? null : lookAt(p, f.aspect, f.t);
        if (look === null) throw new Error(`no size at picture ${String(n)}`);
        return look.size;
      };
      // Thrown inside the room at the person's place (1.35) and past the plain sign's 1.25, and the next picture past the room
      // from it: Kd's flat bench video's case, which withheld him.
      expect(sizeAt(i) / sizeAt(i - 1)).toBeGreaterThan(1.25);
      expect(sizeAt(i) / sizeAt(i - 1)).toBeLessThan(1.35);
      expect(sizeAt(i) / sizeAt(i + 1)).toBeGreaterThan(1.35);
      const s = statuses(withLeadIn(drawn).frames);
      expect(s.filter((x) => x !== "person").length).toBe(0);
      expect(runMovement(squat, drawn).count).toBe(runMovement(squat, v).count);
    },
  );
});
