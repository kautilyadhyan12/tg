import { COACH_LIMITS, CameraSet, Coach, HoldRecord, MATCH_LIMITS, PHONE_LIMITS, SetRecord, Stillness, inPicture, turnedHolds, worksOf, type CameraCounts, type MatchFrame, type Say, type SetNumbers } from "@app/movement";
import { FORM_GRADES, type EngineSetSummary, type ExerciseCamera, type SeenPerson } from "@app/shared";
import { answerOf, frameOf } from "./poseFrame";
import { HOW_TO_MS, SetUpGuide, adviceWords, guideWhen, placeWords, type Place } from "./setUpGuide";
import { COACH_WORDS, wordsFor } from "./voice";

// The camera screen (ROADMAP Stage 5 53a, 53b-i; spec Part 2 §12.1, §12.6; Kd's drawing of 2026-11-26): what the screen
// shows and the coach says of one set, from each answer of the phone's pose model. The movement engine decides every count
// and every reason (`CameraSet`), and its coach what is said (`Coach`); this only says how long the screen keeps each, in
// the set's own time. Pure: the same answers in give the same screen out.
//
// The screen is read from 2 to 3 metres away, so it says one thing at a time: the count, a green flash and a short sound
// for each counted rep, and at most one line at its foot, only while there is something to say: why a rep did not count
// in its movement's own words ("Go lower to count."), what the camera cannot see ("Keep your whole body in view."), that it
// has lost the person, that it waits for them to stand still in their place, or to hold still before it can count (54a),
// that the phone itself is moving ("Keep the phone still.", 53c), or the coach's correction or praise as it says it. Every
// other movement gets no count and no word (§12.1), but for how to do the exercise after three of them in a row (53n). A
// wait is said aloud too, and the short "go" sound says when the camera can count, so that a wait is never taken for a fault
// (Kd, 2026-12-01). From the moment it opens until their reps count, it says where the phone goes, and the person (53l,
// `setUpGuide.ts`).

/** The least form score the screen calls "Great". */
const GREAT = FORM_GRADES[1].least;
/** How long a counted rep's number stays green. */
export const FLASH_MS = 600;
/** How long a line stays at the foot, unless a counted rep comes first. */
export const LINE_MS = 4_000;
/** The person unseen this long, once the set has seen them, and the screen says so (§11.8 step 4). */
export const LOST_MS = 2_000;
export const LOST_WORDS = COACH_WORDS.lost;
/** While the phone itself moves (53c): nothing the camera sees counts. */
export const STILL_WORDS = COACH_WORDS.moved;
/** While the person sets up, the phone moving this long in a row is held, not being put in its place: the set-up says so.
 *  Kd's phone took 3 s from its first turning to lying still when he laid it down (test/phone-motion, "down"), and a phone
 *  counts as standing 1.5 s after it lies still (`PHONE_LIMITS`): 4.5 s moving for a phone put in its place. */
export const SET_UP_STILL_MS = 5_000;
/** Once the phone has moved, while the camera sees somebody it does not take for the set's person (on a phone put back
 *  turned, the member is no longer near their place on its picture, and the set waits for them there): what to do, in place
 *  of "The camera can't see you.", which would be false while they stand in view (53c's re-check). No recorded line says it,
 *  so the coach is silent then. */
export const TURN_BACK_WORDS = "Turn the phone back towards you.";
/** Somebody the camera did not take, seen this recently, ms: the line says to turn the phone back. */
const REFUSED_MS = 1_000;
/** No answer for longer than this, ms: the camera had stopped (a Pause, the app away). The engine's own "no picture for a
 *  while" (`PHONE_LIMITS.stopped`). After it the 2 s before "The camera can't see you." start again: the clock ran on
 *  while nothing was looked at, and the first answer after a Resume is not the person lost (the engine hunt's A1). */
const GAP_MS = PHONE_LIMITS.stopped;
/** For this long, ms, after an answer that could not say how the phone turned since the one before (the first after the camera starts
 *  again, after a Resume or a turn; a gap), the screen may turn by the phone's tilt alone (53q-i, round one's H1): a phone laid on its
 *  side while the camera was starting had already come to rest by its first answer, and nothing asked again. Long enough for a way to
 *  be held `WAY_HELD_MS` by readings that come every 120 ms. */
