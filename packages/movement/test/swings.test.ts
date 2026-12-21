// The kettlebell swings and the kettlebell snatch (ROADMAP 54t-i; spec Part 2 §12.5 "As built, the kettlebell swings and the
// snatch"): Kd's Two-Handed Kettlebell Swing and One-Handed Kettlebell Swing folders, one movement (the trunk bends forward at
// the hips and stands tall again, the bell low between the legs at the bottom and floating to the chest or the eyes after it),
// and his Kettlebell Snatch folder, another (the same swing carried on to a straight arm overhead). The worst thing: a proper
// swing or snatch not counted, or wrongly told to change its form; or a member who chose the deadlift, the good morning or the
// squat counted for swings. The real videos first; then each reading the job added, drawn on its own by its own name.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, type ExerciseCamera, type Movement, type MovementRule } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { alsoOf, asRead, fit, proofVideos, readExercise, readMovement, replayTable, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { forMovement } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const SWING = readMovement("swing");
const SNATCH = readMovement("kettlebell-snatch");
const VIDEOS = proofVideos();
/** Each exercise, its movement and the sets of its own folder, by their labels in the proof. */
const FILES = {
  two_handed_kettlebell_swing: [SWING, /^(swing_kettlebell|fresh_swing_kettlebell_)/],
  one_handed_kettlebell_swing: [SWING, /^(fresh_swing_one_hand|swing_one_hand_)/],
  kettlebell_snatch: [SNATCH, /snatch_kettlebell/],
} as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper swing or snatch is never miscounted, nor wrongly told to change its form", () => {
  it("every set Kd's three folders hold is tried: 6 swing sets of 6 people, 13 swings; 1 snatch set, 4 snatches", () => {
    const sum = (vs: readonly { entry: { reps: number | null; person: string } }[]): [number, number, number] => [vs.length, new Set(vs.map((v) => v.entry.person)).size, vs.reduce((n, v) => n + (v.entry.reps ?? 0), 0)];
    expect([sum(judgedOf(SWING)), sum(judgedOf(SNATCH))]).toEqual([
      [6, 6, 13],
      [1, 1, 4],
    ]);
    // The man in the beanie is filmed by a hand that follows him closer: reported, never judged. The woman facing the phone is
    // written in plain sight (the next test).
    expect(VIDEOS.filter((v) => v.entry.movement === SNATCH.name && v.entry.reps === null).map((v) => v.video.label)).toEqual(["snatch_kettlebell_1"]);
  });

  it.each(Object.entries(FILES))("%s: each of its sets counts every rep counted by eye, nothing marked, and the coach says only the count", (id, [movement, labels]) => {
    const file: ExerciseCamera = readExercise(id, movement);
    const rows = judgedOf(movement)
      .filter((v) => labels.test(v.video.label))
      .map((v) => {
        const run = runMovement(movement, v.video, file);
        return [v.video.label, v.entry.reps, run.count, made(run.reps), saidOf(run.reps, speaking(file, movement)).map((s) => s.words), told(run.reps)];
      });
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows.filter((r) => r[1] !== r[2] || (r[3] as string[]).length > 0 || (r[4] as string[]).length > 0 || (r[5] as string[]).length > 0)).toEqual([]);
  });

  it("the two swings are twins: each file counts the other's sets as its own, nothing marked, nothing said", () => {
    for (const [id, other] of [
      ["two_handed_kettlebell_swing", FILES.one_handed_kettlebell_swing[1]],
      ["one_handed_kettlebell_swing", FILES.two_handed_kettlebell_swing[1]],
    ] as const) {
      const file = readExercise(id, SWING);
      const rows = judgedOf(SWING)
        .filter((v) => other.test(v.video.label))
        .map((v) => {
          const run = runMovement(SWING, v.video, file);
          return [v.video.label, v.entry.reps, run.count, made(run.reps).length + saidOf(run.reps, speaking(file, SWING)).length + told(run.reps).length];
        });
      expect(rows.length).toBe(3);
      expect(rows.filter((r) => r[1] !== r[2] || r[3] !== 0)).toEqual([]);
    }
  });

  it("the limit in plain sight: the woman snatching facing the phone, her trunk's lean towards it refused on the picture, counts 0 and is told nothing", () => {
    const v = VIDEOS.find((x) => x.video.label === "snatch_kettlebell_2");
    if (v === undefined) throw new Error("no snatch_kettlebell_2");
    expect([v.entry.reps, v.entry.sets, forMovement(v.entry, SNATCH.name).open?.startsWith("54t-i: facing the phone")]).toEqual([2, false, true]);
    const run = runMovement(SNATCH, v.video, readExercise("kettlebell_snatch", SNATCH));
    expect([run.count, told(run.reps), saidOf(run.reps, speaking(readExercise("kettlebell_snatch", SNATCH), SNATCH)).length]).toEqual([0, [], 0]);
  });
});

