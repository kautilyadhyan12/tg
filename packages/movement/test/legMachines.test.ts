// The leg machines (ROADMAP 54r; spec Part 2 §12.5 "As built, the leg machines"): Kd's leg extension, lying Leg Curl, Multi-Gym Leg Curl
// and horizontal leg press folders, four movements of their own. The worst thing: a proper rep refused, or something else counted as
// one (standing up from the seat opens the knees as a leg press does). The real videos first; then each rule, drawn on its own.
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type Movement, type MovementFrame } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkedOf, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { runOf } from "../scripts/measureCheck.js";
import { MOVEMENT_VIDEOS, forMovement } from "../scripts/movementVideos.js";
import { tempo } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";
import { phoneFrames, turnedBy } from "./helpers/shakenAndTurned.js";

const EXTENSION = readMovement("leg-extension");
const LYING = readMovement("lying-leg-curl");
const STANDING = readMovement("standing-leg-curl");
const PRESS = readMovement("leg-press");
const MACHINES = [EXTENSION, LYING, STANDING, PRESS];
/** What looks most like one of them among the movements the camera counted before: the knees opening or closing. */
const LIKE = ["squat", "lunge", "step-up", "hip-thrust", "sit-up", "deadlift", "machine-press"].map(readMovement);
const VIDEOS = proofVideos(MOVEMENT_VIDEOS.filter((e) => MACHINES.some((m) => m.name === e.movement)));
const STRAIGHTEN = "Straighten your legs further to count.";
const PUSH = "Push until your legs are almost straight to count.";
const CURL = "Curl all the way up to count.";

const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement): ProofVideo[] =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement.name);
    return e.movement === movement.name && e.reps !== null && e.open === undefined;
  });

describe("the worst thing: a proper rep is never miscounted, nor told anything, and never counted as another exercise", () => {
  it("every set Kd's four folders hold is tried, but the one written open", () => {
    expect(MACHINES.map((m) => [m.name, judgedOf(m).map((v) => [v.video.label, v.entry.reps])])).toEqual([
      ["leg-extension", [["leg_extension_2 1.6-7.5 s", 2], ["leg_extension_3 2.6-8.7 s", 1]]],
      ["lying-leg-curl", [["leg_curl_lying_1 0.2-10.3 s", 1], ["leg_curl_lying_2 0.3-7.8 s", 2], ["leg_curl_lying_3 0-6.95 s", 2]]],
      ["standing-leg-curl", [["leg_curl_standing_1", 1], ["leg_curl_standing_2 0-9.4 s", 2]]],
      ["leg-press", [["leg_press_1", 2], ["leg_press_2 5.5-15.4 s", 3], ["leg_press_3", 5]]],
    ]);
  });

  it.each([
    ["leg_extension", EXTENSION],
    ["lying_leg_curl", LYING],
    ["standing_leg_curl", STANDING],
    ["horizontal_leg_press", PRESS],
  ] as const)("under %s: every rep counted by eye counts, nothing marked or said; none is another machine's, a squat, a lunge, a step-up, a hip thrust, a sit-up, a deadlift or a machine press", (id, movement) => {
    const file = readExercise(id, movement);
    for (const v of judgedOf(movement)) {
      const run = runMovement(movement, v.video, file);
      const marked = run.reps.flatMap((r) => r.form.filter((f) => f.status === "made"));
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      const wrong = [...MACHINES.filter((m) => m !== movement), ...LIKE].flatMap((m) => {
        const other = runMovement(m, v.video);
        return other.count === 0 && told(other.reps).length === 0 ? [] : [`${m.name}: ${String(other.count)} ${told(other.reps).join(" / ")}`];
      });
      expect([v.video.label, run.count, marked, said, told(run.reps), wrong]).toEqual([v.video.label, v.entry.reps, [], [], [], []]);
    }
  });

  it("filmed from half in front, the roller over both feet: the leg extension counts nothing and says nothing", () => {
    const v = VIDEOS.find((x) => x.video.label.startsWith("leg_extension_1"));
    if (v === undefined) throw new Error("leg_extension_1");
    const run = runMovement(EXTENSION, v.video);
    expect([run.count, told(run.reps), [...new Set(run.reps.map((r) => r.rule))]]).toEqual([0, [], ["foot swings up with the knee"]]);
  });
});

