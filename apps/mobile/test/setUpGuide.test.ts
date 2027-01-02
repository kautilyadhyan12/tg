import { KP, type MovementFrame, type SeenPerson } from "@app/shared";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readKept } from "../../../packages/movement/scripts/bodyCheck";
import { exercisesOf } from "../../../packages/movement/scripts/bodyShape";
import { turnedHolds } from "../../../packages/movement/src/index";
import { proofVideos, withLeadIn, type ProofVideo } from "../../../packages/movement/scripts/movementCheck";
import { MOVEMENT_VIDEOS } from "../../../packages/movement/scripts/movementVideos";
import { readFiles } from "../../../packages/movement/scripts/voiceLines";
import { CAMERA_EXERCISES, setUpOf, type CameraExercise } from "../src/camera/cameraExercises";
import { LiveSet, STILL_WORDS, type LiveView } from "../src/camera/liveSet";
import type { PoseEvent } from "../src/camera/poseFrame";
import { ASKED_MS, ELSEWHERE_MS, HOW_TO_MS, NO_REPS_MS, NO_REPS_SHOWN_MS, NO_REPS_WORDS, OVER_MS, PART_MS, REST_MS, START_MS, STEP_BACK_MS, SetUpGuide, adviceWords, guideWhen, placeWords, type GuideSeen } from "../src/camera/setUpGuide";
import { VOICE, clipOf, wordsFor } from "../src/camera/voice";

// Where the phone goes, and the person (ROADMAP Stage 5 53l; Kd, rulings/2026-12-17-53l-plan.md), on real people's kept videos
// played to the screen's own pieces, as cameraLive.test.ts does.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: tell somebody who is doing it right to step back, change their position or
// move the phone, in the middle of a lift. That comes first.

const EARTH = 9.81;
const eventOf = (f: MovementFrame): PoseEvent => {
  const down = f.down ?? [0, 1, 0];
  return {
    t: 1_000 + f.t,
    width: 480 * f.aspect,
    height: 480,
    gravity: [down[0] * EARTH, down[1] * EARTH, -down[2] * EARTH],
    turn: 0,
    people: f.people.map((p) => ({ points: p.points.flat(), world: p.world === null ? [] : p.world.flat() })),
  };
};
const exercise = (key: string): CameraExercise => {
  const e = CAMERA_EXERCISES.find((x) => x.key === key);
  if (e === undefined) throw new Error(key);
  return e;
};
// The bench presses' three grips and others are of one video; `exercisesOf` says whose each is.
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((v) => (v.movement !== null && (v.reps ?? 0) > 0) || v.file.endsWith("/usual_v02")));
const video = (label: string): ProofVideo => {
  const v = VIDEOS.find((x) => x.video.label === label || x.entry.file === `movement-points/${label}`);
  if (v === undefined) throw new Error(label);
  return v;
};

const GUIDE = new Set<string>(["place", "how to", "step back", "start position", "no reps"]);
interface Said {
  t: number;
  kind: string;
  words: string;
}
/** A first set of the exercise over these pictures: all the guide says, and every view. */
function play(e: CameraExercise, frames: readonly MovementFrame[], now: { picture?: boolean; speaking?: (t: number) => boolean } = {}, owed = { place: true, howTo: true }): { said: Said[]; views: { t: number; w: LiveView }[] } {
  const live = new LiveSet(e.counts, e.camera, 1, owed.howTo, undefined, { ...setUpOf(e), sayPlace: owed.place });
  const start = frames[0]?.t ?? 0;
  const views = frames.map((f) => ({ t: f.t - start, w: live.next(eventOf(f), { byHand: 0, target: null, picture: now.picture ?? true, speaking: now.speaking?.(f.t - start) ?? false }) }));
  return { views, said: views.flatMap(({ t, w }) => (w.say !== null && GUIDE.has(w.say.kind) ? [{ t, kind: w.say.kind, words: w.say.words }] : [])) };
}
const kinds = (said: readonly Said[]): string[] => said.map((s) => s.kind);
/** One picture held for this long, then the rest. */
const heldFirst = (frames: readonly MovementFrame[], ms: number): MovementFrame[] => {
  const [a, b] = frames;
  if (a === undefined || b === undefined) throw new Error("no pictures");
  const step = b.t - a.t;
  const n = Math.round(ms / step);
  return [...Array.from({ length: n }, (_, k) => ({ ...a, t: a.t + k * step })), ...frames.map((f) => ({ ...f, t: f.t + n * step }))];
};
/** Pictures one after another until they last this long. */
const looped = (frames: readonly MovementFrame[], ms: number): MovementFrame[] => {
  const [a, b] = frames;
  const last = frames[frames.length - 1];
  if (a === undefined || b === undefined || last === undefined) throw new Error("no pictures");
  const whole = last.t - a.t + (b.t - a.t);
  return Array.from({ length: Math.ceil(ms / whole) }, (_, k) => frames.map((f) => ({ ...f, t: f.t - a.t + k * whole }))).flat();
};
/** Somebody standing, the very pictures of it (`from` and `to`, s of the video) played forwards and back for this long, the first
 *  held a second before them. */
function standing(label: string, from: number, to: number, ms: number): MovementFrame[] {
  const all = video(label).video.frames;
  const t0 = all[0]?.t ?? 0;
  const part = all.filter((f) => f.t - t0 >= from * 1000 && f.t - t0 <= to * 1000);
  const step = (all[1]?.t ?? 0) - t0;
  const [first] = part;
  if (first === undefined || part.length < 20) throw new Error(label);
  const there = [...part, ...[...part].reverse()];
  return [...Array.from({ length: Math.round(1000 / step) }, () => first), ...Array.from({ length: Math.round(ms / step) }, (_, k) => there[k % there.length] ?? first)].map((f, k) => ({ ...f, t: k * step }));
}
const person = (f: MovementFrame, change: (p: SeenPerson) => SeenPerson): MovementFrame => ({ ...f, people: f.people.map(change) });
const nobody = (f: MovementFrame): MovementFrame => ({ ...f, people: [] });
/** The phone nearer and higher: the legs fall below the picture, the rest as it was. */
const legsOut = (f: MovementFrame): MovementFrame =>
  person(f, (p) => ({ ...p, points: p.points.map((q, i) => (i >= KP.left_knee ? ([q[0], 1.2 + q[1] / 10, q[2], 0.05, 0.05] as const) : q)) }));

/** The first exercise of each movement, which its videos are played as. */
const BY_MOVEMENT = new Map<string, CameraExercise>();
for (const e of CAMERA_EXERCISES) {
  const named = e.camera?.movement ?? null;
  if (named !== null && !BY_MOVEMENT.has(named)) BY_MOVEMENT.set(named, e);
}

