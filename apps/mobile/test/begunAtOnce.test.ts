import type { MovementFrame } from "@app/shared";
import { describe, expect, it } from "vitest";
import { proofVideos, withLeadIn, type ProofVideo } from "../../../packages/movement/scripts/movementCheck";
import { MOVEMENT_VIDEOS } from "../../../packages/movement/scripts/movementVideos";
import { CAMERA_EXERCISES, type CameraExercise } from "../src/camera/cameraExercises";
import { EARLY_AGAIN_MS, EARLY_MOST_MS, EARLY_SHOWN_MS, LiveSet, SETTLE_WORDS, type LiveView } from "../src/camera/liveSet";
import type { PoseEvent } from "../src/camera/poseFrame";
import { HOW_TO_MS } from "../src/camera/setUpGuide";

// Somebody who walks back from the phone and begins at once, before the camera has read them standing still (ROADMAP 53o; Kd,
// 2026-12-22): none of those reps count, and until now they heard no reason for 20 s. On real people's kept videos, played to the
// screen's own pieces as cameraLive.test.ts does.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: tell somebody whose reps count to stop and hold still, in the middle of a lift.
// That comes first.

const EARTH = 9.81;
const eventOf = (f: MovementFrame, spin?: readonly number[]): PoseEvent => {
  const down = f.down ?? [0, 1, 0];
  return {
    t: 1_000 + f.t,
    width: 480 * f.aspect,
    height: 480,
    gravity: [down[0] * EARTH, down[1] * EARTH, -down[2] * EARTH],
    turn: 0,
    ...(spin === undefined ? {} : { spin }),
    people: f.people.map((p) => ({ points: p.points.flat(), world: p.world === null ? [] : p.world.flat() })),
  };
};
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => v.movement !== null && (v.reps ?? 0) > 0));
const BY_MOVEMENT = new Map<string, CameraExercise>();
for (const e of CAMERA_EXERCISES) {
  const named = e.camera?.movement ?? null;
  if (named !== null && !BY_MOVEMENT.has(named)) BY_MOVEMENT.set(named, e);
}
const PROPER = VIDEOS.flatMap((v) => {
  const e = v.entry.movement === null ? undefined : BY_MOVEMENT.get(v.entry.movement);
  return e === undefined ? [] : [[v.video.label, e, v] as const];
});
const one = (label: string): { e: CameraExercise; frames: MovementFrame[]; v: ProofVideo } => {
  const found = PROPER.find(([l]) => l === label);
  if (found === undefined) throw new Error(label);
  // Fifteen pictures a second, about what a phone reads.
  return { e: found[1], v: found[2], frames: found[2].video.frames.filter((_, i) => i % 2 === 0) };
};

interface Seen {
  t: number;
  w: LiveView;
}
/** A later set of its exercise: no how-to owed, nor where the phone goes. */
function play(e: CameraExercise, frames: readonly MovementFrame[], speaking: (t: number) => boolean = () => false, spin?: (t: number) => readonly number[]): Seen[] {
  const live = new LiveSet(e.counts, e.camera, 2, false, undefined, { needs: e.needs, spot: e.spot, ...(e.side === undefined ? {} : { side: e.side }), sayPlace: false });
  const start = frames[0]?.t ?? 0;
  return frames.map((f) => ({ t: f.t - start, w: live.next(eventOf(f, spin?.(f.t - start)), { byHand: 0, target: null, speaking: speaking(f.t - start) }) }));
}
const asked = (views: readonly Seen[]): Seen[] => views.filter(({ w }) => w.say?.kind === "hold still");
const shows = (w: LiveView): boolean => (w.stage === "setUp" ? w.settling : w.line?.words === SETTLE_WORDS);
const last = (views: readonly Seen[]): number => views[views.length - 1]?.w.reps ?? 0;
/** Pictures one after another, a step between. */
const joined = (...parts: (readonly MovementFrame[])[]): MovementFrame[] => {
  const out: MovementFrame[] = [];
  let t = 0;
  for (const part of parts) {
    const [a, b] = part;
    const end = part[part.length - 1];
    if (a === undefined || end === undefined) continue;
    const step = b === undefined ? 66 : b.t - a.t;
    out.push(...part.map((f) => ({ ...f, t: t + f.t - a.t })));
    t += end.t - a.t + step;
  }
  return out;
};
const held = (f: MovementFrame, ms: number): MovementFrame[] => Array.from({ length: Math.round(ms / 66) }, (_, k) => ({ ...f, t: k * 66 }));

