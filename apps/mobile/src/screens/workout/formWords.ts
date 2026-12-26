import { formGrade, setFormScore, workoutFormScore, type ExerciseCamera, type HistoryFormCheck, type HistorySet, type SavedSet } from "@app/shared";
import { count } from "../dashboard/words";
import { idWords, namesLine } from "./pastWords";

// The words of a workout's form score (ROADMAP Stage 5 64b-ii-b, Kd's drawing of 2026-11-29): the box after the workout and
// on its page in History, and each set's own score. Pure.
//
// THE WORST THING HERE: a score or a grade for a workout the camera never judged (the old web showed a red "D, Keep
// practicing" for one), or good form said where the camera saw a mistake. A workout with no scored set has no box at all. The
// camera counts a mistake in a rep it refused too, and a refused rep has no score (round one, H1): so the mistakes are read
// from every set the camera judged, scored or not, and feedback is said only where every such set kept them. Since 65i-a an
// exercise with no mistake the camera checks has a score too, from how its reps held against the set's best: 100 is reps
// alike, not form a coach would praise (Kd's own wrong-form videos score it). So with no mistake seen the box says only that,
// never "great form", nor that the camera looked for mistakes and found none.

/** A set as the form box reads it: its exercise, its form score (null where no rep of it was scored), and what the camera
 *  saw (null where the camera did not judge it, or where that was not kept: nothing is then said of mistakes). */
export interface FormSet {
  exercise: string;
  score: number | null;
  check: HistoryFormCheck | null;
  /** Each scored rep's numbers, for the form report (65i-c); null where they were not kept. */
  numbers: HistorySet["quality"];
}

/** Whether the camera has something to say of the set: a rep it scored, a mistake it saw, or a rep too short to count. */
export const isJudged = (s: FormSet): boolean =>
  s.score !== null || Object.keys(s.check?.mistakes ?? {}).length > 0 || Object.keys(s.numbers?.short ?? {}).length > 0;

/** A set the phone holds of a workout just done: a camera set's score is the server's own rule (`setFormScore`), so the
 *  screen after the workout gives the number History will. A set by hand, by timer, in Follow along, or by the camera
 *  for an exercise it does not judge, has none. */
export function formSetOfSaved(s: SavedSet): FormSet {
  const summary = s.counted === "camera" ? (s.camera?.summary ?? null) : null;
  return {
    exercise: s.exercise,
    score: summary === null ? null : setFormScore(summary.repScores),
    // Kept with no rep scored too: every rep the camera refused for a mistake is in it (round one, H1).
    check: summary === null ? null : { repsJudged: summary.repScores.length, mistakes: summary.faultCounts },
    numbers: summary?.quality ?? null,
  };
}

/** A set of a workout read from History. */
export const formSetOfHistory = (s: HistorySet): FormSet => ({ exercise: s.exercise, score: s.formScore, check: s.formCheck, numbers: s.quality });

/** "Grade A · Great"; null for no score. */
export function gradeWords(score: number | null): string | null {
  const g = formGrade(score);
  return g === null ? null : `Grade ${g.grade} · ${g.word}`;
}

/** A mistake as the box names it: its camera file's name ("Leaning too far forward") and what to do ("Keep your chest
 *  up."), the coach's words or, for a rep the mistake refused, the words said then. */
export type MistakeOf = (exercise: string, mistake: string) => { name: string; line: string | null } | null;

/** The mistake's name and line in an exercise's camera file; null for one it does not hold. */
export function mistakeFrom(camera: ExerciseCamera | null, mistake: string): { name: string; line: string | null } | null {
  const m = camera?.mistakes.find((x) => x.id === mistake);
  if (m === undefined) return null;
  if (m.camera !== "checked") return { name: m.name, line: null };
  return { name: m.name, line: "words" in m.coach ? m.coach.words : (m.refused?.words ?? null) };
}

export interface MistakeRow {
  key: string;
  name: string;
  /** What to do, with the exercise's name before it where the workout judged more than one; null with no words. */
  line: string | null;
  /** "5 reps". */
  reps: string;
}

/** An exercise's row in the box (65i-c): pressed, its report opens. */
export interface FormRow {
  exercise: string;
  name: string;
  /** "3 sets · 34 reps". */
  line: string;
  /** Null where the camera counted no rep of it. */
  score: number | null;
}

export interface FormBoxWords {
  score: number;
  /** "Grade A · Great". */
  grade: string;
  /** With rows, "2 exercises · 5 sets with the camera"; without, "Squat · 3 sets with the camera", every set the camera judged; null
   *  where no set says so (an old import). */
  line: string | null;
  /** The exercises the camera judged, each opening its report, which says what the box said of mistakes before (65i-c; Kd's drawing
   *  `docs/design/phone/pages/form-report.webp`); null for a workout kept without its reps' numbers: the box is then as it was. */
  rows: FormRow[] | null;
  /** What the camera saw; null where it was not kept for every scored set, so nothing is said of mistakes, and where no set
   *  held two reps to compare. */
  feedback: { kind: "mistakes"; rows: MistakeRow[] } | { kind: "none"; words: string } | null;
}