describe("the worst thing: nobody doing it right is told to move", () => {
  // The incline fly filmed from behind its bench (54n-ii), where the camera hardly sees the man, is no proper set-up: its own test.
  const BEHIND = "fly_incline_behind";
  const PROPER = VIDEOS.filter((v) => v.video.label !== BEHIND).flatMap((v) => {
    const e = v.entry.movement === null ? undefined : BY_MOVEMENT.get(v.entry.movement);
    return e === undefined ? [] : [[v.video.label, e, v] as const];
  });

  it("the sets played here are every movement's", () => {
    const played = new Set(PROPER.map(([, e]) => e.camera?.movement));
    expect([...BY_MOVEMENT.keys()].filter((m) => !played.has(m))).toEqual([]);
    expect(PROPER.length).toBeGreaterThan(170);
  });

  it("every recorded proper set, of every movement: where the phone goes, then how to do it, and never step back, the start position or no reps", () => {
    const wrong = PROPER.flatMap(([label, e, v]) => {
      const { said } = play(e, withLeadIn(v.video).frames);
      const moved = kinds(said).filter((k) => k !== "place" && k !== "how to");
      // How to do it once, as the set is set up: said again (53n), it would be over the reps of somebody doing them properly.
      const again = kinds(said).filter((k) => k === "how to").length > 1;
      return moved.length > 0 || again || said[0]?.kind !== "place" ? [`${label}: ${kinds(said).join(", ")}`] : [];
    });
    // The sets the camera counts none of, each filmed from where its phone does not stand and written on its video: a bench press from
    // his feet, whose reps are other movements to it; and (54n-iii) two machine flies from the side and a machine press from almost
    // straight in front, never read in their start position, so told to copy the picture, which shows the phone's place too.
    expect(wrong).toEqual([
      "barbell_bench_press_reference: place, how to, how to",
      "fly_machine_1 0-8 s: place, how to, start position",
      "fly_machine_2 0-7.1 s: place, how to, start position",
      "chest_press_machine_4 0-7.2 s: place, how to, start position",
    ]);
  }, 180_000);

  // The review's H1: the same people, who walked back from the phone and began at once.
  it("begun at once, never standing still first, by three reps or more: how to do it at most once, but in the sets the camera counts none of", () => {
    const again = PROPER.filter(([, , v]) => (v.entry.reps ?? 0) >= 3).flatMap(([label, e, v]) => {
      const { said, views } = play(e, v.video.frames.filter((_, i) => i % 2 === 0), {}, { place: false, howTo: false });
      return kinds(said).includes("how to") ? [`${label}: ${String(views[views.length - 1]?.w.reps ?? 0)}`] : [];
    });
    expect(again).toEqual(["barbell_bench_press_reference: 0", "fresh_split_squat_smith_2: 0"]);
  }, 180_000);

  it("an incline fly from behind its bench: told the phone goes in front, then how to do it, then that the camera needs their upper body", () => {
    const { said, views } = play(exercise("incline-dumbbell-chest-fly"), withLeadIn(video(BEHIND).video).frames);
    expect(kinds(said)).toEqual(["place", "how to", "step back"]);
    expect(said[0]?.words).toBe(wordsFor("place the phone in front"));
    expect(said[2]?.words).toBe(wordsFor("phone back upper"));
    expect(views[views.length - 1]?.w.reps).toBe(0);
  });

  // Round one, L1 and T1: real people standing, never one frozen picture, the model guessing an arm it cannot see and all.
  it.each([
    ["back-squat", "back_squat_barbell_3", 7.4, 8.3, "the bar on his back, his hidden arm guessed 22 cm about"],
    ["smith-calf-raise", "calf_raise_smith_1 0-8.7 s", 2, 3.2, "a hand moving 12 cm"],
    ["squat", "usual_v02", 2.9, 7.1, "his hands moving 36 cm"],
    ["seated-dumbbell-curl", "curl_seated_dumbbell_1", 3.8, 4.5, "the dumbbells hanging"],
    ["barbell-curl", "bicep_curl_reference", 0.8, 1.9, "the bar hanging"],
  ] as const)("%s, standing ready for 45 s, as filmed (%s, %f to %f s: %s): left in peace", (key, label, from, to, _why) => {
    expect(_why).not.toBe("");
    const { said, views } = play(exercise(key), standing(label, from, to, 45_000));
    expect(kinds(said)).toEqual(["place", "how to"]);
    expect(views.some(({ w }) => w.advice !== null)).toBe(false);
  });

  it.each([
    ["squat", "prisoner_squat_2"],
    ["barbell-curl", "bicep_curl_reference"],
  ] as const)("%s: half a minute of it, then the set: the reps count, and nothing more is said", (key, label) => {
    const { said, views } = play(exercise(key), heldFirst(withLeadIn(video(label).video).frames, 30_000));
    expect(kinds(said)).toEqual(["place", "how to"]);
    expect(views[views.length - 1]?.w.reps).toBeGreaterThan(0);
  });

  it("sets one after another for a minute, the reps counting: nothing more", () => {
    const { said } = play(exercise("squat"), looped(video("prisoner_squat_2").video.frames, 60_000));
    expect(kinds(said)).toEqual(["place", "how to"]);
  });
});

