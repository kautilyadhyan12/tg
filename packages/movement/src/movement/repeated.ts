// Whether the person repeats a movement at all, whatever it is (ROADMAP Stage 5 53n; Kd, 2026-12-22: after three movements in a row
// that are not the exercise, the coach says how to do it). The matcher reads the chosen exercise's own drive alone, so to a squat
// somebody curling a bar stands still: of the kept sets of one movement played under every other, it saw three other movements in 22
// of 100. This reads the whole body instead, and names no movement: one of its big parts goes out and comes back, three times alike,
// one after the other, in one place. What a rep of the exercise is, only the matcher says: a movement in which it judged a rep of the
// exercise, counted or told why not, is never one of these, and nothing is said while a rep is under way. Until it has seen the person
// stand still, as they set up or after the phone was knocked, the matcher judges no rep, their own proper ones neither: a movement from
// the exercise's start position to its whole depth and back may be one of those then (`MatchFrame.unjudged`), and is not one of these
// (53n's review, H1).
//
// Alike, one after the other and in one place, because a person between reps also bends for a towel, lifts a hand to their face and
// walks to the phone: none of that is an exercise done wrongly, and nobody is to be told how to do theirs for it.
import { KP } from "@app/shared/movement";
import type { MeasureName, MeasuredBody } from "../body/measures.js";
import type { SteadyBody } from "../body/steady.js";
import type { MatchFrame } from "./matcher.js";

/** The big parts, each with how far it goes, at the least, for its going and coming back to be a movement, in its own unit. The arms go
 *  further than those of somebody at rest: Kd, standing with his hands on the move (usual_v02), swung his upper arms 38 degrees and his
 *  forearms 50; the shortest arm exercise kept but one (a kettlebell floor press, 41) goes past 50 and 60. */
const PARTS: readonly { readonly name: MeasureName; readonly least: number }[] = [
  { name: "hips height", least: 0.12 },
  { name: "shoulders height", least: 0.16 },
  { name: "trunk lean", least: 25 },
  { name: "both hips", least: 35 },
  { name: "left knee", least: 35 },
  { name: "right knee", least: 35 },
  { name: "left upper arm lean", least: 50 },
  { name: "right upper arm lean", least: 50 },
  { name: "left forearm lean", least: 60 },
  { name: "right forearm lean", least: 60 },
  { name: "left elbow", least: 60 },
  { name: "right elbow", least: 60 },
  { name: "left wrist height", least: 0.4 },
  { name: "right wrist height", least: 0.4 },
];

export interface RepeatLimits {
  /** This many in a row. */
  readonly times: number;
  /** Alike: each goes at most this many times as far as the one before, and takes at most this many times as long. */
  readonly alikeSize: number;
  readonly alikeTime: number;
  /** A movement takes at least this long, ms: a twitch is the model guessing at a part it cannot see. */
  readonly shortest: number;
  /** This many of the body's parts make it together: no exercise moves one alone, and a guess does. */
  readonly together: number;
  /** In a row: at most this long from the end of one to the start of the next, ms, and the last ended no longer ago. */
  readonly pause: number;
  /** A part is back once it has come this share of its least distance. */
  readonly back: number;
  /** A part not read for longer than this is read afresh, ms. */
  readonly unread: number;
  /** In one place: each begins with the hips at most this far across the picture from where the one before began, metres, and the
   *  body at most this share larger or smaller on it. */
  readonly travel: number;
  readonly nearer: number;
}

export const REPEAT_LIMITS: RepeatLimits = { times: 3, shortest: 500, together: 2, alikeSize: 2, alikeTime: 2.5, pause: 4000, back: 0.75, unread: 1000, travel: 0.3, nearer: 0.15 };

/** Where the person was: the hips across the picture, metres, and how large the body is on it; null when not read. */
type Place = { readonly x: number; readonly size: number } | null;

/** Where a part turned back: its reading there, and when it was last near it (a rest there is no part of the movement after it), with
 *  the person's place then. */
interface Turn {
  readonly v: number;
  readonly t: number;
  readonly at: Place;
}

interface Made {
  readonly start: number;
  readonly end: number;
  readonly size: number;
  /** The person's place as it began. */
  readonly at: Place;
}

/** One part read one way: the furthest it has been either way since it last turned back, and which way it goes. */
class Part {
  private last = Number.NEGATIVE_INFINITY;
  private low: Turn | null = null;
  private high: Turn | null = null;
  /** The way it goes: 1 up, -1 down, 0 not known yet. */
  private way: 1 | -1 | 0 = 0;
  /** The turn the movement under way began at; null where the next turn begins one. */
  private from: Turn | null = null;

  constructor(
    private readonly least: number,
    private readonly limits: RepeatLimits,
  ) {}

