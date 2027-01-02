// The coach (spec Part 2 §12.2 stage 7, §12.6; ROADMAP 53b-i): at most one line for what the camera has just seen, and
// silence otherwise. Pure: it reads what the engine decided (each rep judged, a hold's clock, the person lost or found)
// in the set's own time, and says what to say; the app plays it. Nothing here names an exercise: the words are the
// movement's and the exercise's own (a rep's reason, a mistake's correction) or the set's (the voice file's).
//
// What it says, and when (§12.6: "only what is happening in front of the camera"; never wrong out loud):
//   - a rep not counted: its reason, the screen's own words ("Go lower to count."), on the first such rep and every
//     other one after while the same reason comes back (never the same line rep after rep); what the camera could not
//     see ("Keep your whole body in view.") only from the second rep running, since one hidden rep (a passer-by) is
//     nobody's fault;
//   - a mistake made: its correction, once the camera saw it made in two counted reps running (a rep where it could
//     not see it neither breaks nor adds to the run), the most important first (the camera file's order), one at a
//     time; then that run starts again, so the same correction never follows itself, and it comes back in another
//     wording;
//   - fixed: "Better." on the first counted rep where a corrected mistake is seen fine; "That one counts." on the first
//     counted rep after a reason was said;
//   - the count: "Halfway.", "Two more.", "Last one." against the set's target; "Set complete." when it ends, "Set
//     complete. Great form." when every counted rep's checked mistakes the camera saw were done right (54a);
//   - encouragement, as a human coach gives it (54a, Kd 2026-12-01), only for what the camera saw: "Good form. Keep it up."
//     after reps in a row in which every checked mistake it saw was done right (an exercise whose form it does not check
//     never hears it), and "Keep pushing. Stay strong." once a set, when a rep takes clearly longer than the person's own
//     first reps (they tire);
//   - a long silence filled (53j, Kd 2026-12-16): "Keep going." once four counted reps have gone by with nothing said, and
//     "Keep holding." after 15 s of a hold with nothing said. Neither says how the member did, since nothing need have been
//     seen; neither is said on a rep in which a checked mistake was made;
//   - the exercise's how-to, once, as its first set is set up (54a), and once a set after three movements in a row that are not the
//     exercise (53n, Kd 2026-12-22): never that they were wrong;
//   - where the phone goes, and the person, as the set is set up, and that no rep has counted yet (53l, `guide`);
//   - the person lost: once, until they are back, and not again within 10 s;
//   - the phone moving (53c): "Keep the phone still.", once, until it stands again, and not again within 10 s; it outranks
//     every other line, since nothing the camera sees while it moves is read;
//   - the camera waiting for the person to hold still before it can count (54a: as they set up, or after they turn to face
//     another way), and somebody standing in their place not yet taken (back from the phone after a Pause): each once,
//     until it is over, and not again within 10 s, so that a wait is never taken for a fault (Kd, 2026-12-01).
// A correction outranks praise, praise the count, the count encouragement. A line that only encourages (praise, the count,
// encouragement) is left out when it
// would come within 0.8 s of the line before, about the length of the short count lines; the app's player makes any other line wait for
// the one speaking, so lines never talk over each other.
// Nor does the coach talk on two reps running (53j): after a line the next rep is quiet, unless what is due must be heard: a
// rep's reason, a correction, the answer to either ("Better.", "That one counts."), or "Last one.". Praise and
// encouragement also give way to a count line due on the next rep.
// A line heard every set would soon tire a member who trains every day (Kd, 2026-12-17), so how often each was said is kept
// from set to set (`said`, the host's own map for the whole workout), and the app goes through all its wordings.
import type { ExerciseCamera, Voice, VoiceWhen } from "@app/shared/movement";
import { checkedOf } from "../movement/form.js";
import type { HoldFrame } from "../movement/hold.js";
import type { RepResult } from "../movement/matcher.js";

export type SayKind =
  | "reason"
  | "correction"
  | "better"
  | "counts now"
  | "count"
  | "good form"
  | "keep pushing"
  | "keep going"
  | "keep holding"
  | "how to"
  | "place"
  | "step back"
  | "start position"
  | "no reps"
  | "lost"
  | "moved"
  | "hold still"
  | "face the phone"
  | "waiting"
  | "set complete";

