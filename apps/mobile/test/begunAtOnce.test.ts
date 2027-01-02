import type { MovementFrame } from "@app/shared";
import { middleOf } from "../../../packages/movement/test/helpers/people";
import { describe, expect, it } from "vitest";
import { proofVideos, withLeadIn, type ProofVideo } from "../../../packages/movement/scripts/movementCheck";
import { MOVEMENT_VIDEOS } from "../../../packages/movement/scripts/movementVideos";
import { CAMERA_EXERCISES, type CameraExercise } from "../src/camera/cameraExercises";
import { EARLY_AGAIN_MS, EARLY_MOST_MS, LiveSet, SETTLE_WORDS, type LiveView } from "../src/camera/liveSet";
import { CameraSet } from "@app/movement";
import { frameOf, type PoseEvent } from "../src/camera/poseFrame";
import { ASKED_MS, BY_HAND_WORDS, HOW_TO_MS, NO_REPS_SHOWN_MS } from "../src/camera/setUpGuide";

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

/** This many pictures a second of a kept set, about what a phone reads. */
const at = (v: ProofVideo, rate: number): MovementFrame[] => {
  let next = Number.NEGATIVE_INFINITY;
  return v.video.frames.filter((f) => {
    if (f.t < next - 1) return false;
    next = Math.max(next === Number.NEGATIVE_INFINITY ? f.t + 1000 / rate : next + 1000 / rate, f.t);
    return true;
  });
};
/** The coach's line takes 2.21 s to say (`heard.json`). */
const SPOKEN = 2_210;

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
    // A man in his start position for a whole second before he is still enough to be read (54a's own wait, as before this job); and the face
    // puller filmed from straight behind (54o-ii), whose reps the camera cannot count from there.
    expect(told).toEqual(["curl_incline_dumbbell_6: 1", "face_pull_3 0-8.3 s: 0"]);
  }, 180_000);

  // Round one, H1: most people pause for a moment after their first rep, and the camera finds them there by itself.
  it.each([8, 15])("begun at once, %i pictures a second, with no pause added: whoever is told as a rep begins is not found by the camera within a second, the words go as it finds them, and \"go\" is never under them", (rate) => {
    const wrong: string[] = [];
    let told = 0;
    for (const [label, e, v] of PROPER) {
      let until = Number.NEGATIVE_INFINITY;
      const live = new LiveSet(e.counts, e.camera, 2, false, undefined, { needs: e.needs, spot: e.spot, ...(e.side === undefined ? {} : { side: e.side }), sayPlace: false });
      const frames = stopped(at(v, rate));
      // Told for a rep begun unread, and not for 54a's own wait: a whole second in the start position, not yet still.
      const engine = new CameraSet(e.counts);
      const begun: number[] = [];
      let holding = false;
      const views = frames.map((f): Seen => {
        // The voice as the phone has it: busy until the clip ends, or is stopped.
        const w = live.next(eventOf(f), { byHand: 0, target: null, speaking: f.t < until });
        if (w.hush) until = f.t;
        if (w.back && holding && f.t < until) wrong.push(`${label}: go under the words`);
        if (w.say !== null) {
          holding = w.say.kind === "hold still";
          until = f.t + SPOKEN;
        }
        const frame = frameOf(eventOf(f), f.t);
        if (frame !== null && engine.next(frame).match?.early === true && w.settling) begun.push(f.t);
        return { t: f.t, w };
      });
      const [from] = begun;
      if (from === undefined) continue;
      told += 1;
      const found = views.find(({ t, w }) => t >= from && w.stage === "counting");
      if (found !== undefined && found.t - from < 1_000) wrong.push(`${label}: found ${String(Math.round(found.t - from))} ms after it`);
      if (found !== undefined && shows(found.w)) wrong.push(`${label}: still shown`);
    }
    expect(told).toBeGreaterThan(12);
    // One of them all, at eight a second: a curler whose arm is read hanging still half a second after his next curl seemed to begin.
    expect(wrong).toEqual(rate === 8 ? ["curl_incline_dumbbell_2: found 500 ms after it"] : []);
  }, 240_000);
});

