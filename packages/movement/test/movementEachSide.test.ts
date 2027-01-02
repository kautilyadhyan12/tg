// A movement driven by each side (54m-i; `Movement.drive.sides` "each"): a matcher for each arm, every measure of both
// sides read on that arm alone, and their reps joined. The worst thing: two arms curling together counted twice, a curl
// lost because the other arm rests bent on the pad, or an arm the camera reads short told so while the other counted. Drawn
// on a small movement of its own, so that no curl number moves these.
import { describe, expect, it } from "vitest";
import { KP, movementSchema, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkMovement, movementOnSide, parseExercise, type MeasureName, type MeasuredBody, type Reading, type RepResult, type SteadyBody, type SteadyPoint } from "../src/index.js";

const CURL: Movement = movementSchema.parse({
  format: 1,
  name: "each-side",
  counting: "rep",
  phone: "Side on.",
  drive: { measure: "forearms lean", toward: "higher", sides: "each" },
  ready: [
    { read: { kind: "value", measures: ["forearms lean"] }, atMost: 90, from: "The hand below the elbow." },
    { read: { kind: "value", measures: ["both elbows"] }, atLeast: 125, from: "The arm nearly straight." },
  ],
  rules: [
    { name: "depth", role: "count", at: "bottom", read: { kind: "drop" }, atLeast: 80, seen: "always", short: "Curl all the way up to count.", unseen: "Keep your whole body in view.", from: "Drawn." },
    { name: "upper arm stays", role: "match", at: "rep", read: { kind: "change", measures: ["upper arms lean"] }, atMost: 40, seen: "when-seen", from: "Drawn." },
  ],
  quality: { range: { room: 0.1, from: "Drawn." }, back: null, tempo: { full: 0.6, none: 0.2, from: "Drawn." }, steady: [] },
});

const STEP = 1000 / 30;
/** How far up a curl is, 0 to 1: down until `at`, up over 0.8 s, held 0.3 s, down over 0.8 s. */
const upAt = (t: number, at: number): number => (t < at ? 0 : t < at + 800 ? (t - at) / 800 : t < at + 1100 ? 1 : t < at + 1900 ? 1 - (t - at - 1100) / 800 : 0);

interface Arms {
  /** Each forearm's lean from hanging, degrees; null where the camera does not see that arm. */
  left: number | null;
  right: number | null;
  /** Each upper arm's lean from hanging, degrees. */
  leftUpper?: number | null;
  rightUpper?: number | null;
  /** The left forearm is read in 3D alone: the picture gives nothing of it. */
  leftIn3D?: boolean;
}

interface Rep {
  verdict: string;
  reason: string | null;
}

interface Played {
  reps: Rep[];
  count: number;
  /** For each rep given, how long after it came back, ms. */
  late: number[];
  /** Each rep's checked mistakes, as the camera judged them. */
  form: string[][];
  /** Each rep whole, in the order told. */
  judged: RepResult[];
}

/** `fresh`: the frame at which a new person is in the picture; `clock`: the time each frame is given at, from the drawn
 *  time (a clock that goes back); `step`: how far apart the pictures are, ms. */