export interface Say {
  /** The line, by its first wording: the screen's own words where the screen says it. */
  readonly words: string;
  readonly kind: SayKind;
  /** How many times the line was said before, in this set or, where the host keeps the map, in this workout: the app says
   *  its wordings in turn. */
  readonly times: number;
  /** Said in its first wording alone, whatever wording's turn it is: another of them would tell the person to step back, and they
   *  cannot (53l's review, H1: a barbell squatter mid-set, the bar on their shoulders). */
  readonly first?: true;
  /** When, in the set's own time, ms. */
  readonly t: number;
}

/** The set's own lines, each by its first wording, from the voice file. */
export interface CoachWords {
  readonly halfway: string;
  readonly twoMore: string;
  readonly lastOne: string;
  readonly setComplete: string;
  readonly lost: string;
  readonly moved: string;
  readonly holdStill: string;
  readonly faceThePhone: string;
  readonly waiting: string;
  readonly countsNow: string;
  readonly better: string;
  readonly goodForm: string;
  readonly keepPushing: string;
  readonly greatSet: string;
  readonly keepGoing: string;
  readonly keepHolding: string;
}

export interface CoachLimits {
  /** A correction is said once the mistake was made in this many counted reps running; again only after twice as many as
   *  the time before (2, then 4, then 8), so that a mistake kept is not nagged (the camera hunt's B8). */
  readonly repsMade: number;
  /** A line that only encourages is left out within this long of the line before, ms. */
  readonly quiet: number;
  /** The person lost, the phone moving, or a wait, is said again only this long after it was last said, ms. */
  readonly lostAgain: number;
  /** A hold's reason is said once the camera has not read the position this long, ms. */
  readonly holdUnseen: number;
  /** "Halfway." for a target of at least this many reps. */
  readonly halfwayFrom: number;
  /** "Halfway." for a hold of at least this many seconds. */
  readonly holdHalfwayFrom: number;
  /** "Two more." for a target of at least this many reps. */
  readonly twoMoreFrom: number;
  /** "Good form." after this many counted reps in a row done right, the first time in a set; `praiseAgain` after. */
  readonly praiseFirst: number;
  readonly praiseAgain: number;
  /** "Keep pushing." once a counted rep takes this many times as long as the middle of the set's first `paceOf` counted
   *  reps (the person's own pace), from the rep after them. */
  readonly tiring: number;
  readonly paceOf: number;
  /** "Great form." at the end of a set of at least this many counted reps. */
  readonly greatFrom: number;
  /** "Keep going." on the first counted rep after this many in a row with nothing said, once at least `fillAfter` ms have
   *  gone by too, so that a set of fast jumps is not talked through. */
  readonly fillReps: number;
  readonly fillAfter: number;
  /** "Keep holding." once a hold has gone this long with nothing said, ms; never within `holdClear` ms of "Halfway." to
   *  come or of the hold's end. */
  readonly holdFill: number;
  readonly holdClear: number;
}

/** The numbers are a coach's sense of when to speak, not measured thresholds: two reps running is the least "more than
 *  one rep" of §12.6; 0.8 s is about the length of the short count lines ("Two more.", 0.81 s; "Better." is 0.59; Kd's squat jumps come about a second apart, and a
 *  quiet of 2 s lost every "Last one." of theirs); 10 s lets a person back in view settle before being told again. "Halfway." from 8 reps or 20 s held, "Two more." from 4, so that a short set is not talked through.
 *  Praise after 3 good reps in a row, then 5, so that a set of 10 hears it twice at most beside its count (54a). The pace:
 *  measured on Kd's proper sets of 4 reps or more (2026-12-01), each later rep took 0.81 to 1.17 times the middle of its
 *  set's first three, so 1.5 times is a person slowing, never a fresh set's own spread. Four quiet reps and 15 quiet seconds
 *  of a hold are the plan's own (`rulings/2026-12-16-53j-plan.md`), changed freely after a click-through. */
export const COACH_LIMITS: CoachLimits = {
  repsMade: 2,
  quiet: 800,
  lostAgain: 10_000,
  holdUnseen: 2000,
  halfwayFrom: 8,
  holdHalfwayFrom: 20,
  twoMoreFrom: 4,
  praiseFirst: 3,
  praiseAgain: 5,
  tiring: 1.5,
  paceOf: 3,
  greatFrom: 2,
  fillReps: 4,
  fillAfter: 6000,
  holdFill: 15_000,
  holdClear: 5000,
};

