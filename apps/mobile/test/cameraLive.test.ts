import { engineSetSummarySchema, type MovementFrame } from "@app/shared";
import { describe, expect, it } from "vitest";
import { cameraHolds, heldIn } from "../../../packages/movement/scripts/holdCheck";
import type { Video } from "../../../packages/movement/scripts/bodyCheck";
import { cameraRun, countedTimes, proofVideos, readMovement, runMovement, seedOf, withLeadIn, type ProofVideo } from "../../../packages/movement/scripts/movementCheck";
import { shallower } from "../../../packages/movement/scripts/qualityDrawn";
import { REPLAYS } from "../../../packages/movement/scripts/replays";
import { MOVEMENT_VIDEOS } from "../../../packages/movement/scripts/movementVideos";
import { CAMERA_EXERCISES, type CameraExercise } from "../src/camera/cameraExercises";
import { ASIDE_MS, ASIDE_WORDS, FACE_MS, FACE_WORDS, FLASH_MS, HAD_MS, LINE_MS, LiveSet, LOST_MS, LOST_WORDS, SETTLE_MS, SETTLE_WORDS, STILL_WORDS, TURN_BACK_WORDS, WAIT_WORDS, WALK_BACK_MS, waitsForStill, waitsToFace, waitsToTurnAside, type LiveView, type SetNow } from "../src/camera/liveSet";
import { furtherBack, middleOf, placed } from "../../../packages/movement/test/helpers/people";
import { MATCH_LIMITS, PERSON_LIMITS, type MatchFrame } from "@app/movement";
import type { PoseEvent } from "../src/camera/poseFrame";
import { frameOf } from "../src/camera/poseFrame";

// The camera screen (ROADMAP Stage 5 53a): kept videos of real people, played to the screen's own pieces as the phone's
// camera module would hand them over (each frame its picture's size, the phone's gravity and the person found), must count
// exactly what the movement engine's own proof counts for them, and what a person counts by eye.

const EARTH = 9.81;

/** A kept frame as the camera module sends it: the picture's points and 3D points laid end to end, gravity as Android reads
 *  it (`downOf` turned back), and the phone's clock started at some moment of its own. */
function eventOf(f: MovementFrame, clock = 1_234_567, spin?: readonly number[]): PoseEvent {
  const down = f.down ?? [0, 1, 0];
  return {
    t: clock + f.t,
    width: 480 * f.aspect,
    height: 480,
    gravity: [down[0] * EARTH, down[1] * EARTH, -down[2] * EARTH],
    turn: 0,
    ...(spin === undefined ? {} : { spin }),
    people: f.people.map((p) => ({ points: p.points.flat(), world: p.world === null ? [] : p.world.flat() })),
  };
}

/** A later set of its exercise: the exercise's how-to is its first set's (54a), and has tests of its own below. */
const LATER = 2;

const exercise = (key: string): CameraExercise => {
  const e = CAMERA_EXERCISES.find((x) => x.key === key);
  if (e === undefined) throw new Error(key);
  return e;
};

const FILES = [
  "movement-points/prisoner_squat_1",
  "movement-points/prisoner_squat_2",
  "movement-points/goblet_squat_kettlebell",
  "movement-points/squat_jump_1",
  "movement-points/squat_jump_3",
  "movement-points/squat_jack_1",
  "movement-points/squat_jack_2",
  "movement-points/lunge_forward_kettlebell",
  "movement-points/fresh_lunge_forward_plate",
  "movement-points/fresh_lunge_forward_barbell_2",
  "movement-points/lunge_reverse_dumbbell",
  "movement-points/fresh_step_up_dumbbell_1",
  "movement-points/fresh_goblet_squat_plate",
  "movement-points/sit_up_plate_1",
  "movement-points/front_raise_plate_2",
  "movement-points/overhead_press_plate_3",
  "movement-points/fresh_overhead_press_barbell",
  "movement-points/overhead_press_kettlebell",
  "movement-points/shoulder_press_dumbbell_1",
  "movement-points/smith_squat_3",
  "movement-points/hip_thrust_smith_1",
  "movement-points/fresh_split_squat_smith_2",
  "movement-points/calf_raise_smith_2",
  "movement-points/calf_raise",
  "movement-points/fresh_calf_raise_dumbbell_1",
  "movement-points/fresh_calf_raise_dumbbell_2",
  "movement-points/goblet_squat_kettlebell_0",
  "movement-points/back_squat_barbell_2",
  "movement-points/front_squat_barbell_1",
  "movement-points/front_squat_kettlebell_1",
  "movement-points/zercher_squat_1",
  "movement-points/front_squat_pvc_2",
  "movement-points/overhead_squat_barbell_1",
  "movement-points/overhead_squat_pvc_5",
  "movement-points/hip_thrust_dumbbell",
  "movement-points/hip_thrust_barbell",
  "movement-points/decline_sit_up_1",
  "movement-points/l_sit_bars_1",
  "movement-points/deadlift_barbell",
];
const VIDEOS: ProofVideo[] = proofVideos(MOVEMENT_VIDEOS.filter((e) => FILES.includes(e.file)));
/** A video by its proof label (one take of a video that holds two: `fresh_lunge_forward_barbell_2 4.33-11.3 s`), else by its file. */
const video = (file: string): ProofVideo => {
  const v = VIDEOS.find((x) => x.video.label === file) ?? VIDEOS.find((x) => x.entry.file === `movement-points/${file}`);
  if (v === undefined) throw new Error(file);
  return v;
};

/** Every view the screen shows over the video, as the camera runs it (its first and last pictures held, as the proof). */
function play(e: CameraExercise, v: ProofVideo, change: (f: MovementFrame) => MovementFrame = (f) => f): { set: LiveSet; views: LiveView[] } {
  const set = new LiveSet(e.counts, e.camera, LATER);
  const views = withLeadIn(v.video).frames.map((f) => set.next(eventOf(change(f))));
  return { set, views };
}

describe("the camera's frames are the engine's own", () => {
  it("every kept frame of a video, sent as the camera module sends it, comes back the same frame", () => {
    for (const f of video("prisoner_squat_1").video.frames) {
      const back = frameOf(eventOf(f), f.t);
      expect(back).not.toBeNull();
      expect(back?.people).toEqual(f.people);
      expect(back?.aspect).toBeCloseTo(f.aspect, 9);
      for (const [k, d] of (f.down ?? [0, 1, 0]).entries()) expect(back?.down?.[k]).toBeCloseTo(d, 9);
    }
  });
});

describe("it counts what the engine's proof counts, and what a person counts by eye", () => {
  it.each([
    ["squat", "prisoner_squat_1"],
    ["goblet", "goblet_squat_kettlebell"],
    ["squat-jump", "squat_jump_1"],
    ["squat-jack", "squat_jack_1"],
    ["lunge", "lunge_forward_kettlebell"],
    ["sit-up", "sit_up_plate_1"],
    ["hip-thrust", "hip_thrust_dumbbell"],
    // 54c, each on its reference video, the clip members are shown (Kd, 2026-12-02).
    ["plate-goblet-squat", "fresh_goblet_squat_plate"],
    ["plate-lunge", "fresh_lunge_forward_plate"],
    ["weighted-sit-up", "sit_up_plate_1"],
    // 54d, each on its reference video, filmed side on.
    ["plate-front-raise", "front_raise_plate_2"],
    ["plate-overhead-press", "overhead_press_plate_3"],
    // 54k-ii, each where its phone stands: the video its clip is made from (the dumbbell's from where she first stands).
    ["barbell-overhead-press", "fresh_overhead_press_barbell"],
    ["kettlebell-overhead-press", "overhead_press_kettlebell"],
    ["dumbbell-shoulder-press", "shoulder_press_dumbbell_1"],
    // 54k-iii, each where its phone stands: the video its clip is made from (the barbell's, its second take).
    ["kettlebell-forward-lunge", "lunge_forward_kettlebell"],
    ["barbell-forward-lunge", "fresh_lunge_forward_barbell_2 4.33-11.3 s"],
    ["dumbbell-reverse-lunge", "lunge_reverse_dumbbell"],
    ["dumbbell-step-up", "fresh_step_up_dumbbell_1"],
    // 54k-iv, each where its phone stands: the video its clip is made from (the decline sit-up's from where he first lies back).
    ["barbell-hip-thrust", "hip_thrust_barbell"],
    ["dumbbell-hip-thrust", "hip_thrust_dumbbell"],
    ["decline-sit-up", "decline_sit_up_1 2.9-9 s"],
    // 54f, each on its reference video (Kd, 2026-12-03): the squat half turned, the hip thrust facing the phone.
    ["smith-squat", "smith_squat_3"],
    ["smith-hip-thrust", "hip_thrust_smith_1"],
    // 54g, on its reference video (Kd, 2026-12-03): facing the phone and half turned, never standing tall between reps.
    ["smith-split-squat", "fresh_split_squat_smith_2"],
    // 54h, each on its reference video (Kd, 2026-12-03 and 04): the Smith machine from behind, the plain calf raise side on,
    // the dumbbell calf raise from the front and a little turned.
    ["smith-calf-raise", "calf_raise_smith_2"],
    ["calf-raise", "calf_raise"],
    ["dumbbell-calf-raise", "fresh_calf_raise_dumbbell_1"],
    // 54k-i, each where its phone stands: its reference video, or for the back squat and the kettlebell front squat, whose
    // clip sources cannot be judged (a moving camera; no whole squat), the video proven in its place.
    ["goblet", "goblet_squat_kettlebell_0"],
    ["back-squat", "back_squat_barbell_2"],
    ["front-squat", "front_squat_barbell_1"],
    ["kettlebell-front-squat", "front_squat_kettlebell_1"],
    ["zercher-squat", "zercher_squat_1"],
    ["pvc-front-squat", "front_squat_pvc_2"],
    ["overhead-squat", "overhead_squat_barbell_1"],
    ["pvc-overhead-squat", "overhead_squat_pvc_5"],
  ])("%s on %s", (key, file) => {
    const e = exercise(key);
    const v = video(file);
    if (!("movement" in e.counts)) throw new Error("counted by reps");
    const proof = cameraRun(e.counts.movement, withLeadIn(v.video), e.camera).count;
    const { set, views } = play(e, v);
    expect(set.end().reps).toBe(proof);
    expect(proof).toBe(v.entry.reps);
    // Each counted rep flashes green, once.
    const flashes = views.filter((w, k) => w.flash && views[k - 1]?.flash !== true).length;
    expect(flashes).toBe(views[views.length - 1]?.reps);
  });

  it("another movement counts nothing and says nothing: a barbell deadlift, seen as a squat", () => {
    const { set, views } = play(exercise("squat"), video("deadlift_barbell"));
    expect(set.end().reps).toBe(0);
    expect(views.some((w) => w.line !== null || w.flash)).toBe(false);
  });

  it("the L-sit's time held is the engine's own", () => {
    const e = exercise("l-sit");
    const v = video("l_sit_bars_1");
    if (!("hold" in e.counts)) throw new Error("a hold");
    const lead = withLeadIn(v.video);
    const engine = cameraHolds(e.counts.hold, lead).reduce((n, h) => n + h.end - h.start, 0);
    const { views } = play(e, v);
    expect(views[views.length - 1]?.heldMs).toBeCloseTo(engine, 6);
    // And held in the video's own clock, as the proof judges it, it is what the eye saw: 7.87 s (spec §12.5, 52c-ii).
    expect(heldIn(cameraHolds(e.counts.hold, lead), v.video).heldMs / 1000).toBeCloseTo(7.87, 0);
  });
});

