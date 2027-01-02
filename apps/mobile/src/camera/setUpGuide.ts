import type { BodyNeeded } from "@app/movement";
import { wordsFor, type OwnWhen } from "./voice";

// Where the phone goes, and the person (ROADMAP Stage 5 53l; Kd, rulings/2026-12-17-53l-plan.md): what somebody new to the
// camera needs to hear from the moment its screen opens until their reps count, each line only while what the camera sees calls
// for it. Pure, in the set's own time, as the screen it serves (`liveSet.ts`) is.
//
//   1. the screen opens: where the phone goes ("Place your phone like the picture. Match the same angle."), in the first three
//      workouts with the exercise and again after 30 days without it, as its how-to (`howTos.ts`);
//   2. once the person is seen: how to do the exercise, where it is still owed;
//   3. 8 s after the phone stands, nobody seen, or a part of the body the exercise needs out of the picture: step back; where the
//      exercise is done at something that stands still (a bench, a machine, a rack, a loaded bar), the phone is moved back; and where
//      the body lies wide and a phone turned on its side would hold all of it from there, that the phone may be turned too (53q-ii).
//      Which way the phone stands is otherwise theirs, and never spoken of (Kd, 2026-12-30);
//   4. all of them seen, and not in the exercise's start position: the start position;
//   5. 20 s in view and no rep counted: the phone's angle. Never that the angle is wrong: the camera cannot be sure of it;
//      Sooner to somebody asked to hold still for 8 s in vain (53o). And where nothing counts after that either, the screen says how to
//      count the set by hand, until a rep does;
//   6. three movements in a row that are not the exercise (53n; Kd, 2026-12-22), in any workout: how to do it, whatever was said
//      of it before, and never that they were wrong. Said at any time in the set, reps counted or not.
//
// Each of the last four is said once a set at most, and none to somebody standing ready or whose reps count. None is said
// during a rep, nor over another line: the guide waits until the voice is quiet. The screen shows the same words, sound on or
// off, for as long as they are true.

/** An exercise of one hand or one leg a set, counted side on, the working side nearer the phone: by what the hand holds, or the leg
 *  (54r, a standing leg curl, whose standing leg hides the other between two curls). */
export type NearSide = "near hand" | "near hand, dumbbell" | "near leg";

/** Whether it is one counted only with its working hand or leg nearer the phone. */
export const onNearSide = (side: Place["side"]): side is NearSide => side === "near hand" || side === "near hand, dumbbell" || side === "near leg";

/** What of the body the camera needs, and whether the person can step back: at a bench, a machine, a rack, a bar that lies
 *  loaded, or lying on the floor ("fixed") they cannot, and the phone is moved. Somebody with a bar on their shoulders must never
 *  be told to walk backwards. */
export interface Place {
  readonly needs: BodyNeeded;
  readonly spot: "free" | "fixed";
  /** Where the phone goes, told to an exercise with no picture of its own (54t-i): "side on" for one the camera counts only side
   *  on (a kettlebell swing facing the phone counts nothing); "near hand" for a one-handed one counted side on, the weight in the
   *  hand nearer the phone (in the far hand the body hides the arm that holds it, and the camera sees another movement), said of a
   *  bell, or, "near hand, dumbbell", of a dumbbell (54t-iii); "near leg" for one leg a set, standing (54r). Left out: a few steps away, where the phone can see the person. "in front" is said with a picture too (54n-ii): the incline
   *  fly's own shows the man from behind the bench, whose back hides him from the camera. "head end": in front of a bench the person lies
   *  chest down on, past its head end, where the phone sees their face and both arms held out (54p, the reverse fly). */
  readonly side?: "side on" | NearSide | "in front" | "head end";
  /** `side` is said with a picture too: the exercise's own shows it from where the camera counts nothing (54r: the leg extension's, from
   *  half in front, where the roller hides the feet). */
  readonly overPicture?: true;
  /** The exercise's body is clearly wider than it is tall over a set, worked out from its real videos
   *  (`packages/movement/wide-exercises.json`): somebody cut off at the sides of an upright phone's picture may turn it. */
  readonly wide?: boolean;
}

/** The phone has stood this long with nobody, or not enough of them, in its picture: step back. Kd, his phone put down on the
 *  floor, stood in his place 3.5 s later (`floor_phone_test`). */
export const STEP_BACK_MS = 8_000;
/** ... and the picture has lacked them this long in a row: somebody leaning out of it for a moment is not told. */
export const PART_MS = 2_000;
/** All of them in view and out of the start position this long in a row. On the 202 kept videos of proper reps the longest
 *  anybody took to get into it, once in view, was 4.0 s. */
export const START_MS = 6_000;
/** In view this long with no rep counted. On the same videos the longest from standing ready to the first counted rep was 10.2 s
 *  (a man who first stood talking). */