export const TURN_LATE_MS = 1000;
/** Somebody the camera does not take, seen this long in a row, is not the member walking back to their place: 2 to 3 m at
 *  an easy walk and a turn take about 3 s, and their place then holds them 3 s more before it takes them. Until then the
 *  screen says nothing of a person lost. */
export const WALK_BACK_MS = 6_000;
/** Once the set has counted, while somebody stands in the member's place and the camera has not yet taken them (its 3 s
 *  there, which keep a stranger from being counted, `rulings/2026-11-25-52d-i.md`): what to do. The coach is silent then
 *  (no recorded line says it); the short "go" sound says when the camera has them again. */
export const WAIT_WORDS = COACH_WORDS.waiting;
/** The camera sees the person in their start position, yet waits for them to stand still in it before it can count, this
 *  long: the screen and the coach say so. As they set up, in the start position (`MatchFrame.poised`) and not yet read
 *  ready; once counting, between reps, in it and turned to face another way than when the camera last read them standing
 *  (`MatchLimits.turned`), so that their standing is to be read again. Out of the start position (bent over, crouched, on
 *  the floor) it is not a wait: the set-up's own words stay (round one, H2). Measured on Kd's own turns between squats (his three floor and raised
 *  videos, 2026-12-01): read again 0.1 to 0.3 s after he stood still, so a wait shorter than a second says nothing. */
export const SETTLE_MS = 1_000;
export const SETTLE_WORDS = COACH_WORDS.holdStill;
/** Somebody who began before the camera had read them standing still (`MatchFrame.early`, 53o; Kd, 2026-12-22): their first rep did not
 *  count, and they begin the next with no pause, so nor will that one. The screen and the coach say to hold still there and then, in the
 *  same words, until the camera has read them: then the words go, the clip stops, and "go" sounds. At most this long after the last such
 *  rep began, where they neither hold still nor go on. */
export const EARLY_MOST_MS = 8_000;
/** Reps still going on unread this long after it was said: said again, as one begins. */
export const EARLY_AGAIN_MS = COACH_LIMITS.lostAgain;
/** The camera sees the person in their start position, side on to a movement it counts only facing the phone (the squat
 *  jack: side on its feet jumping out point at the phone), and waits for them to turn (`MatchFrame.sideOn`), this long:
 *  the screen and the coach say so, as they set up and between reps alike (the review of 54b, H2). As long as the hold
 *  still's wait, so that a person turning to face the phone is not told to. */
export const FACE_MS = SETTLE_MS;
export const FACE_WORDS = COACH_WORDS.faceThePhone;
/** The camera sees the person in their start position facing the phone too squarely for a movement driven by their heels'
 *  lift (the calf raises: from straight in front each heel lies hidden behind its own foot, `MatchFrame.heelsHidden`), and
 *  waits for them to turn a little, this long: the screen says so, as they set up and between reps (54h's review, H3). No
 *  recorded line says it, so the coach is silent then. */
export const ASIDE_MS = SETTLE_MS;
export const ASIDE_WORDS = "Turn a little to one side so the camera can see your heels.";
/** The camera has the person again, and can count, once it has had them this long in a row: one picture in which the model
 *  finds somebody at the picture's edge is not the person back (the camera hunt's B2). A line that said it did not have
 *  them, or waited for them, stays until then, and "go" sounds then, once. */
export const HAD_MS = 500;

/** Whether, in this answer, the camera sees the person in their start position and waits for them to hold still before it
 *  can count: every condition of the movement's start position held, the drive read (`MatchFrame.poised`), with the phone
 *  standing, and either they set up, not yet read ready, or, between reps, they face further than `MatchLimits.turned`
 *  from the way the camera last read them standing (`MatchFrame.turned`, null in a rep). A hold has no such wait: its
 *  clock runs as soon as its position is read. */
export function waitsForStill(stage: LiveView["stage"], match: MatchFrame | null, seen: boolean, moving: boolean): boolean {
  if (match === null || !match.seen || !match.poised || !seen || moving) return false;
  return stage === "setUp" || (match.turned !== null && match.turned > MATCH_LIMITS.turned);
}

