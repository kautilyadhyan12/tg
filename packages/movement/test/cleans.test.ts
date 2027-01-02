// The cleans (ROADMAP 54t-ii; spec Part 2 §12.5 "As built, the cleans"): Kd's Barbell Hang Power Clean and Dumbbell Power Clean
// folders, one movement (both hands rise from the thighs or the floor to the shoulders, the knees straightening as the weight is
// pulled and bending again as it is caught, and the lifter stands with it there), his Barbell Sumo Deadlift High Pull folder,
// another (the weight pulled to the chin with no catch), and his Barbell Clean and Jerk folder, a third (the clean driven on
// overhead). The worst thing: a proper clean, high pull or clean and jerk not counted, or wrongly told to change its form; or a
// member who chose the deadlift, the swing, the curl, the lunge or the push press counted for one. The real videos first; then
// each reading the job added, drawn on its own by its own name.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, replayTable, runMovement } from "../scripts/movementCheck.js";
import { REPLAYS } from "../scripts/replays.js";
import { MOVEMENT_VIDEOS, forMovement } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const CLEAN = readMovement("clean");
const HIGH_PULL = readMovement("high-pull");
const CLEAN_AND_JERK = readMovement("clean-and-jerk");
/** The three movements' own, and the two others named below: every kept video held at once took this file past GitHub's 4 GB (54o-ii). */
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((e) => ["clean", "high-pull", "clean-and-jerk"].includes(e.movement ?? "") || /\/(prisoner_squat_1|thruster_barbell_3)$/.test(e.file)));
/** Each exercise, its movement and the sets of its own folder, by their labels in the proof. */
const FILES = {
  barbell_hang_power_clean: [CLEAN, /^hang_power_clean_barbell_/],
  dumbbell_power_clean: [CLEAN, /^power_clean_dumbbell_/],
  barbell_sumo_deadlift_high_pull: [HIGH_PULL, /^sumo_deadlift_high_pull_/],
  barbell_clean_and_jerk: [CLEAN_AND_JERK, /^clean_and_jerk_barbell_/],
} as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });
const sum = (vs: readonly { entry: { reps: number | null; person: string } }[]): [number, number, number] => [vs.length, new Set(vs.map((v) => v.entry.person)).size, vs.reduce((n, v) => n + (v.entry.reps ?? 0), 0)];

describe("the worst thing: a proper clean, high pull or clean and jerk is never miscounted, nor wrongly told to change its form", () => {
  it("every set Kd's four folders hold is tried: 8 clean sets of 8 people, 14 cleans; 5 high pull sets of 5, 14 pulls; 3 clean and jerks of 3", () => {
    expect([sum(judgedOf(CLEAN)), sum(judgedOf(HIGH_PULL)), sum(judgedOf(CLEAN_AND_JERK))]).toEqual([
      [8, 8, 14],
      [5, 5, 14],
      [3, 3, 3],
    ]);
    // Reported, never judged: two high pulls that reach only the chest or the belly, and two clean and jerks whose camera moves.
    const reported = (m: Movement): string[] => VIDEOS.filter((v) => v.entry.movement === m.name && v.entry.reps === null).map((v) => v.video.label);
    expect([reported(HIGH_PULL), reported(CLEAN_AND_JERK)]).toEqual([
      ["sumo_deadlift_high_pull_1 0-3 s", "sumo_deadlift_high_pull_2"],
      ["clean_and_jerk_barbell_2", "clean_and_jerk_barbell_3"],
    ]);
  });

  it.each(Object.entries(FILES))("%s: each of its sets counts every rep counted by eye, nothing marked, and the coach says only the count", (id, [movement, labels]) => {
    const file: ExerciseCamera = readExercise(id, movement);
    const rows = judgedOf(movement)
      .filter((v) => labels.test(v.video.label))
      .map((v) => {
        const run = runMovement(movement, v.video, file);
        return [v.video.label, v.entry.reps, run.count, made(run.reps), saidOf(run.reps, speaking(file, movement)).map((s) => s.words), told(run.reps)];
      });
    expect(rows.length).toBeGreaterThanOrEqual(3);
    expect(rows.filter((r) => r[1] !== r[2] || (r[3] as string[]).length > 0 || (r[4] as string[]).length > 0 || (r[5] as string[]).length > 0)).toEqual([]);
  });

  it("the two cleans are twins: each file counts the other's sets as its own, nothing marked, nothing said", () => {
    for (const [id, other] of [
      ["barbell_hang_power_clean", FILES.dumbbell_power_clean[1]],
      ["dumbbell_power_clean", FILES.barbell_hang_power_clean[1]],
    ] as const) {
      const file = readExercise(id, CLEAN);
      const rows = judgedOf(CLEAN)
        .filter((v) => other.test(v.video.label))
        .map((v) => {
          const run = runMovement(CLEAN, v.video, file);
          return [v.video.label, v.entry.reps, run.count, made(run.reps).length + saidOf(run.reps, speaking(file, CLEAN)).length + told(run.reps).length];
        });
      expect(rows.length).toBeGreaterThanOrEqual(3);
      expect(rows.filter((r) => r[1] !== r[2] || r[3] !== 0)).toEqual([]);
    }
  });
});

