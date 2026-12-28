// How good each counted rep of a set was, 0 to 100 (spec Part 2 §13.10.3; ROADMAP 65i-a), for every movement counted by reps.
//
// A rep has already passed its movement's own lines, or it would not have counted. What is asked here is whether every rep held
// the form of the person's own best reps of the SAME set, never of a stranger or of one fixed mark: the same press read 49 and
// 95 degrees of range from two phone places, and proper people's reps span a fivefold range of time. Four parts, and a rep's
// score is its lowest:
//   - range: did it go as far as the set's first reps, and come back as far (the arms straightened, the person stood up): the lower
//     of the two; whole for every rep where the count itself asks the whole way (`range.met`, the burpee's chest on the floor);
//   - tempo: was it rushed against the set's own pace, its first reps' above all (a slow rep never loses anything);
//   - stability: did what stays still stay as still as in the first reps; no part of it where the camera reads nothing of the
//     movement that stays still steadily enough to compare;
//   - technique: of the mistakes the camera checks and could see in the rep, the share that were fine; no part of it where the
//     exercise has none, or the camera saw none.
// THE WORST THING HERE: a member told that a good rep was poor. So reps are compared only where the camera read them the same way
// (`alike`: the same arm, the same leg in front, the phone and the person facing as they were), two arms working together on one of
// them all through (`onOneArm`); what they are held to is never one rep alone; and what cannot be compared loses nothing. Pure.
import type { Movement, MovementQuality } from "@app/shared/movement";
import type { RepResult } from "./matcher.js";

/** A rep's range falls to nothing at this share of the set's own, and at this share short of the way back. */
const RANGE_NONE = 0.5;
/** With fewer whole reps than this there is no pace to be rushed against. */
const PACE_FROM = 3;
/** The set's first reps, this many: what stays still is compared with them, and no rep is asked to go further or slower than they
 *  did. */
const FIRST_REPS = 3;
/** The person's best, for how far a rep goes and comes back, is what `BEST_SHARE` of this many first reps do or pass (`best`). */
const BEST_OF = 5;
const BEST_SHARE = 0.4;
/** Of two arms working together, one whose reps were seen whole this share as often as the other's is read as well as it (`onOneArm`). */
const AS_OFTEN = 0.8;

export interface RepQuality {
  /** Each part and the rep's score, whole numbers from 0 to 100; `stability` and `technique` null where the rep has none. */
  readonly range: number;
  readonly tempo: number;
  readonly stability: number | null;
  readonly technique: number | null;
  readonly score: number;
  /** How far the rep went as a share of the set's own best, 0 to 1; null where the camera did not see how far. */
  readonly depth: number | null;
  /** How far it came back as the set's first reps did, 0 to 1, whether or not the movement's file asks for it (`quality.back`);
   *  null where that is not compared: the set's last rep, after which the weight is put down, and one whose way back the
   *  camera did not see whole. */
  readonly back: number | null;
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
  /** How far each came back as the set's first reps did, out of 100, null at a rep where that was not compared
   *  (`RepQuality.back`); null for the whole set where the movement asks nothing of it. A rep's `range` is the lower of what
   *  `depth` and this give it. */
  back: (number | null)[] | null;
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
const known = (values: readonly (number | null)[]): number[] => values.filter((v) => v !== null);

/** What the person does at their best, of these readings in the set's order, null at a rep the camera could not read: what four in ten
 *  of the first five reps do or pass, and never more than the middle of the first three. With fewer than two of the five read, the
 *  first five that were.
 *    - The set's first reps, never the first READ: on the phone a curl's way back was lost once among the first three, the fourth, not
 *      straightened, stood in for it, and a set that lost 26 points on the laptop lost 2 (65k's walk).
 *    - The first five, never the whole set: held to what four in ten of all its reps did (65i-a), a set that tired from its fourth
 *      rep on was held to its own tired reps, and of 487 drawn three tenths less deep 415 lost nothing (65k).
 *    - Never the largest alone, nor the first three alone: what the camera misread as too deep is not what every other rep is held to
 *      (a woman's three equal lunges read 0.32, 0.40 and 0.69 of a leg, and one in four of a proper kettlebell presser's a third
 *      further than his others). Of 6,660 proper sets of twelve made of the videos' own reps in a chance order, 24 score under 90
 *      (14 held to four in ten of the whole set), and 35 held to the first three alone. With two reps there is no telling which is
 *      right, and it is the middle of them.
 *    - Never more than the first three: a curl swung up from the shoulder carries the hands further than a strict one, so once
 *      half a set was swung its strict first reps read as shallow, 44 of 100. */
function best(values: readonly (number | null)[]): number {
  const read = known(values.slice(0, BEST_OF));
  const first = read.length > 1 ? read : known(values).slice(0, BEST_OF);
  const last = first.length - 1;
  const three = known(values.slice(0, FIRST_REPS));
  return Math.min(downFromLargest(first, Math.min(last / 2, Math.max(1, BEST_SHARE * last))), three.length > 0 ? middle(three) : Number.POSITIVE_INFINITY);
}

/** Reps the camera read the same way: only these are held against each other for range and stability. */
const alike = (r: RepResult): string => `${String(r.drive.place)} ${r.drive.arm ?? "-"} ${r.side ?? "-"}`;

/** A counted rep as each arm that counted read it: two where two arms' reps are joined in one (`RepDrive.other`), else itself. */
const armsOf = (r: RepResult): readonly RepResult[] => (r.drive.other?.verdict === "counted" ? [r, r.drive.other] : [r]);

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
  if (known(went).length === 0) return reps.map(() => null);
  const where = (of: (r: RepResult, v: number) => number): (number | null)[] => reps.map((r, k) => ((v) => (v === null ? null : of(r, v)))(went[k] ?? null));
  const top = best(where((r) => r.drive.stood));
  const reached = where((r, v) => v + top - r.drive.stood);
  const bestWent = best(went);
  const bestReached = best(reached);
  const share = (v: number, of: number): number => (of > 0 ? v / of : 1);
  return reps.map((_, k) => {
    const v = went[k] ?? null;
    return v === null ? null : clamp(Math.max(share(v, bestWent), share(reached[k] ?? v, bestReached)));
  });
}