// Which way the phone stands is the member's own (Kd, 2026-12-30, rulings/2026-12-30-53q-ii.md): it is spoken of in one line alone.
//
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: tell them to turn the phone where that hides more of them. Whether a turned phone would
// hold them is `turnedHolds`, proven on every exercise in packages/movement/test/turnedHolds.test.ts; here, that nobody else ever hears it.
describe("turning the phone, said to nobody but whom it would help (53q-ii)", () => {
  const TURN = "Move the phone back, or turn it on its side.";
  const read = (name: string): MovementFrame[] => [...readKept(new Uint8Array(readFileSync(join(__dirname, `../../../packages/movement/test/cut-points/${name}.bodypoints`)))).frames];
  /** The set as a phone too near it sees it: this wide for how tall, so near that the body's two ends lie `past` its sides. */
  const near = (v: ProofVideo, aspect: number, past: number): MovementFrame[] => {
    const across = v.video.frames.flatMap((f) => f.people.slice(0, 1).flatMap((p) => [KP.left_shoulder, KP.right_shoulder, KP.left_ankle, KP.right_ankle].flatMap((i) => (p.points[i] === undefined ? [] : [p.points[i][0] * f.aspect]))));
    const down = v.video.frames.flatMap((f) => f.people.slice(0, 1).flatMap((p) => [KP.left_shoulder, KP.left_hip, KP.left_ankle].flatMap((i) => (p.points[i] === undefined ? [] : [p.points[i][1]]))));
    const [l, r] = [Math.min(...across), Math.max(...across)];
    const middle = { x: (l + r) / 2, y: (Math.min(...down) + Math.max(...down)) / 2 };
    const wide = (r - l) / (1 + 2 * past);
    const tall = wide / aspect;
    // Every third picture, ten a second, about what a phone sends.
    return v.video.frames.filter((_, i) => i % 3 === 0).map((f) => ({ ...f, aspect, people: f.people.map((p) => ({ ...p, points: p.points.map(([x, y, ...rest]) => [(x * f.aspect - middle.x) / wide + 0.5, (y - middle.y) / tall + 0.5, ...rest] as (typeof p.points)[number]) })) }));
  };
  const turnSaid = (e: CameraExercise, frames: readonly MovementFrame[]) => {
    const { said, views } = play(e, looped(frames, 14_000));
    return { spoken: said.filter((s) => s.words === TURN).length, shown: views.some(({ w }) => w.advice === TURN || w.line?.words === TURN), said };
  };
  const of = (v: ProofVideo): CameraExercise[] => CAMERA_EXERCISES.filter((e) => exercisesOf(v.entry.file).includes(e.camera?.id ?? e.key));

  it("no standing exercise, however near an upright phone: every one of their real sets, cut off at both sides", () => {
    const wrong = VIDEOS.flatMap((v) => of(v).filter((e) => setUpOf(e).wide !== true).slice(0, 1).flatMap((e) => {
      const { spoken, shown } = turnSaid(e, near(v, 0.75, 0.05));
      return spoken > 0 || shown ? [`${e.key}: ${v.video.label}`] : [];
    }));
    expect(wrong).toEqual([]);
  }, 180_000);

  it.each(CAMERA_EXERCISES.filter((e) => setUpOf(e).wide === true).map((e) => [e.key, e] as const))("%s: never with the phone on its side already, nor from where an upright phone holds all of them", (_, e) => {
    const own = VIDEOS.filter((v) => of(v).includes(e));
    expect(own.length).toBeGreaterThan(0);
    for (const v of own) {
      expect(turnSaid(e, near(v, 4 / 3, 0.05)).spoken, v.video.label).toBe(0);
      expect(turnSaid(e, near(v, 0.75, -0.2)).spoken, v.video.label).toBe(0);
    }
  }, 60_000);

  it("whom it helps: too near an upright phone for the camera to count them, they hear it once; a little further off, their reps counting, never", () => {
    const wide = CAMERA_EXERCISES.filter((e) => setUpOf(e).wide === true);
    const heard = (past: number): string[] => wide.filter((e) => VIDEOS.filter((v) => of(v).includes(e)).some((v) => {
      const { spoken, shown } = turnSaid(e, near(v, 0.75, past));
      expect(spoken, v.video.label).toBeLessThanOrEqual(1);
      return spoken === 1 && shown;
    })).map((e) => e.key);
    // The presses and the fly, filmed from the feet, have their arms past the sides here and nothing else, never still: the floor press
    // from its side is a test of its own below.
    expect(heard(0.15)).toEqual(["weighted-sit-up", "decline-sit-up", "dumbbell-hip-thrust", "hip-extension", "seated-cable-row", "lying-leg-curl", "horizontal-leg-press"]);
    // A leg press's feet go out of the picture with every push from here, and one of its three people's reps do not count (54r).
    expect(heard(0.05)).toEqual(["horizontal-leg-press"]);
    expect(heard(0)).toEqual([]);
  }, 60_000);

  // Round one's H1 and T2: one picture is not the set. Turned, the picture is lower, and the set moves them up and down in it. So the whole set
  // is counted both ways, as the app counts it: nobody in the picture, then them still in it, told, then their set.
  it("told to turn, the turned phone counts as many of their reps as the upright one, or more: every wide exercise, from near and far, high and low", () => {
    let more = 0;
    let same = 0;
    const fewer: string[] = [];
    for (const e of CAMERA_EXERCISES.filter((x) => setUpOf(x).wide === true)) {
      for (const v of VIDEOS.filter((x) => of(x).includes(e))) {
        const frames = v.video.frames.filter((_, i) => i % 3 === 0);
        const parts = frames.flatMap((f) => f.people.slice(0, 1).flatMap((p) => [KP.left_shoulder, KP.right_shoulder, KP.left_ankle, KP.right_ankle].flatMap((i) => (p.points[i] === undefined ? [] : [{ x: p.points[i][0] * f.aspect, y: p.points[i][1] }]))));
        const [l, r] = [Math.min(...parts.map((q) => q.x)), Math.max(...parts.map((q) => q.x))];
        const height = (Math.min(...parts.map((q) => q.y)) + Math.max(...parts.map((q) => q.y))) / 2;
        // Too near them, and a little further off, where only their hands or feet are cut off (the re-check's fly).
        for (const past of [-0.13, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2]) {
          for (const up of past < 0 ? [0, 0.1, 0.15, 0.2] : [-0.3, -0.15, 0, 0.15, 0.3]) {
            const wide = (r - l) / (1 + 2 * past);
            const tall = wide / 0.75;
            const seenBy = (across: number, down: number): MovementFrame[] =>
              frames.map((f) => ({ ...f, aspect: across / down, people: f.people.map((p) => ({ ...p, points: p.points.map(([x, y, ...rest]) => [(x * f.aspect - (l + r) / 2) / across + 0.5, (y - height - up * tall) / down + 0.5, ...rest] as (typeof p.points)[number]) })) }));
            const upright = seenBy(wide, tall);
            const turned = seenBy(tall, wide);
            for (const share of [0, 0.1, 0.35, 0.6, 0.85]) {
              const at = Math.floor(share * (frames.length - 1));
              if (upright[at]?.people[0] === undefined || !turnedHolds(upright[at].people[0], e.needs, 0.75)) continue;
              const counted = (set: readonly MovementFrame[]): { told: boolean; reps: number } => {
                const still = set[at];
                if (still === undefined) throw new Error("no picture");
                const all = [...Array.from({ length: 70 }, () => ({ ...still, people: [] })), ...Array.from({ length: 35 }, () => still), ...set].map((f, i) => ({ ...f, t: i * 100 }));
                const { said, views } = play(e, all);
                return { told: said.some((x) => x.words === TURN), reps: views.at(-1)?.w.reps ?? 0 };
              };
              const before = counted(upright);
              if (!before.told) continue;
              const after = counted(turned);
              if (after.reps > before.reps) more += 1;
              else if (after.reps === before.reps) same += 1;
              else fewer.push(`${e.key} ${v.video.label}, ${String(past)} past, ${String(up)} up, at ${String(share)}: ${String(before.reps)} upright, ${String(after.reps)} turned`);
            }
          }
        }
      }
    }
    expect(fewer).toEqual([]);
    // It is said often enough here to mean something, and helps in many of them.
    expect(more).toBeGreaterThan(80);
    expect(more + same).toBeGreaterThan(200);
  }, 120_000);

  // Down on the floor before the camera has read him, as near as a burpee is cut off: turned, the phone would lose him each time he stands.
  it("a burpee, down on the floor first: never, however near", () => {
    const burpee = exercise("bar-facing-burpee");
    const own = VIDEOS.filter((v) => of(v).includes(burpee));
    expect(own).toHaveLength(4);
    const told = own.flatMap((v) => [0.02, 0.05, 0.1, 0.15].flatMap((past) => {
      const frames = near(v, 0.75, past);
      const across = (f: MovementFrame): number => {
        const xs = (f.people[0]?.points ?? []).map((p) => p[0]);
        return Math.max(...xs) - Math.min(...xs);
      };
      const down = frames.filter((f) => f.people.length > 0).reduce((a, b) => (across(b) > across(a) ? b : a));
      const still = Array.from({ length: 101 }, (_, i): MovementFrame => ({ ...down, t: i * 100, people: i < 70 ? [] : down.people }));
      const set = looped(frames, 10_000).map((f) => ({ ...f, t: f.t + 10_100 }));
      const { said, views } = play(burpee, [...still, ...set]);
      return said.some((s) => s.words === TURN) || views.some(({ w }) => w.advice === TURN) ? [`${v.video.label} ${String(past)}`] : [];
    }));
    expect(told).toEqual([]);
  }, 60_000);

  it("a floor press his shoulders cut off at the side, as the phone's own model reads it: told once, after where the phone goes, and shown", () => {
    const { spoken, shown, said } = turnSaid(exercise("kettlebell-floor-press"), read("cut_floor_near").filter((f) => f.people.length > 0));
    expect({ spoken, shown }).toEqual({ spoken: 1, shown: true });
    expect(kinds(said).filter((k) => k === "step back")).toHaveLength(1);
    expect(clipOf({ words: TURN, times: 0 }, "", VOICE)?.id).toBe("phone_back_or_turn");
  });

  it("a hip thrust her feet under the picture: to move the phone back, and nothing of turning it", () => {
    // Her set read through an upright phone's narrower picture, her feet still below it: cut off at the foot, and at the side too.
    const below = read("cut_thrust_below");
    for (const frames of [below, below.map((f) => ({ ...f, aspect: 0.75 }))]) {
      const { spoken, shown, said } = turnSaid(exercise("dumbbell-hip-thrust"), frames);
      expect({ spoken, shown }).toEqual({ spoken: 0, shown: false });
      expect(said.map((s) => s.words)).toContain("Move the phone back until your whole body is in view.");
    }
  });

  it("the wide exercises are the ones their videos say, and each stands still: its phone is what moves", () => {
    const wide = CAMERA_EXERCISES.filter((e) => setUpOf(e).wide === true);
    expect(wide.map((e) => e.key).sort()).toEqual(["decline-bench-reverse-crunch", "decline-dumbbell-chest-fly", "decline-sit-up", "dumbbell-hip-thrust", "flat-bench-press-close-grip", "flat-bench-press-medium-grip", "flat-bench-press-wide-grip", "hip-extension", "horizontal-leg-press", "kettlebell-floor-press", "lying-leg-curl", "seated-cable-row", "weighted-sit-up"]);
    expect(wide.filter((e) => e.spot !== "fixed")).toEqual([]);
  });
});

