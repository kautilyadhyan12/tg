// The overhead presses (ROADMAP 54k-ii; spec Part 2 §12.5 "As built, the overhead presses"): Kd's barbell, kettlebell and
// dumbbell press folders, three exercises on the press's movement (his "a" of 2026-12-08: each "strict" folder is the same
// exercise as its partner). The worst thing: a proper press refused or told to change its form, or a push press, a jerk or
// a halo counted as a press. The real videos first; then each rule the job added, drawn on its own by its own name: a knee
// dip just before the arms rise (a push press), read over the moment before the rep; a knee seen only before the press and
// the other only after; the arms refused on the picture at the top; the near hand hidden at the chest.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type ExerciseCamera } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkMovement, checkedOf, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const PRESS = readMovement("overhead-press");
const VIDEOS = proofVideos();
const TABLE = proofTable(PRESS, VIDEOS);
const IDS = ["barbell_overhead_press", "kettlebell_overhead_press", "dumbbell_shoulder_press"] as const;
const FILES: readonly ExerciseCamera[] = IDS.map((id) => readExercise(id, PRESS));
/** The push presses and the push jerk of Kd's 54s folders, and the kettlebell press driven from a dip of the knees. */
/** Every push press and jerk, the push press's own videos since 54s-i (each a press driven from the legs), the reported ones aside. */
const DRIVEN = proofVideos()
  .filter((v) => v.entry.movement === "push-press" && v.entry.reps !== null)
  .map((v) => v.video.label);

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));