export const NO_REPS_MS = 20_000;
/** Asked to hold still this long in all, and still not read standing: the phone's angle is next, and not the asking for ever (53o; Kd,
 *  2026-12-23: "otherwise users will be waiting forever and camera will be searching forever"). Everybody who really stands still in the
 *  start position is read within a second, on every kept set; asked in the middle of a rep, they first finish it. */
export const ASKED_MS = 8_000;
/** The phone moving this long in a row is being put elsewhere, and every wait starts afresh; for less it was knocked, and they go on (the
 *  re-check's N4: a phone knocked again and again must not keep anybody waiting for ever). */
export const ELSEWHERE_MS = 1_000;
/** Still longer than this, in position or not, is a rest, or somebody yet to begin: that time is not counted towards `NO_REPS_MS`. */
export const REST_MS = 3_000;
/** How long the screen keeps "No reps counted yet. ...". */
export const NO_REPS_SHOWN_MS = 8_000;
/** How to do the exercise takes this long to hear, or to read, the sound off: the longest is 7.55 s (`voiceQueue.ts`). The screen keeps
 *  it this long after three other movements, and movements made meanwhile are nobody's who has been told and does otherwise. */
export const HOW_TO_MS = 8_000;
/** What called for a line is over only once it has been so this long: one picture read otherwise neither starts a wait again nor
 *  makes the screen flicker. */
export const OVER_MS = 500;

export type Advice = "step back" | "back or turn" | "start position" | "no reps" | "by hand";
export type GuideLine = "place" | "how to" | "how to again" | Exclude<Advice, "by hand">;

/** One answer of the camera, as the guide needs it. */
export interface GuideSeen {
  readonly t: number;
  /** The camera had stopped before this answer (a Pause, the app away): what it saw last is not what is there now. */
  readonly gap: boolean;
  /** The phone stands: it is not being moved. */
  readonly standing: boolean;
  /** How much of what the exercise needs is in the picture. */
  readonly view: "all" | "part" | "nobody";
  /** What it lacks is cut off at the sides of an upright phone's picture, and the phone turned on its side would hold all of it. */
  readonly turning: boolean;
  /** The person is in the start position, in a rep, or in the hold. */
  readonly inPosition: boolean;
  /** The camera has read them ready (a hold: held). */
  readonly ready: boolean;
  /** They have not moved in this answer (`Stillness`); and they are in a rep. */
  readonly still: boolean;
  readonly inRep: boolean;
  /** The set's count, as the screen shows it: the reps counted by hand before the camera came on are in it. */
  readonly count: number;
  /** The camera has counted a rep of this set (a hold: held): they are under way with it, and need no telling how to begin. */
  readonly begun: boolean;
  /** A rep was told why it did not count: the camera reads their reps, so its place is not what is wrong. */
  readonly told: boolean;
  /** Another line says what to do (hold still, turn, the person lost), or is about to: it, and not the start position, is what is
   *  wanted of them. How to do the exercise is said all the same. */
  readonly waits: boolean;
  /** The screen says to hold still, since they began before the camera had read them standing (53o): how to do the exercise is not begun
   *  over it, and the start position, which they pass through in each rep, is not what is wanted of them. */
  readonly unread: boolean;
  /** The screen asks them to hold still, for whichever reason. */
  readonly asked: boolean;
  /** Three movements in a row that are not the exercise: when the first of them began (`CameraFrame.others`); null otherwise. */
  readonly others: number | null;
  /** Nothing is being said, and nothing else is to be. */
  readonly quiet: boolean;
}

export interface Guided {
  readonly say: GuideLine | null;
  /** What the screen shows, for as long as it is true. */
  readonly advice: Advice | null;
}

/** Since when something has been so, in a row, gaps under `OVER_MS` left out. */
class Lasting {
  private since: number | null = null;
  private offSince: number | null = null;

  /** How long it has been so; -1 where it is not so in this answer. */
  next(t: number, on: boolean): number {
    if (on) {
      this.offSince = null;
      this.since ??= t;
      return t - this.since;
    }
    this.offSince ??= t;
    if (t - this.offSince >= OVER_MS) this.since = null;
    return -1;
  }

  again(): void {
    this.since = null;
  }
}