describe("what the screen says, and for how long", () => {
  it("starts setting up, and counts once the person stands ready", () => {
    const { views } = play(exercise("squat"), video("prisoner_squat_1"));
    expect(views[0]?.stage).toBe("setUp");
    const counting = views.findIndex((w) => w.stage === "counting");
    expect(counting).toBeGreaterThan(0);
    // Never back to setting up.
    expect(views.slice(counting).every((w) => w.stage === "counting")).toBe(true);
    expect(views.slice(0, counting).every((w) => w.reps === 0)).toBe(true);
  });

  it("a counted rep is green for its moment only", () => {
    const frames = withLeadIn(video("prisoner_squat_1").video).frames;
    const { views } = play(exercise("squat"), video("prisoner_squat_1"));
    const first = views.findIndex((w) => w.flash);
    const t0 = frames[first]?.t ?? 0;
    const lit = views.filter((w, k) => w.flash && (frames[k]?.t ?? 0) - t0 < FLASH_MS * 2 && k >= first).length;
    expect(lit).toBeGreaterThan(0);
    const after = frames.findIndex((f) => f.t >= t0 + FLASH_MS);
    expect(views[after]?.flash).toBe(false);
  });

  it("the person lost for 2 s says so until the camera has had them back half a second", () => {
    const v = video("prisoner_squat_1");
    const frames = withLeadIn(v.video).frames;
    const counting = play(exercise("squat"), v).views.findIndex((w) => w.stage === "counting");
    const from = (frames[counting]?.t ?? 0) + 300;
    const gone = (f: MovementFrame): boolean => f.t >= from && f.t < from + LOST_MS + 1000;
    const { views } = play(exercise("squat"), v, (f) => (gone(f) ? { ...f, people: [] } : f));
    const said = views.map((w, k) => ({ t: frames[k]?.t ?? 0, lost: w.line?.words === LOST_WORDS }));
    expect(said.filter((s) => s.t < from + LOST_MS - 50).every((s) => !s.lost)).toBe(true);
    // Back at `from + LOST_MS + 1000`: the line stays until the camera has had her `HAD_MS` in a row (the camera hunt's B2).
    expect(said.filter((s) => s.t >= from + LOST_MS && s.t < from + LOST_MS + 1000 + HAD_MS - 50).every((s) => s.lost)).toBe(true);
    expect(said.filter((s) => s.t >= from + LOST_MS + 1000 + HAD_MS + 100).every((s) => !s.lost)).toBe(true);
  });

  it("a rep that tried and fell short says why, for 4 s, then the line goes", () => {
    // The kettlebell push press: its dips go three quarters of a squat's depth (spec §12.5, 52b-i: told "Go lower to count.").
    const press = proofVideos(MOVEMENT_VIDEOS.filter((e) => e.file.endsWith("/fresh_push_press_kettlebell")))[0];
    expect(press).toBeDefined();
    if (press === undefined) return;
    const e = exercise("squat");
    const frames = withLeadIn(press.video).frames;
    const set = new LiveSet(e.counts, e.camera, LATER);
    let k = -1;
    for (const [j, f] of frames.entries()) {
      if (set.next(eventOf(f)).line !== null) {
        k = j;
        break;
      }
    }
    const said = frames[k];
    expect(said).toBeDefined();
    if (said === undefined) return;
    // Then the person stands still where they are, 6 s, at 30 pictures a second: no other rep to say anything of.
    const after = Array.from({ length: 180 }, (_, n) => set.next(eventOf({ ...said, t: said.t + (n + 1) * (1000 / 30) })));
    after.forEach((w, n) => {
      const at = (n + 1) * (1000 / 30);
      if (at < LINE_MS - 50) expect(w.line).toEqual({ words: "Go lower to count.", tone: "short" });
      if (at >= LINE_MS + 50) expect(w.line).toBeNull();
    });
  });
});

// 53b-i: the coach, through the screen's own pieces. What it says each answer, with the set's target and the person's own
// changes to the count, as the screen hands them over.
function talk(e: CameraExercise, v: ProofVideo, now: SetNow, change: (f: MovementFrame) => MovementFrame = (f) => f): string[] {
  const set = new LiveSet(e.counts, e.camera, LATER);
  return withLeadIn(v.video).frames.flatMap((f) => {
    const say = set.next(eventOf(change(f)), now).say;
    return say === null ? [] : [say.words];
  });
}

