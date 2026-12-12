// The thrusters and the Sots press (ROADMAP 54s-ii; spec Part 2 §12.5 "As built, the thrusters and the Sots press"): Kd's Barbell
// Thruster and Kettlebell Thruster folders, one movement (a front squat whose drive carries the weight straight overhead, counted
// from the hips as the squat is and judged about a second after the squat stands, once the press has locked out), and his Barbell
// Sots Press Behind The Neck folder, another (a press made sitting still at the bottom of a deep squat). The worst thing: a proper thruster or Sots press
// not counted, or wrongly told to change its form; or a member who chose the push press or the press counted for thrusters
// (before this job the push press counted 12 of them). Under the squat a thruster's squat counts as a squat (Kd's ruling): without
// the bar the camera cannot tell it from a squat whose arms rise overhead as the person stands. The real videos first; then each new
// reading the job added, drawn on its own by its own name.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, type ExerciseCamera, type Movement, type MovementFrame } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, parseMovement, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const THRUSTER = readMovement("thruster");
const SOTS = readMovement("sots-press");
const SQUAT = readMovement("squat");
const PUSH_PRESS = readMovement("push-press");
const STRICT_PRESS = readMovement("overhead-press");
const VIDEOS = proofVideos();
/** Each exercise, its movement and the sets of its own folder, by their labels in the proof. */
const FILES = {
  barbell_thruster: [THRUSTER, /^thruster_barbell_/],
  kettlebell_thruster: [THRUSTER, /^thruster_kettlebell_/],
  barbell_sots_press: [SOTS, /^sots_press_barbell_/],
} as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper thruster or Sots press is never miscounted, nor wrongly told to change its form", () => {
  it("every set Kd's three folders hold is tried: 8 thruster sets of 8 people, 26 thrusters; 2 Sots press sets of 2 men, 4 presses", () => {
    const sum = (vs: readonly { entry: { reps: number | null; person: string } }[]): [number, number, number] => [vs.length, new Set(vs.map((v) => v.entry.person)).size, vs.reduce((n, v) => n + (v.entry.reps ?? 0), 0)];
    expect([sum(judgedOf(THRUSTER)), sum(judgedOf(SOTS))]).toEqual([
      [8, 8, 26],
      [2, 2, 4],
    ]);
    // Kettlebell Thruster2 is filmed from below with her feet out of the picture: reported, never judged.
    expect(VIDEOS.filter((v) => v.entry.movement === THRUSTER.name && v.entry.reps === null).map((v) => v.video.label)).toEqual(["thruster_kettlebell_3"]);
  });

  it.each(Object.entries(FILES))("%s: each of its sets counts every rep counted by eye, nothing marked, and the coach says only the count", (id, [movement, labels]) => {
    const file: ExerciseCamera = readExercise(id, movement);
    const rows = judgedOf(movement)
      .filter((v) => labels.test(v.video.label))
      .map((v) => {
        const run = runMovement(movement, v.video, file);
        return [v.video.label, v.entry.reps, run.count, made(run.reps), saidOf(run.reps, speaking(file, movement)).map((s) => s.words), told(run.reps)];
      });
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.filter((r) => r[1] !== r[2] || (r[3] as string[]).length > 0 || (r[4] as string[]).length > 0 || (r[5] as string[]).length > 0)).toEqual([]);
  });

});