/** The form box of a workout: its score and grade, the exercises and sets it judged, and the mistakes it saw, the most
 *  reps first. `score` is the workout's own (the phone works it out by the server's rule; History sends the server's);
 *  null, or outside 0 to 100, gives no box. */
export function formBox(score: number | null, sets: readonly FormSet[], nameOf: (exercise: string) => string, mistakeOf: MistakeOf): FormBoxWords | null {
  const grade = gradeWords(score);
  if (score === null || grade === null) return null;
  if (sets.some((s) => s.score !== null && s.numbers !== null)) {
    const judged = sets.filter(isJudged);
    const rows = rowsOf(judged, nameOf);
    const setsWord = `${count(judged.length)} ${judged.length === 1 ? "set" : "sets"} with the camera`;
    return { score, grade, line: rows.length === 1 ? setsWord : `${count(rows.length)} exercises · ${setsWord}`, rows, feedback: null };
  }
  // Every set the camera judged: scored, or with what it saw kept (a set whose every rep it refused has no score).
  const judged = sets.filter((s) => s.score !== null || s.check !== null);
  const exercises = [...new Set(judged.map((s) => s.exercise))];
  const names = exercises.map(nameOf);
  const setsWord = `${count(judged.length)} ${judged.length === 1 ? "set" : "sets"} with the camera`;
  const line = judged.length === 0 ? null : `${namesLine(names)} · ${setsWord}`;
  return { score, grade, line, rows: null, feedback: feedbackOf(judged, exercises.length > 1, nameOf, mistakeOf) };
}

function rowsOf(judged: readonly FormSet[], nameOf: (exercise: string) => string): FormRow[] {
  return [...new Set(judged.map((s) => s.exercise))].map((exercise) => {
    const own = judged.filter((s) => s.exercise === exercise);
    const reps = own.reduce((n, s) => n + (s.check?.repsJudged ?? s.numbers?.range.length ?? 0), 0);
    const setsWord = `${count(own.length)} ${own.length === 1 ? "set" : "sets"}`;
    return { exercise, name: nameOf(exercise), line: `${setsWord} · ${reps === 0 ? "no reps counted" : `${count(reps)} ${reps === 1 ? "rep" : "reps"}`}`, score: exerciseFormScore(own.map((s) => s.score)) };
  });
}

function feedbackOf(judged: readonly FormSet[], several: boolean, nameOf: (exercise: string) => string, mistakeOf: MistakeOf): FormBoxWords["feedback"] {
  if (judged.length === 0) return null;
  const checks: HistoryFormCheck[] = [];
  for (const s of judged) {
    if (s.check === null) return null;
    checks.push(s.check);
  }
  const seen = new Map<string, { exercise: string; mistake: string; reps: number; first: number }>();
  judged.forEach((s, i) => {
    for (const [mistake, reps] of Object.entries(s.check?.mistakes ?? {})) {
      const key = `${s.exercise}:${mistake}`;
      const was = seen.get(key);
      seen.set(key, { exercise: s.exercise, mistake, reps: (was?.reps ?? 0) + reps, first: was?.first ?? i });
    }
  });
  if (seen.size === 0) {
    if (judged.some((s) => s.score !== null && s.score < 100)) return { kind: "none", words: "Some reps did not match your best ones." };
    // One rep has no other to match. Never "every rep": a set's score is rounded, and one lower rep of a long set is lost in it.
    return checks.some((c) => c.repsJudged > 1) ? { kind: "none", words: "Your reps matched your best ones." } : null;
  }
  const rows = [...seen.entries()]
    .sort(([, a], [, b]) => b.reps - a.reps || a.first - b.first)
    .map(([key, m]) => {
      const own = mistakeOf(m.exercise, m.mistake);
      const words = own?.line ?? null;
      const line = several ? (words === null ? nameOf(m.exercise) : `${nameOf(m.exercise)} · ${words}`) : words;
      return { key, name: own?.name ?? idWords(m.mistake), line, reps: `${count(m.reps)} ${m.reps === 1 ? "rep" : "reps"}` };
    });
  return { kind: "mistakes", rows };
}

/** The colour a form score is lit in, by its grade, as the old web coloured it (round one, L1): green for A+ and A, amber for
 *  B and C, red for D. */
export function gradeLight(score: number): "ledGreen" | "ledAmber" | "ledRed" {
  const g = formGrade(score);
  if (g === null || g.least >= 80) return "ledGreen";
  return g.least >= 60 ? "ledAmber" : "ledRed";
}

/** An exercise's form score across its sets in a workout, the workout's own rule; null with none scored. */
export const exerciseFormScore = (scores: readonly (number | null)[]): number | null => workoutFormScore(scores);