describe("what the coach says (53b-i)", () => {
  it.each([
    ["squat", "prisoner_squat_1"],
    ["goblet", "goblet_squat_kettlebell"],
    ["squat-jump", "squat_jump_1"],
    ["squat-jack", "squat_jack_1"],
    ["lunge", "lunge_forward_kettlebell"],
    ["sit-up", "sit_up_plate_1"],
    ["hip-thrust", "hip_thrust_dumbbell"],
    // 54c, each on its reference video, the clip members are shown (Kd, 2026-12-02).
    ["plate-goblet-squat", "fresh_goblet_squat_plate"],
    ["plate-lunge", "fresh_lunge_forward_plate"],
    ["weighted-sit-up", "sit_up_plate_1"],
    // 54d, each on its reference video, filmed side on.
    ["plate-front-raise", "front_raise_plate_2"],
    ["plate-overhead-press", "overhead_press_plate_3"],
    // 54k-ii, each where its phone stands: the video its clip is made from (the dumbbell's from where she first stands).
    ["barbell-overhead-press", "fresh_overhead_press_barbell"],
    ["kettlebell-overhead-press", "overhead_press_kettlebell"],
    ["dumbbell-shoulder-press", "shoulder_press_dumbbell_1"],
    // 54k-iii, each where its phone stands: the video its clip is made from (the barbell's, its second take).
    ["kettlebell-forward-lunge", "lunge_forward_kettlebell"],
    ["barbell-forward-lunge", "fresh_lunge_forward_barbell_2 4.33-11.3 s"],
    ["dumbbell-reverse-lunge", "lunge_reverse_dumbbell"],
    ["dumbbell-step-up", "fresh_step_up_dumbbell_1"],
    // 54k-iv, each where its phone stands: the video its clip is made from (the decline sit-up's from where he first lies back).
    ["barbell-hip-thrust", "hip_thrust_barbell"],
    ["dumbbell-hip-thrust", "hip_thrust_dumbbell"],
    ["decline-sit-up", "decline_sit_up_1 2.9-9 s"],
    // 54f, each on its reference video (Kd, 2026-12-03): the squat half turned, the hip thrust facing the phone.
    ["smith-squat", "smith_squat_3"],
    ["smith-hip-thrust", "hip_thrust_smith_1"],
    // 54g, on its reference video (Kd, 2026-12-03): facing the phone and half turned, never standing tall between reps.
    ["smith-split-squat", "fresh_split_squat_smith_2"],
    // 54h, each on its reference video (Kd, 2026-12-03 and 04): the Smith machine from behind, the plain calf raise side on,
    // the dumbbell calf raise from the front and a little turned.
    ["smith-calf-raise", "calf_raise_smith_2"],
    ["calf-raise", "calf_raise"],
    ["dumbbell-calf-raise", "fresh_calf_raise_dumbbell_1"],
    // 54k-i, each where its phone stands: its reference video, or for the back squat and the kettlebell front squat, whose
    // clip sources cannot be judged (a moving camera; no whole squat), the video proven in its place.
    ["goblet", "goblet_squat_kettlebell_0"],
    ["back-squat", "back_squat_barbell_2"],
    ["front-squat", "front_squat_barbell_1"],
    ["kettlebell-front-squat", "front_squat_kettlebell_1"],
    ["zercher-squat", "zercher_squat_1"],
    ["pvc-front-squat", "front_squat_pvc_2"],
    ["overhead-squat", "overhead_squat_barbell_1"],
    ["pvc-overhead-squat", "overhead_squat_pvc_5"],
  ])("%s on %s, a proper set with its count as the target: only the count, never a correction or a reason", (key, file) => {
    const v = video(file);
    const target = v.entry.reps ?? 0;
    const said = talk(exercise(key), v, { byHand: 0, target });
    // The count's lines, each where the count says.
    const expected = [target >= 8 ? "Halfway." : null, target >= 4 ? "Two more." : null, target >= 2 ? "Last one." : null].filter((w): w is string => w !== null);
    expect(said).toEqual(expected);
  });

  it("another movement says nothing: a barbell deadlift, seen as a squat; bent over the bar as it sets up, it is not told to hold still (round one, H2)", () => {
    expect(talk(exercise("squat"), video("deadlift_barbell"), { byHand: 0, target: 10 })).toEqual([]);
  });

  it("the person's own rep added by hand: \"Last one.\" comes exactly one counted rep earlier, where \"Two more.\" was", () => {
    const v = video("prisoner_squat_1");
    const target = (v.entry.reps ?? 0) + 1;
    const e = exercise("squat");
    const at = (byHand: number, words: string): number => {
      const set = new LiveSet(e.counts, e.camera, LATER);
      for (const f of withLeadIn(v.video).frames) if (set.next(eventOf(f), { byHand, target }).say?.words === words) return f.t;
      return Number.NaN;
    };
    // Four to do, her three counted: "Two more." at her second, "Last one." at her third. With one added by hand,
    // "Last one." is at her second: a count taken twice, or any other offset, would put it elsewhere.
    expect(target).toBe(4);
    expect(at(1, "Last one.")).toBe(at(0, "Two more."));
    expect(at(0, "Last one.")).toBeGreaterThan(at(0, "Two more."));
  });

  it("the person lost: said once, while the screen says so", () => {
    const v = video("prisoner_squat_1");
    const frames = withLeadIn(v.video).frames;
    const counting = play(exercise("squat"), v).views.findIndex((w) => w.stage === "counting");
    const from = (frames[counting]?.t ?? 0) + 300;
    const said = talk(exercise("squat"), v, { byHand: 0, target: null }, (f) => (f.t >= from && f.t < from + LOST_MS + 3000 ? { ...f, people: [] } : f));
    expect(said).toEqual([LOST_WORDS]);
  });

  it("a rep that fell short: \"Go lower to count.\" on the first, then every other one while it comes back", () => {
    const press = proofVideos(MOVEMENT_VIDEOS.filter((e) => e.file.endsWith("/fresh_push_press_kettlebell")))[0];
    if (press === undefined) throw new Error("no push press");
    const set = new LiveSet(exercise("squat").counts, exercise("squat").camera, LATER);
    const shown: string[] = [];
    const spoken: string[] = [];
    for (const f of withLeadIn(press.video).frames) {
      const w = set.next(eventOf(f), { byHand: 0, target: 10 });
      if (w.line !== null && w.line.words !== shown[shown.length - 1]) shown.push(w.line.words);
      if (w.say !== null) spoken.push(`${w.say.words} ${String(w.say.times)}`);
    }
    expect(spoken.length).toBeGreaterThan(0);
    expect(spoken.every((s) => s.startsWith("Go lower to count."))).toBe(true);
    // Each said in its next wording.
    expect(spoken.map((s) => s.split(" ").pop())).toEqual(spoken.map((_, i) => String(i)));
  });

  it("an answer that is broken, or whose clock went back, says nothing", () => {
    const e = exercise("squat");
    const set = new LiveSet(e.counts, e.camera, LATER);
    const f = video("prisoner_squat_1").video.frames[5];
    if (f === undefined) throw new Error("no frame");
    set.next(eventOf(f));
    expect(set.next({ ...eventOf(f), t: 0 }).say).toBeNull();
    expect(set.next({ ...eventOf(f), width: -1 }).say).toBeNull();
  });
});

