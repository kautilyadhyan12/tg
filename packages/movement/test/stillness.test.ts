import { describe, expect, it } from "vitest";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { proofVideos } from "../scripts/movementCheck.js";
import { MOVED_M, Stillness } from "../src/index.js";

// Whether the person moves at all (ROADMAP Stage 5 53l), on real people.
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => ["prisoner_squat_2", "calf_raise", "fresh_romanian_deadlift_dumbbell_1", "bicep_curl_reference"].some((f) => v.file.endsWith(`/${f}`))));
const framesOf = (file: string) => {
  const v = VIDEOS.find((x) => x.entry.file.endsWith(`/${file}`));
  if (v === undefined) throw new Error(file);
  return v.video.frames;
};
/** The longest a person in a video goes without moving, s. */
const stillest = (file: string): number => {
  const s = new Stillness();
  let since = framesOf(file)[0]?.t ?? 0;
  let most = 0;
  for (const f of framesOf(file)) {
    if (s.moved(f.people[0] ?? null, f.aspect)) since = f.t;
    most = Math.max(most, f.t - since);
  }
  return most / 1000;
};

describe("somebody doing reps moves, whatever the reps are", () => {
  it.each(["prisoner_squat_2", "calf_raise", "fresh_romanian_deadlift_dumbbell_1", "bicep_curl_reference"])("%s: never still for 3 s", (file) => {
    expect(stillest(file)).toBeLessThan(3);
  });
});

describe("somebody standing still does not", () => {
  const first = framesOf("prisoner_squat_2")[0];
  const person = first?.people[0];
  if (first === undefined || person === undefined) throw new Error("no picture");
  /** The same body `cm` lower on the picture, by its own size there. */
  const size = 0.45;
  const lower = (cm: number) => ({ ...person, points: person.points.map((p) => [p[0], p[1] + (cm / 100) * size, p[2], p[3], p[4]] as [number, number, number, number, number]) });

  it("the same picture, and a sway of 1 cm either way, is still; a move of 20 cm is not, once, and then still again where they are", () => {
    const s = new Stillness();
    expect([person, lower(1), lower(-1), lower(0), lower(20), lower(20), lower(21)].map((p) => s.moved(p, first.aspect))).toEqual([false, false, false, false, true, false, false]);
    expect(MOVED_M).toBe(0.06);
  });

  it("a slow drift is a move once it has gone far enough from where they last moved", () => {
    const s = new Stillness();
    const moves = Array.from({ length: 40 }, (_, k) => s.moved(lower(k), first.aspect)).filter(Boolean).length;
    expect(moves).toBeGreaterThan(2);
  });

  it("nobody, and then somebody somewhere else: nobody has moved", () => {
    const s = new Stillness();
    expect([s.moved(person, first.aspect), s.moved(null, first.aspect), s.moved(lower(30), first.aspect)]).toEqual([false, false, false]);
  });
});