/** Whether, in this answer, the camera sees the person in their start position, side on to a movement it counts only
 *  facing the phone, with the phone standing (`MatchFrame.sideOn`): it waits for them to turn, as they set up or between
 *  reps. Never in a rep, and never for a hold. */
export function waitsToFace(match: MatchFrame | null, seen: boolean, moving: boolean): boolean {
  return match !== null && match.sideOn && match.state !== "rep" && seen && !moving;
}

/** Whether, in this answer, the camera sees the person in their start position facing the phone too squarely to read their
 *  heels, with the phone standing (`MatchFrame.heelsHidden`): it waits for them to turn a little, as they set up or between
 *  reps. Never in a rep. */
export function waitsToTurnAside(match: MatchFrame | null, seen: boolean, moving: boolean): boolean {
  return match !== null && match.heelsHidden && match.state !== "rep" && seen && !moving;
}

/** What the line at the foot is about: a rep that fell short or was refused (amber), what the camera could not see, the
 *  person lost or the phone moving (red), or the coach's correction or praise (the page's own dark). */
export type LineTone = "short" | "unseen" | "coach";

export interface LiveLine {
  readonly words: string;
  readonly tone: LineTone;
}

export interface LiveView {
  /** "setUp" until the camera first reads the person ready (standing tall before a rep; in a hold, its position read). */
  readonly stage: "setUp" | "counting";
  /** Reps the camera counted. */
  readonly reps: number;
  /** A hold's time held, ms. */
  readonly heldMs: number;
  /** A counted rep's green, this answer. */
  readonly flash: boolean;
  readonly line: LiveLine | null;
  /** What the coach says at this answer; null for silence. */
  readonly say: Say | null;
  /** The person the camera follows in this answer, to draw; null when it follows nobody. */
  readonly body: SeenPerson | null;
  /** The picture's width / height. */
  readonly aspect: number;
  /** The phone itself is moving and the screen says so: at the foot once the set has seen the person ready, in the
   *  set-up's own words before (once it has moved `SET_UP_STILL_MS` in a row). */
  readonly still: boolean;
  /** The camera sees the person and waits for them to hold still before it can count (`SETTLE_WORDS`): the set-up's words
   *  while they set up, the line at the foot after. */
  readonly settling: boolean;
  /** The camera sees the person side on to a movement it counts only facing the phone and waits for them to turn
   *  (`FACE_WORDS`): the set-up's words while they set up, the line at the foot after. */
  readonly facing: boolean;
  /** The camera sees the person facing the phone too squarely to read their heels and waits for them to turn a little
   *  (`ASIDE_WORDS`): the set-up's words while they set up, the line at the foot after. */
  readonly aside: boolean;
  /** What to do for the camera to see them as it needs, or where the phone goes as no rep counts (53l): the set-up's words while
   *  they set up, the line at the foot after; null while nothing calls for it. */
  readonly advice: string | null;
  /** The camera can count now: the person first read ready (a rep's start position, a hold's position), or had again for
   *  `HAD_MS` in a row after the screen said it did not have them or waited for them (`WAIT_WORDS`, `LOST_WORDS`,
   *  `TURN_BACK_WORDS`, `SETTLE_WORDS`, `FACE_WORDS`, `ASIDE_WORDS`), or after the phone moved: true in that one answer only, once for each wait, for the
   *  "go" sound. */
  readonly back: boolean;
  /** With `back`: the voice is still asking them to hold still, which is done. It stops, so that "go" is not under it. */
  readonly hush: boolean;
}

/** The set as the screen shows it, apart from the camera: the person's own changes to the count, and its target (reps,
 *  or a hold's seconds; null with none). */
export interface SetNow {
  readonly byHand: number;
  readonly target: number | null;
  /** Whether the exercise's picture is on the screen: with none, nothing is said of a picture (53l). It is, where left out. */
  readonly picture?: boolean;
  /** Whether the voice is saying something, or has something waiting: the set-up's own lines wait for it (53l). */
  readonly speaking?: boolean;
}

/** How this set is set up (53l): what the camera needs to see and who moves, and whether the coach says where the phone goes. */
export interface SetUp extends Place {
  readonly sayPlace: boolean;
}

const STANDING_FREE: SetUp = { needs: "whole", spot: "free", sayPlace: false };

