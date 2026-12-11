// Recording a run (ROADMAP Stage 5 item 37a). The phone's location reaches the app through a
// service Android keeps running with its own notification, so a run goes on with the screen locked
// or the app in the background. Every point is kept in a file as it comes, so a run survives the
// app being closed or the battery dying: the next time the app opens, the run is there to carry on
// or finish. One run at a time on a phone. The voice (37a-ii) is spoken from here, as the points
// come, so it speaks with the screen locked.
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { File, Paths } from "expo-file-system";
import {
  GPS_WORST_ACCURACY_M,
  RUN_MAX_ELAPSED_MS,
  RUN_MAX_PAUSES,
  RUN_MAX_POINTS,
  keptRunChoicesSchema,
  keptRunHeartSchema,
  keptRunMotionSchema,
  keptRunPointsSchema,
  keptRunStateSchema,
  keptRunStepsSchema,
  phoneLocationsSchema,
  phoneMotionSchema,
  phoneStepsSchema,
  HEIGHT_UNKNOWN_CM,
  type PhoneLocations,
  type StepBasis,
  type KeptRunChoices,
  type KeptRunGuide,
  type KeptRunState,
  type MapColours,
  type RunPoint,
  type RunSums,
  type Units,
} from "@app/shared";
import { colours } from "../../look/colours";
import { AUTO_START, RUN_GAP_MS, autoPausedFrom, autoRunning, feelAt, nextAutoPause, type AutoPauseState } from "./autoPause";
import { clockAt, closeStill, closedPauses, elapsedMs, keepDatedBack, lastMarkAt, markAt, marksOf, movingMsOf, openStill, runToMark, sumsAt, undoDatedBack } from "./runLive";
import { STEP_PAUSE_MS, WAKE_STEP_MS, lastRiseAt, nextStepPause, stepsAt, tallyStep, type StepPause } from "./indoorSteps";
import { beginLine, guideAdvance, guideDone, guideNextLook, guideSchedule, guideSkip, nowLine, skipLine } from "./runGuide";
import { PAUSE_WORDS, START_HUSH_MS, VOICE_AFTER_LOAD, VOICE_START, heartLine, voiceCheck, type VoiceState } from "./runVoice";
import { runVoiceNative } from "./runVoiceNative";
import { runMotionNative } from "./runMotionNative";
import { runServiceNative } from "./runServiceNative";
import { CLOCK_GAP_MS, judgeClock, type ClockGuess } from "./runClock";
import { holdHeart, loadMonitor, savedHeartNow, takeHeartReadings } from "../../heart/monitor";
import { phoneTimeZone } from "../../session/phoneTimeZone";

// The run's clock is its own pure rules (runLive.ts); the screens read it from here as before.
export { closedPauses, elapsedMs, movingMsOf };

export const RUN_TASK = "run-location";

/** A point is kept to a tenth of a metre and a millisecond: what a phone's GPS can tell. */
const POINTS_PER_FILE = 600;

export type RunPhase = "running" | "paused" | "finished";

export interface LiveRun {
  runId: string;
  /** Whose run it is: it is shown and sent only while they are signed in. */
  userId: string;
  /** When Go was pressed, on the phone's clock (ms since 1970). */
  startedAt: number;
  phase: RunPhase;
  /** Paused by the person: only they start it again. */
  pausedByPerson: boolean;
  autoPause: boolean;
  /** Milliseconds into the run; the last one open while paused. */
  pauses: [number, number | null][];
  points: RunPoint[];
  /** When the run was finished, ms into it; null until then. */
  finishedMs: number | null;
  /** The last point's time on the phone's clock and how sure it was, for the GPS light. */
  lastFix: { at: number; accuracyM: number | null } | null;
  /** Where the phone last said the person is, sure to GPS_WORST_ACCURACY_M or better, paused or not: the
   *  map's dot. The route ends where the run last counted a point, which a pause or a stop holds back
   *  (Kd's click-through, 2026-11-17: the dot sat where he had stopped while he walked on). */
  here: readonly [number, number] | null;
  /** Today's planned run, step by step (37d-ii); null for a run that is not the plan's. */
  guide: KeptRunGuide | null;
  /** The heart rate from the person's monitor (37f-i), [ms into the run, bpm], while it runs. */
  heart: [number, number][];
  /** How much the phone was shaken each second (37i), [ms into the run at the second's end, the standard
   *  deviation of the acceleration's size in hundredths of a m/s²], paused or not. Kept on the phone with the
   *  run and never sent. */
  motion: [number, number][];
  /** With Auto-pause off, the stretches the phone felt the person standing (37k), ms into the run, where
   *  Auto-pause would have paused; the last one open while it lasts. Sent with the run as standing. */
  still: [number, number | null][];
  /** With Auto-pause on, the seconds each Auto-pause was dated back over (37k): from where the stop began to
   *  where the clock stopped, which is never before the time it showed. Sent with the run as standing. */
  datedBack: [number, number][];
  /** While running: when the phone began to feel still (ms into the run), before Auto-pause has decided the stop
   *  (37r). The screen, the voice and the guide hold still from there (`liveStill`) and show no pace (`pacing`);
   *  null or missing when it does not feel still, and never kept in its file or sent. */
  feltStillFrom?: number | null;
  /** The GPS's time less the phone's (A6, `runClock.ts`), taken off every point's time; null until two deliveries
   *  have shown it, none (0) for a phone whose clock is right. Missing in a test's run: 0. */
  clockGapMs?: number | null;
  /** An indoor run (37q-ii-a): no GPS and no points, its steps from the phone's own step counter instead. Null outdoors,
   *  and missing in a test's run. */
  indoor?: LiveIndoor | null;
  /** The phone's time zone when Go was pressed (37u, the second running hunt's G2), sent with the run so it is put on
   *  the day it was run where it was run; null when the phone did not say, or for a run kept by an older copy. */
  timeZone?: string | null;
}

/** An indoor run's steps (37q-ii-a). */
export interface LiveIndoor {
  /** [ms into the run, steps since Start]: one each look at the counter that found the steps risen, at most one a second,
   *  and one at each pause's edge with the steps as they stood, so the steps taken while paused are none of the run's. */
  counts: [number, number][];
  /** The phone's counter as last read (it counts from when the phone was switched on); null before its first reading. */
  raw: number | null;
  /** The steps since Start. */
  steps: number;
  /** Of those, the steps taken while the person had paused: none of the run's, as the maths leaves them out (round one,
   *  H2: the screen read them as the run's, then the summary dropped them). The run's own are `runStepsOf`. */
  pausedSteps: number;
  /** No step is counted: Physical activity not allowed, or no step counter on the phone. */
  stepsOff: boolean;
  /** A step was counted since Start or since Resume was last pressed: Auto-pause may pause (`nextStepPause`). */
  armed: boolean;
  /** The person's height and own factor, as the server measures the run with. */
  basis: StepBasis;
  /** When the steps last rose (ms into the run) while they are not yet in a count: the screen shows them at once, and
   *  they are kept as a count within a second (`flushSteps`). Never kept in the run's file. */
  pendingAt?: number | null;
}

// ── The run kept on the phone ─────────────────────────────────────────────────────────────────

/** Where the run is kept: a file, or a test's stand-in. */
export interface RunFiles {
  read: (name: string) => Promise<string | null>;
  write: (name: string, text: string) => Promise<void>;
  remove: (name: string) => void;
}

export const phoneRunFiles: RunFiles = {
  read: async (name) => {
    const file = new File(Paths.document, name);
    return file.exists ? await file.text() : null;
  },
  write: (name, text) => {
    const file = new File(Paths.document, name);
    if (!file.exists) file.create();
    file.write(text);
    return Promise.resolve();
  },
  remove: (name) => {
    const file = new File(Paths.document, name);
    if (file.exists) file.delete();
  },
};

const STATE_FILE = "run-now.json";
/** The run's small file is written here first, then over STATE_FILE: a phone that dies in either write leaves the other
 *  whole (the second running hunt, A4). */
const STATE_NEXT_FILE = "run-now.next.json";
const pointsFile = (i: number) => `run-now-${String(i)}.json`;
const heartFile = (i: number) => `run-now-heart-${String(i)}.json`;
const motionFile = (i: number) => `run-now-motion-${String(i)}.json`;
const stepsFile = (i: number) => `run-now-steps-${String(i)}.json`;
/** At most one heart rate a second is kept: straps send about that. */
const HEART_EVERY_MS = 900;

/** An indoor run's own steps: those since Start, less those taken while the person had paused. */
export const runStepsOf = (indoor: LiveIndoor): number => Math.max(0, indoor.steps - indoor.pausedSteps);

// ── What the screens see ──────────────────────────────────────────────────────────────────────

let files: RunFiles = phoneRunFiles;
let current: LiveRun | null = null;
let auto: AutoPauseState = AUTO_START;
let loaded = false;
const listeners = new Set<() => void>();
/** Points of the open file not yet written, and when the file was last written. */
let unwritten = 0;
let heartUnwritten = 0;
let motionUnwritten = 0;
let stepsUnwritten = 0;
let writtenAt = 0;
/** The monitor kept connected while a run is going (37f-i). */
let heartHeld: (() => void) | null = null;
/** The last points taken while paused, and how many are kept: Auto-pause starts the clock again from the
 *  last point near where the person stopped, which a slow walk leaves well over a minute behind at worst, and
 *  a phone on wheels from the pause's own start, once it has travelled 40 m or more (37j). */
const PAUSED_TAIL = 300;
let pausedTail: RunPoint[] = [];
/** A big gap between the GPS's clock and the phone's seen once, waiting for the next delivery (A6). */
let clockGuess: ClockGuess = null;
/** The phone's clock less the points' (after `clockGapMs` is taken off), at its smallest over this run's deliveries:
 *  the quickest delivery, so the clocks' true gap to within a point's shortest trip. A motion second is dated by the
 *  phone's clock and a point by the GPS's, and a gap of 3 to 5 s, too small for `clockGapMs`, left every point's feel
 *  unknown (the second running hunt, A1). Null (0) until a delivery after the gap is decided; never kept in the file. */
let phoneLessGpsMs: number | null = null;
/** How far into the run the app was when it last looked at it and wrote it (ms): kept in the run's file, so an indoor
 *  run the phone closed is paused there when the app opens again (the second running hunt, B1). */
let seenMs: number | null = null;
/** The heart readings taken while Auto-paused, as many as the points: a pause undone (a phone on wheels, 37j)
 *  gives them back to the run. */
let pausedHeart: [number, number][] = [];
/** Whether the phone was known to be on wheels when the person pressed Pause: their Resume goes on from that,
 *  never from a ride taken while paused (a bus, the re-check's L5). */