export class SetUpGuide {
  private lastT: number | null = null;
  /** Since when the phone has stood, or the person was told where it goes. */
  private standsAt = 0;
  private placeAt: number | null = null;
  private found = false;
  private readonly missing = new Lasting();
  private readonly out = new Lasting();
  private readonly cut = new Lasting();
  /** When a turned phone was last what would hold them, cut off so for `PART_MS`. */
  private turnAt = Number.NEGATIVE_INFINITY;
  private stillSince: number | null = null;
  /** Time in view, trying, with no rep counted. */
  private trying = 0;
  private noRepsUntil = -1;
  /** How long in all they have been asked to hold still, not yet read standing, since the phone last stood. */
  private askedFor = 0;
  /** Until when the screen says how to count by hand, for somebody it did not ask in vain: they went on, told of the angle, and nothing
   *  counted. */
  private handUntil = Number.NEGATIVE_INFINITY;
  private wasReady = false;
  /** Since when the phone has been moving, in a row; null while it stands. */
  private movingSince: number | null = null;
  /** Until when the person hears, or reads, how to do the exercise; and the same of the time they were told it again. */
  private toldUntil = Number.NEGATIVE_INFINITY;
  private againUntil = Number.NEGATIVE_INFINITY;
  private readonly said = new Set<GuideLine>();
  private shown: { readonly advice: Advice; readonly over: number | null } | null = null;

  /** `place`, `howTo`: whether this set is to say where the phone goes, and how to do the exercise. `timed`: a hold, which has no
   *  reps to count. */
  constructor(
    private readonly owed: { readonly place: boolean; readonly howTo: boolean },
    private readonly timed: boolean,
  ) {}

  /** Whether the line is still owed: this set was to say it and has not. */
  owes(line: "place" | "how to"): boolean {
    return (line === "place" ? this.owed.place : this.owed.howTo) && !this.said.has(line);
  }

  /** Told where the phone goes only now: they are putting it there, and it moving in their hand is no fault yet. */
  placing(t: number): boolean {
    return this.placeAt !== null && t - this.placeAt < STEP_BACK_MS;
  }

  next(s: GuideSeen): Guided {
    const { t } = s;
    const passed = this.lastT === null || s.gap ? 0 : t - this.lastT;
    if (this.lastT === null || s.gap || !s.standing) this.standsAt = t;
    this.lastT = t;
    if (s.gap) {
      this.missing.again();
      this.out.again();
      this.cut.again();
      this.stillSince = null;
    }
    // Read ready for the first time, the camera has them: the wait for a rep begins now, however long they took to get there.
    if (s.ready && !this.found) {
      this.found = true;
      this.trying = 0;
    }
    const seen = s.view === "all" || s.inPosition;
    // Not while somebody else's body is in the picture before theirs, which says nothing of where they stand (the review's H2).
    const missing = this.missing.next(t, s.standing && !this.found && !seen && !s.waits);
    const out = this.out.next(t, s.standing && !this.found && s.view === "all" && !s.inPosition && !s.waits && !s.unread);
    this.stillSince = s.still ? (this.stillSince ?? t) : null;
    if (s.told || s.count > 0) this.trying = 0;
    else if (s.standing && seen && !s.waits && t >= this.againUntil && (this.stillSince === null || t - this.stillSince <= REST_MS)) this.trying += passed;

    const angleTold = this.said.has("no reps");
    this.movingSince = s.standing ? null : (this.movingSince ?? t);
    const elsewhere = this.movingSince !== null && t - this.movingSince >= ELSEWHERE_MS;
    if (s.ready || elsewhere) this.askedFor = 0;
    else if (s.asked && s.standing) this.askedFor += passed;
    // The phone put elsewhere, as they were told: what they did before says nothing of where it stands now.
    if (angleTold && elsewhere) this.trying = 0;
    // The camera has them, or a rep counts: nothing of what went before is so.
    const theirs = s.ready && !this.wasReady;
    this.wasReady = s.ready;
    if (theirs || elsewhere || s.count > 0) this.handUntil = Number.NEGATIVE_INFINITY;
    const stepBack = missing >= PART_MS && t - this.standsAt >= STEP_BACK_MS;
    if (this.cut.next(t, s.standing && !this.found && s.turning) >= PART_MS) this.turnAt = t;
    const back = !stepBack ? null : t - this.turnAt < OVER_MS ? "back or turn" : "step back";
    const never = this.trying >= NO_REPS_MS || (this.askedFor >= ASKED_MS && s.count <= 0);
    const noReps = !this.timed && never && !s.inRep && !this.said.has("no reps");
    // Told of the angle too, and still nothing counts: how to go on without the camera. Asked to hold still in vain, until it has them. Read
    // standing, or never asked, only after going on as long again since they were told, and no longer than the angle's own words: they may
    // be at rest, or about to do their first good rep (the re-check's N1). In a set that has counted (the phone knocked in the middle of
    // it), "no reps counted yet" is not true: straight to this, after as long.
    if (angleTold && t >= this.noRepsUntil && this.trying >= NO_REPS_MS) {
      this.handUntil = t + NO_REPS_SHOWN_MS;
      this.trying = 0;
    }
    const inVain = s.count > 0 ? this.askedFor >= ASKED_MS + NO_REPS_SHOWN_MS : angleTold && t >= this.noRepsUntil && this.askedFor >= ASKED_MS;
    const byHand = inVain || t < this.handUntil;
    // Told of the angle, they are not asked for the start position too.
    const position = out >= START_MS && !angleTold;
    const say = s.quiet ? this.due(s, seen, back, position, noReps) : null;
    if (say !== null) this.said.add(say);
    if (say === "place") {
      this.placeAt = t;
      this.standsAt = t;
    }
    if (say === "how to" || say === "how to again") this.toldUntil = t + HOW_TO_MS;
    if (say === "how to again") {
      this.againUntil = this.toldUntil;
      // It is no longer owed for the first time either.
      this.said.add("how to");
    }
    if (say === "no reps") {
      this.noRepsUntil = t + NO_REPS_SHOWN_MS;
      this.trying = 0;
    }
    const advice = t < this.noRepsUntil && s.count <= 0 ? "no reps" : byHand ? "by hand" : back !== null ? back : position ? "start position" : null;
    return { say, advice: this.show(t, advice, theirs || s.count > 0) };
  }