describe("the more bent knee: whichever leg the model calls it, the curling leg", () => {
  const v = VIDEOS.find((x) => x.video.label === "leg_curl_standing_1");
  if (v === undefined) throw new Error("leg_curl_standing_1");
  const read = runOf(v.video).measured.map((m) => {
    const of = (name: MeasureName): number | null => m.readings.get(name)?.flat ?? null;
    return { t: m.t, left: of("left knee"), right: of("right knee"), bent: of("more bent knee"), leftThigh: of("left thigh lean"), rightThigh: of("right thigh lean"), thigh: of("more bent knee thigh lean") };
  });

  it("is one of the two the picture gives, the more bent, with that leg's own thigh", () => {
    const both = read.filter((r) => r.left !== null && r.right !== null && r.bent !== null);
    expect(both.length).toBeGreaterThan(60);
    for (const r of both) {
      const least = Math.min(r.left ?? 180, r.right ?? 180);
      expect([r.bent, r.thigh]).toEqual([least, r.left === least ? r.leftThigh : r.rightThigh]);
    }
  });

  it("through the top of a curl the model changes the two legs' names twice, and it never comes back up", () => {
    const top = read.filter((r) => r.t >= 3600 && r.t <= 4400);
    const named = top.flatMap((r) => (r.left === null || r.right === null ? [] : [r.left < r.right ? "left" : "right"]));
    expect(named.filter((n, k) => k > 0 && n !== named[k - 1]).length).toBeGreaterThanOrEqual(2);
    const bent = top.flatMap((r) => (r.bent === null ? [] : [r.bent]));
    expect([bent.length > 10, Math.max(...bent) < 125]).toEqual([true, true]);
  });

  /** Held at the top, the curled leg unread on the picture: the standing leg read in its place ended the rep there, and the way down could
   *  begin another. The phone's own reading, from 24 degrees further round, where his video ends at the top of a second curl. */
  it("a curl held at its top with the curled leg out of sight is not ended by the standing leg", () => {
    const frames = turnedBy(phoneFrames(v.entry) ?? [], -24);
    expect(frames.length).toBeGreaterThan(200);
    expect(runMovement(STANDING, { ...v.video, frames }).count).toBe(1);
    const last = runOf({ ...v.video, frames }).measured.slice(-5).map((m) => (["left knee", "more bent knee"] as const).map((n) => m.readings.get(n)?.flat ?? null));
    expect(last).toEqual(last.map(() => [null, null]));
  });

  const CURLED = [[KP.left_knee, KP.left_ankle, KP.left_heel, KP.left_foot_index], [KP.right_knee, KP.right_ankle, KP.right_heel, KP.right_foot_index]] as const;
  /** Which leg is the more bent on this picture, and its knee's angle there. */
  const moreBent = (f: MovementFrame): { readonly side: 0 | 1; readonly knee: number } => {
    const angle = (side: 0 | 1): number => {
      const [hip, knee, ankle] = ([[KP.left_hip, KP.left_knee, KP.left_ankle], [KP.right_hip, KP.right_knee, KP.right_ankle]] as const)[side].map((i) => f.people[0]?.points[i]);
      if (hip === undefined || knee === undefined || ankle === undefined) return 180;
      const [ax, ay, bx, by] = [(hip[0] - knee[0]) * f.aspect, hip[1] - knee[1], (ankle[0] - knee[0]) * f.aspect, ankle[1] - knee[1]];
      return (Math.acos((ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by))) * 180) / Math.PI;
    };
    const [l, r] = [angle(0), angle(1)];
    return l < r ? { side: 0, knee: l } : { side: 1, knee: r };
  };
  /** The set with the curled leg out of sight for `ms` about the top of every curl. */
  const topsHidden = (set: ProofVideo, frames: readonly MovementFrame[], ms: number): MovementFrame[] => {
    const tops = runMovement(STANDING, { ...set.video, frames })
      .reps.filter((r) => r.verdict === "counted")
      .map((r) => frames.filter((f) => f.t >= r.start && f.t <= r.end).reduce((a, b) => (moreBent(b).knee < moreBent(a).knee ? b : a)).t);
    return frames.map((f) => {
      if (!tops.some((t) => Math.abs(f.t - t) <= ms / 2)) return f;
      const gone = new Set<number>(CURLED[moreBent(f).side]);
      return { ...f, people: f.people.map((p, n) => (n > 0 ? p : { ...p, points: p.points.map((q, i): typeof q => (gone.has(i) ? [q[0], q[1], q[2], 0.02, 0.02] : q)) })) };
    });
  };
  const STOOD_SETS = judgedOf(STANDING).flatMap((set) => ([["laptop", set.video.frames], ["phone", phoneFrames(set.entry) ?? []]] as const).map(([who, frames]) => [`${set.video.label}, the ${who}'s reading`, set, frames] as const));

  it.each(STOOD_SETS)("%s: the curled leg out of sight about the top, for 0.2 to 1 s: never one curl more, and told nothing but that it was not seen whole", (_label, set, frames) => {
    const got = [200, 400, 600, 800, 1000].map((ms) => runMovement(STANDING, { ...set.video, frames: topsHidden(set, frames, ms) }));
    expect(got.map((r) => r.count).filter((n) => n > (set.entry.reps ?? 0))).toEqual([]);
    expect(got.flatMap((r) => told(r.reps)).filter((w) => w !== "Keep your whole body in view.")).toEqual([]);
  });

  /** The name that read the curled leg reads the standing one in the next picture, the other unread: 96 degrees, then 150, then 162. */
  it.each([0.7, 0.75, 1.7, 3])("the phone's own reading of his curl, %d times its time: one", (k) => {
    expect(runMovement(STANDING, { ...v.video, frames: tempo(k)(phoneFrames(v.entry) ?? []) }).reps.map((r) => r.verdict)).toEqual(["counted"]);
  });
});

