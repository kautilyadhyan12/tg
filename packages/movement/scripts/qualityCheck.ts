// What quality-check does (spec Part 2 §13.10.5; ROADMAP 65i-a): sets, for each movement, how far a rep may lie from the
// person's own best reps of the set before it loses points, and proves the score on every proper video.
//
// The rule that sets a number, in words Kd can read. Kd's proper videos are good form, so whatever their reps differ from each
// other is the room a good rep needs. Every proper set of the people the numbers are set from is played as filmed and as each
// replay that changes only how the camera reads a body, and its reps are compared with each other as the score compares them:
//   - range: the shortfall from the set's own best that 95 in 100 of the movement's reps stay within, never under `RANGE_LEAST`
//     nor over `RANGE_MOST`;
//   - back (65k): the same of how far each rep comes back, for the reps that have another after them; a movement with no proper set
//     of three such reps or more as filmed, or whose reps pass `RANGE_MOST`, asks nothing of it;
//   - stability, rule by rule: how far a rep's reading passes the middle of the set's other reps', as a share of the rule's line,
//     in 99 reps of 100, never under `STEADY_LEAST` (what 99 in 100 of all the rules' reps stay within: most rules are read on a
//     few sets); a rule whose reps pass `STEADY_MOST` says nothing of one rep against another, and is not used;
//   - tempo: one pair of numbers for every movement (`TEMPO`), since a rep's time does not depend on what it is.
// A person's videos are left out together: the numbers are set from all the people but one and tried on that one, in turn.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExerciseCamera, Movement, MovementFrame, MovementQuality, MovementRule } from "@app/shared/movement";
import { qualityOf, type RepResult, type SetQuality } from "../src/index.js";
import { median } from "./middle.js";
import { MOVEMENTS, countedTimes, proofList, runMovement, seedOf, type ProofVideo } from "./movementCheck.js";
import { REPLAYS, type Replay } from "./replays.js";

/** A rep a tenth less deep than the person's best loses nothing; one a fifth less deep always loses. */
export const RANGE_LEAST = 0.1;
export const RANGE_MOST = 0.19;
export const RANGE_SHARE = 0.95;
/** Measured over every rule of every movement (2026-12-25): 0.44 in 99 reps of 100. */
export const STEADY_LEAST = 0.45;
export const STEADY_MOST = 0.6;
export const STEADY_SHARE = 0.99;
/** Measured over every movement (2026-12-25): 995 proper reps in 1000 take at least 0.62 of their set's middle time. */
export const TEMPO = { full: 0.6, none: 0.2 } as const;

/** One proper set, as filmed (`replay` null) or as a replay has it. */
export interface QualityRun {
  readonly label: string;
  readonly person: string;
  readonly movement: string;
  /** Whether it may set numbers. */
  readonly sets: boolean;
  readonly replay: Replay | null;
  readonly reps: readonly RepResult[];
}

/** Kd's own wrong-form videos, by the name he gave them. */
export const isWrongForm = (v: ProofVideo): boolean => v.entry.file.includes("_wrong");
/** A set of proper reps: counted by eye, filmed to show no mistake. */
export const isProper = (v: ProofVideo): boolean => v.entry.movement !== null && v.entry.reps !== null && v.entry.reps > 0 && (v.entry.shows ?? []).length === 0 && !isWrongForm(v);

export function played(movement: Movement, v: ProofVideo, replay: Replay | null, exercise: ExerciseCamera | null = null): QualityRun {
  // A copy as filmed: what a run keeps by its pictures is let go with it.
  const frames: readonly MovementFrame[] = replay === null ? [...v.video.frames] : replay.edit(v.video.frames, seedOf(v.video.label, replay.name), replay.byReps === true ? countedTimes(movement, v.video) : []);
  return { label: v.video.label, person: v.entry.person, movement: movement.name, sets: v.video.sets, replay, reps: runMovement(movement, { ...v.video, frames }, exercise).reps };
}

