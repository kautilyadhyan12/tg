import type { ExerciseCamera, ExerciseForm, HistorySet, Movement } from "@app/shared";
import { partOfRead, partOfMeasure, PART_WORDS, type BodyPart } from "../../camera/bodyParts";
import { count } from "../dashboard/words";
import { exerciseFormScore, gradeWords, isJudged, mistakeFrom, type FormSet } from "./formWords";
import { idWords } from "./pastWords";

// An exercise's form report (spec Part 2 §13.10.4 and §13.10.15; ROADMAP 65i-c, Kd's drawing
// docs/design/phone/pages/form-report.webp): each set's reps, how they held, what stood out, what to do next time. One function
// for the workout just done and for one opened from History, so both say the same. Pure.
//
// THE WORST THING HERE: a good rep called poor, or a number the camera never measured. So everything said comes from the very
// numbers the score was made of (`SetNumbers`), a rep is told of only where its own part lost something, what was not measured
// (null) is neither drawn, nor counted, nor said, and with nothing to say the report says that every rep matched.

export type RepNumbers = NonNullable<HistorySet["quality"]>;

/** A rep as its wave is drawn. `depth` and `back`, shares of the set's best out of 100, and the times are null where the camera did
 *  not measure them; `back` also where it is not compared (a set's last rep). */
export interface Wave {
  readonly score: number;
  readonly depth: number | null;
  readonly back: number | null;
  readonly at: number;
  readonly outMs: number | null;
  readonly backMs: number | null;
}

export interface ReportSet {
  /** Its number among all the exercise's sets in the workout, as the Sets tab numbers them. */
  readonly n: number;
  readonly reps: number;
  readonly score: number | null;
  /** Null for a set kept without its reps' numbers: its score alone is shown. */
  readonly waves: readonly Wave[] | null;
}

export type ReportPart = "range" | "tempo" | "stability" | "technique";
export const REPORT_PARTS: Readonly<Record<ReportPart, string>> = { range: "Range", tempo: "Tempo", stability: "Stability", technique: "Technique" };

/** How many of the reps compared on a part held it. */
export interface Held {
  readonly part: ReportPart;
  readonly held: number;
  readonly of: number;
}

/** A line of "What stood out": a few words and where. "good": nothing did; "note": it lowered nothing and is nothing to put right (a slower
 *  finish, as of reps paused on purpose; round one, L7). */
export interface StoodRow {
  readonly key: string;
  readonly what: string;
  readonly where: string;
  readonly tone: "fault" | "note" | "good";
}

/** A tag on the exercise's picture: what the camera looked at, and whether every rep held it. */
export interface ReportTag {
  readonly key: "range" | "stability" | "mistake";
  readonly label: string;
  readonly part: BodyPart;
  readonly good: boolean;
}

export interface FormReport {
  readonly score: number | null;
  /** "Grade A · Great"; "No form score" where the camera counted no rep. */
  readonly grade: string;
  /** "3 sets · 34 reps with the camera". */
  readonly line: string;
  readonly sets: readonly ReportSet[];
  /** The reps the sets' numbers hold: "How your 34 reps held". */
  readonly reps: number;
  readonly held: readonly Held[];
  readonly stood: readonly StoodRow[];
  readonly next: string | null;
  readonly tags: readonly ReportTag[];
  /** Some rep's furthest point was not seen: its mark is explained under the waves. */
  readonly unseen: boolean;
}

/** What an exercise's own files say, for the report. */
export interface ReportFiles {
  readonly movement: Movement | null;
  readonly camera: ExerciseCamera | null;
}