/** The set's own lines from the voice file, each by its first wording; refused when the file lacks one. */
export function coachWords(voice: Voice): CoachWords {
  const first = (when: VoiceWhen): string => {
    const words = voice.lines.find((l) => l.when === when)?.wordings[0];
    if (words === undefined) throw new Error(`The voice file has no "${when}" line.`);
    return words;
  };
  return {
    halfway: first("halfway"),
    twoMore: first("two more"),
    lastOne: first("last one"),
    setComplete: first("set complete"),
    lost: first("lost"),
    moved: first("moved"),
    holdStill: first("hold still"),
    faceThePhone: first("face the phone"),
    waiting: first("waiting"),
    countsNow: first("counts now"),
    better: first("better"),
    goodForm: first("good form"),
    keepPushing: first("keep pushing"),
    greatSet: first("great set"),
    keepGoing: first("keep going"),
    keepHolding: first("keep holding"),
  };
}

export class Coach {
  private readonly corrections: ReadonlyMap<string, string>;
  private lastAt = Number.NEGATIVE_INFINITY;
  /** Each checked mistake's run of counted reps it was made in. */
  private readonly runs = new Map<string, number>();
  /** Mistakes corrected and not yet seen fine. */
  private readonly told = new Set<string>();
  /** How many times each mistake's correction was said this set: a rep done right does not take it back. */
  private readonly toldTimes = new Map<string, number>();
  /** A reason was said, and no rep has counted since. */
  private reasonTold = false;
  /** The reason of the last reps not counted that gave one, and how many ran. */
  private reason: { words: string; run: number } | null = null;
  /** Each state said once while it lasts (the person lost, the phone moving, a wait): whether it is on, and when it was
   *  last said. */
  private readonly states = new Map<SayKind, { on: boolean; at: number }>();
  private halfwayHeld = false;
  private unreadSince: number | null = null;
  private holdTold = false;
  private ended = false;
  /** The exercise's how-to; null with none. */
  private readonly howToWords: string | null;
  private howToSaid = false;
  /** Counted reps in a row in which every checked mistake the camera saw was done right, and how often praise was said. */
  private goodRun = 0;
  private praised = 0;
  /** Whether every counted rep so far was so (a rep refused for a mistake, or one that fell short, breaks it), and the
   *  counted reps' times. */
  private allGood = true;
  private readonly times: number[] = [];
  private pushed = false;
  /** Reps judged so far, and the one a line was last said on or after (0: before the first; -1: no line yet). */
  private reps = 0;
  private spokeAt = -1;
  /** Counted reps since the last line, and when the first rep, or a hold, began. */
  private quietReps = 0;
  private beganAt: number | null = null;

  /** `said`: how often each line was said, by its first wording; the host hands in one map for all the sets of a workout. `howTo`: the
   *  words that say how to do it, where they are not its camera file's own: a hold has none, and its movement's file says them (54q-ii). */
  constructor(
    exercise: ExerciseCamera | null,
    private readonly words: CoachWords,
    private readonly limits: CoachLimits = COACH_LIMITS,
    private readonly said: Map<string, number> = new Map<string, number>(),
    howTo: string | null = null,
  ) {
    const out = new Map<string, string>();
    if (exercise !== null) for (const m of checkedOf(exercise)) if ("words" in m.coach) out.set(m.id, m.coach.words);
    this.corrections = out;
    this.howToWords = exercise?.cue?.words ?? howTo;
  }

  /** The exercise's how-to (its camera file's `cue`), once: the app asks for it while the exercise's first set is set up,
   *  when nothing else is to be said. */
  howTo(t: number): Say | null {
    return this.howToSaid ? null : this.howToAgain(t);
  }

  /** The how-to, said before or not (53n): the person has made some other movement three times in a row (`CameraFrame.others`). The
   *  app asks for it once a set at most. */
  howToAgain(t: number): Say | null {
    if (this.howToWords === null) return null;
    this.howToSaid = true;
    return this.say(this.howToWords, "how to", t);
  }

  /** Where the phone goes, and the person (53l): the app decides which line and when, from what the camera sees of them
   *  (`setUpGuide.ts`); its turn and its wordings are the coach's. */
  guide(words: string, kind: "place" | "step back" | "start position" | "no reps", t: number): Say {
    return this.say(words, kind, t);
  }