let wheelsAtPause = false;
/** Raised at each Start and each Save or Discard: points handed over while one of those happened
 *  belong to no run, and never bring a saved or thrown-away run back. */
let generation = 0;

const tell = () => {
  for (const l of listeners) l();
};

export function subscribeRun(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const runNow = (): LiveRun | null => current;

// ── The run's choices, kept on the phone: Auto-pause, the voice and the units ───────────────────
// The Running page's switches and the run's own Turn off Auto-pause change these, and the run going
// on with them, so the two never read differently. Auto-pause and the voice are on until the person
// turns them off. The units are the account's (RunLayer keeps them here), for a run the phone carries
// on with the app closed.

const SETTINGS_FILE = "run-settings.json";
const DEFAULT_CHOICES: KeptRunChoices = { autoPause: true, voice: true, units: "metric", mapColours: "auto", heartMax: null, indoor: false, stepBasis: null, weight: null };
let choices: KeptRunChoices = DEFAULT_CHOICES;
let choicesRead: Promise<void> | null = null;

export const autoPauseChoice = (): boolean => choices.autoPause;
export const voiceChoice = (): boolean => choices.voice;
export const mapColoursChoice = (): MapColours => choices.mapColours;
/** Outdoor or Indoor (37q-ii-a), as last picked on the Running page. */
export const indoorChoice = (): boolean => choices.indoor;

/** Read once; every change waits for it, so a change is never written over by the file. */
export function readRunChoices(): Promise<void> {
  choicesRead ??= (async () => {
    try {
      const text = await files.read(SETTINGS_FILE);
      if (text === null) return;
      const kept = keptRunChoicesSchema.safeParse(JSON.parse(text));
      if (kept.success) {
        choices = kept.data;
        tell();
      }
    } catch {
      // A file that cannot be read keeps the choices as they are.
    }
  })();
  return choicesRead;
}

async function keepChoices(change: Partial<KeptRunChoices>): Promise<void> {
  await readRunChoices();
  choices = { ...choices, ...change };
  tell();
  await files.write(SETTINGS_FILE, JSON.stringify(choices)).catch(() => undefined);
}

export async function chooseAutoPause(on: boolean): Promise<void> {
  await keepChoices({ autoPause: on });
  await setAutoPause(on);
}

/** The voice on or off. Turned on mid-run, the marks already passed are counted, never said late. */
export async function chooseVoice(on: boolean): Promise<void> {
  if (!on) quietVoice();
  await keepChoices({ voice: on });
  primeVoice(current);
  // On, the lines ahead handed over again; off, none.
  scheduleGuide(current, Date.now());
}

/** Outdoor or Indoor for the next Start (37q-ii-a). */
export async function chooseIndoor(on: boolean): Promise<void> {
  await keepChoices({ indoor: on });
}

/** The person's step length as the server last gave it (37q-ii-a), kept with whose it is, for an indoor run started with
 *  no signal. */
export async function keepRunStepBasis(who: string, basis: StepBasis): Promise<void> {
  await readRunChoices();
  const kept = choices.stepBasis;
  if (kept?.who === who && kept.heightCm === basis.heightCm && kept.factor === basis.factor) return;
  await keepChoices({ stepBasis: { who, heightCm: basis.heightCm, factor: basis.factor } });
}

/** Whether the server's step length was kept for this person. */
export const runStepBasisKept = (who: string): boolean => choices.stepBasis?.who === who;

/** The step length kept for this person; the shared guess for anybody else, or before one was read (the server measures
 *  the saved run with its own). */
export function runStepBasisFor(who: string): StepBasis {
  const kept = choices.stepBasis;
  return kept?.who === who ? { heightCm: kept.heightCm, factor: kept.factor } : { heightCm: HEIGHT_UNKNOWN_CM, factor: 1 };
}

/** The map's colours (37b-i): by the sun, or always light, or always dark. */
export async function chooseMapColours(choice: MapColours): Promise<void> {
  await keepChoices({ mapColours: choice });
}

/** The account's units, as the app knows them. Changed mid-run, the marks already passed in the new
 *  units are counted at once, so none is said late. */
export async function keepRunUnits(units: Units): Promise<void> {
  await readRunChoices();
  if (choices.units === units) return;
  await keepChoices({ units });
  primeVoice(current);
  scheduleGuide(current, Date.now());
}

/** The maximum heart rate as last read for this person (37f-ii-a), kept so the voice says the zone with the app
 *  closed. Kept with whose it is: the file is the phone's, not the person's (round one, H2). */
export async function keepRunHeartMax(who: string, max: number | null): Promise<void> {
  await readRunChoices();
  if (choices.heartMax?.who === who && choices.heartMax.max === max) return;
  await keepChoices({ heartMax: { who, max } });
}

/** The maximum kept for this person; none for anybody else, nor before one was read. */
export const runHeartMaxFor = (who: string | null): number | null =>
  who !== null && choices.heartMax?.who === who ? choices.heartMax.max : null;

/** Another person's kept maximum, and weight, are dropped once somebody else is signed in on this phone. */
export async function dropOtherHeartMax(who: string): Promise<void> {
  await readRunChoices();
  const heartMax = choices.heartMax === null || choices.heartMax.who === who ? choices.heartMax : null;
  const weight = choices.weight === null || choices.weight.who === who ? choices.weight : null;
  if (heartMax === choices.heartMax && weight === choices.weight) return;
  await keepChoices({ heartMax, weight });
}

/** The person's weight as last read (37u, E7), kept with whose it is, for the summary's calories with no signal. */
export async function keepRunWeight(who: string, kg: number): Promise<void> {
  await readRunChoices();
  if (choices.weight?.who === who && choices.weight.kg === kg) return;
  await keepChoices({ weight: { who, kg } });
}

/** The weight kept for this person; none for anybody else, nor before one was read. */
export const runWeightFor = (who: string): number | null => (choices.weight?.who === who ? choices.weight.kg : null);

// ── The voice (37a-ii) ────────────────────────────────────────────────────────────────────────

let voice: VoiceState = VOICE_START;

/** When the phone's voice was last made ready. Android closes its speech service when memory is short
 *  and nothing is said; started again for the line itself, Run paused came seconds late (Kd, 37d-ii). */
let warmedAt = 0;
const WARM_EVERY_MS = 60_000;

function warmVoice(now: number): void {
  if (!choices.voice || runVoiceNative === null || now - warmedAt < WARM_EVERY_MS) return;
  warmedAt = now;
  void runVoiceNative.warm().catch(() => undefined);
}

function say(lines: readonly string[]): void {
  if (!choices.voice || runVoiceNative === null) return;
  for (const line of lines) void runVoiceNative.say(line).catch(() => undefined);
}

/** The run paused: a planned line the phone's voice began a moment ago stops, since its step has not begun for the
 *  person (37n, the bug hunt's C9). */
function hushVoice(): void {
  const native = runVoiceNative;
  if (native?.hush === undefined) return;
  void native.hush().catch(() => undefined);
}

function quietVoice(): void {
  void runVoiceNative?.quiet().catch(() => undefined);
}

/** The marks a run has already passed, counted and never said: after the app was closed, or the
 *  voice turned on mid-run. Counted now, from the points kept, so the next batch of points (several
 *  minutes of them after the screen was off) cannot carry a mark past unsaid. */
function primeVoice(run: LiveRun | null): void {
  const at = run === null ? undefined : lastMarkAt(run);
  if (run === null || at === undefined) {
    voice = VOICE_START;
    return;
  }
  voice = voiceCheck(VOICE_AFTER_LOAD, at, choices.units, () => sumsAt(run, at, 0), true).state;
}

/** The mark to say now, if any, as of the run's last point; settled at a pause. */
function markNow(run: LiveRun, settled: boolean): string[] {
  const at = lastMarkAt(run);
  // Couch to 5K says its walks and runs, not the kilometres, as the NHS app does.
  if (!choices.voice || at === undefined || run.guide?.walkRun === true) return [];
  let sums: RunSums | null = null;
  const sumsNow = (): RunSums => (sums ??= sumsAt(run, at, 0));
  const result = voiceCheck(voice, at, choices.units, sumsNow, settled);
  voice = result.state;
  if (result.line === null) return [];
  // An indoor run's mark passed while an iPhone was locked, its steps come in at the unlock (41d's round one, L1): long
  // past, it is never said late. Said as they come, a mark waits SETTLE_S (and a check) at most.
  if (run.indoor != null && result.mark !== null && sumsNow().movingS - result.mark.timeS > LATE_MARK_S) return [];
  // The heart rate now from the person's own monitor (37f-ii-b), said at the moment the mark is.
  const heart = heartLine(savedHeartNow(Date.now()), runHeartMaxFor(run.userId));
  return [heart === null ? result.line : `${result.line} ${heart}`];
}

/** A mark found this long after it was passed is not said (41d's round one, L1). */
const LATE_MARK_S = 60;

// ── Today's planned run (37d-ii) ──────────────────────────────────────────────────────────────

/** The next look at the guide, in moving ms: points come each second, and the sums are worked out
 *  only when a step by distance could have ended. */
let guideLookAt = 0;

/** The moving ms when the run first had `m` metres, found among the points kept by halving: a step
 *  after a distance is timed from there, not from a late batch of points. */
function reachedAt(run: LiveRun, m: number, nowMs: number): number {
  // Along the points, or an indoor run's step counts (37q-ii-a).
  const n = marksOf(run);
  const metresTo = (k: number): number => sumsAt(runToMark(run, k), markAt(run, k), 0).distanceM;
  if (n === 0 || metresTo(n) < m) return nowMs;
  let low = 1;
  let high = n;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (metresTo(mid) >= m) high = mid;
    else low = mid + 1;
  }
  return Math.min(nowMs, clockAt(run, markAt(run, low)));
}

/** The metres the run had at moving ms `ms`: those to its last point on the clock by then. A step by
 *  distance after one the clock ended counts from there, not from a late batch of points. */
function metresAt(run: LiveRun, ms: number): number {
  let low = 0;
  let high = marksOf(run);
  // The number of points (or step counts) on the clock by `ms`: the clock never goes back along them.
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (clockAt(run, markAt(run, mid + 1)) <= ms) low = mid + 1;
    else high = mid;
  }
  if (low === 0) return 0;
  return sumsAt(runToMark(run, low), markAt(run, low), 0).distanceM;
}

const runMetres = (run: LiveRun): number => sumsAt(run, lastMarkAt(run) ?? 0, 0).distanceM;