describe("the worst thing the other way: no thruster or Sots press is counted by another movement, nor told anything", () => {
  const mine = VIDEOS.filter((v) => v.entry.movement === THRUSTER.name || v.entry.movement === SOTS.name);
  it.each([
    ["squat", SQUAT],
    ["push-press", PUSH_PRESS],
    ["overhead-press", STRICT_PRESS],
    ["sots-press", SOTS],
    ["thruster", THRUSTER],
  ] as const)("under %s, as filmed", (_name, movement) => {
    // Under the squat, all but the thrusters, whose squat counts (the next test).
    const rows = mine.filter((v) => v.entry.movement !== movement.name && forMovement(v.entry, movement.name).open === undefined).map((v) => [v.video.label, runMovement(movement, v.video)] as const);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.filter(([, run]) => run.count !== 0 || told(run.reps).length > 0).map(([label, run]) => [label, run.count, told(run.reps)])).toEqual([]);
  });

  // Kd's ruling (54s-ii): a thruster's squat counts as a squat, written on each thruster video; the push press, which counted 12 of
  // them before this job, refuses them by "dip stays short" (the next test).
  it("under the squat a thruster's squat counts as a squat, never more than its reps, and nothing is said but what the camera could not see", () => {
    const judged = judgedOf(THRUSTER);
    expect(judged.every((v) => forMovement(v.entry, SQUAT.name).open !== undefined)).toBe(true);
    const runs = judged.map((v) => [v, runMovement(SQUAT, v.video)] as const);
    expect(runs.filter(([v, run]) => run.count > (v.entry.reps ?? 0)).map(([v]) => v.video.label)).toEqual([]);
    expect([runs.reduce((n, [, run]) => n + run.count, 0), runs.reduce((n, [v]) => n + (v.entry.reps ?? 0), 0)]).toEqual([20, 26]);
    expect(runs.flatMap(([, run]) => told(run.reps)).filter((w) => w !== "Keep your whole body in view.")).toEqual([]);
  });

  it("the fix that every movement gets: a run of kettlebell thrusters under the push press, the second's hips seen 0.63 of a leg down before its readings broke off as the bell passed her face, is refused by \"dip stays short\"", () => {
    const v = VIDEOS.find((x) => x.video.label === "thruster_kettlebell_1 0.6-6.72 s");
    if (v === undefined) throw new Error("no thruster_kettlebell_1");
    const reps = runMovement(PUSH_PRESS, v.video).reps;
    expect(reps.map((r) => [r.verdict, r.rule])).toEqual([
      ["other", "dip stays short"],
      ["other", "dip stays short"],
      ["other", "dip stays short"],
    ]);
  });
});

// ── Each reading the job added, drawn on its own ──────────────────────────────────────────────────────────────────────────
interface Body {
  /** The hips' height above the floor, legs; both knees' and hips' angles; the trunk's lean; the higher upper arm's lean from
   *  hanging and its elbow. A null is a reading the camera did not give. */
  hips: number | null;
  knees: number;
  hipAngles: number;
  trunk: number;
  arm: number | null;
  elbow: number | null;
}
const ASPECT = 9 / 16;
const STEP = 1000 / 30;
const RACK = 50;
const OVERHEAD = 165;
const RACK_ELBOW = 80;
const LOCKED = 172;
const ramp = (t: number, from: number, to: number): number => (t <= from ? 0 : t >= to ? 1 : (t - from) / (to - from));
const between = (a: number, b: number, k: number): number => a + (b - a) * k;

interface Squat {
  /** When it starts down, how deep the hips go (legs below standing), and when it is back up. */
  start: number;
  deep: number;
  back: number;
}
/** A squat as Kd's thruster people do one: standing tall until `start`, the hips down `deep` of a leg by 0.8 s later, held
 *  0.1 s, and back up at `back`; the knees and hips bending with them (175 and 170 standing, 70 and 60 at a hip drop of 0.55). */
function squatAt(t: number, s: Squat): { hips: number; knees: number; hipAngles: number } {
  const down = ramp(t, s.start, s.start + 800) * (1 - ramp(t, s.back - 700, s.back));
  const k = (down * s.deep) / 0.55;
  return { hips: 1.0 - down * s.deep, knees: 175 - 105 * k, hipAngles: 170 - 110 * k };
}
const ONE: Squat = { start: 1500, deep: 0.55, back: 3000 };
/** A thruster: the squat, and the arm from the rack to overhead between `press` and `lock` (the elbow straightening to `elbow`),
 *  held, then lowered to the rack by 4.6 s. */
const thruster =
  (s: Squat = ONE, press = 2850, lock = 3250, elbow = LOCKED, arms: number = OVERHEAD) =>
  (t: number): Body => {
    const up = ramp(t, press, lock) * (1 - ramp(t, 4000, 4600));
    return { ...squatAt(t, s), trunk: 8, arm: between(RACK, arms, up), elbow: between(RACK_ELBOW, elbow, up) };
  };
/** A squat whose arms stay where they are (`arm`, `elbow`), and an arm raised overhead from `raise` if given. */
const squat =
  (s: Squat = ONE, arm = RACK, elbow = RACK_ELBOW, raise: number | null = null) =>
  (t: number): Body => {
    const up = raise === null ? 0 : ramp(t, raise, raise + 400);
    return { ...squatAt(t, s), trunk: 8, arm: between(arm, OVERHEAD, up), elbow: between(elbow, LOCKED, up) };
  };

