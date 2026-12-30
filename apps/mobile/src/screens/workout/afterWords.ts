import { EFFORT_WORDS, WORKOUT_COUNTS_FROM_MS, badgeNews, badgeStage, nowAt, TIER_NAMES, type AfterIdea, type AfterRecord, type RunExercise, type SavedSet, type WorkoutAfter, type XpView } from "@app/shared";
import { holdWords, weightWords, wholeWeight, type Units } from "../../library/records";
import { BADGE_WORDS } from "../achievements/achievementsRules";
import { count } from "../dashboard/words";
import { exerciseFormScore, formSetOfSaved } from "./formWords";

// The words of a workout's last screen (ROADMAP Stage 5 64a-iii, Kd's drawing of 2026-11-21). Pure.

/** A big weight, whole, with its thousands: "1,445 kg". A workout's share card (39b) says its weights in the same words. */
export const liftedWords = (grams: number, units: Units): string => {
  const [n, unit] = wholeWeight(grams, units);
  return `${count(Number(n))} ${unit}`;
};

const repsWords = (n: number): string => `${count(n)} ${n === 1 ? "rep" : "reps"}`;
/** A set's reps or time: "10 reps", "45 s", "1:15". */
const doneWords = (measuredIn: "reps" | "time", n: number): string => (measuredIn === "time" ? holdWords(n) : repsWords(n));

/** Calories as an estimate, at the weight they were worked out at: the person's own, or the 70 kg used where none is
 *  given, as the exercise's page says it. */
export function kcalLine(kcal: number, weightKg: number | null, units: Units): string {
  const at = weightWords(Math.round((weightKg ?? 70) * 1000), units);
  return weightKg === null ? `About ${count(kcal)} kcal, at ${at}` : `About ${count(kcal)} kcal for you, at ${at}`;
}

export interface BadgeRow {
  code: string;
  /** "Workouts is now Gold", or "New badge: Early Bird". */
  title: string;
  /** "You finished 50 workouts." */
  line: string;
}

/** The badges a workout moved up, one line each at its highest stage, the upgrades first. A code this phone does not know
 *  is left out. */
export function badgeRows(after: Pick<WorkoutAfter, "badges" | "stages">): BadgeRow[] {
  const { fresh, upgraded } = badgeNews(after.badges);
  return [...upgraded, ...fresh].map((s) => {
    const target = after.stages.find((one) => one.code === s.code)?.target;
    const did = target === undefined ? `${TIER_NAMES[s.tier]}.` : BADGE_WORDS[s.badge].did(target);
    return { code: s.code, title: upgraded.includes(s) ? nowAt(s) : `New badge: ${s.name}`, line: did };
  });
}

/** How many badges those stages are of. */
export const badgesOf = (codes: readonly string[]): number => new Set(codes.map((code) => badgeStage(code)?.badge ?? code)).size;

/** Where the XP came from: "50 for the workout · 20 for form · 30 for the week · 50 for a badge". Empty where none came. */
export function xpWhy(xp: WorkoutAfter["xp"], badges: number): string {
  const parts: [number, string][] = [
    [xp.forWorkout, "the workout"],
    [xp.forForm, "form"],
    [xp.forWeek, "the week"],
    [xp.forPerfectWeek, "a perfect week"],
    [xp.forChallenges, xp.challenges === 1 ? "a weekly challenge" : `${count(xp.challenges)} weekly challenges`],
    [xp.forBadges, badges === 1 ? "a badge" : `${count(badges)} badges`],
  ];
  return parts.flatMap(([n, what]) => (n > 0 ? [`${count(n)} for ${what}`] : [])).join(" · ");
}

/** Why the workout itself earned nothing. */
export const UNPAID_WORDS: Readonly<Record<NonNullable<WorkoutAfter["xp"]["unpaid"]>, string>> = {
  two_today: "You’ve earned XP for two workouts that day. This one still counts for your badges and records.",
  short: `Workouts earn XP from ${String(WORKOUT_COUNTS_FROM_MS / 60_000)} minutes. This one is saved in your History.`,
};