// 53c: the phone itself moved in a set. Each answer carries how far the phone turned since the one before (its gyroscope);
// a phone standing still turns a few hundred-thousandths of a radian between two answers, a hand holding it far more.
describe("the phone moved in a set (53c)", () => {
  const STILL_SPIN = [0.00002, -0.00001, 0.00001];
  /** A hand's turning between two answers, back and forth: 0.02 rad each way, about a degree. */
  const handSpin = (k: number): number[] => [k % 2 === 0 ? 0.02 : -0.02, 0.005, 0];

  /** Every view over the video, the phone held by hand from `from` for `ms`, standing still otherwise. */
  function held(e: CameraExercise, v: ProofVideo, from: number, ms: number, now: SetNow = { byHand: 0, target: null }): { frames: MovementFrame[]; views: LiveView[] } {
    const frames = withLeadIn(v.video).frames;
    const set = new LiveSet(e.counts, e.camera, LATER);
    const views = frames.map((f, k) => set.next(eventOf(f, 1_234_567, f.t >= from && f.t < from + ms ? handSpin(k) : STILL_SPIN), now));
    return { frames: [...frames], views };
  }

  it("a phone that stands still all through counts and says exactly what a camera with no gyroscope does", () => {
    const e = exercise("squat");
    const v = video("prisoner_squat_1");
    const set = new LiveSet(e.counts, e.camera, LATER);
    const views = withLeadIn(v.video).frames.map((f) => set.next(eventOf(f, 1_234_567, STILL_SPIN), { byHand: 0, target: 3 }));
    const plain = new LiveSet(e.counts, e.camera, LATER);
    const plainViews = withLeadIn(v.video).frames.map((f) => plain.next(eventOf(f), { byHand: 0, target: 3 }));
    expect(views).toEqual(plainViews);
  });

  it("picked up after the first counted rep: \"Keep the phone still.\" in red while it moves, said once; nothing counts meanwhile; it goes once the phone stands", () => {
    const e = exercise("squat");
    const v = video("prisoner_squat_1");
    const plain = play(e, v);
    const frames = withLeadIn(v.video).frames;
    const first = plain.views.findIndex((w) => w.reps === 1);
    const from = (frames[first]?.t ?? 0) + 100;
    const { views } = held(e, v, from, 1500);
    const at = (k: number): number => frames[k]?.t ?? 0;
    const moving = views.flatMap((w, k) => (at(k) >= from + 600 && at(k) < from + 1500 ? [w] : []));
    expect(moving.length).toBeGreaterThan(0);
    expect(moving.every((w) => w.line?.words === STILL_WORDS && w.line.tone === "unseen")).toBe(true);
    // Nothing the camera saw while it moved counts: the count stays where it was.
    expect(moving.every((w) => w.reps === 1)).toBe(true);
    // Said once, and only that while it moves.
    const said = views.flatMap((w) => (w.say === null ? [] : [w.say.words]));
    expect(said.filter((w) => w === STILL_WORDS)).toEqual([STILL_WORDS]);
    // Once it has stood still a whole second after its last turning has left the half second read, the line has gone, and
    // the person lost is never said meanwhile.
    expect(views.filter((_, k) => at(k) >= from + 1500 + 1600).every((w) => w.line?.words !== STILL_WORDS)).toBe(true);
    expect(said).not.toContain(LOST_WORDS);
  });

  it("the count goes on after the phone stands: picked up 0.8 s right after her first squat, laid down, and back at her place 3 s, she is counted every squat she did, as with the phone never moved", () => {
    const e = exercise("squat");
    const v = video("prisoner_squat_1");
    const frames = withLeadIn(v.video).frames;
    const plain = play(e, v).views;
    const first = plain.findIndex((w) => w.reps === 1);
    const at = frames[first];
    if (at === undefined) throw new Error("no first squat");
    const step = (frames[1]?.t ?? 0) - (frames[0]?.t ?? 0);
    // Her own pictures until her first squat was counted; then the phone in a hand 0.8 s and standing 3 s while she stands
    // where she was; then the rest of her set, its time carried on.
    const pause = Math.round(3800 / step);
    const shifted = (f: MovementFrame, n: number): MovementFrame => ({ ...f, t: f.t + n * step });
    const played = [...frames.slice(0, first + 1), ...Array.from({ length: pause }, (_, n) => shifted(at, n + 1)), ...frames.slice(first + 1).map((f) => shifted(f, pause))];
    const set = new LiveSet(e.counts, e.camera, LATER);
    const holdEnd = at.t + 800;
    const views = played.map((f, k) => set.next(eventOf(f, 1_234_567, f.t > at.t && f.t <= holdEnd ? handSpin(k) : STILL_SPIN)));
    expect(views.some((w) => w.still)).toBe(true);
    // "go" once more after "Keep the phone still.", once the phone stands and the camera has had her `HAD_MS` (the camera
    // hunt's B11), and never while it moves.
    const lastStill = views.map((w) => w.still).lastIndexOf(true);
    const goes = views.flatMap((w, k) => (w.back ? [k] : []));
    expect(goes).toHaveLength(2);
    expect((played[goes[1] ?? 0]?.t ?? 0) - (played[lastStill + 1]?.t ?? 0)).toBeGreaterThanOrEqual(HAD_MS);
    expect((played[goes[1] ?? 0]?.t ?? 0) - (played[lastStill + 1]?.t ?? 0)).toBeLessThan(HAD_MS + step);
    const counts = views.map((w) => w.reps);
    expect(counts.every((c, k) => k === 0 || c >= (counts[k - 1] ?? 0))).toBe(true);
    expect(counts[counts.length - 1]).toBe(plain[plain.length - 1]?.reps);
    expect(plain[plain.length - 1]?.reps).toBe(v.entry.reps);
  });

  it("put back turned so far that she is 1.3 m from her place on its picture (seen further back, so that she stays on it): the set waits for her there, the foot says \"Turn the phone back towards you.\", and the coach never says the camera cannot see her", () => {
    const e = exercise("squat");
    const v = video("prisoner_squat_1");
    const back = furtherBack(v.video);
    const frames = withLeadIn(back).frames;
    const plain = frames.map(((set) => (f: MovementFrame) => set.next(eventOf(f)))(new LiveSet(e.counts, e.camera, LATER)));
    const first = plain.findIndex((w) => w.reps === 1);
    const at = frames[first];
    if (at === undefined) throw new Error("no first squat");
    const step = (frames[1]?.t ?? 0) - (frames[0]?.t ?? 0);
    const own = middleOf(frames);
    const aspect = at.aspect;
    const dx = ((own.middle[0] / aspect < 0.5 ? 1 : -1) * 1.3 * own.size) / aspect;
    const moved = (f: MovementFrame): MovementFrame => ({ ...f, people: f.people.map((p) => ({ ...p, points: p.points.map(([x, y, z, vis, pr]) => [x + dx, y, z, vis, pr] as [number, number, number, number, number]) })) });
    const pause = Math.round(3800 / step);
    const shifted = (f: MovementFrame, n: number): MovementFrame => ({ ...f, t: f.t + n * step });
    const played = [...frames.slice(0, first + 1), ...Array.from({ length: pause }, (_, n) => shifted(at, n + 1)), ...frames.slice(first + 1).map((f) => moved(shifted(f, pause)))];
    // Her trunk, which the lock reads, stays on the picture (an elbow of her hands behind her head reaches 2 in 100 past it).
    expect(played.every((f) => f.people.every((p) => [11, 12, 23, 24].every((k) => { const x = p.points[k]?.[0] ?? -1; return x > 0 && x < 1; })))).toBe(true);
    const set = new LiveSet(e.counts, e.camera, LATER);
    const holdEnd = at.t + 800;
    const views = played.map((f, k) => set.next(eventOf(f, 1_234_567, f.t > at.t && f.t <= holdEnd ? handSpin(k) : STILL_SPIN), { byHand: 0, target: null }));
    expect(views[views.length - 1]?.reps).toBe(1);
    expect(views.some((w) => w.line?.words === TURN_BACK_WORDS)).toBe(true);
    expect(views.some((w) => w.line?.words === LOST_WORDS)).toBe(false);
    expect(views.flatMap((w) => (w.say === null ? [] : [w.say.words]))).toEqual([STILL_WORDS]);
  });

  it("held in a hand from the start: once it has moved 5 s in a row the set-up says \"Keep the phone still.\", once, and nothing counts", () => {
    const e = exercise("squat");
    const v = video("prisoner_squat_1");
    const frames = withLeadIn(v.video).frames;
    const t0 = frames[0]?.t ?? 0;
    const { views } = held(e, v, t0, 1_000_000);
    const at = (k: number): number => (frames[k]?.t ?? 0) - t0;
    expect(views.every((w) => w.stage === "setUp" && w.reps === 0)).toBe(true);
    // Moving from about its first quarter second; said from 5 s after that.
    expect(views.filter((_, k) => at(k) < 5000).some((w) => w.still)).toBe(false);
    expect(views.filter((_, k) => at(k) >= 5500).every((w) => w.still)).toBe(true);
    expect(views.flatMap((w) => (w.say === null ? [] : [w.say.words]))).toEqual([STILL_WORDS]);
  });

  it("while the person sets up, a phone being put in its place says nothing: the set-up's own words say where it stands", () => {
    const e = exercise("squat");
    const v = video("prisoner_squat_1");
    const frames = withLeadIn(v.video).frames;
    // Three seconds in the hand, then stood: moving 4.5 s in all, as Kd's own put-down was.
    const { views } = held(e, v, frames[0]?.t ?? 0, 3000);
    expect(views.slice(0, 10).every((w) => w.stage === "setUp")).toBe(true);
    expect(views.every((w) => !w.still && w.say?.words !== STILL_WORDS && w.line?.words !== STILL_WORDS)).toBe(true);
    // And then counts her squats.
    expect(views[views.length - 1]?.reps ?? 0).toBeGreaterThan(0);
  });
});