describe("the worst thing the other way: no clean, high pull or clean and jerk is counted by another movement, nor told anything", () => {
  const mine = VIDEOS.filter((v) => [CLEAN.name, HIGH_PULL.name, CLEAN_AND_JERK.name].includes(v.entry.movement ?? ""));
  it.each([
    "clean",
    "high-pull",
    "clean-and-jerk",
    "deadlift",
    "good-morning",
    "swing",
    "kettlebell-snatch",
    "curl",
    "lunge",
    "push-press",
    "overhead-press",
    "front-raise",
    "thruster",
    "squat",
    "squat-jump",
    "squat-jack",
  ])("under the %s, as filmed, but the cases written on the videos", (name) => {
    const movement = readMovement(name);
    const rows = mine.filter((v) => v.entry.movement !== movement.name && forMovement(v.entry, movement.name).open === undefined).map((v) => [v, runMovement(movement, v.video)] as const);
    expect(rows.length).toBeGreaterThanOrEqual(10);
    // A video written as told this movement's words hears only them, never a count.
    const wrong = rows.filter(([v, run]) => run.count !== 0 || (forMovement(v.entry, movement.name).told === undefined && told(run.reps).length > 0));
    expect(wrong.map(([v, run]) => [v.video.label, run.count, told(run.reps)])).toEqual([]);
  });

  it("the cases written, each still what its note says: the push press counts each clean and jerk's jerk once; the squat counts two cleans' catches and a sumo high pull's two pulls; the deadlift, one hang clean's dip", () => {
    const count = (name: string, label: string): number => {
      const v = VIDEOS.find((x) => x.video.label === label);
      if (v === undefined) throw new Error(label);
      return runMovement(readMovement(name), v.video).count;
    };
    expect([
      count("push-press", "clean_and_jerk_barbell_1 0-10.15 s"),
      count("push-press", "clean_and_jerk_barbell_4 0-11.9 s"),
      count("push-press", "clean_and_jerk_barbell_5 0-13.85 s"),
      count("squat", "hang_power_clean_barbell_1"),
      count("squat", "power_clean_dumbbell_3"),
      count("squat", "sumo_deadlift_high_pull_5 1.45-7.7 s"),
      count("deadlift", "hang_power_clean_barbell_3 0-7.75 s"),
    ]).toEqual([1, 1, 1, 1, 1, 2, 1]);
  });

  it("a prisoner squat begun with the arms hanging, the hands raised to the head and then a squat: no clean, its hands going down with the body", () => {
    const v = VIDEOS.find((x) => x.video.label === "prisoner_squat_1");
    if (v === undefined) throw new Error("no prisoner_squat_1");
    const run = runMovement(CLEAN, v.video);
    expect([run.count, told(run.reps), run.reps.filter((r) => r.rule === "weight held").length]).toEqual([0, [], 1]);
  });
});

// ── Each reading the job added, drawn on its own ─────────────────────────────────────────────────────────────────
interface Body {
  /** Both hands' height above the floor and the shoulders', legs; the forearms' and the higher upper arm's lean from hanging;
   *  the elbows; the knees (the far one read or not); the hips' height, legs; the trunk's lean from upright. */
  wrists: number;
  shoulders: number;
  forearm: number;
  arm: number;
  elbow: number;
  near: number | null;
  far: number | null;
  hips: number;
  trunk: number;
}
const ASPECT = 9 / 16;
const STEP = 1000 / 30;
const ramp = (t: number, from: number, to: number): number => (t <= from ? 0 : t >= to ? 1 : (t - from) / (to - from));
const between = (a: number, b: number, k: number): number => a + (b - a) * k;