describe("a part the exercise needs is out of the picture (Kd, 2026-12-17: \"some exercises do not need whole body\")", () => {
  const squat = looped(video("prisoner_squat_2").video.frames, 20_000);
  it("a squatter whose legs are cut off: 8 s after being told where the phone goes, to step back, once; the screen says it too", () => {
    const { said, views } = play(exercise("squat"), squat.map(legsOut));
    expect(kinds(said)).toEqual(["place", "step back"]);
    expect(said[1]?.words).toBe("Step back until your whole body is in view.");
    expect((said[1]?.t ?? 0) - (said[0]?.t ?? 0)).toBeGreaterThanOrEqual(STEP_BACK_MS);
    expect((said[1]?.t ?? 0) - (said[0]?.t ?? 0)).toBeLessThan(STEP_BACK_MS + 200);
    const shown = views.filter(({ w }) => w.advice !== null);
    expect(shown[0]?.t).toBe(said[1]?.t);
    expect(new Set(shown.map(({ w }) => w.advice))).toEqual(new Set(["Step back until your whole body is in view."]));
  });

  it("somebody curling with their legs out of the picture hears nothing of it, and their curls count", () => {
    const curl = heldFirst(withLeadIn(video("bicep_curl_reference").video).frames, 12_000);
    const plain = play(exercise("barbell-curl"), curl);
    const cut = play(exercise("barbell-curl"), curl.map(legsOut));
    expect(kinds(cut.said)).toEqual(["place", "how to"]);
    expect(cut.views[cut.views.length - 1]?.w.reps).toBe(plain.views[plain.views.length - 1]?.w.reps);
    expect(cut.views[cut.views.length - 1]?.w.reps).toBeGreaterThan(0);
  });

  it("nobody in front of it: the same, and how to do the exercise waits until somebody is seen", () => {
    const { said } = play(exercise("squat"), squat.map(nobody));
    expect(kinds(said)).toEqual(["place", "step back"]);
    const back = play(exercise("squat"), [...squat.filter((f) => f.t < 5_000).map(nobody), ...squat.map((f) => ({ ...f, t: f.t + 5_000 }))]);
    expect(kinds(back.said)).toEqual(["place", "how to"]);
    expect(back.said[1]?.t).toBeGreaterThanOrEqual(5_000);
  });

  // Round one, H2: in a gym somebody is always walking past.
  it("another person walks between them and the phone for 3 s before they are in position: not told to step back, who stands whole in view", () => {
    // Standing, to a sit-up whole in view and out of position; from 6.5 to 9.3 s the picture holds a larger body instead.
    const still = standing("prisoner_squat_2", 0, 1, 20_000);
    const passer = (f: MovementFrame): MovementFrame =>
      f.t < 6_500 || f.t > 9_300 ? f : person(f, (p) => ({ ...p, points: p.points.map((q) => [0.8 + (q[0] - 0.5) * 1.7, 0.55 + (q[1] - 0.5) * 1.7, q[2], q[3], q[4]] as const) }));
    for (const key of ["sit-up", "conventional-deadlift", "barbell-hip-thrust"]) {
      const { said, views } = play(exercise(key), still.map(passer), {}, { place: false, howTo: false });
      expect([key, kinds(said).includes("step back")]).toEqual([key, false]);
      expect(views.some(({ w }) => w.body === null)).toBe(true);
    }
  });

  it("at a machine, a bench, a rack or a loaded bar the phone is moved, never the person", () => {
    const words = (key: string) => play(exercise(key), squat.map(nobody)).said[1]?.words;
    expect([words("back-squat"), words("smith-squat"), words("incline-dumbbell-curl"), words("barbell-curl"), words("squat")]).toEqual([
      "Move the phone back until your whole body is in view.",
      "Move the phone back until your whole body is in view.",
      "Move the phone back until your upper body is in view.",
      "Step back until your upper body is in view.",
      "Step back until your whole body is in view.",
    ]);
  });
});

// Round one, H1: the rule is older lines' too.
describe("somebody who cannot step back is never told to, by any line", () => {
  const FIXED = CAMERA_EXERCISES.filter((e) => e.spot === "fixed");
  const stepsBack = (words: string | undefined): boolean => /step back/i.test(words ?? "");
  /** A set, then nobody, twice over: the clips the coach says of losing them, in many workouts' own orders. */
  const lostClips = (e: CameraExercise, label: string): (string | undefined)[] => {
    const set = withLeadIn(video(label).video).frames;
    const step = (set[1]?.t ?? 0) - (set[0]?.t ?? 0);
    const last = set[set.length - 1];
    if (last === undefined) throw new Error(label);
    const gone = Array.from({ length: Math.round(12_000 / step) }, () => nobody(last));
    const frames = [...set, ...gone, ...set, ...gone].map((f, k) => ({ ...f, t: k * step }));
    const live = new LiveSet(e.counts, e.camera, 2, false, undefined, { needs: e.needs, spot: e.spot, sayPlace: false });
    const says = frames.flatMap((f) => live.next(eventOf(f), { byHand: 0, target: null }).say ?? []).filter((x) => x.kind === "lost");
    expect(says.length, e.key).toBeGreaterThan(0);
    return says.flatMap((say) => Array.from({ length: 12 }, (_, k) => clipOf(say, `workout ${String(k)}`))).map((clip) => VOICE.lines.find((l) => l.id === clip?.id)?.wordings[clip?.index ?? 0]);
  };

  it("lost from view in the middle of a set, every movement done at something that stands still: \"The camera can't see you.\", never \"Step back\"", () => {
    const seen = new Set<string>();
    for (const e of FIXED) {
      const movement = e.camera?.movement;
      const v = VIDEOS.find((x) => x.entry.movement === movement && x.entry.open === undefined);
      if (movement === undefined || seen.has(movement) || v === undefined) continue;
      seen.add(movement);
      expect([e.key, new Set(lostClips(e, v.video.label))]).toEqual([e.key, new Set(["The camera can't see you."])]);
    }
    expect(seen.size).toBeGreaterThan(8);
  }, 120_000);

  it("somebody free to step back hears either wording", () => {
    expect(new Set(lostClips(exercise("squat"), "prisoner_squat_2"))).toEqual(new Set(["The camera can't see you.", "Step back into view of the camera."]));
  });

  it("no other line tells anybody to step back but those kept for who can, and no such exercise's how-to does", () => {
    expect(VOICE.lines.filter((l) => l.wordings.some(stepsBack) && !l.id.startsWith("how_")).map((l) => l.id).sort()).toEqual(["lost", "step_back_upper", "step_back_whole"]);
    expect(FIXED.filter((e) => stepsBack(e.camera?.cue?.words)).map((e) => e.key)).toEqual([]);
  });
});

describe("in view, and no rep counts", () => {
  /** Romanian deadlifts all the while, the arms hanging, the whole body in the picture: to a curl, standing ready, and no rep. */
  const other = looped(video("fresh_romanian_deadlift_dumbbell_1").video.frames, 50_000);
  it("doing another movement: 20 s in view from being read ready, or from first seen, then the phone's angle, once, and never during a rep", () => {
    const { said, views } = play(exercise("barbell-curl"), other);
    expect(kinds(said).filter((k) => k === "no reps")).toHaveLength(1);
    const at = said.find((s) => s.kind === "no reps")?.t ?? 0;
    expect(at).toBeGreaterThanOrEqual(NO_REPS_MS);
    expect(said.find((s) => s.kind === "no reps")?.words).toBe("No reps counted yet. Make sure the camera sees you from the same angle as the person in the picture.");
    expect(views[views.length - 1]?.w.reps).toBe(0);
    const shown = views.filter(({ w }) => w.advice === NO_REPS_WORDS);
    expect(shown[0]?.t).toBe(at);
    expect((shown[shown.length - 1]?.t ?? 0) - at).toBeLessThanOrEqual(NO_REPS_SHOWN_MS + OVER_MS + 100);
    // At the foot once the set counts, where the line of a rep or of somebody lost comes first.
    for (const { w } of shown) if (w.stage === "counting") expect(w.line).not.toBeNull();
  });

  it("with no picture of the exercise on the screen nothing is said, or shown, of a picture", () => {
    const { said, views } = play(exercise("barbell-curl"), other, { picture: false });
    expect(said.length).toBeGreaterThan(1);
    for (const s of said.filter((x) => x.kind !== "how to")) expect(s.words).not.toMatch(/picture/i);
    for (const { w } of views) expect(w.advice ?? "").not.toMatch(/picture/i);
  });
});