describe("a curl is over only once the leg has stayed back", () => {
  /** On its way down the phone reads the knee 109 degrees, 150 in the next picture, then 142, 133 and 120 (round one, H1). */
  it.each([1, 1.7, 2, 3, 4])("the phone's own reading of leg_curl_lying_1, %d times its time: one, and told nothing", (k) => {
    const set = VIDEOS.find((x) => x.entry.file === "movement-points/leg_curl_lying_1");
    if (set === undefined) throw new Error("leg_curl_lying_1");
    const run = runMovement(LYING, { ...set.video, frames: tempo(k)(phoneFrames(set.entry) ?? []) });
    expect([run.count, told(run.reps)]).toEqual([1, []]);
  });
});

// ── Each rule the job added, drawn on its own ──────────────────────────────────────────────────────────────────
interface Leg {
  /** The knee's angle, and the thigh and the shin from hanging, degrees; null where not seen. */
  readonly knee: number | null;
  readonly thigh: number | null;
  readonly shin: number | null;
}
interface Pose extends Leg {
  readonly hip: number;
  readonly trunk: number;
  /** How high the hips stand on the picture, legs. */
  readonly up: number;
}
const STEP = 1000 / 30;
/** How far into a rep, 0 to 1: at the start until 1.5 s, all the way by 2.5 s, held 0.3 s, back by `backAt`, 3.8 s unless said. */
const inTo = (t: number, backAt = 3800): number => (t < 1500 ? 0 : t < 2500 ? (t - 1500) / 1000 : t < 2800 ? 1 : t < backAt ? 1 - (t - 2800) / (backAt - 2800) : 0);
const between = (a: number, b: number, k: number): number => a + (b - a) * k;
const some = (a: number | null, b: number | null, k: number): number | null => (a === null || b === null ? null : between(a, b, k));
const mixed = (a: Pose, b: Pose, k: number): Pose => ({ knee: some(a.knee, b.knee, k), thigh: some(a.thigh, b.thigh, k), shin: some(a.shin, b.shin, k), hip: between(a.hip, b.hip, k), trunk: between(a.trunk, b.trunk, k), up: between(a.up, b.up, k) });