function play(shape: (t: number) => Arms, until = 7000, how: { fresh?: number; clock?: (t: number) => number; exercise?: ExerciseCamera; movement?: Movement; step?: number } = {}): Played {
  const m = new MovementMatcher(how.movement ?? CURL, MATCH_LIMITS, how.exercise ?? null);
  const reps: Rep[] = [];
  const late: number[] = [];
  const form: string[][] = [];
  const judged: RepResult[] = [];
  let count = 0;
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const step = how.step ?? STEP;
  for (let n = 0; n * step <= until; n++) {
    const drawn = Math.round(n * step * 10) / 10;
    const t = how.clock?.(drawn) ?? drawn;
    const fresh = how.fresh !== undefined && drawn === Math.round(Math.ceil(how.fresh / STEP) * STEP * 10) / 10;
    const a = shape(drawn);
    const given = new Map<string, Reading>([
      ["left forearm lean", a.leftIn3D === true ? { ...reading(a.left), flat: null, shown: null, off: null } : reading(a.left)],
      ["right forearm lean", reading(a.right)],
      // The elbow opens as the forearm hangs: 175 degrees hanging, about 60 at the top of a full curl.
      ["left elbow", reading(a.left === null ? null : 175 - 0.85 * (a.left - 5))],
      ["right elbow", reading(a.right === null ? null : 175 - 0.85 * (a.right - 5))],
      ["left upper arm lean", reading(a.leftUpper === undefined ? (a.left === null ? null : 10) : a.leftUpper)],
      ["right upper arm lean", reading(a.rightUpper === undefined ? (a.right === null ? null : 10) : a.rightUpper)],
      // Side on: the hips' line shows a tenth of itself (form.ts `turnOf`).
      ["hips apart", { flat: 0.03, world: 0.3, shown: 0.1, off: 0 }],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: 9 / 16, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh };
    const f = m.next(body, measured);
    if (f.rep !== null) {
      judged.push(f.rep);
      reps.push({ verdict: f.rep.verdict, reason: f.rep.reason });
      late.push(t - f.rep.end);
      form.push(f.rep.form.map((x) => `${x.mistake} ${x.status}`));
    }
    count = f.count;
  }
  // The set's end gives what is left, a rep a call, until none is.
  for (let last = m.finish(); last !== null; last = m.finish()) {
    if (last.rep !== null) reps.push({ verdict: last.rep.verdict, reason: last.rep.reason });
    count = last.count;
  }
  return { reps, count, late, form, judged };
}

/** What a played set gives, but how late each rep was told and its mistakes. */
const given = (p: Played): { reps: Rep[]; count: number } => ({ reps: p.reps, count: p.count });

const curl = (at: number, top = 150): ((t: number) => number) => (t) => 20 + (top - 20) * upAt(t, at);
const COUNTED: Rep = { verdict: "counted", reason: null };

describe("the worst thing: two arms together count once, and one arm alone counts", () => {
  it("both arms curl together, both seen (a curl filmed facing the phone): one curl, one count", () => {
    expect(given(play((t) => ({ left: curl(1500)(t), right: curl(1500)(t) })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("both arms curl together, the left a tenth of a second behind: still one curl", () => {
    expect(given(play((t) => ({ left: curl(1600)(t), right: curl(1500)(t) })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("three curls of both arms: three counts, never six", () => {
    const three = (t: number): number => Math.max(curl(1500)(t), curl(3600)(t), curl(5700)(t));
    expect(given(play((t) => ({ left: three(t), right: three(t) }), 9000))).toEqual({ reps: [COUNTED, COUNTED, COUNTED], count: 3 });
  });

  it("one arm curls while the other rests bent on the pad, its forearm as low as the working arm's at the bottom (Kd's Dumbbell Preacher Curl1): counted", () => {
    expect(given(play((t) => ({ left: 35, right: curl(1500)(t) })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("one arm curls while the other hangs straight: counted", () => {
    expect(given(play((t) => ({ left: 5, right: curl(1500)(t) })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("the far arm hidden all through (side on): the near arm's curl counts", () => {
    expect(given(play((t) => ({ left: curl(1500)(t), right: null })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("the arms taking turns, each starting as the other is at its top or on its way down (alternating curls, 1 to 1.4 s apart; each arm's own curl takes 1.9 s): six curls, six counts, each told as it comes back", () => {
    for (const apart of [1000, 1100, 1200, 1300, 1400]) {
      const left = (t: number): number => Math.max(curl(1500)(t), curl(1500 + 2 * apart)(t), curl(1500 + 4 * apart)(t));
      const right = (t: number): number => Math.max(curl(1500 + apart)(t), curl(1500 + 3 * apart)(t), curl(1500 + 5 * apart)(t));
      const p = play((t) => ({ left: left(t), right: right(t) }), 1500 + 5 * apart + 3000);
      expect([apart, given(p)]).toEqual([apart, { reps: Array.from({ length: 6 }, () => COUNTED), count: 6 }]);
      // Told once the moment after it came back is watched (MATCH_LIMITS.after, 0.4 s), never held while the other arm curls.
      expect([apart, p.late.every((l) => l <= MATCH_LIMITS.after + 2 * STEP)]).toEqual([apart, true]);
    }
  });

  it("the arms a little apart (up to 0.4 s, a set of both arms not quite together): one curl a pair, at every step", () => {
    for (let apart = 0; apart <= 400; apart += 50) {
      const left = (t: number): number => Math.max(curl(1500)(t), curl(3600)(t), curl(5700)(t));
      const right = (t: number): number => Math.max(curl(1500 + apart)(t), curl(3600 + apart)(t), curl(5700 + apart)(t));
      expect([apart, given(play((t) => ({ left: left(t), right: right(t) }), 9500))]).toEqual([apart, { reps: [COUNTED, COUNTED, COUNTED], count: 3 }]);
    }
  });

  it("the arms one after the other (alternating curls): each its own curl", () => {
    expect(given(play((t) => ({ left: curl(1500)(t), right: curl(3700)(t) })))).toEqual({ reps: [COUNTED, COUNTED], count: 2 });
  });
});

describe("each rep tells how far its own arm's rep before it came back (65k, `RepDrive.before`)", () => {
  /** An arm's forearm: up and down again from `at`, and between two curls as far down as `rest` says, 20 degrees straight. */
  const arm = (ats: readonly number[], rests: readonly number[]) => (t: number): number => {
    const k = ats.filter((at) => t >= at).length - 1;
    const [from, to] = [rests[k - 1] ?? 20, rests[k] ?? 20];
    const up = upAt(t, ats[k] ?? Number.POSITIVE_INFINITY);
    const out = t < (ats[k] ?? 0) + 950;
    return k < 0 ? 20 : (out ? from : to) + (150 - (out ? from : to)) * up;
  };
  const told = (p: Played) => p.judged.map((r) => [r.drive.arm, [...r.drive.before].sort((a, b) => String(a.arm).localeCompare(String(b.arm))).map((b) => [b.arm, p.judged.findIndex((x) => Math.abs(x.start - b.start) < 300 && x !== r), b.to === null ? null : Math.round(b.to)])]);

  it("both arms together: each arm's own way back, whichever arm the curl is told as; the first curl tells none", () => {
    const ats = [1500, 4000, 6500, 9000];
    const p = play((t) => ({ left: arm(ats, [20, 45, 20, 20])(t), right: arm(ats, [20, 20, 30, 20])(t) }), 12_000);
    expect(p.count).toBe(4);
    expect(told(p).map(([, before]) => before)).toEqual([[], [["left", 0, -20], ["right", 0, -20]], [["left", 1, -45], ["right", 1, -20]], [["left", 2, -20], ["right", 2, -30]]]);
  });

  it("the arms taking turns: each curl tells of its own arm's last one, never the other's", () => {
    const p = play((t) => ({ left: arm([1500, 5900, 10_300], [20, 40, 20])(t), right: arm([3700, 8100], [30, 20])(t) }), 13_500);
    expect(told(p)).toEqual([["left", []], ["right", []], ["left", [["left", 0, -20]]], ["right", [["right", 1, -30]]], ["left", [["left", 2, -40]]]]);
  });

  it("the way back goes on after the curl was judged: arms bent a while and straightened late are straightened", () => {
    const slow = (t: number): number => Math.max(20, arm([1500, 7000], [45, 20])(t) - (t > 4500 && t < 7000 ? (t - 4500) / 40 : 0));
    const p = play((t) => ({ left: t < 7000 ? slow(t) : curl(7000)(t), right: null }), 10_000);
    expect(p.late[0]).toBeLessThan(MATCH_LIMITS.after + 2 * STEP);
    expect(told(p)).toEqual([["left", []], ["left", [["left", 0, -20]]]]);
  });

  it("lost beside the furthest it was seen to come back, for longer than a break may be, the arm may have come further: nothing is said of it", () => {
    const lost = (from: number, ms: number, next = 4500) => told(play((t) => ({ left: t >= from && t < from + ms ? null : arm([1500, next], [45, 20])(t), right: null }), 7500));
    // From before it was all the way back until the next curl is about to begin.
    expect(lost(3300, 480, 3800)).toEqual([["left", []], ["left", [["left", 0, null]]]]);
    // A flicker, a loss on the way before it was back, or one once it had rested there: how far it came was seen.
    for (const [from, ms] of [[3300, 100], [2700, 400], [3700, 400]] as const) expect([from, lost(from, ms)]).toEqual([from, [["left", []], ["left", [["left", 0, -45]]]]]);
  });

  it("taken as back by the straight elbow with the forearm half way up: told as it was, but not where the picture gave no forearm and 3D alone reads it there (Kd's incline curler on the phone)", () => {
    const movement: Movement = { ...CURL, drive: { ...CURL.drive, read: "either" } };
    const rest = (in3D: boolean) => play((t) => ({ left: arm([1500, 4500], [60, 20])(t), right: null, leftIn3D: in3D && t > 2900 && t < 4400 }), 7500, { movement });
    expect([rest(false).count, rest(true).count]).toEqual([2, 2]);
    expect(told(rest(false))).toEqual([["left", []], ["left", [["left", 0, -60]]]]);
    expect(told(rest(true))).toEqual([["left", []], ["left", [["left", 0, null]]]]);
  });

  // Round one, T2: held to the plain 0.2 s (`MatchLimits.gap`) whatever the phone's pace, every way back would go untold at 4 a second.
  it.each([[8], [4]])("a phone that gives %d pictures a second: each step is no break, and the way back is told all the same", (pace) => {
    const p = play((t) => ({ left: arm([1500, 4500, 7500], [20, 45, 20])(t), right: null }), 10_500, { step: 1000 / pace });
    expect(p.count).toBe(3);
    expect(told(p)).toEqual([["left", []], ["left", [["left", 0, -20]]], ["left", [["left", 1, -45]]]]);
  });

  it("a new person, or a clock that went back, has no rep before", () => {
    const ats = [1500, 5000];
    const arms = (t: number): Arms => ({ left: arm(ats, [20, 20])(t), right: null });
    expect(told(play(arms, 8000))).toEqual([["left", []], ["left", [["left", 0, -20]]]]);
    expect(play(arms, 8000, { fresh: 4200 }).judged.map((r) => r.drive.before)).toEqual([[], []]);
    expect(play(arms, 8000, { clock: (t) => (t < 4200 ? t + 20_000 : t) }).judged.map((r) => r.drive.before)).toEqual([[], []]);
  });
});

describe("two arms' reps joined in one keep the other arm's own rep, for the score (65k, round one, H1)", () => {
  const kept = (p: Played) => p.judged.map((r) => [r.drive.arm, Math.round(r.readings.depth ?? 0), r.drive.other === null ? null : [r.drive.other.drive.arm, r.drive.other.verdict, Math.round(r.drive.other.readings.depth ?? 0)]]);

  it("told as the arm that went further, the other's beside it, whichever that is", () => {
    const left = (t: number): number => Math.max(curl(1500)(t), curl(4500, 140)(t));
    const right = (t: number): number => Math.max(curl(1500, 140)(t), curl(4500)(t));
    expect(kept(play((t) => ({ left: left(t), right: right(t) }), 7500))).toEqual([["left", 130, ["right", "counted", 120]], ["right", 130, ["left", "counted", 120]]]);
  });

  it("an arm that fell short beside one that counted is kept as short; one arm alone, or arms taking turns, have no other", () => {
    expect(kept(play((t) => ({ left: curl(1500, 85)(t), right: curl(1500)(t) })))).toEqual([["right", 130, ["left", "short", 65]]]);
    expect(kept(play((t) => ({ left: null, right: curl(1500)(t) })))).toEqual([["right", 130, null]]);
    expect(kept(play((t) => ({ left: curl(1500)(t), right: curl(3700)(t) })))).toEqual([["left", 130, null], ["right", 130, null]]);
  });
});

describe("two reps at the same time are one, judged as the side judged furthest along", () => {
  it("the near arm curls while the far arm, hidden behind the body, wobbles 30 degrees in its few readings: one curl, counted", () => {
    const wobble = (t: number): number | null => (t > 1700 && t < 2900 ? 20 + 30 * upAt(t, 1700) : t < 1700 ? 20 : null);
    expect(given(play((t) => ({ left: curl(1500)(t), right: wobble(t) })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("one arm read short of the line (65 degrees) while the other curls all the way: counted, and nothing is said", () => {
    expect(given(play((t) => ({ left: curl(1500, 85)(t), right: curl(1500)(t) })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("one arm full, the other read short and judged after it, 0.2 s behind or ahead: counted, and nothing is said", () => {
    expect(given(play((t) => ({ left: curl(1700, 85)(t), right: curl(1500)(t) })))).toEqual({ reps: [COUNTED], count: 1 });
    expect(given(play((t) => ({ left: curl(1500)(t), right: curl(1700, 85)(t) })))).toEqual({ reps: [COUNTED], count: 1 });
    expect(given(play((t) => ({ left: curl(1300, 85)(t), right: curl(1500)(t) })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("both arms short: told once, never twice", () => {
    expect(given(play((t) => ({ left: curl(1500, 90)(t), right: curl(1500, 90)(t) })))).toEqual({ reps: [{ verdict: "short", reason: "Curl all the way up to count." }], count: 0 });
  });

  it("each arm reads its own upper arm: the resting arm's upper arm lifting does not make the working arm's curl another movement", () => {
    expect(given(play((t) => ({ left: 35, leftUpper: 10 + 60 * upAt(t, 1500), right: curl(1500)(t), rightUpper: 10 })))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("the working arm's own upper arm swinging up 60 degrees: another movement, no word", () => {
    expect(given(play((t) => ({ left: null, right: curl(1500)(t), rightUpper: 10 + 60 * upAt(t, 1500) })))).toEqual({ reps: [{ verdict: "other", reason: null }], count: 0 });
  });
});

// 54t-iii, round one, H1: Kd's Barbell Squat Snatch1 with the phone 18 to 26 degrees further round. One arm's reading went out and back for a
// picture as the lift began, and the other arm's rep was joined with that stray, the first it lay together with, not with the rep the
// two arms did: its own arm's rep then counted alone, and one snatch counted as two.
describe("a stray of a picture or two on one arm never parts the two arms' one rep in two", () => {
  /** Both arms curl once, the left `lag` ms behind; `at`, the left forearm is thrown up and back for `wide` ms. */
  const thrown = (lag: number, at: number, wide: number) => (t: number): Arms => ({ left: t >= at && t < at + wide ? 95 : curl(1500 + lag, 150)(t), right: curl(1500)(t) });
  const lows = (lag: number): number[] => Array.from({ length: 110 }, (_, k) => 1000 + k * STEP).filter((at) => curl(1500 + lag)(at) < 25 && curl(1500 + lag)(at + 100) < 45);

  it.each([-300, -200, -100, 0, 100, 200, 300, 400])("the left arm %i ms behind the right, thrown at every picture before and after its own curl: one count", (lag) => {
    const wrong = [34, 67, 100].flatMap((wide) => lows(lag).flatMap((at) => { const n = play(thrown(lag, at, wide)).count; return n === 1 ? [] : [`${String(Math.round(at))} for ${String(wide)}: ${String(n)}`]; }));
    expect(lows(lag).length).toBeGreaterThan(30);
    expect(wrong).toEqual([]);
  });

  // As on his snatch: the right arm goes first and comes back last, or at the same moment, the left's own rep inside it, the stray before it.
  it.each([-400, -200, -67, -34, 0, 34, 67, 200])("the left arm's rep inside the right's, back %i ms after it, the stray as the lift begins: one count", (back) => {
    const ramp = (t: number, from: number, to: number): number => Math.max(0, Math.min(1, (t - from) / (to - from)));
    const right = (t: number): number => 20 + 130 * ramp(t, 1500, 1900) * (1 - ramp(t, 3500, 4100));
    const left = (t: number): number => 20 + 130 * ramp(t, 2050, 2450) * (1 - ramp(t, 3500 + back, 4100 + back));
    const strays = Array.from({ length: 16 }, (_, k) => 1500 + k * STEP).filter((at) => at < 2000);
    const wrong = [34, 67].flatMap((wide) => strays.flatMap((at) => { const n = play((t) => ({ left: t >= at && t < at + wide ? 95 : left(t), right: right(t) }), 8000).count; return n === 1 ? [] : [`${String(Math.round(at))} for ${String(wide)}: ${String(n)}`]; }));
    expect(wrong).toEqual([]);
  });

  it("the same for arms taking turns: each curl its own count, the stray none", () => {
    const wrong = lows(0).filter((at) => at > 1500).flatMap((at) => { const n = play((t) => ({ ...thrown(0, at, 67)(t), right: curl(3700)(t) }), 8000).count; return n === 2 ? [] : [`${String(Math.round(at))}: ${String(n)}`]; });
    expect(wrong).toEqual([]);
  });
});

describe("a new stream, and the set's end", () => {
  it("a new person in the picture while one arm's curl is held for the other's: nothing of the person before is told, and the count starts again", () => {
    const both = (t: number): number => Math.max(curl(1500)(t), curl(5000)(t));
    const late = (t: number): number => Math.max(curl(1700)(t), curl(5000)(t));
    expect(given(play((t) => ({ left: both(t), right: late(t) }), 8000, { fresh: 3700 }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("a clock that goes back is a new stream too", () => {
    const both = (t: number): number => Math.max(curl(1500)(t), curl(5000)(t));
    const late = (t: number): number => Math.max(curl(1700)(t), curl(5000)(t));
    expect(given(play((t) => ({ left: both(t), right: late(t) }), 8000, { clock: (t) => (t < 3700 ? t : t - 3000) }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("the set ending at any frame: every rep counted is given, and the count is what was given", () => {
    // The right arm's quick rep, begun before the left's curl came back and back before it is judged: the left's is held for it,
    // and when it is judged apart, both are told in one frame, one a frame. A set ending on that frame gives both.
    const quick = (at: number) => (t: number): number => (t < at ? 20 : t < at + 200 ? 20 + 130 * ((t - at) / 200) : t < at + 300 ? 150 : t < at + 600 ? 150 - 130 * ((t - at - 300) / 300) : 20);
    for (let until = 3000; until <= 5000; until += STEP) {
      const p = play((t) => ({ left: curl(1500)(t), right: quick(2900)(t) }), until);
      expect([Math.round(until), p.count]).toEqual([Math.round(until), p.reps.filter((r) => r.verdict === "counted").length]);
    }
    expect(given(play((t) => ({ left: curl(1500)(t), right: quick(2900)(t) }), 5000))).toEqual({ reps: [COUNTED, COUNTED], count: 2 });
    // And twenty sets of two curls an arm, each curl's speed, pause and start drawn at random (a fixed seed), ended at every
    // frame. Since round one a set's end gives what is left a rep a call; measured, no drawn set leaves two reps at its end.
    const shapeOf = (at: number, up: number, hold: number, down: number) => (t: number): number =>
      t < at ? 20 : t < at + up ? 20 + 130 * ((t - at) / up) : t < at + up + hold ? 150 : t < at + up + hold + down ? 150 - 130 * ((t - at - up - hold) / down) : 20;
    let seed = 7;
    const random = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const arm = (): ((t: number) => number) => {
      const curls: ((t: number) => number)[] = [];
      let at = 1200 + random() * 600;
      for (let k = 0; k < 2; k++) {
        const up = 200 + random() * 700;
        const hold = random() * 300;
        const down = 250 + random() * 700;
        curls.push(shapeOf(at, up, hold, down));
        at += up + hold + down + 300 + random() * 400;
      }
      return (t) => Math.max(...curls.map((c) => c(t)));
    };
    for (let set = 0; set < 20; set++) {
      const left = arm();
      const right = arm();
      for (let until = 2500; until <= 6500; until += 2 * STEP) {
        const p = play((t) => ({ left: left(t), right: right(t) }), until);
        expect([set, Math.round(until), p.count]).toEqual([set, Math.round(until), p.reps.filter((r) => r.verdict === "counted").length]);
      }
    }
  });

  it("the set ending while one arm's curl is held for the other's, not yet back: the held curl is counted", () => {
    expect(given(play((t) => ({ left: curl(1500)(t), right: curl(1700)(t) }), 3650))).toEqual({ reps: [COUNTED], count: 1 });
  });
});

describe("a checked mistake of both sides is read on each arm (the curls' elbows, 54m-i-b)", () => {
  const EXERCISE = parseExercise(
    {
      format: 1,
      id: "each_side_curl",
      version: 1,
      movement: "each-side",
      research: "Drawn.",
      mistakes: [
        {
          id: "upper_arm_up",
          name: "Upper arm raised",
          source: "Drawn.",
          camera: "checked",
          read: { kind: "value", measures: ["upper arms lean"] },
          at: "bottom",
          view: "side",
          against: "nothing",
          atMost: 30,
          coach: { words: "Keep your upper arms still." },
          from: "Drawn.",
        },
      ],
    },
    CURL,
  );

  it("the working arm's upper arm at 35 degrees at the top: made; the resting arm's upper arm raised, the working arm's still: fine", () => {
    const raised = (t: number): number => 10 + 25 * upAt(t, 1500);
    expect(play((t) => ({ left: null, right: curl(1500)(t), rightUpper: raised(t) }), 7000, { exercise: EXERCISE }).form).toEqual([["upper_arm_up made"]]);
    expect(play((t) => ({ left: 35, leftUpper: raised(t), right: curl(1500)(t), rightUpper: 10 }), 7000, { exercise: EXERCISE }).form).toEqual([["upper_arm_up fine"]]);
  });
});

describe("each side reads its own measures", () => {
  it("every measure of both sides is read on that side, any other as it is", () => {
    const left = movementOnSide(CURL, "left");
    expect([left.drive, left.ready[0]?.read, left.rules[1]?.read]).toEqual([
      { measure: "left forearm lean", toward: "higher" },
      { kind: "value", measures: ["left forearm lean"] },
      { kind: "change", measures: ["left upper arm lean"] },
    ]);
    expect(movementOnSide({ ...CURL, rules: [...CURL.rules, { name: "trunk", role: "match", at: "rep", read: { kind: "change", measures: ["trunk lean"] }, atMost: 30, seen: "when-seen", from: "Drawn." }] }, "right").rules[2]?.read).toEqual({
      kind: "change",
      measures: ["trunk lean"],
    });
  });

  it("a short rep about half inside the other arm's is a curl of its own, and part of the one row only where the movement says its hidden arm may be misread (54o-i)", () => {
    const quick = (at: number) => (t: number): number => (t < at ? 20 : t < at + 200 ? 20 + 130 * ((t - at) / 200) : t < at + 300 ? 150 : t < at + 600 ? 150 - 130 * ((t - at - 300) / 300) : 20);
    const told = movementSchema.parse({ ...CURL, drive: { ...CURL.drive, hiddenArm: "may be misread" } });
    const count = (movement: Movement): number => play((t) => ({ left: curl(1500)(t), right: quick(2900)(t) }), 5000, { movement }).count;
    expect([count(CURL), count(told)]).toEqual([2, 1]);
    const { measure, toward } = CURL.drive;
    expect(movementSchema.safeParse({ ...CURL, drive: { measure, toward, hiddenArm: "may be misread" } }).error?.issues.map((i) => i.message)).toEqual(["a hidden arm may be misread only where each side is read by itself"]);
  });

  it("a drive read on each side must be a measure of both sides, and is never also counted one side at a time", () => {
    expect(() => {
      checkMovement({ ...CURL, drive: { ...CURL.drive, measure: "left forearm lean" } });
    }).toThrow(/not a measure of both sides/);
    expect(() => {
      checkMovement({ ...CURL, counting: "one side at a time", side: { measure: "forearms, left against right", working: "more", from: "Drawn." } });
    }).toThrow(/not also counted one side at a time/);
  });
});