/** The set, and the person still in view for a second after their last rep. */
const stopped = (frames: readonly MovementFrame[]): MovementFrame[] => joined(frames, held(frames[frames.length - 1] ?? { t: 0, aspect: 1, down: null, people: [] }, 1_000));

describe("the worst thing: nobody whose reps count is told to hold still", () => {
  it("every kept proper set, of every movement, standing still first: never, on the screen or aloud, but two", () => {
    expect(PROPER.length).toBeGreaterThan(170);
    const told = PROPER.flatMap(([label, e, v]) => {
      const views = play(e, withLeadIn(v.video).frames);
      return asked(views).length > 0 || views.some(({ w }) => shows(w)) ? [`${label}: ${String(last(views))}`] : [];
    });
    // A man in his start position for a whole second before he is still enough to be read (54a's own wait, as before this job); and a man
    // lying down, of whose reps the camera counts none however he begins.
    expect(told).toEqual(["curl_incline_dumbbell_6: 1", "triceps_extension_lying_ez: 0"]);
  }, 180_000);

  it("begun at once: never once a rep has counted, nor while one is under way", () => {
    const told = PROPER.flatMap(([label, e]) => (play(e, one(label).frames).some(({ w }) => w.reps > 0 && (shows(w) || w.say?.kind === "hold still")) ? [label] : []));
    expect(told).toEqual([]);
  }, 180_000);
});

describe("begun at once, never standing still first", () => {
  it("every kept proper set of two reps or more that counts, standing still first, and begun at once counts none: told to hold still, but two", () => {
    const untold = PROPER.filter(([, , v]) => (v.entry.reps ?? 0) >= 2).flatMap(([label, e, v]) => {
      const views = play(e, stopped(one(label).frames));
      return last(views) === 0 && asked(views).length === 0 && last(play(e, withLeadIn(v.video).frames)) > 0 ? [label] : [];
    });
    // A jerk already under way as the camera first sees her; and a man in his split stance, whom it never sees stand: he is told how to
    // do it instead (53n).
    expect(untold).toEqual(["push_jerk_barbell_2 1.53-4.6 s", "fresh_split_squat_smith_2"]);
  }, 180_000);

  // Five squats with no pause at the top; then he holds still, and squats on.
  const { e, frames } = one("prisoner_squat_3");
  const first = frames[0];
  if (first === undefined) throw new Error("no picture");

  it("five squats, none counted: the screen and the coach say to hold still as the first ends, in the same words, once", () => {
    const views = play(e, frames);
    expect(last(views)).toBe(0);
    const [said, ...more] = asked(views);
    expect(more).toEqual([]);
    expect(said?.w.say?.words).toBe(SETTLE_WORDS);
    expect(said?.t).toBeGreaterThan(1_500);
    expect(said?.t).toBeLessThan(4_000);
    expect(said?.w.settling).toBe(true);
    expect(views.filter(({ t }) => t < (said?.t ?? 0)).some(({ w }) => w.settling)).toBe(false);
  });

  it("told, he holds still: \"go\" once, as the words end, and every squat from there counts one by one", () => {
    const n = frames.findIndex((_, i) => asked(play(e, frames.slice(0, i + 1))).length > 0);
    const at = frames[n];
    if (at === undefined) throw new Error("never told");
    const pause = held(first, 3_500);
    const views = play(e, joined(frames.slice(0, n + 1), pause, stopped(frames)));
    const said = asked(views);
    expect(said).toHaveLength(1);
    const go = views.filter(({ w }) => w.back);
    expect(go).toHaveLength(1);
    const wait = (go[0]?.t ?? 0) - (said[0]?.t ?? 0);
    // Never under the words, and not long after them.
    expect(wait).toBeGreaterThanOrEqual(EARLY_SHOWN_MS);
    expect(wait).toBeLessThan(EARLY_SHOWN_MS + 200);
    const shown = views.filter(({ w }) => shows(w));
    expect(shown[0]?.t).toBe(said[0]?.t);
    expect((shown[shown.length - 1]?.t ?? 0) < (go[0]?.t ?? 0)).toBe(true);
    // One at a time: the reps before the "go" are never added.
    const steps = views.map(({ w }) => w.reps).filter((r, k, all) => k > 0 && r !== all[k - 1]);
    expect(steps).toEqual([1, 2, 3, 4, 5]);
  });

  it("the voice busy with something else: on the screen at once, aloud when it is quiet, never lost behind the other line", () => {
    const quietAt = 6_000;
    const views = play(e, frames, (t) => t < quietAt);
    const shown = views.find(({ w }) => w.settling);
    const said = asked(views);
    expect(shown?.t).toBeLessThan(4_000);
    expect(said).toHaveLength(1);
    expect(said[0]?.t).toBeGreaterThanOrEqual(quietAt);
    expect(said[0]?.t).toBeLessThan(quietAt + 100);
  });

  it("they never hold still and squat on: said again at the end of a rep, not sooner than ten seconds after", () => {
    const views = play(e, joined(frames, frames, frames));
    const said = asked(views).map(({ t }) => t);
    expect(said.length).toBeGreaterThan(1);
    said.slice(1).forEach((t, k) => {
      expect(t - (said[k] ?? 0)).toBeGreaterThanOrEqual(EARLY_AGAIN_MS);
    });
  });

  it("one squat, then they walk out of the picture: the words do not stay", () => {
    const n = frames.findIndex((_, i) => asked(play(e, frames.slice(0, i + 1))).length > 0);
    const away = held({ ...first, people: [] }, 4_000);
    const views = play(e, joined(frames.slice(0, n + 1), away));
    expect(views[views.length - 1]?.w.settling).toBe(false);
  });

  it("one squat, then they stay crouched, seen all the while: the words are gone after eight seconds", () => {
    const n = frames.findIndex((_, i) => asked(play(e, frames.slice(0, i + 1))).length > 0);
    // Crouched over a bag, say: seen all the while, and never back in the start position.
    const low = frames[n - 15];
    if (low === undefined) throw new Error("no picture");
    const views = play(e, joined(frames.slice(0, n + 1), held(low, 14_000)));
    const said = asked(views)[0]?.t ?? 0;
    expect(views.filter(({ t, w }) => t > said + EARLY_MOST_MS + 200 && w.settling)).toEqual([]);
  });
});