interface RangeWords {
  /** `by`: "19%". */
  readonly said: (by: string) => string;
  readonly next: string;
}
const DEEP: RangeWords = { said: (by) => `${by} less deep`, next: "Take every rep as deep as your best ones." };
const LOWERED: RangeWords = { said: (by) => `Lowered ${by} less`, next: "Lower the weight as far as you did in your best reps." };
const PRESSED: RangeWords = { said: (by) => `Pressed ${by} less`, next: "Press as high as you did in your best reps." };
const PULLED: RangeWords = { said: (by) => `Pulled ${by} less`, next: "Pull the weight as high as you did in your best reps." };
const ROWED: RangeWords = { said: (by) => `Pulled ${by} less`, next: "Pull your elbows back as far as you did in your best reps." };
const PULLED_DOWN: RangeWords = { said: (by) => `Pulled ${by} less`, next: "Pull the bar down as far as you did in your best reps." };
const RAISED: RangeWords = { said: (by) => `Went up ${by} less`, next: "Finish every rep as high as your best ones." };
const HINGED: RangeWords = { said: (by) => `Bent ${by} less`, next: "Push your hips back as far as you did in your best reps." };
/** For an exercise a newer server knows and this copy of the app does not. */
const ANY: RangeWords = { said: (by) => `Went ${by} less far`, next: "Take every rep as far as your best ones." };

/** A rep that went less far than the set's best, by movement: true of every exercise on it and never against its own steps (a
 *  deadlift goes only as low as the back stays flat). "Your best ones", never "your first ones": the first rep is sometimes the
 *  short one (two of Kd's lungers). The other end's words are in the movement's file (`quality.back`). */
export const RANGE_WORDS: Readonly<Record<string, RangeWords>> = {
  squat: DEEP,
  lunge: DEEP,
  "squat-jack": DEEP,
  "squat-jump": DEEP,
  thruster: DEEP,
  deadlift: { said: LOWERED.said, next: "Lower the weight as far as in your best reps, with your back flat." },
  "good-morning": { said: HINGED.said, next: "Bend as far as you did in your best reps, with your back flat." },
  "hip-extension": { said: LOWERED.said, next: "Lower as far as you did in your best reps, with your back flat." },
  swing: HINGED,
  "kettlebell-snatch": HINGED,
  "bench-press": LOWERED,
  "triceps-extension": LOWERED,
  "chest-fly": { said: (by) => `Opened ${by} less`, next: "Open your arms as wide as you did in your best reps." },
  "machine-fly": { said: (by) => `Closed ${by} less`, next: "Bring your hands together on every rep." },
  "machine-press": { said: (by) => `Pressed ${by} less`, next: "Push as far as you did in your best reps." },
  dip: { said: LOWERED.said, next: "Lower yourself as far as you did in your best reps." },
  "leg-raise": { said: (by) => `Raised ${by} less`, next: "Raise your legs as high as you did in your best reps." },
  "reverse-crunch": { said: (by) => `Curled ${by} less`, next: "Curl your hips up as far as you did in your best reps." },
  "bent-over-row": ROWED,
  "seated-row": ROWED,
  "leg-extension": { said: (by) => `Straightened ${by} less`, next: "Straighten your legs as far as you did in your best reps." },
  "leg-press": { said: (by) => `Pushed ${by} less`, next: "Push as far as you did in your best reps." },
  "lying-leg-curl": { said: (by) => `Curled ${by} less`, next: "Curl your heels as far as you did in your best reps." },
  "standing-leg-curl": { said: (by) => `Curled ${by} less`, next: "Curl your heel as far as you did in your best reps." },
  "lat-pulldown": PULLED_DOWN,
  "straight-arm-pulldown": PULLED_DOWN,
  "face-pull": { said: (by) => `Pulled ${by} less`, next: "Pull the rope as close to your face as in your best reps." },
  halo: { said: (by) => `Circled ${by} less`, next: "Take the weight all the way around your head every time." },
  "pass-through": { said: (by) => `Went ${by} less far`, next: "Take the pipe as far behind you as in your best reps." },
  "reverse-fly": { said: (by) => `Raised ${by} less`, next: "Raise your arms as high as you did in your best reps." },
  curl: { said: (by) => `Curled ${by} less`, next: "Curl as high as you did in your best reps." },
  "front-raise": { said: (by) => `Raised ${by} less`, next: "Raise the weight as high as you did in your best reps." },
  "overhead-press": PRESSED,
  "sots-press": PRESSED,
  "push-press": RAISED,
  "clean-and-jerk": RAISED,
  clean: PULLED,
  snatch: RAISED,
  "squat-snatch": RAISED,
  "snatch-balance": DEEP,
  burpee: { said: (by) => `Went down ${by} less`, next: "Go down as far as you did in your best reps." },
  "high-pull": PULLED,
  "calf-raise": { said: (by) => `Rose ${by} less`, next: "Rise as high as you did in your best reps." },
  "hip-thrust": { said: (by) => `Lifted ${by} less`, next: "Lift your hips as high as you did in your best reps." },
  "sit-up": { said: (by) => `Sat up ${by} less`, next: "Sit up as far as you did in your best reps." },
  "step-up": { said: (by) => `Stepped up ${by} less`, next: "Stand all the way up on the box every time." },
};