const NO_SET: SetNow = { byHand: 0, target: null };

export const NO_VIEW: LiveView = { stage: "setUp", reps: 0, heldMs: 0, flash: false, line: null, say: null, body: null, aspect: 3 / 4, still: false, settling: false, facing: false, aside: false, advice: null, back: false, hush: false };

/** The lines that say the camera does not have the person, or waits for them: none goes by the clock, each stays until
 *  the camera can count again. */
const NOT_SEEN: ReadonlySet<string> = new Set([LOST_WORDS, TURN_BACK_WORDS, WAIT_WORDS, SETTLE_WORDS, FACE_WORDS, ASIDE_WORDS]);

/** The coach's lines the foot shows as they are said: what to change, that it is better, and good form (and how to do the exercise
 *  after three other movements, 53n). The count is the digits'. */
const SHOWN: ReadonlySet<Say["kind"]> = new Set(["correction", "better", "counts now", "good form"]);

/** What a set the camera counted leaves (`LiveSet.end`). */
export interface SetEnd {
  readonly reps: number;
  readonly summary: EngineSetSummary | null;
  readonly numbers: SetNumbers | null;
  readonly say: Say | null;
}

export class LiveSet {
  private readonly camera: CameraSet;
  private readonly coach: Coach;
  private readonly record: SetRecord | HoldRecord | null;
  /** Where the phone goes, the how-to of the exercise's first set the camera counts, and what else a set-up needs (53l). */
  private readonly guide: SetUpGuide;
  private readonly setUp: SetUp;
  private readonly stillness: Stillness;
  private firstAt: number | null = null;
  private lastT = -1;
  private seenAt: number | null = null;
  private flashUntil = -1;
  private lineUntil = -1;
  /** Since when the phone has been moving, in a row; null while it stands. */
  private movingSince: number | null = null;
  /** Whether the phone has moved and stood again in this set. */
  private moved = false;
  /** Until when the phone may have turned unsaid (`TURN_LATE_MS`). */
  private unsaidUntil = Number.NEGATIVE_INFINITY;
  /** When the camera last saw somebody it did not take for the set's person. */
  private refusedAt: number | null = null;
  /** Since when it has seen such a body in a row (gaps under `REFUSED_MS`); null once it has the person, or after a gap. */
  private refusedSince: number | null = null;
  /** When it last saw a body standing in the person's place, not yet taken (`PersonFrame.waiting`). */
  private waitingAt: number | null = null;
  /** Since when the camera has seen the person and waited for them to hold still (`SETTLE_MS`), in a row; null otherwise. */
  private settlingSince: number | null = null;
  /** The person repeats reps the camera has not read them standing before (`EARLY_MOST_MS`): when the last such rep began, and when the
   *  coach said to hold still (null: not yet); null with no such wait. */
  private early: { readonly last: number; readonly said: number | null } | null = null;
  /** The coach's last line was to hold still, said with nothing before it: the voice is saying that, if anything. */
  private saysHold = false;
  /** Asked to hold still for reps begun unread, and not read standing since: there is no "go" until they are. */
  private unread = false;
  /** The screen says that no reps are counted yet, or how to count by hand: they are not asked to hold still over it. */
  private over = false;
  /** Until when it is left unsaid: the guide has just said something else of the same reps (`setUpGuide.ts`). */
  private earlyAfter = Number.NEGATIVE_INFINITY;
  /** Since when the camera has seen the person side on and waited for them to turn (`FACE_MS`), in a row; null otherwise. */
  private facingSince: number | null = null;
  /** Since when the camera has seen the person facing it too squarely to read their heels (`ASIDE_MS`), in a row; null otherwise. */
  private asideSince: number | null = null;
  /** A "go" is owed: a line said the camera did not have the person, or waited for them, or the phone was moving. */
  private owed = false;
  /** How to do the exercise, said again after three other movements (53n), and until when the screen shows it. */
  private howTo: { readonly words: string; readonly until: number } | null = null;
  /** Since when the camera has had the person, counting, with nothing to wait for (`HAD_MS`), in a row; null otherwise. */
  private hadSince: number | null = null;
  private view: LiveView = NO_VIEW;
  private ended: SetEnd | null = null;

