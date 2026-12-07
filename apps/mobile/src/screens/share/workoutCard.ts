// What a workout's share card says (ROADMAP Stage 5 39b; Kd's drawing, `rulings/2026-12-06-39-share-plan.md`): its time
// always, then the exercises, the sets, the weight lifted, the calories and the form score, each only where the workout
// keeps it; the record that fell, in gold; the muscles it worked on the app's own figure; and, for its own card, every
// exercise with its sets. Read from the saved workout the past workout's page reads, so every number is that page's. Pure.
//
// THE WORST THING HERE: a card that says something false about a person's workout, above all a form score on a workout
// counted by hand (Kd, 2026-12-06: *"in manual counting form score will not be there"*), or a record that did not fall.
import { formGrade, recordValues, type AfterRecord, type HistorySet, type HistoryWorkout, type PhoneLibraryEntry, type RecordKind } from "@app/shared";
import { litMuscles } from "../../library/figure";
import { holdWords, weightWords, wholeWeight, type Units } from "../../library/records";
import { count } from "../dashboard/words";
import { workoutName } from "../progress/calendarRules";
import { liftedWords } from "../workout/afterWords";
import { serverFirst, type Named } from "../workout/pastWords";
import { clock } from "../workout/words";
import { cardDay, type CardFacts, type CardListRow, type CardNumber } from "./card";

/** The lines the whole workout's card has room for (Kd's drawing lists twenty). Past them, the last line says how many
 *  more. */
export const LIST_ROWS_MOST = 20;
/** Past this many sets of one exercise, their reps are not listed one by one: "6 sets · 60 kg". */
const SETS_LISTED_MOST = 4;

// The record a card names, the most to tell first: a heavier lift, more reps, a longer hold, more lifted in all; the
// estimated one-rep max last, being an estimate.
const RECORD_ORDER: readonly RecordKind[] = ["heaviest", "most_reps", "longest_hold", "most_lifted", "best_estimated_1rm"];

const setCount = (n: number): string => `${count(n)} ${n === 1 ? "set" : "sets"}`;
const repsWords = (n: number): string => `${count(n)} ${n === 1 ? "rep" : "reps"}`;

/** "Bench Press 60 kg", "Push-up 25 reps", "Plank 1:30": what a record was, in the words of the workout's page. */
function recordWhat(r: AfterRecord, name: string, units: Units): string {
  switch (r.kind) {
    case "heaviest":
      return `${name} ${weightWords(r.value, units)}`;
    case "most_reps":
      return `${name} ${repsWords(r.value)}`;
    case "longest_hold":
      return `${name} ${holdWords(r.value)}`;
    case "most_lifted":
      return `${name} ${liftedWords(r.value, units)} lifted`;
    case "best_estimated_1rm":
      return `${name} ${weightWords(r.value, units)} one-rep max (estimate)`;
  }
}

/** The record's line: the one that tells the most (the heaviest lift that fell first), and how many more the workout's page
 *  lists. "New record: Bench Press 60 kg"; "New records: Bench Press 60 kg and 2 more"; null with none. */
export function workoutRecordLine(records: readonly AfterRecord[], nameOf: (exercise: string) => string, units: Units): string | null {
  const best = [...records].sort((a, b) => RECORD_ORDER.indexOf(a.kind) - RECORD_ORDER.indexOf(b.kind) || b.value - a.value || (a.position ?? 0) - (b.position ?? 0))[0];
  if (best === undefined) return null;
  const what = recordWhat(best, nameOf(best.exercise), units);
  return records.length === 1 ? `New record: ${what}` : `New records: ${what} and ${count(records.length - 1)} more`;
}

/** An exercise's sets in one short line, as a gym log writes them: "4 × 8 · 60 kg" when every set was the same; "10, 8, 6 ·
 *  60 kg" when the reps changed at one weight; "3 sets · up to 70 kg" when the weight changed; "6 sets · up to 12 reps"
 *  past four sets of changing reps. Every number is one a set holds. */
export function setsLine(sets: readonly HistorySet[], units: Units): string {
  const first = sets[0];
  if (first === undefined) return "";
  const n = sets.length;
  const { measuredIn } = first;
  // An exercise done both ways in one workout (never offered, but kept as sent): its sets, no more.
  if (sets.some((s) => s.measuredIn !== measuredIn)) return setCount(n);
  const done = (v: number): string => (measuredIn === "time" ? holdWords(v) : count(v));
  const most = Math.max(...sets.map((s) => s.done));
  const weights = new Set(sets.map((s) => s.weightGrams));
  if (weights.size > 1) {
    const heaviest = Math.max(...sets.flatMap((s) => (s.weightGrams === null ? [] : [s.weightGrams])));
    return `${setCount(n)} · up to ${weightWords(heaviest, units)}`;
  }
  const weight = first.weightGrams === null ? "" : ` · ${weightWords(first.weightGrams, units)}`;
  if (sets.every((s) => s.done === first.done)) return `${String(n)} × ${done(first.done)}${weight}`;
  if (n <= SETS_LISTED_MOST) return `${sets.map((s) => done(s.done)).join(", ")}${weight}`;
  if (weight !== "") return `${setCount(n)}${weight}`;
  return `${setCount(n)} · up to ${measuredIn === "time" ? holdWords(most) : repsWords(most)}`;
}