interface Pull {
  /** How far the knees bend again as the weight is caught, degrees, and how far the hips and shoulders sink then, legs. */
  catchKnees: number;
  catchSink: number;
  /** Where the arms finish: the rack (the forearms up, the elbows bent), the chin with the elbows high and the forearms level, or the
   *  upper chest with the upper arms level, the elbows no higher than the shoulders, as the coach and the Library's page say (65g). */
  top: "rack" | "chin" | "chest";
  /** The knees bend a little below where the pull began before the rep begins (the scoop), degrees. */
  scoop?: number;
  /** The arm thrown overhead for one picture after the bottom (a 3D throw). */
  throwAt?: number;
  /** The knees at the hang, degrees: 166, a little bent, unless given; a lifter who stands straight-legged can straighten no further. */
  hang?: number;
}
/** One clean from the hang as Kd's lifters do one: at the hang with the bar at the thighs until 1.5 s, the knees a little bent
 *  (166 degrees); a dip of the knees to 1.8 s; the hips' drive to 2.0 s, the knees and hips straightening past where they were at
 *  the hang (178, the hips 0.04 of a leg higher) and the shoulders shrugging up 0.25 of a leg as the hands rise; the catch to
 *  2.3 s (the knees bending again, the body sinking, the hands at the shoulders); standing up with it to 2.8 s and held, lowered to
 *  the thighs from 3.6 to 4.1 s. */
const pull =
  (p: Pull) =>
  (t: number): Body => {
    const dip = ramp(t, 1500, 1800) * (1 - ramp(t, 1800, 2000));
    const up = ramp(t, 1800, 2300) * (1 - ramp(t, 3600, 4100));
    const caught = ramp(t, 2000, 2300) * (1 - ramp(t, 2300, 2800));
    const scoop = p.scoop === undefined ? 0 : ramp(t, 1500, 1650) * (1 - ramp(t, 1650, 1800)) * p.scoop;
    const drive = ramp(t, 1800, 2000);
    const shrug = ramp(t, 1900, 2200) * (1 - ramp(t, 3600, 4100));
    const rack = p.top === "rack";
    const arm = between(8, rack ? 75 : p.top === "chest" ? 90 : 105, up);
    const hang = p.hang ?? 166;
    return {
      // At the chest the hands are a quarter of a leg below the shoulders, risen to 2.1.
      wrists: between(1.0, p.top === "chest" ? 1.85 : 1.95, up) - p.catchSink * caught,
      shoulders: 1.85 + 0.25 * shrug - p.catchSink * caught - 0.05 * dip,
      forearm: between(8, rack ? 140 : 80, up),
      arm: p.throwAt !== undefined && Math.abs(t - p.throwAt) < STEP / 2 ? 165 : arm,
      elbow: between(172, rack ? 75 : 115, up),
      near: hang - 20 * dip + (178 - hang) * drive - p.catchKnees * caught - scoop,
      far: hang - 1 - 20 * dip + (178 - hang) * drive - p.catchKnees * caught - scoop,
      hips: 1.06 - 0.06 * dip + 0.04 * drive - p.catchSink * caught,
      trunk: 4 + 14 * dip,
    };
  };
const CLEANED: Pull = { catchKnees: 55, catchSink: 0.25, top: "rack" };
const PULLED: Pull = { catchKnees: 0, catchSink: 0, top: "chin" };