  /** `exercise`: the exercise's camera file, when it has one, which its summary and its corrections need; `set`: the set's
   *  number, from 1; `howTo`: whether this is the first set of its exercise the camera counts, where the coach says the
   *  exercise's how-to (54a; by default, the first set); `said`: how often the coach said each line in the sets before, which
   *  this set counts on (53j; nothing said yet, by default); `setUp`: what the camera needs to see for this exercise, whether the
   *  person can step back, and whether the coach says where the phone goes (53l). */
  constructor(counts: CameraCounts, exercise: ExerciseCamera | null, set: number, howTo: boolean = set === 1, said?: Map<string, number>, setUp: SetUp = STANDING_FREE) {
    this.camera = new CameraSet(counts);
    this.coach = new Coach(exercise, COACH_WORDS, COACH_LIMITS, said, "hold" in counts ? (counts.hold.howTo?.words ?? null) : null);
    this.guide = new SetUpGuide({ place: setUp.sayPlace, howTo }, "hold" in counts);
    this.setUp = setUp;
    this.stillness = new Stillness("movement" in counts ? worksOf(counts.movement) : "body");
    this.record = exercise === null ? null : "hold" in counts ? new HoldRecord(exercise, counts.hold, set) : new SetRecord(exercise, counts.movement, set);
  }

  /** Where this exercise's phone goes, for the screen to say before the set; null where it has no place of its own. */
  placeWords(picture: boolean): string | null {
    return placeWords(this.setUp, picture);
  }

  /** Whether the screen may turn with the phone now (53q-i): while the person sets up; once the set counts, only while the phone
   *  itself moves, or may have moved unsaid (`TURN_LATE_MS`), so that one standing in a set never turns its screen. A phone that can
   *  never say it moves (no gyroscope) turns by its tilt alone. */
  get mayTurn(): boolean {
    return this.view.stage === "setUp" || this.movingSince !== null || this.lastT < this.unsaidUntil;
  }