describe("begun at once, never standing still first", () => {
  it("every kept proper set of two reps or more that counts, standing still first, and begun at once is never read standing: told to hold still, but two", () => {
    const untold = PROPER.filter(([, , v]) => (v.entry.reps ?? 0) >= 2).flatMap(([label, e, v]) => {
      const views = play(e, stopped(one(label).frames));
      return !views.some(({ w }) => w.stage === "counting") && asked(views).length === 0 && last(play(e, withLeadIn(v.video).frames)) > 0 ? [label] : [];
    });
    // A jerk already under way as the camera first sees her; and a man in his split stance, whom it never sees stand: he is told how to
    // do it instead (53n).
    expect(untold).toEqual(["push_jerk_barbell_2 1.53-4.6 s", "fresh_split_squat_smith_2"]);
  }, 180_000);

  // Five squats with no pause at the top; then he holds still, and squats on.
  const { e, frames } = one("prisoner_squat_3");
  const first = frames[0];
  if (first === undefined) throw new Error("no picture");

  it("five squats, none counted: the screen and the coach say to hold still as the second begins, in the same words, once", () => {
    const views = play(e, frames);
    expect(last(views)).toBe(0);
    const [said, ...more] = asked(views);
    expect(more).toEqual([]);
    expect(said?.w.say?.words).toBe(SETTLE_WORDS);
    expect(said?.t).toBeGreaterThan(1_500);
    expect(said?.t).toBeLessThan(5_000);
    expect(said?.w.settling).toBe(true);
    expect(views.filter(({ t }) => t < (said?.t ?? 0)).some(({ w }) => w.settling)).toBe(false);
  });

  it("one squat and a moment's pause: the camera finds him by itself, nothing is said, \"go\" once, and the next squats count", () => {
    const n = frames.findIndex((f) => f.t - first.t >= 3_550);
    const views = play(e, joined(frames.slice(0, n), held(first, 600), stopped(frames)));
    expect(asked(views)).toEqual([]);
    expect(views.some(({ w }) => shows(w))).toBe(false);
    expect(views.filter(({ w }) => w.back)).toHaveLength(1);
    expect(last(views)).toBe(5);
  });

  it("told, he finishes that squat and holds still: \"go\" once, the words gone with it, and every squat from there counts one by one", () => {
    const n = frames.findIndex((_, i) => asked(play(e, frames.slice(0, i + 1))).length > 0);
    const at = frames[n];
    if (at === undefined) throw new Error("never told");
    // He is on his way down as he hears it: up again, then still.
    const top = frames.findIndex((f, i) => i > n && f.t - at.t >= 1_900);
    const pause = held(first, 3_500);
    const views = play(e, joined(frames.slice(0, top), pause, stopped(frames)));
    const said = asked(views);
    expect(said).toHaveLength(1);
    const go = views.filter(({ w }) => w.back);
    expect(go).toHaveLength(1);
    // As soon as he is read standing: never held back for the words.
    expect((go[0]?.t ?? 0) - (said[0]?.t ?? 0)).toBeLessThan(1_900 + 800);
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
    expect(shown?.t).toBeLessThan(5_000);
    expect(said).toHaveLength(1);
    expect(said[0]?.t).toBeGreaterThanOrEqual(quietAt);
    expect(said[0]?.t).toBeLessThan(quietAt + 100);
  });

  // Round one, H2: the line waited for the voice, and was said to somebody the camera had by then.
  it("the voice busy until after he has held still and been found: never said at all", () => {
    const n = frames.findIndex((_, i) => play(e, frames.slice(0, i + 1), () => true).some(({ w }) => w.settling));
    const top = frames.findIndex((f, i) => i > n && f.t - (frames[n]?.t ?? 0) >= 1_900);
    const all = joined(frames.slice(0, top), held(first, 6_000));
    const goAt = play(e, all, () => true).find(({ w }) => w.back)?.t ?? 0;
    expect(goAt).toBeGreaterThan(0);
    const views = play(e, all, (t) => t < goAt + 300);
    expect(views.some(({ w }) => w.settling)).toBe(true);
    expect(asked(views)).toEqual([]);
  });

  // Round one, H3: with the phone in somebody's hand, holding still does nothing.
  it("the phone moved while the words are up: gone from the first moving picture, and not back when it stands", () => {
    const n = frames.findIndex((_, i) => asked(play(e, frames.slice(0, i + 1))).length > 0);
    const from = (frames[n]?.t ?? 0) - first.t + 66;
    const all = joined(frames.slice(0, n + 1), held(first, 6_000));
    const views = play(e, all, undefined, (t) => (t > from && t < from + 3_000 ? [0.4, 0.4, 0.4] : [0, 0, 0]));
    expect(views.some(({ w }) => w.settling)).toBe(true);
    const moving = views.filter(({ t }) => t > from + 200);
    expect(moving.length).toBeGreaterThan(50);
    expect(moving.some(({ w }) => w.settling)).toBe(false);
  });

  // Round one, L1.
  it("an exercise's first set: the coach never starts how to do it while the screen says to hold still", () => {
    const both = PROPER.flatMap(([label, ex, v]) => {
      const live = new LiveSet(ex.counts, ex.camera, 1, true, undefined, { needs: ex.needs, spot: ex.spot, ...(ex.side === undefined ? {} : { side: ex.side }), sayPlace: true });
      let until = Number.NEGATIVE_INFINITY;
      return stopped(at(v, 15)).some((f) => {
        const w = live.next(eventOf(f), { byHand: 0, target: null, speaking: f.t < until });
        if (w.say !== null) until = f.t + (w.say.kind === "how to" ? 6_500 : w.say.kind === "place" ? 3_800 : SPOKEN);
        return w.say?.kind === "how to" && shows(w);
      }) ? [label] : [];
    });
    expect(both).toEqual([]);
  }, 180_000);

  it("they never hold still and squat on: asked once, then the phone's angle, then how to count by hand", () => {
    const views = play(e, joined(frames, frames, frames, frames));
    expect(views.flatMap(({ w }) => (w.say === null ? [] : [w.say.kind]))).toEqual(["hold still", "no reps"]);
    expect(views.find(({ w }) => w.advice === BY_HAND_WORDS)?.t).toBeLessThan(30_000);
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

// Kd, 2026-12-23: "it needs to be accurate though otherwise users will be waiting forever and camera will be searching forever".
describe("never searching for ever", () => {
  /** The stillest 0.4 s between a set's first rep and its second (or after its only one), the middle picture of it: somebody told to hold still
   *  who does, the model's own shake of a point on top (4 in 1,000 of the picture). */
  const stillAfterFirst = (e: CameraExercise, v: ProofVideo): MovementFrame[] | null => {
    const own = v.video.frames;
    const lead = withLeadIn(v.video).frames;
    const shift = (lead[Math.round(1000 / ((own[1]?.t ?? 0) - (own[0]?.t ?? 0)))]?.t ?? 0) - (own[0]?.t ?? 0);
    const engine = new CameraSet(e.counts);
    const reps = lead.flatMap((f) => {
      const rep = engine.next(f).match?.rep;
      return rep?.verdict === "counted" ? [rep] : [];
    });
    const [one, two] = reps;
    if (one === undefined) return null;
    const between = own.filter((f) => f.t >= one.end - shift && f.t <= (two === undefined ? Number.POSITIVE_INFINITY : two.start - shift));
    const spots = (f: MovementFrame): number[] => [15, 23, 25].flatMap((k) => [f.people[0]?.points[k]?.[0] ?? 0, f.people[0]?.points[k]?.[1] ?? 0]);
    const n = Math.max(3, Math.round(400 / ((own[1]?.t ?? 0) - (own[0]?.t ?? 0))));
    let best = between[0];
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i + n <= between.length; i++) {
      const rows = between.slice(i, i + n).map(spots);
      const moved = [0, 1, 2, 3, 4, 5].reduce((sum, c) => sum + Math.max(...rows.map((r) => r[c] ?? 0)) - Math.min(...rows.map((r) => r[c] ?? 0)), 0);
      if (moved < least) {
        least = moved;
        best = between[i + Math.floor(n / 2)];
      }
    }
    if (best === undefined) return null;
    let seed = 7;
    const shake = (): number => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647 - 0.5) * 0.004;
    };
    const stood = held(best, 12_000).map((f) => ({ ...f, people: f.people.map((p) => ({ ...p, points: p.points.map(([x, y, z, a, b]): [number, number, number, number, number] => [x + shake(), y + shake(), z, a, b]) })) }));
    return joined(at(v, 15).filter((f) => f.t <= one.end - shift), stood);
  };

  it("every kept set begun at once, then holding still where they stand between reps: the camera has them within a second, but those out of the start position, who are told so", () => {
    let sets = 0;
    const not: string[] = [];
    for (const [label, e, v] of PROPER) {
      const frames = stillAfterFirst(e, v);
      if (frames === null) continue;
      sets += 1;
      const from = (frames[frames.length - 1]?.t ?? 0) - (frames[0]?.t ?? 0) - 12_000;
      const views = play(e, frames);
      const found = views.find(({ w }) => w.stage === "counting")?.t;
      if (found !== undefined && found - from <= 1_100) continue;
      const lastly = views[views.length - 1]?.w;
      not.push(`${label}: ${lastly?.advice ?? "nothing"}`);
    }
    expect(sets).toBeGreaterThan(200);
    expect(not.length / sets).toBeLessThan(0.05);
    // One of them all stands as the camera reads him now in the start position and now out of it: asked, then told of the angle.
    expect(not.filter((n) => !n.endsWith(": Copy the starting position in the picture."))).toEqual(["strict_press_barbell_1 0-7.33 s: No reps counted yet. Use the same angle as the picture."]);
  }, 240_000);

  const { e, frames } = one("prisoner_squat_3");
  const first = frames[0];
  if (first === undefined) throw new Error("no picture");
  const size = 0.04 * middleOf(frames).size;
  /** Standing tall and bouncing on the spot, 4 cm up and down every tenth of a second: in the start position, never still. */
  const bounce = Array.from({ length: Math.round(40_000 / 33) }, (_, k): MovementFrame => {
    const dy = Math.floor(k / 3) % 2 === 0 ? size : -size;
    return { ...first, t: k * 33, people: first.people.map((p) => ({ ...p, points: p.points.map(([x, y, z, a, b]): [number, number, number, number, number] => [x, y + dy, z, a, b]) })) };
  });

  it("somebody who never stands still: asked, then the phone's angle, then how to count by hand, all within half a minute, and not asked again", () => {
    const views = play(e, bounce);
    const said = views.flatMap(({ t, w }) => (w.say === null ? [] : [{ t, kind: w.say.kind }]));
    expect(said.map((s) => s.kind)).toEqual(["hold still", "no reps"]);
    const [asks, angle] = said;
    expect((angle?.t ?? 0) - (asks?.t ?? 0)).toBeGreaterThanOrEqual(ASKED_MS - 100);
    expect((angle?.t ?? 0) - (asks?.t ?? 0)).toBeLessThan(ASKED_MS + 2_000);
    const byHand = views.find(({ w }) => w.advice === BY_HAND_WORDS);
    expect((byHand?.t ?? 0) - (angle?.t ?? 0)).toBeLessThan(NO_REPS_SHOWN_MS + 1_000);
    expect(byHand?.t).toBeLessThan(30_000);
    const after = views.filter(({ t }) => t > (byHand?.t ?? 0));
    expect(after.every(({ w }) => w.advice === BY_HAND_WORDS && !w.settling)).toBe(true);
  });

  it("... and when they do stand still after all: \"go\", the words gone, and their reps count", () => {
    const views = play(e, joined(bounce, held(first, 1_500), stopped(frames)));
    expect(views.filter(({ w }) => w.back)).toHaveLength(1);
    const go = views.findIndex(({ w }) => w.back);
    expect(last(views)).toBe(5);
    const at = views[go]?.t ?? 0;
    expect(views.filter(({ t }) => t > at + 600).some(({ w }) => w.line?.words === BY_HAND_WORDS || w.advice === BY_HAND_WORDS)).toBe(false);
  });
});

// The re-check's N1: the line that offers to count by hand stayed up over somebody who had done just what the coach asked.
describe("how to count by hand is never offered to somebody the camera has, whose reps are about to count", () => {
  const offers = (w: LiveView): boolean => w.advice === BY_HAND_WORDS || w.line?.words === BY_HAND_WORDS;
  /** Half a minute and more of a movement that is not the exercise. */
  const OTHER = { squat: "fresh_curl_barbell", rest: "prisoner_squat_1" } as const;
  const wrongFor = (e: CameraExercise): MovementFrame[] => {
    const { frames } = one(e.camera?.movement === "squat" || e.camera?.movement === "lunge" || e.camera?.movement === "thruster" || e.camera?.movement === "clean-and-jerk" ? OTHER.squat : OTHER.rest);
    const [a] = frames;
    const long = (frames[frames.length - 1]?.t ?? 0) - (a?.t ?? 0);
    return joined(...Array.from({ length: Math.ceil(34_000 / long) }, () => frames));
  };

  it("told of the phone's angle, they move the phone, come back, stand and do proper reps: never up from there on, on every kept set tried", () => {
    let tried = 0;
    const wrong: string[] = [];
    for (const [label, e, v] of PROPER) {
      if ((v.entry.reps ?? 0) < 2 || !["squat", "lunge", "curl", "overhead-press", "front-raise", "deadlift", "push-press", "swing", "thruster", "calf-raise"].includes(v.entry.movement ?? "")) continue;
      const { frames } = one(label);
      const [first] = frames;
      if (first === undefined) continue;
      const before = wrongFor(e);
      const moves = (before[before.length - 1]?.t ?? 0) + 66;
      const views = play(e, joined(before, held(first, 3_000), held(first, 3_000), stopped(frames)), undefined, (t) => (t > moves && t < moves + 3_000 ? [0.4, 0.4, 0.4] : [0, 0, 0]));
      const told = views.find(({ w }) => w.say?.kind === "no reps");
      if (told === undefined || told.t > moves || last(views) === 0) continue;
      tried += 1;
      if (views.some(({ t, w }) => t > moves + 1_000 && offers(w))) wrong.push(label);
    }
    expect(tried).toBeGreaterThan(20);
    expect(wrong).toEqual([]);
  }, 300_000);

  it("somebody standing about between sets, read ready: not for longer than the angle's own words", () => {
    const rest = proofVideos(MOVEMENT_VIDEOS.filter((x) => /usual_v(02|03|05|09|14)$/.test(x.file)));
    expect(rest).toHaveLength(5);
    const up = rest.flatMap((v) =>
      ["squat", "barbell-curl", "smith-calf-raise"].flatMap((key) => {
        const e = CAMERA_EXERCISES.find((x) => x.key === key);
        if (e === undefined) throw new Error(key);
        const frames = v.video.frames.filter((_, i) => i % 2 === 0);
        const whole = (frames[frames.length - 1]?.t ?? 0) - (frames[0]?.t ?? 0);
        const views = play(e, joined(...Array.from({ length: Math.ceil(60_000 / whole) }, () => frames)));
        let run = 0;
        let most = 0;
        views.forEach(({ t, w }, k) => {
          run = offers(w) && w.stage === "counting" ? run + t - (views[k - 1]?.t ?? t) : 0;
          most = Math.max(most, run);
        });
        return most > NO_REPS_SHOWN_MS + 600 ? [`${v.video.label} as ${key}: ${(most / 1000).toFixed(1)} s`] : [];
      }),
    );
    expect(up).toEqual([]);
  }, 300_000);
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

describe("the phone knocked in a set that counted, and they never hold still again", () => {
  it("asked at the foot, again after ten seconds, then how to count by hand; never that no reps are counted, and no \"go\"", () => {
    const { e, frames, v } = one("prisoner_squat_3");
    const first = frames[0];
    if (first === undefined) throw new Error("no picture");
    const join = 1_000 + (frames[frames.length - 1]?.t ?? 0) - first.t;
    const views = play(e, joined(held(first, 1_000), frames, frames, frames, frames, frames), undefined, (t) => (t >= join - 200 && t < join + 200 ? [0.1, 0.1, 0.1] : [0, 0, 0]));
    const after = views.filter(({ t }) => t > join + 2_500);
    const said = asked(after).map(({ t }) => t);
    expect(said.length).toBeGreaterThan(0);
    said.slice(1).forEach((t, k) => {
      expect(t - (said[k] ?? 0)).toBeGreaterThanOrEqual(EARLY_AGAIN_MS);
    });
    expect(after.some(({ w }) => w.say?.kind === "no reps")).toBe(false);
    const byHand = after.findIndex(({ w }) => w.line?.words === BY_HAND_WORDS);
    expect(byHand).toBeGreaterThan(0);
    expect((after[byHand]?.t ?? 0) - (said[0] ?? 0)).toBeLessThan(30_000);
    expect(after.slice(byHand).every(({ w }) => w.line?.words === BY_HAND_WORDS)).toBe(true);
    // Told once, they are not told "go" before the camera has them.
    expect(after.filter(({ t, w }) => t > (said[0] ?? 0) && w.back)).toEqual([]);
    expect(last(after)).toBe((v.entry.reps ?? 0) - 1);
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