describe("one line at a time: the guide waits until the voice is quiet", () => {
  const frames = withLeadIn(video("prisoner_squat_2").video).frames;
  it("\"Get ready.\", said in the rest before, ends first; then where the phone goes; then, that ended, how to do it", () => {
    // Being said: the rest's line for 1 s, and whatever was asked for, for 4 s.
    const asked: number[] = [];
    const e = exercise("squat");
    const live = new LiveSet(e.counts, e.camera, 1, true, undefined, { needs: e.needs, spot: e.spot, sayPlace: true });
    const long = heldFirst(frames, 15_000);
    const start = long[0]?.t ?? 0;
    const said = long.flatMap((f) => {
      const t = f.t - start;
      const speaking = t < 1_000 || asked.some((a) => t - a < 4_000);
      const { say } = live.next(eventOf(f), { byHand: 0, target: null, speaking });
      if (say !== null && GUIDE.has(say.kind)) asked.push(t);
      return say === null || !GUIDE.has(say.kind) ? [] : [[say.kind, Math.round(t / 1000)]];
    });
    expect(said).toEqual([["place", 1], ["how to", 5]]);
    expect([live.placeOwed, live.howToOwed]).toEqual([false, false]);
  });

  it("the first rep begun before the voice was quiet: neither is said over it, and both are still owed", () => {
    const e = exercise("squat");
    const live = new LiveSet(e.counts, e.camera, 1, true, undefined, { needs: e.needs, spot: e.spot, sayPlace: true });
    let begun = false;
    for (const f of frames) {
      const w = live.next(eventOf(f), { byHand: 0, target: null, speaking: !begun });
      if (w.reps > 0) begun = true;
      expect(GUIDE.has(w.say?.kind ?? "")).toBe(false);
    }
    expect(begun).toBe(true);
    expect([live.placeOwed, live.howToOwed]).toEqual([true, true]);
  });

  it("a set that owes neither says neither, and still tells somebody cut off to step back", () => {
    const { said } = play(exercise("squat"), looped(video("prisoner_squat_2").video.frames, 20_000).map(legsOut), {}, { place: false, howTo: false });
    expect(kinds(said)).toEqual(["step back"]);
  });

  it("putting the phone where they were told to, it moving in their hand for 7 s is not yet \"Keep the phone still.\"", () => {
    const e = exercise("squat");
    const moving = (seconds: number, sayPlace: boolean): (string | undefined)[] => {
      const live = new LiveSet(e.counts, e.camera, 1, false, undefined, { needs: e.needs, spot: e.spot, sayPlace });
      const [a] = frames;
      if (a === undefined) throw new Error("no picture");
      return Array.from({ length: seconds * 30 }, (_, k) => live.next({ ...eventOf({ ...a, t: (k * 1000) / 30 }), spin: [2, 2, 2] }, { byHand: 0, target: null }).say?.words).filter((w) => w !== undefined);
    };
    const place = wordsFor("place the phone");
    expect([moving(7, true), moving(10, true), moving(7, false)]).toEqual([[place], [place, STILL_WORDS], [STILL_WORDS]]);
  });
});

describe("three movements in a row that are not the exercise: how to do it, once a set (53n)", () => {
  // Kd, 2026-12-22: "after three movements in a row that are not the exercise, the coach says how to do it, once a set."
  const none = { place: false, howTo: false };
  const curls = (ms: number) => looped(withLeadIn(video("curl_seated_dumbbell_1").video).frames, ms);
  const squats = (ms: number) => looped(withLeadIn(video("prisoner_squat_1").video).frames, ms);
  const cue = (e: CameraExercise): string => e.camera?.cue?.words ?? "";

  it("Maya, on the squat in her tenth workout with it, curls instead: told how to squat, once; the screen says it as long; no count, no other word on it", () => {
    const e = exercise("squat");
    const { said, views } = play(e, curls(60_000), {}, none);
    expect(kinds(said).filter((k) => k === "how to")).toHaveLength(1);
    const at = said.find((s) => s.kind === "how to")?.t ?? 0;
    expect(said.find((s) => s.kind === "how to")?.words).toBe(cue(e));
    const shown = views.filter(({ w }) => w.line?.words === cue(e) || w.advice === cue(e)).map(({ t }) => t);
    expect([shown[0], Math.round(((shown[shown.length - 1] ?? 0) - at) / 100) / 10]).toEqual([at, HOW_TO_MS / 1000]);
    expect(views[views.length - 1]?.w.reps).toBe(0);
    expect(views.filter(({ w }) => w.line !== null && w.line.words !== cue(e)).map(({ w }) => w.line?.words).filter((w) => w !== NO_REPS_WORDS)).toEqual([]);
  });

  it("every exercise the camera counts by reps says its own, whichever other movement is made; one with no camera file has no words for it", () => {
    const [curling, squatting] = [curls(25_000), squats(20_000)];
    // Each set is played only until it is said: that it is said once is Maya's, above.
    const wrong = CAMERA_EXERCISES.flatMap((e) => {
      if ("hold" in e.counts) return [];
      const live = new LiveSet(e.counts, e.camera, 1, false, undefined, { needs: e.needs, spot: e.spot, sayPlace: false });
      let words: string | null = null;
      const arms = /arm|wrist/.test(e.counts.movement.drive.measure);
      for (const f of e.camera === null ? curling.slice(0, 300) : arms ? squatting : curling) {
        const { say } = live.next(eventOf(f), { byHand: 0, target: null });
        if (say?.kind !== "how to") continue;
        words = say.words;
        break;
      }
      const due = e.camera?.cue?.words ?? null;
      return words === due && (e.camera === null || due !== null) ? [] : [`${e.key}: ${words ?? "nothing"}`];
    });
    expect(wrong).toEqual([]);
  }, 120_000);

  it("the first workout: told how to as she is seen; the movements made while it is said are not the three; then told again, never sooner", () => {
    const { said } = play(exercise("squat"), curls(40_000));
    const at = said.filter((s) => s.kind === "how to").map((s) => s.t);
    expect(at).toHaveLength(2);
    expect((at[1] ?? 0) - (at[0] ?? 0)).toBeGreaterThan(HOW_TO_MS + 3_000);
  });

  it("the voice saying something else: it waits until it is quiet; counted by hand, or squatting properly after: nothing more", () => {
    const loud = play(exercise("squat"), curls(40_000), { speaking: (t) => t < 20_000 }, none).said.filter((s) => s.kind === "how to");
    expect(loud).toHaveLength(1);
    expect(loud[0]?.t).toBeGreaterThanOrEqual(20_000);
    expect(kinds(play(exercise("squat"), squats(40_000), {}, none).said)).toEqual([]);
  });
});