/** The lines of the steps the clock begins, handed to the phone's voice ahead; none while paused. */
function scheduleGuide(run: LiveRun | null, now: number): void {
  const native = runVoiceNative;
  const guide = run?.guide ?? null;
  if (native === null || run === null || guide === null) return;
  const lines = run.phase === "running" && choices.voice && !guideDone(guide) ? guideSchedule(guide, movingMsOf(run, now), choices.units) : [];
  void native.sayAt(lines.map((l) => l.text), lines.map((l) => l.inMs)).catch(() => undefined);
}

/** The guide moved on to `now`: the line to say when a step by distance ended (one the clock ended
 *  was said by the phone's voice), and the lines ahead handed over again then. `run` is changed in
 *  place; `moved` when the step changed, to be written at once. */
function guideNow(run: LiveRun, now: number, force: boolean, paused = false): { lines: string[]; moved: boolean } {
  const guide = run.guide;
  // `paused`: Skip step while paused first brings the guide to where the clock stopped.
  const looking = run.phase === "running" || (paused && run.phase === "paused");
  if (guide === null || !looking || guideDone(guide)) return { lines: [], moved: false };
  const ms = movingMsOf(run, now);
  if (!force && ms < guideLookAt) return { lines: [], moved: false };
  let metres: number | null = null;
  const dist = () => (metres ??= runMetres(run));
  const { guide: next, begun } = guideAdvance(guide, ms, dist, (m) => reachedAt(run, m, ms), (at) => metresAt(run, at));
  run.guide = next;
  guideLookAt = guideNextLook(next, ms, dist);
  const last = begun[begun.length - 1];
  if (last === undefined || begun.every((b) => b.byClock)) return { lines: [], moved: last !== undefined };
  scheduleGuide(run, now);
  if (!choices.voice) return { lines: [], moved: true };
  // Begun more than LATE_LINE_MS before this look (points handed over late): what is left of it, never its whole length
  // (the second running hunt, C4).
  const late = !guideDone(next) && last.index === next.at.index && ms - next.at.fromMs > LATE_LINE_MS;
  return { lines: [late ? nowLine(next, ms, dist(), choices.units) : beginLine(next, last.index, choices.units)], moved: true };
}

/** A step begun this much or more before the look that finds it is said by what is left of it. */
const LATE_LINE_MS = 5_000;

/** Said with Run resumed: what to do now. A step the clock began on the second of the pause was
 *  perhaps never said, so it is said here. */
function resumeLines(run: LiveRun, now: number, hushed = false): string[] {
  const step = guideNow(run, now, true);
  const guide = run.guide;
  if (!choices.voice || guide === null || guideDone(guide)) return step.lines;
  // After a stop in the first seconds (37j's hush), what is left of the step is not said either, ten seconds after its
  // whole length was (the second running hunt's C5); a step that began meanwhile still is.
  if (step.lines.length > 0 || hushed) return step.lines;
  const on = guide.steps[guide.at.index];
  const metres = on !== undefined && !("s" in on.until) ? runMetres(run) : 0;
  return [nowLine(guide, movingMsOf(run, now), metres, choices.units)];
}

/** Tests hand in their own files and start from nothing. */
export function resetRecorder(withFiles: RunFiles = phoneRunFiles): void {
  generation += 1;
  choices = DEFAULT_CHOICES;
  choicesRead = null;
  voice = VOICE_START;
  guideLookAt = 0;
  warmedAt = 0;
  files = withFiles;
  current = null;
  clockGuess = null;
  phoneLessGpsMs = null;
  seenMs = null;
  filesHad.clear();
  auto = AUTO_START;
  wheelsAtPause = false;
  pausedTail = [];
  pausedHeart = [];
  loaded = false;
  loading = null;
  unwritten = 0;
  heartUnwritten = 0;
  motionUnwritten = 0;
  heartHeld?.();
  heartHeld = null;
  stopMotion();
  stopIndoor();
  stepsUnwritten = 0;
  unsettledSince = null;
  lastFullLook = 0;
  writtenAt = 0;
  tell();
}

async function writeState(run: LiveRun): Promise<void> {
  const fileCount = Math.ceil(run.points.length / POINTS_PER_FILE);
  const text = JSON.stringify({
    runId: run.runId,
    userId: run.userId,
    startedAt: run.startedAt,
    phase: run.phase,
    pausedByPerson: run.pausedByPerson,
    autoPause: run.autoPause,
    pauses: run.pauses,
    finishedMs: run.finishedMs,
    files: fileCount,
    guide: run.guide,
    heartFiles: Math.ceil(run.heart.length / POINTS_PER_FILE),
    motionFiles: Math.ceil(run.motion.length / POINTS_PER_FILE),
    still: run.still,
    datedBack: run.datedBack,
    // Not known yet is kept as not known (round one, H1): read back as none, a fast clock lost the run.
    clockGapMs: run.clockGapMs ?? null,
    indoor:
      run.indoor == null
        ? null
        : {
            stepFiles: Math.ceil(run.indoor.counts.length / POINTS_PER_FILE),
            raw: run.indoor.raw,
            steps: run.indoor.steps,
            pausedSteps: run.indoor.pausedSteps,
            stepsOff: run.indoor.stepsOff,
            armed: run.indoor.armed,
            basis: run.indoor.basis,
          },
    seenMs,
    timeZone: run.timeZone ?? null,
  });
  await files.write(STATE_NEXT_FILE, text);
  await files.write(STATE_FILE, text);
}

/** A list read back short (a file cut or missing), with how many files it had: those past its new end hold entries
 *  only memory has kept in their new place, so they are removed once the list is written again from its start, never
 *  at the read (37t's round one, L2: a second close before that write lost them). Keyed by the list's file name. */
const filesHad = new Map<(i: number) => string, number>();

/** Every file holding one of the last `unwritten` of a list, written again whole, the open one always: a batch
 *  after the screen was off can fill more than one file at once (37i's round one, L1). Written from its start, the
 *  files a short read left past its end are removed. */
async function writeParts(list: readonly unknown[], unwritten: number, name: (i: number) => string): Promise<void> {
  if (list.length > 0) {
    const last = Math.floor((list.length - 1) / POINTS_PER_FILE);
    const first = Math.min(last, Math.floor(Math.max(0, list.length - unwritten) / POINTS_PER_FILE));
    for (let i = first; i <= last; i++) await files.write(name(i), JSON.stringify(list.slice(i * POINTS_PER_FILE, (i + 1) * POINTS_PER_FILE)));
  }
  const had = filesHad.get(name);
  if (had === undefined || unwritten < list.length) return;
  for (let i = Math.ceil(list.length / POINTS_PER_FILE); i < had; i++) files.remove(name(i));
  filesHad.delete(name);
}

async function writePoints(run: LiveRun): Promise<void> {
  await writeParts(run.points, unwritten, pointsFile);
  unwritten = 0;
}

/** The heart rate's files, as the points' are written. */
async function writeHeart(run: LiveRun): Promise<void> {
  await writeParts(run.heart, heartUnwritten, heartFile);
  heartUnwritten = 0;
}

/** The motion's files, as the points' are written. */
async function writeMotion(run: LiveRun): Promise<void> {
  await writeParts(run.motion, motionUnwritten, motionFile);
  motionUnwritten = 0;
}

/** A list's file as JSON. One a phone that died in its write left cut short is read up to its last whole entry (the
 *  second running hunt, A4): every such file is a list of short lists, so it is cut after the last "]," (or the last "]"
 *  past the first character) and closed. `cut` when it had to be; null when nothing of it reads. */
export function readListText(text: string): { value: unknown; cut: boolean } | null {
  try {
    return { value: JSON.parse(text), cut: false };
  } catch {
    const comma = text.lastIndexOf("],");
    const end = comma >= 0 ? comma : text.lastIndexOf("]");
    if (end <= 0) return null;
    try {
      return { value: JSON.parse(`${text.slice(0, end + 1)}]`), cut: true };
    } catch {
      return null;
    }
  }
}

/** A list kept with the run (its points, heart rate, motion, steps) read back from its files. One that does not read
 *  loses what it held, never the run, and one cut short keeps what it holds whole: the files after it are numbered
 *  again from the next write, and those past the end are removed after it (`filesHad`), or at Save and Discard, so
 *  they find every one (37i's round one, L2). `lost` when anything was left out, so all of it is written again at the
 *  next write. */
async function readParts<T>(count: number, name: (i: number) => string, read: (value: unknown) => T[] | null): Promise<{ list: T[]; lost: boolean }> {
  const list: T[] = [];
  let lost = false;
  for (let i = 0; i < count; i++) {
    try {
      const part = await files.read(name(i));
      const whole = part === null ? null : readListText(part);
      const kept = whole === null ? null : read(whole.value);
      if (kept === null) lost = true;
      else {
        list.push(...kept);
        if (whole?.cut === true) lost = true;
      }
    } catch {
      lost = true;
    }
  }
  if (lost) filesHad.set(name, count);
  return { list, lost };
}

/** An indoor run's step counts' files (37q-ii-a), as the points' are written. */
async function writeSteps(run: LiveRun): Promise<void> {
  if (run.indoor == null) return;
  await writeParts(run.indoor.counts, stepsUnwritten, stepsFile);
  stepsUnwritten = 0;
}

async function keep(run: LiveRun): Promise<void> {
  await writePoints(run);
  await writeHeart(run);
  await writeMotion(run);
  await writeSteps(run);
  await writeState(run);
}

// ── An indoor run's steps (37q-ii-a) ─────────────────────────────────────────────────────────

/** The counter is looked at four times a second while the app is in front, so the screen shows a step as soon as the
 *  phone hands it over (Kd, 37q-ii-a's walk: the steps lagged). With the screen off Android stops the app's timers: the
 *  run's own service (37q-ii-b, `modules/run-service`) keeps the phone working and hands the app a beat once a second,
 *  and each beat is a look, as each batch of location points is outdoors. */
const STEPS_LOOK_MS = 250;
/** The run's notification, outdoors (expo-location's service) and indoors (the app's own): one wording for one thing. */
export const RUN_NOTIFICATION = { title: "Recording your run", body: "Tap to open your run." } as const;
/** The run's service's beat, listened to from Go (or the app opened on an indoor run going on) until Finish or Discard. */
let serviceBeat: { remove: () => void } | null = null;
/** The run's service is started, or cannot be on this phone: not asked again until the run ends. */
let serviceHeld = false;
/** When the run's service was last asked for (the phone's clock): a start Android refused is asked again at most once a
 *  second (round one, L2: at each of the four looks a second, it was four refused calls a second for the whole run). */
let serviceAskedAt: number | null = null;
const SERVICE_ASK_EVERY_MS = 1000;
/** What is said, the guide and the writes are looked at once a second at most, unless the steps rose or a pause began or
 *  ended. */