/** Where each counted rep came back to (65k): the highest the drive was read between its furthest point and the next COUNTED rep on
 *  the same arm. Whatever the person did in between that was no rep counts towards it: an arm that wobbled on its slow way
 *  down was taken as a rep of its own for a picture, and the way back ended there, half way (Kd's incline curler, twice as slow).
 *  None (not in the map) for a rep with no counted rep after it, since the weight is then put down; for one whose way back broke off;
 *  and for one before the person turned or the phone was moved. `reps`: the counted ones, as each arm read them (`armsOf`). */
function cameTo(judged: readonly RepResult[], reps: readonly RepResult[]): Map<RepResult, number> {
  const placeOn = (r: RepResult, arm: RepResult["drive"]["arm"]): number => (r.drive.other?.drive.arm === arm ? r.drive.other : r).drive.place;
  const told = judged.flatMap((r) => r.drive.before.map((b) => ({ ...b, by: r }))).sort((a, b) => a.start - b.start);
  const out = new Map<RepResult, number>();
  for (const r of reps) {
    const after = told.filter((b) => b.arm === r.drive.arm && b.start >= r.start);
    const next = after.findIndex((b) => b.by.verdict === "counted");
    const way = after.slice(0, next + 1);
    const to = way.flatMap((b) => (b.to === null || placeOn(b.by, b.arm) !== r.drive.place ? [] : [b.to]));
    if (way.length > 0 && way[0]?.start === r.start && to.length === way.length) out.set(r, Math.max(...to));
  }
  return out;
}

/** How much of the way back to where the first of these reps came each one came, 0 to 1. Read two ways as `depthsOf` is, and each has
 *  the kinder: where it came back to, as a share of how far the reps go; and how far it travelled from its own furthest point. */