/** Each machine as Kd's people use it: where a rep begins, and its far end. */
const SAT: Pose = { knee: 85, thigh: 95, shin: 5, hip: 105, trunk: 20, up: -2 };
const LEGS_OUT: Pose = { knee: 165, thigh: 97, shin: 84, hip: 108, trunk: 21, up: -2 };
const BENT: Pose = { knee: 75, thigh: 160, shin: 62, hip: 48, trunk: 32, up: -2 };
const PUSHED: Pose = { knee: 166, thigh: 102, shin: 86, hip: 112, trunk: 33, up: -2 };
const FACE_DOWN: Pose = { knee: 170, thigh: 57, shin: 62, hip: 143, trunk: 94, up: -2 };
const HEELS_UP: Pose = { knee: 62, thigh: 61, shin: 172, hip: 146, trunk: 95, up: -2 };
const STOOD: Pose = { knee: 168, thigh: 2, shin: 14, hip: 125, trunk: 50, up: -2 };
const HEEL_UP: Pose = { knee: 78, thigh: 4, shin: 98, hip: 124, trunk: 51, up: -2 };

type Shape = (t: number) => Pose;
const drawn = (start: Pose, end: Pose, backAt?: number): Shape => (t) => mixed(start, end, inTo(t, backAt));
const UNSEEN: Leg = { knee: null, thigh: null, shin: null };