// The engine hunt's A1 (2026-11-29): after a Pause the member walks back from the phone in view, and their place holds them
// 3 s before the camera takes them again (Kd's ruled price against a stranger, `rulings/2026-11-25-52d-i.md`). The screen used
// to say "The camera can't see you." from the Resume on, and the squat begun in those 3 s was lost with no word. Her set seen
// further back (so that she fits on the picture at twice her size, near the phone), to her first counted squat; then the rest.
describe("back in place after a Pause (the engine hunt's A1)", () => {
  const e = exercise("squat");
  const frames = withLeadIn(furtherBack(video("prisoner_squat_1").video)).frames;
  const step = (frames[1]?.t ?? 0) - (frames[0]?.t ?? 0);
  const own = middleOf(frames);
  const aspect = frames[0]?.aspect ?? 1;
  const first = ((set) => frames.findIndex((f) => set.next(eventOf(f)).reps === 1))(new LiveSet(e.counts, e.camera, LATER));
  const stand = frames[first + 1];
  if (stand === undefined) throw new Error("no squat");
  /** Away from her place: the side of the picture with more room. */
  const aside = own.middle[0] / aspect < 0.5 ? 1 : -1;
  /** Her standing picture at `k` times her size, `dx` metres across from her place. */
  const near = (k: number, dx = 0): MovementFrame => placed([stand], aspect, [own.middle[0] + aside * dx * own.size, own.middle[1]], k * own.size)[0] ?? stand;
  const many = (ms: number, f: (i: number, n: number) => MovementFrame): MovementFrame[] => {
    const n = Math.round(ms / step);
    return Array.from({ length: n }, (_, i) => f(i, n));
  };
  /** Walking back from the phone: twice her size to her own over `ms`, `dx` metres across. */
  const walk = (ms: number, dx = 0): MovementFrame[] => many(ms, (i, n) => near(2 - (i + 1) / n, dx));
  const nobody = (ms: number): MovementFrame[] => many(ms, () => ({ ...stand, people: [] }));
  const standing = (ms: number, dx = 0): MovementFrame[] => many(ms, () => near(1, dx));
  /** The phone stood tilted 3 degrees otherwise after the gap (picked up and put back while paused). */
  const tilted = (f: MovementFrame): MovementFrame => ({ ...f, down: [Math.sin(Math.PI / 60), Math.cos(Math.PI / 60), 0] });

  interface Seen {
    readonly t: number;
    readonly w: LiveView;
  }
  /** Her set to its first counted squat, then `gap` ms with no answer (0: none), then `middle`, then the rest of her set
   *  (`rest` false: none); each answer's time and view, and the index of the first answer of `middle`. */
  function walked(middle: readonly MovementFrame[], gap: number, { rest = true, after = (f: MovementFrame) => f }: { rest?: boolean; after?: (f: MovementFrame) => MovementFrame } = {}): { seen: Seen[]; from: number } {
    const before = frames.slice(0, first + 1);
    let t = (before[before.length - 1]?.t ?? 0) + gap;
    const at = (f: MovementFrame): MovementFrame => {
      t = Math.round((t + step) * 10) / 10;
      return after({ ...f, t });
    };
    const played = [...before, ...[...middle, ...(rest ? frames.slice(first + 1) : [])].map(at)];
    const set = new LiveSet(e.counts, e.camera, LATER);
    return { seen: played.map((f) => ({ t: f.t, w: set.next(eventOf(f), { byHand: 0, target: null }) })), from: before.length };
  }
  const lines = (seen: readonly Seen[], words: string): Seen[] => seen.filter((s) => s.w.line?.words === words);
  const lostSaid = (seen: readonly Seen[]): Seen[] => seen.filter((s) => s.w.say?.kind === "lost");

  it("the worst thing first: with nobody in view the lost line and its voice come 2 s after she was last seen, as before; with a stranger 1.2 m beside her place and her gone, 6 s after the stranger is first seen", () => {
    const gone = walked(nobody(5000), 0, { rest: false });
    const lastSeen = gone.seen[gone.from - 1]?.t ?? 0;
    const firstLost = lines(gone.seen, LOST_WORDS)[0];
    expect(firstLost).toBeDefined();
    expect((firstLost?.t ?? 0) - lastSeen).toBeGreaterThanOrEqual(LOST_MS);
    expect((firstLost?.t ?? 0) - lastSeen).toBeLessThan(LOST_MS + step + 1);
    expect(gone.seen.slice(gone.from).filter((s) => s.t - lastSeen >= LOST_MS).every((s) => s.w.line?.words === LOST_WORDS)).toBe(true);
    expect(lostSaid(gone.seen).map((s) => s.t)).toEqual([firstLost?.t]);

    const stranger = walked(standing(9000, 1.2), 0, { rest: false });
    // The stranger's trunk on the picture, outside the 0.95 m her place holds.
    expect(near(1, 1.2).people.every((p) => [11, 12, 23, 24].every((k) => { const x = p.points[k]?.[0] ?? -1; return x > 0 && x < 1; }))).toBe(true);
    const seenFrom = stranger.seen[stranger.from]?.t ?? 0;
    const strangerLost = lines(stranger.seen, LOST_WORDS)[0];
    expect(strangerLost).toBeDefined();
    expect((strangerLost?.t ?? 0) - seenFrom).toBeGreaterThanOrEqual(WALK_BACK_MS);
    expect((strangerLost?.t ?? 0) - seenFrom).toBeLessThan(WALK_BACK_MS + step + 1);
    expect(stranger.seen.slice(stranger.from).filter((s) => s.t - seenFrom >= WALK_BACK_MS).every((s) => s.w.line?.words === LOST_WORDS)).toBe(true);
    expect(lostSaid(stranger.seen).map((s) => s.t)).toEqual([strangerLost?.t]);
    // Never told to stand still, never "back" (her set's own first ready, before the Pause, aside).
    expect(stranger.seen.slice(stranger.from).some((s) => s.w.line?.words === WAIT_WORDS || s.w.back)).toBe(false);
  });

  it("a Pause of 10 s, four answers of nobody, she walks back 3 s and stands in her place: never told the camera can't see her; \"Stand still where you started.\" while her place holds her, then \"back\" once; her next squats count", () => {
    const { seen, from } = walked([...nobody(4 * step), ...walk(3000), ...standing(4000)], 10_000);
    expect(lines(seen, LOST_WORDS)).toEqual([]);
    expect(lines(seen, TURN_BACK_WORDS)).toEqual([]);
    expect(lostSaid(seen)).toEqual([]);
    // Her set's first ready, before the Pause, is a "back" of its own (54a).
    const backs = seen.flatMap((s, k) => (s.w.back && k >= from ? [k] : []));
    expect(backs).toHaveLength(1);
    const back = backs[0] ?? -1;
    // The line says to stand still from the picture her place starts holding her to the one before it takes her: its 3 s.
    const waits = seen.flatMap((s, k) => (s.w.line?.words === WAIT_WORDS ? [k] : []));
    expect(waits.length).toBeGreaterThan(0);
    expect(waits).toEqual(Array.from({ length: waits.length }, (_, i) => (waits[0] ?? 0) + i));
    expect(waits[waits.length - 1]).toBe(back - 1);
    // Her place takes her after its 3 s, and "back" comes once the camera has had her `HAD_MS` more (the camera hunt's B2).
    const held = (seen[back]?.t ?? 0) - (seen[waits[0] ?? 0]?.t ?? 0);
    expect(held).toBeGreaterThanOrEqual(PERSON_LIMITS.takeOver + HAD_MS);
    expect(held).toBeLessThan(PERSON_LIMITS.takeOver + HAD_MS + 2 * step);
    expect(seen[back]?.w.line).toBeNull();
    // Nothing else at the foot from the Resume to then; and said aloud once, as the wait begins (54a: else she would take it
    // for a fault), nothing else.
    expect(seen.slice(from, back).every((s) => s.w.line === null || s.w.line.words === WAIT_WORDS)).toBe(true);
    expect(seen.slice(from, back + 1).flatMap((s) => (s.w.say === null ? [] : [[s.t, s.w.say.words, s.w.say.kind]]))).toEqual([[seen[waits[0] ?? 0]?.t, WAIT_WORDS, "waiting"]]);
    // The squats she does once taken all count: every one of her set.
    expect(seen[seen.length - 1]?.w.reps).toBe(3);
  });

  it("the same with the phone picked up and put back while paused (it stands 3 degrees otherwise): no \"Turn the phone back towards you.\" while she walks back; put back so far that she stands 1.3 m off her place, it comes 6 s after she is first seen, never the lost line", () => {
    const { seen, from } = walked([...nobody(4 * step), ...walk(3000), ...standing(4000)], 10_000, { after: tilted });
    expect(lines(seen, TURN_BACK_WORDS)).toEqual([]);
    expect(lines(seen, LOST_WORDS)).toEqual([]);
    expect(seen.slice(from).filter((s) => s.w.back)).toHaveLength(1);
    expect(lines(seen, WAIT_WORDS).length).toBeGreaterThan(0);
    expect(seen[seen.length - 1]?.w.reps).toBe(3);
    expect(from).toBeGreaterThan(0);

    const off = walked([...nobody(4 * step), ...walk(3000, 1.3), ...standing(6000, 1.3)], 10_000, { rest: false, after: tilted });
    const walkFrom = off.seen[off.from + 4]?.t ?? 0;
    const turn = lines(off.seen, TURN_BACK_WORDS)[0];
    expect(turn).toBeDefined();
    expect((turn?.t ?? 0) - walkFrom).toBeGreaterThanOrEqual(WALK_BACK_MS);
    expect((turn?.t ?? 0) - walkFrom).toBeLessThan(WALK_BACK_MS + step + 1);
    expect(lines(off.seen, LOST_WORDS)).toEqual([]);
    expect(lostSaid(off.seen)).toEqual([]);
    expect(off.seen.slice(off.from).some((s) => s.w.line?.words === WAIT_WORDS || s.w.back)).toBe(false);
  });

  it("a Pause with nobody in view after it: \"The camera can't see you.\" 2 s after the first answer, not at it", () => {
    const { seen, from } = walked(nobody(4000), 10_000, { rest: false });
    const resumed = seen[from]?.t ?? 0;
    expect(seen[from]?.w.line).toBeNull();
    expect(seen.filter((s) => s.t >= resumed && s.t - resumed < LOST_MS).every((s) => s.w.line === null && s.w.say === null)).toBe(true);
    const firstLost = lines(seen, LOST_WORDS)[0];
    expect((firstLost?.t ?? 0) - resumed).toBeGreaterThanOrEqual(LOST_MS);
    expect((firstLost?.t ?? 0) - resumed).toBeLessThan(LOST_MS + step + 1);
    expect(lostSaid(seen).map((s) => s.t)).toEqual([firstLost?.t]);
  });

  it("an answer that changes nothing after she is back (broken, or its clock gone back) is never \"back\" again", () => {
    const set = new LiveSet(e.counts, e.camera, LATER);
    const before = frames.slice(0, first + 1);
    for (const f of before) set.next(eventOf(f));
    let t = (before[before.length - 1]?.t ?? 0) + 10_000;
    let backAt: MovementFrame | null = null;
    for (const f of [...nobody(4 * step), ...walk(3000), ...standing(4000)]) {
      t = Math.round((t + step) * 10) / 10;
      const g = { ...f, t };
      if (set.next(eventOf(g)).back) {
        backAt = g;
        break;
      }
    }
    expect(backAt).not.toBeNull();
    if (backAt === null) return;
    expect(set.next({ ...eventOf(backAt), width: -1 }).back).toBe(false);
    expect(set.next(eventOf({ ...backAt, t: backAt.t - 100 })).back).toBe(false);
    expect(set.next(eventOf({ ...backAt, t: backAt.t + step })).back).toBe(false);
  });
});