/** Every proper video of a movement, as filmed and under each replay given that changes it. */
export function runsOf(movement: Movement, replays: readonly Replay[], videos: readonly ProofVideo[] = proofList()): QualityRun[] {
  return videos
    .filter((v) => v.entry.movement === movement.name && isProper(v))
    .flatMap((v) => [null, ...replays.filter((r) => r.tried?.(v.video.frames, v.entry) ?? true)].map((r) => played(movement, v, r)));
}

/** The set's score: the mean of its reps', as the server works it out; null with no rep counted. */
export const setScore = (q: SetQuality): number | null => (q.reps.length === 0 ? null : Math.round(q.reps.reduce((n, r) => n + r.score, 0) / q.reps.length));

/** The value this share of them stay within. */
const within = (values: readonly number[], share: number): number => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(share * values.length))] ?? 0;
/** Rounded up to a hundredth. */
const up = (v: number): number => Math.ceil(v * 100 - 1e-9) / 100;

const COMPARED: ReadonlySet<MovementRule["read"]["kind"]> = new Set(["change", "travel", "lift"]);
/** A movement's rules on what stays still over the whole rep. */
export const stillRules = (movement: Movement): MovementRule[] => movement.rules.filter((r) => r.role === "match" && r.at === "rep" && r.atMost !== undefined && COMPARED.has(r.read.kind));

export interface QualityFitted {
  readonly range: { readonly room: number; readonly seen: number; readonly reps: number; readonly sets: number };
  readonly back: { readonly room: number; readonly seen: number; readonly reps: number; readonly sets: number; readonly used: boolean };
  readonly steady: readonly { readonly rule: string; readonly room: number; readonly seen: number; readonly reps: number; readonly sets: number; readonly used: boolean }[];
}

/** A movement's rooms, from the runs given that set numbers. */
export function fitQuality(movement: Movement, runs: readonly QualityRun[]): QualityFitted {
  const setting = runs.filter((r) => r.sets && (r.replay === null || r.replay.fits));
  const sets = (used: readonly QualityRun[]): number => new Set(used.map((r) => r.label)).size;
  // A set of one rep has nothing to be compared with.
  const ranged = setting.map((r) => ({ r, short: qualityOf(r.reps, movement).reps.map((q) => 1 - (q.depth ?? 1)) })).filter((x) => x.short.length > 1);
  const short = ranged.flatMap((x) => x.short);
  const seen = within(short, RANGE_SHARE);
  const returned = setting.map((r) => ({ r, short: qualityOf(r.reps, movement).reps.flatMap((q) => (q.back === null ? [] : [1 - q.back])) })).filter((x) => x.short.length > 1);
  const allBack = returned.flatMap((x) => x.short);
  const backSeen = within(allBack, RANGE_SHARE);
  const back = {
    room: Math.max(RANGE_LEAST, up(backSeen)),
    seen: backSeen,
    reps: allBack.length,
    sets: sets(returned.map((x) => x.r)),
    used: returned.some((x) => x.r.replay === null) && up(backSeen) <= RANGE_MOST,
  };
  const steady = stillRules(movement).map((rule) => {
    const passed = setting.flatMap((r) => {
      const read = r.reps.filter((x) => x.verdict === "counted").flatMap((x) => x.readings[rule.name] ?? []);
      return read.length < 3 ? [] : [{ r, by: read.map((v, k) => (v - median(read.filter((_, j) => j !== k))) / (rule.atMost ?? 1)) }];
    });
    const all = passed.flatMap((x) => x.by);
    const most = within(all, STEADY_SHARE);
    const filmed = passed.filter((x) => x.r.replay === null).length;
    return { rule: rule.name, room: Math.max(STEADY_LEAST, up(most)), seen: most, reps: all.length, sets: sets(passed.map((x) => x.r)), used: filmed > 0 && most <= STEADY_MOST };
  });
  return { range: { room: Math.min(RANGE_MOST, Math.max(RANGE_LEAST, up(seen))), seen, reps: short.length, sets: sets(ranged.map((x) => x.r)) }, back, steady };
}

const hundredths = (v: number): string => String(Math.round(v * 100) / 100);