interface Told {
  readonly verdict: string;
  readonly rule: string | null;
  readonly reason: string | null;
}
/** The reps the matcher gives as the near leg does this, and the far one the same or another thing. */
function reps(movement: Movement, near: Shape, far: (t: number) => Leg & { readonly hip?: number } = near, until = 6000, step = STEP): Told[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: Told[] = [];
  const keep = (rep: ReturnType<MovementMatcher["next"]>["rep"]): void => {
    if (rep !== null) out.push({ verdict: rep.verdict, rule: rep.rule, reason: rep.reason });
  };
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const mean = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : (a + b) / 2);
  const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) =>
    i === KP.left_hip || i === KP.right_hip
      ? { x: 0.5, y: 0.4, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.4 } }
      : { x: 0.5, y: 0.6, world: [0, 0, 0], raw: { x: 0.5, y: 0.6 } },
  );
  for (let n = 0; n * step <= until; n++) {
    const t = Math.round(n * step * 10) / 10;
    const a = near(t);
    const b = far(t);
    const bent = b.knee !== null && (a.knee === null || b.knee < a.knee) ? b : a;
    const given = new Map<string, Reading>([
      ["left knee", reading(a.knee)],
      ["right knee", reading(b.knee)],
      ["both knees", reading(mean(a.knee, b.knee))],
      ["more bent knee", reading(bent.knee)],
      ["left thigh lean", reading(a.thigh)],
      ["right thigh lean", reading(b.thigh)],
      ["thighs lean", reading(mean(a.thigh, b.thigh))],
      ["more bent knee thigh lean", reading(bent.thigh)],
      ["left shin lean", reading(a.shin)],
      ["right shin lean", reading(b.shin)],
      ["shins lean", reading(mean(a.shin, b.shin))],
      ["left hip", reading(a.hip)],
      ["right hip", reading(b.hip ?? null)],
      ["both hips", reading(mean(a.hip, b.hip ?? null))],
      ["trunk lean", reading(a.trunk)],
      ["hips up the picture", reading(a.up)],
      ["hips apart", { flat: 0.2, world: 0.3, shown: 0.2, off: 0 }],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const body: SteadyBody = { t, aspect: 9 / 16, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    keep(m.next(body, measured).rep);
  }
  for (let last = m.finish(); last !== null; last = m.finish()) keep(last.rep);
  return out;
}
const COUNTED: Told[] = [{ verdict: "counted", rule: null, reason: null }];
const otherBy = (rule: string): Told[] => [{ verdict: "other", rule, reason: null }];
const ONE_LEG_STANDS = (): Pose => STOOD;

describe("each machine, drawn as Kd's people use it", () => {
  const REAL: readonly (readonly [Movement, Pose, Pose, ((t: number) => Leg) | undefined])[] = [
    [EXTENSION, SAT, LEGS_OUT, undefined],
    [LYING, FACE_DOWN, HEELS_UP, undefined],
    [STANDING, STOOD, HEEL_UP, ONE_LEG_STANDS],
    [PRESS, BENT, PUSHED, undefined],
  ];

  it("each rep counts as its own, and as none of the three others", () => {
    const table = REAL.map(([, start, end, far]) => MACHINES.map((m) => reps(m, drawn(start, end), far).filter((r) => r.verdict !== "other").map((r) => r.verdict)));
    expect(table).toEqual(MACHINES.map((_, i) => MACHINES.map((__, k) => (i === k ? ["counted"] : []))));
  });

  it("the far leg unseen, as from the side: one rep", () => {
    expect(REAL.map(([m, start, end]) => reps(m, drawn(start, end), () => UNSEEN))).toEqual([COUNTED, COUNTED, COUNTED, COUNTED]);
  });

  it("one leg working and the other at rest on the same machine: one rep, whichever leg it is", () => {
    const rest: readonly (readonly [Movement, Pose, Pose])[] = [[EXTENSION, SAT, LEGS_OUT], [PRESS, BENT, PUSHED], [STANDING, STOOD, HEEL_UP]];
    for (const [m, start, end] of rest) {
      const leg = drawn(start, end);
      expect([m.name, reps(m, leg, () => start), reps(m, () => start, leg)]).toEqual([m.name, COUNTED, COUNTED]);
    }
  });

  /** The way out over five seconds, slow enough that the knee is all but still in every picture of it (54r: a proper leg extension was cut in
   *  two at 118 degrees, where the leg still stood ready, and told to straighten further). */
  it("raised, pushed or curled over five seconds: one rep, and told nothing", () => {
    const slowly = (start: Pose, end: Pose): Shape => (t) => mixed(start, end, t < 1500 ? 0 : t < 6500 ? (t - 1500) / 5000 : t < 7000 ? 1 : Math.max(0, 1 - (t - 7000) / 1200));
    const got = REAL.map(([m, start, end, far]) => reps(m, slowly(start, end), far, 10_000));
    expect(got.map((r) => [r.filter((x) => x.verdict === "counted").length, told(r)])).toEqual(REAL.map(() => [1, []]));
  });

  /** One picture in which the knee on its way back is misread as all the way back, at 30 pictures a second and at 15. */
  it.each([33, 60])("a curl's knee misread straight for %d ms on the way down: still one", (ms) => {
    for (const [m, start, end, far] of REAL.slice(1, 3)) {
      const way = drawn(start, end, 4800);
      expect([m.name, reps(m, (t) => (t >= 3500 && t < 3500 + ms ? start : way(t)), far, 7000)]).toEqual([m.name, COUNTED]);
    }
  });

  /** Ten curls with no pause, each let down to 18 degrees short of the first rest: back for a moment only (the re-check, N2: with 150 ms in
   *  place of 50 they ran together at 12 pictures a second). */
  it.each([[1000, 30], [1300, 30], [1300, 12]])("ten quick curls, one every %d ms, never at rest between them, at %d pictures a second: ten", (every, pictures) => {
    for (const [m, start, end, far] of REAL.slice(1, 3)) {
      const short = { ...start, knee: (start.knee ?? 0) - 18 };
      const way: Shape = (t) => {
        const at = t - 1500;
        if (at < 0) return start;
        const n = Math.floor(at / every);
        if (n >= 10) return short;
        const k = (1 - Math.cos((2 * Math.PI * (at - n * every)) / every)) / 2;
        return mixed(n === 0 && at < every / 2 ? start : short, end, k);
      };
      expect([m.name, reps(m, way, far, 1500 + 10 * every + 1500, 1000 / pictures).filter((r) => r.verdict === "counted").length]).toEqual([m.name, 10]);
    }
  });

  it.each([5800, 8800])("the way back taken slowly, over seconds, to %d ms: one rep, never two", (backAt) => {
    expect(REAL.map(([m, start, end, far]) => reps(m, drawn(start, end, backAt), far, backAt + 2000))).toEqual([COUNTED, COUNTED, COUNTED, COUNTED]);
  });
});

describe("a rep that stops short is told how to make it count; one that is all but straight is not", () => {
  it.each<readonly [string, Movement, Pose, Pose, readonly (readonly [number, string, string | null])[]]>([
    ["a leg extension", EXTENSION, SAT, LEGS_OUT, [[0.55, "counted", null], [0.46, "short", STRAIGHTEN], [0.4, "short", STRAIGHTEN]]],
    ["a leg press", PRESS, BENT, PUSHED, [[0.6, "counted", null], [0.5, "short", PUSH], [0.45, "short", PUSH]]],
    ["a lying curl", LYING, FACE_DOWN, HEELS_UP, [[0.6, "counted", null], [0.5, "short", CURL], [0.44, "short", CURL]]],
    ["a standing curl", STANDING, STOOD, HEEL_UP, [[0.7, "counted", null], [0.62, "short", CURL], [0.53, "short", CURL]]],
  ])("%s", (_name, movement, start, end, cases) => {
    const far = movement === STANDING ? ONE_LEG_STANDS : undefined;
    // A leg held out short of the line may still read as the start position, bent, and its way back is then a rep of no kind, silent.
    const got = cases.map(([share]) => reps(movement, drawn(start, mixed(start, end, share)), far).filter((r) => r.verdict !== "other"));
    expect(got.map((g) => g.map((r) => [r.verdict, r.reason]))).toEqual(cases.map(([, verdict, reason]) => [[verdict, reason]]));
  });
});

describe("each match rule: another movement is not counted, and is told nothing", () => {
  it.each<readonly [string, Movement, Pose, Pose, Partial<Pose>, Partial<Pose>]>([
    ["thighs stay on the seat", EXTENSION, { ...SAT, thigh: 55 }, LEGS_OUT, { thigh: 48 }, { thigh: 42 }],
    ["foot swings up with the knee", EXTENSION, SAT, LEGS_OUT, { shin: 56 }, { shin: 50 }],
    ["thighs still", EXTENSION, SAT, LEGS_OUT, { thigh: 123 }, { thigh: 128 }],
    ["trunk still", EXTENSION, SAT, LEGS_OUT, { trunk: 38 }, { trunk: 43 }],
    ["sat up", EXTENSION, { ...SAT, trunk: 45 }, LEGS_OUT, { trunk: 53 }, { trunk: 58 }],
    ["thighs still", LYING, FACE_DOWN, HEELS_UP, { thigh: 100 }, { thigh: 106 }],
    ["hips still", LYING, FACE_DOWN, HEELS_UP, { hip: 95 }, { hip: 90 }],
    ["trunk still", LYING, FACE_DOWN, HEELS_UP, { trunk: 122 }, { trunk: 127 }],
    ["thigh still", STANDING, STOOD, HEEL_UP, { thigh: 15 }, { thigh: 18 }],
    ["hips stay where they are", STANDING, STOOD, HEEL_UP, { up: -2.08 }, { up: -2.13 }],
    ["hips stay where they are", STANDING, STOOD, HEEL_UP, { up: -1.92 }, { up: -1.87 }],
    ["trunk still", STANDING, STOOD, HEEL_UP, { trunk: 68 }, { trunk: 73 }],
    ["hips open", PRESS, BENT, PUSHED, { hip: 65 }, { hip: 61 }],
    ["thighs stay up", PRESS, BENT, PUSHED, { thigh: 63 }, { thigh: 57 }],
    ["feet out in front", PRESS, BENT, PUSHED, { shin: 48 }, { shin: 42 }],
    ["trunk still", PRESS, BENT, PUSHED, { trunk: 50 }, { trunk: 55 }],
  ])("%s, of %#: counted just inside its line, another movement just outside", (rule, movement, start, end, inside, outside) => {
    const far = movement === STANDING ? ONE_LEG_STANDS : undefined;
    expect([reps(movement, drawn(start, { ...end, ...inside }), far), reps(movement, drawn(start, { ...end, ...outside }), far)]).toEqual([COUNTED, otherBy(rule)]);
  });

  it("standing up from the seat, and from the leg press, the knees and the hips opening together: never a rep, and told nothing", () => {
    const upright: Pose = { knee: 172, thigh: 4, shin: 4, hip: 172, trunk: 6, up: -1.5 };
    expect([reps(EXTENSION, drawn(SAT, upright)), reps(PRESS, drawn(BENT, upright))].map((r) => [r.filter((x) => x.verdict !== "other"), told(r)])).toEqual([[[], []], [[], []]]);
  });

  it("a lunge's back knee bending to the floor, the hips sinking with it: never a standing leg curl, and told nothing", () => {
    const down: Pose = { knee: 80, thigh: 12, shin: 88, hip: 160, trunk: 48, up: -2.3 };
    const got = reps(STANDING, drawn(STOOD, down), () => ({ knee: 95, thigh: 80, shin: 5 }));
    expect([got.filter((r) => r.verdict !== "other"), told(got)]).toEqual([[], []]);
  });
});

describe("where a rep may begin", () => {
  it("a machine set otherwise than Kd's: a seat laid further back, one more upright, a flat bench, an upright pad: each counts", () => {
    expect([
      reps(EXTENSION, drawn({ ...SAT, trunk: 42, hip: 127 }, { ...LEGS_OUT, trunk: 43, hip: 130 })),
      reps(EXTENSION, drawn({ ...SAT, knee: 108, shin: 20 }, { ...LEGS_OUT, knee: 168 })),
      reps(PRESS, drawn({ ...BENT, trunk: 8, thigh: 120, shin: 42, knee: 90 }, { ...PUSHED, trunk: 9, thigh: 92 })),
      reps(PRESS, drawn({ ...BENT, trunk: 55 }, { ...PUSHED, trunk: 56 })),
      reps(LYING, drawn({ ...FACE_DOWN, thigh: 90, hip: 176, trunk: 90 }, { ...HEELS_UP, thigh: 90, hip: 176, trunk: 90 })),
      reps(STANDING, drawn({ ...STOOD, trunk: 5, hip: 172 }, { ...HEEL_UP, trunk: 6, hip: 170 }), ONE_LEG_STANDS),
    ]).toEqual([COUNTED, COUNTED, COUNTED, COUNTED, COUNTED, COUNTED]);
  });

  it("lying on the back, standing, or the feet hanging where they should be out on the plate: nothing begins", () => {
    expect([
      reps(EXTENSION, drawn({ ...SAT, trunk: 58 }, { ...LEGS_OUT, trunk: 58 })),
      reps(EXTENSION, drawn({ ...SAT, thigh: 40 }, { ...LEGS_OUT, thigh: 50 })),
      reps(PRESS, drawn({ ...BENT, trunk: 66 }, { ...PUSHED, trunk: 66 })),
      reps(PRESS, drawn({ ...BENT, shin: 25 }, PUSHED)),
      reps(LYING, drawn({ ...FACE_DOWN, trunk: 66 }, { ...HEELS_UP, trunk: 66 })),
      reps(STANDING, drawn({ ...STOOD, thigh: 28 }, { ...HEEL_UP, thigh: 28 }), ONE_LEG_STANDS),
    ]).toEqual([[], [], [], [], [], []]);
  });
});

describe("each exercise's camera file", () => {
  it("holds every mistake its research file lists; the lying curl alone is corrected, for hips that lift off the bench", () => {
    const files = [readExercise("leg_extension", EXTENSION), readExercise("lying_leg_curl", LYING), readExercise("standing_leg_curl", STANDING), readExercise("horizontal_leg_press", PRESS)];
    expect(files.map((f) => [f.id, f.mistakes.length, f.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)])).toEqual([
      ["leg_extension", 11, ["short_range"]],
      ["lying_leg_curl", 13, ["hips_off_bench", "short_range"]],
      ["standing_leg_curl", 13, ["short_range"]],
      ["horizontal_leg_press", 13, ["short_range"]],
    ]);
    expect(files.flatMap((f) => checkedOf(f).map((m) => [f.id, m.atMost, m.view, m.at, m.against, "words" in m.coach ? m.coach.words : null]))).toEqual([["lying_leg_curl", 13, "side", "bottom", "standing", "Keep your hips down on the bench."]]);
  });
});