// The camera hunt of 2026-12-01 (B2, B11): the short "go" says the camera can count now, once for each wait, and only once
// it has had the person half a second in a row; a line saying it does not have them stays until then.
describe("\"go\" only when the camera can count (the camera hunt's B2)", () => {
  const e = exercise("squat");
  const real = withLeadIn(video("prisoner_squat_1").video).frames;
  const step = (real[1]?.t ?? 0) - (real[0]?.t ?? 0);
  /** One answer: a picture, with its person found in it or with nobody. */
  interface Shot {
    readonly f: MovementFrame;
    readonly found: boolean;
  }
  /** Each answer's time and view, one picture a `step`, and the reps the set counted in all at its end (its last squat,
   *  held at the bottom as the video ends, is judged then). */
  function run(shots: readonly Shot[]): { t: number; w: LiveView }[] & { reps: number } {
    const set = new LiveSet(e.counts, e.camera, LATER);
    const views = shots.map((s, i) => {
      const t = i * step;
      return { t, w: set.next(eventOf({ ...s.f, t, people: s.found ? s.f.people : [] }), { byHand: 0, target: null }) };
    });
    return Object.assign(views, { reps: set.end().reps });
  }
  const filmed: Shot[] = real.map((f) => ({ f, found: true }));
  const firstRep = run(filmed).findIndex((x) => x.w.reps === 1);
  const stand = real[firstRep];
  if (stand === undefined) throw new Error("no squat");
  const n = (ms: number): number => Math.round(ms / step);
  /** Her standing picture at her first counted squat, with nobody found in it (out of the picture), or with her. */
  const gone = (ms: number): Shot[] => Array.from({ length: n(ms) }, () => ({ f: stand, found: false }));
  const still = (ms: number): Shot[] => Array.from({ length: n(ms) }, () => ({ f: stand, found: true }));
  /** Her set as filmed to its first counted squat, and after it. */
  const head = filmed.slice(0, firstRep + 1);
  const rest = filmed.slice(firstRep + 1);

  it("the worst thing first: out of the picture and found in one picture every 3 s for 21 s, \"go\" never sounds after the set's first, and \"The camera can't see you.\" stays all the while, said once", () => {
    const flicker: Shot[] = [];
    for (let k = 0; k < 7; k++) flicker.push(...gone(3000), { f: stand, found: true });
    const views = run([...head, ...flicker, ...gone(3000)]);
    const out = head.length;
    // The set's own first ready, before she stepped out, is its only "go" (seven before the hunt's fix).
    expect(views.filter((x) => x.w.back)).toHaveLength(1);
    expect(views.slice(out).filter((x) => x.w.back)).toEqual([]);
    const lostFrom = views.findIndex((x, k) => k >= out && x.w.line?.words === LOST_WORDS);
    expect(lostFrom).toBeGreaterThan(out);
    expect((views[lostFrom]?.t ?? 0) - (views[out - 1]?.t ?? 0)).toBeGreaterThanOrEqual(LOST_MS);
    expect((views[lostFrom]?.t ?? 0) - (views[out - 1]?.t ?? 0)).toBeLessThan(LOST_MS + step + 1);
    // Unbroken to the end: one picture now and then is not the person back (on and off seven times before the fix).
    expect(views.slice(lostFrom).every((x) => x.w.line?.words === LOST_WORDS)).toBe(true);
    expect(views.filter((x) => x.w.say?.kind === "lost").map((x) => x.t)).toEqual([views[lostFrom]?.t]);
  });

  it.each([500, 1000, 2000, 3500, 5000])("out 4 s, back and standing still %i ms, then her squats at once: the lost line until \"go\", \"go\" half a second after she is back, and every squat counts", (wait) => {
    const views = run([...head, ...gone(4000), ...still(wait), ...rest]);
    expect(views[head.length - 1]?.w.reps).toBe(1);
    const back = head.length + n(4000);
    const backAt = views[back]?.t ?? 0;
    const goes = views.flatMap((x, k) => (x.w.back && k > head.length ? [k] : []));
    expect(goes).toHaveLength(1);
    const go = goes[0] ?? -1;
    expect((views[go]?.t ?? 0) - backAt).toBeGreaterThanOrEqual(HAD_MS);
    expect((views[go]?.t ?? 0) - backAt).toBeLessThan(HAD_MS + step);
    expect(views.slice(back, go).every((x) => x.w.line?.words === LOST_WORDS)).toBe(true);
    expect(views[go]?.w.line).toBeNull();
    expect(views.reps).toBe(video("prisoner_squat_1").entry.reps);
  });

  it("a hold has its \"go\" when its position is first read: the L-sit, which never had one, once", () => {
    const { views } = play(exercise("l-sit"), video("l_sit_bars_1"));
    const ready = views.findIndex((w) => w.stage === "counting");
    expect(ready).toBeGreaterThan(0);
    expect(views.flatMap((w, k) => (w.back ? [k] : []))).toEqual([ready]);
  });
});

describe("the set's end", () => {
  it("the squat's summary is the server's own shape, holds the reps counted and nothing of the body", () => {
    const { set } = play(exercise("squat"), video("prisoner_squat_1"));
    const { reps, summary } = set.end();
    expect(summary).not.toBeNull();
    const parsed = engineSetSummarySchema.parse(summary);
    expect(parsed.reps).toBe(reps);
    expect(JSON.stringify(summary)).not.toMatch(/points|world|"x"|"y"/);
    // Asked again, the same: the last rep is judged once, and the set's end said once: her three squats' knees seen and
    // right, "Set complete. Great form." (54a).
    expect(set.end()).toMatchObject({ reps, summary, say: { words: "Set complete. Great form.", kind: "set complete", times: 0 } });
  });

  it("an exercise with no camera file of its own counts, and has no summary yet", () => {
    const { set } = play(exercise("lunge"), video("lunge_forward_kettlebell"));
    expect(set.end().summary).toBeNull();
  });

  it("the kettlebell goblet squat has its own camera file since 54k-i, and its set's summary with it", () => {
    const { set } = play(exercise("goblet"), video("goblet_squat_kettlebell_0"));
    expect(set.end().summary?.reps).toBe(1);
  });

  it("after the end nothing more is said, whatever the last picture said (round one, H1)", () => {
    const e = exercise("squat");
    const v = video("prisoner_squat_1");
    const set = new LiveSet(e.counts, e.camera, LATER);
    const frames = withLeadIn(v.video).frames;
    // The set ends right after the picture the coach says "Last one." at; the pictures already sent still arrive.
    const k = frames.findIndex((f) => set.next(eventOf(f), { byHand: 0, target: v.entry.reps ?? 0 }).say?.words === "Last one.");
    expect(k).toBeGreaterThan(0);
    expect(set.end().say?.words).toBe("Set complete. Great form.");
    const after = frames.slice(k + 1, k + 10).map((f) => set.next(eventOf(f), { byHand: 0, target: v.entry.reps ?? 0 }).say);
    expect(after.length).toBeGreaterThan(3);
    expect(after.every((say) => say === null)).toBe(true);
  });

  it("after the end, nothing more is counted", () => {
    const e = exercise("squat");
    const v = video("prisoner_squat_1");
    const set = new LiveSet(e.counts, e.camera, LATER);
    const frames = withLeadIn(v.video).frames;
    const half = Math.floor(frames.length / 2);
    for (const f of frames.slice(0, half)) set.next(eventOf(f));
    const at = set.end().reps;
    for (const f of frames.slice(half)) set.next(eventOf(f));
    expect(set.end().reps).toBe(at);
  });
});