  /** A movement that ended at this reading: out from a turn by `least`, and back. */
  next(t: number, v: number | null, at: Place): Made | null {
    if (v === null) return null;
    if (t - this.last > this.limits.unread) this.forget();
    this.last = t;
    const now: Turn = { v, t, at };
    const near = (1 - this.limits.back) * this.least;
    if (this.low === null || v < this.low.v) this.low = now;
    else if (v - this.low.v <= near) this.low = { ...now, v: this.low.v };
    if (this.high === null || v > this.high.v) this.high = now;
    else if (this.high.v - v <= near) this.high = { ...now, v: this.high.v };
    const { low, high } = this;
    if (this.way === 0) {
      if (high.v - low.v < this.least) return null;
      this.way = high.t >= low.t ? 1 : -1;
      this.from = this.way === 1 ? low : high;
      return null;
    }
    const far = this.way === 1 ? high : low;
    if (Math.abs(far.v - v) < this.limits.back * this.least) return null;
    // It has turned back at `far`: that begins a movement, or, with one under way, ends it.
    if (this.way === 1) this.low = now;
    else this.high = now;
    this.way = this.way === 1 ? -1 : 1;
    const from = this.from;
    this.from = from === null ? far : null;
    if (from === null || Math.abs(far.v - from.v) < this.least || t - from.t < this.limits.shortest) return null;
    return { start: from.t, end: t, size: Math.abs(far.v - from.v), at: from.at };
  }

  forget(): void {
    this.low = null;
    this.high = null;
    this.way = 0;
    this.from = null;
  }
}

const within = (a: number, b: number, times: number): boolean => Math.max(a, b) <= times * Math.min(a, b);

export class RepeatedMovement {
  private readonly parts: readonly { readonly name: MeasureName; readonly how: "flat" | "world"; readonly part: Part; made: Made[] }[];
  /** Movements begun before this are not looked at: the exercise's own reps up to then. */
  private after = Number.NEGATIVE_INFINITY;

  constructor(private readonly limits: RepeatLimits = REPEAT_LIMITS) {
    this.parts = PARTS.flatMap((p) => (["flat", "world"] as const).map((how) => ({ name: p.name, how, part: new Part(p.least, limits), made: [] })));
  }

  /** One picture of the person, and what the matcher made of it: when the first of the last `times` movements began, ms, where the person
   *  has made so many in a row, none of them the exercise's; null otherwise, and in a rep, which may be the exercise. */
  next(steady: SteadyBody, measured: MeasuredBody, match: Pick<MatchFrame, "state" | "rep" | "unjudged">): number | null {
    if (measured.fresh) this.forget();
    const L = this.limits;
    const at = placeOf(steady);
    for (const p of this.parts) {
      const made = p.part.next(measured.t, measured.readings.get(p.name)?.[p.how] ?? null, at);
      if (made === null) continue;
      if (made.start < this.after) continue;
      const before = p.made[p.made.length - 1];
      p.made = before !== undefined && this.goesOn(before, made) ? [...p.made.slice(1 - L.times), made] : [made];
    }
    if (match.rep !== null && match.rep.verdict !== "other") this.from(match.rep.end);
    if (match.unjudged) this.from(measured.t);
    return match.state === "rep" ? null : this.since(measured.t);
  }

  /** Nothing begun before this is one of them: it was the exercise, or may have been. */
  private from(t: number): void {
    this.after = t;
    for (const p of this.parts) p.made = [];
  }

  /** Whether a movement goes on from the one before: soon after it, like it, and begun in the same place. */
  private goesOn(a: Made, b: Made): boolean {
    const L = this.limits;
    if (b.start - a.end > L.pause || !within(a.size, b.size, L.alikeSize) || !within(a.end - a.start, b.end - b.start, L.alikeTime)) return false;
    return a.at === null || b.at === null || (Math.abs(a.at.x - b.at.x) <= L.travel && within(a.at.size, b.at.size, 1 + L.nearer));
  }

  /** When the first of the last `times` movements in a row began; null where there are not so many, or they stopped longer ago than a
   *  pause between two. */
  private since(t: number): number | null {
    const L = this.limits;
    const runs = this.parts.flatMap((p) => {
      const first = p.made[0];
      const last = p.made[p.made.length - 1];
      return p.made.length < L.times || first === undefined || last === undefined || t - last.end > L.pause ? [] : [{ name: p.name, from: first.start, to: last.end }];
    });
    // The latest run that enough parts, by name (one part read two ways is one), made over the same time.
    const made = runs.filter((r) => new Set(runs.filter((o) => o.from < r.to && r.from < o.to).map((o) => o.name)).size >= L.together);
    return made.length === 0 ? null : Math.max(...made.map((r) => r.from));
  }

  private forget(): void {
    this.after = Number.NEGATIVE_INFINITY;
    for (const p of this.parts) {
      p.part.forget();
      p.made = [];
    }
  }
}

function placeOf(steady: SteadyBody): Place {
  const seen = [KP.left_hip, KP.right_hip].flatMap((i) => {
    const p = steady.points[i];
    return p === null || p === undefined ? [] : [p.x];
  });
  if (seen.length === 0 || steady.size === null) return null;
  return { x: ((seen.reduce((a, b) => a + b, 0) / seen.length) * steady.aspect) / steady.size, size: steady.size };
}
