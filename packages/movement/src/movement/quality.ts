// How good each counted rep of a set was, 0 to 100 (spec Part 2 §13.10.3; ROADMAP 65i-a), for every movement counted by reps.
//
// A rep has already passed its movement's own lines, or it would not have counted. What is asked here is whether every rep held
// the form of the person's own best reps of the SAME set, never of a stranger or of one fixed mark: the same press read 49 and
// 95 degrees of range from two phone places, and proper people's reps span a fivefold range of time. Four parts, and a rep's
// score is its lowest:
//   - range: did it go as far as the person's best reps of the set, its first ones above all;
//   - tempo: was it rushed against the set's own pace, its first reps' above all (a slow rep never loses anything);
//   - stability: did what stays still stay as still as in the first reps; no part of it where the camera reads nothing of the
//     movement that stays still steadily enough to compare;
//   - technique: of the mistakes the camera checks and could see in the rep, the share that were fine; no part of it where the
//     exercise has none, or the camera saw none.
// THE WORST THING HERE: a member told that a good rep was poor. So reps are compared only where the camera read them the same way
// (`alike`: the same arm, the same leg in front, the phone and the person facing as they were); the set's best is never one rep
// alone; and what cannot be compared loses nothing. Pure.
import type { Movement, MovementQuality } from "@app/shared/movement";
import type { RepResult } from "./matcher.js";

/** A rep's range falls to nothing at this share of the set's best. */
const RANGE_NONE = 0.5;
/** The person's best is what this share of their reps do or pass (`best`). */
const BEST_FROM = 0.4;
/** With fewer whole reps than this there is no pace to be rushed against. */
const PACE_FROM = 3;
/** The set's first reps, this many: what stays still is compared with them, and no rep is asked to go further or slower than they
 *  did. */
const FIRST_REPS = 3;

export interface RepQuality {
  /** Each part and the rep's score, whole numbers from 0 to 100; `stability` and `technique` null where the rep has none. */
  readonly range: number;
  readonly tempo: number;
  readonly stability: number | null;
  readonly technique: number | null;
  readonly score: number;
  /** How far the rep went as a share of the set's own best, 0 to 1; null where the camera did not see how far. */
  readonly depth: number | null;
}

export interface SetQuality {
  /** One for each counted rep, in order. */
  readonly reps: readonly RepQuality[];
  /** The "stays still" rule that cost the set's reps the most, by its name in the movement's file; null where none cost any. */
  readonly moved: string | null;
}

/** What is kept of a set's reps for the form report (spec §13.10.6; ROADMAP 65i-b): one list a part, each holding every counted
 *  rep in order, in whole numbers, and two facts of the whole set. `setQualitySchema` in @app/shared is the server's own check. */
export interface SetNumbers {
  /** The parts of each rep's score. `stability` null where the movement has nothing that stays still to compare; `technique` null
   *  where the camera checked no mistake in any rep, and null at a rep where it saw none it could check. */
  range: number[];
  tempo: number[];
  stability: number[] | null;
  technique: (number | null)[] | null;
  /** How far each rep went as a share of the set's own best, out of 100; null at a rep whose furthest the camera did not see
   *  (`RepDrive.furthestSeen`): its range lost nothing, and nobody knows how far it went. */
  depth: (number | null)[];
  /** When each rep began, ms from the set's first picture. */
  at: number[];
  /** How long each took to its furthest point, and back; null where that was not measured: both at a rep whose furthest was not
   *  seen, and the way back of one that never came back (`RepDrive.cameBack`). */
  outMs: (number | null)[];
  backMs: (number | null)[];
  /** The "stays still" rule that cost the set's reps the most, by its name; null where none cost any. */
  steadyRule: string | null;
  /** Reps that tried and fell short, so were not counted: how many, by the rule they fell short of. */
  short: Record<string, number>;
}

const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** 100 at `full` or past it, 0 at `none` or past it, and a straight line between. */
const falling = (v: number, full: number, none: number): number => Math.round(100 * clamp((v - none) / (full - none)));

/** The value `at` places down from the largest, between two of them where `at` is not whole. */
function downFromLargest(values: readonly number[], at: number): number {
  const s = [...values].sort((a, b) => b - a);
  const above = s[Math.floor(at)] ?? 0;
  return above + ((s[Math.ceil(at)] ?? above) - above) * (at - Math.floor(at));
}