interface Rep {
  verdict: string;
  rule: string | null;
  reason: string | null;
}
function reps(shape: (t: number) => Body, until = 6500, movement: Movement = THRUSTER): Rep[] {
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
      ["hips height", reading(d.hips)],
      ["left knee", reading(d.knees)],
      ["right knee", reading(d.knees + 1)],
      ["left hip", reading(d.hipAngles)],
      ["right hip", reading(d.hipAngles + 1)],
      ["trunk lean", reading(d.trunk)],
      ["higher upper arm lean", reading(d.arm)],
      ["upper arms lean", reading(d.arm)],
      ["left upper arm lean", reading(d.arm)],
      ["right upper arm lean", reading(d.arm)],
      ["higher arm elbow", reading(d.elbow)],
      ["left elbow", reading(d.elbow)],
      ["right elbow", reading(d.elbow)],
      ["feet apart", reading(0.6)],
      ["hips, left against right", reading(1)],
      ["shins, left against right", reading(1)],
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

describe("a climb from the bottom (\"climb\"): how far the arm rose from the rep's own bottom to the most it reached after it", () => {
  it("a thruster drawn as Kd's people do one: counted as a thruster, and under the squat its squat counted (Kd's ruling)", () => {
    expect(reps(thruster())).toEqual(COUNTED);
    expect(reps(thruster(), 6500, SQUAT)).toEqual(COUNTED);
  });

  it("a front squat, the bar held in the rack all through: the squat counts it; the thruster reads no climb, another movement, silent", () => {
    expect(reps(squat(), 6500, SQUAT)).toEqual(COUNTED);
    expect(reps(squat())).toEqual(otherBy("arms climb"));
  });

  it("an overhead squat, the arms overhead all through (standing taken with them there): the squat counts it, for the arms climb nothing from its bottom", () => {
    expect(reps(squat(ONE, OVERHEAD, LOCKED), 6500, SQUAT)).toEqual(COUNTED);
    expect(reps(squat(ONE, OVERHEAD, LOCKED))).toEqual(otherBy("arms climb"));
  });

  it("three thrusters with no pause between, each standing taken with the bar overhead: three counted, and the squat counts their three squats", () => {
    // From the rack, three times: down from 1.5 s, the hips back up 1.5 s later and the press locked 0.25 s after, held 0.3 s,
    // lowered into the next squat; the standing between them is taken overhead.
    const each = 2600;
    const shape = (t: number): Body => {
      const n = Math.max(0, Math.min(2, Math.floor((t - 1500) / each)));
      const s: Squat = { start: 1500 + n * each, deep: 0.55, back: 3000 + n * each };
      const press = s.back - 150;
      const up = ramp(t, press, press + 400) * (n < 2 ? 1 - ramp(t, s.back + 900, s.back + 1300) : 1 - ramp(t, s.back + 1500, s.back + 2100));
      const fromRack = n === 0 ? RACK : between(OVERHEAD, RACK, ramp(t, s.start - 200, s.start + 300));
      return { ...squatAt(t, s), trunk: 8, arm: up > 0 ? between(RACK, OVERHEAD, up) : fromRack, elbow: up > 0 ? between(RACK_ELBOW, LOCKED, up) : RACK_ELBOW };
    };
    expect(reps(shape, 1500 + 3 * each + 2000).map((r) => r.verdict)).toEqual(["counted", "counted", "counted"]);
    expect(reps(shape, 1500 + 3 * each + 2000, SQUAT).map((r) => r.verdict)).toEqual(["counted", "counted", "counted"]);
  });

  it("a squat whose arms are raised overhead 1.5 s after it stands, long after the press of a thruster: the squat counts it, the thruster does not", () => {
    expect(reps(squat(ONE, RACK, RACK_ELBOW, 4500), 7000, SQUAT)).toEqual(COUNTED);
    expect(reps(squat(ONE, RACK, RACK_ELBOW, 4500), 7000)).toEqual(otherBy("arms climb"));
  });
});

/** The phone framing the head near the top of the picture: every point more than 0.02 picture heights above the middle of the
 *  nose's heights over the set is off the picture (54s-ii's review). */
function headAtTheTop(frames: readonly MovementFrame[]): MovementFrame[] {
  const noses = frames.flatMap((f) => {
    const y = f.people[0]?.points[KP.nose]?.[1];
    return y === undefined ? [] : [y];
  }).sort((a, b) => a - b);
  const line = (noses[Math.floor(noses.length / 2)] ?? 0) - 0.02;
  return frames.map((f) => ({
    ...f,
    people: f.people.map((p) => ({ world: p.world, points: p.points.map((q): [number, number, number, number, number] => (q[1] < line ? [q[0], -0.05, q[2], 0, 0] : [q[0], q[1], q[2], q[3], q[4]])) })),
  }));
}

describe("the worst thing, where the hands rise above the top of the picture as the bar locks out", () => {
  // Before the fix (54s-ii's review) Barbell Thruster3 was told "Straighten your arms overhead." four times and five others once
  // or twice: the arms' readings after the bottom stopped where the hands left the picture, short of straight. A reading the
  // camera must see, short of its line where the readings broke off, decides nothing, as the push press's own readings never did;
  // a rep whose arm, as far as it was seen, climbed too little is another movement, silent, as it was.
  it("no proper thruster is told to straighten its arms or counted wrongly: each rep counts, says what the camera could not see, or says nothing", () => {
    const rows = judgedOf(THRUSTER).map((v) => {
      const run = runMovement(THRUSTER, { ...v.video, frames: headAtTheTop(v.video.frames) });
      return [v.video.label, run.count, run.reps.filter((r) => r.verdict !== "counted").map((r) => [r.verdict, r.reason])] as const;
    });
    expect(rows.filter(([, count, others]) => count > 0 || others.length > 0).length).toBe(rows.length);
    expect(rows.flatMap(([label, , others]) => others.filter(([verdict, reason]) => !(verdict === "unseen" && reason === "Keep your whole body in view.") && !(verdict === "other" && reason === null)).map((o) => `${label}: ${o.join(" ")}`))).toEqual([]);
    expect(rows.find(([label]) => label === "thruster_barbell_3 2.3-16.6 s")?.[2]).toEqual(Array.from({ length: 4 }, () => ["unseen", "Keep your whole body in view."]));
  });

  it("the push press, framed the same, says the same", () => {
    const v = VIDEOS.find((x) => x.video.label === "push_press_barbell_1 2.1-8.73 s");
    if (v === undefined) throw new Error("no push_press_barbell_1");
    expect(runMovement(PUSH_PRESS, { ...v.video, frames: headAtTheTop(v.video.frames) }).reps.map((r) => [r.verdict, r.reason])).toEqual([["unseen", "Keep your whole body in view."]]);
  });
});

describe("after the bottom (\"after the bottom\") and the thruster's second (\"after\"): its press locks out as the squat stands", () => {
  it("the press locked 0.45 s after the hips are back up, as Kd's slowest presser does: counted, the thruster reading a second after it stands", () => {
    expect(reps(thruster(ONE, 3050, 3450))).toEqual(COUNTED);
  });

  it("read only the matcher's own 0.4 s, that same thruster is judged with its arms half way up, another movement: why the thruster reads a second", () => {
    const quick = parseMovement({ ...JSON.parse(readFileSync(join(import.meta.dirname, "../movements/thruster.json"), "utf8")), after: undefined });
    expect(reps(thruster(ONE, 3050, 3450), 6500, quick)).toEqual(otherBy("arms climb"));
  });

  it("the press stopped with the elbow at 120 overhead: told to straighten the arms, never counted", () => {
    expect(reps(thruster(ONE, 2850, 3250, 120))).toEqual([{ verdict: "short", rule: "arms straight", reason: "Straighten your arms overhead." }]);
  });

  it("the arm pressed only to 120, in front of the face: another movement, silent", () => {
    expect(reps(thruster(ONE, 2850, 3250, LOCKED, 120))).toEqual(otherBy("arms climb"));
  });

  it.each([
    [0.45, COUNTED],
    [0.36, [{ verdict: "short", rule: "depth", reason: "Go lower to count." }]],
    [0.25, otherBy("depth")],
    [0.15, []],
  ] as const)("the hips down %f of a leg (the line 0.42, half way from the deepest push press dip to the shallowest thruster)", (deep, want) => {
    expect(reps(thruster({ ...ONE, deep }))).toEqual(want);
  });
});

describe("a fall seen past an \"at most\" line decides, however its readings break off after (every movement's)", () => {
  /** A push press whose dip is a squat: the hips down 0.6 of a leg and the knees bent, then the arm pressed from the rack. */
  const deepDip =
    (hideFrom: number | null) =>
    (t: number): Body => {
      const k = ramp(t, 1500, 1800) * (1 - ramp(t, 1900, 2100));
      const up = ramp(t, 1900, 2400) * (1 - ramp(t, 2900, 3500));
      const hidden = hideFrom !== null && t >= hideFrom && t <= 2800;
      return { hips: hidden ? null : 1.0 - 0.6 * k, knees: 176 - 60 * k, hipAngles: 170 - 60 * k, trunk: 8, arm: between(RACK, OVERHEAD, up), elbow: between(RACK_ELBOW, LOCKED, up) };
    };
  it("seen all through: the push press refuses it by \"dip stays short\"", () => {
    expect(reps(deepDip(null), 6000, PUSH_PRESS)).toEqual(otherBy("dip stays short"));
  });

  it("the hips hidden from the drive on, after the deep dip was seen: still refused", () => {
    expect(reps(deepDip(2000), 6000, PUSH_PRESS)).toEqual(otherBy("dip stays short"));
  });

  it("a push press's own quarter dip, the hips down 0.15: counted", () => {
    const shallow = (t: number): Body => {
      const k = ramp(t, 1500, 1800) * (1 - ramp(t, 1900, 2100));
      const up = ramp(t, 1900, 2400) * (1 - ramp(t, 2900, 3500));
      return { hips: 1.0 - 0.15 * k, knees: 176 - 35 * k, hipAngles: 170 - 20 * k, trunk: 8, arm: between(RACK, OVERHEAD, up), elbow: between(RACK_ELBOW, LOCKED, up) };
    };
    expect(reps(shallow, 6000, PUSH_PRESS)).toEqual(COUNTED);
    // And under the thruster it is a squat far too shallow: another movement, silent.
    expect(reps(shallow, 6000)).toEqual([]);
  });
});

describe("the Sots press drawn: a press made sitting still at the bottom of a deep squat", () => {
  /** Sat in a deep squat (the knees at 35, the hips 0.5 of a leg up, the trunk upright), the bar on the upper back (the arm at 50,
   *  the elbow 70), pressed overhead from 2.0 s to 2.5, held, and back on the back by 3.5. `knees` moves the knees by that much as
   *  the arm rises, `hips` the hips' height. */
  const sots =
    (knees = 0, hips = 0.5) =>
    (t: number): Body => {
      const up = ramp(t, 2000, 2500) * (1 - ramp(t, 3000, 3500));
      return { hips, knees: 35 + knees * up, hipAngles: 40, trunk: 10, arm: between(RACK, 140, up), elbow: between(70, LOCKED, up) };
    };
  it("counted; the thruster, the push press and the press count nothing", () => {
    expect(reps(sots(), 6000, SOTS)).toEqual(COUNTED);
    for (const m of [THRUSTER, PUSH_PRESS, STRICT_PRESS]) expect(reps(sots(), 6000, m).filter((r) => r.verdict === "counted")).toEqual([]);
  });

  it("the legs driving as the arm rises, the knees opening 30 degrees: another movement, silent (the research file: no leg drive)", () => {
    expect(reps(sots(30), 6000, SOTS)).toEqual(otherBy("legs still"));
  });

  it("sat on the floor, the hips 0.2 of a leg up: never ready, nothing begins", () => {
    expect(reps(sots(0, 0.2), 6000, SOTS)).toEqual([]);
  });
});

describe("each exercise's camera file: every mistake of its research file, marked", () => {
  it("the research files' own lists, one id each: the barbell thruster's 12, the kettlebell thruster's 13, the Sots press's 11", () => {
    expect(Object.entries(FILES).map(([id, [movement]]) => readExercise(id, movement).mistakes.length)).toEqual([12, 13, 11]);
  });

  it.each(Object.entries(FILES))("%s checks nothing yet, so the camera counts it only; every mistake not checked says why", (id, [movement]) => {
    const file = readExercise(id, movement);
    expect(file.mistakes.filter((m) => m.camera === "checked").map((m) => m.id)).toEqual([]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });

  it("what the counting itself refuses: a thruster too shallow (\"Go lower to count.\"), a Sots press driven from the legs (another movement)", () => {
    const counting = (id: string, movement: Movement): string[] => readExercise(id, movement).mistakes.flatMap((m) => (m.camera === "counting" ? [`${m.id}: ${m.rule}`] : []));
    expect([counting("barbell_thruster", THRUSTER), counting("kettlebell_thruster", THRUSTER), counting("barbell_sots_press", SOTS)]).toEqual([["squat_shallow: depth"], [], ["leg_drive: legs still"]]);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its merge
// on, any change to it or its movement raises its version here.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["barbell_thruster", "thruster", 1, "29e8e3e01cd3917fb220961a490facfebdaa24e3c853b0bfc77287f3d976d14a"],
    ["kettlebell_thruster", "thruster", 1, "c4b029637fdcc2a8887928c1aea7a57e768693d805e49f7098ed2d3277e684cb"],
    ["barbell_sots_press", "sots-press", 1, "4bdfb8468dbe9b1b614376a5559a47225c1d12aabaab66de19e4dc45ee08a86e"],
  ] as const)("%s on the %s: its file and its movement's are what version %i was made from", (id, movement, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