const RUSHED = { said: "Rushed", next: "Keep the same pace on every rep." };
const MOVED = { said: "Moved more", next: "Keep the rest of your body still." };
const NOT_BACK = { said: "Not all the way back", next: "Come back as far as in your best reps every time." };

/** A part of a rep holds from this up. Under it a rep is told of; over it the loss is inside what the camera itself misreads: of 3,010 runs
 *  of proper sets under its replays 10 moved the score by more than 5 points (§13.10.12), and a lunger's first rep that lost 2 was being
 *  told "16% less deep" under a score of 99 (round one, H1). */
export const HOLDS = 95;

/** At most this many lines of what stood out. */
export const STOOD_MOST = 3;
/** A slower finish is told from the set's first and last three reps, both whole, never the same ones: by a quarter and by half a
 *  second, past what the camera itself misreads of a rep's time (95 in 100 within 0.2 s, §13.10.1; the few movements it reads
 *  worse are past a quarter only by more). */
const ENDS = 3;
const SLOWER_BY = 1.25;
const SLOWER_MS = 500;
/** With fewer whole reps than this in a set the engine compares no pace, and with no more than this none is held against what stayed
 *  still (`quality.ts` PACE_FROM, FIRST_REPS). */
const COMPARED_FROM = 3;
/** The set's first reps, that its others are held to (`quality.ts`). */
const FIRST_REPS = 3;

/** A rep's score: its lowest part, as the engine scores it (`qualityOf`). */
const scoreAt = (q: RepNumbers, i: number): number => Math.min(q.range[i] ?? 100, q.tempo[i] ?? 100, q.stability?.[i] ?? 100, q.technique?.[i] ?? 100);
const timeAt = (q: RepNumbers, i: number): number | null => {
  const [out, back] = [q.outMs[i] ?? null, q.backMs[i] ?? null];
  return out === null || back === null ? null : out + back;
};
const repsOf = (q: RepNumbers): number[] => q.range.map((_, i) => i);
const middle = (values: readonly number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  return ((s[Math.floor((s.length - 1) / 2)] ?? 0) + (s[Math.ceil((s.length - 1) / 2)] ?? 0)) / 2;
};
const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;

/** Which end of a rep that lost range was short, by how much of its room each end is past: `range` is the lower of what the two give
 *  (§13.10.14). Null where neither was measured, so nothing is said of it. */
function shortEnd(q: RepNumbers, i: number, files: ReportFiles): "out" | "back" | null {
  const past = (share: number | null, room: number): number | null => (share === null ? null : (1 - room - share / 100) / (0.5 - room));
  const out = past(q.depth[i] ?? null, files.movement?.quality.range.room ?? 0.1);
  const back = past(q.back?.[i] ?? null, files.movement?.quality.back?.room ?? 0.1);
  if (out === null) return back === null ? null : "back";
  return back !== null && back > out ? "back" : "out";
}

/** "Set 2, reps 8 to 12"; "Rep 4" where the exercise had one set. `rest`: said as from where it began, once it goes on to the set's
 *  end ("Set 3, from rep 8"). */
export function whereWords(set: number | null, reps: readonly number[], last: number, rest = false): string {
  const [first, end] = [reps[0] ?? 1, reps[reps.length - 1] ?? 1];
  const run = end - first + 1 === reps.length;
  const which =
    reps.length === 1 ? `rep ${String(first)}`
    : run && rest && end === last ? `from rep ${String(first)}`
    : run ? `reps ${String(first)} to ${String(end)}`
    : reps.length === 2 ? `reps ${String(first)} and ${String(end)}`
    : `${count(reps.length)} reps`;
  return set === null ? `${which.charAt(0).toUpperCase()}${which.slice(1)}` : `Set ${String(set)}, ${which}`;
}