const middle = (values: readonly number[]): number => downFromLargest(values, Math.max(0, values.length - 1) / 2);

/** What the person does at their best, of these readings in the set's order: what four in ten of the reps do or pass
 *  (`BEST_FROM`), and never more than the first reps did.
 *    - Never the largest alone: what the camera misread as too deep is not what every other rep is held to (a woman's three
 *      equal lunges read 0.32, 0.40 and 0.69 of a leg, and one in four of a proper kettlebell presser's a third further than his
 *      others). Of 161 proper sets done four times over, held against what two in ten pass three scored under 90, the least 52;
 *      against what four in ten do, none. With two reps there is no telling which is right, and it is the middle of them.
 *    - Never more than the first reps: a curl swung up from the shoulder carries the hands further than a strict one, so once
 *      half a set was swung its strict first reps read as shallow, 44 of 100. */
const best = (values: readonly number[]): number =>
  Math.min(downFromLargest(values, Math.min((values.length - 1) / 2, Math.max(1, BEST_FROM * (values.length - 1)))), middle(values.slice(0, FIRST_REPS)));

/** Reps the camera read the same way: only these are held against each other for range and stability. */
const alike = (r: RepResult): string => `${String(r.drive.place)} ${r.drive.arm ?? "-"} ${r.side ?? "-"}`;

/** Of the exercise's mistakes the camera could see in the rep, the share that were fine, out of 100; null where it saw none. */
export function techniqueOf(rep: RepResult): number | null {
  const seen = rep.form.filter((f) => f.status !== "unseen");
  return seen.length === 0 ? null : Math.round((100 * seen.filter((f) => f.status === "fine").length) / seen.length);
}

/** How far each rep went as a share of the best of them, 0 to 1. Read two ways, and each rep has the kinder: how far it went from
 *  where it started, and how far it got to, measured from the tallest start. A set's first rep often starts part way (the arms
 *  not yet down, the hips not yet low) and gets as far as every other; a person who has stepped nearer starts and ends
 *  elsewhere on the picture and goes as far.
 *  A rep whose furthest the camera did not see (`RepDrive.furthestSeen`) is not compared, and is no mark for the others: null.
 */
function depthsOf(reps: readonly RepResult[], depth: string): (number | null)[] {
  const went = reps.map((r) => (r.drive.furthestSeen ? (r.readings[depth] ?? null) : null));
  const seen = went.filter((v) => v !== null);
  if (seen.length === 0) return reps.map(() => null);
  const top = best(reps.filter((_, k) => (went[k] ?? null) !== null).map((r) => r.drive.stood));
  const reached = reps.map((r, k) => (went[k] ?? 0) + top - r.drive.stood);
  const bestWent = best(seen);
  const bestReached = best(reached.filter((_, k) => (went[k] ?? null) !== null));
  const share = (v: number, of: number): number => (of > 0 ? v / of : 1);
  return reps.map((_, k) => {
    const v = went[k] ?? null;
    return v === null ? null : clamp(Math.max(share(v, bestWent), share(reached[k] ?? v, bestReached)));
  });
}

/** How much further than in the first reps each "stays still" rule read in a rep, as a share of the rule's own line, by rule. */
function movedOf(reps: readonly RepResult[], movement: Movement, steady: MovementQuality["steady"]): Map<string, number>[] {
  const lines = steady.map((s) => ({ name: s.rule, line: movement.rules.find((r) => r.name === s.rule)?.atMost ?? Number.POSITIVE_INFINITY }));
  const read = (r: RepResult | undefined, name: string): number | null => r?.readings[name] ?? null;
  return reps.map((r, k) => {
    const moved = new Map<string, number>();
    if (k < FIRST_REPS) return moved;
    for (const { name, line } of lines) {
      const first = reps.slice(0, FIRST_REPS).flatMap((x) => read(x, name) ?? []);
      const now = read(r, name);
      if (now !== null && first.length > 0) moved.set(name, (now - middle(first)) / line);
    }
    return moved;
  });
}

/** Every counted rep's quality, and what moved most. Reps not counted are left out: a proper rep the counter refused is the
 *  counter's fault and never lowers a score. */