/** "184/374 XP → Level 4". */
export const xpNext = (xp: Pick<XpView, "level" | "xpInLevel" | "xpForNext">): string =>
  `${count(xp.xpInLevel)}/${count(xp.xpForNext)} XP → Level ${count(xp.level + 1)}`;

/** The level bar's share, 0 to 1. */
export const xpShare = (xp: Pick<XpView, "progressPct">): number => Math.max(0, Math.min(1, xp.progressPct / 100));

export const streakWords = (weeks: number): string => `${count(weeks)}-week streak`;
/** What keeps the streak going: next week where this one counts already; this week where it does not yet (a workout saved
 *  later, from an earlier week), so nobody waits for next week and loses it. In Safe mode nobody is asked to train. */
export function streakNext(weeks: number, thisWeek: boolean, safeMode: boolean): string | null {
  if (safeMode) return thisWeek ? "This week counts." : null;
  return thisWeek ? `This week counts. Train next week to make it ${count(weeks + 1)}.` : "Train this week to keep it.";
}

const KIND_WORDS: Readonly<Record<AfterRecord["kind"], string>> = {
  heaviest: "Heaviest",
  most_reps: "Most reps",
  best_estimated_1rm: "Best one-rep max (estimate)",
  longest_hold: "Longest hold",
  most_lifted: "Most lifted in one workout",
};

/** A set as the summary and a workout's page in History show it (64a-v). `place` is its place in the whole workout,
 *  the place a record names; `target` is null for a set saved before targets were kept. */
export interface ShownSet {
  exercise: string;
  measuredIn: "reps" | "time";
  target: number | null;
  done: number;
  weightGrams: number | null;
  place: number;
  /** The camera's form score for the set (64b-ii-b); null where it did not judge it. */
  formScore: number | null;
}

/** What the phone holds of a workout just done, each set at its place in it. */
const placed = (done: readonly SavedSet[]): ShownSet[] => done.map((s, place) => ({ ...s, place, formScore: formSetOfSaved(s).score }));

/** The set's number within its own exercise ("set 2" of Barbell Curl), from its place in the whole workout. */
function setNumber(sets: readonly ShownSet[], place: number): number | null {
  const set = sets.find((s) => s.place === place);
  if (set === undefined) return null;
  return sets.filter((s) => s.exercise === set.exercise && s.place <= place).length;
}

export interface RecordRow {
  key: string;
  kind: string;
  where: string;
  value: string;
}

/** A new record as a row, of a workout just done: what it is, which exercise and set, and what it was. */
export const recordRow = (r: AfterRecord, done: readonly SavedSet[], units: Units): RecordRow => recordRowOf(r, placed(done), units);

/** A new record as a row: what it is, which exercise and set, and what it was. */
export function recordRowOf(r: AfterRecord, sets: readonly ShownSet[], units: Units): RecordRow {
  const name = r.exerciseName ?? r.exercise;
  const n = r.position === null ? null : setNumber(sets, r.position);
  const value =
    r.kind === "most_lifted" ? liftedWords(r.value, units)
    : r.kind === "heaviest" || r.kind === "best_estimated_1rm" ? weightWords(r.value, units)
    : r.kind === "longest_hold" ? holdWords(r.value)
    : repsWords(r.value);
  return { key: `${r.exercise}:${r.kind}:${String(r.position)}`, kind: KIND_WORDS[r.kind], where: n === null ? name : `${name} · set ${String(n)}`, value };
}

export interface SetRow {
  key: string;
  n: string;
  done: string;
  /** "of 10" where the set stopped short of its target; empty otherwise. */
  of: string;
  weight: string;
  pr: boolean;
  /** The set's own form score, "91"; empty where the camera did not judge it. */
  form: string;
}

export interface ExerciseBlock {
  key: string;
  exercise: string;
  name: string;
  kind: string;
  /** "3 sets · 1,445 kg lifted", and "· Form score 88" where the camera judged a set of it. */
  line: string;
  sets: SetRow[];
}