interface Rep {
  verdict: string;
  rule: string | null;
}
function reps(shape: (t: number) => Body, movement: Movement, until = 6000, refused: (d: Body) => boolean = () => false): Rep[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: Rep[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const take = (r: { verdict: string; rule: string | null } | null | undefined): void => {
    if (r !== null && r !== undefined) out.push({ verdict: r.verdict, rule: r.rule });
  };
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    // The hands' height on the picture, or in 3D alone where the picture refuses it.
    const hands = (v: number): Reading => (refused(d) ? { flat: null, world: v, shown: null, off: null } : reading(v));
    const given = new Map<string, Reading>([
      ["left wrist height", hands(d.wrists)],
      ["right wrist height", hands(d.wrists + 0.01)],
      ["wrists height", hands(d.wrists + 0.005)],
      ["shoulders height", reading(d.shoulders)],
      ["left forearm lean", reading(d.forearm)],
      ["right forearm lean", reading(d.forearm)],
      ["forearms lean", reading(d.forearm)],
      ["left upper arm lean", reading(d.arm)],
      ["right upper arm lean", reading(d.arm)],
      ["upper arms lean", reading(d.arm)],
      ["higher upper arm lean", reading(d.arm)],
      ["left elbow", reading(d.elbow)],
      ["right elbow", reading(d.elbow)],
      ["both elbows", reading(d.elbow)],
      ["higher arm elbow", reading(d.elbow)],
      ["left knee", reading(d.near)],
      ["right knee", reading(d.far)],
      ["hips height", reading(d.hips)],
      ["trunk lean", reading(d.trunk)],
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
const COUNTED: Rep[] = [{ verdict: "counted", rule: null }];
const otherBy = (rule: string): Rep[] => [{ verdict: "other", rule }];

describe("the catch: how far the knees sink below their highest since the hands were last at their lowest (\"sink\", 54t-ii)", () => {
  it("a clean drawn as Kd's lifters do one: the clean counts it; the high pull, whose knees stay straight to its top, does not", () => {
    expect(reps(pull(CLEANED), CLEAN)).toEqual(COUNTED);
    expect(reps(pull(CLEANED), HIGH_PULL)).toEqual(otherBy("no catch"));
  });

  it("a high pull drawn, the bar to the chin and the knees straight: the high pull counts it; the clean, which needs a catch, does not", () => {
    expect(reps(pull(PULLED), HIGH_PULL)).toEqual(COUNTED);
    expect(reps(pull(PULLED), CLEAN)).toEqual(otherBy("catch"));
  });

  it("65g: a high pull to the upper chest with the elbows no higher than the shoulders counts, drawn and as a woman of Kd's did one", () => {
    // The page and the coach ask for no more (Schoenfeld, Kolber and Haimes, 2011: higher can pinch the shoulder), so no more may be needed.
    expect(reps(pull({ ...PULLED, top: "chest" }), HIGH_PULL)).toEqual(COUNTED);
    const hers = VIDEOS.filter((v) => v.video.label.startsWith("sumo_deadlift_high_pull_7"));
    const level = hers.flatMap((v) => runMovement(HIGH_PULL, v.video, null).reps).filter((r) => (r.readings["below overhead"] ?? 180) <= 90);
    expect(level.map((r) => [r.verdict, (r.readings["hands at the chin"] ?? 0) < 0])).toEqual([["counted", true]]);
  });

  it("the knees' dip before the hips' drive is no catch: a clean with no catch after it is another movement", () => {
    // The dip bends the knees 22 degrees and they straighten again before the hands begin the rep: read against where the person
    // stood ("fall"), it would be, and the high pull would never be told apart from a clean caught on straight legs.
    expect(reps(pull({ ...CLEANED, catchKnees: 0, catchSink: 0 }), CLEAN)).toEqual(otherBy("catch"));
  });

  it("the scoop is no catch: the knees bending 25 degrees below where the pull began, before the rep, leave a high pull a high pull", () => {
    expect(reps(pull({ ...PULLED, scoop: 25 }), HIGH_PULL)).toEqual(COUNTED);
  });

  // Round one, H2: "catch it on your shoulders in a quarter squat or higher" (Kd's research file). The hips sink as far as the
  // knees' bend gives with the thigh and the shin alike. The line is 24 degrees: a weight brought up with the knees hardly giving is
  // a muscle clean, another lift.
  it.each([143, 133, 123, 113, 108, 103, 100].flatMap((knees) => [166, 176].map((hang) => [knees, hang] as const)))(
    "caught with the knees at %i degrees, from a hang with them at %i: a clean, and no high pull",
    (knees, hang) => {
      const legs = (deg: number): number => Math.sin((deg / 2) * (Math.PI / 180));
      const caught: Pull = { catchKnees: 178 - knees, catchSink: legs(178) - legs(knees), top: "rack", hang };
      expect(reps(pull(caught), CLEAN)).toEqual(COUNTED);
      expect(reps(pull(caught), HIGH_PULL)).toEqual(otherBy("no catch"));
    },
  );

  it("knees that give 12 degrees at the top are no catch: the high pull's, never the clean's", () => {
    expect(reps(pull({ ...PULLED, catchKnees: 12, catchSink: 0.02 }), HIGH_PULL)).toEqual(COUNTED);
    expect(reps(pull({ ...PULLED, catchKnees: 12, catchSink: 0.02 }), CLEAN)).toEqual(otherBy("catch"));
  });

  it("a catch the camera could not see (the knees hidden through it) is another movement, silent", () => {
    const hidden = (t: number): Body => ({ ...pull(CLEANED)(t), ...(t >= 1900 && t < 3000 ? { near: null, far: null } : {}) });
    expect(reps(hidden, CLEAN)).toEqual(otherBy("catch"));
  });

  it("each knee followed alone: the far knee read only in some pictures changes nothing", () => {
    const halfSeen = (shape: (t: number) => Body) => (t: number): Body => ({ ...shape(t), far: Math.floor(t / 200) % 2 === 0 ? shape(t).far : null });
    expect(reps(halfSeen(pull(CLEANED)), CLEAN)).toEqual(COUNTED);
    expect(reps(halfSeen(pull(PULLED)), HIGH_PULL)).toEqual(COUNTED);
  });
});

describe("from a phone on the floor the picture refuses the height of hands down by the shins (round one, H1)", () => {
  // Three cleans in a row, the hands' height given in 3D alone whenever they are low: one long rep, "weight held", until the
  // start position, held again, ended a rep too.
  const three = (t: number): Body => pull(CLEANED)(t % 4600);
  it("three cleans count three, the hands read on the picture or, low, in 3D alone", () => {
    expect(reps(three, CLEAN, 14200)).toEqual([...COUNTED, ...COUNTED, ...COUNTED]);
    expect(reps(three, CLEAN, 14200, (d) => d.wrists < 1.2)).toEqual([...COUNTED, ...COUNTED, ...COUNTED]);
  });

  it("one picture's 3D throw of the hands down at the top ends no rep: the arms are still bent there", () => {
    const thrown = (t: number): Body => ({ ...pull(CLEANED)(t), ...(Math.abs(t - 3100) < STEP / 2 ? { wrists: 0.95 } : {}) });
    expect(reps(thrown, CLEAN, 6000, (d) => d.wrists < 1.2)).toEqual(COUNTED);
  });
});

describe("after the bottom, on a line that tells movements apart, a reading held for less than a break decides nothing (54t-ii)", () => {
  // The real case, and the one GitHub caught: her arm thrown overhead for one picture, a snatch's lockout to the snatch.
  it("the woman's hang clean whose arm the 3D points throw to 154.8 degrees for one picture is no kettlebell snatch", () => {
    const v = VIDEOS.find((x) => x.video.label === "hang_power_clean_barbell_3 0-7.75 s");
    if (v === undefined) throw new Error("no hang_power_clean_barbell_3");
    const run = runMovement(readMovement("kettlebell-snatch"), v.video);
    expect([run.count, told(run.reps)]).toEqual([0, []]);
  });

  it("a line that judges how far the rep went reads the most it reached: a thruster locked out briefly, done twice as slowly, counts all four", () => {
    const v = VIDEOS.find((x) => x.video.label === "thruster_barbell_3 2.3-16.6 s");
    const slow = REPLAYS.filter((r) => r.name === "twice as slow");
    if (v === undefined || slow.length !== 1) throw new Error("no thruster_barbell_3 twice as slow");
    expect(replayTable(readMovement("thruster"), [v], slow).map((r) => [r.entry.reps, r.count])).toEqual([[4, 4]]);
  });

  it("a clean's arm thrown overhead by the 3D points for one picture, whichever, the top's own too: still a clean", () => {
    const lost: number[] = [];
    for (let n = 66; n * STEP < 3600; n++) if (JSON.stringify(reps(pull({ ...CLEANED, throwAt: n * STEP }), CLEAN)) !== JSON.stringify(COUNTED)) lost.push(Math.round(n * STEP));
    expect(lost).toEqual([]);
  });

  it("the same throw held a fifth of a second: overhead, another movement", () => {
    const held = (t: number): Body => ({ ...pull(CLEANED)(t), arm: t >= 3000 && t < 3250 ? 165 : pull(CLEANED)(t).arm });
    expect(reps(held, CLEAN)).toEqual(otherBy("below overhead"));
  });

});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its merge
// on, any change to it or its movement raises its version here.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["barbell_hang_power_clean", "clean", 3, "3395592e8ebea02e4687d0f6d23f995d871ca098d9b4b33874fc19b51b84e928"],
    ["dumbbell_power_clean", "clean", 3, "8570db6586ff7abbaaaadeb3c5043814fd7a605926b4d4fcd70ccb0dc69dd58c"],
    ["barbell_sumo_deadlift_high_pull", "high-pull", 4, "7a3d45e079713963780b091eefd4d52d256a96516689d082f68aecb06923cb7a"],
    ["barbell_clean_and_jerk", "clean-and-jerk", 4, "6cd80015d280a07bf859f17f1a643b301c5dfad4b4434bb96b6547df7af7639f"],
  ] as const)("%s on the %s: its file and its movement's are what version %i was made from", (id, movement, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