  /** A rep judged: `count`, the set's count as the screen shows it (the person's own changes with it); `target`, its reps
   *  (null with none). */
  rep(rep: RepResult, count: number, target: number | null): Say | null {
    const t = rep.end;
    this.reps += 1;
    this.beganAt ??= rep.start;
    if (rep.verdict === "counted") return this.counted(rep, count, target, t);
    // A rep refused for a mistake, or one that fell short (a quarter rep: the camera file's "counting" mistake, told "Go
    // lower to count."), is a mistake the camera saw: no praise run goes through it, and the set is not "great form"
    // (round one, H1). Another movement, or a rep it could not see, is neither.
    if (rep.verdict === "refused" || rep.verdict === "short") {
      this.allGood = false;
      this.goodRun = 0;
    }
    if (rep.reason === null) return null;
    const run = this.reason?.words === rep.reason ? this.reason.run + 1 : 1;
    this.reason = { words: rep.reason, run };
    // What the camera could not see is said from the second rep running, every other rep; a rep that fell short or was
    // refused, from the first.
    const due = rep.verdict === "unseen" ? run % 2 === 0 : run % 2 === 1;
    if (!due) return null;
    if (rep.verdict !== "unseen") this.reasonTold = true;
    return this.say(rep.reason, "reason", t);
  }

  private counted(rep: RepResult, count: number, target: number | null, t: number): Say | null {
    this.reason = null;
    this.quietReps += 1;
    // Nothing was said on the rep before, so this one may be spoken on.
    const free = this.spokeAt < this.reps - 1;
    let correction: string | null = null;
    let better = false;
    for (const f of rep.form) {
      if (f.status === "unseen") continue;
      if (f.status === "fine") {
        this.runs.set(f.mistake, 0);
        if (this.told.delete(f.mistake)) better = true;
        continue;
      }
      const run = (this.runs.get(f.mistake) ?? 0) + 1;
      this.runs.set(f.mistake, run);
      const words = this.corrections.get(f.mistake);
      const times = this.toldTimes.get(f.mistake) ?? 0;
      if (correction === null && words !== undefined && run >= this.limits.repsMade * 2 ** times) {
        correction = f.mistake;
        this.runs.set(f.mistake, 0);
        this.told.add(f.mistake);
        this.toldTimes.set(f.mistake, times + 1);
      }
    }
    const countsNow = this.reasonTold;
    this.reasonTold = false;
    // Done right: at least one checked mistake seen, and every one seen fine. A rep the camera saw no form of is neither.
    const seen = rep.form.filter((f) => f.status !== "unseen");
    const good = seen.length > 0 && seen.every((f) => f.status === "fine");
    this.goodRun = good ? this.goodRun + 1 : 0;
    if (!good) this.allGood = false;
    this.times.push(rep.end - rep.start);
    if (correction !== null) return this.say(this.corrections.get(correction) ?? "", "correction", t);
    if (better) return this.encourage(this.words.better, "better", t);
    if (countsNow) return this.encourage(this.words.countsNow, "counts now", t);
    const line = target === null ? null : this.countLine(count, target);
    if (line !== null) return free || line === this.words.lastOne ? this.encourage(line, "count", t) : null;
    // The rep that reaches the target ends the set: "Set complete." follows, nothing before it.
    if (target !== null && count >= target) return null;
    if (!free || (target !== null && this.countLine(count + 1, target) !== null)) return null;
    if (this.tiring()) {
      const said = this.encourage(this.words.keepPushing, "keep pushing", t);
      if (said !== null) this.pushed = true;
      return said;
    }
    const praiseAt = this.praised === 0 ? this.limits.praiseFirst : this.limits.praiseAgain;
    if (this.goodRun >= praiseAt) {
      const said = this.encourage(this.words.goodForm, "good form", t);
      if (said !== null) {
        this.praised += 1;
        this.goodRun = 0;
      }
      return said;
    }
    // A long silence: never on a rep the camera saw a mistake in, where "Keep it up." would be heard as "that was right"; and
    // not one rep before praise is earned, which says more.
    const filled = this.quietReps > this.limits.fillReps && this.silentFor(t) >= this.limits.fillAfter;
    if (!filled || seen.some((f) => f.status === "made") || this.goodRun + 1 === praiseAt) return null;
    return this.say(this.words.keepGoing, "keep going", t);
  }

  /** How long nothing has been said, since the set's first rep, or its hold, began. */
  private silentFor(t: number): number {
    return t - Math.max(this.lastAt, this.beganAt ?? t);
  }

  /** Whether this counted rep took clearly longer than the person's own pace (the middle of the set's first counted reps),
   *  once a set: they tire. */
  private tiring(): boolean {
    const L = this.limits;
    if (this.pushed || this.times.length <= L.paceOf) return false;
    const pace = [...this.times.slice(0, L.paceOf)].sort((a, b) => a - b)[Math.floor(L.paceOf / 2)] ?? 0;
    const last = this.times[this.times.length - 1] ?? 0;
    return pace > 0 && last >= L.tiring * pace;
  }

