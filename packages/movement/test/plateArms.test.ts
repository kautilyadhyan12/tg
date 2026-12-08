// The arms do the rep while the legs stay still (ROADMAP 54d; spec Part 2 §12.3 to §12.5): Kd's weight-plate front raise and
// overhead press, each a movement of its own counted from both upper arms' lean (measures.ts "upper arms lean": side on, the
// far arm hidden behind the body; facing the phone, the arm raised towards it refused on the picture and the other read),
// and each a camera file of its research file's every mistake, checked by the camera or marked with why (Kd's folder, Weight
// plates/). Each reference video, the clip members are shown, is filmed side on, and the camera must be exact from there
// (Kd, 2026-12-02): plateArmsProof.test.ts plays both under every replay and on the phone's own reading. The worst thing: a
// person doing one of them properly miscounted, or told to change their form; then any other movement counted as one, or
// told anything.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type ExerciseCamera, type Movement } from "@app/shared";
import { Coach, MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkedOf, coachWords, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { LEAD_IN, proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { readVoice } from "../scripts/voiceLines.js";

const RAISE = readMovement("front-raise");
const PRESS = readMovement("overhead-press");
const VIDEOS = proofVideos();
const RAISE_FILE = readExercise("weight_plate_front_raise", RAISE);
const PRESS_FILE = readExercise("weight_plate_overhead_press", PRESS);
const TABLES = new Map([RAISE, PRESS].map((m) => [m.name, proofTable(m, VIDEOS)]));
const tableOf = (m: Movement) => {
  const t = TABLES.get(m.name);
  if (t === undefined) throw new Error(`no table for ${m.name}`);
  return t;
};

/** Every good-form video of a movement counted by eye, with no open case under it. */
const goodOf = (movement: string) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement);
    return e.movement === movement && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper rep of each is never miscounted, nor told to change its form", () => {
  it.each([
    ["weight_plate_front_raise", RAISE, RAISE_FILE, 3],
    ["weight_plate_overhead_press", PRESS, PRESS_FILE, 18],
  ] as const)("%s: each of its videos counts every rep counted by eye, and the coach says nothing", (_id, movement, file, n) => {
    const videos = goodOf(movement.name);
    expect(videos.length).toBe(n);
    for (const v of videos) {
      const run = runMovement(movement, v.video, file);
      // The press checks leaning back, side on (54k-ii; "what each one checks", below): no proper press of these is marked.
      const made = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made").map((f) => f.mistake));
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      const told = run.reps.filter((r) => r.reason !== null).map((r) => r.reason);
      expect([v.video.label, run.count, made, said, told]).toEqual([v.video.label, v.entry.reps, [], [], []]);
      // And the whole coach, the set's own target, encouragement and all: the count, praise for form it saw done right, a
      // push when a rep slows, never anything else.
      const coach = new Coach(speaking(file, movement), coachWords(readVoice()));
      let count = 0;
      const kinds = run.reps.flatMap((r) => {
        if (r.verdict === "counted") count += 1;
        const say = coach.rep(r, count, v.entry.reps);
        return say === null ? [] : [say.kind];
      });
      expect([v.video.label, kinds.filter((k) => k !== "count" && k !== "good form" && k !== "keep pushing")]).toEqual([v.video.label, []]);
    }
  });
});

describe.each([RAISE, PRESS])("the worst thing next: no other movement is counted as a $name, or told anything", (movement) => {
  const rows = tableOf(movement).rows;
  const others = rows.filter((r) => isOther(r.entry, movement.name));

  it("every movement Kd's folders hold but this one is tried, from every side: the squats, lunges and floor work, the halos, the push press, and the other arm movement", () => {
    expect(others.length).toBeGreaterThanOrEqual(120);
    expect(new Set(others.map((r) => r.entry.view))).toEqual(new Set(["side", "front", "between"]));
    const must = ["halo_plate", "halo_kettlebell", "fresh_push_press_kettlebell", "curl_ez_bar", "calf_raise", "squat_reference", "usual_v02"];
    expect(must.filter((l) => !others.some((r) => r.label === l))).toEqual([]);
    const twin = movement.name === "front-raise" ? "overhead-press" : "front-raise";
    expect(others.filter((r) => r.entry.movement === twin).length).toBeGreaterThanOrEqual(3);
  });

  it("each counts 0", () => {
    expect(others.filter((r) => r.count !== 0).map((r) => [r.label, r.count])).toEqual([]);
  });

  it("and each is told nothing at all: no word for a movement of another kind", () => {
    const said = others.flatMap((r) => r.reps.filter((x) => x.reason !== null).map((x) => [r.label, (x.start - LEAD_IN) / 1000, x.reason]));
    expect(said).toEqual([]);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(tableOf(movement).worstOther).toBe(0);
  });
});