const FULL_LOOK_MS = 1000;
/** At most one count a second is kept, as the server takes them (`RUN_MAX_POINTS` is twelve hours of them). */
const STEP_COUNT_EVERY_MS = 1000;
let stepsTimer: ReturnType<typeof setInterval> | null = null;
let lastFullLook = 0;
/** This app holds the phone's counter: started at Go or when the app opens on an indoor run, let go at Finish. Resume never
 *  starts it again, so its next reading is no new listener's first (round one, L1). */
let stepsListening = false;
/** The next reading is the first since the app began listening (`tallyStep`). */
let stepsFresh = true;

/** The phone's counter read, and the looks begun, for an indoor run going on. A phone whose counter cannot be read
 *  (Physical activity not allowed, or none) records the run with no steps. */
function startIndoor(run: LiveRun): void {
  const indoor = run.indoor;
  if (indoor == null) return;
  if (!indoor.stepsOff && !stepsListening) {
    let said = "none";
    try {
      said = runMotionNative?.stepsStart?.() ?? "none";
    } catch {
      // No steps for this run; the run goes on.
    }
    if (said !== "ok") {
      indoor.stepsOff = true;
      // Nothing can wake a run Auto-pause pauses now (the second running hunt, B3): the steps already counted stay.
      indoor.armed = false;
    } else {
      stepsListening = true;
      // A new listener's first reading: a lower one can only be a counter that started again (`tallyStep`).
      stepsFresh = true;
    }
  }
  stepsTimer ??= setInterval(() => {
    holdRunService();
    void takeSteps();
  }, STEPS_LOOK_MS);
  holdRunService();
}

/** The run's service started, with its notification, and its beat listened to: once for the run. Started for a run with no
 *  steps too, so its clock, its voice and its heart rate go on with the screen locked. Android refuses a start from an app
 *  that is not in front (it opened the app for a notification while a run was kept): asked again from the look, which comes
 *  only while the app is in front, at most once a second. A phone without it (an iPhone, an older copy), or one where it fails, records the run as
 *  before, looked at while the app is in front. */
function holdRunService(now: number = Date.now()): void {
  const native = runServiceNative;
  if (native === null || serviceHeld) return;
  if (serviceAskedAt !== null && Math.abs(now - serviceAskedAt) < SERVICE_ASK_EVERY_MS) return;
  serviceAskedAt = now;
  try {
    serviceBeat ??= native.addListener("beat", () => void takeSteps());
    serviceHeld = native.start(RUN_NOTIFICATION.title, RUN_NOTIFICATION.body, colours.orange);
  } catch {
    // It fails on this phone: not asked again for this run.
    serviceHeld = true;
  }
}

/** The run's service stopped (its notification gone, the phone free to sleep) and its beat no longer listened to. */
function releaseRunService(): void {
  serviceBeat?.remove();
  serviceBeat = null;
  serviceHeld = false;
  serviceAskedAt = null;
  try {
    runServiceNative?.stop();
  } catch {
    // Already stopped.
  }
}

function stopIndoor(): void {
  if (stepsTimer !== null) clearInterval(stepsTimer);
  stepsTimer = null;
  stepsListening = false;
  try {
    runMotionNative?.stepsStop?.();
  } catch {
    // Already stopped.
  }
  releaseRunService();
}

/** How long the app waits at most for an iPhone's steps of a sleep to come in (`stepsSettled`, 41d's round one, H3) before
 *  it decides from what it has: half an hour asleep is 360 totals asked of the iPhone, 200 at a time; how long that takes
 *  is the borrowed iPhone's to measure. */
const STEPS_SETTLE_MOST_MS = 30_000;
/** Pause or Finish pressed straight after the screen is unlocked: the steps of the time locked waited for this long at most. */
const STEPS_SETTLE_PRESS_MS = 5_000;
/** When the phone first said its readings were not up to now; null while they are. */
let unsettledSince: number | null = null;

/** Whether the phone's step readings are up to now: an iPhone's are not while the steps of a sleep are being asked of it
 *  (41d). A phone that does not say (Android) always is. Not, for longer than STEPS_SETTLE_MOST_MS: decided from what
 *  there is. */
function stepsSettledNow(now: number): boolean {
  let settled = true;
  try {
    settled = runMotionNative?.stepsSettled?.() ?? true;
  } catch {
    // A phone that cannot say is not waited for.
  }
  if (settled) {
    unsettledSince = null;
    return true;
  }
  unsettledSince ??= now;
  return Math.abs(now - unsettledSince) > STEPS_SETTLE_MOST_MS;
}

/** Whether the phone's step counter answers for the time the app was closed (an iPhone's, 41d's round one, H1): a run read
 *  back running then goes on with those steps filled in, never paused where the app last saw it (B1). */
function stepsAnswerForTimeAway(): boolean {
  return typeof runMotionNative?.stepsSettled === "function";
}

/** Pause or Finish pressed on an iPhone: the steps of a sleep that just ended waited for, briefly. */
async function untilStepsSettled(run: LiveRun | null): Promise<void> {
  if (run?.indoor == null || run.phase === "finished" || !stepsAnswerForTimeAway()) return;
  const from = Date.now();
  while (!stepsSettledNow(Date.now()) && Date.now() - from < STEPS_SETTLE_PRESS_MS) {
    await new Promise<void>((done) => setTimeout(done, 100));
  }
}

