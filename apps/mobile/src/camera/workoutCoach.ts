import type { Say } from "@app/movement";
import { HOW_TO, NAME, type RunExercise, type SavedSet, type WorkoutRun } from "@app/shared";
import { asking, type Press } from "../library/workoutRun";
import { SOUND_LATE_MS } from "../library/workoutSounds";
import type { Waits } from "../sound/voiceQueue";
import { placeOf, type HowTos } from "./howTos";
import { COACH_WORDS, clipOf, wordsFor, type Clip, type OwnWhen } from "./voice";

// The coach through the whole workout (ROADMAP Stage 5 53j; spec Part 2 §12.6; Kd, rulings/2026-12-16-53j-plan.md): what is
// said as a set ends, in its rest and as the next set nears, however the set was counted. The movement engine's own coach
// speaks during a camera set; these lines go by the workout's clock, so none of them ever says how a set was done, but the
// set's own end where the camera judged it ("Great form.").
//
//   - a set ends: "Set complete.", then, where a rest of 30 s or more follows, "Rest." and one line of encouragement; after
//     "Great form.", or a set ended with nothing done, no encouragement. The workout's last set: "Workout complete.". Then quiet.
//   - near the rest's end: before another exercise "Next exercise.", its name and how to do it, in every workout, since that is where it
//     starts (Kd, 2026-12-22); before the same exercise how to do it, where its start missed it, or, a first exercise counted by
//     hand, in the first five workouts with it (`howTos.ts`); then "Get ready.", where the next set begins by itself.
//   - a shorter rest, before the same exercise: the set's end and "Get ready.". Before another exercise all of it comes at once,
//     right after the set's end: "Next exercise.", its name, how to do it (from a rest of 15 s), and "Get ready." only where the
//     how-to leaves room for it (Kd, 2026-12-17: a new exercise is always announced, whatever its rest).
//   - no rest before another exercise: "Next exercise." and its name. Where the camera counts it, its screen then says where the
//     phone goes and, once it sees the person, how to do it (53l, `setUpGuide.ts`).
// An exercise's name and its how-to are its own files, downloaded with its picture and clip and named by the Library as the
// workout started (53k): the coach says the files of that very exercise and no others. One that has not come to this phone is
// left unsaid: "Next exercise." still is, and the how-to stays owed for the next time it would be said.
// Pure but for what it remembers of this workout: how often each line was said, so that every wording is heard before one
// comes back, and the rest "Next exercise." was said in.

/** A rest shorter than this has no room for the rest's own lines and a quiet between them. */
export const SHORT_REST_MS = 30_000;
/** A rest from which a short one has room for a how-to before another exercise, and one with room for "Get ready." after it. */
export const HOW_TO_REST_MS = 15_000;
export const READY_REST_MS = 22_000;
/** How long before the rest's end each line starts. The longest how-to (7.44 s) ends before "Get ready.", which ends before
 *  the beeps of the last 3 s (a test holds the recorded clips to it). */
export const NEXT_AT_MS = 19_000;
/** What "Next exercise.", the longest name and the longest how-to take together, said one after the other. */
export const NAMED_MS = 14_000;
export const HOW_TO_AT_MS = 14_000;
export const READY_AT_MS = 5500;

/** What a press makes heard: the voice stopped first, then these clips, one after the other. `waits`: how they wait for a line
 *  that is speaking (`voiceQueue.ts`): a set's end is true whenever it is heard; a rest's lines go behind what waits. */
export interface Heard {
  readonly hush: boolean;
  readonly clips: readonly Clip[];
  readonly waits: Waits;
}

const NOTHING: Heard = { hush: false, clips: [], waits: "after" };
const HUSH: Heard = { ...NOTHING, hush: true };

/** Where one of an exercise's own files is on this phone; null until it has come. */
export type KeptFile = (file: string) => string | null;

/** The exercise the workout is at now, where it is another than the one just done; null for the same one again. */
function comingAfter(r: WorkoutRun, lastExercise: string): RunExercise | null {
  const coming = r.exercises[r.ex];
  return coming === undefined || coming.exercise === lastExercise ? null : coming;
}

const left = (r: WorkoutRun): number => (r.phaseEndsAt ?? 0) - r.activeMs;

