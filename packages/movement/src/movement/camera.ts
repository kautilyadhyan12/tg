// One set as the camera runs it (spec Part 2 §12.2): each frame of the pose model, every person it found, through the
// stages in order: one person locked on, is this body possible, steady points, the body's measures, then the movement's
// counting (reps, or a hold's clock). What the lock gives, and only that, reaches the stages after it; a new person it
// learns starts every one of them afresh; and once the set has counted (its first rep counted, or its first second
// held) the lock is told, so that from then on only a body at the person's place and size is counted.
//
// Before all of them, the phone itself (53c, `PhoneMotion`): while it is moving (knocked, picked up, held by hand) no
// picture reaches the stages, so nothing it sees counts. Once it stands again, or after a while with no picture its tilt is
// not what it was, the stages that measure the body start afresh (its floor, its standing, a rep under way, all read on the
// old picture), and the count and the time held go on from where they were. Who the person is does not start afresh once
// the set has counted: the lock keeps their place and size, so nobody else can take the set (round one, C1 and H1: started
// afresh with the rest, it took whoever it found first, a stranger beside the member after every Pause). A phone turned so
// far that the member is no longer near their place on the picture waits for them there; before the set has counted, the
// lock starts afresh too.
//
// And a phone turned onto its side, or stood up again (53q-i): the camera's picture is wide where it was tall, so whatever was
// measured on the old one says nothing of the new. The stages start afresh as after a phone that moved, whether or not the phone could
// say that it moved (turned while the set was paused, or a phone with no gyroscope), the count goes on, and the person's place
// and size are carried over to the new picture (`OnePerson.reshaped`). A reference video's picture never changes shape.
import type { ExerciseCamera, HoldMovement, Movement, MovementFrame } from "@app/shared/movement";
import { BodyMeasures, MEASURE_LIMITS, type MeasureLimits } from "../body/measures.js";
import { OnePerson, PERSON_LIMITS, type PersonFrame, type PersonLimits } from "../body/person.js";
import { LIMITS, PossibleBody, type Limits } from "../body/possible.js";
import { STEADY, SteadyPoints, type SteadySettings } from "../body/steady.js";
import { HOLD_LIMITS, HoldMatcher, type HoldFrame, type HoldLimits } from "./hold.js";
import { MATCH_LIMITS, MovementMatcher, type MatchFrame, type MatchLimits, type RepResult } from "./matcher.js";
import { PHONE_LIMITS, PhoneMotion, type PhoneFrame, type PhoneLimits } from "./phone.js";
import { RepeatedMovement } from "./repeated.js";

export interface CameraSettings {
  readonly person: PersonLimits;
  readonly body: Limits;
  readonly steady: SteadySettings;
  readonly measures: MeasureLimits;
  readonly match: MatchLimits;
  readonly hold: HoldLimits;
  readonly phone: PhoneLimits;
}

export const CAMERA_SETTINGS: CameraSettings = {
  person: PERSON_LIMITS,
  body: LIMITS,
  steady: STEADY,
  measures: MEASURE_LIMITS,
  match: MATCH_LIMITS,
  hold: HOLD_LIMITS,
  phone: PHONE_LIMITS,
};

/** One frame of the set: who the camera followed, the counting's frame (a rep's, or a hold's), and the phone's own
 *  (moving: nothing read; again: every stage started afresh at this picture). */
export interface CameraFrame {
  readonly person: PersonFrame;
  readonly match: MatchFrame | null;
  readonly hold: HoldFrame | null;
  readonly phone: PhoneFrame;
  /** The person has made some other movement than the exercise three times in a row (`RepeatedMovement`): when the first of the
   *  three began, the frames' own clock, ms. Null otherwise, in a rep, and for a hold, which has no reps to take it for. */
  readonly others: number | null;
}

/** A picture this many times wider or narrower for its height than the one before it has another shape: the phone was turned. A
 *  quarter turn of a 3 to 4 picture is 1.78. */
const SHAPE = 1.05;

/** What the set counts: a movement counted by reps, with its exercise's camera file (whose mistakes are judged in each
 *  counted rep) or none; or a hold. */
export type CameraCounts = { readonly movement: Movement; readonly exercise: ExerciseCamera | null } | { readonly hold: HoldMovement };

/** The stages after the phone, made afresh at the set's start and each time the phone stands again (the lock carried over
 *  once the set has counted). */
class Stages {
  readonly lock: OnePerson;
  readonly body: PossibleBody;
  readonly steady: SteadyPoints;
  readonly measures: BodyMeasures;
  readonly matcher: MovementMatcher | null;
  readonly holder: HoldMatcher | null;
  readonly repeated = new RepeatedMovement();

  /** `countedBefore`: made afresh once the phone stands again in a set that had counted a rep: the new matcher's own count
   *  starts at 0, and its advice must not wait for one more rep (the engine hunt's A5). */
  constructor(counts: CameraCounts, settings: CameraSettings, lock: OnePerson | null = null, countedBefore = false) {
    this.lock = lock ?? new OnePerson(settings.person, "movement" in counts ? (counts.movement.travels?.ms ?? 0) : 0);
    this.body = new PossibleBody(settings.body);
    this.steady = new SteadyPoints(settings.steady);
    this.measures = new BodyMeasures(settings.measures);
    this.matcher = "movement" in counts ? new MovementMatcher(counts.movement, settings.match, counts.exercise, countedBefore) : null;
    this.holder = "hold" in counts ? new HoldMatcher(counts.hold, settings.hold) : null;
  }
}