describe("the worst thing the other way: no swing or snatch is counted by another movement, nor told anything", () => {
  const mine = VIDEOS.filter((v) => v.entry.movement === SWING.name || v.entry.movement === SNATCH.name);
  it.each(["deadlift", "good-morning", "hip-extension", "squat", "lunge", "push-press", "overhead-press", "thruster", "swing", "kettlebell-snatch"])("under the %s, as filmed", (name) => {
    const movement = readMovement(name);
    const rows = mine.filter((v) => v.entry.movement !== movement.name && forMovement(v.entry, movement.name).open === undefined).map((v) => [v.video.label, runMovement(movement, v.video)] as const);
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows.filter(([, run]) => run.count !== 0 || told(run.reps).length > 0).map(([label, run]) => [label, run.count, told(run.reps)])).toEqual([]);
  });
});

// ── Each reading the job added, drawn on its own ─────────────────────────────────────────────────────────────────
interface Body {
  /** The trunk's lean from upright; the hips' height above the floor, legs; the straighter knee; the higher upper arm's lean
   *  from hanging; both wrists' heights above the floor, legs. A null is a reading the camera did not give. */
  trunk: number;
  hips: number;
  knees: number;
  arm: number | null;
  wrists: number | null;
}
const ASPECT = 9 / 16;
const STEP = 1000 / 30;
const ramp = (t: number, from: number, to: number): number => (t <= from ? 0 : t >= to ? 1 : (t - from) / (to - from));
const between = (a: number, b: number, k: number): number => a + (b - a) * k;

interface Swing {
  /** How far the trunk leans at the bottom; how far the hips sink, legs; the arm's lean at the bottom; the hands' height there;
   *  the arm's top after the bottom. */
  lean: number;
  sink: number;
  armBottom: number;
  wristsBottom: number | null;
  top: number;
  /** The arm comes back down from its top to `settle` before the rep is judged (a lockout that does not stay). */
  settle?: number;
  /** The arm unread from the bottom on, for this long, ms (the hands out of the picture). */
  hidden?: number;
}
/** One swing as Kd's people do one: standing tall, the bell held in front at the chest (90), until 1.5 s; the trunk forward to
 *  `lean` by 2.0 s, the bell low between the legs, held 0.1 s; upright again by 2.6 s, the arm rising to `top` by 2.9 s and
 *  held. */
const swing =
  (s: Swing) =>
  (t: number): Body => {
    const down = ramp(t, 1500, 2000) * (1 - ramp(t, 2100, 2600));
    const rise = ramp(t, 2100, 2900);
    const fall = s.settle === undefined ? 0 : ramp(t, 3000, 3200);
    const armUp = between(between(s.armBottom, s.top, rise), s.settle ?? s.top, fall);
    const arm = t < 1500 ? 90 : t < 2100 ? between(90, s.armBottom, ramp(t, 1500, 2000)) : armUp;
    const hiddenNow = s.hidden !== undefined && t >= 2050 && t < 2050 + s.hidden;
    return {
      trunk: between(8, s.lean, down),
      hips: 1.15 - s.sink * down,
      knees: between(175, 145, down),
      arm: hiddenNow ? null : arm,
      wrists: s.wristsBottom === null && down > 0.5 ? null : between(1.9, s.wristsBottom ?? 1.9, down),
    };
  };
const SWUNG: Swing = { lean: 65, sink: 0.15, armBottom: 45, wristsBottom: 0.7, top: 105 };