/** The counter's readings since the last look; none from a phone without it. */
function stepReadings(): { at: number; steps: number }[] {
  try {
    const parsed = phoneStepsSchema.safeParse(runMotionNative?.stepsTake?.() ?? []);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** A reading of the counter that raised the steps: when it came (ms into the run, never past `until`), the steps since
 *  Start after it, how many it added, and whether it was a new listener's first after the app opened again (when those
 *  steps were taken is not known: the app was closed). */
interface StepRise {
  at: number;
  steps: number;
  gained: number;
  unknown: boolean;
}

/** The counter's readings since the last look, each at its own time (`tallyStep`); the counter's last total kept. */
function takeRises(run: LiveRun, until: number = RUN_MAX_ELAPSED_MS): StepRise[] {
  const indoor = run.indoor;
  if (indoor == null || indoor.stepsOff) return [];
  const rises: StepRise[] = [];
  let tally = { raw: indoor.raw, steps: indoor.steps };
  for (const reading of stepReadings()) {
    const fresh = stepsFresh;
    const next = tallyStep(tally, reading.steps, fresh);
    stepsFresh = false;
    if (next.steps > tally.steps) {
      const at = Math.min(until, Math.max(0, Math.round(reading.at - run.startedAt)));
      rises.push({ at, steps: next.steps, gained: next.steps - tally.steps, unknown: fresh && tally.raw !== null });
    }
    tally = next;
  }
  indoor.raw = tally.raw;
  return rises;
}

/** One rise kept: shown at once, and kept as a count at its own time within a second (`flushSteps`), so readings handed
 *  over together after the screen was off keep the pace they were taken at. Paused, its steps are none of the run's.
 *  Running with Auto-pause on, a gap of ten seconds or more before it that no look saw as it came (the screen off) is
 *  kept as the Auto-pause it would have been, wherever it falls (the third re-check, H5: a stand in the middle read as
 *  moving time). */
function keepRise(run: LiveRun, rise: StepRise): void {
  const indoor = run.indoor;
  if (indoor == null) return;
  if (run.phase === "running") standBefore(run, rise);
  if (run.phase === "paused") indoor.pausedSteps += rise.gained;
  indoor.steps = rise.steps;
  indoor.pendingAt = rise.at;
  if (run.phase === "running") indoor.armed = true;
  flushSteps(run, rise.at, false);
}

/** A stand before `rise` kept as a closed Auto-pause: from ten seconds after the step before it (or the last pause's end)
 *  to just before the steps `rise` holds, as `nextStepPause` would have kept it had a look seen it as it came. Nothing for
 *  a gap too short to hold one, with Auto-pause off, before a step was counted (`armed`), or past the pauses a run holds. */
function standBefore(run: LiveRun, rise: StepRise): void {
  const indoor = run.indoor;
  if (indoor == null || !run.autoPause || !indoor.armed || run.pauses.length >= RUN_MAX_PAUSES) return;
  const lastRise = indoor.pendingAt ?? lastRiseAt(indoor.counts);
  if (lastRise === null) return;
  const from = Math.max(lastRise, lastOpenEnd(run)) + STEP_PAUSE_MS;
  const to = rise.at - Math.min(rise.gained * WAKE_STEP_MS, STEP_PAUSE_MS);
  if (to <= from) return;
  fenceAt(run, from);
  run.pauses.push([from, to]);
  fenceAt(run, to, false);
  writtenAt = 0;
}

/** Running indoors, a stand at the end of steps no look saw as they came (the screen was off): where its Auto-pause would
 *  have begun, ten seconds after the last step, as `takeSteps` finds it; null with none, or when a look would see it now. */
function lateStandAt(run: LiveRun, now: number): number | null {
  const indoor = run.indoor;
  if (indoor == null || run.phase !== "running" || run.pauses.length >= RUN_MAX_PAUSES) return null;
  const nowMs = elapsedMs(run, now);
  flushSteps(run, nowMs, true);
  const change = nextStepPause({
    phase: "running",
    byPerson: false,
    autoPause: run.autoPause,
    armed: indoor.armed,
    counts: indoor.counts,
    pauseFrom: null,
    lastPauseEnd: lastOpenEnd(run),
    wake: null,
    nowMs,
  });
  return change?.kind === "pause" && change.at < nowMs ? change.at : null;
}

/** The counter's readings taken into the run (`takeRises`, `keepRise`). True when the steps rose. */
function readSteps(run: LiveRun, until: number = RUN_MAX_ELAPSED_MS): boolean {
  const rises = takeRises(run, until);
  for (const rise of rises) keepRise(run, rise);
  return rises.length > 0;
}

/** The steps not yet in a count kept as one, at the time they last rose, never before the count before it: at most one
 *  count a second (`nowMs` against the last count's time), or at once with `force` (a pause's edge, Finish). True when
 *  a count was kept. */
function flushSteps(run: LiveRun, nowMs: number, force: boolean): boolean {
  const indoor = run.indoor;
  const at = indoor?.pendingAt ?? null;
  if (indoor == null || at === null) return false;
  const last = indoor.counts[indoor.counts.length - 1];
  const lastAt = last?.[0] ?? 0;
  if (!force && last !== undefined && nowMs - lastAt < STEP_COUNT_EVERY_MS) return false;
  indoor.pendingAt = null;
  if (indoor.steps <= (last?.[1] ?? 0) || indoor.counts.length >= RUN_MAX_POINTS) return false;
  // Never after now: a count past the clock would move it on (`elapsedMs`).
  indoor.counts.push([Math.max(lastAt, Math.min(at, nowMs)), indoor.steps]);
  stepsUnwritten += 1;
  return true;
}

/** A count at a pause's edge, `at` ms into the run, with the steps as they stood then: the steps taken while paused are
 *  none of the run's, and those after it are all of it (the maths shares a stretch's steps over its moving part). */
function fenceAt(run: LiveRun, at: number, flush = true): void {
  const indoor = run.indoor;
  if (indoor == null || indoor.stepsOff) return;
  // The steps taken up to the edge first, at their own time.
  if (flush) flushSteps(run, at, true);
  if (indoor.counts.length >= RUN_MAX_POINTS) return;
  const counts = indoor.counts;
  let i = counts.length;
  while (i > 0 && (counts[i - 1]?.[0] ?? 0) > at) i--;
  counts.splice(i, 0, [at, stepsAt(counts, at)]);
  stepsUnwritten = Math.max(stepsUnwritten, counts.length - i);
}

/** A look at an indoor run's steps, four times a second while the app is in front and when it comes back: the steps
 *  taken in, Auto-pause from the steps (`nextStepPause`), and, when they rose, a pause began or ended, or a second has
 *  passed, the heart rate and what is said. */
export async function takeSteps(now: number = Date.now()): Promise<void> {
  const mine = generation;
  const run = current;
  if (run === null || run.indoor == null || run.phase === "finished" || mine !== generation) return;
  // An iPhone back from a sleep (the screen locked, or the app closed): nothing taken or decided until the steps of that
  // time are in, so a gap that is only the app's sleep is never read as a stand (41d's round one, H3: "Auto-paused. Run
  // resumed." said to somebody who never stopped).
  if (!stepsSettledNow(now)) return;
  const indoor = run.indoor;
  const was = run.phase;
  let resumedFrom: number | null = null;
  const rises = takeRises(run);
  const rose = rises.length > 0;
  // Auto-paused, the steps that start the person moving again are kept after the clock starts again, never inside the
  // pause, where the maths would leave them out. A new listener's first reading (the app opened again) cannot say when
  // its steps were taken: none of the run's, kept inside the pause (the re-check, H3).
  const autoPaused = run.phase === "paused" && !run.pausedByPerson;
  let waking: StepRise[] = [];
  if (autoPaused) {
    const first = rises.findIndex((r) => !r.unknown);
    for (const rise of first < 0 ? rises : rises.slice(0, first)) keepRise(run, rise);
    waking = first < 0 ? [] : rises.slice(first);
  } else for (const rise of rises) keepRise(run, rise);
  const wake = waking[0];
  const counted = autoPaused ? false : flushSteps(run, elapsedMs(run, now), false);
  /** What Auto-pause does at this look, from the run as it now stands. */
  const decide = (): StepPause => {
    const phase = run.phase;
    if (phase === "finished") return null;
    const pausedFrom = openPauseFrom(run);
    return run.pauses.length < RUN_MAX_PAUSES || phase === "paused"
      ? nextStepPause({
          phase,
          byPerson: run.pausedByPerson,
          autoPause: run.autoPause,
          armed: indoor.armed,
          counts: indoor.counts,
          pauseFrom: pausedFrom,
          lastPauseEnd: lastOpenEnd(run),
          wake: phase === "paused" && wake !== undefined ? { at: wake.at, gained: wake.gained } : null,
          nowMs: elapsedMs(run, now),
        })
      : null;
  };
  /** An Auto-pause from `at` (where the clock stands, or, looked at late, ten seconds after the last step). */
  const autoPauseAt = (at: number): void => {
    // Never inside a pause already kept: the seconds with no step before it are the run's.
    const from = Math.max(at, lastOpenEnd(run));
    fenceAt(run, from);
    run.pauses.push([from, null]);
    run.phase = "paused";
    run.pausedByPerson = false;
    writtenAt = 0;
  };
  const change = decide();
  if (change?.kind === "pause" && run.phase === "running") autoPauseAt(change.at);
  else if (change?.kind === "resume" && run.phase === "paused" && !run.pausedByPerson) {
    resumedFrom = openPauseFrom(run);
    // Steps kept inside the pause before these (a new listener's first) are counted there first.
    flushSteps(run, change.at, true);
    fenceAt(run, change.at, false);
    closePause(run, change.at);
    run.phase = "running";
    // The heart rate kept aside while Auto-paused, from where the clock starts again, is the run's, as outdoors (the
    // second running hunt, D3).
    for (const [ms, bpm] of pausedHeart) if (ms >= change.at) keepHeart(run, ms, bpm);
    pausedHeart = [];
    const last = waking[waking.length - 1];
    if (last !== undefined && change.at >= elapsedMs(run, now)) {
      // Seen as they came: the clock goes on from where it stood, and the steps that started it again are kept in the
      // second after, as moving.
      indoor.steps = last.steps;
      indoor.pendingAt = change.at + STEP_COUNT_EVERY_MS;
    } else {
      for (const rise of waking) keepRise(run, rise);
      // Started again from steps seen late (the screen was off): a stand after them is found at once, from its own
      // time (the second re-check, H4).
      const after = decide();
      if (after?.kind === "pause") autoPauseAt(after.at);
    }
    waking = [];
    writtenAt = 0;
  }
  // Steps that started nothing again are none of the run's.
  for (const rise of waking) keepRise(run, rise);
  // Nothing new, and under a second since the last full look: nothing to tell.
  if (!rose && !counted && change === null && now >= lastFullLook && now - lastFullLook < FULL_LOOK_MS) return;
  lastFullLook = now;
  takeHeart(run);
  if (mine !== generation || current?.runId !== run.runId) return;
  const next = { ...run };
  if (runIsFull(next, now)) {
    current = next;
    await finishRun(now);
    return;
  }
  await afterLook(next, was, resumedFrom, now);
}

/** The phone's motion sensor read from Go until the run is finished (37i). A phone with none, or one whose
 *  sensor fails, records the run with no motion. */
function startMotion(): void {
  try {
    runMotionNative?.start();
  } catch {
    // No motion for this run; the run goes on.
  }
}
function stopMotion(): void {
  try {
    runMotionNative?.stop();
  } catch {
    // Already stopped.
  }
}
/** The seconds the sensor finished since the last look; none from a phone without it or a sensor that fails. */
function motionReadings(): { at: number; sd: number }[] {
  try {
    const parsed = phoneMotionSchema.safeParse(runMotionNative?.take() ?? []);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/** A motion second is dated by its end: one that ends sooner than this after Go began before it. */
const MOTION_SECOND_MS = 1000;

/** The motion since the last look, kept with the run, paused or not: never a second that began before Go, one
 *  past `until` (Finish), one not after the last kept, nor more than a run may hold. */
function takeMotion(run: LiveRun, until: number = RUN_MAX_ELAPSED_MS): void {
  for (const { at, sd } of motionReadings()) {
    const ms = Math.round(at - run.startedAt);
    const lastAt = run.motion[run.motion.length - 1]?.[0] ?? -1;
    if (ms < MOTION_SECOND_MS || ms > until || ms <= lastAt || run.motion.length >= RUN_MAX_POINTS) continue;
    run.motion.push([ms, Math.round(sd * 100)]);
    motionUnwritten += 1;
  }
}

/** The monitor's readings since the last look, kept while the run is running: never one from before Go,
 *  after Finish, or while paused (the server leaves a pause out too), never two inside a second. */
function takeHeart(run: LiveRun): void {
  const readings = takeHeartReadings();
  if (run.phase !== "running") {
    // Auto-paused: the readings from before the pause began are the run's, as its points are (the batch that
    // paused it came with them: 37n, the bug hunt's C6); the rest kept aside, in case the pause is undone or the
    // clock starts again from before this batch.
    if (run.phase === "paused" && !run.pausedByPerson) {
      const pausedFrom = openPauseFrom(run) ?? 0;
      for (const { at, bpm } of readings) {
        const ms = Math.round(at - run.startedAt);
        if (ms < pausedFrom) keepHeart(run, ms, bpm);
        else pausedHeart.push([ms, bpm]);
      }
      pausedHeart = pausedHeart.slice(-PAUSED_TAIL);
    }
    return;
  }
  for (const { at, bpm } of readings) keepHeart(run, Math.round(at - run.startedAt), bpm);
}

/** One heart reading kept with the run: never one from before Go or past a day, never two inside a second. */
function keepHeart(run: LiveRun, ms: number, bpm: number): void {
  const lastAt = run.heart[run.heart.length - 1]?.[0] ?? -HEART_EVERY_MS;
  if (ms < 0 || ms > RUN_MAX_ELAPSED_MS || ms - lastAt < HEART_EVERY_MS || run.heart.length >= RUN_MAX_POINTS) return;
  run.heart.push([ms, bpm]);
  heartUnwritten += 1;
}

/** The person's monitor kept connected from Go until the run is finished. */
function holdMonitor(userId: string): void {
  if (heartHeld !== null) return;
  heartHeld = holdHeart();
  void loadMonitor(userId);
}
function releaseMonitor(): void {
  heartHeld?.();
  heartHeld = null;
}

/** The read of the kept run under way, which every caller meanwhile waits for (the two extra passes over running,
 *  integrity H2: a second caller, as Android's next batch of points, was told "no run" while the first still read it, and
 *  its points were dropped). */
let loading: Promise<LiveRun | null> | null = null;

/** The run kept on the phone, read once: after the app was closed, or in Android's own start of the
 *  app to take a point. Anything that cannot be read is not a run. Asked again while it is read, the same read. A run
 *  started, finished or forgotten meanwhile is the run: the read never writes over it. */
export function loadRun(now: number = Date.now()): Promise<LiveRun | null> {
  if (loaded) return Promise.resolve(current);
  if (loading !== null) return loading;
  const mine = generation;
  const settle = () => {
    if (mine !== generation) return;
    loaded = true;
    loading = null;
  };
  const read = readKeptRun(mine, now).then(
    (run) => {
      settle();
      return mine === generation ? run : current;
    },
    (err: unknown) => {
      settle();
      throw err;
    },
  );
  loading = read;
  return read;
}

/** The run's small file: STATE_FILE, or, when that does not read (the phone died while it was written), the copy
 *  written just before it; null when neither reads (A4). */
async function readState(): Promise<KeptRunState | null> {
  for (const name of [STATE_FILE, STATE_NEXT_FILE]) {
    try {
      const text = await files.read(name);
      const kept = text === null ? null : keptRunStateSchema.safeParse(JSON.parse(text));
      if (kept?.success === true) return kept.data;
    } catch {
      // The other copy.
    }
  }
  return null;
}

/** An indoor run read back running is paused where the app last saw it, when the app missed more than this (three writes:
 *  the phone closed the app, not merely slow): the time it was closed is not the run's (B1). */
const INDOOR_AWAY_MS = 30_000;

/** Where an indoor run read back running is paused (B1): the greatest of where the app last saw it, the last closed
 *  pause's end and the last step count's time; null for a run outdoors, not running, kept by an older copy (no
 *  `seen`), or opened again within INDOOR_AWAY_MS of its last write. */
function indoorAwayFrom(run: LiveRun, seen: number | null, now: number): number | null {
  const indoor = run.indoor;
  if (indoor == null || run.phase !== "running" || seen === null || now - run.startedAt - seen <= INDOOR_AWAY_MS) return null;
  // An iPhone answers for the steps of the time the app was closed, mark by mark (41d's round one, H1): the run goes on,
  // its stands Auto-pause's as they were.
  if (stepsAnswerForTimeAway()) return null;
  return Math.max(seen, lastOpenEnd(run), indoor.counts[indoor.counts.length - 1]?.[0] ?? 0);
}

async function readKeptRun(mine: number, now: number): Promise<LiveRun | null> {
  await readRunChoices();
  try {
    const state = await readState();
    if (state === null) return null;
    const points = await readParts(state.files, pointsFile, (value) => {
      const kept = keptRunPointsSchema.safeParse(value);
      return kept.success ? kept.data : null;
    });
    const hearts = await readParts(state.heartFiles, heartFile, (value) => {
      const kept = keptRunHeartSchema.safeParse(value);
      return kept.success ? kept.data : null;
    });
    const motions = await readParts(state.motionFiles, motionFile, (value) => {
      const kept = keptRunMotionSchema.safeParse(value);
      return kept.success ? kept.data : null;
    });
    const heart = hearts.list;
    const motion = motions.list;
    // A run started, finished or forgotten while this was read is the one there is now: nothing of this read is kept.
    if (mine !== generation) return current;
    // What was read is written again from the first file at the next write.
    if (points.lost) unwritten = points.list.length;
    if (hearts.lost) heartUnwritten = heart.length;
    if (motions.lost) motionUnwritten = motion.length;
    // An indoor run's step counts (37q-ii-a): one file that does not read loses its counts, never the run.
    const keptIndoor = state.indoor;
    const stepCounts =
      keptIndoor === null
        ? null
        : await readParts(keptIndoor.stepFiles, stepsFile, (value) => {
            const kept = keptRunStepsSchema.safeParse(value);
            return kept.success ? kept.data : null;
          });
    // A run started, finished or forgotten while this was read is the one there is now.
    if (mine !== generation) return current;
    if (stepCounts?.lost === true) stepsUnwritten = stepCounts.list.length;
    const last = points.list[points.list.length - 1];
    current = {
      runId: state.runId,
      userId: state.userId,
      startedAt: state.startedAt,
      phase: state.phase,
      pausedByPerson: state.pausedByPerson,
      autoPause: state.autoPause,
      pauses: state.pauses,
      points: points.list,
      finishedMs: state.finishedMs,
      lastFix: last === undefined ? null : { at: state.startedAt + last[0], accuracyM: last[3] },
      here: last === undefined ? null : [last[1], last[2]],
      guide: state.guide,
      heart,
      motion,
      still: state.still,
      datedBack: state.datedBack,
      clockGapMs: state.clockGapMs,
      indoor:
        keptIndoor === null || stepCounts === null
          ? null
          : {
              counts: stepCounts.list,
              raw: keptIndoor.raw,
              steps: keptIndoor.steps,
              pausedSteps: keptIndoor.pausedSteps,
              stepsOff: keptIndoor.stepsOff,
              armed: keptIndoor.armed,
              basis: keptIndoor.basis,
            },
      timeZone: state.timeZone,
    };
    seenMs = state.seenMs;
    const away = indoorAwayFrom(current, state.seenMs, now);
    if (away !== null) {
      // Paused there, quietly: the person opens the app perhaps hours later, and "Run paused" then would be wrong. The
      // counter's first reading now comes while the person's pause holds, so its steps are none of the run's (B2).
      fenceAt(current, away);
      current.pauses.push([away, null]);
      current.phase = "paused";
      current.pausedByPerson = true;
      seenMs = away;
      // A write that fails (a full phone) leaves the run in memory, written again at the next write (37t's round one, L1).
      await keep(current).catch(() => undefined);
      if (mine !== generation) return current;
    }
    if (current.phase !== "finished") {
      holdMonitor(current.userId);
      // Indoors the steps, never the motion (no still stretches indoors).
      if (current.indoor != null) startIndoor(current);
      else startMotion();
    }
    // A still stretch Auto-pause off had open (37k) is judged as the stop it is: moving on closes it.
    const stillOpen = current.still[current.still.length - 1];
    auto =
      current.phase === "paused"
        ? autoPausedFrom(current.pausedByPerson ? openPauseFrom(current) : stopFrom(current))
        : !current.autoPause && stillOpen !== undefined && stillOpen[1] === null
          ? autoPausedFrom(stillOpen[0])
          : AUTO_START;
    wheelsAtPause = false;
    // Learnt again from the first delivery: the points' clock may have moved while the app was closed (A1).
    phoneLessGpsMs = null;
    primeVoice(current);
    // The app was closed mid-run: a step begun since was said by nobody, so what is left of the step
    // it is on is said now, and the steps ahead are handed over again.
    if (current.guide !== null && current.phase === "running") {
      guideLookAt = 0;
      const was = current.guide.at.index;
      guideNow(current, now, true);
      if (current.guide.at.index !== was) {
        say([nowLine(current.guide, movingMsOf(current, now), runMetres(current), choices.units)]);
        await writeState(current).catch(() => undefined);
      }
      scheduleGuide(current, now);
    }
    tell();
    return current;
  } catch {
    // Nothing read is no run; a run already in memory is still the run (37t's round one, L1: a delivery then stopped the
    // location of a run the screen showed going).
    return current;
  }
}

// ── Taking points ─────────────────────────────────────────────────────────────────────────────

/** Write the open file at most this often while running: a run that stops without warning loses
 *  no more than this. */
const WRITE_EVERY_MS = 10_000;

/** The phone's points, as Android hands them over (one a second, or several at once after the
 *  screen was off). Points before Go or after Finish are not the run's. */
export async function takeLocations(data: unknown, now: number = Date.now()): Promise<void> {
  const parsed = phoneLocationsSchema.safeParse(data);
  if (!parsed.success) return;
  const mine = generation;
  const run = current ?? (await loadRun(now));
  if (mine !== generation) return;
  if (run === null) {
    // No run to hand these to (its files gone or unreadable): Android's location service is going for nobody, with its
    // notification and nothing on the screen to stop it (the second running hunt, A4). Start sets the run before it asks
    // for the location, and Save and Discard stop it themselves.
    await stopLocations();
    return;
  }
  // An indoor run has no route (37q-ii-a): a point Android hands over is none of its.
  if (run.indoor != null) return;
  if (run.phase === "finished") {
    await takeLate(run, parsed.data.locations, mine);
    return;
  }
  const was = run.phase;
  /** When the Auto-pause this batch ended had begun. */
  let resumedFrom: number | null = null;
  // Before the points: Auto-pause reads the motion of their seconds (37j).
  takeMotion(run);
  learnClock(run, parsed.data.locations, now);
  const gap = run.clockGapMs ?? 0;
  learnPhoneLessGps(run, parsed.data.locations, now);
  let full = false;
  let feltFrom = run.feltStillFrom ?? null;
  for (const location of parsed.data.locations) {
    const at = location.timestamp - gap - run.startedAt;
    const lastAt = Math.max(run.points[run.points.length - 1]?.[0] ?? -1, pausedTail[pausedTail.length - 1]?.[0] ?? -1);
    if (at < 0 || at <= lastAt) continue;
    // The server takes a day at most: a run left going past it ends there, kept whole.
    if (at > RUN_MAX_ELAPSED_MS) {
      full = true;
      break;
    }
    const accuracyM = location.coords.accuracy ?? null;
    const point: RunPoint = [at, location.coords.latitude, location.coords.longitude, accuracyM === null ? null : Math.round(accuracyM * 10) / 10];
    run.lastFix = { at: location.timestamp - gap, accuracyM };
    if (accuracyM === null || accuracyM <= GPS_WORST_ACCURACY_M) run.here = [point[1], point[2]];
    // Past the most pauses a run may hold, Auto-pause pauses no more, but still starts one it holds. With
    // Auto-pause off the same rule runs while the run does, and opens and closes still stretches instead (37k).
    if (run.autoPause ? run.pauses.length < RUN_MAX_PAUSES || run.phase === "paused" : run.phase === "running") {
      const feel = feelAt(run.motion, at + (phoneLessGpsMs ?? 0));
      const next = nextAutoPause(auto, { at, lat: point[1], lng: point[2], accuracyM, speed: location.coords.speed ?? null, feel });
      auto = next.state;
      // Still felt and not yet decided (37r): the seconds the rule is counting, while the phone felt still within the
      // gap the rule itself bridges; a slow walk under a weak signal that feels neither keeps its metres.
      const counting = auto.stillRun;
      feltFrom = !auto.paused && counting !== null && at - counting.lastAt <= RUN_GAP_MS ? counting.firstAt : null;
      const change = next.change;
      if (!run.autoPause) {
        if (change?.kind === "pause") openStill(run, change.at);
        else if (change?.kind === "resume") closeStill(run, change.at);
        if (change !== null) writtenAt = 0;
      } else if (change?.kind === "pause" && run.phase === "running") {
        // The clock stops where it stands (37k), even for points handed over late (the app brought back with a
        // backlog: round one, L1): the seconds back to where the stop began are standing, as a pause is, and the
        // points among them stay the run's, so the stand is seen to its end.
        const stopAt = Math.max(change.at, lastOpenEnd(run));
        const pauseAt = Math.max(at, elapsedMs(run, now), lastOpenEnd(run));
        keepDatedBack(run, stopAt, pauseAt);
        run.pauses.push([pauseAt, null]);
        run.phase = "paused";
        run.pausedByPerson = false;
        writtenAt = 0; // a change of phase is written at once
      } else if (change?.kind === "resume" && run.phase === "paused" && !run.pausedByPerson) {
        resumedFrom = stopFrom(run);
        // Started again from before the clock stopped (a phone on wheels, a walk dated back): the pause goes,
        // and the still stretch ends where the moving began.
        undoDatedBack(run, change.at);
        closePause(run, change.at);
        run.phase = "running";
        // The steps that started the clock again were taken while paused: they are the run's.
        for (const kept of pausedTail) {
          if (kept[0] < change.at || run.points.length >= RUN_MAX_POINTS) continue;
          run.points.push(kept);
          unwritten += 1;
        }
        for (const [ms, bpm] of pausedHeart) if (ms >= change.at) keepHeart(run, ms, bpm);
        pausedHeart = [];
        writtenAt = 0;
      }
    } else feltFrom = null;
    // While paused no point is kept but the last few, for the steps that may start the clock again:
    // the server leaves points inside a pause out, and a run left paused never fills the phone. A point from
    // before the pause began (a batch handed over late) is the run's.
    if (run.phase === "paused" && at >= (openPauseFrom(run) ?? 0)) pausedTail = [...pausedTail, point].slice(-PAUSED_TAIL);
    else {
      if (run.phase !== "paused") pausedTail = [];
      run.points.push(point);
      unwritten += 1;
    }
    if (run.points.length >= RUN_MAX_POINTS) {
      full = true;
      break;
    }
  }
  if (mine !== generation || current?.runId !== run.runId) return;
  run.feltStillFrom = feltFrom;
  takeHeart(run);
  current = { ...run };
  if (full) {
    // Twelve hours of points, or a day since Go: the run ends there and waits to be saved.
    await finishRun();
    return;
  }
  await afterLook(current, was, resumedFrom, now);
}

/** After a look at the points (or an indoor run's steps): what is said, the guide moved on, and the run written at
 *  most every WRITE_EVERY_MS. `resumedFrom`: when the Auto-pause this look ended had begun. */
async function afterLook(run: LiveRun, was: RunPhase, resumedFrom: number | null, now: number): Promise<void> {
  current = run;
  // Only Auto-pause pauses a run here: a pause ends the stretch the maths smooths, so a mark passed
  // before it is said at once.
  // A stop in the first seconds after Go is not spoken of, nor its end (37j): somebody who presses Start and
  // stands while the phone settles hears nothing until they move off. The screen shows it as always.
  if (current.phase === "running" && was === "paused") {
    const hushed = resumedFrom !== null && resumedFrom < START_HUSH_MS;
    say([...(hushed ? [] : [PAUSE_WORDS.resumed]), ...markNow(current, false), ...resumeLines(current, now, hushed)]);
    scheduleGuide(current, now);
    writtenAt = 0;
  } else if (current.phase === "running") {
    warmVoice(now);
    const step = guideNow(current, now, false);
    if (step.moved) writtenAt = 0;
    say([...markNow(current, false), ...step.lines]);
  } else if (was === "running") {
    // Stopped at a crossing as a step began: a step begun after the person stopped (by the clock, or skipped
    // while standing) begins again where the clock stopped, so once they move on it is never shorter or longer
    // than itself (37d-iii-a). The guide reads the screen's own clock, which never goes back (37k, round one, L2).
    // The guide brought to the pause first, as Pause does: points handed over late in one batch have not yet moved it
    // to the step the clock began while the person stood (the second running hunt, C3).
    const step = guideNow(current, now, true, true);
    if (step.moved) writtenAt = 0;
    const stoppedAt = stopFrom(current);
    const moving = movingMsOf(current, now);
    if (current.guide !== null && stoppedAt !== null && current.guide.at.fromMs > clockAt(current, stoppedAt)) {
      current.guide = { ...current.guide, at: { ...current.guide.at, fromMs: moving } };
      guideLookAt = 0;
      writtenAt = 0;
    }
    const from = stopFrom(current);
    hushVoice();
    say([...markNow(current, true), ...step.lines, ...(from !== null && from < START_HUSH_MS ? [] : [PAUSE_WORDS.auto])]);
    scheduleGuide(current, now);
  }
  if (now - writtenAt >= WRITE_EVERY_MS) {
    writtenAt = now;
    seenMs = elapsedMs(current, now);
    await keep(current);
  }
  tell();
}

/** Points Android hands over after Finish that were taken before it, outside a pause (a batch comes late
 *  with the screen off): the run's, kept quietly, with no Auto-pause and nothing said (round one, L2). */
async function takeLate(run: LiveRun, locations: PhoneLocations["locations"], mine: number): Promise<void> {
  const end = run.finishedMs;
  if (end === null) return;
  let added = 0;
  for (const location of locations) {
    const at = location.timestamp - (run.clockGapMs ?? 0) - run.startedAt;
    const lastAt = run.points[run.points.length - 1]?.[0] ?? -1;
    const inPause = run.pauses.some(([from, to]) => at >= from && at <= (to ?? end));
    if (at <= lastAt || at > end || inPause || run.points.length >= RUN_MAX_POINTS) continue;
    const accuracyM = location.coords.accuracy ?? null;
    run.points.push([at, location.coords.latitude, location.coords.longitude, accuracyM === null ? null : Math.round(accuracyM * 10) / 10]);
    added += 1;
  }
  if (added === 0 || mine !== generation || current?.runId !== run.runId) return;
  unwritten += added;
  current = { ...run };
  await keep(current);
  tell();
}

/** The gap between the GPS's clock and the phone's, judged from each delivery until it is decided (A6). A gap
 *  decided once points were taken with none moves them to where they belong; one before Go is not the run's. */
function learnClock(run: LiveRun, locations: PhoneLocations["locations"], now: number): void {
  if (run.clockGapMs !== null && run.clockGapMs !== undefined) return;
  const newest = locations[locations.length - 1];
  if (newest === undefined) return;
  const judged = judgeClock(clockGuess, newest.timestamp - now, now);
  if ("guess" in judged) {
    clockGuess = judged.guess;
    return;
  }
  clockGuess = null;
  run.clockGapMs = judged.decided;
  // The points' clock has just changed: the gap to the phone's is learnt again from here (A1).
  phoneLessGpsMs = null;
  writtenAt = 0;
  if (judged.decided === 0) return;
  const moved = (list: RunPoint[]): RunPoint[] => list.map(([at, lat, lng, acc]): RunPoint => [at - judged.decided, lat, lng, acc]).filter(([at]) => at >= 0);
  run.points = moved(run.points);
  pausedTail = moved(pausedTail);
  unwritten = run.points.length;
  auto = AUTO_START;
}

/** The phone's clock less the points', at its smallest over this run's deliveries, learnt only once the gap between
 *  the clocks is decided (A1). A newest point dated more than CLOCK_GAP_MS in the phone's future is a glitch and left
 *  out: one would hold the number for the whole run. */
function learnPhoneLessGps(run: LiveRun, locations: PhoneLocations["locations"], now: number): void {
  if (run.clockGapMs === null || run.clockGapMs === undefined) return;
  const newest = locations[locations.length - 1];
  if (newest === undefined) return;
  const less = now - (newest.timestamp - run.clockGapMs);
  if (less < -CLOCK_GAP_MS) return;
  phoneLessGpsMs = phoneLessGpsMs === null ? less : Math.min(phoneLessGpsMs, less);
}

/** The end of the last closed pause: a new one never starts inside it. */
const lastOpenEnd = (run: LiveRun): number => run.pauses[run.pauses.length - 1]?.[1] ?? 0;

/** Where the open Auto-pause's stop began: the start of the seconds it was dated back over (37k), or the pause's
 *  own start; null when none is open. */
function stopFrom(run: LiveRun): number | null {
  const from = openPauseFrom(run);
  const back = run.datedBack[run.datedBack.length - 1];
  return from !== null && back !== undefined && back[1] === from ? back[0] : from;
}

/** When the open pause began; null when none is open. */
function openPauseFrom(run: LiveRun): number | null {
  const open = run.pauses[run.pauses.length - 1];
  return open === undefined || open[1] !== null ? null : open[0];
}

/** Ends the open pause at `at`. One ended where it began was no pause (Auto-pause undoing a stop that was
 *  a phone on wheels, 37j): it is not kept. */
function closePause(run: LiveRun, at: number): void {
  const open = run.pauses[run.pauses.length - 1];
  if (open === undefined || open[1] !== null) return;
  if (at <= open[0]) run.pauses.pop();
  else open[1] = at;
}

/** Android's own start of the app to take a point runs this before anything else (index.ts). */
export function startRunTask(): void {
  TaskManager.defineTask(RUN_TASK, async ({ data, error }) => {
    if (error !== null) return;
    await takeLocations(data);
  });
}

// ── What the person presses ───────────────────────────────────────────────────────────────────

/** Asked of Android: the most exact location, once a second, through the service and its notification. Of an iPhone (41d):
 *  the same, never paused by the iPhone itself, going on with the screen locked (the app's IPHONE_BACKGROUND) with the
 *  iPhone's location mark at the top. */
export const RUN_LOCATION_OPTIONS: Location.LocationTaskOptions = {
  accuracy: Location.Accuracy.BestForNavigation,
  timeInterval: 1000,
  distanceInterval: 0,
  pausesUpdatesAutomatically: false,
  showsBackgroundLocationIndicator: true,
  activityType: Location.ActivityType.Fitness,
  foregroundService: {
    notificationTitle: RUN_NOTIFICATION.title,
    notificationBody: RUN_NOTIFICATION.body,
    notificationColor: colours.orange,
    killServiceOnDestroy: false,
  },
};

/** The phone's zone as a run keeps it: a name of 1 to 64 characters, as the server reads it (a longer one would have the
 *  whole run refused), or none. */
export const runTimeZone = (zone: string | null): string | null => {
  const name = zone?.trim() ?? "";
  return name.length >= 1 && name.length <= 64 ? name : null;
};

/** Go: the run starts now. Its id is made here, so a run sent twice is the same run. */
/** `indoor` (37q-ii-a): an indoor run, its steps measured with `basis`; `stepsOff` when Start was pressed without steps
 *  (Physical activity not allowed, or no counter). No location is asked for it. */
export async function startRun(
  userId: string,
  runId: string,
  autoPause: boolean,
  now: number = Date.now(),
  guide: KeptRunGuide | null = null,
  indoor: { basis: StepBasis; stepsOff: boolean } | null = null,
): Promise<LiveRun> {
  const run: LiveRun = {
    runId,
    userId,
    startedAt: now,
    phase: "running",
    pausedByPerson: false,
    autoPause,
    pauses: [],
    points: [],
    finishedMs: null,
    lastFix: null,
    here: null,
    guide,
    heart: [],
    motion: [],
    still: [],
    datedBack: [],
    clockGapMs: null,
    indoor: indoor === null ? null : { counts: [], raw: null, steps: 0, pausedSteps: 0, stepsOff: indoor.stepsOff, armed: false, basis: indoor.basis },
    timeZone: runTimeZone(phoneTimeZone()),
  };
  generation += 1;
  current = run;
  auto = AUTO_START;
  wheelsAtPause = false;
  voice = VOICE_START;
  pausedTail = [];
  pausedHeart = [];
  clockGuess = null;
  phoneLessGpsMs = null;
  seenMs = 0;
  loaded = true;
  loading = null;
  unwritten = 0;
  heartUnwritten = 0;
  motionUnwritten = 0;
  stepsUnwritten = 0;
  lastFullLook = 0;
  writtenAt = now;
  // Readings from before Go are not the run's.
  takeHeartReadings();
  holdMonitor(userId);
  if (run.indoor != null) {
    // Indoors the phone's step counter, never the GPS nor the motion (37q-ii-a): its first reading is where the run's
    // steps begin.
    startIndoor(run);
    readSteps(run);
  } else {
    startMotion();
    motionReadings();
  }
  guideLookAt = 0;
  await writeState(run);
  tell();
  warmedAt = 0;
  warmVoice(now);
  if (guide !== null) {
    say([beginLine(guide, 0, choices.units)]);
    scheduleGuide(run, now);
  }
  if (run.indoor == null) await Location.startLocationUpdatesAsync(RUN_TASK, RUN_LOCATION_OPTIONS);
  return run;
}

export async function pauseRun(now: number = Date.now()): Promise<void> {
  await untilStepsSettled(current);
  const run = current;
  if (run === null || run.phase === "finished") return;
  const was = run.phase;
  // The guide is moved on to the pause, so the step it holds is the one the person is on.
  const step = was === "running" ? guideNow(run, now, true) : { lines: [] };
  takeHeart(run);
  // From the time the screen shows, which the GPS's own clock can put a second ahead of the phone's: a
  // pause never takes the clock back.
  if (run.phase === "running") {
    // Indoors (37q-ii-a): the steps up to now taken in first; a stand at their end that no look saw (the screen was off)
    // is where the pause begins (the fourth re-check, L5).
    readSteps(run);
    const at = lateStandAt(run, now) ?? Math.max(elapsedMs(run, now), lastOpenEnd(run));
    closeStill(run, at);
    fenceAt(run, at);
    run.pauses.push([at, null]);
  }
  run.phase = "paused";
  run.pausedByPerson = true;
  wheelsAtPause = auto.wheels;
  auto = autoPausedFrom(openPauseFrom(run), wheelsAtPause);
  seenMs = elapsedMs(run, now);
  current = { ...run };
  if (was === "running") {
    hushVoice();
    say([...markNow(current, true), ...step.lines, PAUSE_WORDS.person]);
  }
  scheduleGuide(current, now);
  await keep(current);
  tell();
}

export async function resumeRun(now: number = Date.now()): Promise<void> {
  const run = current;
  if (run === null || run.phase !== "paused") return;
  // What the monitor sent while paused is not the run's.
  takeHeartReadings();
  // Indoors (37q-ii-a): the steps taken while paused taken in before the pause's end is marked, so none is the run's;
  // after Resume pressed, Auto-pause waits for a step (the phone may have been put down on the treadmill).
  readSteps(run);
  const resumeAt = elapsedMs(run, now);
  fenceAt(run, resumeAt);
  closePause(run, resumeAt);
  const byPerson = run.pausedByPerson;
  // Resume is only ever pressed: the phone may lie on the treadmill now, paused by the person or by Auto-pause.
  if (run.indoor != null) run.indoor.armed = false;
  run.phase = "running";
  run.pausedByPerson = false;
  auto = autoRunning(byPerson ? wheelsAtPause : auto.wheels);
  run.feltStillFrom = null;
  pausedTail = [];
  pausedHeart = [];
  seenMs = resumeAt;
  current = { ...run };
  say([PAUSE_WORDS.resumed, ...resumeLines(current, now)]);
  scheduleGuide(current, now);
  await keep(current);
  tell();
  // A run taken up again after the app was closed: Android's service is started once more; indoors, the steps.
  if (current.indoor != null) startIndoor(current);
  else if (!(await Location.hasStartedLocationUpdatesAsync(RUN_TASK))) await Location.startLocationUpdatesAsync(RUN_TASK, RUN_LOCATION_OPTIONS);
}

/** Skip step (37d-iii-a): the step the screen shows ends now, the next one is said at once and the
 *  lines ahead are handed over again from it. Paused, it waits for Resume to count. */
export async function skipStep(now: number = Date.now()): Promise<void> {
  const run = current;
  if (run === null || run.phase === "finished" || run.guide === null) return;
  // First to now, so the step skipped is the one on the screen; a line a distance just began is
  // not said, as the next one is said in its place.
  // Paused too: a step the clock ended before the pause is past, and the step skipped is the one after it.
  const caught = guideNow(run, now, true, true);
  const guide = run.guide;
  if (guideDone(guide)) {
    // The last step had just ended: its line is the one said.
    say(caught.lines);
    if (caught.moved) {
      current = { ...run };
      await keep(current);
      tell();
    }
    return;
  }
  const next = guideSkip(guide, movingMsOf(run, now), runMetres(run));
  run.guide = next;
  // An Auto-pause dated back never brings a skipped step back.
  guideLookAt = 0;
  seenMs = elapsedMs(run, now);
  current = { ...run };
  say([skipLine(next, choices.units)]);
  scheduleGuide(current, now);
  await keep(current);
  tell();
}

/** Auto-pause turned on or off while a run goes on: off, a run Auto-pause had paused starts again
 *  at once; on, it judges from the next point. */
export async function setAutoPause(on: boolean, now: number = Date.now()): Promise<void> {
  const run = current;
  if (run === null || run.phase === "finished" || run.autoPause === on) return;
  if (!on && run.phase === "paused" && !run.pausedByPerson) {
    readSteps(run);
    const at = elapsedMs(run, now);
    fenceAt(run, at);
    closePause(run, at);
    run.phase = "running";
    say([PAUSE_WORDS.resumed, ...resumeLines(run, now)]);
    scheduleGuide(run, now);
  }
  // On, the stretch Auto-pause off had open ends now: Auto-pause judges the stop again from the next point.
  if (on) closeStill(run, elapsedMs(run, now));
  const wheels = run.pausedByPerson ? wheelsAtPause : auto.wheels;
  auto = run.phase === "paused" ? autoPausedFrom(openPauseFrom(run), wheels) : autoRunning(wheels);
  run.feltStillFrom = null;
  seenMs = elapsedMs(run, now);
  current = { ...run, autoPause: on };
  await keep(current);
  tell();
}

async function stopLocations(): Promise<void> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(RUN_TASK)) await Location.stopLocationUpdatesAsync(RUN_TASK);
  } catch {
    // Already stopped by Android: nothing is left running.
  }
}