describe("each counts every rep a person counts by eye", () => {
  it.each([RAISE, PRESS].flatMap((m) => tableOf(m).rows.filter((r) => r.entry.movement === m.name && r.entry.reps !== null && r.entry.open === undefined).map((r) => [m.name, r.label, r] as const)))(
    "%s: %s, with every person's numbers and with this one's left out",
    (_name, _label, r) => {
      expect(r.count).toBe(r.entry.reps);
      if (r.leftOut !== null) expect(r.leftOut).toBe(r.entry.reps);
    },
  );

  it.each([RAISE, PRESS].map((m) => [m.name, m] as const))("the numbers in movements/%s.json are the ones movement-check sets, so these tests prove the file the phone runs", (_name, m) => {
    expect(tableOf(m).fitted.map((f) => [f.rule, f.bound])).toEqual(m.rules.map((r) => [r.name, r.atLeast ?? r.atMost]));
  });

  it("the raise from three people, the press from eleven (54k-ii), side on, half turned and facing the phone; the press's other videos counted too, never setting a number", () => {
    for (const [m, people] of [[RAISE, 3], [PRESS, 11]] as const) {
      const setting = tableOf(m).rows.filter((r) => r.entry.movement === m.name && r.sets);
      expect([m.name, new Set(setting.map((r) => r.entry.person)).size]).toEqual([m.name, people]);
      expect(new Set(setting.map((r) => r.entry.view))).toEqual(new Set(m === PRESS ? ["side", "between", "front"] : ["side", "between"]));
    }
    const twins = tableOf(PRESS).rows.filter((r) => r.entry.movement === PRESS.name && !r.sets && (r.entry.reps ?? 0) > 0 && r.entry.open === undefined);
    expect(twins.map((r) => [r.label, r.count])).toEqual([
      ["overhead_press_kettlebell", 3],
      ["fresh_overhead_press_barbell", 3],
      ["strict_press_dumbbell_1 5.8-9.2 s", 1],
    ]);
  });
});

// Reps made by hand: the arms' lean and the elbows over a rep, every other part of the body still, so each rule is tried on
// its own by its own name, as movementRules.test.ts tries the squat's.
interface Arms {
  /** Both upper arms' lean, degrees from hanging. */
  arms: number;
  elbows: number;
  /** Both knees, degrees; NaN where the picture does not show the legs. */
  knees: number;
  /** The hips' height above the floor, legs. */
  hips: number;
  handsApart: number;
  handsLevel: number;
}
const ASPECT = 9 / 16;
const FEET: readonly number[] = [KP.left_heel, KP.left_foot_index, KP.right_heel, KP.right_foot_index];
/** How far up a rep is, 0 to 1: standing until 1.2 s, up by 2.2 s, held 0.2 s, down by 3.4 s. */
const upAt = (t: number): number => (t < 1200 ? 0 : t < 2200 ? (t - 1200) / 1000 : t < 2400 ? 1 : t < 3400 ? 1 - (t - 2400) / 1000 : 0);