interface Rep {
  verdict: string;
  rule: string | null;
  reason: string | null;
}
function reps(shape: (t: number) => Body, movement: Movement = SWING, until = 6000): Rep[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: Rep[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const take = (r: { verdict: string; rule: string | null; reason: string | null } | null | undefined): void => {
    if (r !== null && r !== undefined) out.push({ verdict: r.verdict, rule: r.rule, reason: r.reason });
  };
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ["trunk lean", reading(d.trunk)],
      ["hips height", reading(d.hips)],
      ["left knee", reading(d.knees)],
      ["right knee", reading(d.knees - 1)],
      ["higher upper arm lean", reading(d.arm)],
      ["left upper arm lean", reading(d.arm)],
      ["right upper arm lean", reading(d.arm === null ? null : d.arm - 2)],
      ["left wrist height", reading(d.wrists)],
      ["right wrist height", reading(d.wrists === null ? null : d.wrists + 0.02)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.8, trunk: 0.5, onFloor: true, readings, fresh: false };
    take(m.next(body, measured).rep);
  }
  for (let last = m.finish(); last !== null; last = m.finish()) take(last.rep);
  return out;
}
const COUNTED: Rep[] = [{ verdict: "counted", rule: null, reason: null }];
const otherBy = (rule: string): Rep[] => [{ verdict: "other", rule, reason: null }];

describe("after the bottom, \"at most\": the most the reading reached there stays within its line (54t-i)", () => {
  it("a swing drawn as Kd's people do one, the bell to the chest: the swing counts it; the snatch, whose arm must go overhead, does not", () => {
    expect(reps(swing(SWUNG))).toEqual(COUNTED);
    expect(reps(swing(SWUNG), SNATCH)).toEqual(otherBy("arm overhead"));
  });

  it("the same swing to the eyes, the arm 125 degrees from hanging (the blonde woman's): a swing still", () => {
    expect(reps(swing({ ...SWUNG, top: 125 }))).toEqual(COUNTED);
  });

  it("a snatch, the arm locked out overhead: the snatch counts it; the swing does not, its bell above every swing's", () => {
    expect(reps(swing({ ...SWUNG, top: 165 }), SNATCH)).toEqual(COUNTED);
    expect(reps(swing({ ...SWUNG, top: 165 }))).toEqual(otherBy("bell below overhead"));
  });

  it("a bell that passes overhead and comes back down to the chest before the rep is judged: past the line once is past it", () => {
    // Read as the least after the bottom, as "after the bottom" was read for "at most" until 54t-i, the arm at the bottom (45)
    // would have kept it under the line, and the snatch would have counted as a swing.
    expect(reps(swing({ ...SWUNG, top: 165, settle: 95 }))).toEqual(otherBy("bell below overhead"));
  });

  it("the arm unread for half a second from the bottom on (a passer-by in front), within its line where it was seen: another movement, silent", () => {
    // Where the camera cannot see the arm after the bottom it cannot tell a swing from a snatch, nor a swing from a deadlift's
    // hidden arms: the rep is another movement ("or another movement"), so nobody doing something else is told to step into view.
    const rep = reps(swing({ ...SWUNG, hidden: 500 }));
    expect(rep).toEqual(otherBy("bell below overhead"));
  });
});

describe("what keeps every other movement out of the swing, each by its own line", () => {
  it("a good morning, the hands at the shoulders at the bottom: another movement, silent; its hands unseen there, the same", () => {
    expect(reps(swing({ ...SWUNG, armBottom: 85, wristsBottom: 1.25, top: 85 }))).toEqual(otherBy("hands low"));
    expect(reps(swing({ ...SWUNG, armBottom: 85, wristsBottom: null, top: 85 }))).toEqual(otherBy("hands low"));
  });

  it("a squat, the hips sinking half a leg: another movement, silent", () => {
    expect(reps(swing({ ...SWUNG, lean: 40, sink: 0.5 }))).toEqual(otherBy("hips sink little"));
  });

  it("a deadlift, a Romanian deadlift or a hang power clean, the arms hanging straight down at the bottom: another movement, silent", () => {
    expect(reps(swing({ ...SWUNG, armBottom: 13, wristsBottom: 0.5, top: 20 }))).toEqual(otherBy("bell swings back"));
  });

  it("a weight held back between the legs that never rises after the bottom: another movement, silent", () => {
    expect(reps(swing({ ...SWUNG, armBottom: 35, wristsBottom: 0.6, top: 30 }))).toEqual(otherBy("bell rises"));
  });

  it("a hinge too shallow to be a swing, the trunk 20 degrees forward: \"Go lower to count.\"", () => {
    expect(reps(swing({ ...SWUNG, lean: 28 }))).toEqual([{ verdict: "short", rule: "depth", reason: "Go lower to count." }]);
  });
});

