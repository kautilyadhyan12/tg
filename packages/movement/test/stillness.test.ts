import { KP } from "@app/shared/movement";
import { describe, expect, it } from "vitest";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { proofVideos, readMovement } from "../scripts/movementCheck.js";
import { HAND_MOVED_M, MOVED_M, Stillness, worksOf } from "../src/index.js";

// Whether the person moves at all (ROADMAP Stage 5 53l), on real people.
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => ["prisoner_squat_2", "calf_raise_smith_3", "fresh_romanian_deadlift_dumbbell_1", "bicep_curl_reference"].some((f) => v.file.endsWith(`/${f}`))));
const videoOf = (file: string) => {
  const v = VIDEOS.find((x) => x.entry.file.endsWith(`/${file}`));
  if (v === undefined) throw new Error(file);
  return v;
};
const framesOf = (file: string) => videoOf(file).video.frames;
/** The longest a person in a video goes without moving, s. */
const stillest = (file: string): number => {
  const s = new Stillness(worksOf(readMovement(videoOf(file).entry.movement ?? "")));
  let since = framesOf(file)[0]?.t ?? 0;
  let most = 0;
  for (const f of framesOf(file)) {
    if (s.moved(f.people[0] ?? null, f.aspect)) since = f.t;
    most = Math.max(most, f.t - since);
  }
  return most / 1000;
};

describe("somebody doing reps moves, whatever the reps are", () => {
  it.each(["prisoner_squat_2", "calf_raise_smith_3", "fresh_romanian_deadlift_dumbbell_1", "bicep_curl_reference"])("%s: never still for 3 s", (file) => {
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
    const s = new Stillness("body");
    expect([person, lower(1), lower(-1), lower(0), lower(20), lower(20), lower(21)].map((p) => s.moved(p, first.aspect))).toEqual([false, false, false, false, true, false, false]);
    expect(MOVED_M).toBe(0.06);
  });

  it("a slow drift is a move once it has gone far enough from where they last moved", () => {
    const s = new Stillness("body");
    const moves = Array.from({ length: 40 }, (_, k) => s.moved(lower(k), first.aspect)).filter(Boolean).length;
    expect(moves).toBeGreaterThan(2);
  });

  /** The same body with these joints `cm` to the side. */
  const aside = (joints: readonly number[], cm: number) => ({
    ...person,
    points: person.points.map((p, i): [number, number, number, number, number] => [joints.includes(i) ? p[0] + (cm / 100) * (size / first.aspect) : p[0], p[1], p[2], p[3], p[4]]),
  });
  const ARM = [KP.left_elbow, KP.left_wrist];
  it.each([
    ["an arm 40 cm, in an exercise of the whole body: a hand moved, or a hidden arm guessed, is nobody moving", "body", ARM, 40, false],
    ["a hidden knee guessed 20 cm off, alone", "body", [KP.right_knee], 20, false],
    ["both shoulders 10 cm", "body", [KP.left_shoulder, KP.right_shoulder], 10, true],
    ["a hand 16 cm, in an exercise of the arms: the most a guessed one wandered", "arms", ARM, 16, false],
    ["a hand 30 cm, in an exercise of the arms: a curl", "arms", ARM, 30, true],
  ] as const)("%s", (_, works, joints, cm, moved) => {
    const s = new Stillness(works);
    expect([s.moved(person, first.aspect), s.moved(aside(joints, cm), first.aspect)]).toEqual([false, moved]);
    expect(HAND_MOVED_M).toBe(0.2);
  });

  it("an exercise is the arms' work where its movement is driven by an arm", () => {
    expect(["curl", "triceps-extension", "bench-press", "overhead-press", "push-press", "front-raise", "machine-fly", "machine-press"].map((m) => worksOf(readMovement(m)))).toEqual(Array.from({ length: 8 }, () => "arms"));
    expect(["squat", "deadlift", "calf-raise", "sit-up", "hip-thrust", "lunge", "thruster"].map((m) => worksOf(readMovement(m)))).toEqual(Array.from({ length: 7 }, () => "body"));
  });

  it("nobody, and then somebody somewhere else: nobody has moved", () => {
    const s = new Stillness("body");
    expect([s.moved(person, first.aspect), s.moved(null, first.aspect), s.moved(lower(30), first.aspect)]).toEqual([false, false, false]);
  });
});