const secondsWords = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
const repsWords = (n: number): string => `${count(n)} ${n === 1 ? "rep" : "reps"}`;

/** How far a rep is drawn to come back: all the way wherever its movement asks no more of it (`quality.back`'s room, which proper reps
 *  differ by), so that a wave is drawn stopping short only where the score found it so (round one, L5). */
const backShown = (back: number | null, files: ReportFiles): number | null => (back !== null && back >= 100 * (1 - (files.movement?.quality.back?.room ?? 0.1)) ? 100 : back);

/** What the exercise's reps lost in one way, over the workout: where, and what it cost them. */
interface Loss {
  readonly key: string;
  cost: number;
  readonly inSet: Map<number, { cost: number; readonly reps: number[]; readonly short: number[] }>;
}

interface Told extends StoodRow {
  readonly next: string | null;
}

/** The exercise's report from the workout's sets, every one of them in the order done; null where the camera judged none of it. */
export function reportOf(exercise: string, workout: readonly FormSet[], files: ReportFiles): FormReport | null {
  const own = workout.filter((s) => s.exercise === exercise);
  const judged = own.flatMap((s, i) => (isJudged(s) ? [{ ...s, n: i + 1 }] : []));
  if (judged.length === 0) return null;
  const score = exerciseFormScore(judged.map((s) => s.score));
  const scored = judged.reduce((n, s) => n + (s.check?.repsJudged ?? s.numbers?.range.length ?? 0), 0);
  const sets = judged.map((s): ReportSet => {
    const q = s.numbers;
    return {
      n: s.n,
      reps: s.check?.repsJudged ?? q?.range.length ?? 0,
      score: s.score,
      waves: q === null || q.range.length === 0 ? null : repsOf(q).map((i) => ({ score: scoreAt(q, i), depth: q.depth[i] ?? null, back: backShown(q.back?.[i] ?? null, files), at: q.at[i] ?? 0, outMs: q.outMs[i] ?? null, backMs: q.backMs[i] ?? null })),
    };
  });
  const held = heldOf(judged.flatMap((s) => s.numbers ?? []), files);
  const told = toldOf(judged, own.length > 1, files);
  const shown = told.slice(0, STOOD_MOST);
  const quiet = shown.length > 0 ? null : quietRow(judged, held);
  return {
    score,
    grade: gradeWords(score) ?? "No form score",
    line: `${count(judged.length)} ${judged.length === 1 ? "set" : "sets"} · ${scored === 0 ? "no reps counted" : `${repsWords(scored)} with the camera`}`,
    sets,
    reps: judged.reduce((n, s) => n + (s.numbers?.range.length ?? 0), 0),
    held,
    stood: quiet === null ? shown.map(({ key, what, where, tone }) => ({ key, what, where, tone })) : [quiet],
    next: shown.find((t) => t.next !== null)?.next ?? null,
    tags: tagsOf(judged, held, files),
    unseen: sets.some((s) => s.waves?.some((w) => w.depth === null) === true),
  };
}

/** Each part's reps held, of those that were compared with others: never a rep the camera did not measure, nor a set too short to
 *  compare. A part with none is left out, and Technique where the camera checked no mistake. Where each rep may be one side's (a lunge's
 *  front leg, a curl's arm) a rep is compared with its own side's alone, and which was whose is not kept: a set is then compared only once
 *  it has reps enough for both sides taking turns (round one, L2). */