describe("a line set from its reason needs no rep to be set, with a person left out only (movementCheck.ts `fit`, 54t-i)", () => {
  it("the snatch with its one setting person left out: every line from its reason or from the swing's six people, none from nothing", () => {
    const setting = VIDEOS.filter((v) => v.entry.movement === SNATCH.name && v.video.sets);
    expect(setting.map((v) => v.video.label)).toEqual(["fresh_snatch_kettlebell"]);
    // "hips sink little" is the swing's too (`alsoFrom`): with the bearded man left out, it is set from the swing's six people.
    const lines = fit(SNATCH, [], alsoOf(SNATCH, VIDEOS), VIDEOS, true).map((f) => [f.rule, f.rule === "hips sink little" ? f.bound > 0.3 && f.bound < 0.4 : f.bound, f.reps > 0]);
    expect(lines).toEqual([
      ["depth", 24, false],
      ["arm hangs", 91, false],
      ["arm overhead", 142, false],
      ["hands low", 1.13, true],
      ["hips sink little", true, true],
    ]);
  });

  // Round one's L1 and T2: the shortcut is for a fold alone. The full fit whose people read nothing, and a fitted line with no rep
  // in a fold, still refuse to set a line from nothing.
  it("the full fit with no rep of its own refuses, even for a line from its reason; a fold refuses a fitted line with no rep", () => {
    const also = alsoOf(SNATCH, VIDEOS);
    expect(() => fit(SNATCH, [], also, VIDEOS)).toThrow(/nothing to set it from/);
    const fitted: Movement = {
      ...SNATCH,
      rules: SNATCH.rules.map((r) => {
        if (r.name !== "arm hangs") return r;
        const copy: MovementRule = { ...r };
        delete copy.standard;
        return copy;
      }),
    };
    expect(() => fit(fitted, [], also, VIDEOS, true)).toThrow(/No rep of kettlebell-snatch read "arm hangs"/);
  });

  // Round one's L5: the snatch's depth is the swing's own line, copied: a change to the swing's depth fails here until it is copied.
  it("the snatch's depth is the swing's, kept equal", () => {
    const depth = (m: Movement): number | undefined => m.rules.find((r) => r.name === "depth")?.atLeast;
    expect(depth(SNATCH)).toBe(depth(SWING));
    expect(SNATCH.rules.find((r) => r.name === "depth")?.standard?.at).toBe(depth(SWING));
  });
});

// Round one's T1: a video written as told a movement's words (`told`, under it) is told only what the note promises, the camera's
// own "Keep your whole body in view." for a rep it lost, and never counted: as filmed and under every replay that must hold.
describe("each video written as told the swing's or the snatch's words hears only \"Keep your whole body in view.\", never a count", () => {
  it.each([
    ["swing", SWING],
    ["kettlebell-snatch", SNATCH],
  ] as const)("under the %s", (_name, movement) => {
    const written = asRead(VIDEOS, movement).filter((v) => v.entry.told !== undefined);
    expect(written.length).toBeGreaterThanOrEqual(1);
    for (const v of written) expect([v.video.label, v.entry.told?.includes("Keep your whole body in view.")]).toEqual([v.video.label, true]);
    const said = (reps: readonly { reason: string | null }[]): string[] => [...new Set(reps.flatMap((r) => (r.reason === null ? [] : [r.reason])))];
    const filmed = written.map((v) => [v.video.label, runMovement(movement, v.video)] as const);
    expect(filmed.filter(([, run]) => run.count !== 0 || said(run.reps).some((w) => w !== "Keep your whole body in view.")).map(([label, run]) => [label, run.count, said(run.reps)])).toEqual([]);
    const rows = replayTable(movement, written, REPLAYS.filter((r) => r.hold));
    expect(rows.filter((r) => r.count !== 0 || said(r.reps).some((w) => w !== "Keep your whole body in view.")).map((r) => [r.replay.name, r.label, r.count, said(r.reps)])).toEqual([]);
  });
});