/** The numbers as a movement's file holds them, each with where it came from. `file`: what it holds now, whose words are kept for
 *  each thing used; one that can be compared and has none is refused, but with a person left out (`leftOut`), when it is left out too. */
export function quality(fitted: QualityFitted, file: MovementQuality, leftOut = false): MovementQuality {
  const { range, back } = fitted;
  if (back.used && file.back === null && !leftOut) throw new Error("How far a rep comes back can be compared rep with rep, but the movement's file has no words for it.");
  return {
    range: {
      room: range.room,
      ...(file.range.met === undefined ? {} : { met: file.range.met }),
      from:
        file.range.met !== undefined
          ? `A rep counts only with "${file.range.met}" met, the movement's whole way, so every counted rep has all of it.`
          : range.reps === 0
          ? `Set by quality-check: no proper set of two reps or more, so the least room, ${String(RANGE_LEAST)}.`
          : `Set by quality-check: 95 in 100 proper reps lie within ${hundredths(range.seen)} of their set's own best (${String(range.reps)} reps of ${String(range.sets)} sets, as filmed and as each replay that sets numbers), never under ${String(RANGE_LEAST)} nor over ${String(RANGE_MOST)}.`,
    },
    back:
      !back.used || file.back === null
        ? null
        : {
            room: back.room,
            said: file.back.said,
            next: file.back.next,
            from: `Set by quality-check: 95 in 100 proper reps with another after them come back to within ${hundredths(back.seen)} of where their set's first ones did, as a share of how far they go (${String(back.reps)} reps of ${String(back.sets)} sets), never under ${String(RANGE_LEAST)}.`,
          },
    tempo: { ...TEMPO, from: "The same for every movement: 995 in 1000 proper reps take 0.62 of their set's own middle time or longer (2,908 reps of every movement, 2026-12-25); at a third of `full` nothing is left." },
    steady: fitted.steady
      .filter((s) => s.used)
      .flatMap((s) => {
        const own = file.steady.find((w) => w.rule === s.rule);
        if (own === undefined && leftOut) return [];
        if (own === undefined) throw new Error(`"${s.rule}" can be compared rep with rep, but the movement's file has no words for it.`);
        return {
          rule: s.rule,
          room: s.room,
          said: own.said,
          next: own.next,
          from: `Set by quality-check: 99 in 100 proper reps pass their set's other reps by ${hundredths(s.seen)} of the rule's line or less (${String(s.reps)} reps of ${String(s.sets)} sets), never under ${String(STEADY_LEAST)}, what 99 in 100 of every movement's rules' reps stay within.`,
        };
      }),
  };
}

/** Writes a movement's file with these numbers, `quality` last. */
export function writeQuality(name: string, made: MovementQuality): void {
  const path = join(MOVEMENTS, `${name}.json`);
  const json = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  writeFileSync(path, `${JSON.stringify({ ...json, quality: made }, null, 2)}\n`);
}

export interface ScoreRow {
  readonly run: QualityRun;
  readonly quality: SetQuality;
  readonly score: number;
  /** With the numbers set from everybody but this person; null for a person who sets none. */
  readonly leftOut: number | null;
}

/** Every run's score, with its person left out of the numbers too. */
export function scoreRows(movement: Movement, runs: readonly QualityRun[]): ScoreRow[] {
  const people = new Set(runs.filter((r) => r.sets).map((r) => r.person));
  const folds = new Map([...people].map((p) => [p, { ...movement, quality: quality(fitQuality(movement, runs.filter((r) => r.person !== p)), movement.quality, true) }]));
  return runs.flatMap((run) => {
    const own = qualityOf(run.reps, movement);
    const score = setScore(own);
    const fold = folds.get(run.person);
    return score === null ? [] : [{ run, quality: own, score, leftOut: fold === undefined ? null : setScore(qualityOf(run.reps, fold)) }];
  });
}

/** The replays a set must keep its count under, whose score it must keep too. */
export const HELD: readonly Replay[] = REPLAYS.filter((r) => r.hold);
export const FITS: readonly Replay[] = REPLAYS.filter((r) => r.fits);