function heldOf(sets: readonly RepNumbers[], files: ReportFiles): Held[] {
  const sides = files.movement?.counting === "one side at a time" || files.movement?.drive.sides !== undefined ? 2 : 1;
  const parts: Record<ReportPart, { held: number; of: number }> = { range: { held: 0, of: 0 }, tempo: { held: 0, of: 0 }, stability: { held: 0, of: 0 }, technique: { held: 0, of: 0 } };
  const add = (part: ReportPart, value: number | null | undefined): void => {
    if (value === null || value === undefined) return;
    parts[part].of += 1;
    if (value >= HOLDS) parts[part].held += 1;
  };
  for (const q of sets) {
    const reps = repsOf(q);
    const went = reps.filter((i) => (q.depth[i] ?? null) !== null || (q.back?.[i] ?? null) !== null);
    const whole = reps.filter((i) => timeAt(q, i) !== null);
    if (went.length > 2 * sides - 1) for (const i of went) add("range", q.range[i]);
    if (whole.length >= COMPARED_FROM) for (const i of whole) add("tempo", q.tempo[i]);
    if (reps.length > COMPARED_FROM * sides) for (const i of reps) add("stability", q.stability?.[i]);
    for (const i of reps) add("technique", q.technique?.[i]);
  }
  return (["range", "tempo", "stability", "technique"] as const).flatMap((part) => (parts[part].of === 0 ? [] : [{ part, ...parts[part] }]));
}

type Judged = FormSet & { readonly n: number };

/** Everything that stood out, the worst first: the mistakes the camera saw, most reps first; then what cost the reps' scores the most;
 *  then, lowering nothing, reps too short to count and a slower finish. */
function toldOf(judged: readonly Judged[], several: boolean, files: ReportFiles): Told[] {
  const seen = new Map<string, number>();
  const losses = new Map<string, Loss>();
  const short = new Map<string, number>();
  const lose = (key: string, set: number, rep: number, cost: number, left: number | null): void => {
    const loss: Loss = losses.get(key) ?? { key, cost: 0, inSet: new Map() };
    losses.set(key, loss);
    loss.cost += cost;
    const here = loss.inSet.get(set) ?? { cost: 0, reps: [], short: [] };
    loss.inSet.set(set, here);
    here.cost += cost;
    here.reps.push(rep + 1);
    if (left !== null) here.short.push(100 - left);
  };
  for (const s of judged) {
    for (const [mistake, reps] of Object.entries(s.check?.mistakes ?? {})) seen.set(mistake, (seen.get(mistake) ?? 0) + reps);
    const q = s.numbers;
    if (q === null) continue;
    for (const [rule, reps] of Object.entries(q.short)) short.set(rule, (short.get(rule) ?? 0) + reps);
    for (const i of repsOf(q)) {
      const [range, tempo, still] = [q.range[i] ?? 100, q.tempo[i] ?? 100, q.stability?.[i] ?? 100];
      const end = range < HOLDS ? shortEnd(q, i, files) : null;
      if (end !== null) lose(end, s.n, i, 100 - range, end === "out" ? (q.depth[i] ?? null) : null);
      if (tempo < HOLDS) lose("rushed", s.n, i, 100 - tempo, null);
      if (still < HOLDS) lose(`moved ${q.steadyRule ?? ""}`, s.n, i, 100 - still, null);
    }
  }
  const mistakes = [...seen].sort(([, a], [, b]) => b - a).map(([id, reps]): Told => {
    const own = mistakeFrom(files.camera, id);
    return { key: id, what: own?.name ?? idWords(id), where: repsWords(reps), tone: "fault", next: own?.line ?? null };
  });
  const lost = [...losses.values()].sort((a, b) => b.cost - a.cost).map((loss): Told => {
    const [set, worst] = [...loss.inSet].reduce((a, b) => (b[1].cost > a[1].cost ? b : a));
    const last = judged.find((s) => s.n === set)?.numbers?.range.length ?? 0;
    const { said, next } = lossWords(loss.key, worst, files);
    const moved = loss.key.startsWith("moved");
    // The set keeps the one rule that moved the most, not each rep's own: with more than one rule to a movement (the curl's upper arm, body
    // and hips) which of its reps moved by it is not known, so the set alone is named (round one, H3).
    const where = moved && worst.reps.length > 1 && (files.movement?.quality.steady.length ?? 0) > 1 ? (several ? `Set ${String(set)}` : "") : whereWords(several ? set : null, worst.reps, last, moved);
    return { key: loss.key, what: said, where, tone: "fault", next };
  });
  return [...mistakes, ...lost, ...tooShort(short, files), ...slowerFinish(judged, several)];
}