// Round one's H1 and T3: Kd's one-handed swings and his snatch all hold the bell in the hand nearer the phone. With it in the far
// hand, side on, the body hides the arm that holds it: drawn here by marking that arm's elbow, wrist and hand unseen, the camera
// sees only the free arm, another movement's, and counts nothing and says nothing. So the coach tells the member, before the set,
// to hold the bell in the hand nearer the phone (the phone's set-up, `Place.side` "near hand").
describe("the bell in the far hand, side on: the camera sees only the free arm, counts nothing and says nothing", () => {
  const ARM = {
    left: [KP.left_elbow, KP.left_wrist, KP.left_pinky, KP.left_index, KP.left_thumb],
    right: [KP.right_elbow, KP.right_wrist, KP.right_pinky, KP.right_index, KP.right_thumb],
  } as const;
  const farHand = (v: ProofVideo, side: keyof typeof ARM): ProofVideo => ({
    ...v,
    video: {
      ...v.video,
      frames: v.video.frames.map((f) => ({ ...f, people: f.people.map((q) => ({ world: q.world, points: q.points.map((x, i): [number, number, number, number, number] => ((ARM[side] as readonly number[]).includes(i) ? [x[0], x[1], x[2], 0.05, 0.9] : [x[0], x[1], x[2], x[3], x[4]])) })) })),
    },
  });
  it.each([
    ["swing_one_hand_2 0.6-4.16 s", "left", "one_handed_kettlebell_swing", 2],
    ["swing_one_hand_1", "right", "one_handed_kettlebell_swing", 2],
    ["fresh_snatch_kettlebell", "right", "kettlebell_snatch", 4],
  ] as const)("%s, its %s (bell) arm unseen: %s counts 0 of the %i it counts as filmed, nothing said", (label, side, id, reps) => {
    const v = VIDEOS.find((x) => x.video.label === label);
    if (v === undefined) throw new Error(label);
    const movement = id === "kettlebell_snatch" ? SNATCH : SWING;
    const file = readExercise(id, movement);
    expect(runMovement(movement, v.video, file).count).toBe(reps);
    const run = runMovement(movement, farHand(v, side).video, file);
    expect([run.count, run.reps.flatMap((r) => (r.reason === null ? [] : [r.reason])), saidOf(run.reps, speaking(file, movement)).length]).toEqual([0, [], 0]);
  });
});

describe("each exercise's camera file: every common mistake of its research file, each marked", () => {
  it("the three files hold their research files' 9, 10 and 12 mistakes", () => {
    expect(Object.entries(FILES).map(([id, [movement]]) => readExercise(id, movement).mistakes.length)).toEqual([9, 10, 12]);
  });

  it.each(Object.entries(FILES))("%s checks nothing yet, so the camera counts it only; every mistake not checked says why", (id, [movement]) => {
    const file = readExercise(id, movement);
    expect(file.mistakes.filter((m) => m.camera === "checked").map((m) => m.id)).toEqual([]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });

  it("what the counting itself refuses: a swing squatted or taken overhead, a snatch squatted or stopped short of overhead (each another movement)", () => {
    const counting = (id: string, movement: Movement): string[] => readExercise(id, movement).mistakes.flatMap((m) => (m.camera === "counting" ? [`${m.id}: ${m.rule}`] : []));
    expect([counting("two_handed_kettlebell_swing", SWING), counting("one_handed_kettlebell_swing", SWING), counting("kettlebell_snatch", SNATCH)]).toEqual([
      ["knees_bend_too_much: hips sink little", "swings_too_high: bell below overhead"],
      ["knees_bend_too_much: hips sink little", "swings_too_high: bell below overhead"],
      ["soft_lockout: arm overhead", "knees_bend_too_much: hips sink little"],
    ]);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its merge
// on, any change to it or its movement raises its version here.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["two_handed_kettlebell_swing", "swing", 1, "a8aa578d36e774259ff3362c6ca14dae34740284ad7587966cfae36eecd63367"],
    ["one_handed_kettlebell_swing", "swing", 1, "a1f2470242eceac8367846fb958535df9300bf2dbdbfe5281dc665c9c71d49cc"],
    ["kettlebell_snatch", "kettlebell-snatch", 1, "dc6d01c1ce96d9ba6c386ebf27f2ae8b7e6b814851ba22d22be5ab418979aac1"],
  ] as const)("%s on the %s: its file and its movement's are what version %i was made from", (id, movement, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