describe("the guide's own clock, answer by answer", () => {
  // 53q-ii.
  it("cut off at the sides alone for 2 s, 8 s after the phone stood: the phone may be turned too, once; a turn that would not help for half a second takes it back", () => {
    const part = { view: "part", turning: true } as const;
    expect(run(20_000, () => part)).toEqual([["back or turn", STEP_BACK_MS]]);
    // Not for long enough yet when the line is due: the plain one, and then the one that says more.
    expect(run(20_000, (t) => ({ view: "part", turning: t >= STEP_BACK_MS - 1_000 }))).toEqual([["step back", STEP_BACK_MS], ["back or turn", STEP_BACK_MS - 1_000 + PART_MS]]);
    // Told of turning, they are not told a second time to move it back, the parts then cut off elsewhere.
    expect(run(20_000, (t) => ({ view: "part", turning: t < 12_000 }))).toEqual([["back or turn", STEP_BACK_MS]]);
    // The phone moved, as they were told: nothing more is said of it.
    expect(run(20_000, (t) => ({ ...part, standing: t < 9_000 || t > 11_000, ...(t > 11_000 ? { view: "all" as const, turning: false, inPosition: true } : {}) }))).toEqual([["back or turn", STEP_BACK_MS]]);
    const guide = new SetUpGuide({ place: false, howTo: false }, false);
    const shown: (string | null)[] = [];
    for (let t = 0; t <= 14_000; t += 100) shown.push(guide.next(seen(t, { view: "part", turning: t < 10_000 || (t >= 10_200 && t < 12_000) })).advice);
    expect([...new Set(shown)]).toEqual([null, "back or turn", "step back"]);
    expect(shown.lastIndexOf("back or turn") * 100).toBe(12_000 + OVER_MS - 200);
  });

  const seen = (t: number, over: Partial<GuideSeen> = {}): GuideSeen => ({ t, gap: false, standing: true, view: "all", turning: false, inPosition: false, ready: false, still: false, inRep: false, count: 0, begun: false, told: false, waits: false, unread: false, asked: false, others: null, quiet: true, ...over });
  const run = (ms: number, at: (t: number) => Partial<GuideSeen>, owed = { place: false, howTo: false }, timed = false): [string, number][] => {
    const guide = new SetUpGuide(owed, timed);
    const out: [string, number][] = [];
    for (let t = 0; t <= ms; t += 100) {
      const { say } = guide.next(seen(t, at(t)));
      if (say !== null) out.push([say, t]);
    }
    return out;
  };
  const trying = { inPosition: true, ready: true };
  /** From when to when the screen says how to count by hand. */
  const byHand = (ms: number, at: (t: number) => Partial<GuideSeen>): [number, number][] => {
    const guide = new SetUpGuide({ place: false, howTo: false }, false);
    const out: [number, number][] = [];
    let from: number | null = null;
    for (let t = 0; t <= ms; t += 100) {
      const on = guide.next(seen(t, at(t))).advice === "by hand";
      if (on) from ??= t;
      else if (from !== null) {
        out.push([from, t]);
        from = null;
      }
    }
    return from === null ? out : [...out, [from, Number.POSITIVE_INFINITY]];
  };
  /** The angle is told once 20 s have been tried; after 20 more, how to count by hand (53o's re-check, N1). */
  const HAND = 2 * NO_REPS_MS;
  it.each<[string, (t: number) => Partial<GuideSeen>, [number, number][]]>([
    ["the camera has them, nothing counts and they go on: for as long as the angle's own words, after as long again as the angle took, and again after that", () => trying, [[HAND, HAND + NO_REPS_SHOWN_MS + OVER_MS], [HAND + NO_REPS_MS, HAND + NO_REPS_MS + NO_REPS_SHOWN_MS + OVER_MS]]],
    ["... a rep counts with it up: gone in that very answer", (t) => ({ ...trying, count: t >= HAND + 2_000 ? 1 : 0 }), [[HAND, HAND + 2_000]]],
    ["... they rest once told of the angle: never", (t) => ({ ...trying, still: t > NO_REPS_MS }), []],
    ["... they move the phone once told, and try again: 20 s from when it stands", (t) => ({ ...trying, standing: t < 25_000 || t >= 28_000 }), [[27_900 + NO_REPS_MS, 27_900 + NO_REPS_MS + NO_REPS_SHOWN_MS + OVER_MS]]],
    ["asked to hold still in vain: 8 s, the angle, 8 s more, and until the camera has them", (t) => (t < 30_000 ? { asked: true, waits: true } : trying), [[ASKED_MS + NO_REPS_SHOWN_MS, 30_000]]],
    ["... the phone moved with it up: gone, and only after they are asked in vain again", (t) => ({ asked: true, waits: true, standing: t < 20_000 || t >= 23_000 }), [[ASKED_MS + NO_REPS_SHOWN_MS, 20_000 + ELSEWHERE_MS + OVER_MS], [22_900 + ASKED_MS, Number.POSITIVE_INFINITY]]],
    ["a set that had counted, the phone knocked, asked in vain: after 16 s, until the camera has them", (t) => ({ asked: true, count: 4, ready: t >= 25_000 }), [[ASKED_MS + NO_REPS_SHOWN_MS, 25_000]]],
    ["reps counting: never", () => ({ ...trying, count: 2 }), []],
    ["asked in vain, the phone knocked for 0.4 s every 7 s: all the same, the time it was knocked left out", (t) => ({ asked: true, waits: true, standing: t % 7_000 < 6_600 }), [[ASKED_MS + NO_REPS_SHOWN_MS + 400, Number.POSITIVE_INFINITY]]],
  ])("how to count by hand: %s", (_name, at, expected) => {
    // The first showings, or none in all that time.
    const all = byHand(70_000, at);
    const got = expected.length === 0 ? all : all.slice(0, expected.length);
    expect(got).toHaveLength(expected.length);
    got.forEach(([from, to], k) => {
      const [a = 0, b = 0] = expected[k] ?? [];
      expect(Math.abs(from - a)).toBeLessThanOrEqual(200);
      expect(to === b || Math.abs(to - b) <= 200).toBe(true);
    });
  });
  it("three reps counted by hand before the camera came on: \"step back\" does not blink where one picture is read otherwise", () => {
    const guide = new SetUpGuide({ place: false, howTo: false }, false);
    const shown: (string | null)[] = [];
    for (let t = 0; t <= 20_000; t += 100) shown.push(guide.next(seen(t, { count: 3, view: t % 1_500 === 0 ? "all" : "part" })).advice);
    const from = shown.indexOf("step back");
    expect(from).toBeGreaterThan(0);
    expect(shown.slice(from).every((a) => a === "step back")).toBe(true);
  });
  it.each<[string, (t: number) => Partial<GuideSeen>, [string, number][]]>([
    ["whole in view, never in position: the start position, then that no rep counts", () => ({}), [["start position", START_MS], ["no reps", NO_REPS_MS]]],
    ["in position from the first: nothing until 20 s of trying", () => trying, [["no reps", NO_REPS_MS]]],
    ["standing ready, at rest: nothing, however long", () => ({ ...trying, still: true }), []],
    ["still and out of position, loading a bar or sitting by it: the start position, and never that no rep counted", () => ({ still: true }), [["start position", START_MS]]],
    ["reps counting: nothing", () => ({ ...trying, count: 1 }), []],
    ["20 s to get into position, then ready: the wait for a rep begins at ready", (t) => (t < 19_000 ? { view: "all", waits: true } : trying), [["no reps", 18_900 + NO_REPS_MS]]],
    ["told why a rep did not count every 10 s: the phone's angle is not what is wrong", (t) => ({ ...trying, told: t % 10_000 === 0 }), []],
    ["20 s reached in the middle of a rep: said once it is over", (t) => ({ ...trying, inRep: t >= 15_000 && t < 23_000 }), [["no reps", 23_000]]],
    ["out of view half the time: only the time in view counts", (t) => ({ ready: true, view: t % 2_000 < 1_000 ? "all" : "nobody" }), [["no reps", 2 * NO_REPS_MS]]],
    ["a part out of the picture from the first", () => ({ view: "part" }), [["step back", STEP_BACK_MS]]],
    ["out of it only at the eighth second, for a moment", (t) => ({ view: t > 7_500 && t < 7_500 + PART_MS ? "nobody" : "all", ...trying, inPosition: false, count: 1 }), []],
    ["the phone put down after 10 s: 8 s from then", (t) => (t < 10_000 ? { standing: false, view: "nobody" } : { view: "part" }), [["step back", 10_000 - 100 + STEP_BACK_MS]]],
    ["another line says what to do: no second one on the start position", () => ({ waits: true }), []],
    ["the voice never quiet: nothing", () => ({ quiet: false }), []],
    ["three others, again and again: how to do it, once; then, no rep counted, the angle, the time it takes to say left out", (t) => ({ ...trying, others: t >= 6_000 ? t - 4_000 : null }), [["how to again", 6_000], ["no reps", NO_REPS_MS + HOW_TO_MS - 100]]],
    ["three others, with reps counted before them: how to do it all the same", (t) => ({ ...trying, count: 4, begun: true, others: t >= 6_000 ? 2_000 : null }), [["how to again", 6_000]]],
    ["three others while a rep is under way: said once it is over", (t) => ({ ...trying, count: 1, others: 2_000, inRep: t < 3_000 }), [["how to again", 3_000]]],
    ["three others while the camera waits for something else: that first", (t) => ({ ...trying, count: 1, others: 2_000, waits: t < 3_000 }), [["how to again", 3_000]]],
    ["three others while the phone is moving: nothing", () => ({ ...trying, count: 1, others: 2_000, standing: false }), []],
  ])("%s", (_, at, expected) => {
    expect(run(45_000, at)).toEqual(expected);
  });

  it("how to do it is said as soon as they are seen, though they have still to hold still or turn; never during a rep, nor to nobody", () => {
    const owed = { place: false, howTo: true };
    expect(run(3_000, (t) => ({ view: t < 1_000 ? "nobody" : "all", waits: true }), owed)).toEqual([["how to", 1_000]]);
    expect(run(3_000, () => ({ ...trying, inRep: true }), owed)).toEqual([]);
    expect(run(3_000, () => ({ view: "part" }), owed)).toEqual([]);
  });

  it("the first reps counted by hand, then the camera turned on: where the phone goes and how to do it are said all the same, and never that no rep counted", () => {
    const owed = { place: true, howTo: true };
    expect(run(45_000, () => ({ ...trying, count: 2 }), owed)).toEqual([["place", 0], ["how to", 100]]);
    // The camera's own first rep counted, they are under way.
    expect(run(45_000, () => ({ ...trying, count: 1, begun: true }), owed)).toEqual([]);
  });

  it("told how to do it as they are seen: only three others begun since they have heard it count, and it is no longer owed", () => {
    const owed = { place: false, howTo: true };
    expect(run(HOW_TO_MS + 5_000, (t) => ({ ...trying, count: 1, others: t >= 4_000 ? t - 3_000 : null }), owed)).toEqual([["how to", 0], ["how to again", HOW_TO_MS + 3_000]]);
    const guide = new SetUpGuide(owed, false);
    expect(guide.next(seen(0, { ...trying, begun: true, count: 1, others: 0 })).say).toBe("how to again");
    expect(guide.owes("how to")).toBe(false);
  });

  it("a hold has no reps: never told that none counted; the start position, yes", () => {
    expect(run(45_000, () => ({}), undefined, true)).toEqual([["start position", START_MS]]);
    expect(run(45_000, () => ({ ready: true, inPosition: true }), undefined, true)).toEqual([]);
  });

  it("a rest between tries no longer than 3 s is trying: four tries of 5 s", () => {
    const at = run(30_000, (t) => ({ ...trying, still: t % 5_000 >= 5_000 - REST_MS }));
    expect(at).toEqual([["no reps", NO_REPS_MS]]);
  });

  it("after a Pause the waits begin again, and the time away is not time in view", () => {
    const guide = new SetUpGuide({ place: false, howTo: false }, false);
    const said: [string, number][] = [];
    for (const t of [...Array.from({ length: 51 }, (_, k) => k * 100), ...Array.from({ length: 70 }, (_, k) => 60_000 + k * 100)]) {
      const { say } = guide.next(seen(t, { gap: t === 60_000 }));
      if (say !== null) said.push([say, t]);
    }
    expect(said).toEqual([["start position", 60_000 + START_MS]]);
  });

  it("what the screen shows does not flicker: it goes once what called for it has been over half a second", () => {
    const guide = new SetUpGuide({ place: false, howTo: false }, false);
    const shown = Array.from({ length: 130 }, (_, k) => guide.next(seen(k * 100, { view: k === 100 || k >= 120 ? "all" : "part", inPosition: k === 100 || k >= 120 })).advice);
    expect(shown.slice(79, 127)).toEqual([null, ...Array.from({ length: 45 }, () => "step back"), null, null]);
  });
});