/** A rep read from so many places further on (`RepDrive.place`), both arms' own where two are joined in it. */
const placesOn = (rep: RepResult, places: number): RepResult => ({
  ...rep,
  drive: { ...rep.drive, place: rep.drive.place + places, other: rep.drive.other === null ? null : placesOn(rep.drive.other, places) },
});

export class CameraSet {
  private readonly counts: CameraCounts;
  private readonly settings: CameraSettings;
  private readonly phone: PhoneMotion;
  private stages: Stages;
  /** What the stages before the newest started afresh had counted and held, and how many places the person was read from in them
   *  (`RepDrive.place`): carried into everything given out. */
  private carried = { reps: 0, heldMs: 0, places: 0 };
  /** The count and the time held as last given out. */
  private given = { reps: 0, heldMs: 0 };
  /** The shape (width over height) of the last picture the stages read; null before the first. */
  private aspect: number | null = null;

  constructor(counts: CameraCounts, settings: CameraSettings = CAMERA_SETTINGS) {
    this.counts = counts;
    this.settings = settings;
    this.phone = new PhoneMotion(settings.phone);
    this.stages = new Stages(counts, settings);
  }

  /** Whether the set has counted, so that only the person's place and size are followed (since the stages last started
   *  afresh). */
  get confirmed(): boolean {
    return this.stages.lock.confirmed;
  }

  /** Where the person exercises and their size there (picture heights), once the set has counted; null before. */
  get place(): OnePerson["place"] {
    return this.stages.lock.place;
  }

  /** Where the person has been over their last second followed (picture heights), once the set has counted; null before. */
  get where(): OnePerson["where"] {
    return this.stages.lock.where;
  }

  next(frame: MovementFrame): CameraFrame {
    const told = this.phone.next(frame.t, frame.spin, frame.down);
    const from = this.aspect;
    const turned = from !== null && Math.max(from, frame.aspect) / Math.min(from, frame.aspect) > SHAPE;
    const phone = turned && !told.moving ? { ...told, again: true } : told;
    if (phone.moving) return { person: { t: frame.t, person: null, status: "moving", fresh: false, waiting: false }, match: null, hold: null, phone, others: null };
    if (phone.again) {
      this.carried = { ...this.given, places: this.carried.places + (this.stages.matcher?.place ?? 0) + 1 };
      const lock = this.stages.lock;
      if (turned) lock.reshaped(from, frame.aspect);
      this.stages = new Stages(this.counts, this.settings, lock.confirmed ? lock : null, this.carried.reps > 0);
    }
    this.aspect = frame.aspect;
    const s = this.stages;
    const person = s.lock.next(frame);
    const checked = s.body.check(frame.t, frame.aspect, frame.down, person.person, person.fresh);
    const steady = s.steady.next(checked);
    const measured = s.measures.next(steady);
    const match = this.carry(s.matcher?.next(steady, measured) ?? null);
    const hold = this.carryHold(s.holder?.next(measured) ?? null);
    if (match?.rep?.verdict === "counted" || hold?.holding === true) s.lock.confirm();
    // The phone knocked in a set whose reps counted: until they are read standing again, all they do may be their own reps.
    const theirs = match?.state === "waiting" && this.carried.reps > 0;
    const others = match === null ? null : s.repeated.next(steady, measured, theirs ? { ...match, unjudged: true } : match);
    return { person, match, hold, phone, others };
  }

  /** The set has ended: a rep held at its far end, or a hold going on, is judged at the last frame. `matches`: every frame
   *  the end gives, a rep each (two arms' last reps, of a movement driven by each side, may be two); `match`: the last. */
  finish(): { readonly match: MatchFrame | null; readonly matches: readonly MatchFrame[]; readonly hold: HoldFrame | null } {
    const matches: MatchFrame[] = [];
    const matcher = this.stages.matcher;
    if (matcher !== null) for (let m = this.carry(matcher.finish()); m !== null; m = this.carry(matcher.finish())) matches.push(m);
    return { match: matches[matches.length - 1] ?? null, matches, hold: this.carryHold(this.stages.holder?.finish() ?? null) };
  }

  private carry(match: MatchFrame | null): MatchFrame | null {
    if (match === null) return null;
    const { reps, places } = this.carried;
    const rep = match.rep === null || places === 0 ? match.rep : placesOn(match.rep, places);
    const out = reps === 0 && rep === match.rep ? match : { ...match, count: match.count + reps, rep };
    this.given = { ...this.given, reps: out.count };
    return out;
  }

  private carryHold(hold: HoldFrame | null): HoldFrame | null {
    if (hold === null) return null;
    const out = this.carried.heldMs === 0 ? hold : { ...hold, heldMs: hold.heldMs + this.carried.heldMs };
    this.given = { ...this.given, heldMs: out.heldMs };
    return out;
  }
}