function lossWords(key: string, worst: { readonly reps: readonly number[]; readonly short: readonly number[] }, files: ReportFiles): { said: string; next: string } {
  if (key === "rushed") return RUSHED;
  if (key === "back") {
    const own = files.movement?.quality.back ?? NOT_BACK;
    // Some movements' words send the person back to their first reps: never where one of those was the short one.
    return worst.reps.some((rep) => rep <= FIRST_REPS) && own.next.includes("first") ? { said: own.said, next: NOT_BACK.next } : own;
  }
  if (key === "out") {
    const words = RANGE_WORDS[files.movement?.name ?? ""] ?? ANY;
    return { said: words.said(`${String(Math.max(1, Math.round(mean(worst.short))))}%`), next: words.next };
  }
  return files.movement?.quality.steady.find((s) => key === `moved ${s.rule}`) ?? MOVED;
}

/** Reps that tried and fell short, so were not counted, with the words the coach says of them. */
function tooShort(short: ReadonlyMap<string, number>, files: ReportFiles): Told[] {
  const most = [...short].reduce<[string, number] | null>((a, b) => (a === null || b[1] > a[1] ? b : a), null);
  if (most === null) return [];
  const all = [...short.values()].reduce((a, b) => a + b, 0);
  return [{ key: "short", what: "Too short to count", where: repsWords(all), tone: "fault", next: files.movement?.rules.find((r) => r.name === most[0])?.short ?? null }];
}

/** The set whose last reps took the longest beside its first ones, where one did (`SLOWER_BY`, `SLOWER_MS`). */
function slowerFinish(judged: readonly Judged[], several: boolean): Told[] {
  const slower = judged.flatMap((s) => {
    const q = s.numbers;
    const times = q === null ? [] : repsOf(q).flatMap((i) => timeAt(q, i) ?? []);
    if (times.length < ENDS * 2) return [];
    const [from, to] = [middle(times.slice(0, ENDS)), middle(times.slice(-ENDS))];
    return to >= from * SLOWER_BY && to - from >= SLOWER_MS ? [{ n: s.n, from, to }] : [];
  });
  if (slower.length === 0) return [];
  const most = slower.reduce((a, b) => (b.to / b.from > a.to / a.from ? b : a));
  const times = `${secondsWords(most.to)}, from ${secondsWords(most.from)}`;
  return [{ key: "slower", what: "Slower finish", where: several ? `Set ${String(most.n)}: ${times}` : times, tone: "note", next: null }];
}

/** With nothing that stood out: that every rep matched, said only where every rep of every set was compared and lost nothing. Reps that lost
 *  a point or two, inside the camera's own misreading, came close. */
function quietRow(judged: readonly Judged[], held: readonly Held[]): StoodRow {
  const row = (what: string, good: boolean): StoodRow => ({ key: "quiet", what, where: "", tone: good ? "good" : "note" });
  if (judged.every((s) => (s.check?.repsJudged ?? s.numbers?.range.length ?? 0) < 2)) return row("Do 2 or more reps in a set to compare them.", false);
  // The least any rep scored; of a set kept without its reps' numbers, only its rounded score is known. A rep may have lost more than the
  // camera misreads and have no row: a mistake whose name was not kept (the re-check, N1).
  const least = Math.min(...judged.flatMap((s) => { const q = s.numbers; return q === null ? (s.score ?? []) : repsOf(q).map((i) => scoreAt(q, i)); }));
  if (least < HOLDS) return row("Some reps did not match your best ones.", false);
  // One that lost a point or two was held against others.
  if (least < 100) return row("Your reps came close to your best ones.", true);
  // A lunge's two reps are one of each leg, and matched nothing (N2); and a rep seen in full by no one is compared with none.
  if (judged.every((s) => s.numbers !== null) && !held.some((h) => h.part === "range")) {
    const seen = judged.some((s) => s.numbers?.depth.some((d) => d !== null) === true);
    return seen ? row("Do more reps in a set to compare them.", false) : row("The camera did not see your reps in full.", false);
  }
  // Nor did the one rep of a set of one match another (round one, L3).
  if (judged.some((s) => s.score !== null && (s.numbers === null || s.numbers.range.length === 1))) return row("Your reps matched your best ones.", true);
  const all = judged.every((s) => s.numbers === null || s.numbers.depth.every((d) => d !== null));
  return row(all ? "Every rep matched your best one." : "Every rep the camera saw in full matched your best one.", true);
}