export function qualityOf(judged: readonly RepResult[], movement: Movement): SetQuality {
  const { range, tempo, steady } = movement.quality;
  const reps = judged.filter((r) => r.verdict === "counted");
  const depthRule = movement.rules.find((r) => r.read.kind === "drop" && r.role === "count")?.name ?? "";

  const depths = new Map<RepResult, number | null>();
  const moved = new Map<RepResult, Map<string, number>>();
  for (const key of new Set(reps.map(alike))) {
    const same = reps.filter((r) => alike(r) === key);
    const shares = depthsOf(same, depthRule);
    const still = movedOf(same, movement, steady);
    same.forEach((r, k) => {
      depths.set(r, shares[k] ?? null);
      moved.set(r, still[k] ?? new Map<string, number>());
    });
  }

  // A rep not seen whole, or still out as the set ended, has no time of its own.
  const timed = (r: RepResult): boolean => r.drive.furthestSeen && r.drive.cameBack;
  const whole = reps.filter(timed).map((r) => r.end - r.start);
  // The set's own pace, and never a slower one than the first reps': the bar rested on the floor between later deadlifts, or later
  // squats held at the bottom, is time inside the rep, and had marked the proper first reps as rushed.
  const pace = whole.length < PACE_FROM ? null : Math.min(middle(whole), middle(whole.slice(0, FIRST_REPS)));
  const lost = new Map<string, number>();
  const out = reps.map((r): RepQuality => {
    const depth = depths.get(r) ?? null;
    const stillness = steady.map((s) => {
      const part = falling(moved.get(r)?.get(s.rule) ?? 0, s.room, 1);
      lost.set(s.rule, (lost.get(s.rule) ?? 0) + 100 - part);
      return part;
    });
    const parts = {
      range: depth === null ? 100 : falling(depth, 1 - range.room, RANGE_NONE),
      tempo: pace === null || !(pace > 0) || !timed(r) ? 100 : falling((r.end - r.start) / pace, tempo.full, tempo.none),
      stability: stillness.length === 0 ? null : Math.min(...stillness),
      technique: techniqueOf(r),
    };
    return { ...parts, score: Math.min(parts.range, parts.tempo, parts.stability ?? 100, parts.technique ?? 100), depth };
  });
  const most = [...lost].reduce<[string, number] | null>((a, x) => (x[1] > (a?.[1] ?? 0) ? x : a), null);
  return { reps: out, moved: most?.[0] ?? null };
}

/** A set's numbers for the form report, from every rep judged in it (`SetNumbers`); `from`, when its first picture was. The parts
 *  are the very ones its score is made of, so the report can never say another thing than the score; and what the camera did not
 *  measure is null, never a number the report could draw. */
export function numbersOf(judged: readonly RepResult[], movement: Movement, from: number): SetNumbers {
  const counted = judged.filter((r) => r.verdict === "counted");
  const { reps, moved } = qualityOf(judged, movement);
  const ms = (v: number): number => Math.max(0, Math.round(v));
  const stability = reps.flatMap((q) => q.stability ?? []);
  const technique = reps.map((q) => q.technique);
  /** When the rep was at its furthest, where the camera saw it: about one counted rep in a hundred counts without. */
  const furthest = (r: RepResult): number | null => (r.drive.furthestSeen ? r.bottom : null);
  const between = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : ms(b - a));
  const short = new Map<string, number>();
  for (const r of judged) if (r.verdict === "short" && r.rule !== null) short.set(r.rule, (short.get(r.rule) ?? 0) + 1);
  return {
    range: reps.map((q) => q.range),
    tempo: reps.map((q) => q.tempo),
    stability: movement.quality.steady.length === 0 ? null : stability,
    technique: technique.some((v) => v !== null) ? technique : null,
    depth: reps.map((q) => (q.depth === null ? null : Math.round(100 * q.depth))),
    at: counted.map((r) => ms(r.start - from)),
    outMs: counted.map((r) => between(r.start, furthest(r))),
    backMs: counted.map((r) => between(furthest(r), r.drive.cameBack ? r.end : null)),
    steadyRule: moved,
    short: Object.fromEntries(short),
  };
}