/** Every set done of a workout just done, from what the phone holds, its exercises named as they were at Start. */
export function exerciseBlocks(done: readonly SavedSet[], plan: readonly RunExercise[], records: readonly AfterRecord[], units: Units): ExerciseBlock[] {
  return blocksOf(
    placed(done),
    (exercise) => {
      const ex = plan.find((p) => p.exercise === exercise);
      return { name: ex?.name ?? exercise, kind: ex?.kind ?? "strength" };
    },
    records,
    units,
  );
}

/** Every set done, exercise by exercise in the order each was first done. A set that made a record is marked PR. An
 *  exercise twice in a workout is one block. `named` gives an exercise its name and its kind (for its picture). */
export function blocksOf(sets: readonly ShownSet[], named: (exercise: string) => { name: string; kind: string }, records: readonly AfterRecord[], units: Units): ExerciseBlock[] {
  const prAt = new Set(records.flatMap((r) => (r.position === null ? [] : [r.position])));
  const blocks = new Map<string, ExerciseBlock & { grams: number; scores: (number | null)[] }>();
  [...sets].sort((a, b) => a.place - b.place).forEach((s) => {
    let b = blocks.get(s.exercise);
    if (b === undefined) {
      b = { key: s.exercise, exercise: s.exercise, ...named(s.exercise), line: "", sets: [], grams: 0, scores: [] };
      blocks.set(s.exercise, b);
    }
    if (s.measuredIn === "reps" && s.weightGrams !== null) b.grams += s.done * s.weightGrams;
    b.scores.push(s.formScore);
    b.sets.push({
      key: String(s.place),
      n: String(b.sets.length + 1),
      done: doneWords(s.measuredIn, s.done),
      of: s.target !== null && s.done < s.target ? `of ${doneWords(s.measuredIn, s.target).replace(/ reps?$/, "")}` : "",
      weight: s.weightGrams === null ? "" : weightWords(s.weightGrams, units),
      pr: prAt.has(s.place),
      form: s.formScore === null ? "" : String(s.formScore),
    });
  });
  return [...blocks.values()].map(({ grams, scores, ...b }) => {
    const sets = `${String(b.sets.length)} ${b.sets.length === 1 ? "set" : "sets"}`;
    const form = exerciseFormScore(scores);
    const line = [sets, grams > 0 ? `${liftedWords(grams, units)} lifted` : null, form === null ? null : `Form score ${String(form)}`];
    return { ...b, line: line.filter((x) => x !== null).join(" · ") };
  });
}

/** "3 exercises · 8 sets". */
export function setsHeading(blocks: readonly ExerciseBlock[]): string {
  const sets = blocks.reduce((n, b) => n + b.sets.length, 0);
  return `${String(blocks.length)} ${blocks.length === 1 ? "exercise" : "exercises"} · ${String(sets)} ${sets === 1 ? "set" : "sets"}`;
}

export const WHEN_WORDS: Readonly<Record<AfterIdea["when"], string>> = { soon: "Within 30 minutes", meal: "Within 2 hours" };

/** "162 kcal · 19 g protein". */
export const ideaTotals = (idea: AfterIdea["idea"]): string => `${count(idea.totals.kcal)} kcal · ${String(Math.round(idea.totals.proteinG))} g protein`;

/** Under the stars: their word, and whether they are kept. `waits`: a press not yet on the server; `onPhone`: the workout
 *  itself is on the phone only (no internet). */
export function starWords(stars: number | null, waits: boolean, onPhone: boolean): string {
  if (stars === null) return "Tap a star";
  const word = EFFORT_WORDS[stars - 1] ?? "";
  if (onPhone) return `${word} · Saved on this phone`;
  return waits ? word : `${word} · Saved`;
}

export const starSay = (n: number): string => `${String(n)} of 5: ${EFFORT_WORDS[n - 1] ?? ""}`;

/** The water reminder (the old summary's), in the person's units. */
export const waterWords = (units: Units): string =>
  units === "imperial" ? "Drink about 500 ml (17 fl oz) of water in the next 30 minutes." : "Drink about 500 ml of water in the next 30 minutes.";