describe("the phone knocked in the middle of a set that counted", () => {
  it("the reps go on with no pause: told at the foot to hold still, the count as it was, and never how to do it", () => {
    const { e, frames, v } = one("prisoner_squat_3");
    const first = frames[0];
    if (first === undefined) throw new Error("no picture");
    const all = joined(held(first, 1_000), frames, frames);
    const join = 1_000 + (frames[frames.length - 1]?.t ?? 0) - first.t;
    const views = play(e, all, undefined, (t) => (t >= join - 200 && t < join + 200 ? [0.1, 0.1, 0.1] : [0, 0, 0]));
    const before = views.filter(({ t }) => t < join - 300);
    // His last squat is not over yet as the phone is knocked.
    const counted = (v.entry.reps ?? 0) - 1;
    expect(last(before)).toBe(counted);
    expect(asked(before)).toEqual([]);
    const after = views.filter(({ t }) => t > join);
    expect(asked(after)).toHaveLength(1);
    expect(asked(after)[0]?.w.stage).toBe("counting");
    expect(asked(after)[0]?.w.line?.words).toBe(SETTLE_WORDS);
    expect(last(after)).toBe(counted);
  });
});

describe("another movement than the exercise, begun at once", () => {
  it("once the coach says how to do the exercise, the screen shows that and never \"Hold still\" over it", () => {
    let howTos = 0;
    for (const [label, , v] of PROPER.filter(([, , x]) => (x.entry.reps ?? 0) >= 3)) {
      for (const [name, e] of [...BY_MOVEMENT].filter(([m]) => ["squat", "curl", "overhead-press"].includes(m))) {
        if (name === v.entry.movement) continue;
        const views = play(e, one(label).frames);
        const how = views.find(({ w }) => w.say?.kind === "how to");
        if (how === undefined) continue;
        howTos += 1;
        const during = views.filter(({ t }) => t >= how.t && t < how.t + HOW_TO_MS);
        // Once the camera reads them ready and turned, or waiting a second in the start position, its own wait is said as before.
        expect([label, name, during[0]?.w.settling, during[0]?.w.line?.words === SETTLE_WORDS]).toEqual([label, name, false, false]);
        expect([label, name, asked(during).length]).toEqual([label, name, 0]);
      }
    }
    expect(howTos).toBeGreaterThan(50);
  }, 180_000);
});
