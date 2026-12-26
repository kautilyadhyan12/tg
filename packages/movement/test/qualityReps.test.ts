// What the score is told of each rep by the camera's own run (ROADMAP 65i-a; `RepResult.bottom`, `RepDrive`), on Kd's videos:
// the wiring of what quality.test.ts tries by hand. Where the camera could not read two reps alike, or did not see how far one
// went, that rep must say so, or a good rep is told it was poor.
import { describe, expect, it } from "vitest";
import { qualityOf, type RepResult } from "../src/index.js";
import { proofVideos, readMovement, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { MOVEMENT_VIDEOS } from "../scripts/movementVideos.js";
import { phoneTable } from "../scripts/phoneCounts.js";
import { FITS, HELD, played, setScore } from "../scripts/qualityCheck.js";

const entryOf = (file: string) => {
  const e = MOVEMENT_VIDEOS.find((v) => v.file === `movement-points/${file}`);
  if (e === undefined) throw new Error(`no ${file}`);
  return e;
};
const videoOf = (file: string, cut?: readonly [number, number]): ProofVideo => {
  const e = entryOf(file);
  const [v] = proofVideos([cut === undefined ? e : { ...e, cut, sets: false }]);
  if (v === undefined) throw new Error(`no ${file}`);
  return v;
};
const counted = (reps: readonly RepResult[]): RepResult[] => reps.filter((r) => r.verdict === "counted");
const replayOf = (name: string) => {
  const r = HELD.find((x) => x.name === name);
  if (r === undefined) throw new Error(`no replay ${name}`);
  return r;
};

describe("a person who turns between reps is compared only with themselves facing the same way", () => {
  const SQUAT = readMovement("squat");
  it.each([
    // His phone raised: five pairs of squats, facing it another way after each pair; the fourth turn, from the front to half turned, is under the camera's 50 degrees.
    ["usual_v11", [1.3, 39], [0, 0, 1, 1, 2, 2, 2, 2, 3, 3]],
    // On the floor: side on, half turned, facing it.
    ["floor_phone_test", [0, 60], [0, 0, 0, 1, 1, 2, 2, 2]],
  ] as const)("%s, his whole set: every rep's place, and a set of proper squats scores as one", (file, cut, places) => {
    const reps = counted(runMovement(SQUAT, videoOf(file, cut).video).reps);
    expect(reps.map((r) => r.drive.place)).toEqual(places);
    expect(setScore(qualityOf(reps, SQUAT))).toBeGreaterThanOrEqual(98);
  });
});

describe("a rep whose furthest the camera did not see says so, and loses nothing", () => {
  it.each([
    ["somebody walks past at the bottom of a kettlebell swing", "swing", "fresh_swing_kettlebell_2", "passer-by at the bottom"],
    ["at 8 pictures a second a sumo deadlift is first read at its bottom, its way down refused by the picture", "deadlift", "deadlift_sumo_4", "8 a second"],
  ] as const)("%s", (_name, name, file, replay) => {
    const movement = readMovement(name);
    const v = videoOf(file);
    const filmed = counted(played(movement, v, null).reps);
    expect(filmed.map((r) => r.drive.furthestSeen)).toEqual(filmed.map(() => true));
    const run = played(movement, v, replayOf(replay));
    const hidden = counted(run.reps).filter((r) => !r.drive.furthestSeen);
    expect(hidden).toHaveLength(1);
    expect(setScore(qualityOf(run.reps, movement))).toBe(100);
    // Taken as seen, the same proper rep would have lost a third or more.
    const taken = qualityOf(run.reps.map((r) => ({ ...r, drive: { ...r.drive, furthestSeen: true } })), movement);
    expect(Math.min(...taken.reps.map((r) => r.score))).toBeLessThan(67);
  });
});

describe("how far each rep came back (65k)", () => {
  it("a rep's way back goes on past a wobble taken for another movement: an EZ-bar preacher curler, the points shaky, his arm caught 16 degrees short for a picture", () => {
    const movement = readMovement("curl");
    const { reps } = played(movement, videoOf("preacher_curl_ez_bar_0"), replayOf("shaky"));
    expect(reps.map((r) => r.verdict)).toEqual(["counted", "counted", "other", "counted", "counted", "other"]);
    const [, second, wobble, third] = reps;
    const left = (r: RepResult | undefined) => r?.drive.before.find((b) => b.arm === "left");
    expect([left(wobble)?.start === second?.start, (left(wobble)?.to ?? 0) < -50, left(third)?.start === wobble?.start, (left(third)?.to ?? -90) > -40]).toEqual([true, true, true, true]);
    expect(qualityOf(reps, movement).reps.map((r) => r.back === null || r.back > 0.95)).toEqual([true, true, true, true]);
    expect(setScore(qualityOf(reps, movement))).toBe(100);
  });

  it("Kd's incline curler, caught half way up on his way back: twice as slow, by such a wobble; on the phone's own pictures, taken as back with his forearm read in 3D alone. Neither costs him anything", () => {
    const movement = readMovement("curl");
    const v = videoOf("curl_incline_dumbbell_5");
    const slow = played(movement, v, replayOf("twice as slow")).reps;
    expect(slow.map((r) => r.verdict)).toEqual(["counted", "counted", "counted", "other", "counted"]);
    expect([(slow[3]?.drive.before[0]?.to ?? 0) < -45, (slow[4]?.drive.before[0]?.to ?? -90) > -20]).toEqual([true, true]);
    const [row] = phoneTable(movement, [v.entry]);
    if (row?.phone == null) throw new Error("no pictures of the phone's");
    expect(row.phone.reps.flatMap((r) => r.drive.before).some((b) => b.to === null)).toBe(true);
    for (const reps of [slow, row.phone.reps]) expect(setScore(qualityOf(reps, movement))).toBe(100);
  });

  it("on every setting video of the squat, each squat but the last says how far it came back, and the proper ones all stood up as the first did", () => {
    const movement = readMovement("squat");
    const sets = proofVideos(MOVEMENT_VIDEOS.filter((v) => v.movement === "squat" && v.sets)).map((v) => counted(runMovement(movement, v.video).reps)).filter((reps) => reps.length > 1);
    expect(sets.length).toBeGreaterThan(5);
    const backs = sets.map((reps) => qualityOf(reps, movement).reps.map((q) => q.back));
    expect(backs.map((b) => b.at(-1))).toEqual(backs.map(() => null));
    const before = backs.flatMap((b) => b.slice(0, -1));
    // One man's hips are lost for a moment on each of his ways up: nothing is said of his.
    expect(before.filter((b) => b !== null).length / before.length).toBeGreaterThan(0.7);
    expect(before.filter((b) => b !== null && b < 0.9)).toEqual([]);
  });
});

describe("the rest of what a rep says", () => {
  it("a sit-up held sat up as the set ends did not come back; every one before it did", () => {
    const movement = readMovement("sit-up");
    const reps = counted(runMovement(movement, videoOf("sit_up_plate_2").video).reps);
    expect(reps.map((r) => r.drive.cameBack)).toEqual(reps.map((_, k) => k < reps.length - 1));
  });

  it("a curl says which arm it was read on, a squat none", () => {
    const arms = (name: string, file: string): (string | null)[] => counted(runMovement(readMovement(name), videoOf(file).video).reps).map((r) => r.drive.arm);
    expect(arms("curl", "curl_ez_bar")).toEqual(["right", "right"]);
    expect(arms("curl", "curl_ez_bar_2")).toEqual(["left", "left", "left"]);
    expect(new Set(arms("squat", "sumo_squat_1"))).toEqual(new Set([null]));
  });

  it("its bottom lies inside it, after it began and before it was back, on every setting video of the squat as filmed", () => {
    const movement = readMovement("squat");
    const reps = proofVideos(MOVEMENT_VIDEOS.filter((v) => v.movement === "squat" && v.sets)).flatMap((v) => counted(runMovement(movement, v.video).reps));
    expect(reps.length).toBeGreaterThan(30);
    expect(reps.filter((r) => !(r.bottom !== null && r.bottom > r.start && r.bottom < r.end))).toEqual([]);
  });

  it("the replays that set numbers are some of those a set must keep its count under", () => {
    expect(FITS.filter((r) => !HELD.includes(r))).toEqual([]);
  });
});