/** What the camera looked at, for the picture: how far the reps went, at the part that moves; what stays still, at its own part; and
 *  the mistake made most; with none made, the one the exercise checks, green only where every rep held Technique. An exercise that checks
 *  one mistake from the front and another from the side has no tag for either then: from where the phone stood the camera saw one of them,
 *  and which is not kept (round one, H2). Only what was compared in this workout. */
function tagsOf(judged: readonly Judged[], held: readonly Held[], files: ReportFiles): ReportTag[] {
  const { movement, camera } = files;
  if (movement === null) return [];
  const whole = (part: ReportPart): boolean | null => {
    const h = held.find((x) => x.part === part);
    return h === undefined ? null : h.held === h.of;
  };
  const tags: ReportTag[] = [];
  const moves = partOfMeasure(movement.drive.measure);
  const range = whole("range");
  if (range !== null && moves !== null) tags.push({ key: "range", label: "Range", part: moves, good: range });
  const still = whole("stability");
  if (still !== null) {
    const cost = (s: Judged): number => (s.numbers?.stability ?? []).reduce((n, v) => n + 100 - v, 0);
    const moved = judged.reduce<Judged | null>((a, s) => (cost(s) > (a === null ? 0 : cost(a)) ? s : a), null)?.numbers?.steadyRule ?? movement.quality.steady[0]?.rule;
    const rule = movement.rules.find((r) => r.name === moved);
    const part = rule === undefined ? null : partOfRead(rule.read);
    if (part !== null) tags.push({ key: "stability", label: "Stability", part, good: still });
  }
  const made = new Map<string, number>();
  for (const s of judged) for (const [id, reps] of Object.entries(s.check?.mistakes ?? {})) made.set(id, (made.get(id) ?? 0) + reps);
  const checked = (camera?.mistakes ?? []).flatMap((m) => (m.camera === "checked" ? [m] : []));
  const worst = checked.reduce<(typeof checked)[number] | null>((a, m) => ((made.get(m.id) ?? 0) > (a === null ? 0 : (made.get(a.id) ?? 0)) ? m : a), null);
  const mistake = worst ?? (made.size > 0 || whole("technique") === null || checked.length > 1 ? null : (checked[0] ?? null));
  const part = mistake === null ? null : partOfRead(mistake.read);
  if (part !== null) tags.push({ key: "mistake", label: PART_WORDS[part], part, good: worst === null && whole("technique") === true });
  return tags;
}

/** One of the exercise's last workouts on the report's line. `here`: the workout the report is of. */
export interface PastScore {
  readonly workoutId: string;
  readonly day: string;
  readonly score: number;
  readonly here: boolean;
}

export interface PastScores {
  readonly scores: readonly PastScore[];
  /** This workout against the one before it, where the server gave one before it: never a guess at an earlier one. */
  readonly change: { readonly words: string; readonly less: boolean } | null;
}

/** The exercise's last form scores, as the report shows them; `today` and each day as "2026-12-26". `shown`: the score at the report's top.
 *  The server leaves out a set whose numbers never reached it, or an older rule's, so where its score for this workout is another than the
 *  one shown nothing is said of a change (round one, L6). */
export function pastScores(form: ExerciseForm, workoutId: string, shown: number | null, today: string, dayWords: (day: string) => string): PastScores {
  const at = form.workouts.findIndex((w) => w.workoutId === workoutId);
  const [now, before] = [form.workouts[at], at > 0 ? form.workouts[at - 1] : undefined];
  const by = now === undefined || before === undefined || now.score !== shown ? null : now.score - before.score;
  return {
    scores: form.workouts.map((w) => ({ workoutId: w.workoutId, day: w.day === today ? "Today" : dayWords(w.day), score: w.score, here: w.workoutId === workoutId })),
    change: by === null ? null : { words: by === 0 ? "The same as last time" : `${String(Math.abs(by))} ${by > 0 ? "more" : "less"} than last time`, less: by < 0 },
  };
}