// 54a, Kd 2026-12-01: "it should be said with the voice so that the user knows to not do any movement ... otherwise they would
// think it is a fault". A wait the camera makes before it can count is said on the screen and aloud, and the short "go" sound
// says when it can count.
describe("the camera waiting for the person to hold still (54a)", () => {
  const frame = (over: Partial<MatchFrame>): MatchFrame => ({ t: 0, state: "ready", count: 0, progress: null, seen: true, rep: null, turned: null, poised: true, sideOn: false, heelsHidden: false, unjudged: false, early: false, ...over });
  it.each([
    ["setting up, in the start position, not yet ready: waits", "setUp", frame({ state: "waiting" }), true, false, true],
    ["setting up, out of the start position (bent over, crouched): no, the set-up's words stay (round one, H2)", "setUp", frame({ state: "waiting", poised: false }), true, false, false],
    ["counting, between reps, turned past the limit but out of the start position: no", "counting", frame({ turned: MATCH_LIMITS.turned + 1, poised: false }), true, false, false],
    ["setting up, the drive not read (a foot or the hips out of view): no", "setUp", frame({ state: "waiting", seen: false }), true, false, false],
    ["setting up, nobody taken: no", "setUp", frame({ state: "waiting" }), false, false, false],
    ["setting up, the phone moving (its own line says so): no", "setUp", frame({ state: "waiting" }), true, true, false],
    ["counting, between reps, facing the way the camera read them standing: no", "counting", frame({ turned: 10 }), true, false, false],
    ["counting, between reps, turned just to the limit: no", "counting", frame({ turned: MATCH_LIMITS.turned }), true, false, false],
    ["counting, between reps, turned past the limit: waits", "counting", frame({ turned: MATCH_LIMITS.turned + 1 }), true, false, true],
    ["counting, in a rep (no way read): no", "counting", frame({ state: "rep", turned: null }), true, false, false],
    ["a hold (no rep's frame): no", "counting", null, true, false, false],
  ] as const)("%s", (_name, stage, match, seen, moving, waits) => {
    expect(waitsForStill(stage, match, seen, moving)).toBe(waits);
  });

  /** Each answer's view over a video as the camera runs it. */
  const viewsOf = (key: string, v: ProofVideo, frames = v.video.frames): { t: number; w: LiveView }[] => {
    const e = exercise(key);
    const set = new LiveSet(e.counts, e.camera, LATER);
    return withLeadIn({ ...v.video, frames }).frames.map((f) => ({ t: f.t, w: set.next(eventOf(f), { byHand: 0, target: null }) }));
  };

  it("a proper squat set: \"go\" once, at the answer the camera first reads her ready, and nothing said as she sets up", () => {
    const views = viewsOf("squat", video("prisoner_squat_1"));
    const ready = views.findIndex((x) => x.w.stage === "counting");
    const firstRep = views.findIndex((x) => x.w.reps === 1);
    expect(ready).toBeGreaterThan(0);
    expect(views.slice(0, firstRep + 1).flatMap((x, k) => (x.w.back ? [k] : []))).toEqual([ready]);
    expect(views.slice(0, ready + 1).filter((x) => x.w.say !== null || x.w.settling)).toEqual([]);
  });

  it("standing tall but bouncing on the spot as she sets up: from a second in her start position and not yet still, the set-up's words are \"Hold still so the camera can find you.\", said once; \"go\" the answer she is first read ready, and the words gone", () => {
    // No proof video holds such a wait: on every one, a person in the start position is read ready within a second. So her
    // own first picture, standing tall, bounces 4 cm up and down on the picture every tenth of a second for 3 s (her knees
    // and trunk as they are: in the start position, never still), then her set as filmed.
    const v = video("prisoner_squat_1");
    const real = withLeadIn(v.video).frames;
    const stand = real[0];
    if (stand === undefined) throw new Error("no picture");
    const step = (real[1]?.t ?? 0) - stand.t;
    const lift = 0.04 * middleOf(real).size;
    const bounce: MovementFrame[] = Array.from({ length: Math.round(3000 / step) }, (_, k) => {
      const dy = Math.floor(k / 3) % 2 === 0 ? lift : -lift;
      return { ...stand, t: stand.t + k * step, people: stand.people.map((pp) => ({ ...pp, points: pp.points.map(([x, y, z, vis, pres]) => [x, y + dy, z, vis, pres] as const) })) };
    });
    const frames = [...bounce, ...real.map((f) => ({ ...f, t: f.t + bounce.length * step }))];
    const e = exercise("squat");
    const live = new LiveSet(e.counts, e.camera, LATER);
    const views = frames.map((f) => ({ t: f.t, w: live.next(eventOf(f), { byHand: 0, target: null }) }));
    const waiting = views.flatMap((x, k) => (x.w.settling ? [k] : []));
    expect(waiting.length).toBeGreaterThan(0);
    const from = waiting[0] ?? 0;
    expect(views[from]?.t ?? 0).toBeGreaterThanOrEqual(SETTLE_MS);
    expect(views[from]?.w.stage).toBe("setUp");
    // Said once, as the wait begins; nothing else in the set-up.
    const ready = views.findIndex((x) => x.w.stage === "counting");
    expect(views.slice(0, ready + 1).flatMap((x) => (x.w.say === null ? [] : [[x.t, x.w.say.words, x.w.say.kind]]))).toEqual([[views[from]?.t, SETTLE_WORDS, "hold still"]]);
    // Ready once the bouncing stops, never while it goes on; "go" then, and the set-up's words gone.
    expect(views[ready]?.t ?? 0).toBeGreaterThanOrEqual(bounce.length * step);
    expect(views[ready]?.w.back).toBe(true);
    expect(views[ready]?.w.settling).toBe(false);
    expect(views.filter((x) => x.w.back).length).toBe(1);
    expect(views[views.length - 1]?.w.reps).toBe(v.entry.reps);
  });

  it("his own turns between squats (his dull floor and his raised phone, played whole, as filmed and twice as slowly): read again within a second of standing still, so nothing is said of a wait and \"go\" sounds only at the start", () => {
    const squat = readMovement("squat");
    const sets = [
      { file: "usual_v04", cut: [9.8, 23.2] as const, reps: 3 },
      { file: "usual_v11", cut: [1.3, 39] as const, reps: 10 },
    ];
    for (const { file, cut, reps } of sets) {
      const entry = MOVEMENT_VIDEOS.find((x) => x.file === `movement-points/${file}`);
      if (entry === undefined) throw new Error(file);
      const [v] = proofVideos([{ ...entry, cut, reps }]);
      if (v === undefined) throw new Error(file);
      for (const replay of [null, REPLAYS.find((r) => r.name === "twice as slow") ?? null]) {
        const frames = replay === null ? v.video.frames : replay.edit(v.video.frames, seedOf(v.video.label, replay.name), countedTimes(squat, v.video));
        const views = viewsOf("squat", v, frames);
        const name = `${file} ${replay?.name ?? "as filmed"}`;
        expect([name, views.filter((x) => x.w.settling || x.w.line?.words === SETTLE_WORDS).length, views.filter((x) => x.w.back).length]).toEqual([name, 0, 1]);
        expect([name, views[views.length - 1]?.w.reps]).toEqual([name, reps]);
      }
    }
  });
});

// 54a, Kd 2026-12-01: "the coach should advice the user how to do the exercises any way" · "a human coach would also give
// encouragements".
// The review of 54b, H2: the squat jack is counted only facing the phone. Side on, every proper jack would be another
// movement with no word, so a person in their start position side on is told to turn before the set, on the screen and
// aloud (Kd, 2026-12-01: every wait the camera makes before it can count is said aloud).
describe("a squat jack set up side on: told to turn to face the phone (the review of 54b, H2)", () => {
  /** No proof video holds a set begun side on, so the person's own first picture, standing, is squeezed across the picture
   *  to 0.3 of itself about the hips' middle for 3 s (the hips' line then shows 0.3 of itself: side on), then the set as
   *  filmed. */
  const sideOnFirst = (v: ProofVideo): { side: MovementFrame[]; step: number; frames: MovementFrame[] } => {
    const real = withLeadIn(v.video).frames;
    const stand = real[0];
    const person = stand?.people[0];
    if (stand === undefined || person === undefined) throw new Error("no picture");
    const step = (real[1]?.t ?? 0) - stand.t;
    const hips = [23, 24].map((i) => person.points[i]?.[0] ?? 0.5);
    const mid = ((hips[0] ?? 0.5) + (hips[1] ?? 0.5)) / 2;
    const side: MovementFrame[] = Array.from({ length: Math.round(3000 / step) }, (_, k) => ({
      ...stand,
      t: stand.t + k * step,
      people: stand.people.map((pp) => ({ ...pp, points: pp.points.map(([x, y, z, vis, pres]) => [mid + (x - mid) * 0.3, y, z, vis, pres] as const) })),
    }));
    return { side, step, frames: [...side, ...real.map((f) => ({ ...f, t: f.t + side.length * step }))] };
  };
  const frame = (over: Partial<MatchFrame>): MatchFrame => ({ t: 0, state: "waiting", count: 0, progress: null, seen: true, rep: null, turned: null, poised: false, sideOn: true, heelsHidden: false, unjudged: false, early: false, ...over });
  it.each([
    ["in the start position, side on, the phone standing: waits for them to turn", frame({}), true, false, true],
    ["facing the phone: no", frame({ sideOn: false, poised: true }), true, false, false],
    ["side on, nobody taken: no", frame({}), false, false, false],
    ["side on, the phone moving (its own line says so): no", frame({}), true, true, false],
    ["side on between reps, counting: waits", frame({ state: "ready", count: 2 }), true, false, true],
    ["in a rep: no", frame({ state: "rep", sideOn: false }), true, false, false],
    ["a hold (no rep's frame): no", null, true, false, false],
  ] as const)("%s", (_name, match, seen, moving, waits) => {
    expect(waitsToFace(match, seen, moving)).toBe(waits);
  });

  it("standing side on for 3 s as he sets up, then his set facing the phone: from a second in, the set-up's words are \"Turn to face the phone.\", said once; never ready while side on; \"go\" as he faces it, and all five jacks counted", () => {
    const v = video("squat_jack_1");
    const { side, step, frames } = sideOnFirst(v);
    const e = exercise("squat-jack");
    const live = new LiveSet(e.counts, e.camera, LATER);
    const views = frames.map((f) => ({ t: f.t, w: live.next(eventOf(f), { byHand: 0, target: null }) }));
    const facing = views.flatMap((x, k) => (x.w.facing ? [k] : []));
    expect(facing.length).toBeGreaterThan(0);
    const from = facing[0] ?? 0;
    expect(views[from]?.t ?? 0).toBeGreaterThanOrEqual(FACE_MS);
    expect(views[from]?.w.stage).toBe("setUp");
    // Never ready while side on; said once, as the wait begins, and nothing else in the set-up (a later set: no how-to).
    const ready = views.findIndex((x) => x.w.stage === "counting");
    expect(views[ready]?.t ?? 0).toBeGreaterThanOrEqual(side.length * step);
    expect(views.slice(0, ready + 1).flatMap((x) => (x.w.say === null ? [] : [[x.t, x.w.say.words, x.w.say.kind]]))).toEqual([[views[from]?.t, FACE_WORDS, "face the phone"]]);
    expect(views[ready]?.w.back).toBe(true);
    expect(views[ready]?.w.facing).toBe(false);
    expect(views.filter((x) => x.w.back).length).toBe(1);
    expect(views.filter((x) => x.w.stage === "counting").some((x) => x.w.facing || x.w.line?.words === FACE_WORDS)).toBe(false);
    expect(views[views.length - 1]?.w.reps).toBe(v.entry.reps);
  });

  it("his squat jacks as filmed (the second man stands half turned, 0.56, and opens to the phone at the bottom), her squat jumps filmed side on, and her squat set up side on under the squat, never hear it", () => {
    const heardFace = (key: string, frames: readonly MovementFrame[]): number => {
      const e = exercise(key);
      const live = new LiveSet(e.counts, e.camera, LATER);
      return frames.filter((f) => {
        const w = live.next(eventOf(f), { byHand: 0, target: null });
        return w.facing || w.say?.kind === "face the phone";
      }).length;
    };
    expect([
      heardFace("squat-jack", withLeadIn(video("squat_jack_1").video).frames),
      heardFace("squat-jack", withLeadIn(video("squat_jack_2").video).frames),
      heardFace("squat-jump", withLeadIn(video("squat_jump_1").video).frames),
      heardFace("squat", sideOnFirst(video("prisoner_squat_1")).frames),
    ]).toEqual([0, 0, 0, 0]);
  });
});