describe("the worst thing: a proper press is never miscounted, nor told to change its form", () => {
  const good = VIDEOS.filter((v) => {
    const e = forMovement(v.entry, PRESS.name);
    return e.movement === PRESS.name && e.reps !== null && e.open === undefined;
  });

  it("every press video of Kd's folders that a person counts by eye, nothing open on it, is tried: 18 sets of 15 people", () => {
    expect(good.length).toBe(18);
    expect(new Set(good.map((v) => v.entry.person)).size).toBe(15);
  });

  it.each(IDS)("under %s: each counts every press counted by eye, nothing marked, and the coach says only the count", (id) => {
    const file = readExercise(id, PRESS);
    for (const v of good) {
      const run = runMovement(PRESS, v.video, file);
      const said = saidOf(run.reps, speaking(file, PRESS)).map((s) => s.words);
      const told = run.reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
      expect([v.video.label, run.count, made(run.reps), said, told]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });
});

describe("the worst thing next: a press driven from the legs, a jerk or a halo is never counted, nor told anything", () => {
  const rows = TABLE.rows.filter((r) => isOther(r.entry, PRESS.name));

  it("every push press, the push jerk and the kettlebell press driven from a dip are tried, with the halos", () => {
    expect(DRIVEN.length).toBe(17);
    expect([...DRIVEN, "halo_plate", "halo_kettlebell"].filter((l) => !rows.some((r) => r.label === l))).toEqual([]);
  });

  it.each(DRIVEN)("%s counts 0, every press refused as another movement by the legs, with no word", (label) => {
    const row = rows.find((r) => r.label === label);
    expect(row?.count).toBe(0);
    expect(row?.reps.filter((x) => x.reason !== null).map((x) => x.reason)).toEqual([]);
    // A press that reached overhead by the middle of both arms is refused by the legs; a one-arm press (the free arm out low)
    // reads half way up by that middle, and never gets so far (54s-i).
    const tried = row?.reps.filter((x) => x.verdict !== "other" || x.rule !== "arms overhead") ?? [];
    expect(tried.map((x) => [x.verdict, x.reason])).toEqual(tried.map(() => ["other", null]));
    if (tried.length > 0) expect(tried.some((x) => x.rule === "legs still")).toBe(true);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(DRIVEN.map((l) => [l, rows.find((r) => r.label === l)?.leftOut ?? 0])).toEqual(DRIVEN.map((l) => [l, 0]));
    expect(TABLE.worstOther).toBe(0);
  });

  it("the facing push press, the shallowest dip Kd's videos hold, reads its knees bent past the line on both its presses", () => {
    const row = rows.find((r) => r.label === "push_press_barbell_3");
    const line = PRESS.rules.find((r) => r.name === "legs still")?.atMost ?? 0;
    const legs = row?.reps.flatMap((x) => (x.rule === "legs still" ? [x.readings["legs still"] ?? 0] : [])) ?? [];
    expect(legs.length).toBe(2);
    expect(legs.every((v) => v > line)).toBe(true);
  });
});

// ── Each rule the job added, drawn on its own ─────────────────────────────────────────────────────────────────────────────
interface Drawn {
  /** Both upper arms' lean, degrees from hanging, on the picture; null where the picture refuses it (`world` still reads). */
  flatArms: number | null;
  worldArms: number;
  /** The elbows, degrees; null where the hand is hidden. */
  elbows: number | null;
  /** Each knee, degrees; null where it is not seen. */
  left: number | null;
  right: number | null;
  /** Which way the hips face, degrees about "down" (0 where not given): a turn of the body. */
  facing?: number;
}
const ASPECT = 9 / 16;
const FEET: readonly number[] = [KP.left_heel, KP.left_foot_index, KP.right_heel, KP.right_foot_index];
const STEP = 1000 / 30;
/** How far up a press is, 0 to 1: at the chest until 1.5 s, up by 2.3 s, held 0.4 s, down by 3.5 s, then still. */
const upAt = (t: number): number => (t < 1500 ? 0 : t < 2300 ? (t - 1500) / 800 : t < 2700 ? 1 : t < 3500 ? 1 - (t - 2700) / 800 : 0);
const plain = (t: number): Drawn => {
  const p = upAt(t);
  const arms = 25 + 150 * p;
  return { flatArms: arms, worldArms: arms, elbows: 70 + 105 * p, left: 176, right: 176 };
};

function pressReps(shape: (t: number) => Drawn, until = 5500, step = STEP): { verdict: string; rule: string | null; reason: string | null; legs: number | null }[] {
  const m = new MovementMatcher(PRESS, MATCH_LIMITS);
  const out: { verdict: string; rule: string | null; reason: string | null; legs: number | null }[] = [];
  const reading = (flat: number | null, world: number | null): Reading => ({ flat, world, shown: flat === null ? null : 1, off: flat === null || world === null ? null : flat - world });
  for (let n = 0; n * step <= until; n++) {
    const t = Math.round(n * step * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ["upper arms lean", reading(d.flatArms, d.worldArms)],
      ["left upper arm lean", reading(d.flatArms, d.worldArms)],
      ["right upper arm lean", reading(d.flatArms, d.worldArms)],
      ["left elbow", reading(d.elbows, d.elbows)],
      ["right elbow", reading(d.elbows, d.elbows)],
      ["left knee", reading(d.left, d.left)],
      ["right knee", reading(d.right, d.right)],
      ["trunk lean", reading(2, 2)],
      ["hips height", reading(1.05, 1.05)],
      ["wrist heights, left against right", reading(0.02, 0.02)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null, null)]));
    const turn = ((d.facing ?? 0) * Math.PI) / 180;
    const hip = (side: 1 | -1): [number, number, number] => [side * 0.15 * Math.cos(turn), 0, side * 0.15 * Math.sin(turn)];
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: hip(i === KP.left_hip ? 1 : -1), raw: { x: 0.5, y: 0.5 } };
      if (!FEET.includes(i)) return { x: 0.5, y: 0.5, world: [0, 0, 0], raw: { x: 0.5, y: 0.5 } };
      const x = (0.5 + (i === KP.left_heel || i === KP.left_foot_index ? 0.05 : -0.05)) / ASPECT;
      return { x, y: 0.9, world: [0, 0, 0], raw: { x, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    const f = m.next(body, measured);
    if (f.rep !== null) out.push({ verdict: f.rep.verdict, rule: f.rep.rule, reason: f.rep.reason, legs: f.rep.readings["legs still"] ?? null });
  }
  const last = m.finish();
  if (last?.rep) out.push({ verdict: last.rep.verdict, rule: last.rep.rule, reason: last.rep.reason, legs: last.rep.readings["legs still"] ?? null });
  return out;
}
const counted = { verdict: "counted", rule: null, reason: null };
const pick = (rs: ReturnType<typeof pressReps>) => rs.map(({ verdict, rule, reason }) => ({ verdict, rule, reason }));
/** Both knees read `by` degrees bent in the one picture nearest `at` ms, as the pose model throws a point. */
const throwAt = (by: number, at: number) => (t: number): Drawn => {
  const d = plain(t);
  return Math.abs(t - at) < STEP / 2 ? { ...d, left: 176 - by, right: 176 - by } : d;
};
/** Both knees bending by `by` degrees from `from` to `to` ms and straight again, a dip of the knees. */
const dip = (by: number, from: number, to: number) => (t: number): Drawn => {
  const d = plain(t);
  const p = t < from || t > to ? 0 : Math.sin((Math.PI * (t - from)) / (to - from));
  return { ...d, left: 176 - by * p, right: 176 - by * p };
};

describe("a dip of the knees just before the arms rise: a push press, read over the moment before the rep", () => {
  const line = PRESS.rules.find((r) => r.name === "legs still")?.atMost ?? 0;
  it("the press file reads its legs over the half second before each rep: every real dip is deepest 0 to 0.33 s before the arms rise", () => {
    expect(PRESS.rules.find((r) => r.name === "legs still")?.before).toBe(500);
  });

  it.each([
    ["a still press", plain, counted],
    ["a dip of 20 degrees ending as the arms rise (a push press)", dip(20, 1150, 1550), { verdict: "other", rule: "legs still", reason: null }],
    ["the shallowest push press Kd's videos show, 15 degrees", dip(15, 1150, 1550), { verdict: "other", rule: "legs still", reason: null }],
    ["a knee shake of 6 degrees before the press, as proper presses read", dip(6, 1150, 1550), counted],
    ["a short dip of 20 degrees, 0.13 s, ending as the arms rise: still a dip", dip(20, 1420, 1550), { verdict: "other", rule: "legs still", reason: null }],
    ["a dip of 20 degrees ending 0.25 s before the arms rise, the legs still after it: the person stood still again, counted", dip(20, 1100, 1400), counted],
    ["the pose model throwing both knees 20 degrees for one picture: a throw decides nothing", throwAt(20, 1400), counted],
  ] as const)("%s", (_name, shape, want) => {
    expect(pick(pressReps(shape))).toEqual([want]);
  });

  it("a dip 0.8 s before the press, the person still again before it: not the moment before, counted", () => {
    expect(pick(pressReps(dip(20, 500, 850)))).toEqual([counted]);
  });

  it("the moment before is never read from before the person was first found standing still: legs and arms that moved as they walked in", () => {
    // Walking up, the arms swinging and the knees bending, still at the chest from 1.3 s, the press begun 0.36 s later, its
    // moment before reaching back to 1.16 s: counted.
    const walk = (t: number): Drawn => {
      if (t >= 1300) return plain(t);
      const arms = 25 + 12 * Math.sin(t / 80);
      return { ...plain(t), flatArms: arms, worldArms: arms, left: 150 + 26 * Math.sin(t / 90), right: 150 - 26 * Math.sin(t / 90) };
    };
    expect(pick(pressReps(walk))).toEqual([counted]);
  });

  // Round one (H2): a press, then the feet shuffled with the arms still at the chest, the legs still from 5.0 s and the next
  // press begun 0.36 s later. The shuffle is before the person last stood still, and is never read.
  const twoPresses = (shuffle: readonly [number, number], dipAt: number | null = null) => (t: number): Drawn => {
    const up = upAt(t) + upAt(t - 3860);
    const d: Drawn = { flatArms: 25 + 150 * up, worldArms: 25 + 150 * up, elbows: 70 + 105 * up, left: 176, right: 176 };
    if (t >= shuffle[0] && t < shuffle[1]) return { ...d, left: 150 + 26 * Math.sin(t / 90), right: 150 - 26 * Math.sin(t / 90) };
    if (dipAt !== null && t >= dipAt && t < dipAt + 400) {
      const p = Math.sin((Math.PI * (t - dipAt)) / 400);
      return { ...d, left: 176 - 20 * p, right: 176 - 20 * p };
    }
    return d;
  };
  it("a press, the feet shuffled, still 0.36 s, and a press: both counted", () => {
    expect(pick(pressReps(twoPresses([4000, 5000]), 9500))).toEqual([counted, counted]);
  });

  it("the same, still 0.8 s before the second press: both counted", () => {
    expect(pick(pressReps(twoPresses([4000, 4560]), 9500))).toEqual([counted, counted]);
  });

  it("a push press in the middle of a set, its dip just before the arms rise: the first counted, the second another movement", () => {
    expect(pick(pressReps(twoPresses([0, 0], 5010), 9500))).toEqual([counted, { verdict: "other", rule: "legs still", reason: null }]);
  });

  it("at 15 pictures a second the shallowest push press is still refused", () => {
    expect(pick(pressReps(dip(15, 1150, 1550), 5500, 1000 / 15))).toEqual([{ verdict: "other", rule: "legs still", reason: null }]);
  });

  it(`the dip's reading is the knees' own: past ${String(line)} degrees, another movement`, () => {
    const [rep] = pressReps(dip(20, 1150, 1550));
    expect(rep?.legs).toBeGreaterThan(line);
  });
});

describe("a joint's resting angle carried from where the person last stood still", () => {
  it("one knee seen while the person stood still and only the other once they pressed: the legs read, counted", () => {
    // Both knees read while the person first stood still, then only the right one at the chest, then only the left as they
    // press (Kd's half-turned barbell presser in a rack).
    const swap = (t: number): Drawn => (t < 800 ? plain(t) : t < 1700 ? { ...plain(t), left: null } : { ...plain(t), right: null });
    expect(pick(pressReps(swap))).toEqual([counted]);
  });

  it("and a dip of that knee still refused", () => {
    const swapDip = (t: number): Drawn => {
      const d = dip(20, 1150, 1550)(t);
      return t < 800 ? d : t < 1700 ? { ...d, left: null } : { ...d, right: null };
    };
    expect(pick(pressReps(swapDip))).toEqual([{ verdict: "other", rule: "legs still", reason: null }]);
  });
});

describe("a resting angle is never carried across a turn", () => {
  it("the left knee seen only before the person turned 90 degrees, only the right after, the left again as they press: never read against the left knee's angle from before the turn", () => {
    // Facing one way with both knees seen, then turned, still, the left knee hidden, then pressing with the right hidden: with
    // no left knee seen since the turn the legs are unread, and the press is another movement, with no word.
    const turned = (t: number): Drawn => {
      const d = plain(t);
      if (t < 700) return d;
      const facing = t < 1000 ? (90 * (t - 700)) / 300 : 90;
      return t < 1700 ? { ...d, facing, left: null } : { ...d, facing, right: null };
    };
    const reps = pressReps(turned);
    expect(reps.map((r) => [r.verdict, r.rule, r.reason])).toEqual([["other", "legs still", null]]);
  });
});

describe("the arms refused on the picture: read in 3D, but a rep begins and comes back only on the picture", () => {
  it("the picture refuses the arms for 1 s at the top, the 3D points reading them overhead: counted", () => {
    const top = (t: number): Drawn => (t > 2100 && t < 3100 ? { ...plain(t), flatArms: null } : plain(t));
    expect(pick(pressReps(top))).toEqual([counted]);
  });

  it("a 3D throw at the top reading the arms back at the chest for a picture or three: never an early end, never a second press", () => {
    const thrown = (t: number): Drawn => (t > 2400 && t < 2500 ? { ...plain(t), flatArms: null, worldArms: 30 } : plain(t));
    expect(pick(pressReps(thrown))).toEqual([counted]);
  });

  it("the arms read only in 3D all through: no press begins", () => {
    expect(pressReps((t) => ({ ...plain(t), flatArms: null }))).toEqual([]);
  });
});

describe("the elbows hidden at the chest: the start position held where the camera cannot read them", () => {
  it("side on, the plate hiding the near hand at the chest: counted", () => {
    const hidden = (t: number): Drawn => (upAt(t) < 0.3 ? { ...plain(t), elbows: null } : plain(t));
    expect(pick(pressReps(hidden))).toEqual([counted]);
  });

  it("arms hanging straight, the elbows read: never ready for a press, no rep", () => {
    const hanging = (t: number): Drawn => ({ ...plain(t), flatArms: 8 + 160 * upAt(t), worldArms: 8 + 160 * upAt(t), elbows: 170 });
    expect(pressReps(hanging)).toEqual([]);
  });
});

// ── The camera files ──────────────────────────────────────────────────────────────────────────────────────────────────────
describe("each exercise's camera file: every mistake of its research files, marked", () => {
  it.each(IDS.map((id, k) => [id, FILES[k]] as const))("%s", (_id, file) => {
    // The page's mark: "Checked by the camera" for leg drive alone; every other mistake says why not.
    expect(file?.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)).toEqual(["leg_drive"]);
    expect(file?.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
    // Leg drive is the movement's own rule. Leaning back is not checked: the camera's lean of the trunk has no direction, and a
    // lean forward would be marked as one (round one, H3).
    expect(file?.mistakes.filter((m) => m.camera === "counting").map((m) => [m.id, "rule" in m ? m.rule : ""])).toEqual([["leg_drive", "legs still"]]);
    expect(checkedOf(file ?? null)).toEqual([]);
    const lean = file?.mistakes.find((m) => m.id === "lean_back");
    expect([lean?.camera, lean !== undefined && "why" in lean ? lean.why.includes("no direction") : false]).toEqual(["not checked", true]);
  });

  it("the research files' own lists, one id each: 9 for the barbell's two files, 11 for the kettlebell's, 12 for the dumbbell's two", () => {
    expect(FILES.map((f) => f.mistakes.length)).toEqual([9, 11, 12]);
  });
});

describe("a movement's own stillness is bound in its drive's unit", () => {
  it("30 degrees for an angle (the press's 8), 0.3 of a leg for a height: a squat asking 0.5 of a leg is refused", () => {
    expect(() => {
      checkMovement(PRESS);
    }).not.toThrow();
    const squat = readMovement("squat");
    expect(() => {
      checkMovement({ ...squat, still: { at: 0.2, from: "drawn" } });
    }).not.toThrow();
    expect(() => {
      checkMovement({ ...squat, still: { at: 0.5, from: "drawn" } });
    }).toThrow(/more than 0.3 of a leg/);
  });
});

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["barbell_overhead_press", 1, "53111db9cd3c8c8bb78803b06d344bdfcd77600c15cdba54ed5a85d6bd21f177"],
    ["kettlebell_overhead_press", 1, "8168db5a82a39f44f5ac6574d542189604ba22caf1d7b8c0cb6d0a0b4b350b10"],
    ["dumbbell_shoulder_press", 1, "77e9670e23bb481e8d4dc4c0229610e72980dc90021c45d8078fe9e230eaf636"],
  ] as const)("%s: its file and the press's are what version %i was made from", (id, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text("movements/overhead-press.json")).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