describe("what is said, and shown", () => {
  it("who can step back is decided for each exercise, by name: a new one fails here until somebody has asked whether a person with it in their hands, on their back or under it can walk backwards", () => {
    expect(CAMERA_EXERCISES.filter((e) => e.spot === "free").map((e) => e.key).sort()).toEqual([
      "barbell-curl", "calf-raise", "dumbbell-calf-raise", "dumbbell-power-clean", "dumbbell-reverse-lunge", "dumbbell-romanian-deadlift", "dumbbell-shoulder-press", "dumbbell-squat-snatch",
      "goblet", "kettlebell-deadlift", "kettlebell-forward-lunge", "kettlebell-front-squat", "kettlebell-overhead-press", "kettlebell-push-press",
      "kettlebell-snatch", "kettlebell-thruster", "lunge", "one-handed-kettlebell-swing", "overhead-triceps-extension", "plate-front-raise",
      "plate-goblet-squat", "plate-lunge", "plate-overhead-press", "prisoner-squat", "pvc-front-squat", "pvc-overhead-squat",
      "pvc-snatch-grip-deadlift", "squat", "squat-jack", "squat-jump", "standing-ez-bar-curl", "sumo-squat", "two-handed-kettlebell-swing",
    ]);
  });

  it("every exercise says what the camera needs of the body, as its movement reads it", () => {
    const unseen = new Map(readFiles().movements.map(({ file }) => [file.name, "rules" in file ? file.rules.flatMap((r) => r.unseen ?? []) : "unseen" in file ? [file.unseen] : []]));
    for (const e of CAMERA_EXERCISES) {
      const name = "movement" in e.counts ? e.counts.movement.name : e.counts.hold.name;
      expect(new Set(unseen.get(name)), e.key).toEqual(new Set([`Keep your ${e.needs} body in view.`]));
    }
  });

  it("each has a recorded line of its own, and the screen says the coach's first wording, but for the one too long to read", () => {
    const lines = (["place", "step back", "start position", "no reps"] as const).flatMap((line) =>
      (["whole", "upper"] as const).flatMap((needs) =>
        (["free", "fixed"] as const).flatMap((spot) =>
          ([undefined, "side on", "near hand", "near hand, dumbbell", "near leg", "in front", "head end"] as const).flatMap((side) => [true, false].map((picture) => guideWhen(line, { needs, spot, ...(side === undefined ? {} : { side }) }, picture))),
        ),
      ),
    );
    for (const when of lines) expect(VOICE.lines.filter((l) => l.when === when), when).toHaveLength(1);
    expect(adviceWords("no reps", { needs: "whole", spot: "free" }, true)).toBe(NO_REPS_WORDS);
    expect(adviceWords("no reps", { needs: "whole", spot: "free" }, false)).toBe(wordsFor("no reps alone"));
    for (const when of lines) if (when !== "no reps") expect(wordsFor(when).length).toBeLessThanOrEqual(80);
  });

  it("no line says a phone matches a picture, or that the angle is wrong (Kd, 2026-12-17)", () => {
    const words = VOICE.lines.filter((l) => /^(place_phone|step_back|phone_back|start_position|no_reps)/.test(l.id)).flatMap((l) => l.wordings);
    expect(words.length).toBe(36);
    for (const w of [...words, NO_REPS_WORDS]) expect(w).not.toMatch(/phone matches|match(es)? the picture|wrong/i);
    for (const w of VOICE.lines.filter((l) => l.when.endsWith("alone") || l.when.endsWith("side on") || l.when.includes("near hand") || l.when.endsWith("near leg") || l.when.endsWith("in front") || l.when.endsWith("head end")).flatMap((l) => l.wordings)) expect(w).not.toMatch(/picture/i);
  });

  // 54t-i's round one (H1, H2): with no picture of its own, an exercise counted only side on is told so ("facing you" was false: a
  // kettlebell snatch facing the phone counts 0 of 2), and a one-handed one counted side on is told to hold the bell in the hand
  // nearer the phone (in the far hand the body hides the arm that holds it, and the camera counts nothing). With a picture, the
  // picture shows where the phone goes.
  it("where the phone goes, with no picture: side on for a swing, side on with the bell in the hand nearer it for a one-handed swing or a snatch", () => {
    const placeOf = (key: string) => {
      const e = CAMERA_EXERCISES.find((x) => x.key === key);
      if (e === undefined) throw new Error(key);
      return { needs: e.needs, spot: e.spot, ...(e.side === undefined ? {} : { side: e.side }) };
    };
    expect(["two-handed-kettlebell-swing", "one-handed-kettlebell-swing", "kettlebell-snatch", "squat"].map((k) => [k, guideWhen("place", placeOf(k), false), guideWhen("place", placeOf(k), true)])).toEqual([
      ["two-handed-kettlebell-swing", "place the phone side on", "place the phone"],
      ["one-handed-kettlebell-swing", "place the phone near hand", "place the phone"],
      ["kettlebell-snatch", "place the phone near hand", "place the phone"],
      ["squat", "place the phone alone", "place the phone"],
    ]);
    // No rep after a while (the re-check's L7): the same lines, said again, so a member who changed hands for the next set is told.
    expect(["two-handed-kettlebell-swing", "one-handed-kettlebell-swing", "squat"].map((k) => [k, guideWhen("no reps", placeOf(k), false), guideWhen("no reps", placeOf(k), true)])).toEqual([
      ["two-handed-kettlebell-swing", "place the phone side on", "no reps"],
      ["one-handed-kettlebell-swing", "place the phone near hand", "no reps"],
      ["squat", "no reps alone", "no reps"],
    ]);
    expect(adviceWords("no reps", placeOf("kettlebell-snatch"), false)).toBe("Stand side on to your phone, the bell in the hand nearer it.");
    expect(wordsFor("place the phone side on")).toBe("Stand your phone a few steps away, side on to you.");
    expect(wordsFor("place the phone near hand")).toBe("Stand side on to your phone, the bell in the hand nearer it.");
    // Only these say it yet: every other exercise keeps what it said.
    expect(CAMERA_EXERCISES.filter((e) => e.side !== undefined).map((e) => [e.key, e.side])).toEqual([
      ["incline-dumbbell-chest-fly", "in front"],
      ["bent-over-barbell-row", "side on"],
      ["one-arm-kettlebell-row", "near hand"],
      ["seated-cable-row", "side on"],
      ["plate-loaded-low-row", "side on"],
      // The pulls from above (54o-ii): the lat pulldowns count from in front and to one side, from behind and from the side, so no place is named.
      ["straight-arm-lat-pulldown", "side on"],
      ["cable-face-pull", "side on"],
      // The straight arms (54p): the halos count from in front, half turned and from the side, so no place is named.
      ["pvc-shoulder-pass-through", "side on"],
      ["chest-supported-reverse-fly", "head end"],
      ["two-handed-kettlebell-swing", "side on"],
      ["one-handed-kettlebell-swing", "near hand"],
      ["kettlebell-snatch", "near hand"],
      ["dumbbell-squat-snatch", "near hand, dumbbell"],
      ["bar-facing-burpee", "side on"],
      ["leg-extension", "side on"],
      ["lying-leg-curl", "side on"],
      ["standing-leg-curl", "near leg"],
      ["horizontal-leg-press", "side on"],
      ["parallel-bar-dip", "side on"],
      ["band-assisted-parallel-bar-dip", "side on"],
      ["weighted-parallel-bar-dip", "side on"],
      ["captains-chair-straight-leg-raise", "side on"],
      ["parallel-bar-knee-raise", "side on"],
      ["parallel-bar-leg-raise", "side on"],
      ["decline-bench-reverse-crunch", "side on"],
      ["l-sit", "side on"],
    ]);
  });

  // 54r: in a standing leg curl one leg works and the other stands straight beside it, hiding it between two curls where it is the far one.
  it("a standing leg curl: told to work the leg nearer the phone, first and when no rep has counted", () => {
    const e = CAMERA_EXERCISES.find((x) => x.key === "standing-leg-curl");
    if (e === undefined) throw new Error("no standing leg curl");
    const place = setUpOf(e);
    expect([guideWhen("place", place, false), guideWhen("no reps", place, false), guideWhen("place", place, true), guideWhen("no reps", place, true)]).toEqual([
      "place the phone near leg",
      "place the phone near leg",
      "place the phone",
      "no reps",
    ]);
    expect(adviceWords("no reps", place, false)).toBe("Stand side on to your phone, the working leg nearer it.");
  });

  // 54r: the leg extension's clip is drawn from half in front, where the roller hides both feet and the camera counts nothing: told "like the
  // picture", a member would put the phone there. 54o-ii: and the face pull's is drawn from behind, where the camera loses reps.
  const OVER_PICTURE = ["cable-face-pull", "leg-extension"];
  it.each(OVER_PICTURE)("%s: its phone goes to the side, said with its picture on the screen too, first and when no rep has counted", (key) => {
    const e = CAMERA_EXERCISES.find((x) => x.key === key);
    if (e === undefined) throw new Error(`no ${key}`);
    for (const picture of [true, false]) {
      expect([guideWhen("place", setUpOf(e), picture), guideWhen("no reps", setUpOf(e), picture)]).toEqual(["place the phone side on", "place the phone side on"]);
      expect(placeWords(setUpOf(e), picture)).toBe("Stand your phone a few steps away, side on to you.");
    }
  });
  it("no other side-on exercise's is", () => {
    expect(CAMERA_EXERCISES.filter((x) => x.overPicture === true).map((x) => x.key).sort()).toEqual(OVER_PICTURE);
  });

  // 54t-iii: the same for one dumbbell, in its own words: two of Kd's five dumbbell squat snatchers hold it in the far hand, and the camera
  // counts nothing of theirs.
  it("one dumbbell snatched: told to hold the dumbbell, never a bell, in the hand nearer the phone, first and when no rep has counted", () => {
    const e = CAMERA_EXERCISES.find((x) => x.key === "dumbbell-squat-snatch");
    if (e?.side === undefined) throw new Error("the dumbbell squat snatch says no side");
    const place = { needs: e.needs, spot: e.spot, side: e.side };
    expect([guideWhen("place", place, false), guideWhen("place", place, true), guideWhen("no reps", place, false), guideWhen("no reps", place, true)]).toEqual([
      "place the phone near hand, dumbbell",
      "place the phone",
      "place the phone near hand, dumbbell",
      "no reps",
    ]);
    expect(adviceWords("no reps", place, false)).toBe("Stand side on to your phone, the dumbbell in the hand nearer it.");
    expect(VOICE.lines.filter((l) => l.when === "place the phone near hand, dumbbell").flatMap((l) => l.wordings).filter((w) => /bell in the hand/.test(w) && !/dumbbell in the hand/.test(w))).toEqual([]);
  });

  // 54n-ii: the incline fly's own picture shows the man from behind the bench, where the camera sees nobody: told "like the picture",
  // a member would put the phone there and nothing would count.
  it("the incline fly's phone goes in front of the bench, said with its picture on the screen too, first and when no rep has counted", () => {
    const fly = CAMERA_EXERCISES.find((x) => x.key === "incline-dumbbell-chest-fly");
    if (fly?.side === undefined) throw new Error("the incline fly says no side");
    const place = { needs: fly.needs, spot: fly.spot, side: fly.side };
    for (const picture of [true, false]) {
      expect([guideWhen("place", place, picture), guideWhen("no reps", place, picture)]).toEqual(["place the phone in front", "place the phone in front"]);
      expect(adviceWords("no reps", place, picture)).toBe("Place your phone in front of the bench, a few steps past your feet.");
    }
    // The decline fly's picture is taken from the head of the bench, where its phone stands: told to match it, as any other.
    expect(CAMERA_EXERCISES.find((x) => x.key === "decline-dumbbell-chest-fly")?.side).toBeUndefined();
  });
});