/** Finish: the location stops; the run waits on the phone for Save or Discard. */
export async function finishRun(now: number = Date.now()): Promise<LiveRun | null> {
  await untilStepsSettled(current);
  const run = current;
  if (run === null) return null;
  if (run.phase === "finished") {
    quietVoice();
    releaseMonitor();
    stopMotion();
    stopIndoor();
    await stopLocations();
    return run;
  }
  // Finished before anything is waited for: points Android hands over while its location stops are not
  // the run's, so they never pause it, start it again or have anything said after Finish (testers on
  // Google Play, 2026-11-17: the voice went on after the run).
  takeHeart(run);
  // Never past a day: the most the server takes; never before the clock stopped (the GPS's own clock, which dated
  // an Auto-pause, can be a second ahead of the phone's).
  const end = Math.min(RUN_MAX_ELAPSED_MS, Math.max(now - run.startedAt, lastMarkAt(run) ?? 0, openPauseFrom(run) ?? 0));
  takeMotion(run, end);
  stopMotion();
  // Indoors (37q-ii-a): the last steps taken in, none past Finish, and the counter let go.
  readSteps(run, end);
  flushSteps(run, end, true);
  // A stand at the end of steps no look saw (the screen was off) is a pause to Finish (the fourth re-check, L5).
  const stoodFrom = lateStandAt(run, now);
  if (stoodFrom !== null && stoodFrom < end) {
    fenceAt(run, stoodFrom);
    run.pauses.push([stoodFrom, end]);
  }
  stopIndoor();
  closePause(run, end);
  closeStill(run, end);
  // Finished while the phone felt still and Auto-pause had not yet decided (37r): the seconds the screen held still are
  // standing in the saved run too, as the stop would have been, so the summary and the server show what the screen did.
  const felt = run.phase === "running" ? (run.feltStillFrom ?? null) : null;
  if (felt !== null) {
    if (run.autoPause) keepDatedBack(run, felt, end);
    else {
      openStill(run, felt);
      closeStill(run, end);
    }
  }
  const done: LiveRun = { ...run, phase: "finished", finishedMs: end, feltStillFrom: null };
  seenMs = end;
  current = done;
  quietVoice();
  releaseMonitor();
  tell();
  // The location stops even if the run cannot be written (round one, L1).
  try {
    await keep(done);
  } finally {
    await stopLocations();
  }
  return done;
}