export class WorkoutCoach {
  readonly workoutId: string;
  /** How often each line was said in this workout, by its first wording: the camera's coach counts in it too. */
  readonly said = new Map<string, number>();
  private readonly order: string;
  /** The rest "Next exercise." was said in, and the short one filled to its end by a how-to, by the sets done before each. */
  private nextSaidIn = -1;
  private filled = -1;
  /** The how-tos, and where the phone goes, asked for and not yet told of, each by its clip's id: not asked for a second time, and
   *  counted as said only once heard to the end (round one, H5 and L2). */
  private readonly asked = new Map<string, string>();

  /** Made as the workout starts, or is taken up again after the app was closed: its wordings then come in another order. */
  constructor(
    run: WorkoutRun,
    private readonly howTos: HowTos,
    private readonly kept: KeptFile,
  ) {
    this.workoutId = run.workoutId;
    this.order = `${run.workoutId}/${String(run.done.length)}`;
  }

  /** The clip of what the camera's coach says in a set of this exercise: its how-to is its own file, whatever the words; where
   *  the phone goes is counted for this exercise (53l). */
  clip(say: Say, exercise: RunExercise): Clip | null {
    if (say.kind === "how to") return this.ask(exercise);
    const clip = clipOf(say, this.order);
    if (clip !== null && say.kind === "place") this.asked.set(clip.id, placeOf(exercise.exercise));
    return clip;
  }

  /** The clip of one of the workout's own lines, in its next wording. */
  line(when: OwnWhen): Clip | null {
    return this.next(wordsFor(when));
  }

  /** Whether the exercise's how-to is to be said where the exercise starts, its first camera set or the rest that names it, come to this
   *  phone or not (it may come while the set is set up): in every workout, and in one of the two (53n; Kd, 2026-12-22). */
  howToAtStart(exercise: string): boolean {
    return ![...this.asked.values()].includes(exercise) && this.howTos.owed(exercise, this.workoutId);
  }

  /** Whether the exercise's how-to is still to be said in a rest between its own sets: in the first five workouts with it (`howToBetween`
   *  says it later too, where its start owed it). */
  howToDue(exercise: string, now: number): boolean {
    return ![...this.asked.values()].includes(exercise) && this.howTos.due(exercise, this.workoutId, now);
  }

  /** Whether it is said in this rest between the exercise's own sets. Where its start was to say it, in the rest that named it or as the
   *  camera began to count it, and it was not heard to its end (Skip rest, Pause, sound off, a short rest, its clip not come yet), in
   *  every workout (53n's review, L1); a workout's first exercise counted by hand, which no start says, in its first five. */
  private howToBetween(run: WorkoutRun, exercise: string, now: number): boolean {
    const started = run.done[0]?.exercise !== exercise || run.done.some((d) => d.exercise === exercise && d.counted === "camera");
    return started ? this.howToAtStart(exercise) : this.howToDue(exercise, now);
  }

  /** Whether where the phone goes for this exercise is still to be said in this workout: in the first three with it (53l). */
  placeDue(exercise: string, now: number): boolean {
    return this.howToDue(placeOf(exercise), now);
  }

  /** A clip asked for was heard to its end, or was not (dropped, or stopped by Skip rest, Pause, Sound off): a how-to not heard is
   *  still owed. */
  told(clip: Clip, heard: boolean, now: number): void {
    const exercise = this.asked.get(clip.id);
    if (exercise === undefined) return;
    this.asked.delete(clip.id);
    if (heard) this.howTos.said(exercise, this.workoutId, now);
  }

  /** What this press makes heard: `before` and `after` it, the workout (null when it ended with nothing to keep). `sound`:
   *  whether the person has sound on; with it off nothing is said, nor taken as said. */
  hear(before: WorkoutRun, after: WorkoutRun | null, p: Press, now: number, sound: boolean): Heard {
    if (after === null) return HUSH;
    const late = p.kind === "back" || (p.kind === "tick" && now - before.seenAt > SOUND_LATE_MS);
    const last = after.done[after.done.length - 1];
    if (last !== undefined && after.done.length > before.done.length) {
      this.howTos.done(last.exercise, this.workoutId, now);
      this.howTos.done(placeOf(last.exercise), this.workoutId, now);
      return sound && !late ? { hush: false, clips: this.setEnd(after, p, last), waits: "lasting" } : NOTHING;
    }
    // Paused, ended, or the rest cut short: what is being said of it stops.
    if (p.kind !== "tick" && (p.kind === "pause" || after.phase !== before.phase || after.ex !== before.ex)) return HUSH;
    if (!sound || late || p.kind !== "tick" || last === undefined || before.phase !== "rest" || after.phase !== "rest" || before.paused || after.paused) return NOTHING;
    return { hush: false, clips: this.restNears(before, after, last.exercise, now), waits: "after" };
  }

