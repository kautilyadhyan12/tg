// Weekly challenges (ROADMAP 35b): which three a person gets for a week, and how far
// along each is. Pure: facts in, answers out, no I/O and no clock.
//
// Rebuilt from the old backend's list (challenges.py), with its targets and its mix by
// fitness level; the XP is Kd's of 2026-12-23 (ROADMAP 45a). What differs, by Kd's yes on 2026-10-14: the week is the
// person's own; no coach challenge (the coach is not in the phone app); the form
// challenges only for somebody who has used the camera lately; the calorie ones only for
// somebody whose weight is known (no weight, no calories); Safe mode gets only the gentle
// ones; two challenges in a week never count the same thing; a workout count is a count
// of days, and meals are days with food logged, so seven workouts in one evening are not
// "every day this week". Safe mode pauses the week's challenges not yet done: a paused
// one pays nothing for that week, even after clearance, and one already done keeps its XP.
import { createHash } from "node:crypto";
import type {
  WeeklyChallenge,
  WeeklyChallengeCode,
  WeeklyChallengeDifficulty,
  WeeklyChallengeMeasure,
} from "@app/shared";
import { addDays, mondayOf } from "./streak.js";

export interface ChallengeTemplate {
  code: WeeklyChallengeCode;
  measure: WeeklyChallengeMeasure;
  target: number;
  difficulty: WeeklyChallengeDifficulty;
  xp: number;
}

const XP: Record<WeeklyChallengeDifficulty, number> = { easy: 100, medium: 150, hard: 250 };

const ALL: readonly Omit<ChallengeTemplate, "xp">[] = [
  { code: "train_days_3", measure: "training_days", target: 3, difficulty: "easy" },
  { code: "train_days_5", measure: "training_days", target: 5, difficulty: "medium" },
  { code: "train_days_6", measure: "training_days", target: 6, difficulty: "hard" },
  { code: "train_days_7", measure: "training_days", target: 7, difficulty: "hard" },
  { code: "burn_kcal_1500", measure: "kcal_burned", target: 1500, difficulty: "easy" },
  { code: "burn_kcal_3000", measure: "kcal_burned", target: 3000, difficulty: "medium" },
  { code: "train_minutes_120", measure: "training_minutes", target: 120, difficulty: "easy" },
  { code: "train_minutes_300", measure: "training_minutes", target: 300, difficulty: "hard" },
  { code: "form_80_workouts_3", measure: "form_80_workouts", target: 3, difficulty: "medium" },
  { code: "form_90_workouts_3", measure: "form_90_workouts", target: 3, difficulty: "hard" },
  { code: "families_3", measure: "families", target: 3, difficulty: "easy" },
  { code: "families_5", measure: "families", target: 5, difficulty: "medium" },
  { code: "food_days_5", measure: "food_days", target: 5, difficulty: "easy" },
  { code: "food_days_7", measure: "food_days", target: 7, difficulty: "medium" },
];
const EVERY: readonly ChallengeTemplate[] = ALL.map((c) => ({ ...c, xp: XP[c.difficulty] }));

/** The ones a week can be given. Training on all 7 days is not: it pays for never resting (Kd, 2026-12-30). A week that
 *  was given it before is still measured. */
export const CHALLENGES: readonly ChallengeTemplate[] = EVERY.filter((c) => c.code !== "train_days_7");

/** Safe mode's two: training days, a consistency goal that goals keep on in Safe mode,
 *  and logging food. Nothing that asks for more effort. */
export const SAFE_MODE_CHALLENGES: readonly WeeklyChallengeCode[] = ["train_days_3", "food_days_5"];

/** Every other challenge is paused while Safe mode is on. */
export const pausedBySafeMode = (code: WeeklyChallengeCode): boolean => !SAFE_MODE_CHALLENGES.includes(code);

const BY_CODE = new Map(EVERY.map((c) => [c.code, c]));

export function challengeOf(code: WeeklyChallengeCode): ChallengeTemplate {
  const found = BY_CODE.get(code);
  if (found === undefined) throw new Error(`no weekly challenge ${code}`);
  return found;
}

export type FitnessLevel = "beginner" | "intermediate" | "advanced";

export interface PickInput {
  userId: string;
  /** Monday, 'YYYY-MM-DD', in the person's own time zone. */
  weekStart: string;
  /** Unanswered is picked as a beginner, as the old app did. */
  fitnessLevel: FitnessLevel | null;
  safeMode: boolean;
  weightKnown: boolean;
  /** A workout the camera scored in the last 28 days. */
  usedCamera: boolean;
}

/** challenges.py's mix, hardest first so the hard ones are never crowded out by a
 *  medium that counts the same thing. */
const MIX: Record<FitnessLevel, readonly WeeklyChallengeDifficulty[]> = {
  beginner: ["medium", "easy", "easy"],
  intermediate: ["hard", "medium", "easy"],
  advanced: ["hard", "hard", "medium"],
};