  private countLine(count: number, target: number): string | null {
    if (count === target - 1 && target >= 2) return this.words.lastOne;
    if (count === target - 2 && target >= this.limits.twoMoreFrom) return this.words.twoMore;
    if (count === Math.ceil(target / 2) && target >= this.limits.halfwayFrom) return this.words.halfway;
    return null;
  }

  /** Each answer: whether the screen has lost the person (unseen long enough that it says so). `stays`: they cannot step back (a
   *  bar on their shoulders, a bench, a machine), so no wording may tell them to. */
  seen(t: number, lost: boolean, stays = false): Say | null {
    const said = this.state("lost", this.words.lost, t, lost);
    return said !== null && stays ? { ...said, first: true } : said;
  }

  /** Each answer: whether the phone itself is moving (knocked, picked up or held by hand), so that nothing it sees counts. */
  moved(t: number, moving: boolean): Say | null {
    return this.state("moved", this.words.moved, t, moving);
  }

  /** Each answer: whether the camera sees the person and waits for them to hold still before it can count (as they set up,
   *  or after they turned to face another way). */
  settling(t: number, settling: boolean): Say | null {
    return this.state("hold still", this.words.holdStill, t, settling);
  }

  /** Each answer: whether the camera sees the person in their start position, side on to a movement it counts only facing
   *  the phone, and waits for them to turn to face it. */
  facing(t: number, sideOn: boolean): Say | null {
    return this.state("face the phone", this.words.faceThePhone, t, sideOn);
  }

  /** Each answer: whether somebody stands in the person's place and the camera has not yet taken them. */
  waiting(t: number, waiting: boolean): Say | null {
    return this.state("waiting", this.words.waiting, t, waiting);
  }

  /** A state said once when it begins, until it is over, and not again within `lostAgain` of when it was last said. */
  private state(kind: SayKind, words: string, t: number, on: boolean): Say | null {
    const was = this.states.get(kind) ?? { on: false, at: Number.NEGATIVE_INFINITY };
    if (!on || was.on) {
      this.states.set(kind, { ...was, on });
      return null;
    }
    if (t - was.at < this.limits.lostAgain) {
      this.states.set(kind, { ...was, on: true });
      return null;
    }
    this.states.set(kind, { on: true, at: t });
    return this.say(words, kind, t);
  }

  /** A hold's frame: `target`, the seconds to hold (null with none). */
  hold(frame: HoldFrame, target: number | null): Say | null {
    const t = frame.t;
    if (frame.unseen && frame.reason !== null) {
      this.unreadSince ??= t;
      if (!this.holdTold && t - this.unreadSince >= this.limits.holdUnseen) {
        this.holdTold = true;
        return this.say(frame.reason, "reason", t);
      }
      return null;
    }
    this.unreadSince = null;
    if (!frame.holding) return null;
    this.holdTold = false;
    this.beganAt ??= t;
    const L = this.limits;
    const endMs = target === null ? Number.POSITIVE_INFINITY : target * 1000;
    const halfMs = !this.halfwayHeld && target !== null && target >= L.holdHalfwayFrom ? endMs / 2 : Number.POSITIVE_INFINITY;
    if (frame.heldMs >= halfMs) {
      // Left out within the quiet after another line, it is said at the next frame past it: a hold goes on.
      const said = this.encourage(this.words.halfway, "count", t);
      if (said !== null) this.halfwayHeld = true;
      return said;
    }
    if (this.silentFor(t) >= L.holdFill && Math.min(halfMs, endMs) - frame.heldMs >= L.holdClear) return this.say(this.words.keepHolding, "keep holding", t);
    return null;
  }

  /** The set has ended: "Great form." with it when every counted rep's checked mistakes the camera saw were done right, and
   *  the count is the camera's alone (`byHand`: the person changed it, or counted the set by hand; the camera hunt's B7). */
  end(t: number, byHand = false): Say | null {
    if (this.ended) return null;
    this.ended = true;
    const great = !byHand && this.allGood && this.times.length >= this.limits.greatFrom;
    return this.say(great ? this.words.greatSet : this.words.setComplete, "set complete", t);
  }

  private encourage(words: string, kind: SayKind, t: number): Say | null {
    return t - this.lastAt < this.limits.quiet ? null : this.say(words, kind, t);
  }

  private say(words: string, kind: SayKind, t: number): Say {
    const times = this.said.get(words) ?? 0;
    this.said.set(words, times + 1);
    this.lastAt = t;
    this.spokeAt = this.reps;
    this.quietReps = 0;
    return { words, kind, times, t };
  }
}