describe("a calf raise faced straight on: told on the screen to turn a little to one side (54h's review, H3)", () => {
  const frame = (over: Partial<MatchFrame>): MatchFrame => ({ t: 0, state: "waiting", count: 0, progress: null, seen: false, rep: null, turned: null, poised: false, sideOn: false, heelsHidden: true, unjudged: false, early: false, ...over });
  it.each([
    ["in the start position, facing the phone squarely, the phone standing: waits for them to turn a little", frame({}), true, false, true],
    ["turned a little, the heels read: no", frame({ heelsHidden: false, poised: true, seen: true }), true, false, false],
    ["nobody taken: no", frame({}), false, false, false],
    ["the phone moving (its own line says so): no", frame({}), true, true, false],
    ["between reps, counting: waits", frame({ state: "ready", count: 2 }), true, false, true],
    ["in a rep: no", frame({ state: "rep" }), true, false, false],
    ["a hold (no rep's frame): no", null, true, false, false],
  ] as const)("%s", (_name, match, seen, moving, waits) => {
    expect(waitsToTurnAside(match, seen, moving)).toBe(waits);
  });

  it("the dumbbell calf raise filmed straight from the front: from a second in, the set-up's words are the turn; nothing counted, no rep called short, and the coach silent, no recorded line saying it", () => {
    const e = exercise("dumbbell-calf-raise");
    const live = new LiveSet(e.counts, e.camera, LATER);
    const views = withLeadIn(video("fresh_calf_raise_dumbbell_2").video).frames.map((f) => ({ t: f.t, w: live.next(eventOf(f), { byHand: 0, target: null }) }));
    const aside = views.flatMap((x, k) => (x.w.aside ? [k] : []));
    expect(aside.length).toBeGreaterThan(0);
    const from = aside[0] ?? 0;
    expect(views[from]?.t ?? 0).toBeGreaterThanOrEqual(ASIDE_MS);
    expect(views[from]?.w.stage).toBe("setUp");
    expect(ASIDE_WORDS).toBe("Turn a little to one side so the camera can see your heels.");
    expect(ASIDE_WORDS.length).toBeLessThanOrEqual(80);
    expect(views.flatMap((x) => (x.w.say === null ? [] : [x.w.say.words]))).toEqual([]);
    expect(views.flatMap((x) => (x.w.line === null || x.w.line.words === ASIDE_WORDS ? [] : [x.w.line.words]))).toEqual([]);
    expect(views[views.length - 1]?.w.reps).toBe(0);
  });

  it("her dumbbell calf raises from the reference's place, a little turned, are never told to turn, and all four count", () => {
    const e = exercise("dumbbell-calf-raise");
    const live = new LiveSet(e.counts, e.camera, LATER);
    const views = withLeadIn(video("fresh_calf_raise_dumbbell_1").video).frames.map((f) => live.next(eventOf(f), { byHand: 0, target: null }));
    expect([views.some((w) => w.aside || w.line?.words === ASIDE_WORDS), views[views.length - 1]?.reps]).toEqual([false, 4]);
  });
});

describe("the coach's how-to and encouragement (54a)", () => {
  /** Every line said over a set, with its kind; `set`, its number within its exercise. */
  const heard = (key: string, file: string, set: number, target: number | null): { t: number; words: string; kind: string; line: string | null }[] => {
    const e = exercise(key);
    const live = new LiveSet(e.counts, e.camera, set);
    return withLeadIn(video(file).video).frames.flatMap((f) => {
      const w = live.next(eventOf(f), { byHand: 0, target });
      return w.say === null ? [] : [{ t: f.t, words: w.say.words, kind: w.say.kind, line: w.line?.words ?? null }];
    });
  };

  it("the first set: the exercise's how-to, once, as she sets up, before anything else; a later set never hears it", () => {
    const first = heard("prisoner-squat", "prisoner_squat_2", 1, null);
    const later = heard("prisoner-squat", "prisoner_squat_2", 2, null);
    expect(first[0]).toMatchObject({ t: 0, words: "Hands behind your head, elbows wide. Push your hips back, chest up.", kind: "how to" });
    expect(first.slice(1)).toEqual(later);
    expect(later.some((x) => x.kind === "how to")).toBe(false);
  });

  it("an exercise with no camera file has no how-to yet: its first set says nothing as it sets up", () => {
    expect(heard("lunge", "lunge_forward_kettlebell", 1, null).some((x) => x.kind === "how to")).toBe(false);
  });

  it("the L-Sit, a hold, says the how-to its movement's file gives as its first set sets up, once, and no other set does (54q-ii)", () => {
    const said = [1, 2].map((set) => heard("l-sit", "l_sit_bars_1", set, null).filter((x) => x.kind === "how to").map((x) => x.words));
    expect(said).toEqual([["Hands on the bars, arms straight, shoulders down. Lift both legs straight out in front of you and hold them level."], []]);
  });

  it("the kettlebell goblet squat says its how-to, in Kd's recorded words, as its first set sets up (54k-i)", () => {
    expect(heard("goblet", "goblet_squat_kettlebell_0", 1, null).filter((x) => x.kind === "how to").map((x) => x.words)).toEqual([
      "Hold the bell close to your chest. Squat down with your elbows inside your knees.",
    ]);
  });

  it("three squats whose knees the camera saw right, no target: \"Good form. Keep it up.\" after the third, said and shown at the foot", () => {
    const said = heard("squat", "prisoner_squat_2", LATER, null);
    expect(said.map((x) => [x.words, x.line])).toEqual([["Good form. Keep it up.", "Good form. Keep it up."]]);
  });

  it("the squat jump, whose form the camera does not check, never hears praise, nor great form at its end", () => {
    const e = exercise("squat-jump");
    const v = video("squat_jump_3");
    const live = new LiveSet(e.counts, e.camera, LATER);
    const kinds = withLeadIn(v.video).frames.flatMap((f) => live.next(eventOf(f), { byHand: 0, target: null }).say?.kind ?? []);
    expect(kinds.filter((k) => k === "good form")).toEqual([]);
    expect(live.end().say?.words).toBe("Set complete.");
  });

  it("\"Set complete. Great form.\" only for a count that is the camera's alone: the same three squats with the count changed by hand end \"Set complete.\" (the camera hunt's B7)", () => {
    const e = exercise("squat");
    const ending = (byHand: boolean): string | undefined => {
      const live = new LiveSet(e.counts, e.camera, LATER);
      for (const f of withLeadIn(video("prisoner_squat_2").video).frames) live.next(eventOf(f), { byHand: 0, target: null });
      return live.end(byHand).say?.words;
    };
    expect(ending(false)).toBe("Set complete. Great form.");
    expect(ending(true)).toBe("Set complete.");
  });

  it("65i-a: never \"Great form.\" beside a form score the screen grades under Great: four plate goblet squats with no mistake seen, the last two drawn four tenths less deep", () => {
    const e = exercise("plate-goblet-squat");
    if (!("movement" in e.counts)) throw new Error("counted in reps");
    const { movement } = e.counts;
    const v = video("fresh_goblet_squat_plate").video;
    const reps = runMovement(movement, v).reps.filter((r) => r.verdict === "counted");
    const ending = (set: Video) => {
      const live = new LiveSet(e.counts, e.camera, LATER);
      for (const f of withLeadIn(set).frames) live.next(eventOf(f), { byHand: 0, target: null });
      const { reps: n, summary, say } = live.end();
      return { n, score: summary?.avgFormScore ?? null, mistakes: summary?.faultCounts, words: say?.words };
    };
    const as = ending(v);
    expect(as).toEqual({ n: 4, score: 100, mistakes: {}, words: "Set complete. Great form." });
    const fading = (share: number) => ending(reps.slice(2).reduce((set, r) => shallower(movement, set, [r], share), v));
    const faded = fading(0.6);
    expect([faded.n, faded.mistakes, faded.words]).toEqual([4, {}, "Set complete."]);
    expect(faded.score).toBeLessThan(80);
    // Graded "Great", from 80 to 89, the coach still says so.
    const less = fading(0.7);
    expect([less.n, less.mistakes, less.words]).toEqual([4, {}, "Set complete. Great form."]);
    expect(less.score).toBeGreaterThanOrEqual(80);
    expect(less.score).toBeLessThan(90);
  });
});