  /** The screen after one answer. An answer that is broken, or whose clock went back, changes nothing and says nothing:
   *  it is checked whole before even its clock is read. */
  next(answer: unknown, now: SetNow = NO_SET): LiveView {
    // After the end nothing more is said: pictures the phone had already sent still arrive (round one, H1). Nor is anything
    // said again for an answer that changes nothing (the "go" sound included).
    const same = { ...this.view, say: null, back: false, hush: false };
    if (this.ended !== null) return same;
    const e = answerOf(answer);
    if (e === null) return same;
    if (this.firstAt === null) this.firstAt = e.t;
    const t = e.t - this.firstAt;
    if (t < this.lastT) return same;
    const frame = frameOf(e, t);
    if (frame === null) return same;
    // The camera had stopped (a Pause, the app away) while the clock ran on: what it last saw is not what is there now.
    const gap = this.lastT >= 0 && t - this.lastT > GAP_MS;
    if (gap || frame.spin === null || frame.spin === undefined) this.unsaidUntil = t + TURN_LATE_MS;
    if (gap) {
      if (this.seenAt !== null) this.seenAt = t;
      this.refusedSince = null;
      this.settlingSince = null;
      this.facingSince = null;
      this.asideSince = null;
      this.hadSince = null;
    }
    this.lastT = t;
    const seen = this.camera.next(frame);
    const body = seen.person.person;
    // The phone moving is not the person lost: the screen waits for it to stand, then for them (53c).
    const moving = seen.phone.moving;
    if (body !== null || moving) this.seenAt = t;
    this.movingSince = moving ? (this.movingSince ?? t) : null;
    if (seen.phone.again) this.moved = true;
    if (seen.person.status === "other") {
      if (this.refusedSince === null || this.refusedAt === null || t - this.refusedAt >= REFUSED_MS) this.refusedSince = t;
      this.refusedAt = t;
    }
    if (body !== null) this.refusedSince = null;
    if (seen.person.waiting) this.waitingAt = t;
    let { stage, reps, heldMs } = this.view;
    let line = this.view.line;
    let say: Say | null = null;
    if (line !== null && !NOT_SEEN.has(line.words) && line.words !== STILL_WORDS && t >= this.lineUntil) line = null;
    const match = seen.match;
    this.early = this.earlyNext(t, match, gap || moving);
    this.unread = (match === null || match.state === "waiting") && (this.unread || this.early !== null);
    if (match !== null) {
      if (this.record instanceof SetRecord) this.record.add(match);
      if (match.state !== "waiting") stage = "counting";
      reps = match.count;
      const rep = match.rep;
      if (rep !== null) say = this.coach.rep(rep, match.count + now.byHand, now.target);
      if (rep?.verdict === "counted") {
        this.flashUntil = t + FLASH_MS;
        line = null;
      } else if (rep !== null && rep.reason !== null) {
        line = { words: rep.reason, tone: rep.verdict === "unseen" ? "unseen" : "short" };
        this.lineUntil = t + LINE_MS;
      }
      if (say !== null && SHOWN.has(say.kind)) {
        line = { words: say.words, tone: "coach" };
        this.lineUntil = t + LINE_MS;
      }
    }
    const hold = seen.hold;
    if (hold !== null) {
      if (this.record instanceof HoldRecord) this.record.add(hold);
      if (body !== null && !hold.unseen) stage = "counting";
      heldMs = hold.heldMs;
      if (hold.unseen && hold.reason !== null && stage === "counting") {
        line = { words: hold.reason, tone: "unseen" };
        this.lineUntil = t + LINE_MS;
      }
      if (stage === "counting") say = this.coach.hold(hold, now.target) ?? say;
    }
    // What the camera does not have, once the set has seen the person ready, the first that holds:
    //  1. somebody stands in their place, not yet taken (the member back from the phone, most often): to stand still there;
    //  2. somebody it does not take, seen in a row for less than `WALK_BACK_MS` (the member walking back): nothing yet;
    //  3. the phone has moved and still such a body: it points elsewhere than their place, to turn it back;
    //  4. unseen 2 s: the person lost, said aloud too.
    // Otherwise none of these lines.
    // Waiting for the person to hold still, seen whole in this answer (a rep's drive read) with the phone standing: as they set
    // up, not yet ready; once counting, between reps, turned from the way the camera last read them standing.
    this.settlingSince = waitsForStill(stage, match, body !== null, moving) ? (this.settlingSince ?? t) : null;
    const settling = this.early !== null || (this.settlingSince !== null && t - this.settlingSince >= SETTLE_MS);
    this.facingSince = waitsToFace(match, body !== null, moving) ? (this.facingSince ?? t) : null;
    const facing = this.facingSince !== null && t - this.facingSince >= FACE_MS;
    this.asideSince = waitsToTurnAside(match, body !== null, moving) ? (this.asideSince ?? t) : null;
    const aside = this.asideSince !== null && t - this.asideSince >= ASIDE_MS;
    const refused = this.refusedAt !== null && t - this.refusedAt < REFUSED_MS;
    const waiting = stage === "counting" && body === null && this.waitingAt !== null && t - this.waitingAt < REFUSED_MS;
    const gone = stage === "counting" && this.seenAt !== null && t - this.seenAt >= LOST_MS;
    const walkingBack = refused && this.refusedSince !== null && t - this.refusedSince < WALK_BACK_MS;
    const turnBack = gone && !walkingBack && refused && this.moved && this.camera.confirmed;
    const lost = gone && !walkingBack && !turnBack;
    if (waiting) line = { words: WAIT_WORDS, tone: "coach" };
    else if (turnBack) line = { words: TURN_BACK_WORDS, tone: "unseen" };
    else if (lost) line = { words: LOST_WORDS, tone: "unseen" };
    else if (facing && stage === "counting") line = { words: FACE_WORDS, tone: "coach" };
    else if (aside && stage === "counting") line = { words: ASIDE_WORDS, tone: "coach" };
    else if (settling && stage === "counting") line = { words: SETTLE_WORDS, tone: "coach" };
    else if (line !== null && NOT_SEEN.has(line.words)) line = null;
    const had = body !== null && !moving && stage === "counting" && !this.unread && this.settlingSince === null && this.facingSince === null && this.asideSince === null && !waiting && !turnBack && !lost;
    this.hadSince = had ? (this.hadSince ?? t) : null;
    const hadLong = this.hadSince !== null && t - this.hadSince >= HAD_MS;
    // A line that says the camera does not have the person stays until it has had them HAD_MS in a row.
    const shownBefore = this.view.line;
    if (shownBefore !== null && NOT_SEEN.has(shownBefore.words) && (line === null || !NOT_SEEN.has(line.words)) && !hadLong) line = shownBefore;
    const lostShown = line?.words === LOST_WORDS;
    const waitShown = line?.words === WAIT_WORDS;
    const settleShown = line?.words === SETTLE_WORDS || (stage === "setUp" && settling && !this.over);
    const faceShown = line?.words === FACE_WORDS || (stage === "setUp" && facing);
    // The phone moving: said until it stands again, at the foot once the set has seen the person ready. While the person
    // sets up, only once it has moved `SET_UP_STILL_MS` in a row: a phone being put in its place is no fault, and one held in
    // a hand from the start would otherwise never count and never say why (Kd's walk, 2026-11-28). Nor while they are putting it
    // where the coach has just told them to (53l).
    const still = moving && (stage === "counting" || (t - (this.movingSince ?? t) >= SET_UP_STILL_MS && !this.guide.placing(t)));
    if (still && stage === "counting") line = { words: STILL_WORDS, tone: "unseen" };
    else if (line?.words === STILL_WORDS) line = null;
    const movedSay = this.coach.moved(t, still);
    // The coach is told what the screen shows, so that a line held on the screen is not said a second time.
    const lostSay = this.coach.seen(t, lostShown, this.setUp.spot === "fixed");
    const waitSay = this.coach.waiting(t, waitShown);
    // As a rep begins unread, once the voice is quiet: behind a long line it would be dropped, or come too late to be true.
    const waits = this.early?.said === null && now.speaking === true;
    const settleSay = this.coach.settling(t, settleShown && !still && !waits && !this.sayAgain(match, t));
    if (settleSay !== null && this.early !== null) this.early = { ...this.early, said: t };
    const faceSay = this.coach.facing(t, faceShown && !still);
    say = movedSay ?? lostSay ?? waitSay ?? faceSay ?? settleSay ?? say;
    // Where the phone goes, then the exercise's how-to (54a) once the person is seen, and what else the set-up needs (53l), each
    // only when nothing else is said or to be said.
    const moved = this.stillness.moved(body, frame.aspect);
    const held = hold !== null && (hold.holding || hold.heldMs > 0);
    const guided = this.guide.next({
      t,
      gap,
      standing: !moving,
      view: body === null ? "nobody" : inPicture(body, this.setUp.needs) ? "all" : "part",
      turning: this.setUp.wide === true && body !== null && turnedHolds(body, this.setUp.needs, frame.aspect),
      inPosition: match !== null ? match.poised || match.state !== "waiting" : held,
      ready: match !== null ? match.state !== "waiting" : held,
      still: !moved,
      inRep: match?.state === "rep",
      count: reps + now.byHand,
      begun: reps > 0 || held,
      told: (match?.rep?.reason ?? null) !== null,
      waits: moving || waiting || turnBack || lost || refused || this.settlingSince !== null || this.facingSince !== null || this.asideSince !== null,
      unread: this.early !== null,
      asked: settling && !still,
      others: seen.others,
      quiet: say === null && now.speaking !== true,
    });
    const picture = now.picture !== false;
    // Asked long enough (`ASKED_MS`): the angle, then the way to go on by hand, in place of asking again.
    const over = guided.advice === "no reps" || guided.advice === "by hand";
    if (over) this.early = null;
    this.over = over;
    // The guide says another thing of the same reps (how to do it, the phone's angle): the screen shows that, and not to hold still.
    if (guided.say !== null && guided.say !== "place" && guided.say !== "how to") {
      this.early = null;
      this.earlyAfter = t + HOW_TO_MS;
    }
    if (guided.say === "how to") say = this.coach.howTo(t);
    else if (guided.say === "how to again") {
      say = this.coach.howToAgain(t);
      if (say !== null) {
        // Shown as well as said, for somebody with the sound off: at the foot, or in the set-up's own words.
        this.howTo = { words: say.words, until: t + HOW_TO_MS };
        if (stage === "counting") {
          line = { words: say.words, tone: "coach" };
          this.lineUntil = this.howTo.until;
        }
      }
    } else if (guided.say !== null) say = this.coach.guide(wordsFor(guideWhen(guided.say, this.setUp, picture)), guided.say === "back or turn" ? "step back" : guided.say, t);
    const again = stage === "setUp" && this.howTo !== null && t < this.howTo.until ? this.howTo.words : null;
    const advice = again ?? (guided.advice === null ? null : adviceWords(guided.advice, this.setUp, picture));
    // At the foot once the set counts, under any line that says what the camera has just seen.
    if (advice !== null && stage === "counting" && (line === null || (over && line.words === SETTLE_WORDS))) {
      line = { words: advice, tone: "coach" };
      // Kept by the guide, answer by answer, not by the clock.
      this.lineUntil = t;
    }
    // The camera can count now: the person first read ready (a rep's start position, a hold's position), or had again, for
    // `HAD_MS` in a row, after a line that said it did not have them or waited for them, the set-up's own words, or the phone
    // moving: once for each such wait.
    const first = this.view.stage === "setUp" && stage === "counting";
    if ((line !== null && NOT_SEEN.has(line.words)) || still || (stage === "setUp" && (settling || facing || aside))) this.owed = true;
    const back = body !== null && (first || (this.owed && hadLong));
    if (back) this.owed = false;
    const hush = back && this.saysHold && now.speaking === true;
    if (say !== null) this.saysHold = say.kind === "hold still" && now.speaking !== true;
    this.view = { stage, reps, heldMs, flash: t < this.flashUntil, line, say, body, aspect: frame.aspect, still, settling: settling && again === null && !over, facing, aside, advice, back, hush };
    return this.view;
  }