  /** The line this answer calls for, where the phone goes before any other. */
  private due(s: GuideSeen, seen: boolean, back: "step back" | "back or turn" | null, position: boolean, noReps: boolean): GuideLine | null {
    const before = !s.inRep && !s.begun;
    if (before && this.owes("place")) return "place";
    if (before && s.standing && seen && !s.unread && this.owes("how to")) return "how to";
    // Told that the phone may be turned, they have been told to move it back too.
    if (back !== null && !this.said.has(back) && !this.said.has("back or turn")) return back;
    if (position && !this.said.has("start position")) return "start position";
    // Only movements begun since they heard how to do it: those made while it was said are nobody's who has been told.
    const others = s.others !== null && s.others >= this.toldUntil && s.standing && !s.inRep && !s.waits;
    if (others && !this.said.has("how to again")) return "how to again";
    return noReps ? "no reps" : null;
  }

  /** `now`: that nothing counts is over in this very answer, and is not kept for `OVER_MS`; any other line is, so that one picture read
   *  otherwise does not make it blink (the re-check's N3). */
  private show(t: number, advice: Advice | null, now: boolean): Advice | null {
    const was = this.shown;
    if (advice !== null) this.shown = { advice, over: null };
    else if (was !== null) this.shown = (now && (was.advice === "no reps" || was.advice === "by hand")) || (was.over !== null && t - was.over >= OVER_MS) ? null : { ...was, over: was.over ?? t };
    return this.shown?.advice ?? null;
  }
}

/** The recorded line that says it: with a picture of the exercise on the screen, or with none, which is told nothing of a picture. */
export function guideWhen(line: Exclude<GuideLine, "how to" | "how to again">, place: Place, picture: boolean): OwnWhen {
  const { side } = place;
  // Where the phone goes in the exercise's own words: with no picture to show it, or with one that shows another place.
  const own = side !== undefined && (!picture || side === "in front" || place.overPicture === true) ? (`place the phone ${side}` as const) : null;
  if (own !== null && (line === "place" || line === "no reps")) return own;
  switch (line) {
    case "place":
      return picture ? "place the phone" : "place the phone alone";
    case "step back":
      return place.spot === "fixed" ? (place.needs === "whole" ? "phone back whole" : "phone back upper") : place.needs === "whole" ? "step back whole" : "step back upper";
    case "back or turn":
      return "phone back or turn";
    case "start position":
      return picture ? "start position" : "start position alone";
    case "no reps":
      // No rep after a while: an exercise with a place of its own is told it again (`own`), the bell in the hand nearer the phone for a
      // one-handed one (54t-i, the re-check's L7: the member changing hands for the next set holds it in the far one, and counts nothing).
      return picture ? "no reps" : "no reps alone";
  }
}

/** Where the phone goes, as the screen says it before the set for somebody with the sound off: the coach's own words where the
 *  exercise has a place of its own (`Place.side`); null where the screen's own words are said. */
export function placeWords(place: Place, picture: boolean): string | null {
  const when = guideWhen("place", place, picture);
  return when === "place the phone" || when === "place the phone alone" ? null : wordsFor(when);
}

/** "No reps counted yet. ..." as the screen says it: the coach's own line is too long to be read from 2 to 3 metres away. */
export const NO_REPS_WORDS = "No reps counted yet. Use the same angle as the picture.";

/** The end of the search: a press on the screen opens the box, where "Count this set myself" is. No recorded line says it, so the coach is
 *  silent. */
export const BY_HAND_WORDS = "Still not counting? Tap the screen to count this set yourself.";

/** What the screen says of it: the coach's own words, but for the one line too long to read. */
export const adviceWords = (advice: Advice, place: Place, picture: boolean): string => {
  if (advice === "by hand") return BY_HAND_WORDS;
  const when = guideWhen(advice, place, picture);
  return when === "no reps" ? NO_REPS_WORDS : wordsFor(when);
};