/** Saved, or thrown away: nothing of it is left on the phone but what the outbox keeps. */
export async function forgetRun(): Promise<void> {
  generation += 1;
  // A read of the kept run under way is of the run being let go: the next asked reads again.
  loading = null;
  quietVoice();
  await stopLocations();
  const run = current;
  /** Every file of a list: those it fills, and those a short read left past its end. */
  const removeAll = (length: number, name: (i: number) => string): void => {
    const count = Math.max(Math.ceil(length / POINTS_PER_FILE), filesHad.get(name) ?? 0, 1);
    for (let i = 0; i < count; i++) files.remove(name(i));
  };
  removeAll(run?.points.length ?? 0, pointsFile);
  removeAll(run?.heart.length ?? 0, heartFile);
  removeAll(run?.motion.length ?? 0, motionFile);
  removeAll(run?.indoor?.counts.length ?? 0, stepsFile);
  filesHad.clear();
  files.remove(STATE_NEXT_FILE);
  files.remove(STATE_FILE);
  releaseMonitor();
  stopMotion();
  stopIndoor();
  stepsUnwritten = 0;
  current = null;
  auto = AUTO_START;
  wheelsAtPause = false;
  pausedTail = [];
  pausedHeart = [];
  clockGuess = null;
  phoneLessGpsMs = null;
  seenMs = null;
  tell();
}

/** A run left going a day or more: it ends there by itself, and waits to be saved. */
export const runIsFull = (run: LiveRun, now: number): boolean =>
  run.phase !== "finished" && (now - run.startedAt >= RUN_MAX_ELAPSED_MS || run.points.length >= RUN_MAX_POINTS || (run.indoor?.counts.length ?? 0) >= RUN_MAX_POINTS);