/** Every exercise of the workout, in the order each was first done (an exercise done twice is one line), with its sets in
 *  the order done: the order of the page's own list. */
function exercisesOf(w: HistoryWorkout): { exercise: string; sets: HistorySet[] }[] {
  const byExercise = new Map<string, HistorySet[]>();
  for (const s of [...w.sets].sort((a, b) => a.position - b.position)) {
    const sets = byExercise.get(s.exercise) ?? [];
    sets.push(s);
    byExercise.set(s.exercise, sets);
  }
  return [...byExercise].map(([exercise, sets]) => ({ exercise, sets }));
}

/** Every set's weight times its reps, added up, in grams: sets in reps that carry a weight, as the page's "1,445 kg
 *  lifted" adds them. */
export const liftedGrams = (sets: readonly HistorySet[]): number =>
  sets.reduce((sum, s) => sum + (s.measuredIn === "reps" && s.weightGrams !== null ? s.done * s.weightGrams : 0), 0);

/** A saved workout's card: its numbers as the workout's page shows them, each only where the workout keeps it. `named`
 *  names an exercise the server does not, as the page does (`serverFirst`). */
export function workoutCardFacts(w: HistoryWorkout, named: Named, units: Units): CardFacts {
  const name = serverFirst(named, new Map(w.sets.map((s) => [s.exercise, s.exerciseName])));
  const nameOf = (exercise: string): string => name(exercise).name;
  const exercises = exercisesOf(w);
  const sets = w.sets.length;
  const numbers: CardNumber[] = [
    { key: "exercises", value: count(exercises.length), word: exercises.length === 1 ? "Exercise" : "Exercises", name: "Exercises" },
    { key: "sets", value: count(sets), word: sets === 1 ? "Set" : "Sets", name: "Sets" },
  ];
  const [lifted, unit] = wholeWeight(liftedGrams(w.sets), units);
  if (Number(lifted) > 0) numbers.push({ key: "lifted", value: count(Number(lifted)), word: `${unit} lifted`, name: "Weight lifted" });
  if (w.kcalPoint !== null && w.kcalPoint > 0) numbers.push({ key: "kcal", value: count(w.kcalPoint), word: "Kcal", name: "Calories" });
  // The workout's score as the server keeps it, the one its page shows: none for a workout the camera did not judge.
  const grade = formGrade(w.formScore);
  if (w.formScore !== null && grade !== null) numbers.push({ key: "form", value: `${String(w.formScore)} · ${grade.grade}`, word: "Form score", name: "Form score" });
  // The time always, as the page's wall timer: a workout saved before its time was kept leads with its sets instead.
  const first = w.durationMs === null ? { value: count(sets), word: sets === 1 ? "Set" : "Sets" } : { value: clock(w.durationMs), word: "Time" };
  const records = recordValues(w);
  const withRecord = new Set(records.map((r) => r.exercise));
  const rows: CardListRow[] = exercises.map((e) => ({ key: e.exercise, name: nameOf(e.exercise), amount: setsLine(e.sets, units), record: withRecord.has(e.exercise) }));
  const listed = rows.length > LIST_ROWS_MOST ? rows.slice(0, LIST_ROWS_MOST - 1) : rows;
  return {
    title: workoutName(w.name),
    day: cardDay(new Date(w.startedAt)),
    first,
    numbers: w.durationMs === null ? numbers.filter((n) => n.key !== "sets") : numbers,
    record: workoutRecordLine(records, nameOf, units),
    list: { rows: listed, more: rows.length - listed.length, records: records.length },
  };
}

/** A muscle lit on the card's figure: worked hard (main) or also worked. A muscle that only keeps the body steady is not
 *  lit, as Kd's drawing lights only these two. */
export type CardLit = ReadonlyMap<string, "main" | "also">;

/** The muscles the workout worked, from the Library kept on the phone: each lit by the strongest way any of its exercises
 *  works it. An exercise the Library does not hold lights nothing; never a muscle it did not work. */
export function workoutLit(w: Pick<HistoryWorkout, "sets">, library: readonly PhoneLibraryEntry[]): CardLit {
  const done = new Set(w.sets.map((s) => s.exercise));
  const lit = new Map<string, "main" | "also">();
  for (const entry of library) {
    if (!done.has(entry.id)) continue;
    for (const [muscle, how] of litMuscles(entry.muscles)) {
      if (how === "main") lit.set(muscle, "main");
      else if (how === "also" && !lit.has(muscle)) lit.set(muscle, "also");
    }
  }
  return lit;
}
