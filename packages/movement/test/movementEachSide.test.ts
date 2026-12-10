// A movement driven by each side (54m-i; `Movement.drive.sides` "each"): a matcher for each arm, every measure of both
// sides read on that arm alone, and their reps joined. The worst thing: two arms curling together counted twice, a curl
// lost because the other arm rests bent on the pad, or an arm the camera reads short told so while the other counted. Drawn
// on a small movement of its own, so that no curl number moves these.
import { describe, expect, it } from "vitest";
import { KP, movementSchema, type Movement } from "@app/shared";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkMovement, movementOnSide, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";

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
}

interface Rep {
  verdict: string;
  reason: string | null;
}

function play(shape: (t: number) => Arms, until = 7000): { reps: Rep[]; count: number } {
  const m = new MovementMatcher(CURL, MATCH_LIMITS);
  const reps: Rep[] = [];
  let count = 0;
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const a = shape(t);
    const given = new Map<string, Reading>([
      ["left forearm lean", reading(a.left)],
      ["right forearm lean", reading(a.right)],
      // The elbow opens as the forearm hangs: 175 degrees hanging, about 60 at the top of a full curl.
      ["left elbow", reading(a.left === null ? null : 175 - 0.85 * (a.left - 5))],
      ["right elbow", reading(a.right === null ? null : 175 - 0.85 * (a.right - 5))],
      ["left upper arm lean", reading(a.leftUpper === undefined ? (a.left === null ? null : 10) : a.leftUpper)],
      ["right upper arm lean", reading(a.rightUpper === undefined ? (a.right === null ? null : 10) : a.rightUpper)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: 9 / 16, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    const f = m.next(body, measured);
    if (f.rep !== null) reps.push({ verdict: f.rep.verdict, reason: f.rep.reason });
    count = f.count;
  }
  const last = m.finish();
  if (last?.rep) reps.push({ verdict: last.rep.verdict, reason: last.rep.reason });
  return { reps, count: last?.count ?? count };
}

const curl = (at: number, top = 150): ((t: number) => number) => (t) => 20 + (top - 20) * upAt(t, at);
const COUNTED: Rep = { verdict: "counted", reason: null };

describe("the worst thing: two arms together count once, and one arm alone counts", () => {
  it("both arms curl together, both seen (a curl filmed facing the phone): one curl, one count", () => {
    expect(play((t) => ({ left: curl(1500)(t), right: curl(1500)(t) }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("both arms curl together, the left a tenth of a second behind: still one curl", () => {
    expect(play((t) => ({ left: curl(1600)(t), right: curl(1500)(t) }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("three curls of both arms: three counts, never six", () => {
    const three = (t: number): number => Math.max(curl(1500)(t), curl(3600)(t), curl(5700)(t));
    expect(play((t) => ({ left: three(t), right: three(t) }), 9000)).toEqual({ reps: [COUNTED, COUNTED, COUNTED], count: 3 });
  });

  it("one arm curls while the other rests bent on the pad, its forearm as low as the working arm's at the bottom (Kd's Dumbbell Preacher Curl1): counted", () => {
    expect(play((t) => ({ left: 35, right: curl(1500)(t) }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("one arm curls while the other hangs straight: counted", () => {
    expect(play((t) => ({ left: 5, right: curl(1500)(t) }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("the far arm hidden all through (side on): the near arm's curl counts", () => {
    expect(play((t) => ({ left: curl(1500)(t), right: null }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("the arms one after the other (alternating curls): each its own curl", () => {
    expect(play((t) => ({ left: curl(1500)(t), right: curl(3700)(t) }))).toEqual({ reps: [COUNTED, COUNTED], count: 2 });
  });
});

describe("two reps at the same time are one, judged as the side judged furthest along", () => {
  it("the near arm curls while the far arm, hidden behind the body, wobbles 30 degrees in its few readings: one curl, counted", () => {
    const wobble = (t: number): number | null => (t > 1700 && t < 2900 ? 20 + 30 * upAt(t, 1700) : t < 1700 ? 20 : null);
    expect(play((t) => ({ left: curl(1500)(t), right: wobble(t) }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("one arm read short of the line (65 degrees) while the other curls all the way: counted, and nothing is said", () => {
    expect(play((t) => ({ left: curl(1500, 85)(t), right: curl(1500)(t) }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("both arms short: told once, never twice", () => {
    expect(play((t) => ({ left: curl(1500, 90)(t), right: curl(1500, 90)(t) }))).toEqual({ reps: [{ verdict: "short", reason: "Curl all the way up to count." }], count: 0 });
  });

  it("each arm reads its own upper arm: the resting arm's upper arm lifting does not make the working arm's curl another movement", () => {
    expect(play((t) => ({ left: 35, leftUpper: 10 + 60 * upAt(t, 1500), right: curl(1500)(t), rightUpper: 10 }))).toEqual({ reps: [COUNTED], count: 1 });
  });

  it("the working arm's own upper arm swinging up 60 degrees: another movement, no word", () => {
    expect(play((t) => ({ left: null, right: curl(1500)(t), rightUpper: 10 + 60 * upAt(t, 1500) }))).toEqual({ reps: [{ verdict: "other", reason: null }], count: 0 });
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

  it("a drive read on each side must be a measure of both sides, and is never also counted one side at a time", () => {
    expect(() => {
      checkMovement({ ...CURL, drive: { ...CURL.drive, measure: "left forearm lean" } });
    }).toThrow(/not a measure of both sides/);
    expect(() => {
      checkMovement({ ...CURL, counting: "one side at a time", side: { measure: "forearms, left against right", working: "more", from: "Drawn." } });
    }).toThrow(/not also counted one side at a time/);
  });
});