function armReps(movement: Movement, shape: (p: number) => Arms): { verdict: string; rule: string | null; reason: string | null }[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS);
  const out: { verdict: string; rule: string | null; reason: string | null }[] = [];
  for (let n = 0; n * (1000 / 30) <= 5000; n++) {
    const t = Math.round((n * 1000 * 10) / 30) / 10;
    const a = shape(upAt(t));
    const value = new Map<string, number>([
      ["upper arms lean", a.arms],
      ["left upper arm lean", a.arms],
      ["right upper arm lean", a.arms],
      ["left elbow", a.elbows],
      ["right elbow", a.elbows],
      ["left knee", a.knees],
      ["right knee", a.knees],
      ["trunk lean", 2],
      ["hips height", a.hips],
      ["hands apart", a.handsApart],
      ["wrist heights, left against right", a.handsLevel],
    ]);
    const readings = new Map<MeasureName, Reading>(
      MEASURE_LIST.map(({ name }) => {
        const given = value.get(name);
        const v = given === undefined || Number.isNaN(given) ? null : given;
        return [name, { flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 }];
      }),
    );
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      if (!FEET.includes(i)) return { x: 0.5, y: 0.5, world: [0, 0, 0], raw: { x: 0.5, y: 0.5 } };
      const x = (0.5 + (i === KP.left_heel || i === KP.left_foot_index ? 0.05 : -0.05)) / ASPECT;
      return { x, y: 0.9, world: [0, 0, 0], raw: { x, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    const f = m.next(body, measured);
    if (f.rep !== null) out.push({ verdict: f.rep.verdict, rule: f.rep.rule, reason: f.rep.reason });
  }
  const last = m.finish();
  if (last?.rep) out.push({ verdict: last.rep.verdict, rule: last.rep.rule, reason: last.rep.reason });
  return out;
}

const raise =
  (top: number, change: Partial<Record<keyof Arms, (p: number) => number>> = {}) =>
  (p: number): Arms => ({
    arms: change.arms?.(p) ?? 8 + (top - 8) * p,
    elbows: change.elbows?.(p) ?? 165,
    knees: change.knees?.(p) ?? 178,
    hips: change.hips?.(p) ?? 1,
    handsApart: change.handsApart?.(p) ?? 0.7,
    handsLevel: 0.02,
  });
const press =
  (top: number, elbowTop = 170, change: Partial<Record<keyof Arms, (p: number) => number>> = {}) =>
  (p: number): Arms => ({
    arms: 10 + (top - 10) * p,
    elbows: 60 + (elbowTop - 60) * p,
    knees: change.knees?.(p) ?? 178,
    hips: change.hips?.(p) ?? 1,
    handsApart: 0.7,
    handsLevel: change.handsLevel?.(p) ?? 0.02,
  });

describe("a rep made by hand: each rule refuses on its own, and only a rep that tried is told why", () => {
  it.each([
    ["a front raise to shoulder height", RAISE, raise(95), { verdict: "counted", rule: null, reason: null }],
    ["a front raise half way, to 46 degrees", RAISE, raise(46), { verdict: "short", rule: "depth", reason: "Raise the plate to shoulder height." }],
    ["a lift of the arms to 33 degrees: never three quarters of the way, so no word", RAISE, raise(33), { verdict: "other", rule: "depth", reason: null }],
    // "Not overhead" is 117, halfway from eye level (111) to the press's top (123): a phone on the floor reads a half-turned
    // man's shoulder-height raise as 111.6 (movements/front-raise.json).
    ["a raise to 115, a little past eye level, as a phone on the floor can read a raise to the shoulders: counted", RAISE, raise(115), { verdict: "counted", rule: null, reason: null }],
    ["a raise to 119, past halfway from eye level to the press's top (\"Lifting too high\")", RAISE, raise(119), { verdict: "other", rule: "not overhead", reason: null }],
    ["a raise past eye level, to 125 (\"Lifting too high\")", RAISE, raise(125), { verdict: "other", rule: "not overhead", reason: null }],
    ["a raise with the knees bending 30 degrees (a swing from the legs)", RAISE, raise(95, { knees: (p) => 178 - 30 * p }), { verdict: "other", rule: "legs still", reason: null }],
    ["arms raised with no plate in the hands (1.5 trunks apart)", RAISE, raise(95, { handsApart: () => 1.5 }), { verdict: "other", rule: "hands on the plate", reason: null }],
    ["a press to straight arms overhead", PRESS, press(170), { verdict: "counted", rule: null, reason: null }],
    ["a press stopped about halfway at the elbows, 125: told to straighten them", PRESS, press(170, 125), { verdict: "short", rule: "arms straight", reason: "Straighten your arms overhead." }],
    // The research file's soft lockout, a few degrees short of straight, reads as Kd's people's straight arms do (158 to 178,
    // 156 from the floor): it counts with no word, and the camera file marks it not checked, with why.
    ["a press with soft elbows at the top, 145 (\"Soft lockout\", not checked): counted, no word", PRESS, press(170, 145), { verdict: "counted", rule: null, reason: null }],
    ["a press to 115 degrees, straight arms in front of the face, the hands not above the head: no word", PRESS, press(115), { verdict: "other", rule: "arms overhead", reason: null }],
    ["a press with the knees dipping 40 degrees (a push press)", PRESS, press(170, 170, { knees: (p) => 178 - 40 * Math.sin(Math.PI * p) }), { verdict: "other", rule: "legs still", reason: null }],
    ["the plate tipped, one hand 0.4 of a leg above the other (a halo)", PRESS, press(170, 170, { handsLevel: (p) => 0.4 * p }), { verdict: "other", rule: "hands level", reason: null }],
    // The legs out of the picture through the rep (a man walking up to the phone, reaching for it): that the legs stayed still
    // is not seen, so it is another movement, never "Keep your whole body in view."
    ["a front raise with the legs out of the picture through the rep", RAISE, raise(95, { knees: (p) => (p > 0.1 ? Number.NaN : 178) }), { verdict: "other", rule: "legs still", reason: null }],
    ["a press with the legs out of the picture through the rep", PRESS, press(170, 170, { knees: (p) => (p > 0.1 ? Number.NaN : 178) }), { verdict: "other", rule: "legs still", reason: null }],
  ] as const)("%s", (_name, movement, shape, want) => {
    expect(armReps(movement, shape)).toEqual([want]);
  });

  it("a person standing for a front raise is never ready for a press, nor one at the chest for a press ready for a front raise: no rep at all", () => {
    expect(armReps(PRESS, raise(170))).toEqual([]);
    expect(armReps(RAISE, press(95, 165))).toEqual([]);
  });

  it("a person sitting on the floor, the legs straight and the trunk upright, the hips 0.1 of a leg above it, is never ready for either: no rep at all", () => {
    expect(armReps(RAISE, raise(95, { hips: () => 0.1 }))).toEqual([]);
    expect(armReps(PRESS, press(170, 170, { hips: () => 0.1 }))).toEqual([]);
  });
});

describe("what each one checks, and why the rest is not checked", () => {
  it("the raise checks no mistake yet: the camera counts and refuses, and coaches nothing (§12.3's second level); the press checks leaning back, side on, and says nothing of it (54k-ii)", () => {
    expect(checkedOf(RAISE_FILE)).toEqual([]);
    expect(checkedOf(PRESS_FILE).map((m) => [m.id, m.view, "silent" in m.coach])).toEqual([["lean_back", "side", true]]);
  });

  it("what counting holds: a raise well past eye level and a press driven from the legs are never counted", () => {
    const counting = (f: ExerciseCamera) => f.mistakes.flatMap((m) => (m.camera === "counting" ? [[m.id, m.rule]] : []));
    expect(counting(RAISE_FILE)).toEqual([["too_high", "not overhead"]]);
    expect(counting(PRESS_FILE)).toEqual([["leg_drive", "legs still"]]);
  });

  it("a soft lockout is not checked, with why: a proper press's straight arms read as low as 134 at the elbow (54k-ii), as low as a soft one", () => {
    const soft = PRESS_FILE.mistakes.find((m) => m.id === "soft_lockout");
    expect([soft?.camera, soft !== undefined && "why" in soft ? soft.why.includes("134 to") : false]).toEqual(["not checked", true]);
  });
});

// Each research file's own list, as Kd's PDF writes it (read with pdftotext, 2026-12-02), against the id the camera file
// keeps it under.
describe("every mistake of each research file is in its camera file, each marked", () => {
  it.each([
    [
      RAISE_FILE,
      {
        "Swinging or leaning back": ["swing_lean_back", "not checked"],
        "Lifting too high": ["too_high", "counting"],
        "Locked elbows": ["locked_elbows", "not checked"],
        "Rounded shoulders or shrugging": ["shrugging", "not checked"],
        "Dropping the plate on the way down": ["dropping", "not checked"],
        "Bent wrists": ["bent_wrists", "cannot see"],
        "Going too heavy": ["too_heavy", "cannot see"],
      },
    ],
    [
      PRESS_FILE,
      {
        "Leaning back or over-arching the lower back": ["lean_back", "checked"],
        "Pressing the plate forward in an arc": ["forward_arc", "not checked"],
        "Flared elbows": ["flared_elbows", "not checked"],
        "Soft lockout": ["soft_lockout", "not checked"],
        "Using leg drive": ["leg_drive", "counting"],
        "Bent wrists": ["bent_wrists", "cannot see"],
        "Dropping the plate on the way down": ["dropping", "not checked"],
        "Going too heavy": ["too_heavy", "cannot see"],
      },
    ],
  ] as const)("$id", (file, table) => {
    const research: Readonly<Record<string, readonly [string, string]>> = table;
    expect(file.mistakes.map((m) => [m.id, m.camera]).sort()).toEqual(Object.values(research).map(([mistake, camera]) => [mistake, camera]).sort());
    for (const [title, [mistake]] of Object.entries(research)) {
      const m = file.mistakes.find((x) => x.id === mistake);
      expect([mistake, m?.source.includes(title)]).toEqual([mistake, true]);
    }
    const marks = file.mistakes.map((m) => mistakeMark(m));
    expect(marks.filter((m) => m === "Checked by the camera").length).toBe(Object.values(research).filter(([, c]) => c === "checked" || c === "counting").length);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its
// merge on, any change to it or its movement raises its version here.
describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["weight_plate_front_raise", "front-raise", 1, "f80ab8f92fad0c5c6139c932e7cba55a6709c645becf3b39f41c6db648fa3729"],
    ["weight_plate_overhead_press", "overhead-press", 2, "4ed242ae748d0df06f6755a9ac07af5cc61597aabc13f42b5dcb439c538b550d"],
  ] as const)("%s, on the %s: its file and its movement's are what version %i was made from: change either and raise it here", (id, movement, version, sha) => {
    const made = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([readExercise(id).version, made]).toEqual([version, sha]);
  });
});