  private setEnd(after: WorkoutRun, p: Press, last: SavedSet): Clip[] {
    if (after.phase === "done") return this.clips(this.line("workout complete"));
    // Follow along's own timer has said its set is complete.
    const judged = p.kind === "cameraDone" ? (p.say ?? null) : null;
    const complete = p.kind === "followed" ? null : judged !== null ? clipOf(judged, this.order) : this.line("set complete");
    // A set ended while paused leaves its rest waiting.
    if (after.paused) return this.clips(complete);
    const coming = comingAfter(after, last.exercise);
    // No rest: the camera's own screen says the rest of it, once the voice is quiet (53l).
    if (after.phase !== "rest") return this.clips(complete, ...(coming === null ? [] : this.nextExercise(after, coming)));
    const rest = left(after);
    if (rest < SHORT_REST_MS) {
      if (coming === null) return this.clips(complete);
      const how = rest >= HOW_TO_REST_MS && this.howToAtStart(coming.exercise) ? this.ask(coming) : null;
      if (how !== null && rest < READY_REST_MS) this.filled = after.done.length;
      return this.clips(complete, ...this.nextExercise(after, coming), how);
    }
    return this.clips(complete, this.line("rest"), last.done > 0 && judged?.words !== COACH_WORDS.greatSet ? this.line("encourage") : null);
  }

  private restNears(before: WorkoutRun, after: WorkoutRun, lastExercise: string, now: number): Clip[] {
    const passed = (ms: number): boolean => left(before) > ms && left(after) <= ms;
    const coming = comingAfter(after, lastExercise);
    const restMs = (after.phaseEndsAt ?? 0) - after.phaseAt;
    // By what is left, not by the moment it is passed: a rest cut to less (−15) still names the exercise coming, and how to do it
    // where there is time for it.
    if (coming !== null && this.nextSaidIn !== after.done.length && left(after) <= NEXT_AT_MS) {
      return this.clips(...this.nextExercise(after, coming), left(after) >= NAMED_MS && this.howToAtStart(coming.exercise) ? this.ask(coming) : null);
    }
    const again = after.exercises[after.ex];
    if (coming === null && again !== undefined && restMs >= SHORT_REST_MS && passed(HOW_TO_AT_MS)) return this.clips(this.howToBetween(after, again.exercise, now) ? this.ask(again) : null);
    if (!passed(READY_AT_MS) || (this.filled === after.done.length && restMs < READY_REST_MS)) return [];
    // Asked how the exercise is counted, the member begins the set by answering; followed, the clip's timer says it.
    if (asking({ ...after, phase: "set" }) || (after.way === "camera" && after.follow === true)) return [];
    return this.clips(this.line("get ready"));
  }

  /** "Next exercise." and its name, once a rest. */
  private nextExercise(r: WorkoutRun, coming: RunExercise): (Clip | null)[] {
    if (this.nextSaidIn === r.done.length) return [];
    this.nextSaidIn = r.done.length;
    return [this.line("next exercise"), this.own(`${NAME}${coming.exercise}`, coming.voice?.name)];
  }

  /** The exercise's how-to, asked for; null until its file has come, and then it is still owed. */
  private ask(exercise: RunExercise): Clip | null {
    const clip = this.own(`${HOW_TO}${exercise.exercise}`, exercise.voice?.howTo);
    if (clip !== null) this.asked.set(clip.id, exercise.exercise);
    return clip;
  }

  /** One of an exercise's own clips, where it is recorded and has come to this phone. */
  private own(id: string, file: string | null | undefined): Clip | null {
    const from = typeof file === "string" ? this.kept(file) : null;
    return from === null ? null : { id, index: 0, from };
  }

  private next(words: string): Clip | null {
    const times = this.said.get(words) ?? 0;
    this.said.set(words, times + 1);
    return clipOf({ words, times }, this.order);
  }

  private clips(...all: (Clip | null)[]): Clip[] {
    return all.filter((c): c is Clip => c !== null);
  }
}