function backsOf(reps: readonly RepResult[], depth: string, came: ReadonlyMap<RepResult, number>): (number | null)[] {
  const read = reps.map((r) => {
    const to = came.get(r);
    const went = r.drive.furthestSeen ? (r.readings[depth] ?? null) : null;
    return to === undefined || went === null ? null : { to, went, travel: to - (r.drive.stood - went) };
  });
  if (read.every((x) => x === null)) return read.map(() => null);
  const top = best(read.map((x) => x?.to ?? null));
  const far = best(read.map((x) => x?.went ?? null));
  const way = best(read.map((x) => x?.travel ?? null));
  return read.map((x) => (x === null || !(far > 0) || !(way > 0) ? null : clamp(Math.max(1 - (top - x.to) / far, x.travel / way))));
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

/** A counted rep held against those the camera read alike: how far it went and came back, what each gives its range, how much further
 *  than at first each "stays still" rule read, and what each leaves of its stability. */
interface Compared {
  readonly depth: number | null;
  readonly back: number | null;
  readonly range: number;
  readonly still: readonly { readonly rule: string; readonly part: number }[];
}

/** Each counted rep as read on the one arm its set is scored on. Two arms curling together are told as whichever went further that
 *  time, so scored on the arm told, one set fell into a left one and a right one, and the one that began late had its tired reps for
 *  its own first ones: 14 curls, every one from the fourth three tenths less deep, all scored 100 (65k, round one). The arm is the one
 *  the camera saw whole in more of the reps, from each place the person was read; of two seen about as often (`AS_OFTEN`) the one
 *  whose reps lost less, since an arm half behind the body is read worse and not always less: a cable curler's equal curls read 132
 *  and 83 degrees by turns on one arm and 107 and 101 on the other. A rep that arm did not count, as every other of two arms taking
 *  turns, stays with its own. */
function onOneArm(reps: readonly RepResult[], compared: ReadonlyMap<RepResult, Compared>): RepResult[] {
  const both = [...compared.keys()];
  const arms = new Map<number, RepResult["drive"]["arm"]>();
  for (const place of new Set(both.map((r) => r.drive.place))) {
    const here = both.filter((r) => r.drive.place === place);
    const read = [...new Set(here.map((r) => r.drive.arm))].map((arm) => {
      const own = here.filter((r) => r.drive.arm === arm).flatMap((r) => compared.get(r) ?? []);
      const score = own.reduce((n, c) => n + Math.min(c.range, ...c.still.map((s) => s.part)), 0) / own.length;
      return { arm, seen: own.filter((c) => c.depth !== null).length, score };
    });
    const most = Math.max(...read.map((a) => a.seen));
    arms.set(place, read.filter((a) => a.seen >= AS_OFTEN * most).reduce((a, x) => (x.score > a.score ? x : a)).arm);
  }
  return reps.map((r) => armsOf(r).find((x) => x.drive.arm === arms.get(x.drive.place)) ?? r);
}

/** Every counted rep's quality, and what moved most. Reps not counted are left out: a proper rep the counter refused is the
 *  counter's fault and never lowers a score. */
export function qualityOf(judged: readonly RepResult[], movement: Movement): SetQuality {
  const { range, back: wayBack, tempo, steady } = movement.quality;
  const reps = judged.filter((r) => r.verdict === "counted");
  const depthRule = movement.rules.find((r) => r.read.kind === "drop" && r.role === "count")?.name ?? "";

  const both = reps.flatMap(armsOf);
  const came = cameTo(judged, both);
  const compared = new Map<RepResult, Compared>();
  for (const key of new Set(both.map(alike))) {
    const same = both.filter((r) => alike(r) === key);
    const depths = range.met === undefined ? depthsOf(same, depthRule) : same.map((r) => (r.drive.furthestSeen ? 1 : null));
    const backs = backsOf(same, depthRule, came);
    const moved = movedOf(same, movement, steady);
    same.forEach((r, k) => {
      const depth = depths[k] ?? null;
      const back = backs[k] ?? null;
      compared.set(r, {
        depth,
        back,
        range: Math.min(depth === null ? 100 : falling(depth, 1 - range.room, RANGE_NONE), back === null || wayBack === null ? 100 : falling(back, 1 - wayBack.room, RANGE_NONE)),
        still: steady.map((s) => ({ rule: s.rule, part: falling(moved[k]?.get(s.rule) ?? 0, s.room, 1) })),
      });
    });
  }
  const scored = onOneArm(reps, compared);

  // A rep not seen whole, or still out as the set ended, has no time of its own.
  const timed = (r: RepResult): boolean => r.drive.furthestSeen && r.drive.cameBack;
  const whole = reps.filter(timed).map((r) => r.end - r.start);
  // The set's own pace, and never a slower one than the first reps': the bar rested on the floor between later deadlifts, or later
  // squats held at the bottom, is time inside the rep, and had marked the proper first reps as rushed.
  const pace = whole.length < PACE_FROM ? null : Math.min(middle(whole), middle(whole.slice(0, FIRST_REPS)));
  const lost = new Map<string, number>();
  const out = reps.map((r, k): RepQuality => {
    const c = compared.get(scored[k] ?? r);
    const still = c?.still ?? [];
    for (const s of still) lost.set(s.rule, (lost.get(s.rule) ?? 0) + 100 - s.part);
    const parts = {
      range: c?.range ?? 100,
      tempo: pace === null || !(pace > 0) || !timed(r) ? 100 : falling((r.end - r.start) / pace, tempo.full, tempo.none),
      stability: still.length === 0 ? null : Math.min(...still.map((s) => s.part)),
      technique: techniqueOf(r),
    };
    return { ...parts, score: Math.min(parts.range, parts.tempo, parts.stability ?? 100, parts.technique ?? 100), depth: c?.depth ?? null, back: c?.back ?? null };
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
  const outOf100 = (share: number | null): number | null => (share === null ? null : Math.round(100 * share));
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
    depth: reps.map((q) => outOf100(q.depth)),
    back: movement.quality.back === null ? null : reps.map((q) => outOf100(q.back)),
    at: counted.map((r) => ms(r.start - from)),
    outMs: counted.map((r) => between(r.start, furthest(r))),
    backMs: counted.map((r) => between(furthest(r), r.drive.cameBack ? r.end : null)),
    steadyRule: moved,
    short: Object.fromEntries(short),
  };
}