const order = (seed: string, code: string): string =>
  createHash("sha256").update(`${seed}:${code}`).digest("hex");

/** The week's challenges, the same for the same person, week and answers. */
export function pickChallenges(input: PickInput): WeeklyChallengeCode[] {
  if (input.safeMode) return [...SAFE_MODE_CHALLENGES];
  const offered = CHALLENGES.filter(
    (c) =>
      (input.weightKnown || c.measure !== "kcal_burned") &&
      (input.usedCamera || (c.measure !== "form_80_workouts" && c.measure !== "form_90_workouts")),
  );
  const seed = `${input.userId}:${input.weekStart}`;
  const shuffled = [...offered].sort((a, b) => (order(seed, a.code) < order(seed, b.code) ? -1 : 1));
  const picked: ChallengeTemplate[] = [];
  const free = (c: ChallengeTemplate) => !picked.some((p) => p.measure === c.measure || sameKind(p, c));
  for (const difficulty of MIX[input.fitnessLevel ?? "beginner"]) {
    const next = shuffled.find((c) => c.difficulty === difficulty && free(c));
    if (next !== undefined) picked.push(next);
  }
  // A level whose pool ran short is topped up from whatever counts something new.
  for (const c of shuffled) {
    if (picked.length >= 3) break;
    if (free(c)) picked.push(c);
  }
  return picked.map((c) => c.code);
}

/** Both form challenges count camera-scored workouts: one week never asks for both. */
function sameKind(a: ChallengeTemplate, b: ChallengeTemplate): boolean {
  const form = (m: WeeklyChallengeMeasure) => m === "form_80_workouts" || m === "form_90_workouts";
  return form(a.measure) && form(b.measure);
}

/** One week's facts, from the person's own saved workouts and meals. */
export interface WeekFacts {
  trainingDays: number;
  kcalBurned: number;
  trainingMinutes: number;
  form80Workouts: number;
  form90Workouts: number;
  families: number;
  foodDays: number;
}

export const NO_FACTS: WeekFacts = {
  trainingDays: 0,
  kcalBurned: 0,
  trainingMinutes: 0,
  form80Workouts: 0,
  form90Workouts: 0,
  families: 0,
  foodDays: 0,
};

const FACT: Record<WeeklyChallengeMeasure, keyof WeekFacts> = {
  training_days: "trainingDays",
  kcal_burned: "kcalBurned",
  training_minutes: "trainingMinutes",
  form_80_workouts: "form80Workouts",
  form_90_workouts: "form90Workouts",
  families: "families",
  food_days: "foodDays",
};

export function measureChallenge(code: WeeklyChallengeCode, facts: WeekFacts, held: boolean): WeeklyChallenge {
  const c = challengeOf(code);
  const current = Math.max(0, Math.floor(facts[FACT[c.measure]]));
  return {
    code: c.code,
    measure: c.measure,
    difficulty: c.difficulty,
    target: c.target,
    current,
    done: current >= c.target,
    xp: c.xp,
    held: held ? { code: "safe_mode" } : null,
  };
}

/** The week's challenges Safe mode pauses now: one already paused stays paused, and any
 *  other but the gentle two is paused unless it is already done, so nobody loses XP for
 *  answering the health question. */
export function codesToHold(
  codes: readonly WeeklyChallengeCode[],
  heldCodes: readonly WeeklyChallengeCode[],
  facts: WeekFacts,
): WeeklyChallengeCode[] {
  return codes.filter((c) => heldCodes.includes(c) || (pausedBySafeMode(c) && !measureChallenge(c, facts, false).done));
}

export interface ChallengeWeek {
  weekStart: string;
  codes: readonly WeeklyChallengeCode[];
  /** Paused by Safe mode in this week. */
  heldCodes: readonly WeeklyChallengeCode[];
}

/** The done challenges over every week the person was given some, and their XP. A done challenge
 *  pays once, because the total is worked out again from the weeks, never added to; a
 *  challenge Safe mode paused counts and pays nothing for its week. */
export function challengesDone(weeks: readonly ChallengeWeek[], factsByWeek: ReadonlyMap<string, WeekFacts>): { done: number; xp: number } {
  const total = { done: 0, xp: 0 };
  for (const week of weeks) {
    const facts = factsByWeek.get(week.weekStart) ?? NO_FACTS;
    for (const code of week.codes) {
      const m = measureChallenge(code, facts, week.heldCodes.includes(code));
      if (!m.done || m.held !== null) continue;
      total.done += 1;
      total.xp += m.xp;
    }
  }
  return total;
}

/** The Monday and the Sunday of the week `day` is in. */
export function weekOf(day: string): { weekStart: string; weekEnd: string } {
  const weekStart = mondayOf(day);
  return { weekStart, weekEnd: addDays(weekStart, 6) };
}