  /** The wait of somebody who began before the camera had read them standing, after this answer. Over as soon as they are read, and
   *  where it no longer says what is so: the phone moving, a gap, the person lost, or no such rep for a while. */
  private earlyNext(t: number, match: MatchFrame | null, stopped: boolean): LiveSet["early"] {
    if (stopped || this.over || match === null || match.state !== "waiting" || (this.seenAt !== null && t - this.seenAt >= LOST_MS)) return null;
    const was = this.early;
    if (match.early && t >= this.earlyAfter) return { last: t, said: was?.said ?? null };
    return was === null || t - was.last >= EARLY_MOST_MS ? null : was;
  }

  /** Whether, in this answer, another rep has begun unread long enough after the coach said to hold still for it to be said again: the
   *  coach says a wait once, so for this one answer it is told there is none. */
  private sayAgain(match: MatchFrame | null, t: number): boolean {
    const said = this.early?.said ?? null;
    return match !== null && match.early && said !== null && t - said >= EARLY_AGAIN_MS;
  }

  /** Whether the exercise's how-to is still owed: this set was to say it and has not yet. A set started again in its place
   *  (Reset set, back from Follow along) says it only then, so that it is said once (the camera hunt's B9). */
  get howToOwed(): boolean {
    return this.guide.owes("how to");
  }

