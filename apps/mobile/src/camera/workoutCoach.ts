import type { Say } from "@app/movement";
import type { VoiceWhen, WorkoutRun } from "@app/shared";
import { asking, type Press } from "../library/workoutRun";
import { SOUND_LATE_MS } from "../library/workoutSounds";
import { cameraFileOf } from "./cameraExercises";
import type { HowTos } from "./howTos";
import { COACH_WORDS, clipOf, wordsFor, type Clip } from "./voice";

// The coach through the whole workout (ROADMAP Stage 5 53j; spec Part 2 §12.6; Kd, rulings/2026-12-16-53j-plan.md): what is
// said as a set ends, in its rest and as the next set nears, however the set was counted. The movement engine's own coach
// speaks during a camera set; these lines go by the workout's clock, so none of them ever says how a set was done, but the
// set's own end where the camera judged it ("Great form.").
//
//   - a set ends: "Set complete.", then, where a rest of 30 s or more follows, "Rest." and one line of encouragement; after
//     "Great form.", or a set ended with nothing done, no encouragement. The workout's last set: "Workout complete.". Then quiet.
//   - near the rest's end: before another exercise "Next exercise."; how to do the exercise coming, where one is recorded and
//     it is still to be said (`howTos.ts`); then "Get ready.", where the next set begins by itself.
//   - a shorter rest has the set's end and one line near its own: "Get ready.", or "Next exercise." where the workout will
//     ask how that exercise is counted.
// Pure but for what it remembers of this workout: how often each line was said, so that every wording is heard before one
// comes back, and the rest "Next exercise." was said in.

/** A rest shorter than this has no room for the rest's own lines and a quiet between them. */
export const SHORT_REST_MS = 30_000;
/** How long before the rest's end each line starts. The longest how-to (7.44 s) ends before "Get ready.", which ends before
 *  the beeps of the last 3 s (a test holds the recorded clips to it). */
export const NEXT_AT_MS = 16_500;
export const HOW_TO_AT_MS = 14_000;
export const READY_AT_MS = 5500;

/** What a press makes heard: the voice stopped first, then these clips, one after the other. `lasting`: true whenever they
 *  are heard, so they wait behind a line that is speaking. */
export interface Heard {
  readonly hush: boolean;
  readonly clips: readonly Clip[];
  readonly lasting: boolean;
}

const NOTHING: Heard = { hush: false, clips: [], lasting: false };
const HUSH: Heard = { hush: true, clips: [], lasting: false };

/** The words of how to do a Library exercise, where a clip is recorded: its camera file's. */
export const howToOf = (exercise: string): string | null => cameraFileOf(exercise)?.cue?.words ?? null;

const left = (r: WorkoutRun): number => (r.phaseEndsAt ?? 0) - r.activeMs;

export class WorkoutCoach {
  readonly workoutId: string;
  /** How often each line was said in this workout, by its first wording: the camera's coach counts in it too. */
  readonly said = new Map<string, number>();
  private readonly order: string;
  /** The rest "Next exercise." was said in, by the sets done before it. */
  private nextSaidIn = -1;

  /** Made as the workout starts, or is taken up again after the app was closed: its wordings then come in another order. */
  constructor(
    run: WorkoutRun,
    private readonly howTos: HowTos,
  ) {
    this.workoutId = run.workoutId;
    this.order = `${run.workoutId}/${String(run.done.length)}`;
  }

  /** The clip of what the camera's coach says. */
  clip(say: Pick<Say, "words" | "times">): Clip | null {
    return clipOf(say, this.order);
  }

  /** The clip of one of the workout's own lines, in its next wording. */
  line(when: Exclude<VoiceWhen, "rule">): Clip | null {
    return this.next(wordsFor(when));
  }

  /** Whether the exercise's how-to is still to be said in this workout. */
  howToDue(exercise: string, now: number): boolean {
    return howToOf(exercise) !== null && this.howTos.due(exercise, this.workoutId, now);
  }

  howToSaid(exercise: string, now: number): void {
    this.howTos.said(exercise, this.workoutId, now);
  }

  /** What this press makes heard: `before` and `after` it, the workout (null when it ended with nothing to keep). `sound`:
   *  whether the person has sound on; with it off nothing is said, nor taken as said. */
  hear(before: WorkoutRun, after: WorkoutRun | null, p: Press, now: number, sound: boolean): Heard {
    if (after === null) return HUSH;
    const late = p.kind === "back" || (p.kind === "tick" && now - before.seenAt > SOUND_LATE_MS);
    const last = after.done[after.done.length - 1];
    if (last !== undefined && after.done.length > before.done.length) {
      this.howTos.done(last.exercise, this.workoutId, now);
      return sound && !late ? { hush: false, clips: this.setEnd(before, after, p, last.done > 0), lasting: true } : NOTHING;
    }
    // Paused, ended, or the rest cut short: what is being said of it stops.
    if (p.kind !== "tick" && (p.kind === "pause" || after.phase !== before.phase || after.ex !== before.ex)) return HUSH;
    if (!sound || late || p.kind !== "tick" || last === undefined || before.phase !== "rest" || after.phase !== "rest" || before.paused || after.paused) return NOTHING;
    return { hush: false, clips: this.restNears(before, after, last.exercise, now), lasting: false };
  }

  private setEnd(before: WorkoutRun, after: WorkoutRun, p: Press, worked: boolean): Clip[] {
    if (after.phase === "done") return this.clips(this.line("workout complete"));
    // Follow along's own timer has said its set is complete.
    const judged = p.kind === "cameraDone" ? (p.say ?? null) : null;
    const complete = p.kind === "followed" ? null : judged !== null ? this.clip(judged) : this.line("set complete");
    // A set ended while paused leaves its rest waiting.
    if (after.paused) return this.clips(complete);
    if (after.phase !== "rest") return this.clips(complete, after.ex !== before.ex ? this.line("next exercise") : null);
    if (left(after) < SHORT_REST_MS) return this.clips(complete);
    return this.clips(complete, this.line("rest"), worked && judged?.words !== COACH_WORDS.greatSet ? this.line("encourage") : null);
  }

  private restNears(before: WorkoutRun, after: WorkoutRun, lastExercise: string, now: number): Clip[] {
    const passed = (ms: number): boolean => left(before) > ms && left(after) <= ms;
    const coming = after.exercises[after.ex]?.exercise ?? lastExercise;
    const another = coming !== lastExercise;
    const asks = asking({ ...after, phase: "set" });
    const long = (after.phaseEndsAt ?? 0) - after.phaseAt >= SHORT_REST_MS;
    if (long && passed(another ? NEXT_AT_MS : HOW_TO_AT_MS)) return this.clips(another ? this.nextExercise(after) : null, this.howTo(coming, now));
    if (!passed(READY_AT_MS)) return [];
    // Asked how the exercise is counted, the member begins the set by answering; followed, the clip's timer says it.
    if (asks) return this.clips(another && !long ? this.nextExercise(after) : null);
    return after.way === "camera" && after.follow === true ? [] : this.clips(this.line("get ready"));
  }

  private nextExercise(r: WorkoutRun): Clip | null {
    if (this.nextSaidIn === r.done.length) return null;
    this.nextSaidIn = r.done.length;
    return this.line("next exercise");
  }

  private howTo(exercise: string, now: number): Clip | null {
    const words = howToOf(exercise);
    if (words === null || !this.howToDue(exercise, now)) return null;
    this.howToSaid(exercise, now);
    return this.next(words);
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
