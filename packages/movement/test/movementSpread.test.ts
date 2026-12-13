// The squat jack's own reading (ROADMAP 54b): how much wider the feet stand at the bottom of a rep than at their narrowest
// since the rep before began ("spread", matcher.ts `spreadOf`). A table over every class of case, as CLAUDE.md §4 asks of a
// rule that thresholds: a jack made by hand at 30 pictures a second, which counts, then the same jack with one thing changed.
// The worst thing: a squat counted as a jack, or a jack as a squat; and a word to anybody, since a dip that is not a squat
// jack is another movement, never told anything.
import { describe, expect, it } from "vitest";
import { KP, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MatchFrame, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { readMovement } from "../scripts/movementCheck.js";

const JACK = readMovement("squat-jack");
const SQUAT = readMovement("squat");
const lineOf = (movement: Movement, name: string): number => {
  const r = movement.rules.find((x) => x.name === name);
  const b = r?.atLeast ?? r?.atMost;
  if (b === undefined) throw new Error(`no rule ${name}`);
  return b;
};
const WIDE = lineOf(JACK, "feet go wide");
const EACH = lineOf(JACK, "both feet jump out");

/** How far down a rep is at time t (ms) from its start `at`, 0 standing to 1 at the bottom: down 0.4 s, a moment at the
 *  bottom, up 0.4 s. A squat jack's dip is quick (Kd's two men's, about 1.3 s from one to the next). */
function depthAt(t: number, at: number): number {
  const [down, bottom, up, back] = [at, at + 400, at + 500, at + 900];
  if (t <= down || t >= back) return 0;
  if (t < bottom) return (t - down) / (bottom - down);
  if (t <= up) return 1;
  return (back - t) / (back - up);
}

interface Body {
  hips: number;
  knee: number;
  /** How much wider than together the feet stand, body sizes: each foot moved out by half of it. */
  wide: number;
  /** How much of the hips' line the picture shows (form.ts `turnOf`): 1 facing the phone, 0.3 side on. */
  turn: number;
  /** One foot's points hidden. */
  leftFootHidden: boolean;
  /** Each foot's own move out to its side, left and right, body sizes, in place of half `wide` each; null for a jack's. */
  steps: readonly [number, number] | null;
}
/** `t` the time, `p` how far down the rep is, `n` which rep (0 the first). */
type Change = (t: number, p: number, b: Body, n: number) => void;

const ASPECT = 9 / 16;
const SIZE = 0.5;
const LEFT: readonly number[] = [KP.left_heel, KP.left_foot_index];
const RIGHT: readonly number[] = [KP.right_heel, KP.right_foot_index];

/** A jack made by hand: standing 1.5 s, then `reps` jacks each `gap` ms after the one before, standing after; `wide` its
 *  feet at the bottom, out with the hips going down and in with them coming up. Each judged rep's verdict, rule and reason. */
function run(movement: Movement, change?: Change, opts: { reps?: number; gap?: number; wide?: number; frames?: MatchFrame[] } = {}) {
  const reps = opts.reps ?? 1;
  const gap = opts.gap ?? 1300;
  const wide = opts.wide ?? 0.25;
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: (readonly [string, string | null, string | null])[] = [];
  const end = 1500 + (reps - 1) * gap + 2000;
  for (let k = 0; k * (1000 / 30) <= end; k++) {
    const t = Math.round((k * 1000 * 10) / 30) / 10;
    const n = Math.max(0, Math.min(reps - 1, Math.floor((t - 1500) / gap)));
    const p = depthAt(t, 1500 + n * gap);
    const b: Body = { hips: 1.15 - 0.45 * p, knee: 175 - 85 * p, wide: wide * p, turn: 1, leftFootHidden: false, steps: null };
    change?.(t, p, b, n);
    const value = new Map<string, number>([
      ["hips height", b.hips],
      ["left knee", b.knee],
      ["right knee", b.knee],
      ["left hip", b.knee - 7],
      ["right hip", b.knee - 7],
      ["trunk lean", 3 + 30 * p],
      ["left ankle height", 0.2],
      ["right ankle height", 0.2],
      ["feet apart", 0.6],
      ["hips, left against right", 3],
    ]);
    const readings = new Map<MeasureName, Reading>(
      MEASURE_LIST.map(({ name }) => {
        if (name === "hips apart") return [name, { flat: 0.4 * b.turn, world: 0.4, shown: b.turn, off: 0 }];
        const v = value.get(name) ?? null;
        return [name, { flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 }];
      }),
    );
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      const left = LEFT.includes(i);
      if (!left && !RIGHT.includes(i)) return { x: 0.5, y: 0.5, world: [0, 0, 0], raw: { x: 0.5, y: 0.5 } };
      if (left && b.leftFootHidden) return null;
      // Picture heights across: each foot 5 cm from the middle together, out by half the width, its toes 3 cm further.
      const own = b.steps === null ? b.wide / 2 : left ? b.steps[0] : b.steps[1];
      const out = (0.05 + own * SIZE) * (left ? 1 : -1);
      const toe = i === KP.left_foot_index || i === KP.right_foot_index ? 0.03 : 0;
      const x = (0.5 + out + toe) / ASPECT;
      return { x, y: 0.9, world: [0, 0, 0], raw: { x, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: SIZE, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    const f = m.next(body, measured);
    opts.frames?.push(f);
    if (f.rep !== null) out.push([f.rep.verdict, f.rep.rule, f.rep.reason]);
  }
  const last = m.finish();
  if (last?.rep) out.push([last.rep.verdict, last.rep.rule, last.rep.reason]);
  return out;
}

const COUNTED = ["counted", null, null] as const;
const NOT_A_JACK = ["other", "feet go wide", null] as const;
/** The two feet's width past the line, but one foot did not move out far enough: not a jack either, no word. */
const ONE_FOOT = ["other", "both feet jump out", null] as const;

describe("the squat jack counts only a dip whose feet go wide, and says nothing to any other", () => {
  const cases: readonly (readonly [string, Change | undefined, { reps?: number; gap?: number; wide?: number }, readonly (readonly [string, string | null, string | null])[]])[] = [
    ["a jack made by hand, its feet out wide at the bottom: counted", undefined, {}, [COUNTED]],
    ["the feet out just past the line: counted", undefined, { wide: WIDE + 0.02 }, [COUNTED]],
    ["the same dip, the feet staying together (a squat): not a jack, no word", undefined, { wide: 0 }, [NOT_A_JACK]],
    ["the feet out, but short of the line: not a jack, no word", undefined, { wide: WIDE - 0.03 }, [NOT_A_JACK]],
    // Side on the feet's width points at the phone and cannot be read: the person is never read standing, and the camera
    // screen tells them to turn to face the phone before the set (`MatchFrame.sideOn`, below).
    ["side on all through: never read standing, so no rep, no count and no word", (_t, _p, b) => (b.turn = 0.4), {}, []],
    ["turned side on at the bottom alone: no count and no word", (_t, p, b) => (b.turn = p > 0.9 ? 0.5 : 1), {}, [NOT_A_JACK]],
    // One picture at the bottom turned past side on decides nothing: the rep's middle turn there does (a side-on lunge's
    // forward step, read across the picture, looks like the feet going wide).
    ["side on at the bottom, one picture there half turned: no count and no word", (t, p, b) => (b.turn = p > 0.9 ? (t > 1950 && t < 1980 ? 0.7 : 0.5) : 1), {}, [NOT_A_JACK]],
    ["one foot hidden at the bottom: no count and no word", (_t, p, b) => (b.leftFootHidden = p > 0.9), {}, [NOT_A_JACK]],
    // Turned a little while standing, as Kd's second man stands (0.56 of the hips' line), the narrowest is still read.
    ["standing half turned, facing the phone at the bottom: counted", (_t, p, b) => (b.turn = p < 0.3 ? 0.55 : 1), {}, [COUNTED]],
    // A sumo squat: the feet stepped wide, a still stand, then the dip. The still stand is where its rep is measured from.
    [
      "the feet stepped wide, a still stand, then a squat (a sumo squat): not a jack, no word",
      (t, _p, b) => (b.wide = t > 300 ? 0.3 : 0),
      {},
      [NOT_A_JACK],
    ],
    // Kd's men never stand still between jacks: each jack's narrowest is the feet together between it and the one before.
    ["three jacks 1.3 s apart, never still between: three counted", undefined, { reps: 3 }, [COUNTED, COUNTED, COUNTED]],
    // A small bob between two jacks starts no rep and keeps the feet together it saw.
    [
      "two jacks, a small bob between them: two counted",
      (t, _p, b) => (b.hips -= t > 2600 && t < 2800 ? 0.05 * Math.sin(((t - 2600) / 200) * Math.PI) : 0),
      { reps: 2, gap: 1500 },
      [COUNTED, COUNTED],
    ],
    // The feet left out from the first jack's bottom on: the second dip is wide, but no wider than they have stood since the
    // first was at its lowest, though they stood together as the first began.
    ["two jacks, the feet left out wide between them: the second is not a jack", (t, p, b) => (b.wide = t > 1900 ? 0.25 : 0.25 * p), { reps: 2 }, [COUNTED, NOT_A_JACK]],
    // The same back to back, never still between, where the still stand cannot tell: the rep before's lowest point does.
    ["three jacks back to back, 0.9 s apart: three counted", undefined, { reps: 3, gap: 900 }, [COUNTED, COUNTED, COUNTED]],
    ["two dips back to back, the feet left out wide from the first one's bottom: the second is not a jack", (t, p, b) => (b.wide = t > 1900 ? 0.25 : 0.25 * p), { reps: 2, gap: 900 }, [COUNTED, NOT_A_JACK]],
    // One foot steps out to the side as the person squats (a side-step squat, the review of 54b's H1): the two feet's width
    // goes past its line, but in a squat jack both feet jump out, and here the other foot stays where it stood.
    ["the left foot alone steps out with the dip and back on the way up: not a jack, no word", (_t, p, b) => (b.steps = [0.3 * p, 0]), { reps: 3 }, [ONE_FOOT, ONE_FOOT, ONE_FOOT]],
    ["side-step squats, one foot out each rep in turn: not a jack, no word", (_t, p, b, n) => (b.steps = n % 2 === 0 ? [0.3 * p, 0] : [0, 0.3 * p]), { reps: 4 }, [ONE_FOOT, ONE_FOOT, ONE_FOOT, ONE_FOOT]],
    [
      "the left foot steps out in the 300 ms before each dip and back after it: not a jack, no word",
      (t, _p, b, n) => {
        const at = 1500 + n * 1300;
        b.steps = t > at - 300 && t < at + 950 ? [0.3, 0] : [0, 0];
      },
      { reps: 3 },
      // The first: the person stood still with the foot already out, and a still stand is where a rep is measured from (as
      // the sumo squat's), so its feet did not go wide at all. Never still between the next ones, one foot did not move.
      [NOT_A_JACK, ONE_FOOT, ONE_FOOT],
    ],
    ["the left foot steps out, the right foot sliding a little with it, short of the line: not a jack, no word", (_t, p, b) => (b.steps = [0.3 * p, (EACH - 0.02) * p]), {}, [ONE_FOOT]],
    ["both feet out with the dip, each just past its own line: counted", (_t, p, b) => (b.steps = [(EACH + 0.02) * p, (EACH + 0.02) * p]), {}, [COUNTED]],
    ["a lopsided jack, one foot out twice as far as the other, the other past its line: counted", (_t, p, b) => (b.steps = [0.2 * p, 0.1 * p]), { reps: 3 }, [COUNTED, COUNTED, COUNTED]],
    // Both feet out by 0.15 each: a jack, as the review measured it.
    ["both feet out 0.15 each with the dip (a jack), three reps: three counted", (_t, p, b) => (b.steps = [0.15 * p, 0.15 * p]), { reps: 3 }, [COUNTED, COUNTED, COUNTED]],
  ];

  it.each(cases)("%s", (_name, change, opts, verdicts) => {
    expect(run(JACK, change, opts)).toEqual(verdicts);
  });
});

// The review of 54b, H2: the squat jack is counted only facing the phone. A person standing side on is never read standing,
// and every frame of their start position says so (`sideOn`), so that the camera screen tells them to turn before the set;
// a movement read side on as well (the squat) never hears it.
describe("a movement counted only facing the phone waits for the person to face it", () => {
  const framesOf = (movement: Movement, turn: number): MatchFrame[] => {
    const frames: MatchFrame[] = [];
    run(movement, (_t, _p, b) => (b.turn = turn), { frames });
    return frames;
  };
  it.each([
    ["the squat jack, standing side on: never read standing, side on in every frame of its start position", JACK, 0.4, true],
    ["the squat jack, standing turned to 60 degrees from the phone (0.5): never read standing, side on", JACK, 0.5, true],
    ["the squat jack, standing half turned (0.55): read standing, not side on (until a jack is refused for it, below)", JACK, 0.55, false],
    ["the squat jack, facing the phone: read standing, never side on", JACK, 1, false],
    ["the squat, standing side on: read standing, never side on (it is counted side on)", SQUAT, 0.4, false],
  ] as const)("%s", (_name, movement, turn, sideOn) => {
    const frames = framesOf(movement, turn);
    const standing = frames.filter((f) => f.t < 1500);
    // Read standing (and a rep begun) only where the person is not side on to it.
    expect(frames.some((f) => f.state === "ready")).toBe(!sideOn);
    expect(frames.some((f) => f.state === "rep")).toBe(!sideOn);
    // Side on: every standing frame says so, and never asks them to hold still (`poised`) as well.
    expect(standing.every((f) => f.sideOn)).toBe(sideOn);
    const judged = frames.findIndex((f) => f.rep !== null);
    expect((judged === -1 ? frames : frames.slice(0, judged + 1)).some((f) => f.sideOn)).toBe(sideOn);
    expect(frames.some((f) => f.sideOn && f.poised)).toBe(false);
  });

  // Its re-check, Low 1: read standing a little turned (past 0.5 of the hips' line) but never past side on (0.57) at the
  // bottom, every jack is another movement; once one is, the person is told to face the phone between reps, until they
  // face it past side on or a rep counts. A man half turned who opens to the phone at the bottom, as Kd's second, never is.
  it.each([
    ["standing at 0.52 and 0.52 at the bottom: each jack another movement, told to face the phone after the first", 0.52, 0.52, [NOT_A_JACK, NOT_A_JACK, NOT_A_JACK], true],
    ["standing at 0.55 and 0.55 at the bottom: the same", 0.55, 0.55, [NOT_A_JACK, NOT_A_JACK, NOT_A_JACK], true],
    ["standing at 0.56 and opening to 0.70 at the bottom (Kd's second man): counted, never told", 0.56, 0.7, [COUNTED, COUNTED, COUNTED], false],
  ] as const)("%s", (_name, standing, bottom, verdicts, told) => {
    const frames: MatchFrame[] = [];
    expect(run(JACK, (_t, p, b) => (b.turn = standing + (bottom - standing) * p), { reps: 3, frames })).toEqual(verdicts);
    const first = frames.findIndex((f) => f.rep !== null);
    // Never before a rep was judged, never inside a rep; between reps after the first, while they stand turned so.
    expect(frames.slice(0, first + 1).some((f) => f.sideOn)).toBe(false);
    expect(frames.some((f) => f.sideOn && f.state === "rep")).toBe(false);
    expect(frames.slice(first + 1).some((f) => f.sideOn)).toBe(told);
  });

  it("told as they stand after a jack refused at a side-on bottom; not once they face the phone; the next jack counted, and not told after it", () => {
    const frames: MatchFrame[] = [];
    // A jack every 2.5 s: the first half turned all through, standing so until 3.5 s, then facing the phone.
    const verdicts = run(JACK, (t, _p, b) => (b.turn = t < 3500 ? 0.52 : 1), { reps: 3, gap: 2500, frames });
    expect(verdicts).toEqual([NOT_A_JACK, COUNTED, COUNTED]);
    const firstJudged = frames.find((f) => f.rep !== null)?.t ?? Infinity;
    const told = frames.filter((f) => f.sideOn).map((f) => f.t);
    // Every frame they stand half turned after it, and none other.
    expect(told.length).toBeGreaterThan(0);
    expect(told.every((t) => t > firstJudged && t < 3500)).toBe(true);
    expect(frames.filter((f) => f.t > firstJudged && f.t < 3500).every((f) => f.sideOn)).toBe(true);
  });
});

describe("the squat and the squat jump never count a squat jack: their feet stay in line", () => {
  const SQUAT_LINE = lineOf(SQUAT, "feet stay in line");

  it("the squat's line is the squat jack's own, so every dip is one or the other and never both", () => {
    expect(SQUAT_LINE).toBe(WIDE);
    expect(lineOf(readMovement("squat-jump"), "feet stay in line")).toBe(WIDE);
  });

  it.each([
    ["a squat facing the phone, its feet still: counted", 0, [COUNTED]],
    ["a squat facing the phone, its feet out just short of the line: counted", SQUAT_LINE - 0.03, [COUNTED]],
    // Each foot out by half of it: since 54w past what "feet stay in place" lets a foot move (0.06), which refuses it first.
    ["the feet out just past the line, each foot past its place too: another movement, no word", SQUAT_LINE + 0.005, [["other", "feet stay in place", null]]],
    // Further out, each foot moves past its place first: no count and no word all the same.
    ["a squat jack's feet out wide: another movement, no word", 0.25, [["other", "feet stay in place", null]]],
  ] as const)("%s", (_name, wide, verdicts) => {
    // The squat's dip is slower and deeper: its knees bent to 90 and its hips 0.45 down meet every one of its rules.
    expect(run(SQUAT, undefined, { wide })).toEqual(verdicts);
  });
});