  /** Whether where the phone goes is still owed, in the same way (53l). */
  get placeOwed(): boolean {
    return this.guide.owes("place");
  }

  /** The set has ended: a rep held at its far end, or a hold going on, is judged at the last answer, once. The reps the
   *  camera counted in all, the set's summary (§2.4) where the exercise has a camera file (null otherwise), each counted rep's
   *  numbers beside it (65i-b; null for a hold, which has no reps), and the coach's "Set complete.", never with "Great form."
   *  when `byHand` (the count is not the camera's alone), nor where the set's form score, on the screen a moment later, is graded under "Great" (65i-a). */
  end(byHand = false): SetEnd {
    if (this.ended === null) {
      const last = this.camera.finish();
      if (this.record instanceof SetRecord) for (const match of last.matches) this.record.add(match);
      if (this.record instanceof HoldRecord && last.hold !== null) this.record.add(last.hold);
      const summary = this.record?.summary() ?? null;
      const score = summary?.avgFormScore ?? null;
      const less = score !== null && score < GREAT;
      const numbers = this.record instanceof SetRecord ? this.record.quality() : null;
      this.ended = { reps: last.match?.count ?? this.view.reps, summary, numbers, say: this.coach.end(Math.max(0, this.lastT), byHand || less) };
    }
    return this.ended;
  }
}
