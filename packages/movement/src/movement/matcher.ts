// The movement matcher (spec Part 2 §12.2 stage 5, §12.1): reads one movement (§12.3) and, frame by frame, answers the
// three questions in order: can I see this person well enough; is the body in this movement's position and moving its
// way; only then, count. It never works from a list of wrong movements: a rep counts only when every rule of the
// movement held, and every other movement, whatever it is, ends as "not this movement", with no count and no word.
//
// What it reads: the steady points (for where the feet are) and the body measures of each frame (50c), the same list
// for every movement; nothing here names a movement or an exercise. Every wait is a time, never a count of frames.
//
// A rep, as the matcher follows it:
//   - waiting: the person has not yet stood ready: every condition of the movement's `ready` held, and the drive (the
//     measure whose fall is the rep) stayed still for a moment. Where they stood is remembered: the drive's value, each
//     height a rule watches, where the feet were. That is the person's own body: a rep is measured from it;
//   - in a rep: from the drive falling past half of the movement's depth, to it coming back within a quarter of it;
//   - then a moment more, so a jump from the top is seen (only leaving the floor reads it), and the rep is judged by
//     every rule;
//   - a rep whose drive is not seen for longer than a moment, or that lasts longer than any rep, decides nothing.
import type { CheckedMistake, ExerciseCamera, Movement, MovementRead, MovementReady, MovementRule } from "@app/shared/movement";
import { KP } from "@app/shared/movement";
import { BOTH_SIDES_MEASURES, HEEL_MEASURES, MEASURE_LIST, sideOf, type MeasureName, type MeasuredBody, type Reading } from "../body/measures.js";
import { facingMiddle, facingOf, turnBetween } from "../body/facing.js";
import type { SteadyBody } from "../body/steady.js";
import { SIDE_ON, checkExercise, checkedOf, formOf, mistakeReading, topReading, turnOf, type FormCheck, type TopFrame } from "./form.js";

/** A jump this high or higher from the top of a rep is never let through, however its feet are hidden or its pictures
 *  missing (52a-ii-a): under Kd's lowest real squat jump (12 cm; his four squat-jump videos lift the ankles 12 to 34
 *  cm). From the bottom it is refused only where both feet are seen (`liftOf`). */
export const PROMISED_JUMP = 0.1;
/** The break leaves this much room under the promise, metres: a jump read a little low at its edges (3.9 cm against a
 *  4 cm number, on a 10 cm jump with pictures missing for 170 ms) is still not hidden. */
const ROOM = 0.01;

/** Metres: how far under where a foot stands one of its points may lie and still be where it rests (`liftOf`). Near the
 *  floor the pose model slides a foot point down the picture while the foot stays (on a man's own videos with the phone
 *  on the floor, the heel and toes 4 to 5 cm on the way down and up of a squat, a toe 9 cm on a shiny floor's
 *  reflection); taken as the foot's resting place, the foot then read as lifted while he stood. A centimetre is the
 *  most measured on the drawn hops that keeps every real squat counted and every hop of 52a-ii-a refused. */
export const FOOT_ROOM = 0.01;

/** Metres: how far a foot's heel and toes may rise apart and the foot still be read as one (`liftOfFrame`). A foot
 *  that leaves the floor carries both ends up; away from the bottom of a rep, where both feet are read, a foot whose ends
 *  disagree by more is the model's misreading (on a man's raised phone a toe point slid 8 cm down the picture as he
 *  stood up while its heel rose with the jump), and the other foot decides. Set on the jumps of 8 to 12 cm drawn on
 *  his ten sets (900, movementHops.test.ts): at 3 cm 9 are counted, at 2.5 cm 10, 3.5 cm 11, 2 cm 16, 4 cm 14, 5 cm 25
 *  (with every foot read together, 39); more than twice what the phone's own chip moves a heel against its toes (0.75
 *  to 1.1 cm in 95 of 100, 51b-i). */
export const FOOT_ENDS_AGREE = 0.03;

/** A rule read over a rep's "lower half" reads the frames at least this share as deep as its deepest. */
const LOWER_HALF = 0.5;

/** The smallest jump never counted as a squat, metres (52a-ii-a; movementHops.test.ts): under Kd's lowest real squat
 *  jump, 12 cm. */
export const NEVER_JUMP = 0.08;
/** Metres: a picture beside a jump's highest must show both feet at least this far up for it to be one (`liftOf`): half
 *  the smallest jump the squat never counts. */
const JUMP_SUPPORT = NEVER_JUMP / 2;
/** The fewest pictures a second the engine takes (`MatchLimits.stillFor`). */
export const SLOWEST_RATE = 8;

/** Metres a second squared. */
const GRAVITY = 9.81;
/** The time in the air of a hop `metres` high, ms: up and down, 2·√(2h/g). A break this long holds the top `metres` of
 *  a hop: a hop seen at the break's edges no higher than the feet's number L is let through there, so a break of
 *  `hopTime(J - L)` hides no hop of J or more. */
export function hopTime(metres: number): number {
  return 2000 * Math.sqrt((2 * Math.max(0, metres)) / GRAVITY);
}

/** The longest break in a must-see rule's readings that decides nothing for this movement, ms: `limits.gap`, or, for a
 *  movement whose feet must stay down, the longest that hides no jump of `PROMISED_JUMP` (`MatchLimits.gap`). A rule on
 *  the feet with no finite number (the measuring run that sets the numbers) asks for no break of its own. */
export function breakOf(movement: Movement, limits: MatchLimits = MATCH_LIMITS): number {
  const lift = movement.rules.find((r) => r.read.kind === "lift" && r.atMost !== undefined)?.atMost;
  return lift === undefined || !Number.isFinite(lift) ? limits.gap : Math.max(limits.gap, hopTime(PROMISED_JUMP - lift - ROOM));
}

/** The matcher's own waits and shares, the same for every movement. */
export interface MatchLimits {
  /** Standing ready: the drive stays within this of itself for `stillFor`, legs, for a drive on a height. */
  readonly still: number;
  /** The same, degrees, for a drive on an angle (the sit-up's trunk lean). */
  readonly stillAngle: number;
  /** The same, trunks, for a drive on a width (54n-iii: how far apart the hands are, a machine fly). */
  readonly stillWidth: number;
  readonly stillFor: number;
  /** A rep begins when the drive has fallen this share of the movement's depth, and is back once it has come within
   *  `endShare` of standing: of the movement's depth, or of the rep's own deepest, whichever is more. */
  readonly startShare: number;
  readonly endShare: number;
  /** After the drive is back, the rep is watched this long more before it is judged, ms. */
  readonly after: number;
  /** The bottom: the frames whose drop lies within this share of the deepest. */
  readonly bottomBand: number;
  /** A rep whose drive is not seen for longer than this decides nothing, ms; a person gone longer is waited for
   *  afresh. */
  readonly lost: number;
  /** A rep longer than this decides nothing, ms. */
  readonly longest: number;
  /** A rule over the whole rep that the camera must see is unseen when its readings break off, anywhere in the rep
   *  or the moment after, for longer than this, ms, or than one and a half of the rep's own frame steps, whichever
   *  is longer: a jump whose feet are hidden in the air is never let through. For a movement whose feet must stay
   *  down, the break is the longest that hides no jump of `PROMISED_JUMP` (`hopTime` of the promise less the feet's
   *  number and a centimetre of room, never under this). A break with no picture in it at all (the phone busy) is judged the same way: the
   *  body may be in the air then too. */
  readonly gap: number;
  /** A standing lower than the highest remembered (`anchor`), by more than `still`, is taken only once held
   *  for this long, ms: a slow descent shakes no more than standing does, and must never become the new standing,
   *  whether at once or in small steps. */
  readonly lower: number;
  /** A rep that tried: not counted for falling short ("short", with its reason) only when every count rule went at
   *  least this share of the way from standing to its number; a shallower dip is another movement, with no word. */
  readonly tried: number;
  /** For a movement counted in a fast rhythm or as a jump: where the person stands is also read on the move, from the
   *  frames of the last this long, ms, in which they stood upright on the floor (`movingStanding`). */
  readonly moving: number;
  /** Between reps, a standing found facing further than this from the way the person faced when the highest standing was
   *  taken replaces it at once, higher or lower: the person has turned, degrees (`facing.ts`). */
  readonly turned: number;
  /** For a movement driven by each side (`BothSides`): a rep of each side is one rep when they lie at the same time for at
   *  least this share of the shorter one. */
  readonly together: number;
  /** ... or, only where the movement says its hidden arm may be misread (`Movement.drive.hiddenArm`), when one is `brief`, at most
   *  this share as long as the other, and at least `inside` of it lies within the other. */
  readonly brief: number;
  readonly inside: number;
}

/**
 * Where each number comes from. `still`: a standing person's hips shake on the picture by about 0.01 of a leg from
 * frame to frame on Kd's videos; 0.03 is three times that, and less than a jump moves them in the 0.2 s around its
 * top (½·9.81·0.1² = 5 cm, about 0.06 of a leg). `stillAngle`: 3 degrees, the same stillness at the end of a trunk
 * (a trunk about 0.6 of a leg long, turning so its shoulders move 0.03 of a leg, turns 2.9 degrees); measured (52c-ii) on
 * six still spans of Kd's floor and hold videos, a lying, seated or held body's trunk lean moves at most 1.2 degrees within
 * any 0.2 s. `stillWidth`: 0.05 of a trunk, the same 0.03 of a leg against a trunk about 0.6 of it. `stillFor`: 0.2 s of seen time, six frames at 30 a second; at the slowest
 * the engine takes, 8 a second, the frames spanning it are three (the window always keeps the newest frame older than
 * it, so a slow phone is never refused standing). `startShare` and `endShare`: halfway down starts a rep, so the shake of standing never does, and a
 * quarter of the way is back up (of a deep rep, a quarter of its own depth), but never below the line where a rep starts:
 * a person who stands up to 0.08 of a leg less tall after a rep is back; one who stays lower is not back until they stand
 * up, so a rep is never judged half way up and another begun there. `after`: measured on Kd's four squat-jump videos
 * (2026-11-19), the feet are 0.05 of a leg up from 167 ms before to 200 ms after the hips are three quarters back up, in
 * 18 take-offs of 19 (the 19th, 433 ms, is the video with a mirror); 0.3 s covers every one but that, and 0.1 s more
 * lets the lowest real jump (12 cm, 52a-ii-a) taking off at 0.2 s rise past twice the feet's number before the rep is
 * judged, even with pictures skipped. `bottomBand`: a
 * tenth of the deepest. `lost`: half a second. `longest`: 15 s, longer than any held rep a movement of this kind has.
 * `gap`: 0.2 s for a movement with no "feet stay down" (with one, the break is the hop's own time in the air, 202 ms for
 * the squat): the phone's live mode leaves up to 4 camera pictures between two it reads, 133 ms, and half again. It was
 * 0.1 s, three frames at 30 a second, until 52c-i: no movement then lacked "feet stay down", and the squat jump's feet
 * were lost at every such gap. `lower`: a second, longer than any
 * pause at the bottom of a rep on Kd's videos. `tried`: three quarters of the way: advice is strict (§12.1), so a dip in doubt is silent (a
 * barbell good morning's knees went exactly half way). `together` (54m-i, round one): measured on every curl video under every
 * held replay and on every other movement's video, the two arms' reps that count or say something lie together for 0.96 of
 * the shorter at the least; arms taking turns, the next one starting as the other reaches its top, for under 0.45. 0.7 lies
 * half way: any overlap at all joined arms taking turns, so that six curls counted three. `brief` and `inside` (54o-i, round
 * one, H2): the phone 28 to 45 degrees further round a seated row, the far elbow is read out and back once more as the near arm lets
 * the bar go, 0.24 to 0.54 as long as the row itself and 0.53 to 0.68 of it inside the row: seven rows counted eleven.
 */
export const MATCH_LIMITS: MatchLimits = {
  still: 0.03,
  stillAngle: 3,
  stillWidth: 0.05,
  stillFor: 200,
  startShare: 0.5,
  endShare: 0.25,
  after: 400,
  bottomBand: 0.1,
  lost: 500,
  longest: 15000,
  gap: 200,
  lower: 1000,
  tried: 0.75,
  moving: 2000,
  turned: 50,
  together: 0.7,
  brief: 0.6,
  inside: 0.45,
};

export type Verdict =
  /** every rule held */
  | "counted"
  /** the movement matched, but did not go far enough: not counted, with the rule that fell short */
  | "short"
  /** another movement: no count and no word */
  | "other"
  /** the camera could not see what a rule needs: nothing decided */
  | "unseen"
  /** the movement in every way but one rule, which an exercise's mistake names as refusing it once the mistake has gone
   *  that far (the squat's chest leaning past "chest up"), in a set that has counted a rep already: not counted, with the
   *  mistake's words (Kd, 2026-11-23) */
  | "refused";

export interface RepResult {
  readonly start: number;
  readonly end: number;
  readonly verdict: Verdict;
  /** The rule that decided a rep not counted; null when counted, or for a rep longer than any rep of its kind. */
  readonly rule: string | null;
  /** What the screen says about a rep not counted, in the rule's own words: why a rep that tried fell short ("Go lower
   *  to count."), what the camera could not see ("Keep your whole body in view."), or, refused, the mistake's ("Keep your
   *  chest up."). Null when counted, and for another movement or a dip that never tried, which say nothing (§12.1). */
  readonly reason: string | null;
  /** Every rule's reading of this rep, null where not seen. */
  readonly readings: Readonly<Record<string, number | null>>;
  /** Every rule's reading while the person stood ready before it (a drop, a rise, a change, a lift, a travel and a time
   *  are 0). */
  readonly standing: Readonly<Record<string, number | null>>;
  /** For a counted rep, each mistake the exercise has the camera check, in its file's order: made, fine, or not seen from
   *  where the phone stands (form.ts). For a refused rep, the one mistake that refused it, made. Empty for any other rep
   *  not counted, and when no exercise was given. */
  readonly form: readonly FormCheck[];
  /** How much of the body's line from left to right, its hips, the picture showed at the bottom of the rep, the middle
   *  of the bottom's frames (form.ts `turnOf`: about 1 facing the phone, near 0 side on); null when not seen. */
  readonly turn: number | null;
  /** For a movement counted one side at a time, the side the rep was (`sideOf`: a lunge's front leg), in the pose model's
   *  own left and right; null for any other movement, or where the camera could not tell. */
  readonly side: "left" | "right" | null;
  /** When the rep was at its furthest, ms: the first of its deepest frames; null where its drive was never read. */
  readonly bottom: number | null;
  readonly drive: RepDrive;
}

/** What a rep's range was read from (65i-a, quality.ts): two reps are compared only where `place` and `arm` are the same. */
export interface RepDrive {
  /** The drive's reading where the person stood ready before the rep, turned so that a rep is always its fall: less how far it
   *  went (its "drop" rule), it is where the rep got to. */
  readonly stood: number;
  /** For a movement driven by each side (`Movement.drive.sides`), the arm it was read on; null for any other. */
  readonly arm: "left" | "right" | null;
  /** Which of the set's places the person was read from: another once they have turned and stand facing another way
   *  (`MatchLimits.turned`), and once the phone has been moved and stands again (`CameraSet`). */
  readonly place: number;
  /** Whether the camera saw how far the rep went. False where the drive's readings break off beside its deepest frame for longer
   *  than a break may be (somebody walked past at the bottom of a kettlebell swing), and for a rep first read already out there
   *  (a sumo deadlift at 8 pictures a second, its way down refused by the picture): it may have gone further, and taken longer. */
  readonly furthestSeen: boolean;
  /** Whether the drive came back; false for a rep judged still out as its set ended (`Movement.lastRep`), or lost on its way. */
  readonly cameBack: boolean;
  /** How far the rep BEFORE this one came back (65k), which only this rep's beginning tells: until then the person may still be
   *  straightening their arms or standing up. Empty for the first rep since the camera last began to read the person; for two
   *  arms' reps joined in one, each arm's own. */
  readonly before: readonly WayBack[];
  /** For two arms' reps joined in one, the other arm's own rep, whatever it was judged; null for any other. The arm a joined rep is
   *  told as may change from one to the next, and a set is scored on one arm all through (quality.ts). */
  readonly other: RepResult | null;
}

/** A rep's way back (`RepDrive.before`). */
export interface WayBack {
  /** The rep it is of: the arm it was read on (`RepDrive.arm`) and when it began (`RepResult.start`). */
  readonly arm: "left" | "right" | null;
  readonly start: number;
  /** The highest the drive was read between that rep's furthest point and the next rep's beginning, as `stood` is; null where
   *  the drive does not say how far that was: its readings broke off beside the highest for longer than a break may be, so it may
   *  have come back further; or the rep was taken as back by something else (`standsTall`, `Rep.inStart`) while the picture gave no
   *  drive and the 3D points one that read lower than the person was (Kd's incline curler on the phone: his elbow straight, his
   *  forearm half way up in 3D). */
  readonly to: number | null;
}

export type MatchState = "waiting" | "ready" | "rep";

export interface MatchFrame {
  readonly t: number;
  readonly state: MatchState;
  /** Reps counted so far. */
  readonly count: number;
  /** How far down the rep is, 1 at the movement's depth; null when not in a rep or not seen. */
  readonly progress: number | null;
  /** Whether the camera read the person this frame (the drive was read): the set's watched time (`SetRecord`). False for
   *  a frame that repeats the one before's time. */
  readonly seen: boolean;
  /** A rep that was judged in this frame. */
  readonly rep: RepResult | null;
  /** Between reps, how far the person faces from the way they faced when their standing was taken, degrees (`facing.ts`);
   *  null in a rep, with no standing, or when either way is not known. Past `MatchLimits.turned`, the next standing found
   *  replaces it. */
  readonly turned: number | null;
  /** Whether this frame holds every condition of the movement's start position (`Movement.ready`: for the squat, standing
   *  tall) with the drive read: what a standing needs but stillness and the feet on the floor line. The camera screen asks
   *  a person in it, not yet read standing, to hold still (54a); one out of it is not in the start position at all. */
  readonly poised: boolean;
  /** Whether this frame holds every condition of the start position with the drive read, but the person stands side on
   *  to a movement the camera counts only facing it (one whose feet must go wide, "spread" or "outward" at least): the
   *  picture shows `STANDING_TURN` of the hips' line or less. They are not read standing until they face the phone, and
   *  the camera screen tells them to turn (the review of 54b, H2): side on, every proper squat jack would be another
   *  movement, with no word. True too between reps for a person read standing a little turned (past `STANDING_TURN`, not
   *  past `SIDE_ON`) whose last rep was another movement only because its bottom faced the phone too little to read the
   *  feet's width (`statOf`'s side-on gate), until they face it past `SIDE_ON` or a rep counts (its re-check, Low 1): a
   *  man who stands half turned and opens to the phone at the bottom, as Kd's second does, is never told. */
  readonly sideOn: boolean;
  /** Whether this frame holds every condition of the start position, but the person faces the phone too squarely for a
   *  movement driven by their heels' lift (`FACING_HIDES_HEELS`): the drive is not read there, so they are not read
   *  standing, and the camera screen tells them to turn a little to one side (54h's review, H3). Never in a rep. */
  readonly heelsHidden: boolean;
  /** Not yet read standing still ("waiting": as they set up, or after the phone was knocked), the person is back in the start position
   *  in this frame, their drive having gone from it to a whole rep's depth: it may have been a rep of the movement, which nothing
   *  judged (53n's review, H1). False in every other frame. */
  readonly unjudged: boolean;
  /** Not yet read standing still, the person begins another rep in this frame: their drive goes from the start position as far as a rep
   *  begins, having gone so and come back once already (53o). Neither counts, and none will until they hold still. Never as the first one
   *  ends: most people pause there for a moment, and the camera reads them by itself. False in every other frame. */
  readonly early: boolean;
}

/** Whether the camera must see a rule for the rep to be judged: "always" (unseen, the rep decides nothing) or "or another
 *  movement" (unseen, the rep is another movement). */
const mustSee = (rule: MovementRule): boolean => rule.seen !== "when-seen";

/** A rule that reads the moment after the rep with every frame: leaving the floor, a height risen above standing, a climb from
 *  the bottom and a reading after the bottom (54s-ii: a thruster's press, as the squat is back up). (The feet's travel reads it
 *  too, as the middle of it: `travelAfter`.) */
const afterToo = (rule: MovementRule): boolean => rule.read.kind === "lift" || rule.read.kind === "rise" || rule.read.kind === "climb" || rule.at === "after the bottom";

/** A point on the picture, picture heights; null when not seen. */
type Spot = { readonly x: number; readonly y: number } | null;

const KNOWN: ReadonlySet<string> = new Set(MEASURE_LIST.map((m) => m.name));
/** Where the hips stand on the picture itself (54h): a standing of a movement told by its drive alone asks it to be still. */
const HIPS_ON_PICTURE: MeasureName = "hips up the picture";
/** The measures that stand on no floor (`hipsUp`, `overMiddle` in measures.ts): a drive on one waits for no foot on the floor line. */
const ON_PICTURE: ReadonlySet<string> = new Set<MeasureName>([HIPS_ON_PICTURE, "hips over the middle", "shoulders up the picture"]);

/** Where the feet touch the floor: heels and toes. Not the ankles: in a deep squat the pose model's ankle point slides
 *  forward with the shin while the foot stays flat (on Kd's fresh barbell back squat, 8 to 12 cm). */
const FEET: readonly number[] = [KP.left_heel, KP.left_foot_index, KP.right_heel, KP.right_foot_index];
/** A foot has left the floor only when its heel AND its toes rose: in a squat one end may slide on the picture as the
 *  shin tilts or the ankle bends; in a hop the whole foot goes up. And the body has left the floor only when both feet
 *  did, the lesser of the two where both are read: side on, the far foot, half hidden behind the near one, wanders 4
 *  to 5 cm on the picture at the bottom of a real squat (Kd's side-on man) while the near one stays. One foot lifted
 *  alone (a step, a lunge) is the other rules' to refuse. Away from the bottom (`deep` false), where both feet are read
 *  and one foot's heel and toes rise apart by more than `FOOT_ENDS_AGREE` while the other's do not, the model has
 *  misread that foot and the other one decides: a foot leaving the floor carries both its ends up. At the bottom both
 *  feet are always read together: there the model slides a foot's points most (a weight-plate goblet squat shaken 1 cm:
 *  her left heel 7 cm up the picture and its toes 1, her right foot's own slide 3 to 4 cm, which alone read as the feet
 *  leaving the floor). Null when no foot has both ends. */
function liftOfFrame(rise: readonly (number | null)[], deep: boolean): number | null {
  const feet = FOOT_ENDS.flatMap(([heel, toes]) => {
    const a = rise[heel] ?? null;
    const b = rise[toes] ?? null;
    return a === null || b === null ? [] : [{ lift: Math.min(a, b), agrees: Math.abs(a - b) <= FOOT_ENDS_AGREE }];
  });
  if (feet.length === 0) return null;
  const agreeing = feet.filter((f) => f.agrees);
  const read = !deep && agreeing.length > 0 && agreeing.length < feet.length ? agreeing : feet;
  return Math.min(...read.map((f) => f.lift));
}

/** How far the feet moved from where they stood (`standing.feet`), metres against the body's size then: `any`, the most
 *  of either foot; `seen`, the lesser of the two where both are read, else the one read; each null when no foot is read;
 *  `lone`, whether only one foot was read.
 *  A foot moved only as far as it moved whole: a step or a stance carried out wide
 *  carries the whole foot, its heel and toes the same way and as far, while the model may slide one end alone, or the two
 *  apart (on a shiny floor, a man's toe point lay 9 cm down the picture on the floor's reflection while his heel point rose
 *  5 cm). So each end's move is taken along the foot's mean move, and the lesser of the two, never below 0; and while the
 *  foot's own knee folds its shin over it (`folded`, `SHIN_OVER_FOOT`), less how far the two ends moved apart beyond
 *  `FOOT_ENDS_AGREE`. A foot does not stretch: its ends move apart only where the model guesses them. From a phone low near
 *  the floor (Kd's pvc overhead squat6, 54w), as a man's shins fold over his feet at the bottom of each squat, his right
 *  foot reads as little as 0.47 of its standing length on the picture, its toe point up to 21 cm from where it stood
 *  before his first squat and its heel 14 (as the model gave them), where both shoes are in plain view and planted. Not where the knee is less bent: there the parting of a
 *  foot's ends is all the reading has of a kettlebell snatch's dip (its knees to 102 degrees, its one foot seen parting 9 to
 *  11 cm, seen from farther), which every other rule of the squat lets through. A foot with one end read decides nothing. */
function feetMoved(feet: readonly Spot[], standing: { readonly size: number; readonly feet: readonly Spot[] }, folded: readonly boolean[]): { any: number | null; seen: number | null; lone: boolean } {
  if (!(standing.size > 0)) return { any: null, seen: null, lone: false };
  const moved = FOOT_ENDS.flatMap(([heel, toes], k) => {
    const a = feet[heel] ?? null;
    const b = feet[toes] ?? null;
    const a0 = standing.feet[heel] ?? null;
    const b0 = standing.feet[toes] ?? null;
    if (a === null || b === null || a0 === null || b0 === null) return [];
    const ax = a.x - a0.x;
    const ay = a.y - a0.y;
    const bx = b.x - b0.x;
    const by = b.y - b0.y;
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const m = Math.hypot(mx, my);
    if (!(m > 0)) return [0];
    // How far the heel and the toes moved apart, beyond the model's own play between them, where the shin hides the foot.
    const apart = folded[k] === true ? Math.max(0, Math.hypot(bx - ax, by - ay) - FOOT_ENDS_AGREE * standing.size) : 0;
    return [Math.max(0, Math.min(ax * mx + ay * my, bx * mx + by * my) / m - apart) / standing.size];
  });
  return moved.length === 0 ? { any: null, seen: null, lone: false } : { any: Math.max(...moved), seen: Math.min(...moved), lone: moved.length === 1 };
}

/** A knee bent to this inner angle or further, degrees, folds its shin over its foot, and the model guesses that foot's
 *  points (`feetMoved`): a half squat bends the knees to 80 to 100 degrees (the squat's form standard, movements/squat.json),
 *  the middle of it. The low camera's squats reach 20 to 58 at their bottoms; a kettlebell snatch's dip 102. */
export const SHIN_OVER_FOOT = 90;

/** For each foot, in `FOOT_ENDS`'s order, whether its own knee folds its shin over it this frame; false where the knee is
 *  not read, so the foot is read as it is given. */
function foldedOf(measured: MeasuredBody): boolean[] {
  return ["left knee", "right knee"].map((name) => {
    const a = either(readingOf(measured, name));
    return a !== null && a <= SHIN_OVER_FOOT;
  });
}

/** Where the feet's narrowest is looked for (`spreads`, "spread"), their width is read while the picture shows at least
 *  this share of the hips' line, turned 60 degrees from the phone or less; at the bottom of a rep only past `SIDE_ON`.
 *  Standing, the hips' line shows less of itself than at the bottom of a squat: a man half turned to the phone shows 0.56
 *  of it standing between his squat jacks and 0.65 to 0.73 at their bottoms, and read only past `SIDE_ON`, his standing
 *  was never read at 8 pictures a second. Not lower: turned further, the feet's width points at the phone, and feet that
 *  stand apart read as together on the picture. */
const STANDING_TURN = 0.5;

/** Facing the phone this close to straight on, degrees (`facing.ts`), a heel lies behind its own foot and shin on the
 *  picture: the model guesses where it is, and a movement driven by the heels' lift (`HEEL_MEASURES`) is not read (54h's
 *  review, H3). Measured 2026-12-04 on Kd's calf raise videos, the middle 80 of every 100 frames: the standing dumbbell calf
 *  raise filmed straight from the front faces 18 to 20 degrees off, and its heels read rising 0.042 to 0.048 of a leg where
 *  they rose about 5 cm, under the line; its reference, a little turned, 43 to 45, every rep counted; side on 82 to 86; from
 *  behind 116 to 151, where the heel is the nearest point of the foot and seen rising. Half way between 20 and 43, rounded
 *  down. */
export const FACING_HIDES_HEELS = 30;

/** How far apart the two feet stand across the picture, picture heights: each foot's middle, its heel and toes, the two
 *  middles' distance across "down" (`down`, a unit vector on the picture). Null side on: where the picture shows `least`
 *  of the hips' line or less (`turn`, form.ts `turnOf`; `SIDE_ON` unless said), that line points at the phone, the feet's
 *  width with it, and what lies across the picture is a step forward or back (a lunge's). Not divided by `turn`: the hips'
 *  share moves with the squat itself (a man's wide squats, facing the phone, 0.65 to 0.74 of it in each rep, his feet's
 *  width on the picture still to a hundredth), and so divided his still feet read 13 cm wider at the bottom. Null too
 *  unless both feet show both ends, or with no "down" or no turn. */
function spreadOf(feet: readonly Spot[], down: readonly [number, number] | null, turn: number | null, least: number = SIDE_ON): number | null {
  if (down === null || turn === null || turn <= least) return null;
  const middles = FOOT_ENDS.map(([heel, toes]) => {
    const a = feet[heel] ?? null;
    const b = feet[toes] ?? null;
    return a === null || b === null ? null : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  });
  const [l, r] = middles;
  if (l === null || l === undefined || r === null || r === undefined) return null;
  return Math.abs((l.x - r.x) * -down[1] + (l.y - r.y) * down[0]);
}

/** Where each foot's middle (its heel and toes) lies across "down" on the picture, picture heights: `l` the left foot's,
 *  `r` the right's. Null where `spreadOf` is null, for the same reasons. */
function acrossOf(feet: readonly Spot[], down: readonly [number, number] | null, turn: number | null, least: number = SIDE_ON): Across | null {
  if (down === null || turn === null || turn <= least) return null;
  const middles = FOOT_ENDS.map(([heel, toes]) => {
    const a = feet[heel] ?? null;
    const b = feet[toes] ?? null;
    return a === null || b === null ? null : ((a.x + b.x) / 2) * -down[1] + ((a.y + b.y) / 2) * down[0];
  });
  const [l, r] = middles;
  if (l === null || l === undefined || r === null || r === undefined) return null;
  return { l, r };
}

/** Each foot's middle across the picture (`acrossOf`). */
interface Across {
  readonly l: number;
  readonly r: number;
}

/** The least and the most each foot's middle lay across the picture over some frames (`acrossOf`): `l` the left foot's,
 *  `r` the right's, each [least, most]. */
interface AcrossSpan {
  readonly l: readonly [number, number];
  readonly r: readonly [number, number];
}

/** How far each foot moved out to its own side across the picture, now against `span`, the lesser of the two, picture
 *  heights ("outward"): the foot lying on the greater side now is measured from the least it lay before, the other from
 *  the most. One foot stepped out moves the other not at all, and a foot that came in reads less than nothing. */
function outwardOf(now: Across, span: AcrossSpan): number {
  const [outL, outR] = now.l >= now.r ? [now.l - span.l[0], span.r[1] - now.r] : [span.l[1] - now.l, now.r - span.r[0]];
  return Math.min(outL, outR);
}

/** Whether some foot has both its heel and toes read this frame. */
function bothEnds(feet: readonly (number | null)[]): boolean {
  return FOOT_ENDS.some(([heel, toes]) => (feet[heel] ?? null) !== null && (feet[toes] ?? null) !== null);
}

/** Each foot's heel and toes, as places in `FEET`. */
const FOOT_ENDS: readonly (readonly [number, number])[] = [
  [0, 1],
  [2, 3],
];

function namesOf(read: MovementRead): string[] {
  switch (read.kind) {
    case "value":
    case "most":
    case "least":
    case "rise":
    case "change":
    case "fall":
    case "climb":
    case "moved":
    case "fold":
    case "stood":
    case "sink":
      return read.measures;
    case "gap":
      return [...read.from, ...read.less];
    case "apart":
      return [read.measure];
    case "share":
      return [read.of];
    case "held":
      return read.position.flatMap((c) => namesOf(c.read));
    default:
      return [];
  }
}

const UNIT: ReadonlyMap<string, string> = new Map(MEASURE_LIST.map((m) => [m.name, m.unit]));
/** A height of one part above the floor, in legs: what a rise reads, and a drive may (its still limit in legs). */
const isHeight = (name: string): boolean => UNIT.get(name) === "legs" && !name.includes("against");
const isLeftAgainstRight = (name: string): boolean => name.includes("left against right");
/** An angle of the body, degrees, a joint's or a lean's (never left against right): a drive may read one (its still limit
 *  in degrees: the sit-up's trunk lean). */
const isAngle = (name: string): boolean => UNIT.get(name) === "degrees" && !isLeftAgainstRight(name);
/** How far apart two parts are, in trunks: a drive may read one (its still limit in trunks: a machine fly's hands coming
 *  together from wide open, 54n-iii). Never the hips' own line across the picture ("hips apart"), which only a turn of the
 *  body changes. */
const isWidth = (name: string): boolean => UNIT.get(name) === "trunks" && name !== "hips apart";

/** Refuses a movement the engine cannot read rightly: a measure it does not have would read nothing and decide
 *  nothing; a drive on anything but a height, an angle or a width, a rise on anything but a height, or "apart" on anything but a
 *  left-against-right measure, would read in the wrong unit. */
export function checkMovement(movement: Movement): void {
  const names = [
    movement.drive.measure,
    ...movement.ready.flatMap((r) => namesOf(r.read)),
    ...movement.rules.flatMap((r) => [...namesOf(r.read), ...(r.only === undefined ? [] : namesOf(r.only.read))]),
    ...(movement.side === undefined ? [] : [movement.side.measure]),
  ];
  const unknown = names.filter((n) => !KNOWN.has(n));
  if (unknown.length > 0) throw new Error(`${movement.name} names measures the engine does not have: ${unknown.join(", ")}.`);
  const wrong = [
    ...(isHeight(movement.drive.measure) || isAngle(movement.drive.measure) || isWidth(movement.drive.measure) ? [] : [`the drive, ${movement.drive.measure}, is not a height, an angle or a width`]),
    ...movement.rules.flatMap((r) => {
      if (r.read.kind === "rise") return r.read.measures.filter((n) => !isHeight(n)).map((n) => `"${r.name}" rises on ${n}, not a height`);
      if (r.read.kind === "apart" && !isLeftAgainstRight(r.read.measure)) return [`"${r.name}" reads ${r.read.measure}, not left against right`];
      // A share of a height standing apart, left against right, of a drive on a height: a rise as a share of a box's.
      if (r.read.kind === "share" && !(isLeftAgainstRight(r.read.of) && UNIT.get(r.read.of) === "legs")) return [`"${r.name}" is a share of ${r.read.of}, not a height left against right`];
      if (r.read.kind === "share" && !isHeight(movement.drive.measure)) return [`"${r.name}" is a share of a height, but the drive, ${movement.drive.measure}, is not one`];
      // A joint's fold as a share of the drive: both angles.
      const folds = [r.read, ...(r.only === undefined ? [] : [r.only.read])].flatMap((x) => (x.kind === "fold" ? x.measures : []));
      if (folds.length > 0 && !isAngle(movement.drive.measure)) return [`"${r.name}" is a fold as a share of an angle, but the drive, ${movement.drive.measure}, is not one`];
      if (folds.some((n) => !isAngle(n))) return folds.filter((n) => !isAngle(n)).map((n) => `"${r.name}" folds ${n}, not an angle`);
      return [];
    }),
    ...(movement.side === undefined || isLeftAgainstRight(movement.side.measure) ? [] : [`its side is told by ${movement.side.measure}, not left against right`]),
    // Its own stillness in the drive's own unit: at most 30 degrees for an angle (the schema's bound), 0.3 of a leg for a height, 0.5
    // of a trunk for a width.
    ...(movement.still !== undefined && isHeight(movement.drive.measure) && movement.still.at > STILL_HEIGHT_MOST ? [`its stillness, ${String(movement.still.at)}, is more than ${String(STILL_HEIGHT_MOST)} of a leg`] : []),
    ...(movement.still !== undefined && isWidth(movement.drive.measure) && movement.still.at > STILL_WIDTH_MOST ? [`its stillness, ${String(movement.still.at)}, is more than ${String(STILL_WIDTH_MOST)} of a trunk`] : []),
    // Read on each side (`Movement.drive.sides`): a drive of both sides, and a rep that is either side's, never one told by side.
    ...(movement.drive.sides === "each" && !BOTH_SIDES_MEASURES.has(movement.drive.measure) ? [`its drive is read on each side, but ${movement.drive.measure} is not a measure of both sides`] : []),
    ...(movement.drive.sides === "each" && movement.counting === "one side at a time" ? ["its drive is read on each side, so it is not also counted one side at a time"] : []),
  ];
  if (wrong.length > 0) throw new Error(`${movement.name}: ${wrong.join("; ")}.`);
}

type Side = "left" | "right";

/** A reading with every measure of both sides in it read on one side (`Movement.drive.sides` "each"). */
function readOnSide(read: MovementRead, side: Side): MovementRead {
  const on = (names: readonly string[]): string[] => names.map((n) => sideOf(n, side));
  switch (read.kind) {
    case "value":
    case "most":
    case "least":
    case "rise":
    case "change":
    case "fall":
    case "climb":
    case "moved":
    case "fold":
    case "stood":
    case "sink":
      return { ...read, measures: on(read.measures) };
    case "gap":
      return { ...read, from: on(read.from), less: on(read.less) };
    case "apart":
      return { ...read, measure: sideOf(read.measure, side) };
    case "share":
      return { ...read, of: sideOf(read.of, side) };
    case "held":
      return { ...read, position: read.position.map((c) => ({ ...c, read: c.read.kind === "value" ? { ...c.read, measures: on(c.read.measures) } : { ...c.read, from: on(c.read.from), less: on(c.read.less) } })) };
    default:
      return read;
  }
}

/** One side of a movement driven by each side: its drive, every condition and every rule read on that side alone. */
export function movementOnSide(movement: Movement, side: Side): Movement {
  const drive = { measure: sideOf(movement.drive.measure, side), toward: movement.drive.toward, ...(movement.drive.read === undefined ? {} : { read: movement.drive.read }), ...(movement.drive.begins === undefined ? {} : { begins: movement.drive.begins }) };
  return {
    ...movement,
    drive,
    ready: movement.ready.map((c) => ({ ...c, read: readOnSide(c.read, side) })),
    rules: movement.rules.map((r) => ({ ...r, read: readOnSide(r.read, side), ...(r.only === undefined ? {} : { only: { ...r.only, read: readOnSide(r.only.read, side) } }) })),
  };
}

/** An exercise's camera file with each checked mistake read on one side, as its movement is (`movementOnSide`). */
function exerciseOnSide(exercise: ExerciseCamera | null, side: Side): ExerciseCamera | null {
  if (exercise === null) return null;
  const on = (names: readonly string[]): string[] => names.map((n) => sideOf(n, side));
  return {
    ...exercise,
    mistakes: exercise.mistakes.map((m) => {
      if (m.camera !== "checked") return m;
      const read = m.read.kind === "value" ? { ...m.read, measures: on(m.read.measures) } : { ...m.read, from: on(m.read.from), less: on(m.read.less) };
      return { ...m, read };
    }),
  };
}

function isMeasure(name: string): name is MeasureName {
  return KNOWN.has(name);
}

/** The measures a position names (a standing ready, a hold), for checking them against the engine's list. */
export function positionNames(read: MovementRead): string[] {
  return namesOf(read);
}

/** Where an ankle lay along "down" in the `i`-th of these pictures (`Sample.ankles`): as read, or, lost there, on the straight line
 *  from where it was last read to where it was read next, each within `reach`; `gap`, how long it was lost for, ms, 0 where it was read. */
function ankleAt(samples: readonly Sample[], i: number, k: number, reach: number): { readonly v: number; readonly gap: number } | null {
  const now = samples[i];
  if (now === undefined) return null;
  const read = now.ankles[k] ?? null;
  if (read !== null) return { v: read, gap: 0 };
  const next = (step: 1 | -1): { readonly t: number; readonly v: number } | null => {
    for (let j = i + step; ; j += step) {
      const s = samples[j];
      if (s === undefined || Math.abs(s.t - now.t) > reach) return null;
      const v = s.ankles[k] ?? null;
      if (v !== null) return { t: s.t, v };
    }
  };
  const [a, b] = [next(-1), next(1)];
  return a === null || b === null ? null : { v: a.v + ((b.v - a.v) * (now.t - a.t)) / (b.t - a.t), gap: b.t - a.t };
}

/** A position's reading this frame (a condition of standing ready, or of a hold): "value", the mean of the measures read
 *  (on the picture where the picture gives it, else in 3D); "most", the largest of them (a split stance's front knee);
 *  "least", the smallest (a one-arm push press's racked elbow, the free arm held out straight);
 *  "gap", pair by pair; "apart", how far from nothing a left-against-right measure lies, both readings seeing the sides
 *  differ. Null when not read, and for any other kind (a position reads the body, never a rep's way). */
export function readPosition(read: MovementRead, measured: MeasuredBody): number | null {
  const get = (name: string): number | null => either(readingOf(measured, name));
  switch (read.kind) {
    case "value":
      return mean(read.measures.map(get));
    case "most":
    case "least": {
      const seen = read.measures.map(get).filter((v): v is number => v !== null);
      return seen.length === 0 ? null : read.kind === "most" ? Math.max(...seen) : Math.min(...seen);
    }
    case "gap":
      return mean(
        read.from.map((a, k) => {
          const x = get(a);
          const b = read.less[k];
          const y = b === undefined ? null : get(b);
          return x === null || y === null ? null : x - y;
        }),
      );
    case "apart": {
      // Both readings must see the sides differ: a limb pointing at the camera can look straight on the picture
      // while it is bent (on Kd's videos a man's left hip read 173° on the picture and 137° in 3D, his right 120°).
      const r = readingOf(measured, read.measure);
      const seen = [r?.flat ?? null, r?.world ?? null].filter((v): v is number => v !== null).map(Math.abs);
      return seen.length === 0 ? null : Math.min(...seen);
    }
    default:
      return null;
  }
}

/** Whether the body is in a held position (`MovementRead` "held") this frame: 1 with every condition met, 0 with one read and not
 *  met, null where none failed and one went unread. */
function inPosition(read: MovementRead, measured: MeasuredBody): number | null {
  if (read.kind !== "held") return null;
  const met = read.position.map((c) => {
    const v = readPosition(c.read, measured);
    return v === null ? null : within(v, c);
  });
  return met.includes(false) ? 0 : met.includes(null) ? null : 1;
}

/** Whether a position's reading lies inside its bound. */
export function within(v: number, bound: { readonly atLeast?: number | undefined; readonly atMost?: number | undefined }): boolean {
  return (bound.atLeast === undefined || v >= bound.atLeast) && (bound.atMost === undefined || v <= bound.atMost);
}

/** Every measure a list of position conditions names that the engine does not have. */
export function unknownMeasures(conditions: readonly MovementReady[]): string[] {
  return conditions.flatMap((c) => namesOf(c.read)).filter((n) => !KNOWN.has(n));
}

/** One measure's reading this frame; none for a name the engine does not have (`checkMovement` refuses those). */
function readingOf(measured: MeasuredBody, name: string): Reading | undefined {
  return isMeasure(name) ? measured.readings.get(name) : undefined;
}

/** The picture's reading where the picture gives it, else the 3D one. */
const either = (r: Reading | undefined): number | null => (r === undefined ? null : (r.flat ?? r.world));

function mean(values: readonly (number | null)[]): number | null {
  const seen = values.filter((v): v is number => v !== null);
  return seen.length === 0 ? null : seen.reduce((a, b) => a + b, 0) / seen.length;
}

/** How far these measures moved from where the person stood ready: the mean of those read then and now. */
const movedFrom = (measures: readonly string[], measured: MeasuredBody, standing: Standing): number | null =>
  mean(
    measures.map((name) => {
      const now = either(readingOf(measured, name));
      const then = standing.values.get(name);
      return now === null || then === undefined ? null : now - then;
    }),
  );

/** What a rule is asked only of (`MovementRule.only`), as a rule of its own read over the same frames. Its name holds a
 *  comma, which no rule's own name may. */
function conditionOf(rule: MovementRule, only: NonNullable<MovementRule["only"]>): MovementRule {
  return { name: `${rule.name}, only`, role: rule.role, at: rule.at, read: only.read, seen: rule.seen, from: only.from };
}

/** The most a height drive's own stillness may be, legs (`Movement.still`; an angle's is bound by the schema, 30 degrees). */
const STILL_HEIGHT_MOST = 0.3;
/** The same for a drive on a width, trunks: the same length, a trunk about 0.6 of a leg. */
const STILL_WIDTH_MOST = 0.5;

/** How long before and after its highest a hop's take-off and landing are looked for, ms (`hopOf`): a jump of 0.45 m, higher than any
 *  over a loaded bar needs, is in the air 2·√(2h/g), 0.6 s, its top 0.3 from each, and twice that done twice as slowly. */
const HOP_SIDE = 600;

/** How long a reading of the moment before a rep is taken over, ms (`changeBefore`). */
const DIP_HELD = 100;

/** The furthest of a change's readings, each the middle over the last tenth of a second (`DIP_HELD`), never a whole break: a
 *  dip lasts a few tenths, and at 8 pictures a second the middle of a break took in the pictures beside it and read the facing
 *  push press's first dip 7.1 degrees, 14.5 as filmed. At 30 pictures a second it is still the middle of three, so one
 *  picture's throw decides nothing. */
function furthestHeld(read: readonly { readonly t: number; readonly v: number }[], span: number): number {
  const held = Math.min(span, DIP_HELD);
  return Math.max(...read.map((r) => median(read.filter((x) => x.t > r.t - held && x.t <= r.t).map((x) => x.v)) ?? r.v));
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? null) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/** Where the person stood ready: the drive, each watched height, the feet on the picture (picture heights) and the
 *  body's size then (picture heights a metre). */
interface Standing {
  readonly t: number;
  readonly drive: number;
  readonly size: number;
  readonly heights: ReadonlyMap<string, number>;
  readonly feet: readonly ({ readonly x: number; readonly y: number } | null)[];
  readonly reads: Readonly<Record<string, number | null>>;
  /** Each checked mistake's reading while standing ready, the middle of the moment; null where not seen. */
  readonly form: readonly (number | null)[];
  /** How much of the body's line from left to right the picture showed in the frames that gave each reading of `form`
   *  (form.ts `turnOf`), the middle of them; null where not seen: a lean read side on against standing is shown short of
   *  itself at the standing's own turn too (54m-i-b). */
  readonly formTurn: readonly (number | null)[];
  /** Which way the person faced the phone, the middle of the moment (`facing.ts`); null where not known. */
  readonly facing: number | null;
  /** For each height a share of the drive is read against (`Movement` "share"), how far apart it stood, either way, the middle
   *  of the moment: read where the rise is read, on the picture where the picture gives it, else in 3D. Never the smaller of
   *  the two (round one, H1): Kd's second step-up woman reads her box in 3D at 0.53 to 0.89 of the picture's, and against
   *  that a climb half way up the box read as all the way up. Not the picture's alone either: under eight pictures a second,
   *  shaken points or a phone tilted 15 degrees her box went unread there, and her step-up was unseen. */
  readonly apart: ReadonlyMap<string, number>;
  /** Each measure a rule reads as "moved", as a "fold" or as it "stood", as "value" reads it, the middle of the moment. */
  readonly values: ReadonlyMap<string, number>;
}

/** Where a movement that ends in a hop reads it, along "down" on the picture (picture heights). */
type Hopping = Pick<Sample, "ankles" | "hips">;

/** The lowest place either ankle was read on one side of a hop, when, and where the hips were then. */
interface Ground {
  readonly t: number;
  readonly v: number;
  readonly hips: number | null;
}

interface Sample {
  readonly t: number;
  readonly drop: number | null;
  readonly reads: Readonly<Record<string, number | null>>;
  /** For each rule on the feet's travel, how far every foot the camera reads moved: the lesser of the two where both are
   *  read, else the one read (`feetMoved`, `travelAfter`); `lone`, whether only one was read. */
  readonly seen: Readonly<Record<string, number | null>>;
  readonly lone: Readonly<Record<string, boolean>>;
  /** Each foot point along "down" on the picture as the model gave it (picture heights); null when not seen, or lost
   *  for the rest of the rep (`Rep.lost`). */
  readonly feet: readonly (number | null)[];
  /** Each checked mistake's reading this frame, on the picture only (form.ts); null where not given. */
  readonly form: readonly (number | null)[];
  /** How much of the body's line from left to right the picture shows this frame (form.ts `turnOf`). */
  readonly turn: number | null;
  /** The reading that tells the rep's side (`Movement.side`), both ways; null for a movement not counted by side. */
  readonly side: Reading | null;
  /** How far the drive fell from standing, read on the picture or, where the picture does not give it, in 3D: whether
   *  the whole body was carried up in a jump (`liftOf`). In the air the picture often gives no hips' height while the
   *  3D points do (a woman's squat jump: none on the picture for the first 0.1 s of each flight). */
  readonly dropEither: number | null;
  /** For each rule on a sink below the rep's own highest (`MovementRead` "sink"), each of its measures this frame on the
   *  picture, in the rule's order; null where not given. Each is followed alone: side on, the far knee is read in some
   *  pictures and not others, and their middle jumps whenever it comes or goes. */
  readonly each: Readonly<Record<string, readonly (number | null)[]>>;
  /** For a movement that ends in a hop, each ankle along "down" on the picture (picture heights), left and right, whatever the feet
   *  did before in the rep, and the middle of the hips: null where not seen. None for any other movement. */
  readonly ankles: readonly (number | null)[];
  readonly hips: number | null;
  /** Whether the person was in the movement's start position in this frame (`MatchFrame.poised`). */
  readonly poised: boolean;
}

interface Rep {
  readonly start: number;
  /** Where the person stood ready, with the feet where they were at the top of the rep before (or while standing
   *  ready, for the first): feet stay in place through a rep and its way up, and a person doing reps with no still
   *  moment between them may drift a little from rep to rep without that adding up. */
  readonly standing: Standing;
  samples: Sample[];
  lastSeen: number;
  /** When the drive came back; null while still down. */
  back: number | null;
  /** Of the time since, how long the person has stood before their hop, ms (`Movement.after.standing`). */
  stood: number;
  /** Whether what came before the hop was the movement, so that the hop is waited for (`awaitsHop`); null until it is asked. */
  awaited: boolean | null;
  /** Since when the person has been back in the start position with the drive back too, in 3D where the picture refuses it (a
   *  movement whose start position is left as the rep begins); null while they are not. */
  inStart: number | null;
  /** Since when the drive has stayed back (`Movement.backFor`); null while it is not. */
  backSince: number | null;
  /** The drive half way back or more, before it is back (`Movement.nextRep`): since when, until when, and its closest to standing and
   *  that moment; null while it is not. */
  half: { readonly since: number; readonly until: number; readonly low: number; readonly at: number } | null;
  /** For each foot point, when it was last seen in this rep, ms. */
  seenAt: (number | null)[];
  /** For each foot point, lost for the rest of this rep: hidden longer than a break (`gap`, or 1.5 frame steps). A
   *  point back from a long hide is the model's new guess (side on, the far foot comes back 4 to 7 cm higher on the
   *  picture) and may come back in the air: it reads nothing, never 0, so the other foot is read alone or the rule is
   *  unseen. A flicker of a frame or two keeps it. */
  lost: boolean[];
  /** For each foot point, seen in the rep's first frame: where the feet stand is read only from points seen since the
   *  rep began, never from one that came into view later (side on, the far foot, hidden behind the near one, shows for a
   *  frame or a few at the bottom, up to 29 cm from where it stood, on a man's own floor video). */
  placed: boolean[];
  /** For each foot point, where it stood along "down" on the picture (as the model gave it) in the last moment before
   *  the rep began, the middle of that moment; null when not seen then. */
  before: readonly (number | null)[];
  /** How far apart the feet stood at their narrowest since the rep before began, or since it was at its lowest where it
   *  counted (`spreads`, `spreadOf`, picture heights; `Movement` "spread"); null when they were not read then. */
  narrowest: number | null;
  /** Where each foot lay across the picture, least and most, in the same frames (`AcrossSpan`; `Movement` "outward"); null
   *  when the feet were not read then. */
  span: AcrossSpan | null;
  /** The frames of the moment before the rep began, for a change read over it too (`MovementRule.before`): the watched
   *  measures as the picture gave them, from the longest such moment before the rep's start, never from before the person
   *  was first found standing still (`standingSince`). */
  lead: readonly Leading[];
  /** Where that moment begins, ms: the longest moment before any rule reads, never before the person was first found
   *  standing still; the rep's start where none is read. */
  leadFrom: number;
  /** Each checked mistake read at the top (`at` "top"), from this rep's own top (`topReading`); null for every other. */
  readonly top: readonly ({ readonly reading: number; readonly turn: number | null } | null)[];
  /** How far the rep before it came back (`RepDrive.before`). */
  readonly wayBack: readonly WayBack[];
}

/** The way back of the rep under way, or of the last one, followed until the next begins (`RepDrive.before`). */
interface Returning {
  readonly start: number;
  /** The drive at the rep's furthest point so far; the highest it was read since, and when; and when it was last read. */
  readonly low: number;
  readonly high: number;
  readonly highAt: number;
  readonly at: number;
  /** Whether no break longer than a break may be lies beside that highest reading. */
  readonly seen: boolean;
  /** Whether the picture gave the drive as the rep was taken as back, once it is. */
  readonly shown: boolean;
}

/** One frame before a rep, as a change over the moment before it reads it (`MovementRule.before`). */
interface Leading {
  readonly t: number;
  readonly heights: ReadonlyMap<string, number>;
  /** The drive as the matcher reads it (`drive`), or null where unread: a rule read up to the rep's bottom looks for the
   *  arms still as well (`lastStill`). */
  readonly drive: number | null;
  /** For each rule on a held position (`MovementRead` "held"), in `MovementMatcher.holding`'s order, whether the body was in it:
   *  1 in it, 0 not, null where a condition of it went unread. */
  readonly inIt: readonly (number | null)[];
}

/** One frame as the matcher keeps it for the still check. */
interface Recent {
  readonly t: number;
  readonly drive: number | null;
  readonly ready: boolean;
  readonly heights: ReadonlyMap<string, number>;
  readonly feet: readonly ({ readonly x: number; readonly y: number } | null)[];
  readonly size: number | null;
  readonly measured: MeasuredBody;
  /** Which way the body faced the phone (`facing.ts`); null where not known. */
  readonly facing: number | null;
}

export class MovementMatcher {
  private readonly depth: number;
  private readonly watched: readonly string[];
  /** The measures whose own value while the person stood ready is kept (`Standing.values`). */
  private readonly kept: readonly string[];
  /** Every rule, and what each is asked only of (`conditionOf`): what is read in every frame of a rep. */
  private readonly asked: readonly MovementRule[];
  /** The rules on a position held on the way to the rep's bottom (`MovementRead` "held"). */
  private readonly holding: readonly MovementRule[];
  /** The longest break in a must-see rule's readings that decides nothing, ms (`MatchLimits.gap`). */
  private readonly gap: number;
  private recent: Recent[] = [];
  /** The highest standing since the stream began, or since a lower one was held for `lower`: standing never creeps
   *  below it. */
  private anchor: number | null = null;
  /** Which way the person faced when the highest standing was taken: a standing found within its shake is that same
   *  standing, and the way they faced then stays its own (`MatchFrame.turned` is measured from it). */
  private anchorFacing: number | null = null;
  /** The drive and whether the person stood ready, over the last `lower` and the newest frame older than that. */
  private held: { readonly t: number; readonly drive: number | null; readonly ready: boolean }[] = [];
  private standing: Standing | null = null;
  /** When the person was first found standing still since they were last lost (the start of that still moment), ms; null
   *  while no standing is known. A rep's moment before is never read from before it (`Rep.lead`). */
  private standingSince: number | null = null;
  /** The watched measures of each frame over the longest moment before a rep any rule reads (`leadFor`). */
  private leading: Leading[] = [];
  /** Each frame in the start position since the rep before came back up, or the set began, for a mistake read at the top
   *  (`topReading`, 54l-ii): kept only where the exercise reads one (`readsTop`), and never longer ago than the longest rep. */
  private topFrames: TopFrame[] = [];
  /** Whether `topFrames` began at a rep's way back up; false for a set's first rep, whose top is read near its standing. */
  private topAfterRep = false;
  private readonly readsTop: boolean;
  /** How long the moment after a rep is read before it is judged: the movement's own (`Movement.after`), else the matcher's. */
  private readonly afterMs: number;
  /** The movement's rule on the hop that ends its rep (`MovementRead` "hop"); null for a movement with none. */
  private readonly hop: MovementRule | null;
  /** The longest moment before a rep any of the movement's rules reads, ms; 0 for none (`MovementRule.before`). */
  private readonly leadFor: number;
  private rep: Rep | null = null;
  private returning: Returning | null = null;
  private count = 0;
  /** How many times the person has turned and been read standing another way (`RepDrive.place`). */
  private turns = 0;
  private lastT: number | null = null;
  private lastDrive: number | null = null;
  /** Whether this frame's drive was read (`MatchFrame.seen`). */
  private seenNow = false;
  /** This frame's `MatchFrame.turned`. */
  private turnedNow: number | null = null;
  /** This frame's `MatchFrame.poised`. */
  private poisedNow = false;
  /** This frame's `MatchFrame.sideOn`. */
  private sideOnNow = false;
  /** The heels lie hidden this frame (`FACING_HIDES_HEELS`): the drive is not read. */
  private hiddenNow = false;
  /** This frame's `MatchFrame.heelsHidden`. */
  private heelsHiddenNow = false;
  /** The last rep judged was another movement only because its bottom faced the phone too little to read the feet's width,
   *  and the person has not faced it past `SIDE_ON` since (`MatchFrame.sideOn`). */
  private bottomSideOn = false;
  /** Whether the movement is counted only facing the phone: one of its rules asks the feet to go wide (`MatchFrame.sideOn`). */
  private readonly facingOnly: boolean;
  /** "Down" as the picture shows it this frame, a unit vector; null when not known. */
  private flatDown: readonly [number, number] | null = null;
  /** The feet at the top between reps (not in a rep, or in a rep's moment after), frame by frame, over the last
   *  `stillFor` and the newest frame older than that: a rep's feet are measured from where they stood in the last moment
   *  before it began. Never from the instant the rep before came back up: a squat jack's feet are still out then and
   *  jump in after it, and a person may set a foot again between reps (a man's own squats, the toes 5 cm along). */
  private tops: { readonly t: number; readonly feet: readonly Spot[]; readonly along: readonly (number | null)[] }[] = [];
  /** For each foot point, where it was last seen at a top. */
  private lastTop: Spot[] = [];
  /** How far apart the feet stood across the picture (`spreadOf`) in each frame since the last rep began, that rep's own
   *  frames among them, over the last `moving`, and since the person last stood still: a rep's feet spread from their
   *  narrowest there ("spread"); where the rep before counted, since it was at its lowest (`sinceLowest`). Never from the
   *  moment before the rep alone: a squat jack's feet have already jumped out by the time the hips are half way down, and
   *  they come together as the rep before rises, in the air. A person who jumped out once, counted, and squats on in that
   *  wide stance has not jumped out again, though their feet stood together as that jack began. Every frame of a rep that
   *  did not count: a bob too small to count, begun as the feet stood together, may be the start of the jack itself, its
   *  lowest a pause on the way down with the feet half out (Kd's first squat jack played twice as slowly).
   *  Since the person last stood still, and over the last `moving` only: a person who stepped out wide and stood there has
   *  not jumped out. */
  private spreads: { readonly t: number; readonly v: number; readonly across: Across }[] = [];
  /** When the rep under way, or the last one, was at its lowest so far (its greatest drop), ms; null before the first. */
  private lowestAt: number | null = null;
  private lowest = Number.NEGATIVE_INFINITY;
  /** When the last rep judged was at its lowest, where it counted; null where it did not, or before the first. */
  private sinceLowest: number | null = null;
  /** The mistakes the exercise has the camera check (none when no exercise is given): judged in counted reps only. */
  private readonly mistakes: readonly CheckedMistake[];
  /** Where the person stands is also read on the move (a fast rhythm, a jump): `movingStanding`. */
  private readonly onTheMove: boolean;
  /** For each measure a fall reads, how far below where the person stood a new standing may find it and still be taken: half
   *  the least line of the falls that read it (`carried`). */
  private readonly fallSettle: ReadonlyMap<string, number>;
  /** For each measure a fall reads, the longest moment before of the falls that read it, ms (`carried`). */
  private readonly fallSpan: ReadonlyMap<string, number>;
  /** For each measure a fall reads, its readings in the standings found still over that moment (`fallSpan`), as found, never as
   *  carried (`carried`). */
  private fallSeen = new Map<string, { readonly t: number; readonly v: number }[]>();
  /** Each rep's reference for a fall, by rule (`fallFrom`), worked out once. */
  private readonly fallRefs = new WeakMap<Rep, Map<string, ReadonlyMap<string, number>>>();
  /** The frames of the last `moving` in which the person stood upright on the floor, for a movement read on the move. */
  private upright: Recent[] = [];
  /** The last standing read on the move, kept while no frame of the last `moving` stood upright on the floor. */
  private lastMoving: Standing | null = null;
  /** The times of the last ten frames, for a rep's frame step before it has its own (`longestBreak`). */
  private frameTimes: number[] = [];
  /** The drive is kept so that a rep is always its fall: its reading as it is for a drive toward "lower", turned round
   *  for one toward "higher" (the hip thrust's hips rise). Every drive the matcher keeps is so turned (`driveOf`). */
  private readonly sign: 1 | -1;
  /** How still the drive must stay to be still, in its own unit (`still`, legs; `stillAngle`, degrees; `stillWidth`, trunks). */
  private readonly stillBy: number;
  /** The movement's start position holds all through its rep (`Movement.startPosition`): its drive alone says where a
   *  rep is (`standsTall`, `judgedAs`). */
  private readonly drivesAlone: boolean;
  /** The movement's start position is left only as a rep begins (`Movement.startPosition` "left as the rep begins", a
   *  step-up): a rep begins only within a moment of the person being in it (`beginsHere`). */
  private readonly fromPosition: boolean;
  /** When the person was last in the start position with the drive read (`MatchFrame.poised`), ms; null before. */
  private poisedAt: number | null = null;
  /** With no standing known: where the drive was in the start position, and how far it has gone from there since (0 while less than
   *  begins a rep), `gone` while they are out there, `came` once they have come back from there; and this frame's
   *  `MatchFrame.unjudged`. */
  private loose: { top: number; far: number; gone: boolean; came: boolean } | null = null;
  private unjudgedNow = false;
  /** This frame's `MatchFrame.early`. */
  private earlyNow = false;
  /** The drive is the heels' lift (`HEEL_MEASURES`), which facing the phone squarely is not read (`FACING_HIDES_HEELS`). */
  private readonly heelDrive: boolean;
  /** Whether the drive is a height: only then does standing ready wait for the feet on the floor line (the floor under
   *  a height). An angle or a width stands on no floor: a lying trunk's lean is read wherever the feet are. */
  private readonly driveIsHeight: boolean;
  /** Whether standing ready waits for the feet on the floor line: a drive on a height above the floor does; the hips' place
   *  on the picture itself stands on no floor (54k-iii, a step-up: with one foot up on the box, the floor line settles
   *  slowly, and Kd's reference woman stood still in her start position from 1.03 to 1.67 s read off it in every picture,
   *  so her first step-up was never begun). */
  private readonly waitsForFloor: boolean;
  /** Where the drive is read (`Movement.drive.read`): on the picture only, or on the picture where it gives it, else in 3D. */
  private readonly driveRead: "flat" | "either";
  /** Since when the drive, refused by the picture, has read past the line a rep starts at in 3D in one stretch
   *  (`Movement.drive.begins`); null while it does not, or where a rep begins on the picture only. */
  private outIn3D: { readonly since: number; readonly last: number } | null = null;
  /** For a movement whose next rep may begin half way back (`Movement.nextRep`): where the drive stopped when a rep was over before it was all
   *  the way back, the closest to standing since; null once it is back, or has gone out from there again. */
  private stoppedAt: number | null = null;
  /** The conditions of the start position that do not read the drive itself, or one side of it: how the rest of the body is, half way back. */
  private readonly besidesDrive: readonly MovementReady[];
  /** For a movement driven by each side (`Movement.drive.sides` "each"): a matcher for each side, whose reps are joined; null
   *  for any other, which this matcher reads itself. */
  private readonly sides: BothSides | null;

  /** `exercise`: the exercise's camera file, whose checked mistakes are judged inside each counted rep; without one the
   *  matcher only counts (the measuring of a movement's own numbers). `countedBefore`: the set had already counted a rep
   *  of the movement before this matcher was made (`CameraSet` makes a new one once the phone stands again); forgotten with
   *  the count at a new stream (`reset`). */
  constructor(
    private readonly movement: Movement,
    private readonly limits: MatchLimits = MATCH_LIMITS,
    exercise: ExerciseCamera | null = null,
    private countedBefore = false,
  ) {
    checkMovement(movement);
    if (exercise !== null) checkExercise(exercise, movement);
    this.mistakes = checkedOf(exercise);
    this.readsTop = this.mistakes.some((m) => m.at === "top");
    this.afterMs = movement.after?.ms ?? limits.after;
    const depthRule = movement.rules.find((r) => r.read.kind === "drop" && r.role === "count" && r.atLeast !== undefined);
    if (depthRule?.atLeast === undefined || !(depthRule.atLeast > 0)) throw new Error(`${movement.name} has no depth to count a rep by.`);
    this.depth = depthRule.atLeast;
    this.watched = [...new Set(movement.rules.flatMap((r) => (r.read.kind === "rise" || r.read.kind === "change" || r.read.kind === "fall" || r.read.kind === "sink" ? r.read.measures : [])))];
    this.asked = movement.rules.flatMap((r) => (r.only === undefined ? [r] : [r, conditionOf(r, r.only)]));
    this.kept = [...new Set(this.asked.flatMap((r) => (r.read.kind === "moved" || r.read.kind === "fold" || r.read.kind === "stood" ? r.read.measures : [])))];
    this.leadFor = Math.max(0, ...movement.rules.map((r) => r.before ?? 0));
    this.holding = movement.rules.filter((r) => r.read.kind === "held");
    this.gap = breakOf(movement, limits);
    this.onTheMove = movement.counting === "fast rhythm" || movement.counting === "jump";
    const settle = new Map<string, number>();
    const span = new Map<string, number>();
    for (const r of movement.rules) {
      if (r.read.kind !== "fall") continue;
      for (const n of r.read.measures) {
        settle.set(n, Math.min(settle.get(n) ?? Number.POSITIVE_INFINITY, (r.atLeast ?? 0) / 2));
        span.set(n, Math.max(span.get(n) ?? 0, r.before ?? 0));
      }
    }
    this.fallSettle = settle;
    this.fallSpan = span;
    this.sign = movement.drive.toward === "lower" ? 1 : -1;
    this.driveIsHeight = isHeight(movement.drive.measure);
    this.waitsForFloor = this.driveIsHeight && !ON_PICTURE.has(movement.drive.measure);
    this.hop = movement.rules.find((r) => r.read.kind === "hop") ?? null;
    this.driveRead = movement.drive.read ?? "flat";
    this.stillBy = movement.still?.at ?? (this.driveIsHeight ? limits.still : isWidth(movement.drive.measure) ? limits.stillWidth : limits.stillAngle);
    this.facingOnly = movement.rules.some((r) => (r.read.kind === "spread" || r.read.kind === "outward") && r.atLeast !== undefined);
    this.drivesAlone = movement.startPosition === "held all through the rep";
    this.fromPosition = movement.startPosition === "left as the rep begins";
    this.heelDrive = HEEL_MEASURES.has(movement.drive.measure);
    const driven = new Set<string>([movement.drive.measure, ...(BOTH_SIDES_MEASURES.has(movement.drive.measure) ? [sideOf(movement.drive.measure, "left"), sideOf(movement.drive.measure, "right")] : [])]);
    this.besidesDrive = movement.ready.filter((c) => !namesOf(c.read).some((n) => driven.has(n)));
    this.sides = movement.drive.sides === "each" ? new BothSides(movement, limits, exercise, countedBefore) : null;
  }

  /** When the rep under way began (its drive past half the depth), ms, while it is down or in its moment after; null
   *  between reps. */
  get repStart(): number | null {
    return this.rep?.start ?? null;
  }

  /** Where the rep in progress came back, ms; null while it is still out or when there is none (`BothSides`). */
  get repBack(): number | null {
    return this.rep?.back ?? null;
  }

  /** The place the person is read from now (`RepDrive.place`). */
  get place(): number {
    return this.sides?.place ?? this.turns;
  }

  /** The set has counted a rep of this movement on its other side (`BothSides`): from now on, as `countedBefore`. */
  markCounted(): void {
    this.countedBefore = true;
  }

  /** The drive's reading this frame, turned the way the rep goes (`sign`): on the picture, or with `either`, on the
   *  picture where it gives it, else in 3D. Null when not read. */
  private driveOf(measured: MeasuredBody, which: "flat" | "either"): number | null {
    if (this.hiddenNow) return null;
    const r = readingOf(measured, this.movement.drive.measure);
    const v = which === "flat" ? (r?.flat ?? null) : either(r);
    return v === null ? null : this.sign * v;
  }

  next(body: SteadyBody, measured: MeasuredBody): MatchFrame {
    if (this.sides !== null) return this.sides.next(body, measured);
    const t = measured.t;
    // A frame with the same time as the one before decides nothing (the possible-body check refuses it whole); only a
    // clock that went back, or a new person (`MeasuredBody.fresh`), is a new stream.
    if (this.lastT !== null && t === this.lastT) return this.still(t);
    if (measured.fresh || (this.lastT !== null && t < this.lastT)) this.reset();
    this.lastT = t;
    this.frameTimes = [...this.frameTimes.slice(-9), t];
    const L = this.limits;
    const facing = facingOf(body);
    this.hiddenNow = this.heelDrive && facing !== null && Math.abs(facing) < FACING_HIDES_HEELS;
    const drive = this.driveOf(measured, this.driveRead);
    // A rep begins, and comes back, only on the picture's own reading of the drive (or by standing tall again): read in 3D
    // where the picture refuses it (`Movement.drive.read` "either"), one picture's 3D throw at the top would read the
    // arms as lowered, end the press early and let the rest of it begin another.
    const onPicture = this.driveRead === "flat" ? drive : this.driveOf(measured, "flat");
    if (drive !== null) this.lastDrive = t;
    this.seenNow = drive !== null;
    this.turnedNow = null;
    const heights = new Map<string, number>();
    for (const name of this.watched) {
      const h = readingOf(measured, name)?.flat ?? null;
      if (h !== null) heights.set(name, h);
    }
    // Where the feet are on the picture, in picture heights. Their movement is measured against the body's size while
    // it stood ready, never this frame's: from the front, a squat's thighs shorten on the picture and the size read
    // from them falls, which would make still feet look as though they moved.
    const feet = FEET.map((i) => {
      const p = body.points[i] ?? null;
      return p === null ? null : { x: p.x * body.aspect, y: p.y };
    });
    // For leaving the floor, the same points as the model gave them: steadying trails a fast foot, and a 5 cm hop is in
    // the air 0.2 s.
    const raw = FEET.map((i) => {
      const p = body.points[i] ?? null;
      return p === null ? null : { x: p.raw.x * body.aspect, y: p.raw.y };
    });
    const dx = body.down?.[0] ?? 0;
    const dy = body.down?.[1] ?? 0;
    const dn = Math.hypot(dx, dy);
    this.flatDown = body.down === null || !(dn > 0) ? null : [dx / dn, dy / dn];
    // A movement counted only facing the phone is ready only facing it: side on, the start position held, the camera
    // screen says to turn (`MatchFrame.sideOn`).
    const inStart = this.movement.ready.every((c) => this.holds(c, measured));
    // Still in a start position that is left only as the rep begins, the person is not lost however long the drive goes unread
    // (54t-iii): as a bar leaves the floor its plates hide a half-turned lifter's feet, and no height is read without a foot, while
    // his arms are plainly seen hanging. Kd's Barbell Squat Snatch4, 0.5 s of it as filmed; pulled 1.5 times as slowly he was
    // forgotten there, and his snatch never begun. A person out of sight is in no start position: each has a condition that must be read.
    if (drive === null && this.fromPosition && inStart && this.standing !== null && this.rep === null) this.lastDrive = t;
    const turn = turnOf(measured) ?? 0;
    const faces = !this.facingOnly || turn > STANDING_TURN;
    const ready = inStart && faces;
    if (turn > SIDE_ON) this.bottomSideOn = false;
    this.sideOnNow = inStart && drive !== null && (!faces || this.bottomSideOn);
    this.heelsHiddenNow = inStart && this.hiddenNow;
    // Told to face the phone, never to hold still as well.
    // Where the person stands, still or tall: on the picture, or in 3D where the picture refuses the drive only while every
    // condition of standing ready is read. Kd's side-on barbell presser, the bar overhead as her video begins, her near hand
    // hidden and her arms refused on the picture, read about 105 degrees in 3D, was taken as standing ready with the bar at
    // her chest, and her first lowering and press counted a rep she never began (54k-ii, under shaky points); read on the
    // picture alone, a side-on dumbbell presser whose arms the picture refused at her shoulders was never ready at all.
    const allRead = this.movement.ready.every((c) => c.seen !== "when-seen" || readPosition(c.read, measured) !== null);
    const standDrive = onPicture ?? (allRead ? drive : null);
    this.poisedNow = ready && standDrive !== null && !this.sideOnNow;
    if (this.poisedNow) this.poisedAt = t;
    this.looseRep(drive);
    this.recent.push({ t, drive: standDrive, ready, heights, feet, size: body.size, measured, facing });
    if (this.leadFor > 0) this.leading = [...this.leading.filter((x) => t - x.t <= this.leadFor), { t, heights, drive, inIt: this.holding.map((r) => inPosition(r.read, measured)) }];
    // Between two reps, from the rep before's way back up, in the start position: the frames a mistake read at the top reads
    // (`topOf`). Never a frame out of it: standing beside the bench before getting on, the trunk upright reads higher than any
    // top on it, and was read as the first rep's top (54l-ii's re-check, H2).
    if (this.readsTop && inStart && (this.rep === null || this.rep.back !== null)) {
      if (this.rep !== null) this.topAfterRep = true;
      const form = this.mistakes.map((m) => (m.at === "top" ? mistakeReading(m, measured) : null));
      this.topFrames = [...this.topFrames.filter((x) => t - x.t <= L.longest), { t, drive, form, turn: turnOf(measured) }];
    }
    // The last `stillFor` of frames, and the newest one older than that, so the window always spans `stillFor` of seen
    // time however few frames a second the phone gives.
    const inside = this.recent.filter((r) => t - r.t <= L.stillFor);
    const older = this.recent.filter((r) => t - r.t > L.stillFor);
    const edge = older[older.length - 1];
    this.recent = edge === undefined ? inside : [edge, ...inside];
    if (this.onTheMove) this.keepUpright({ t, drive: standDrive, ready, heights, feet, size: body.size, measured, facing });
    this.held.push({ t, drive: standDrive, ready });
    const heldOlder = this.held.filter((h) => t - h.t > L.lower);
    const heldEdge = heldOlder[heldOlder.length - 1];
    this.held = [...(heldEdge === undefined ? [] : [heldEdge]), ...this.held.filter((h) => t - h.t <= L.lower)];

    // A person gone longer than a moment is waited for afresh, and a rep still down decides nothing. A rep already back
    // up is judged after its moment by what it needs then (the feet), the drive seen or not.
    if (this.lastDrive === null || t - this.lastDrive > L.lost) {
      this.standing = null;
      this.standingSince = null;
      this.upright = [];
      this.lastMoving = null;
      this.stoppedAt = null;
      if (this.rep !== null && this.rep.back === null) return this.end(t, this.judgeLost(this.rep, t));
    }
    if (this.stoppedAt !== null && drive !== null) {
      const from = this.rep?.standing ?? this.standing;
      this.stoppedAt = from !== null && from.drive - drive < L.startShare * this.depth ? null : Math.max(this.stoppedAt, drive);
    }

    if (this.rep === null || this.rep.back !== null) this.atTop(t, feet, this.alongDown(raw));
    this.keepSpread(t, feet, turnOf(measured));
    this.followBack(t, drive);
    let judged: RepResult | null = null;
    const rep = this.rep;
    if (rep !== null) {
      const drop = drive === null ? null : rep.standing.drive - drive;
      const dropOnPicture = onPicture === null ? null : rep.standing.drive - onPicture;
      rep.samples.push(this.sampleOf(t, drop, measured, rep, feet, raw, heights, this.hopping(body)));
      if (drop !== null) rep.lastSeen = t;
      if (drop !== null && drop > this.lowest) {
        this.lowest = drop;
        this.lowestAt = t;
      }
      if (t - rep.start > (this.movement.longest?.ms ?? L.longest)) return this.end(t, this.judgeLong(rep, t));
      if (rep.back === null && t - rep.lastSeen > L.lost) return this.end(t, this.judgeLost(rep, t));
      if (rep.back === null) {
        // Back: within a quarter of standing (of a deep rep, of its own depth), and always above the line where a rep
        // starts, so a rep is never judged half way up and another begun there. Or standing tall again, however low the
        // drive reads against the standing first taken (`standsTall`): a woman's hips read 0.09 of a leg under her first
        // standing while she stood between two goblet squats with her knees straight, and the two were one (52b-i).
        // A movement that ends in a hop is back at the line a rep starts at: between two burpees people stay bent over the bar (Kd's
        // man in grey, his shoulders never within a quarter of a rep of where he first stood), and the hop is still waited for.
        const start = L.startShare * this.depth;
        const line = this.hop !== null ? start : Math.min(start, L.endShare * Math.max(this.depth, this.deepest(rep)));
        // Or, where the start position is left as the rep begins, held in it again for longer than a break with the drive back in
        // 3D: `poisedNow` takes the 3D points only while every condition of the position is read, so no one picture's throw ends a
        // rep. From a phone on the floor the picture refuses the height of hands down by the shins (its lens looks up at them, 0.15
        // of a leg and more from the 3D points), and three dumbbell cleans in a row were one long rep (54t-ii, round one H1).
        // A movement that ends in a hop is back so too, anywhere above its depth: on the feet with the hands off the floor.
        rep.inStart = this.poisedNow && drop !== null && ((this.fromPosition && drop <= line) || (this.hop !== null && drop < this.depth)) ? (rep.inStart ?? t) : null;
        // A picture that does not give the drive neither ends the stay nor adds to it.
        if (dropOnPicture !== null) rep.backSince = dropOnPicture <= line ? (rep.backSince ?? t) : null;
        const stayed = dropOnPicture !== null && rep.backSince !== null && t - rep.backSince >= (this.movement.backFor?.ms ?? 0);
        const early = this.turnedEarly(rep, t, drop, measured);
        if (stayed || this.standsTall() || (rep.inStart !== null && t - rep.inStart >= this.longestBreak(rep)) || early !== null) {
          rep.back = stayed ? (rep.backSince ?? t) : (early ?? t);
          if (this.movement.nextRep !== undefined && drive !== null && rep.standing.drive - drive > line) this.stoppedAt = rep.half === null ? drive : rep.standing.drive - rep.half.low;
          if (this.returning !== null) this.returning = { ...this.returning, shown: onPicture !== null };
        }
      } else if (dropOnPicture !== null && dropOnPicture >= (this.hop !== null ? this.depth : L.startShare * this.depth) + this.stillBy && !this.standsTall() && this.beginsHere(t) && this.outAgain(drive)) {
        // The next rep began before this one's moment after: judge this one on what it had, and start the next. Only once
        // the hips are clearly past the line a rep starts at, by the shake of standing: a person back up to just that line
        // would otherwise begin a "next rep" one picture later, and a jump in the moment after would never be judged
        // (round one: a 20 cm jump on a man's floor video was counted so). A movement that ends in a hop waits for it until the
        // person is all the way down again: tired, they get up, rest bent over with their hands on their knees, and then jump.
        judged = this.judgedAs(this.judge(rep));
        // Forgotten as another movement (`drivesAlone`): no next rep until the person stands still again.
        if (this.drivesAlone && this.standing === null) {
          this.rep = null;
          return this.frame(t, null, judged);
        }
        // Read on the move, the next rep stands where the person stood upright between the two (`movingStanding`).
        const origin = this.originOf(this.onTheMove ? (this.movingStanding() ?? rep.standing) : rep.standing);
        this.stoppedAt = null;
        const next: Rep = { start: t, standing: origin, samples: [], lastSeen: t, back: null, stood: 0, awaited: null, inStart: null, backSince: null, half: null, seenAt: [], lost: [], placed: [], before: this.topRest(), narrowest: this.narrowest(), span: this.span(), lead: this.leadBefore(t), leadFrom: this.leadStart(t), top: this.topOf(origin.drive), wayBack: this.beganAfter(t, drive) };
        this.tops = [];
        this.spreads = [];
        const fromOrigin = drive === null ? null : origin.drive - drive;
        this.lowest = fromOrigin ?? Number.NEGATIVE_INFINITY;
        this.lowestAt = t;
        next.samples.push(this.sampleOf(t, fromOrigin, measured, next, feet, raw, heights, this.hopping(body)));
        this.rep = next;
        return this.frame(t, fromOrigin, judged);
      } else if ((this.waited(rep, t, measured) && !this.waitsOnHidden(rep)) || this.hopped(rep)) {
        judged = this.judgedAs(this.judge(rep));
        this.rep = null;
      }
      if (this.rep !== null) return this.frame(t, drop, null);
    }

    // Not in a rep: standing ready is remembered afresh whenever it holds. A person who has turned to face another way
    // stands at another height on the picture, with their feet in other places: what was remembered of their standing
    // belongs to the way they faced. A standing found facing further than `turned` from the way the highest standing was
    // taken replaces it at once, higher or lower, as at the start of a set, the count going on (a man's own squats, the
    // camera left on as he turned between them: his first squats after the turn were lost against the standing of
    // before). Until one is found the old one stays: forgotten at the turn instead, a man who squatted before he had stood
    // still had no standing at all, and his first squat after turning from the phone was lost (his walk back, begun at
    // six of its pictures).
    this.turnedNow = this.turnedFrom(this.standing);
    const found = this.stillStanding();
    // Standing still, the feet stand where the next rep's spread is read from ("spread"): a man who stepped his feet wide
    // and stood a second before his first squat had not jumped them out.
    if (found !== null) this.spreads = this.spreads.filter((x) => t - x.t <= L.stillFor);
    const turned = found !== null && found.facing !== null && this.anchorFacing !== null && turnBetween(found.facing, this.anchorFacing) > L.turned;
    if (turned) this.turnedAway();
    const anchor = this.anchor;
    let still: Standing | null = found;
    if (found !== null && anchor !== null && found.drive < anchor) {
      // Lower than the highest standing since the last rep: within the shake of it, it is that same standing; further
      // down, it is taken only once held there for `lower`.
      if (found.drive >= anchor - this.stillBy) still = { ...found, drive: anchor, facing: this.anchorFacing };
      else if (!this.heldLow()) still = null;
    }
    // A new highest standing (higher, held lower, or the first) keeps the way it was taken facing; the same one, its own.
    if (still !== null && (anchor === null || still.drive !== anchor)) this.anchorFacing = still.facing;
    if (still !== null) this.anchor = still.drive;
    if (still !== null && this.standing === null) this.standingSince = t - L.stillFor;
    if (still !== null) {
      const before = this.standing;
      const whole = turned || before === null;
      // Each measure a fall reads, as this standing was found, over its falls' moment before (`carried`).
      for (const [n, span] of this.fallSpan) {
        const kept = whole ? [] : (this.fallSeen.get(n) ?? []).filter((x) => t - x.t <= span);
        const v = still.heights.get(n);
        if (v !== undefined) kept.push({ t, v });
        this.fallSeen.set(n, kept);
      }
      this.standing = whole ? still : this.carried(still, before);
    }
    // Never still, read on the move (a fast rhythm, a jump): where the person stood upright on the floor (`movingStanding`).
    if (found === null && this.onTheMove) this.standing = this.movingStanding() ?? this.standing;
    const standing = this.standing;
    // Never while the person stands tall (`standsTall`): a body standing tall with the drive below the line is a standing
    // that reads lower than the one first taken, never a rep begun (52b-i).
    const out = standing !== null && drive !== null && standing.drive - drive >= L.startShare * this.depth && this.outAgain(drive);
    const was = this.outIn3D;
    // A picture that gives no drive at all neither adds to this wait nor starts it again (54q-i: a leg raise towards the phone, his legs
    // unread in one picture at the top, was begun half a second late, on its way down, and read 74 degrees for 130).
    if (drive === null) this.outIn3D = was !== null && t - was.last <= this.breakNow() ? was : null;
    else this.outIn3D = this.movement.drive.begins === "either" && out && onPicture === null ? { since: was?.since ?? t, last: t } : null;
    const begun = out && (onPicture !== null || (this.outIn3D !== null && t - this.outIn3D.since > this.breakNow()));
    // Seen going out in 3D alone, it may begin if they stood ready when it was first read past the line, not once a break later, when it is
    // believed (54o-ii; the face pull's alone, the one movement read arm by arm whose reps may begin so): with pictures dropped unevenly a
    // side-on face pull was out of its start position too long by then, 17 draws of 60, and lost. The rep's own `start` stays the later moment.
    if (standing !== null && drive !== null && begun && !this.standsTall() && this.beginsHere(onPicture === null ? (this.outIn3D?.since ?? t) : t)) {
      this.outIn3D = null;
      const origin = this.originOf(standing);
      this.stoppedAt = null;
      const fresh: Rep = { start: t, standing: origin, samples: [], lastSeen: t, back: null, stood: 0, awaited: null, inStart: null, backSince: null, half: null, seenAt: [], lost: [], placed: [], before: this.topRest(), narrowest: this.narrowest(), span: this.span(), lead: this.leadBefore(t), leadFrom: this.leadStart(t), top: this.topOf(origin.drive), wayBack: this.beganAfter(t, drive) };
      // The next rep's moment before is its own: never a picture from before this one began (round one).
      this.tops = [];
      this.spreads = [];
      this.lowest = standing.drive - drive;
      this.lowestAt = t;
      fresh.samples.push(this.sampleOf(t, standing.drive - drive, measured, fresh, feet, raw, heights, this.hopping(body)));
      this.rep = fresh;
      return this.frame(t, standing.drive - drive, judged);
    }
    return this.frame(t, null, judged);
  }

  /**
   * A standing found still, with each watched angle it did not read carried from where the same person last stood still
   * (54k-ii): a joint at rest keeps its angle. Side on with the bar overhead, a man's right knee was read while he stood
   * still and only his left once he pressed; "legs still" then read neither against his standing, and the press was
   * another movement. Never a height (the floor under it may have moved), and never across a turn (`turned`), which takes
   * the new standing whole.
   */
  private carried(still: Standing, before: Standing): Standing {
    const missing = this.watched.filter((n) => isAngle(n) && !still.heights.has(n) && before.heights.has(n));
    // A measure a fall reads (54s-i), found bent further than half its rule's line below where the person stood: a standing
    // taken in the middle of a dip, the arms settled with the weight while the knees still read past standing tall's 160 (a
    // two-handed kettlebell presser's left knee 146 at his dip's bottom, 173 as he stood), keeps the knees where they stood.
    // Against the straightest it was found standing over its falls' moment before (`fallSeen`), never the standing a frame
    // before: a dip read picture by picture moved it a few degrees a frame, each within the room (his knee 173 to 147 in 0.4 s).
    // Never from longer ago (round one, H1): knees locked for a moment after unracking and then softened would read every later
    // strict press as a dip.
    const settled = [...this.fallSettle].flatMap(([n, room]) => {
      const now = still.heights.get(n);
      const seen = this.fallSeen.get(n) ?? [];
      const then = seen.length === 0 ? undefined : Math.max(...seen.map((x) => x.v));
      return now !== undefined && then !== undefined && now < then - room ? [[n, then] as const] : [];
    });
    if (missing.length === 0 && settled.length === 0) return still;
    const heights = new Map(still.heights);
    for (const n of missing) heights.set(n, before.heights.get(n) ?? 0);
    for (const [n, then] of settled) heights.set(n, then);
    return { ...still, heights };
  }

  /** The frames before a rep that begins at `start`, for a change read over its moment before (`Rep.lead`): over the
   *  longest such moment, never from before the person was first found standing still. */
  private leadBefore(start: number): Leading[] {
    const from = this.leadStart(start);
    return this.leading.filter((x) => x.t < start && x.t >= from);
  }

  /** Where the moment before a rep that begins at `start` begins (`Rep.leadFrom`). */
  private leadStart(start: number): number {
    return this.leadFor === 0 ? start : Math.max(start - this.leadFor, this.standingSince ?? start);
  }

  private originOf(standing: Standing): Standing {
    const top = this.topFeet();
    return { ...standing, feet: standing.feet.map((then, k) => top[k] ?? then) };
  }

  private atTop(t: number, feet: readonly Spot[], along: readonly (number | null)[]): void {
    this.tops.push({ t, feet, along });
    const inside = this.tops.filter((x) => t - x.t <= this.limits.stillFor);
    const edge = this.tops.filter((x) => t - x.t > this.limits.stillFor).pop();
    this.tops = edge === undefined ? inside : [edge, ...inside];
    feet.forEach((p, k) => {
      if (p !== null) this.lastTop[k] = p;
    });
  }

  /** Keeps this frame's width of the feet (`spreads`). */
  private keepSpread(t: number, feet: readonly Spot[], turn: number | null): void {
    const spread = spreadOf(feet, this.flatDown, turn, STANDING_TURN);
    const across = acrossOf(feet, this.flatDown, turn, STANDING_TURN);
    this.spreads = [...this.spreads.filter((x) => t - x.t <= this.limits.moving), ...(spread === null || across === null ? [] : [{ t, v: spread, across }])];
  }

  /** How far apart the feet stood at their narrowest since the last rep began, or since it was at its lowest where it
   *  counted (`spreads`, `sinceLowest`); null when they were not read then. */
  private narrowest(): number | null {
    const kept = this.keptSpreads();
    return kept.length === 0 ? null : Math.min(...kept.map((x) => x.v));
  }

  /** Where each foot lay across the picture, least and most, in the frames `narrowest` reads; null when none. */
  private span(): AcrossSpan | null {
    const kept = this.keptSpreads();
    if (kept.length === 0) return null;
    const ls = kept.map((x) => x.across.l);
    const rs = kept.map((x) => x.across.r);
    return { l: [Math.min(...ls), Math.max(...ls)], r: [Math.min(...rs), Math.max(...rs)] };
  }

  /** The widths kept since the last rep began, or since it was at its lowest where it counted (`sinceLowest`). */
  private keptSpreads(): readonly { readonly t: number; readonly v: number; readonly across: Across }[] {
    const since = this.sinceLowest;
    return since === null ? this.spreads : this.spreads.filter((x) => x.t >= since);
  }

  /** Each foot point along "down" on the picture, as the model gave it; null when not seen or "down" is not known. */
  private alongDown(raw: readonly Spot[]): (number | null)[] {
    const d = this.flatDown;
    return raw.map((p) => (p === null || d === null ? null : p.x * d[0] + p.y * d[1]));
  }

  /** Where each foot point stood along "down" at the latest top, as the model gave it: the middle of the last moment
   *  there; null where it was not seen then. */
  private topRest(): (number | null)[] {
    return FEET.map((_, k) =>
      median(
        this.tops.flatMap((x) => {
          const v = x.along[k] ?? null;
          return v === null ? [] : [v];
        }),
      ),
    );
  }

  /** Where each foot point stood at the latest top: the middle of the last moment there, or where it was last seen at one. */
  private topFeet(): Spot[] {
    return FEET.map((_, k) => {
      const seen = this.tops.flatMap((x) => {
        const p = x.feet[k] ?? null;
        return p === null ? [] : [p];
      });
      const x = median(seen.map((p) => p.x));
      const y = median(seen.map((p) => p.y));
      return x === null || y === null ? (this.lastTop[k] ?? null) : { x, y };
    });
  }

  /** The set has ended: a rep back up for the whole moment after is judged now; one still down, or back up too
   *  lately for a jump from its top to have shown, is not judged, but a rep held out where its movement's set may end
   *  (`heldOut`). Called again it gives null; for a movement driven by each side it gives what is left a rep a call,
   *  then null (`BothSides.finish`): call it until it gives null. */
  finish(): MatchFrame | null {
    if (this.sides !== null) return this.sides.finish();
    // No new picture: the last one was already given.
    this.seenNow = false;
    const rep = this.rep;
    const last = this.lastT;
    if (rep === null || last === null) return null;
    this.rep = null;
    if (rep.back === null) return this.heldOut(rep) ? this.frame(last, null, this.judge(rep)) : null;
    return (this.hop === null ? last - rep.back : rep.stood) < this.afterMs ? null : this.frame(last, null, this.judge(rep));
  }

  /** A rep still out when the set ends, for a movement whose set may end there (`lastRep`: the sit-up's last sit-up, sat
   *  up): held still out there, the drive read and within its stillness for the whole of the last `stillFor`, and past
   *  the line a rep starts at. It is judged on what was seen, as a rep back is; a rep still on its way is not. */
  private heldOut(rep: Rep): boolean {
    if (this.movement.lastRep !== "may end at the far end") return false;
    const L = this.limits;
    const last = rep.samples[rep.samples.length - 1];
    if (last === undefined) return false;
    // The last `stillFor` of the rep, and the newest frame older than that, so it always spans `stillFor` (as `recent`).
    const inside = rep.samples.filter((s) => last.t - s.t <= L.stillFor);
    const edge = rep.samples.filter((s) => last.t - s.t > L.stillFor).pop();
    const span = edge === undefined ? inside : [edge, ...inside];
    const first = span[0];
    if (first === undefined || last.t - first.t < L.stillFor) return false;
    const drops = span.map((s) => s.drop);
    if (drops.some((d) => d === null)) return false;
    const seen = drops.filter((d): d is number => d !== null);
    return Math.max(...seen) - Math.min(...seen) <= this.stillBy && Math.min(...seen) >= L.startShare * this.depth;
  }

  /** With no standing known, whether the person is back in the start position in this frame, by a rep's own shares, their drive having
   *  gone from it to a whole rep's depth (`unjudged`); and whether, back from one such going out of whatever depth, they go out again
   *  (`early`). A dip that ends elsewhere is neither. */
  private looseRep(drive: number | null): void {
    this.unjudgedNow = false;
    this.earlyNow = false;
    if (this.standing !== null || this.rep !== null) {
      this.loose = null;
      return;
    }
    if (drive === null || (this.loose === null && !this.poisedNow)) return;
    const was = this.loose ?? { top: drive, far: 0, gone: false, came: false };
    // Where the start position's drive is: the last seen in it before going out (a movement whose start position holds all through
    // its rep: the highest).
    const top = this.poisedNow && was.far === 0 && !this.drivesAlone ? drive : Math.max(was.top, drive);
    const out = top - drive;
    const begun = out >= this.limits.startShare * this.depth;
    const far = Math.max(was.far, begun ? out : 0);
    const gone = was.gone || begun;
    const back = this.poisedNow && gone && out <= this.limits.endShare * far;
    this.earlyNow = begun && !was.gone && was.came;
    this.unjudgedNow = back && far >= this.depth;
    this.loose = { top, far: this.unjudgedNow ? 0 : far, gone: gone && !back, came: was.came || back };
  }

  /** A frame that decides nothing. */
  private still(t: number): MatchFrame {
    const state: MatchState = this.rep !== null ? "rep" : this.standing !== null ? "ready" : "waiting";
    this.unjudgedNow = false;
    this.earlyNow = false;
    return { t, state, count: this.count, progress: null, rep: null, seen: false, turned: null, poised: this.poisedNow, sideOn: this.sideOnNow && this.rep === null, heelsHidden: this.heelsHiddenNow && this.rep === null, unjudged: this.unjudgedNow, early: this.earlyNow };
  }

  /** Follows the drive back from the rep's furthest point (`RepDrive.before`), the rep's own moment after and the rest before the
   *  next one included: a person locks out, or stands all the way up, after the rep has been judged as well as before. */
  private followBack(t: number, drive: number | null): void {
    const w = this.returning;
    if (w === null || drive === null) return;
    const out = this.rep !== null && this.rep.back === null;
    if (out && drive < w.low) {
      this.returning = { ...w, low: drive, high: drive, highAt: t, at: t, seen: true };
      return;
    }
    const whole = t - w.at <= this.breakNow();
    this.returning = drive > w.high ? { ...w, high: drive, highAt: t, at: t, seen: whole } : { ...w, at: t, seen: w.seen && (whole || w.at !== w.highAt) };
  }

  /** A rep begins at `t`: how far the one before it came back, and from now on this one's own way back is followed. */
  private beganAfter(t: number, drive: number | null): readonly WayBack[] {
    const w = this.returning;
    this.returning = drive === null ? null : { start: t, low: drive, high: drive, highAt: t, at: t, seen: true, shown: false };
    return w === null ? [] : [{ arm: null, start: w.start, to: w.seen && w.shown ? w.high : null }];
  }

  /** Whether the drive has gone out again from where it stopped short of standing (`stoppedAt`) by as much as begins a rep. A raise stopped
   *  for a second on its way down was over there, and the legs let down the rest of the way, still past the line a rep begins at, were a
   *  second one, counted or told to lift higher (54q-i, round one, H1). True wherever nothing stopped short. */
  private outAgain(drive: number | null): boolean {
    return this.stoppedAt === null || (drive !== null && this.stoppedAt - drive >= this.limits.startShare * this.depth + this.stillBy);
  }

  /** For a movement whose next rep may begin half way back (`Movement.nextRep`): when the person turned round, the drive's closest to
   *  standing, once they have gone out again from it by as much as begins a rep, or stayed there still; null until then. Only after the rep reached its depth,
   *  and only from a stay of a tenth of a second (half of `gap`), two pictures or more: one wrong picture never makes two reps of one. Kd's
   *  quickest raisers, drawn lowering their legs to 40 degrees and straight up again, are past half way for 0.15 s (54q-i, round one, L1). */
  private turnedEarly(rep: Rep, t: number, drop: number | null, measured: MeasuredBody): number | null {
    if (this.movement.nextRep === undefined || drop === null) return null;
    const far = this.deepest(rep);
    if (far < this.depth) return null;
    // And the rest of the body as it stood: a man who sends his legs straight up at the top of a reverse crunch opens his hips there, 37 to 80
    // degrees and back to 38, his back off the bench, and after a stop that middle read as half way back (54q-i, round one, H1).
    // A picture with the limb there and the body not so neither adds to the stay nor starts it again.
    const there = drop <= far / 2;
    const near = there && this.besidesDrive.every((c) => this.holds(c, measured));
    if (near) rep.half = { since: rep.half?.since ?? t, until: t, low: Math.min(rep.half?.low ?? drop, drop), at: rep.half !== null && rep.half.low <= drop ? rep.half.at : t };
    const half = rep.half;
    if (half === null) return null;
    if (half.until - half.since < this.limits.gap / 2) {
      if (!there) rep.half = null;
      return null;
    }
    if (drop - half.low >= this.limits.startShare * this.depth + this.stillBy) return half.at;
    // Or the set's last rep, which nothing follows: the limb left part way down and still, held there as long as a lower standing is.
    const drives = this.recent.flatMap((r) => (r.drive === null ? [] : [r.drive]));
    const still = drives.length === this.recent.length && Math.max(...drives) - Math.min(...drives) <= this.stillBy;
    return near && still && t - half.since >= this.limits.lower ? half.at : null;
  }

  private deepest(rep: Rep): number {
    return Math.max(0, ...rep.samples.map((s) => s.drop ?? 0));
  }

  /** How far the person faces now, over the last `stillFor`, from the way they faced when `standing` was taken, degrees;
   *  null with no standing, or where either way is not known (`MatchFrame.turned`). */
  private turnedFrom(standing: Standing | null): number | null {
    if (standing === null || standing.facing === null) return null;
    const now = facingMiddle(this.recent.flatMap((r) => (r.facing === null ? [] : [r.facing])));
    return now === null ? null : turnBetween(now, standing.facing);
  }

  /** The person has turned, and stands still facing the new way: the highest standing, the stillness held below it, where
   *  their feet were last seen at a top and every standing read on the move are forgotten, so that the standing found now
   *  is taken as it is; the count, the frames of the last moment and the feet of the last moment at the top (`tops`, all
   *  from the way they face now) are kept. */
  private turnedAway(): void {
    this.turns++;
    this.anchor = null;
    this.anchorFacing = null;
    this.held = [];
    this.lastTop = [];
    this.upright = [];
    this.lastMoving = null;
  }

  /** A clock that went back is a new stream of frames: nothing of the old one is carried, its count included. */
  private reset(): void {
    this.count = 0;
    this.outIn3D = null;
    this.stoppedAt = null;
    this.turns = 0;
    this.countedBefore = false;
    this.tops = [];
    this.lastTop = [];
    this.spreads = [];
    this.lowestAt = null;
    this.lowest = Number.NEGATIVE_INFINITY;
    this.sinceLowest = null;
    this.anchor = null;
    this.anchorFacing = null;
    this.recent = [];
    this.held = [];
    this.topFrames = [];
    this.topAfterRep = false;
    this.standing = null;
    this.standingSince = null;
    this.fallSeen = new Map();
    this.leading = [];
    this.upright = [];
    this.lastMoving = null;
    this.frameTimes = [];
    this.rep = null;
    this.returning = null;
    this.lastDrive = null;
    this.turnedNow = null;
    this.poisedNow = false;
    this.sideOnNow = false;
    this.hiddenNow = false;
    this.heelsHiddenNow = false;
    this.bottomSideOn = false;
    this.poisedAt = null;
    this.loose = null;
    this.unjudgedNow = false;
    this.earlyNow = false;
  }

  private end(t: number, result: RepResult): MatchFrame {
    this.rep = null;
    return this.frame(t, null, this.judgedAs(result));
  }

  /** Whether a rep may begin now: always, but for a movement whose start position is left as the rep begins (a step-up),
   *  only within a moment (`lost`, half a second) of the person being in it: a rise from anywhere else is no rep of it,
   *  however its standing was once taken. Kd's own floor video (usual_v12): a knee put on a chair read as a foot up on a box
   *  and was taken as a standing; seconds later, stood up, he walked towards the raised phone, his hips rising up the
   *  picture, and played 1.5 or 2 times as slowly that rise was a step-up lost from view, told "Keep your whole body in
   *  view.". */
  private beginsHere(t: number): boolean {
    return !this.fromPosition || (this.poisedAt !== null && t - this.poisedAt <= this.limits.lost);
  }

  /** Keeps where the next rep's feet are read from (`sinceLowest`), as the rep just judged counted or not. */
  private judgedAs(result: RepResult): RepResult {
    this.sinceLowest = result.verdict === "counted" ? this.lowestAt : null;
    // A movement whose start position holds all through its rep (54h, a calf raise) is told by its drive alone, so a rep
    // is measured only from a standing seen since the body last did something else: after another movement, or a rep the
    // camera could not see, where the person stood is forgotten, and the next rep waits until they stand still again. A
    // man who stood up from a squat between two of them stood elsewhere on the picture than before it (his floor video: the
    // hips 5 cm higher, his foot points settled anew), and a rise measured from before it was read as a calf raise.
    if (this.drivesAlone && (result.verdict === "other" || result.verdict === "unseen")) {
      this.standing = null;
      this.anchor = null;
      this.anchorFacing = null;
      this.held = [];
    }
    // Another movement only because the feet's width went unread at a bottom turned side on (`statOf`'s gate).
    const rule = this.movement.rules.find((r) => r.name === result.rule);
    const wide = rule !== undefined && (rule.read.kind === "spread" || rule.read.kind === "outward");
    this.bottomSideOn = this.facingOnly && result.verdict === "other" && wide && (result.readings[result.rule ?? ""] ?? null) === null && result.turn !== null && result.turn <= SIDE_ON;
    return result;
  }

  private frame(t: number, drop: number | null, rep: RepResult | null): MatchFrame {
    if (rep?.verdict === "counted") this.count++;
    const state: MatchState = this.rep !== null ? "rep" : this.standing !== null ? "ready" : "waiting";
    return { t, state, count: this.count, progress: this.rep !== null && drop !== null ? drop / this.depth : null, rep, seen: this.seenNow, turned: this.turnedNow, poised: this.poisedNow, sideOn: this.sideOnNow && this.rep === null, heelsHidden: this.heelsHiddenNow && this.rep === null, unjudged: this.unjudgedNow, early: this.earlyNow };
  }

  /** Whether the person has stood ready, the drive seen and still, for the whole of the last `lower`. */
  private heldLow(): boolean {
    const L = this.limits;
    const first = this.held[0];
    const last = this.held[this.held.length - 1];
    if (first === undefined || last === undefined || last.t - first.t < L.lower) return false;
    if (!this.held.every((h) => h.ready && h.drive !== null)) return false;
    const drives = this.held.map((h) => h.drive ?? 0);
    return Math.max(...drives) - Math.min(...drives) <= this.stillBy;
  }

  /** Whether the person stands tall again: for the whole of the last `stillFor`, every frame ready by every one of the
   *  movement's own conditions, each measure they name read on both sides, and the drive seen and still. Never on one
   *  side alone: a passer-by hiding a lunge's front leg left its straight back knee alone in view, a lunge read as
   *  standing between two halves of one dip, and the second half passed every rule but the knees, by less than a
   *  degree (52b-i). */
  private standsTall(): boolean {
    // A movement whose start position holds all through its rep (a calf raise) stands tall at its far end too: there,
    // standing tall says nothing of where the rep is (`Movement.startPosition`).
    if (this.drivesAlone) return false;
    const L = this.limits;
    const frames = this.recent;
    const first = frames[0];
    const last = frames[frames.length - 1];
    if (first === undefined || last === undefined || last.t - first.t < L.stillFor) return false;
    const names = this.movement.ready.flatMap((c) => (c.seen === "when-seen" ? [] : namesOf(c.read)));
    if (!frames.every((f) => f.ready && f.drive !== null && names.every((n) => either(readingOf(f.measured, n)) !== null))) return false;
    const drives = frames.map((f) => f.drive ?? 0);
    return Math.max(...drives) - Math.min(...drives) <= this.stillBy;
  }

  /** Every recent frame stood ready, with the drive seen and still: where the person stands. */
  private stillStanding(): Standing | null {
    const L = this.limits;
    const frames = this.recent;
    const first = frames[0];
    const last = frames[frames.length - 1];
    if (first === undefined || last === undefined || last.t - first.t < L.stillFor) return null;
    // Standing ready is taken only while the feet stand on the floor line: walking back from the phone, the floor follows
    // the feet up the picture until they stand still, and a standing taken meanwhile read his hips 0.12 to 0.19 of a leg
    // too high, so he was never back up between two squats (52a-ii-b-i, round one; without this line his walk-back set
    // done 1.5 or 2 times as slowly lost a squat).
    if (!frames.every((f) => f.ready && f.drive !== null && f.size !== null && (!this.waitsForFloor || f.measured.onFloor))) return null;
    const drives = frames.map((f) => f.drive ?? 0);
    if (Math.max(...drives) - Math.min(...drives) > this.stillBy) return null;
    // Told by its drive alone (`drivesAlone`), the person stands only with the body still too: the hips' place on the
    // picture within the same shake. A man standing up slowly from a squat between two calf raises had his heels still
    // for 0.2 s while his hips still rose, and the rise after it read as a calf raise (his floor video done twice as slowly).
    if (this.drivesAlone) {
      const hips = frames.flatMap((f) => {
        const h = readingOf(f.measured, HIPS_ON_PICTURE)?.flat ?? null;
        return h === null ? [] : [h];
      });
      if (hips.length < frames.length || Math.max(...hips) - Math.min(...hips) > this.limits.still) return null;
    }
    return this.standingOf(frames);
  }

  /** Whether the person stands upright on the floor in this frame: every condition of the movement's standing ready held,
   *  each measure they name read on both sides, the drive seen, the body's size read and the feet on the floor line. No floor is
   *  asked of a drive that stands on none (`ON_PICTURE`): a person who has just landed on the far side of a bar stands on another line
   *  of the picture than the floor remembered from before the jump, and is on their way down again before it has moved. */
  private isUpright(f: Recent): boolean {
    const names = this.movement.ready.flatMap((c) => (c.seen === "when-seen" ? [] : namesOf(c.read)));
    return f.ready && f.drive !== null && f.size !== null && (!this.waitsForFloor || f.measured.onFloor) && names.every((n) => either(readingOf(f.measured, n)) !== null);
  }

  /** Keeps the frames of the last `moving` in which the person stood upright on the floor. */
  private keepUpright(f: Recent): void {
    if (this.isUpright(f)) this.upright.push(f);
    this.upright = this.upright.filter((u) => f.t - u.t <= this.limits.moving);
  }

  /**
   * Where the person stands, read on the move (a fast rhythm, a jump): the middle of the frames of the last `moving` in
   * which they stood upright on the floor, with no stillness asked. Between two squat jumps nobody stands still: the
   * body is upright on the floor for a few pictures as it lands and takes off, and in the air between. Upright with both
   * knees within 20 degrees of straight and the trunk within 20 of upright, the hips stand within a few hundredths of a
   * leg of where they stand still; the feet on the floor line keep out every picture taken in the air. With no such
   * frame in the last `moving`, the last standing read so is kept: at 8 pictures a second the few pictures a jumper
   * stands upright on the floor are often never taken. Null until one is read, and after the person is lost.
   */
  private movingStanding(): Standing | null {
    if (this.upright.length > 0) this.lastMoving = this.standingOf(this.upright);
    return this.lastMoving;
  }

  /** Where the person stood over these frames: the middle of each reading. */
  private standingOf(frames: readonly Recent[]): Standing {
    const last = frames[frames.length - 1];
    const drives = frames.map((f) => f.drive ?? 0);
    const heights = new Map<string, number>();
    for (const name of this.watched) {
      const m = median(frames.flatMap((f) => (f.heights.has(name) ? [f.heights.get(name) ?? 0] : [])));
      if (m !== null) heights.set(name, m);
    }
    const feet = FEET.map((_, k) => {
      const seen = frames.flatMap((f) => {
        const p = f.feet[k] ?? null;
        return p === null ? [] : [p];
      });
      const x = median(seen.map((p) => p.x));
      const y = median(seen.map((p) => p.y));
      return x === null || y === null ? null : { x, y };
    });
    const drive = median(drives) ?? 0;
    const size = median(frames.map((f) => f.size ?? 0)) ?? 0;
    const formSeen = this.mistakes.map((m) => frames.flatMap((f) => {
      const v = mistakeReading(m, f.measured);
      return v === null ? [] : [{ v, turn: turnOf(f.measured) }];
    }));
    const form = formSeen.map((seen) => median(seen.map((x) => x.v)));
    const formTurn = formSeen.map((seen) => (seen.some((x) => x.turn === null) ? null : median(seen.flatMap((x) => (x.turn === null ? [] : [x.turn])))));
    const facing = facingMiddle(frames.flatMap((f) => (f.facing === null ? [] : [f.facing])));
    const apart = new Map<string, number>();
    for (const rule of this.movement.rules) {
      if (rule.read.kind !== "share") continue;
      const of = rule.read.of;
      const m = median(frames.flatMap((f) => {
        const v = either(readingOf(f.measured, of));
        return v === null ? [] : [Math.abs(v)];
      }));
      if (m !== null) apart.set(of, m);
    }
    const values = new Map<string, number>();
    for (const name of this.kept) {
      const m = median(frames.flatMap((f) => either(readingOf(f.measured, name)) ?? []));
      if (m !== null) values.set(name, m);
    }
    const partial: Standing = { t: last?.t ?? 0, drive, size, heights, feet, reads: {}, form, formTurn, facing, apart, values };
    const reads: Record<string, number | null> = {};
    for (const rule of this.movement.rules) {
      reads[rule.name] = ["drop", "rise", "change", "fall", "climb", "sink", "lift", "travel", "spread", "outward", "time", "share", "moved", "fold", "held", "hop"].includes(rule.read.kind) ? 0 : median(frames.flatMap((f) => {
        const v = this.read(rule.read, f.measured, partial, f.feet, f.heights, null, null);
        return v === null ? [] : [v];
      }));
    }
    return { ...partial, reads };
  }

  private holds(c: MovementReady, measured: MeasuredBody): boolean {
    const v = readPosition(c.read, measured);
    return v === null ? c.seen === "when-seen" : within(v, c);
  }

  /** One frame of a rep: every rule's reading, and the feet as the model gave them. */
  private sampleOf(
    t: number,
    drop: number | null,
    measured: MeasuredBody,
    rep: Rep,
    feet: readonly ({ readonly x: number; readonly y: number } | null)[],
    raw: readonly ({ readonly x: number; readonly y: number } | null)[],
    heights: ReadonlyMap<string, number>,
    hopping: Hopping,
  ): Sample {
    const along = this.feetOf(rep, t, raw);
    if (rep.samples.length === 0) rep.placed = raw.map((p) => p !== null);
    // Where the feet stand: only the points seen since the rep began, none lost to a hide longer than a break.
    const placed = feet.map((p, k) => (rep.placed[k] === true && along[k] !== null ? p : null));
    const reads: Record<string, number | null> = {};
    const seen: Record<string, number | null> = {};
    const lone: Record<string, boolean> = {};
    for (const rule of this.asked) {
      // Leaving the floor is worked out when the rep is judged (`liftOf`); a frame says only whether the feet were read.
      const against = rule.read.kind === "fall" ? { ...rep.standing, heights: this.fallFrom(rule, rep) } : rep.standing;
      reads[rule.name] = rule.read.kind === "lift" ? (bothEnds(along) ? 0 : null) : this.read(rule.read, measured, against, placed, heights, rep.narrowest, rep.span);
      if (rule.read.kind === "travel") {
        const moved = feetMoved(placed, rep.standing, foldedOf(measured));
        seen[rule.name] = moved.seen;
        lone[rule.name] = moved.lone;
      }
    }
    const side = this.movement.side === undefined ? null : (readingOf(measured, this.movement.side.measure) ?? null);
    const hips = this.driveOf(measured, "either");
    const dropEither = hips === null ? null : rep.standing.drive - hips;
    const each: Record<string, readonly (number | null)[]> = {};
    for (const rule of this.movement.rules) if (rule.read.kind === "sink") each[rule.name] = rule.read.measures.map((n) => readingOf(measured, n)?.flat ?? null);
    return { t, drop, reads, seen, lone, feet: along, form: this.mistakes.map((m) => mistakeReading(m, measured)), turn: turnOf(measured), side, dropEither, each, ...hopping, poised: this.poisedNow };
  }

  /** The longest break in a rep's readings that decides nothing: `gap`, or one and a half of the rep's own frame step
   *  (the middle of its last ten), whichever is longer. One measure for the whole matcher, so a point lost and a rule
   *  broken off are told by the same break. A rep of one frame has no step of its own yet: the frames just before it
   *  give it (at 8 pictures a second a squat jump's feet were otherwise lost at its second frame, 134 ms after its
   *  first, past the plain 0.1 s break; 52c-i). */
  private longestBreak(rep: Rep): number {
    const own = rep.samples.slice(-10).map((s) => s.t);
    return this.breakIn(own.length >= 2 ? own : this.frameTimes);
  }

  /** The same between reps, by the newest frames' own step. */
  private breakNow(): number {
    return this.breakIn(this.frameTimes);
  }

  private breakIn(times: readonly number[]): number {
    const steps = times.slice(1).map((x, k) => x - (times[k] ?? x));
    return Math.max(this.gap, 1.5 * (median(steps) ?? 0));
  }

  /** Each foot point along "down" on the picture, as the model gave it; null when not seen, or lost for the rest of the
   *  rep after a hide longer than a break (`Rep.lost`). */
  private feetOf(rep: Rep, t: number, raw: readonly ({ readonly x: number; readonly y: number } | null)[]): (number | null)[] {
    const d = this.flatDown;
    const longest = this.longestBreak(rep);
    return raw.map((p, k) => {
      if (p === null || d === null || rep.lost[k] === true) return null;
      const seen = rep.seenAt[k] ?? null;
      rep.seenAt[k] = t;
      if (seen !== null && t - seen > longest) {
        rep.lost[k] = true;
        return null;
      }
      return p.x * d[0] + p.y * d[1];
    });
  }

  /** How far the body's feet rose above where they rest, the most in the rep, metres against the body's size while
   *  standing. Where each foot point rests: the lowest it was on the picture over the rep and the moment after, worked
   *  out once the rep is over, but never more than `FOOT_ROOM` under where the foot stands (52a-ii-b-i): the lower of
   *  where it stood in the moment before the rep and the middle of where it stood once back up. The lowest alone holds
   *  the floor before a take-off and after a landing, whenever the hop was, and a foot that moved and stayed is measured
   *  from where it now stands; but from a phone on the floor the model slides foot points down the picture while the
   *  feet stay, and a foot point under where the foot stands is refused. Not the middle of the rep: at the bottom the
   *  toe points ride higher on the picture, and an 8 cm hop seen at 8 pictures a second then read under 4 cm. Every
   *  frame is judged, the bottom too, there with both feet read: a hop from the bottom is a hop. For each foot the
   *  lesser of its heel and toes, and the lesser of the two feet where both are read (`liftOfFrame`). A foot point not
   *  seen in the moment before the rep (side on, the far foot, hidden behind the near one while he stands, shows during
   *  the squat) rests where it was lowest, never where it stood once back up: in a jump from the top the feet are in the
   *  air for most of that moment, and a resting place taken there read the jump at a few centimetres, so the lesser of
   *  the two feet hid it (on a man's ten sets, 55 of 900 drawn jumps of 8 to 12 cm counted; with this and
   *  `FOOT_ENDS_AGREE`, 9). It stays in the reading: set aside instead, a proper squat whose other foot slid was refused
   *  (round one). Null when no frame read both ends of a foot against a resting place. */
  private liftOf(rep: Rep, carried: boolean): number | null {
    const size = rep.standing.size;
    if (!(size > 0)) return null;
    const back = rep.back ?? Number.POSITIVE_INFINITY;
    // The frames in which the hips were down in the dip, below where the person stands by more than its shake.
    const dipAt = new Set(rep.samples.filter((s) => s.drop !== null && s.drop >= this.stillBy).map((s) => s.t));
    const rest = FEET.map((_, k) => {
      const seen = rep.samples.flatMap((s) => {
        const v = s.feet[k] ?? null;
        return v === null ? [] : [{ t: s.t, v }];
      });
      if (seen.length === 0) return null;
      const lowest = Math.max(...seen.map((x) => x.v));
      // Never lower than a little under where the foot stands: the lower of where it stood in the moment before the rep
      // and the middle of where it stood once back up (a foot that moved during the rep stands there now). A point not
      // seen before the rep rests where it was lowest: once back up it may be in the air.
      const after = median(seen.filter((x) => x.t >= back).map((x) => x.v));
      const before = rep.before[k] ?? null;
      // A jump the movement asks for: where the foot stood while the hips were down in the dip, never the moments before
      // and after the rep, which in a run of jumps are both in the air (a woman's squat jumps: her feet 7 cm up the
      // picture then, and her 22 cm jumps read 3 to 6 cm).
      const inDip = carried ? median(seen.filter((x) => dipAt.has(x.t)).map((x) => x.v)) : null;
      const stands = carried ? inDip : before === null ? null : after === null ? before : Math.max(after, before);
      return stands === null ? lowest : Math.min(lowest, stands + FOOT_ROOM * size);
    });
    let most: number | null = null;
    // For a jump the movement asks for, each picture's reading in order (null where nothing was read).
    const row: (number | null)[] = [];
    for (const s of rep.samples) {
      const rise = s.feet.map((v, k) => {
        const r = rest[k] ?? null;
        return v === null || r === null ? null : Math.max(0, (r - v) / size);
      });
      // At the bottom only with both feet read: side on, the shin's tilt moves the near foot's points up the picture
      // while the far foot is hidden behind it (the green-mat man, 2.6 to 3.1 cm), and a hop lifts both feet.
      // A jump the movement asks for is read only where the whole body was carried up with the feet: the hips above where
      // the person stands by more than the shake of standing. A foot point the model throws up for a picture, at the
      // bottom of a squat or while standing, never makes a jump (on a man's floor video, his near foot 10 cm up for one
      // picture as a squat began). Such a frame, its hips and feet read, says the body did not leave the floor: a squat
      // done where a squat jump was chosen reads no jump, and says nothing, never "the camera could not see". A frame
      // whose hips were not read says nothing either way.
      const deep = s.drop !== null && s.drop >= this.depth;
      // Both feet read, heel and toes, at the bottom; and for a jump the movement asks for, in every frame: a jump lifts
      // both feet, and one foot read alone may be stepping (a man stepping out of his split squat, his other foot hidden,
      // the floor line moving under the step: his hips read above where he stood, and the one foot read a 8 cm jump).
      const both = FOOT_ENDS.every(([heel, toes]) => (rise[heel] ?? null) !== null && (rise[toes] ?? null) !== null);
      const body = (deep || carried) && !both ? null : liftOfFrame(rise, deep);
      const lifted = body === null || !carried ? body : s.dropEither === null ? null : s.dropEither <= -this.stillBy ? body : 0;
      if (carried) row.push(lifted);
      else if (lifted !== null) most = Math.max(most ?? 0, lifted);
    }
    // A jump is the highest picture of it, held up by a picture beside it: one with both feet at least `JUMP_SUPPORT` up.
    // Both feet thrown up the picture for a single picture as a squat stands up are no jump (a woman's squats filmed from
    // the front: each was counted as a squat jump so). A real one is in the air for 2·√(2h/g): at 8 pictures a second the
    // pictures beside the top of a 12 cm jump, Kd's lowest, are at least 4.3 cm up (a picture 125 ms from the top drops
    // ½·g·0.125² = 7.7 cm), so every one is held up; a 10 cm one may not be, and is never counted rather than wrongly.
    row.forEach((v, k) => {
      if (v === null) return;
      const beside = [row[k - 1] ?? null, row[k + 1] ?? null].some((w) => w !== null && w >= JUMP_SUPPORT);
      most = Math.max(most ?? 0, beside ? v : 0);
    });
    return most;
  }

  /** Each ankle along "down" on the picture, steadied, and the middle of the hips, for the hop that ends a rep; none for a movement
   *  with no hop. */
  private hopping(body: SteadyBody): Hopping {
    const d = this.flatDown;
    if (this.hop === null || d === null) return { ankles: [], hips: null };
    const along = (i: number): number | null => {
      const p = body.points[i] ?? null;
      return p === null ? null : p.x * body.aspect * d[0] + p.y * d[1];
    };
    return { ankles: [along(KP.left_ankle), along(KP.right_ankle)], hips: mean([along(KP.left_hip), along(KP.right_hip)]) };
  }

  /**
   * How far both feet rose and came down again once the person was back up (`MovementRead` "hop", 54u), metres against the body's
   * size while standing: the highest any picture after the rep's bottom holds the lower of the two ankles over the line from the lowest place
   * either lay in the `HOP_SIDE` before it to the lowest in the `HOP_SIDE` after it. The line between where they left and where they
   * land, never the floor line nor where the feet stood before the rep: a person jumps over a bar, and from a phone half turned the
   * two places lie at two heights on the picture, one nearer the phone. A step over it always leaves one foot down.
   * Only with the person up: back over the line a rep starts at, or in the start position, so the feet hopped in from a plank, the
   * hands on the floor, are no jump. An ankle the camera lost lies between where it was read before and after (`ankleAt`): a
   * step's standing foot stays down, and never counts as a jump for going unread as the other foot is up (round one H1). Not read on both
   * sides (Kd's first man, his far foot hidden from before he stands until he lands), the other counts only as far as the hips rose with it,
   * over their own line from take-off to landing: a jump carries the whole body up, 0.19 m and more of three of Kd's four, and a step
   * over the bar 0.10 or less as filmed (measured 2026-12-28; the shoulders tell nothing, since somebody bent over straightens them up in
   * a step). Null, never
   * short, where the camera may have missed the jump: for longer than a break may be, no ankle was seen to stay down. `lately`: only the
   * hops whose landing the newest pictures may still show; every one before was looked for whole at the pictures before (`hopped`).
   */
  private hopOf(rep: Rep, lately = false): number | null {
    const size = rep.standing.size;
    const line = this.hop?.atLeast;
    if (!(size > 0) || line === undefined) return null;
    let deepest: Sample | null = null;
    for (const s of rep.samples) if (s.drop !== null && (deepest === null || s.drop > (deepest.drop ?? Number.NEGATIVE_INFINITY))) deepest = s;
    if (deepest === null) return null;
    const from = deepest.t;
    const isUp = (s: Sample): boolean => s.drop !== null && (s.drop <= this.limits.startShare * this.depth || s.poised);
    // From just before they were first up: a person may lie resting for many seconds, and this is worked out at each picture after.
    const upAt = rep.samples.find((s) => s.t > from && isUp(s))?.t;
    if (upAt === undefined) return null;
    const newest = rep.samples[rep.samples.length - 1]?.t ?? upAt;
    const since = lately ? Math.max(upAt, newest - HOP_SIDE) : upAt;
    const after = rep.samples.filter((s) => s.t > from && s.t >= since - HOP_SIDE);
    // The ground on one side of a hop: the lowest place either ankle was read there (the most along "down"), and when. Of either, since
    // one foot may be read landing where the other was last read in the air (Kd's man in grey, at 15 pictures a second).
    // Only the pictures around the hop are looked at, however long the person rested first.
    const ground = (i: number, step: 1 | -1): Ground | null => {
      const at = after[i]?.t ?? 0;
      let low: Ground | null = null;
      for (let j = i + step; ; j += step) {
        const x = after[j];
        if (x === undefined || Math.abs(x.t - at) > HOP_SIDE) return low;
        for (const v of x.ankles) if (v !== null && (low === null || v > low.v)) low = { t: x.t, v, hips: x.hips };
      }
    };
    const longest = this.longestBreak(rep);
    // Up, or still up where the shoulders themselves go unread for a picture (a fast blurred turn in the air).
    let was = since - HOP_SIDE > upAt;
    const up = after.map((s) => (was = s.drop === null ? was : isUp(s)));
    let most: number | null = null;
    // When an ankle was last seen to be down, too low for a jump: with none for longer than a break, the jump may have been missed.
    let down = upAt;
    let missed = false;
    for (const [i, s] of after.entries()) {
      if (s.t < since) continue;
      const left = ground(i, -1);
      const lands = ground(i, 1);
      const near = left ?? lands;
      const floor = left !== null && lands !== null ? left.v + ((lands.v - left.v) * (s.t - left.t)) / (lands.t - left.t) : near?.v;
      const feet = [0, 1].map((k) => ankleAt(after, i, k, HOP_SIDE));
      const rise = (v: number): number => (floor === undefined ? Number.POSITIVE_INFINITY : (floor - v) / size);
      if (up[i] === true && left !== null && lands !== null) {
        const rises = feet.flatMap((a) => (a === null ? [] : [rise(a.v)]));
        const [a, b] = [left.hips, lands.hips];
        if (rises.length === 1) rises.push(s.hips === null || a === null || b === null ? 0 : (a + ((b - a) * (s.t - left.t)) / (lands.t - left.t) - s.hips) / size);
        if (rises.length === 2) most = Math.max(most ?? 0, Math.min(...rises));
      }
      if (s.t - down > longest) missed = true;
      if (feet.some((a) => a !== null && a.gap <= longest && rise(a.v) < line)) down = s.t;
    }
    if (lately || most === null || most >= line) return most;
    // Kd's man in grey, his legs unread for a moment as he landed from a proper jump, was told to jump over the bar at 15 and 8 pictures a second.
    return missed ? null : most;
  }

  /** The hop that ends the rep has been seen, up and down again: the rep is judged now, never at the end of its moment (a person
   *  who jumped over the bar hears the count as they land, and one who has not yet jumped is given the whole moment to). Only once
   *  they have been all the way down: Kd's man in grey, his legs misread in a fast blurred turn as he bent down, seemed to hop. */
  private hopped(rep: Rep): boolean {
    const line = this.hop?.atLeast;
    if (this.hop === null || line === undefined || !Number.isFinite(line) || this.deepest(rep) < this.depth) return false;
    return (this.hopOf(rep, true) ?? 0) >= line;
  }

  /** Whether the moment after a rep is over: `after` since the drive came back, or, before a hop, that long of the person standing up
   *  (`Movement.after.standing`). Tired, they rest bent over with their hands on their knees for as long as they need, then jump, and
   *  were told to jump 3 s into it, their burpee lost (54u, round one H2). */
  private waited(rep: Rep, t: number, measured: MeasuredBody): boolean {
    const since = t - (rep.back ?? t);
    const standing = this.movement.after?.standing;
    if (standing === undefined) return since >= this.afterMs;
    if (since < this.limits.after) return false;
    if (!this.awaitsHop(rep)) return true;
    const before = rep.samples[rep.samples.length - 2]?.t ?? t;
    if (standing.every((c) => this.holds(c, measured))) rep.stood += t - before;
    return rep.stood >= this.afterMs;
  }

  /** Whether the hop that ends the movement is waited for: only after a rep that has been the movement until then, as low as it asks and
   *  breaking none of the rules that say it was another. Any other is judged as soon as the person is up: squats done with the burpee
   *  chosen each stayed open for as long as a jump is waited for, and the member who did three of them was not told how to do a burpee
   *  (54u, the re-check's N1). Asked once, a moment after they are up. */
  private awaitsHop(rep: Rep): boolean {
    rep.awaited ??= this.deepest(rep) >= this.depth && this.verdictOf(rep, this.readingsOf(rep), () => false).verdict !== "other";
    return rep.awaited;
  }

  /** Whether a rule the camera must see over the whole rep has no reading in the rep's newest frame, the break no
   *  longer yet than a break may be: the feet may be hidden in the air, so the rep is not judged until they are read
   *  again or the break is too long (then unseen). */
  private waitsOnHidden(rep: Rep): boolean {
    const last = rep.samples[rep.samples.length - 1];
    if (last === undefined) return false;
    const longest = this.longestBreak(rep);
    return this.movement.rules.some((r) => {
      if (!mustSee(r) || !afterToo(r) || (last.reads[r.name] ?? null) !== null) return false;
      const seenAt = [...rep.samples].reverse().find((x) => (x.reads[r.name] ?? null) !== null)?.t ?? rep.start;
      return last.t - seenAt <= longest;
    });
  }

  private read(
    read: MovementRead,
    measured: MeasuredBody,
    standing: Standing | null,
    feet: readonly ({ readonly x: number; readonly y: number } | null)[],
    heights: ReadonlyMap<string, number>,
    narrowest: number | null,
    span: AcrossSpan | null,
  ): number | null {
    switch (read.kind) {
      case "drop": {
        const d = this.driveOf(measured, this.driveRead);
        return d === null || standing === null ? null : standing.drive - d;
      }
      case "value":
      case "most":
      case "least":
      case "gap":
      case "apart":
        return readPosition(read, measured);
      case "rise": {
        if (standing === null) return null;
        const rises = read.measures.flatMap((name) => {
          const now = heights.get(name);
          const then = standing.heights.get(name);
          return now === undefined || then === undefined ? [] : [now - then];
        });
        return rises.length === 0 ? null : Math.max(...rises);
      }
      case "change": {
        if (standing === null) return null;
        const moved = read.measures.flatMap((name) => {
          const now = heights.get(name);
          const then = standing.heights.get(name);
          return now === undefined || then === undefined ? [] : [Math.abs(now - then)];
        });
        return moved.length === 0 ? null : Math.max(...moved);
      }
      case "fall": {
        // How far each watched measure fell below where the person stood: a joint bending, never one straightening.
        if (standing === null) return null;
        const fell = read.measures.flatMap((name) => {
          const now = heights.get(name);
          const then = standing.heights.get(name);
          return now === undefined || then === undefined ? [] : [then - now];
        });
        return fell.length === 0 ? null : Math.max(...fell);
      }
      case "climb":
      case "sink":
        // Picture by picture the measures as standing ready reads them; how far they climbed from the bottom, or sank below the
        // rep's own highest, is the rep's (`climbOf`, `sinkOf`).
        return readPosition({ kind: "value", measures: read.measures }, measured);
      case "lift":
      case "hop":
        // Read over a rep only (`liftOf`, `hopOf`): while standing ready there is no rep's way down to rise from.
        return null;
      case "travel":
        return standing === null ? null : feetMoved(feet, standing, foldedOf(measured)).any;
      case "spread": {
        // Only the feet seen since the rep began (`placed`): a foot that shows for a frame at the bottom lies anywhere.
        const now = spreadOf(feet, this.flatDown, turnOf(measured));
        return standing === null || narrowest === null || now === null || !(standing.size > 0) ? null : (now - narrowest) / standing.size;
      }
      case "outward": {
        // The same feet and the same frames before as "spread": each foot from its own innermost place.
        const now = acrossOf(feet, this.flatDown, turnOf(measured));
        return standing === null || span === null || now === null || !(standing.size > 0) ? null : outwardOf(now, span) / standing.size;
      }
      case "time":
        return null;
      case "held":
        // Picture by picture whether the body is in the position; how long it was held is the rep's (`heldOf`).
        return inPosition(read, measured);
      case "share": {
        // How far the drive went, against how far apart the height stood while the person stood ready (a step-up's box).
        const d = this.driveOf(measured, this.driveRead);
        const apart = standing?.apart.get(read.of);
        return d === null || standing === null || apart === undefined || !(apart > 0) ? null : (standing.drive - d) / apart;
      }
      case "moved":
        return standing === null ? null : movedFrom(read.measures, measured, standing);
      case "stood":
        return standing === null ? null : mean(read.measures.map((name) => standing.values.get(name) ?? null));
      case "fold": {
        // How far the joints closed for each degree the drive went.
        const d = this.driveOf(measured, this.driveRead);
        const moved = standing === null ? null : movedFrom(read.measures, measured, standing);
        return d === null || standing === null || moved === null || !(standing.drive > d) ? null : -moved / (standing.drive - d);
      }
    }
  }

  /** The frames a rule reads: the rep from its start to where it came back up. Only leaving the floor (the feet lifted,
   *  a height risen above standing) reads the moment after as well, where a jump from the top shows: a person may turn
   *  or step towards the phone as soon as the last rep is back up (a man's own floor video: he turned to the phone 0.4 s
   *  after his last squat, his foot 9 cm round), and that rep was done. */
  private samplesFor(rule: MovementRule, rep: Rep): Sample[] {
    const back = rep.back;
    return afterToo(rule) || back === null ? rep.samples : rep.samples.filter((s) => s.t <= back);
  }

  private statOf(rule: MovementRule, rep: Rep): number | null {
    const L = this.limits;
    // The feet's width only where the rep, at its bottom, faced the phone past side on (its middle turn there): never from a
    // picture or two half turned at the bottom of a lunge filmed side on, whose forward step then reads as the feet going
    // wide (a man's barbell lunges played 1.5 times as slowly: 0.53 of the hips' line at the bottom, the step read 0.53 wide).
    if ((rule.read.kind === "spread" || rule.read.kind === "outward") && !((this.turnAtBottom(rep) ?? 0) > SIDE_ON)) return null;
    const samples = this.samplesFor(rule, rep);
    if (rule.read.kind === "time") return ((rep.back ?? samples[samples.length - 1]?.t ?? rep.start) - rep.start) / 1000;
    if (rule.read.kind === "held") return this.heldOf(rule, rep);
    // The moment before the rep and the rep until its bottom (54s-i): a push press's dip and drive, the knees bent deepest
    // before the arms reach the top, its furthest; nothing where its readings broke off there.
    if (rule.at === "before the bottom") {
      const deepest = rep.samples.reduce<Sample | null>((a, s) => (s.drop !== null && (a === null || s.drop > (a.drop ?? Number.NEGATIVE_INFINITY)) ? s : a), null);
      return this.changeUntil(rule, rep, this.longestBreak(rep), deepest?.t ?? rep.start);
    }
    if (rule.at === "before the depth") {
      const reached = rep.samples.find((s) => s.drop !== null && s.drop >= this.depth);
      return this.changeUntil(rule, rep, this.longestBreak(rep), reached?.t ?? rep.samples[rep.samples.length - 1]?.t ?? rep.start);
    }
    if (rule.read.kind === "hop") return this.hopOf(rep);
    if (rule.read.kind === "climb") return this.climbOf(rule, samples, rep);
    if (rule.read.kind === "sink") return this.sinkOf(rule, samples, rep);
    if (rule.at === "after the bottom") return this.afterBottom(rule, samples, rep);
    if (rule.at === "reached") return this.reachedOf(rule, rep);
    if (rule.at === "bottom" || rule.at === "lower half") {
      const deepest = Math.max(...samples.map((s) => s.drop ?? Number.NEGATIVE_INFINITY));
      if (!Number.isFinite(deepest)) return null;
      const share = rule.at === "bottom" ? 1 - L.bottomBand : LOWER_HALF;
      const bottom = samples.filter((s) => s.drop !== null && s.drop >= deepest * share);
      return median(bottom.flatMap((s) => {
        const v = s.reads[rule.name] ?? null;
        return v === null ? [] : [v];
      }));
    }
    const read = samples.flatMap((s) => {
      const v = s.reads[rule.name] ?? null;
      return v === null ? [] : [{ t: s.t, v }];
    });
    if (read.length === 0) return null;
    if (mustSee(rule) && this.brokenOff(read.map((r) => r.t), samples, rep)) return null;
    // The rep's newest frame without a reading: the part may be hidden in the air, so nothing is decided (a set that
    // ends, or a next rep that begins, while the feet are hidden).
    if (mustSee(rule) && (samples[samples.length - 1]?.reads[rule.name] ?? null) === null) return null;
    if (rule.read.kind === "lift") return this.liftOf(rep, rule.atLeast !== undefined);
    // The feet's travel, picture by picture, is the middle of its readings over the last break: a reading held for less
    // than a break decides nothing, as a part hidden for less than one does not (54w). On the phone's own reading of the
    // floor man's raised squats his right foot was thrown 6.2 cm for two pictures as he stood up, where the laptop's
    // reading of the same pictures moved it 2.3; feet that shift are out for most of a rep.
    const span = this.longestBreak(rep);
    const values = rule.read.kind === "travel" ? read.map((r) => median(read.filter((x) => x.t > r.t - span && x.t <= r.t).map((x) => x.v)) ?? r.v) : read.map((r) => r.v);
    if (rule.read.kind === "travel") {
      const after = this.travelAfter(rule, rep);
      if (after !== null) values.push(after);
    }
    const before = this.changeBefore(rule, rep, span);
    if (before === "unseen") return null;
    if (before !== null) values.push(before);
    return rule.atLeast !== undefined ? Math.min(...values) : Math.max(...values);
  }

  /** The furthest a rep went the way a count rule asks, over the frames in which it was down, past the line a rep starts at (`at`
   *  "reached", 54u): picture by picture the middle of the readings over the last tenth of a second, so one picture's throw reaches
   *  nothing. Short of its line where the readings broke off there, nothing is decided: a chest the passer-by hid was not told to go
   *  lower; and a rule read only where seen is then asked nothing (54p: from the side the far arm shows for half of a halo). */
  private reachedOf(rule: MovementRule, rep: Rep): number | null {
    // The rep's own pictures: one begun again at once is past that line within this one's moment after, and what lies between the two
    // was taken for a break in the readings (54q-i: legs swung up and let down with no pause, never told to curl the hips).
    const down = this.samplesFor(rule, rep).filter((s) => s.drop !== null && s.drop >= this.limits.startShare * this.depth);
    const read = down.flatMap((s) => {
      const v = s.reads[rule.name] ?? null;
      return v === null ? [] : [{ t: s.t, v }];
    });
    const first = down[0];
    const last = down[down.length - 1];
    if (read.length === 0 || first === undefined || last === undefined) return null;
    // The pictures of the last tenth of a second only, never the whole list again for each: a person may lie resting for many seconds.
    const held = read.map((r, i) => {
      let k = i;
      while (k > 0 && (read[k - 1]?.t ?? 0) > r.t - DIP_HELD) k--;
      return median(read.slice(k, i + 1).map((x) => x.v)) ?? r.v;
    });
    const furthest = rule.atLeast !== undefined ? Math.max(...held) : Math.min(...held);
    if (within(furthest, rule)) return furthest;
    const longest = this.longestBreak(rep);
    const marks = [first.t, ...read.map((r) => r.t), last.t];
    return marks.some((t, k) => k > 0 && t - (marks[k - 1] ?? t) > longest) ? null : furthest;
  }

  /** A reading from the rep's deepest frame on, over the way back up and the moment after (`at` "after the bottom", 54s-ii):
   *  the most it reached there, against either bound. "At least": it got there (a thruster's arms straighten overhead as its
   *  squat stands). "At most": it never went past (54t-i: a swing's bell rises to the chest or the eyes, never overhead as a
   *  snatch's does; read as the least there, until 54t-i, which no movement did, a bell that passed the line on its way to
   *  lockout read as kept under it, from the frames before). For a rule the camera must see: seen past its line it stands,
   *  whatever went unread; short of it, where the readings broke off there (`brokenFrom`), nothing is decided: a proper thruster
   *  whose hands rose above the top of the picture as the bar locked out was told to straighten its arms (54s-ii's review). A
   *  rule read only where seen keeps what was seen: another movement's arms that never rose stay another movement, silent. */
  private afterBottom(rule: MovementRule, samples: readonly Sample[], rep: Rep): number | null {
    let deepest: Sample | null = null;
    for (const s of samples) if (s.drop !== null && (deepest === null || s.drop > (deepest.drop ?? Number.NEGATIVE_INFINITY))) deepest = s;
    if (deepest === null) return null;
    const from = deepest.t;
    const all = samples.flatMap((s) => {
      const v = s.reads[rule.name] ?? null;
      return v !== null ? [{ t: s.t, v }] : [];
    });
    const seen = all.filter((x) => x.t >= from);
    if (seen.length === 0) return null;
    // A line that tells this movement from another ("match") reads, picture by picture, the middle of the readings over the last
    // break (54t-ii): a reading held for less than a break decides nothing, as the feet's travel's (54w). In a hang clean's fast
    // turnover the 3D points threw a woman's arm to 154.8 degrees from hanging for one picture, overhead to a kettlebell snatch,
    // where the picture read it at 42 and then 68, and the snatch counted her clean. A line that judges how far the rep went
    // ("count") reads the most it reached, for the member: a lockout held briefly is a lockout (a thruster's elbows done twice as
    // slowly, Kd's Barbell Thruster3, read 130.1 against 131 in the middle of three, and his rep was refused). The break before the
    // bottom counts towards the bottom's own middle: alone, one bad picture exactly there decided (round one, L1).
    const span = this.longestBreak(rep);
    const read = rule.role === "count" ? seen.map((r) => r.v) : seen.map((r) => median(all.filter((x) => x.t > r.t - span && x.t <= r.t).map((x) => x.v)) ?? r.v);
    const furthest = Math.max(...read);
    // Past its line it is decided whatever more pictures would show; within it, only a reading that did not break off.
    const settled = rule.atLeast !== undefined ? furthest >= rule.atLeast : furthest > (rule.atMost ?? Number.POSITIVE_INFINITY);
    return settled || !mustSee(rule) || !this.brokenFrom(rule, samples, from, rep) ? furthest : null;
  }

  /** How far a measure climbed from the rep's own bottom (`MovementRead` "climb", 54s-ii): its reading at the bottom, the
   *  middle of the frames nearest the deepest as "bottom" reads it, to the highest it reached after the deepest frame, on the
   *  way back up and in the moment after the rep. Nothing where the bottom went unread; for a rule the camera must see, where the
   *  readings after it broke off (`brokenFrom`), only a climb more pictures could not change decides: one already past an "at
   *  least" line, or past an "at most" line. */
  private climbOf(rule: MovementRule, samples: readonly Sample[], rep: Rep): number | null {
    let deepest: Sample | null = null;
    for (const s of samples) if (s.drop !== null && (deepest === null || s.drop > (deepest.drop ?? Number.NEGATIVE_INFINITY))) deepest = s;
    if (deepest === null || deepest.drop === null) return null;
    const line = deepest.drop * (1 - this.limits.bottomBand);
    const bottom = median(samples.flatMap((s) => {
      const v = s.reads[rule.name] ?? null;
      return s.drop !== null && s.drop >= line && v !== null ? [v] : [];
    }));
    const after = samples.flatMap((s) => {
      const v = s.reads[rule.name] ?? null;
      return s.t > deepest.t && v !== null ? [v] : [];
    });
    if (bottom === null || after.length === 0) return null;
    const climb = Math.max(...after) - bottom;
    const settled = rule.atLeast !== undefined ? climb >= rule.atLeast : climb > (rule.atMost ?? Number.POSITIVE_INFINITY);
    return settled || !mustSee(rule) || !this.brokenFrom(rule, samples, deepest.t, rep) ? climb : null;
  }

  /** How far a measure sank below its highest since the drive was last at its lowest, until the drive leaves the rep's bottom
   *  (`MovementRead` "sink", 54t-ii). The drive's lowest is found over the rule's moment before the rep (`before`, as `Rep.lead`
   *  keeps it) up to the rep's start; from there until the drive is last within the bottom's band, and once it is past half way
   *  to the deepest frame, the most any reading lay below the highest reading before it. A clean's knees straighten as the weight is pulled from its lowest, at the thighs or on the floor, and bend
   *  again into the catch before the weight reaches its highest, at the shoulders once the lifter stands; a high pull's
   *  straighten and stay straight. Never from before the drive's lowest: a high pull from the floor sinks its knees on the
   *  way down to the bar. Nothing where none was read; for a rule the camera must see, where the readings broke off before the
   *  bottom for longer than a break, only a sink already past an "at least" line, or past an "at most" line, decides. */
  private sinkOf(rule: MovementRule, samples: readonly Sample[], rep: Rep): number | null {
    let deepest: Sample | null = null;
    for (const s of samples) if (s.drop !== null && (deepest === null || s.drop > (deepest.drop ?? Number.NEGATIVE_INFINITY))) deepest = s;
    if (deepest === null || deepest.drop === null) return null;
    // Until the drive leaves its bottom (the band the readings "at the bottom" lie in), never its one deepest picture: a clean's
    // hands stay at the shoulders while the lifter drops under the weight and stands up, and from a phone on the floor, where
    // the picture gives their height only now and then, the highest one read came just before the catch (54t-ii, round one H1).
    const line = deepest.drop * (1 - this.limits.bottomBand);
    const until = samples.reduce((last, x) => (x.drop !== null && x.drop >= line ? x.t : last), deepest.t);
    const names = rule.read.kind === "sink" ? rule.read.measures : [];
    // The moment before the rep, on the picture, and the rep to its bottom: each frame's reading and drive, in order.
    const from = rule.before === undefined ? rep.start : Math.max(rep.leadFrom, rep.start - rule.before);
    const frames: { t: number; v: readonly (number | null)[]; drive: number | null }[] = [
      ...rep.lead.filter((x) => x.t >= from).map((x) => ({ t: x.t, v: names.map((n) => x.heights.get(n) ?? null), drive: x.drive })),
      ...samples.filter((s) => s.t <= until).map((s) => ({ t: s.t, v: s.each[rule.name] ?? [], drive: s.drop === null ? null : rep.standing.drive - s.drop })),
    ];
    // The drive's lowest just before this rep: from the rep's start back through its moment before, as long as the drive stays
    // within half its whole travel in these frames of the lowest found so far. Further back lies the rep before's way down: read
    // from its bottom, a touch-and-go high pull's knees bending on the way down to the bar read as a catch (Kd's Barbell Sumo
    // Deadlift High Pull7, her last pull done faster). Half the hands' own travel, never the movement's depth: the numbers are
    // set on a run whose depth is not the movement's (movementCheck.ts `measuringMovement`), and must read the catch as it does.
    const drives = frames.flatMap((f) => (f.drive === null ? [] : [f.drive]));
    const half = drives.length === 0 ? 0 : (Math.max(...drives) - Math.min(...drives)) / 2;
    let lowest: number | null = null;
    const first = frames.findIndex((f) => f.t >= rep.start);
    for (let k = (first < 0 ? frames.length : first + 1) - 1; k >= 0; k--) {
      const d = frames[k]?.drive ?? null;
      if (d === null) continue;
      const low = lowest === null ? null : (frames[lowest]?.drive ?? null);
      if (low !== null && d < low - half) break;
      if (low === null || d >= low) lowest = k;
    }
    if (lowest === null) {
      frames.forEach((f, k) => {
        if (f.drive !== null && (lowest === null || f.drive >= (frames[lowest]?.drive ?? Number.NEGATIVE_INFINITY))) lowest = k;
      });
    }
    // Each measure followed alone, from the drive's lowest: its highest so far, and, once the drive is past half its way from there
    // to the rep's deepest, the most it lay below that highest. As the bar passes the knees of a pull from the floor they bend a
    // little again (the scoop), and the far knee the model guesses side on comes and goes there, the weight still low; a catch is
    // made with it up. (Read only once the knees were straighter than where the pull began, as first built, a lifter who stands
    // straight-legged at the hang, and can straighten no further, had no catch: round one's floor check, 54t-ii.)
    const bottomDrive = rep.standing.drive - deepest.drop;
    const lowDrive = lowest === null ? null : (frames[lowest]?.drive ?? null);
    const halfWay = lowDrive === null ? Number.POSITIVE_INFINITY : (lowDrive + bottomDrive) / 2;
    let up = false;
    const highest = names.map(() => Number.NEGATIVE_INFINITY);
    let sank: number | null = null;
    const marks: number[] = [];
    for (const f of frames.slice(lowest ?? 0)) {
      let read = false;
      up = up || (f.t >= rep.start && f.drive !== null && f.drive <= halfWay);
      for (let i = 0; i < f.v.length; i++) {
        const v = f.v[i] ?? null;
        if (v === null) continue;
        read = true;
        highest[i] = Math.max(highest[i] ?? Number.NEGATIVE_INFINITY, v);
        const top = highest[i] ?? v;
        if (up) sank = Math.max(sank ?? 0, top - v);
      }
      if (read && f.t >= rep.start) marks.push(f.t);
    }
    if (sank === null) return null;
    const settled = rule.atLeast !== undefined ? sank >= rule.atLeast : sank > (rule.atMost ?? Number.POSITIVE_INFINITY);
    const within = samples.filter((s) => s.t <= until);
    return settled || !mustSee(rule) || !this.brokenOff(marks, within, rep) ? sank : null;
  }

  /** How long the body held a rule's position in one stretch, seconds, over the moment before the rep (`before`) and the rep until
   *  its deepest frame (`MovementRead` "held", 54t-iii), or, read over the rep (`at` "rep", 54q-i), until it came back: from the first picture of a stretch to its last, a break in it no longer
   *  than a break may be (`longestBreak`) bridged, whether the position went unread there or was left for a picture or two. 0 where
   *  it was read and never held; nothing where it was never read. For a rule the camera must see, where the readings broke off,
   *  only a stretch more pictures could not change decides: one already past an "at least" line, or past an "at most" line. */
  private heldOf(rule: MovementRule, rep: Rep): number | null {
    const deepest = rep.samples.reduce<Sample | null>((a, s) => (s.drop !== null && (a === null || s.drop > (a.drop ?? Number.NEGATIVE_INFINITY)) ? s : a), null);
    if (deepest === null) return null;
    const k = this.holding.indexOf(rule);
    const until = rule.at === "rep" ? (rep.back ?? rep.samples[rep.samples.length - 1]?.t ?? deepest.t) : deepest.t;
    const from = Math.max(rep.leadFrom, rep.start - (rule.before ?? 0));
    const seen = [
      ...rep.lead.flatMap((x) => (x.t < from ? [] : [{ t: x.t, v: x.inIt[k] ?? null }])),
      ...rep.samples.flatMap((s) => (s.t > until ? [] : [{ t: s.t, v: s.reads[rule.name] ?? null }])),
    ].flatMap((x) => (x.v === null ? [] : [{ t: x.t, v: x.v }]));
    if (seen.length === 0) return null;
    const span = this.longestBreak(rep);
    let longest = 0;
    let since: number | null = null;
    let last = 0;
    for (const x of seen) {
      if (x.v !== 1) continue;
      if (since === null || x.t - last > span) since = x.t;
      last = x.t;
      longest = Math.max(longest, last - since);
    }
    const held = longest / 1000;
    const settled = rule.atLeast !== undefined ? held >= rule.atLeast : held > (rule.atMost ?? Number.POSITIVE_INFINITY);
    if (settled || !mustSee(rule)) return held;
    const marks = [from, ...seen.map((x) => x.t), until];
    return marks.some((t, i) => i > 0 && t - (marks[i - 1] ?? t) > span) ? null : held;
  }

  /** Whether a rule's readings in these frames, from a time on, break off for longer than a break may be (`longestBreak`), or
   *  the newest of them goes unread. */
  private brokenFrom(rule: MovementRule, samples: readonly Sample[], from: number, rep: Rep): boolean {
    const last = samples[samples.length - 1];
    if (last === undefined || (last.reads[rule.name] ?? null) === null) return true;
    const marks = [from, ...samples.flatMap((s) => (s.t >= from && (s.reads[rule.name] ?? null) !== null ? [s.t] : []))];
    const longest = this.longestBreak(rep);
    return marks.slice(1).some((t, k) => t - (marks[k] ?? t) > longest);
  }

  /** A change over the moment before the rep (`MovementRule.before`), against where the person stood ready: picture by
   *  picture the middle of the readings over the last tenth of a second (`DIP_HELD`), the furthest of those. "unseen" when its readings break off there for longer than a break:
   *  a push press whose dip a passer-by hid was counted (54k-ii, the facing push press under "passer-by at the bottom",
   *  its knees hidden 5.67 to 5.87 s). Null for any other rule, or with no moment before (the person found still as the
   *  rep began). */
  private changeBefore(rule: MovementRule, rep: Rep, span: number): number | "unseen" | null {
    const read = this.leadReadings(rule, rep, span);
    if (read === "unseen") return "unseen";
    return read === null || read.length === 0 ? null : furthestHeld(read, span);
  }

  /** A change over the moment before the rep and the rep until a time, read as `changeBefore` reads the moment before and on
   *  through the rep's own pictures: until its deepest (`at` "before the bottom", 54s-i), a push press's dip, deepest before the
   *  arms rise or as they start to; or until it first goes as deep as its depth line (`at` "before the depth", 54s-ii), a push
   *  press's dip and never a split jerk's catch, which comes as the arms pass level, nor its press. Where its readings break off
   *  anywhere in it for longer than a break, the furthest seen decides only as far as it goes: a dip already seen past an "at
   *  least" line stands (a facing man's knees lost for a moment as the bar passed his face, after a dip of 50 degrees), and so
   *  does one seen past an "at most" line (54s-ii: a run of kettlebell thrusters, her hips seen 0.63 of a leg down where the push
   *  press's dip stays within 0.42, the rep's own readings breaking off as the bell rose past her face), and anything short of
   *  the line is unseen. */
  private changeUntil(rule: MovementRule, rep: Rep, span: number, until: number): number | null {
    const lead = this.leadReadings(rule, rep, span);
    const way = rep.samples.flatMap((s) => {
      const v = s.reads[rule.name] ?? null;
      return s.t <= until && v !== null ? [{ t: s.t, v }] : [];
    });
    const times = [rep.start, ...way.map((r) => r.t), until];
    const broken = lead === "unseen" || times.some((x, k) => k > 0 && x - (times[k - 1] ?? x) > span);
    const read = [...(lead === "unseen" ? this.leadSeen(rule, rep) : (lead ?? [])), ...way];
    const furthest = read.length === 0 ? null : furthestHeld(read, span);
    if (!broken) return furthest;
    const past = furthest !== null && ((rule.atLeast !== undefined && furthest >= rule.atLeast) || (rule.atMost !== undefined && furthest > rule.atMost));
    return past ? furthest : null;
  }

  /** The moment before a rep (`MovementRule.before`), against where the person stood ready, picture by picture from the last
   *  still moment (`lastStill`): "unseen" where the readings break off there for longer than a break; null for a rule that
   *  reads no moment before. */
  private leadReadings(rule: MovementRule, rep: Rep, span: number): { t: number; v: number }[] | "unseen" | null {
    const from = this.leadFromOf(rule, rep);
    if (from === null) return null;
    const read = this.leadSeen(rule, rep);
    const times = [from, ...read.map((r) => r.t), rep.start];
    if (times.some((x, k) => k > 0 && x - (times[k - 1] ?? x) > span)) return "unseen";
    return read;
  }

  /** What a fall is read from (54s-i): each measure's highest, where the person stood ready and over the rule's moment before
   *  the rep (from `leadFromOf`), so a joint bending is read from its straightest just before, never from a standing taken
   *  part way down: a woman's shallow push press dip kept her knees past standing tall's 160, and her standing was taken at
   *  its bottom (Barbell Push Press3, her knees 178 before the dip and 163 at its bottom, that standing reading 165). */
  private fallFrom(rule: MovementRule, rep: Rep): ReadonlyMap<string, number> {
    const known = this.fallRefs.get(rep)?.get(rule.name);
    if (known !== undefined) return known;
    const from = this.leadFromOf(rule, rep) ?? rep.start;
    const names = rule.read.kind === "fall" ? rule.read.measures : [];
    const ref = new Map(rep.standing.heights);
    for (const [n, v] of this.stillTops(rep, names, from)) ref.set(n, Math.max(ref.get(n) ?? v, v));
    // Never straighter than the joint read at all over the moment before (the re-check, L4): below standing ready's 160 no new
    // standing is taken, and knees held bent there for seconds read every press from the one taken before they bent. A standing
    // seconds old still counts reps done one after another without standing still between them (11 of the 29 counted on Kd's
    // push presses as filmed began on a standing over a second old), its knees read straight again in each moment before.
    for (const n of names) {
      const seen = rep.lead.flatMap((x) => {
        const v = x.t >= from ? x.heights.get(n) : undefined;
        return v === undefined ? [] : [v];
      });
      const r = ref.get(n);
      if (seen.length > 0 && r !== undefined) ref.set(n, Math.min(r, Math.max(...seen)));
    }
    const forRep = this.fallRefs.get(rep) ?? new Map<string, ReadonlyMap<string, number>>();
    forRep.set(rule.name, ref);
    this.fallRefs.set(rep, forRep);
    return ref;
  }

  /** Each measure's highest where it was held still over the moment before the rep, from `from` (each picture of it within
   *  `stillAngle` over `stillFor`), never a passing moment: a strict presser who stands with his knees soft snapped them straight
   *  for a third of a second as he re-racked the bar (Barbell Strict Shoulder Press1, 180 degrees, his rack 167), and a fall
   *  read from there was a dip. */
  private stillTops(rep: Rep, names: readonly string[], from: number): Map<string, number> {
    const L = this.limits;
    const frames = rep.lead.filter((x) => x.t >= from);
    const tops = new Map<string, number>();
    for (const head of frames) {
      if (rep.start - head.t < L.stillFor) break;
      const span = frames.filter((x) => x.t >= head.t && x.t <= head.t + L.stillFor);
      for (const n of names) {
        if (!span.every((x) => x.heights.has(n))) continue;
        const seen = span.map((x) => x.heights.get(n) ?? 0);
        if (Math.max(...seen) - Math.min(...seen) <= L.stillAngle) tops.set(n, Math.max(tops.get(n) ?? Number.NEGATIVE_INFINITY, ...seen));
      }
    }
    return tops;
  }

  /** Where a rule's moment before the rep begins (`lastStill`); null for a rule that reads none. */
  private leadFromOf(rule: MovementRule, rep: Rep): number | null {
    const before = rule.before;
    if (before === undefined || (rule.read.kind !== "change" && rule.read.kind !== "fall")) return null;
    return this.lastStill(rep, rule.read.measures, Math.max(rep.leadFrom, rep.start - before), rule.at === "before the bottom" || rule.at === "before the depth" ? (rule.atLeast ?? 0) : null);
  }

  /** The readings of a rule's moment before the rep that were seen, picture by picture, however they broke off. */
  private leadSeen(rule: MovementRule, rep: Rep): { t: number; v: number }[] {
    const from = this.leadFromOf(rule, rep);
    if (from === null || (rule.read.kind !== "change" && rule.read.kind !== "fall")) return [];
    const names = rule.read.measures;
    const fall = rule.read.kind === "fall";
    const ref = fall ? this.fallFrom(rule, rep) : rep.standing.heights;
    return rep.lead.flatMap((x) => {
      if (x.t < from) return [];
      const moved = names.flatMap((n) => {
        const now = x.heights.get(n);
        const then = ref.get(n);
        return now === undefined || then === undefined ? [] : [fall ? then - now : Math.abs(now - then)];
      });
      return moved.length === 0 ? [] : [{ t: x.t, v: Math.max(...moved) }];
    });
  }

  /**
   * Where a moment before a rep begins: `from`, or later, the start of the last still moment of these measures before the
   * rep (each read all through it within `stillAngle` over `stillFor`), so that what the legs did before the person last stood still is never
   * read (round one: a member who shuffled their feet, stood still 0.2 s and pressed had that proper press refused). A push
   * press's dip runs on until the arms rise, so the last still moment is the one before it, and the dip is read.
   */
  private lastStill(rep: Rep, names: readonly string[], from: number, bent: number | null = null): number {
    const L = this.limits;
    const frames = rep.lead.filter((x) => x.t >= from);
    // Each measure's straightest where it was held still in the moment before, or where the person stood ready (a rule read up
    // to the rep's bottom, `bent` its own line; no other rule asks it).
    const held = bent === null ? null : this.stillTops(rep, names, rep.leadFrom);
    const top = held === null ? null : new Map(names.map((n) => [n, Math.max(rep.standing.heights.get(n) ?? Number.NEGATIVE_INFINITY, held.get(n) ?? Number.NEGATIVE_INFINITY)]));
    let last = from;
    for (const head of frames) {
      if (rep.start - head.t < L.stillFor) break;
      const span = frames.filter((x) => x.t >= head.t && x.t <= head.t + L.stillFor);
      // The measures read in every picture of it (side on, the far knee is hidden), at least one, each still.
      const read = names.filter((n) => span.every((x) => x.heights.has(n)));
      const still =
        read.length > 0 &&
        read.every((n) => {
          const seen = span.map((x) => x.heights.get(n) ?? 0);
          return Math.max(...seen) - Math.min(...seen) <= L.stillAngle;
        });
      // Read up to the rep's bottom (a push press's dip, 54s-i), the person stands still only with the drive still too, at rest
      // where they stood ready, and the measures bent less than the rule's own line from their straightest: done twice as slowly,
      // a push press's knees straighten and hold 0.2 s while the arms are rising towards half way, and a woman's shallow dip held
      // its bottom 0.2 s, and each dip was forgotten as if the person had stood still since.
      const drives = span.map((x) => x.drive);
      const standing =
        bent === null ||
        top === null ||
        (drives.every((d) => d !== null && Math.abs(d - rep.standing.drive) <= this.stillBy) &&
          Math.max(...drives.map((d) => d ?? 0)) - Math.min(...drives.map((d) => d ?? 0)) <= this.stillBy &&
          read.every((n) => span.every((x) => (x.heights.get(n) ?? 0) > (top.get(n) ?? 0) - bent)));
      if (still && standing) last = head.t;
    }
    return last;
  }

  /** Where the feet stand once the person is back up (54w): the middle, over the rep's moment after, of how far every foot
   *  the camera reads moved (`Sample.seen`), never one picture. Feet that shift out on the way down are still out once the
   *  person stands, and from a phone on the floor that is where they show, a foot squashed on the picture by the shins
   *  folded over it until then (the floor man's half-turned set: as he comes back up, his near foot's heel and toes still
   *  parted 4.5 cm past the model's own play). Both feet where both are read: with both in view, one foot moving as the rep
   *  ends is a step or a turn towards the phone, and the rep was done (the floor man turned 0.4 s after his last squat, a
   *  foot 9 cm round); with one in view, the camera cannot tell a step from a shift, so that foot counts only as far as it
   *  had already moved as the person came back up (the furthest the rep read over the last break to `back`; the middle of
   *  it took in the foot still coming out from under the shin, and let a drawn 8 cm shift through): a member who walks
   *  to the phone as they stand from their last squat, side on with the far foot hidden, had that squat refused (round
   *  one: a 15 cm step begun 0 to 0.1 s after back on the floor man's side-on and half-turned floor sets). The middle, since
   *  from a phone low near the floor the pose model threw both feet of a man standing still after a squat about 10 cm apart
   *  on the picture for a fifth of a second (Kd's pvc overhead squat6, 5.8 to 6.0 s: his feet planted in each of five
   *  pictures drawn from 5.6 to 6.2 s), which, read picture by picture, refused that squat. A jump from the top is the
   *  feet's lift's to read. Null with no reading there. */
  private travelAfter(rule: MovementRule, rep: Rep): number | null {
    const back = rep.back;
    if (back === null) return null;
    const span = this.longestBreak(rep);
    const atBack = Math.max(0, ...rep.samples.flatMap((s) => {
      const v = s.reads[rule.name] ?? null;
      return s.t > back - span && s.t <= back && v !== null ? [v] : [];
    }));
    return median(rep.samples.flatMap((s) => {
      const v = s.seen[rule.name] ?? null;
      if (s.t <= back || v === null) return [];
      return [s.lone[rule.name] === true ? Math.min(v, atBack) : v];
    }));
  }

  /** Whether readings at these times break off anywhere from the rep's start to the last of the frames the rule reads
   *  (`samplesFor`) for longer than a break may be (`longestBreak`), pictures in it or none. */
  private brokenOff(times: readonly number[], samples: readonly Sample[], rep: Rep): boolean {
    const all = samples.map((s) => s.t);
    const longest = this.longestBreak(rep);
    const marks = [rep.start, ...times, all[all.length - 1] ?? rep.start];
    return marks.slice(1).some((t, k) => t - (marks[k] ?? t) > longest);
  }

  /**
   * A rep's verdict, from every rule's reading, in this order: what the camera saw decides first. A rule seen and
   * broken that says what kind of movement it was makes the rep another movement; a dip that never tried (some count
   * rule not `tried` of the way from standing to its number) is another movement too; both say nothing, whatever the
   * camera could not see (52b-i: a deadlift whose hips and knees moved 54 to 79 degrees apart, or a step-up's dip with the
   * knees straight, was told "the camera could not see the feet"). Only then does a rule the camera must see and could
   * not leave the rep undecided, with that rule's words for the screen; then a count rule not reached makes it short,
   * with its words ("Go lower to count."). Counting is the same in every order: a rep counts only when every rule was
   * seen and held.
   */
  private verdictOf(rep: Rep, readings: Readonly<Record<string, number | null>>, unseenRule: (r: MovementRule) => boolean): Pick<RepResult, "verdict" | "rule" | "reason"> {
    const failing = (role: MovementRule["role"]): MovementRule | undefined =>
      this.movement.rules.find((r) => {
        if (r.role !== role) return false;
        const v = readings[r.name] ?? null;
        // A rule whose unseen reading makes the rep another movement (`seen` "or another movement") breaks unseen.
        if (v === null) return r.seen === "or another movement";
        return (r.atLeast !== undefined && v < r.atLeast) || (r.atMost !== undefined && v > r.atMost);
      });
    const other = failing("match");
    if (other !== undefined) return { verdict: "other", rule: other.name, reason: null };
    // A count rule that must be seen or the rep is another movement (54p: behind the head both upper arms are up at once; a one-arm presser's
    // other arm, read low between two breaks, was asked nothing and his press was a halo).
    const hidden = this.movement.rules.find((r) => r.role === "count" && r.seen === "or another movement" && (readings[r.name] ?? null) === null);
    if (hidden !== undefined) return { verdict: "other", rule: hidden.name, reason: null };
    // "Short" is a word for the person ("Go lower to count"): only for a rep that plainly tried, every count rule at
    // least `tried` of the way from standing to its number. A shallower dip is another movement, with no word.
    const untried = this.movement.rules.find((r) => {
      if (r.role !== "count") return false;
      const v = readings[r.name] ?? null;
      const from = rep.standing.reads[r.name] ?? null;
      const bound = r.atLeast ?? r.atMost;
      // Told however little of it was done (`MovementRule.shortAlways`): somebody who came up from the floor and stepped over the bar.
      if (r.shortAlways === true) return false;
      // A rule with no finite number asks nothing, so no dip falls short of it (the measuring run of movement-check).
      if (v === null || from === null || bound === undefined || !Number.isFinite(bound) || bound === from) return false;
      // A start position already past the line asks nothing of how far the rep went, only where it ends (54m-i: a preacher
      // curl's forearm rests forward on the pad, Kd's EZ-bar preacher curler's at 78 degrees from hanging, past the curl's
      // "curled up" line before the curl begins, and his curl was read as never tried; 54s-i: a facing man's bar in the rack
      // read on his arm whose elbow the 3D points gave at 134 degrees, past "arms straight", and every push press was silent).
      if (r.atLeast !== undefined ? from >= bound : from <= bound) return false;
      return (v - from) / (bound - from) < this.limits.tried;
    });
    if (untried !== undefined) return { verdict: "other", rule: untried.name, reason: null };
    const unseen = this.movement.rules.find(unseenRule);
    if (unseen !== undefined) return { verdict: "unseen", rule: unseen.name, reason: unseen.unseen ?? null };
    const short = failing("count");
    if (short !== undefined) return { verdict: "short", rule: short.name, reason: short.short ?? null };
    return { verdict: "counted", rule: null, reason: null };
  }

  /** Every rule's reading over the rep; none for a rule asked only of another kind of rep (`MovementRule.only`). */
  private readingsOf(rep: Rep): Record<string, number | null> {
    const readings: Record<string, number | null> = {};
    for (const rule of this.movement.rules) {
      const when = rule.only === undefined ? null : this.statOf(conditionOf(rule, rule.only), rep);
      readings[rule.name] = rule.only !== undefined && (when === null || !within(when, rule.only)) ? null : this.statOf(rule, rep);
    }
    return readings;
  }

  /** When the rep was at its furthest and what its range was read from (`RepResult.bottom`, `RepDrive`). */
  private wentFrom(rep: Rep): Pick<RepResult, "bottom" | "drive"> {
    const read = this.formFrames(rep).flatMap((s) => (s.drop === null ? [] : [{ t: s.t, drop: s.drop }]));
    const at = read.reduce((a, s, k) => (s.drop > (read[a]?.drop ?? Number.NEGATIVE_INFINITY) ? k : a), 0);
    const deepest = read[at];
    const first = read[0];
    const longest = this.longestBreak(rep);
    const beside = [read[at - 1], read[at + 1]].flatMap((s) => (s === undefined || deepest === undefined ? [] : [Math.abs(s.t - deepest.t)]));
    const furthestSeen = first !== undefined && deepest !== undefined && first.drop < deepest.drop * (1 - this.limits.bottomBand) && beside.every((gap) => gap <= longest);
    return { bottom: deepest?.t ?? null, drive: { stood: rep.standing.drive, arm: null, place: this.turns, furthestSeen, cameBack: rep.back !== null, before: rep.wayBack, other: null } };
  }

  private judge(rep: Rep): RepResult {
    const readings = this.readingsOf(rep);
    const end = rep.back ?? rep.samples[rep.samples.length - 1]?.t ?? rep.start;
    const unseen = (r: MovementRule): boolean => r.seen === "always" && (readings[r.name] ?? null) === null;
    // Before a hop, a rep that never was the movement (`awaitsHop`) is another, with no word: a kettlebell snatcher with the burpee
    // chosen, bent over his bell, was told the camera had not seen him jump.
    const verdict =
      this.hop === null || this.awaitsHop(rep) ? this.verdictOf(rep, readings, unseen) : { verdict: "other" as const, rule: this.verdictOf(rep, readings, () => false).rule, reason: null };
    const base = { start: rep.start, end, readings, standing: rep.standing.reads, turn: this.turnAtBottom(rep), side: this.sideOf(rep), ...this.wentFrom(rep) };
    const refused = verdict.verdict === "other" ? this.refusedOf(rep, readings, unseen) : null;
    if (refused !== null) return { ...base, verdict: "refused", rule: refused.rule, reason: refused.words, form: [refused.check] };
    return { ...base, ...verdict, form: verdict.verdict === "counted" ? this.formOf(rep) : [] };
  }

  /** A rep's frames for the form judge: from its start to where it came back up, the moment after left out (a person may
   *  turn to the phone then). */
  private formFrames(rep: Rep): Sample[] {
    const back = rep.back;
    return back === null ? rep.samples : rep.samples.filter((s) => s.t <= back);
  }

  /** The form judge, inside a counted rep only (spec §12.2 stage 6): each checked mistake over the rep's frames. */
  private formOf(rep: Rep): FormCheck[] {
    const frames = this.formFrames(rep);
    const longest = this.longestBreak(rep);
    return this.mistakes.map((m, k) => this.judgeOne(m, k, frames, rep, longest));
  }

  /** One checked mistake in a rep: read at the top, from the rep's own top (`Rep.top`); otherwise against where the person
   *  stood ready (`Standing.form`), at the turn they stood at (`Standing.formTurn`). */
  private judgeOne(m: CheckedMistake, k: number, frames: readonly Sample[], rep: Rep, longest: number): FormCheck {
    if (m.at !== "top") return formOf(m, k, frames, rep.standing.form[k] ?? null, this.limits.bottomBand, longest, rep.standing.formTurn[k] ?? null);
    const top = rep.top[k] ?? null;
    return formOf(m, k, frames, top?.reading ?? null, this.limits.bottomBand, longest, top?.turn ?? null);
  }

  /** Each checked mistake read at the top, from the frames since the rep before came back up (`topReading`, within a quarter
   *  of the depth of the highest, `endShare`); those frames are then this rep's, and the next rep's top begins at its own way
   *  back up. A set's first rep reads only the frames within that quarter of where the person stood ready (`standing`, the
   *  drive's own reading): getting on the bench, the thighs on the pad before the trunk came down to their line read higher
   *  than the top the person settled at (54l-ii's second re-check, L5). */
  private topOf(standing: number): Rep["top"] {
    const band = this.limits.endShare * this.depth;
    const frames = this.topAfterRep ? this.topFrames : this.topFrames.filter((f) => f.drive !== null && Math.abs(f.drive - standing) <= band);
    const top = this.mistakes.map((m, k) => (m.at === "top" ? topReading(frames, k, band) : null));
    this.topFrames = [];
    this.topAfterRep = false;
    return top;
  }

  /**
   * A rep read as another movement by one rule alone, that a checked mistake names as refusing it once the mistake has
   * gone that far (`refused`: the squat's chest leaning past "chest up"): told the mistake's words, not counted, but only
   * in a set that has already counted a rep of the movement, when the rep is in every other way the movement (every other
   * rule seen and held, every count rule reached) and the
   * form judge, reading the picture the way the mistake is read (a lean side on only), finds it past that rule's own
   * line too. Advice is strict (§12.1): from the front, or with any other rule broken or unseen, it says nothing, as
   * another movement does. Null when it is not such a rep.
   */
  private refusedOf(rep: Rep, readings: Readonly<Record<string, number | null>>, unseen: (r: MovementRule) => boolean): { rule: string; words: string; check: FormCheck } | null {
    const broken = this.movement.rules.filter((r) => {
      const v = readings[r.name] ?? null;
      if (v === null) return r.seen === "or another movement";
      return (r.atLeast !== undefined && v < r.atLeast) || (r.atMost !== undefined && v > r.atMost);
    });
    // Only once the set has counted a rep of this movement: a dip before that may be another movement's (round one: under the
    // floor view a kettlebell swing's first dip, half turned, broke "chest up" alone), and every other movement counts 0.
    if (this.count === 0 && !this.countedBefore) return null;
    const rule = broken[0];
    if (rule === undefined || broken.length !== 1 || rule.role !== "match" || this.movement.rules.some(unseen)) return null;
    const k = this.mistakes.findIndex((m) => m.refused?.rule === rule.name);
    const mistake = this.mistakes[k];
    const refused = mistake?.refused;
    if (mistake === undefined || refused === undefined) return null;
    // The mistake read at the rule's own line: past it on the picture, or nothing is said.
    const atRule: CheckedMistake | null =
      rule.atMost !== undefined ? { ...mistake, atMost: rule.atMost } : rule.atLeast !== undefined ? { ...mistake, atLeast: rule.atLeast } : null;
    if (atRule === null) return null;
    const check = this.judgeOne(atRule, k, this.formFrames(rep), rep, this.longestBreak(rep));
    return check.status === "made" ? { rule: rule.name, words: refused.words, check } : null;
  }

  /**
   * The rep's side, for a movement counted one side at a time (`Movement.side`): over the rep's lower half, each frame
   * whose readings of the side's measure agree on which side is larger (on the picture and in 3D, or the one given) says
   * that side; the side most frames say is the rep's. Null with no such frame, or as many each way: the camera could not
   * tell, and never guesses.
   */
  private sideOf(rep: Rep): "left" | "right" | null {
    const how = this.movement.side;
    if (how === undefined) return null;
    const deepest = this.deepest(rep);
    let more = 0;
    let less = 0;
    for (const s of rep.samples) {
      if (s.drop === null || s.drop < deepest * LOWER_HALF || s.side === null) continue;
      const seen = [s.side.flat, s.side.world].filter((v): v is number => v !== null && v !== 0);
      if (seen.length === 0 || !(seen.every((v) => v > 0) || seen.every((v) => v < 0))) continue;
      if ((seen[0] ?? 0) > 0) more++;
      else less++;
    }
    if (more === less) return null;
    // Left less right above 0: the left side's own reading is the larger.
    const leftLarger = more > less;
    return leftLarger === (how.working === "more") ? "left" : "right";
  }

  /** The middle of the body's turn to the phone over the rep's bottom frames (`RepResult.turn`). */
  private turnAtBottom(rep: Rep): number | null {
    const deepest = this.deepest(rep);
    const turns = rep.samples.flatMap((s) => (s.drop !== null && s.drop >= deepest * (1 - this.limits.bottomBand) && s.turn !== null ? [s.turn] : []));
    return median(turns);
  }

  /** A rep whose drive was lost from view on its way: judged on what was seen of it, and otherwise undecided, by the
   *  drive's own rule (how far it went), whose words say so. Never counted: its way back up was not seen. */
  private judgeLost(rep: Rep, t: number): RepResult {
    const readings = this.readingsOf(rep);
    const drive = (r: MovementRule): boolean => r.read.kind === "drop" && r.role === "count";
    const verdict = this.verdictOf(rep, readings, drive);
    // Lost because the person turned to face the phone squarely (`FACING_HIDES_HEELS`), where the body is in view: no word
    // for the rep; once it is over, the camera screen tells them to turn a little (`MatchFrame.heelsHidden`; the re-check
    // of 54h's review, Low 1).
    const said = this.hiddenNow ? { ...verdict, reason: null } : verdict;
    return { start: rep.start, end: t, readings, standing: rep.standing.reads, ...said, form: [], turn: this.turnAtBottom(rep), side: null, ...this.wentFrom(rep) };
  }

  /** A rep longer than any rep of its kind is not one: no count and no word. */
  private judgeLong(rep: Rep, t: number): RepResult {
    const readings = this.readingsOf(rep);
    return { start: rep.start, end: t, verdict: "other", rule: null, reason: null, readings, standing: rep.standing.reads, form: [], turn: this.turnAtBottom(rep), side: null, ...this.wentFrom(rep) };
  }
}

/** How far along the camera judged a rep, for joining two that are one (`BothSides`): counted first, then a rep refused
 *  for its mistake, one short of the movement's line, one the camera could not see, and another movement last. */
const JUDGED: readonly Verdict[] = ["counted", "refused", "short", "unseen", "other"];

/** Of two reps that are one (the two sides of `BothSides`), the one judged furthest along; of two judged alike, the one
 *  whose drive went further (`depth`, the movement's rule on it): side on, the far arm, hidden behind the body, gives a few
 *  readings that wobble while the near arm curls, and that wobble is never the rep; then the one whose checked mistakes the
 *  camera saw more of. */
function furthest(a: RepResult, b: RepResult, depth: string): RepResult {
  const ka = JUDGED.indexOf(a.verdict);
  const kb = JUDGED.indexOf(b.verdict);
  if (ka !== kb) return ka < kb ? a : b;
  const da = a.readings[depth] ?? null;
  const db = b.readings[depth] ?? null;
  if (da !== db) return db === null || (da !== null && da > db) ? a : b;
  const seen = (r: RepResult): number => r.form.filter((f) => f.status !== "unseen").length;
  return seen(b) > seen(a) ? b : a;
}

/** Two arms' reps as one: the one judged furthest along (`furthest`), which also tells how far each arm's own rep before came back,
 *  and keeps the other arm's own rep (`RepDrive.other`). */
function joinedRep(a: RepResult, b: RepResult, depth: string): RepResult {
  const told = furthest(a, b, depth);
  return { ...told, drive: { ...told.drive, before: [...a.drive.before, ...b.drive.before], other: told === a ? b : a } };
}

/** Whether two reps of the two sides, this long and lying together this long, ms, are one (`MatchLimits.together`; `brief` and
 *  `inside` where the hidden arm may be `misread`). */
function areOne(overlap: number, a: number, b: number, l: MatchLimits, misread: boolean): boolean {
  const [shorter, longer] = [Math.min(a, b), Math.max(a, b)];
  return overlap >= l.together * shorter || (misread && shorter <= l.brief * longer && overlap >= l.inside * shorter);
}

/** How long two reps lie at the same time, each from where its drive passed half its depth to where it came back, ms. */
const overlapOf = (a: RepResult, b: RepResult): number => Math.min(a.end, b.end) - Math.max(a.start, b.start);

/**
 * A movement driven by each side (`Movement.drive.sides` "each", 54m-i, the curl): a matcher for each side, every measure of
 * both sides read on that side alone, and their reps joined. A rep of either side is a rep; a rep of each side at the same
 * time (`together`: for most of the shorter, `areOne`) is one, judged as the side judged furthest along
 * (`furthest`): two arms curling together count once, two taking turns count twice, and one arm the camera reads short is
 * never told so while the other counted. A side's rep judged while the other side is in a rep that could still be one with
 * it (`joinable`) is held until that rep is judged or can no longer be, so both are joined before either is told. Every
 * other frame is the two sides' together: in a rep while either is, seen while either is read, ready while either is.
 */
class BothSides {
  private readonly matchers: readonly [MovementMatcher, MovementMatcher];
  /** Reps judged on one side and held while the other side is in a rep begun before they came back. */
  private held: { readonly rep: RepResult; readonly side: 0 | 1 }[] = [];
  /** Reps joined, waiting to be told one a frame. */
  private told: RepResult[] = [];
  private count = 0;
  private lastT: number | null = null;
  /** The movement's rule on how far the drive goes (`furthest`). */
  private readonly depth: string;
  /** When two reps are one (`areOne`). */
  private readonly limits: MatchLimits;
  private readonly misread: boolean;
  /** The set has ended (`finish`): each side's last frame, while what is left is given a rep a call. */
  private ended: readonly [MatchFrame, MatchFrame] | null = null;

  constructor(movement: Movement, limits: MatchLimits, exercise: ExerciseCamera | null, countedBefore: boolean) {
    this.limits = limits;
    this.misread = movement.drive.hiddenArm === "may be misread";
    this.depth = movement.rules.find((r) => r.read.kind === "drop" && r.role === "count")?.name ?? "";
    this.matchers = [
      new MovementMatcher(movementOnSide(movement, "left"), limits, exerciseOnSide(exercise, "left"), countedBefore),
      new MovementMatcher(movementOnSide(movement, "right"), limits, exerciseOnSide(exercise, "right"), countedBefore),
    ];
  }

  /** The place the person is read from now: whichever arm has seen them turn the more often. */
  get place(): number {
    return Math.max(this.matchers[0].place, this.matchers[1].place);
  }

  next(body: SteadyBody, measured: MeasuredBody): MatchFrame {
    const t = measured.t;
    // As each side does (`MovementMatcher.next`): a new person, or a clock that went back, is a new stream.
    if (measured.fresh || (this.lastT !== null && t < this.lastT)) {
      this.held = [];
      this.told = [];
      this.count = 0;
    }
    this.ended = null;
    this.lastT = t;
    const frames = [this.matchers[0].next(body, measured), this.matchers[1].next(body, measured)] as const;
    this.take(frames[0].rep, frames[1].rep, t);
    this.release(t);
    return this.joined(t, frames, this.give());
  }

  /** The set has ended: each side's last rep, joined with what is held, and everything left given a rep a call, each
   *  counted as it is given, until none is left (null): two reps may be left, of two sides at two times. */
  finish(): MatchFrame | null {
    const last = this.lastT;
    if (last === null) return null;
    if (this.ended === null) {
      const ends = [this.matchers[0].finish(), this.matchers[1].finish()] as const;
      this.take(ends[0]?.rep ?? null, ends[1]?.rep ?? null, last);
      this.told.push(...this.held.map((h) => h.rep));
      this.held = [];
      this.ended = [ends[0] ?? this.quiet(last), ends[1] ?? this.quiet(last)];
    }
    const rep = this.give();
    return rep === null ? null : { ...this.joined(last, this.ended, rep), seen: false };
  }

  /** Whether two judged reps of the two sides are one. */
  private together(a: RepResult, b: RepResult): boolean {
    return areOne(overlapOf(a, b), a.end - a.start, b.end - b.start, this.limits, this.misread);
  }

  /** Each side's rep judged this frame: joined with the rep of the other side it shares the longest time with (`pairOf`), then with
   *  the other side's rep judged in this frame, held while the other side is in a rep that could still be one with it, or else told. */
  private take(left: RepResult | null, right: RepResult | null, t: number): void {
    const judged = [
      { rep: left, side: 0 as const, arm: "left" as const },
      { rep: right, side: 1 as const, arm: "right" as const },
    ].flatMap(({ rep, side, arm }) => (rep === null ? [] : [{ rep: { ...rep, drive: { ...rep.drive, arm, before: rep.drive.before.map((b) => ({ ...b, arm })) } }, side }]));
    const rest = judged.filter(({ rep, side }) => {
      const held = this.pairOf(rep, side, t, judged.find((j) => j.side !== side)?.rep ?? null);
      if (held === null) return true;
      this.held.splice(this.held.indexOf(held), 1);
      this.told.push(joinedRep(held.rep, rep, this.depth));
      return false;
    });
    const [a, b] = rest;
    if (a !== undefined && b !== undefined && this.together(a.rep, b.rep)) {
      this.told.push(joinedRep(a.rep, b.rep, this.depth));
      return;
    }
    for (const r of rest) {
      if (this.joinable(r.rep, r.side, t)) this.held.push(r);
      else this.told.push(r.rep);
    }
  }

  /** The held rep of the other side this one is one with: of those it lies together with, the one it shares the longest time with, never the
   *  first; none while the other side has another it shares longer with, judged in this same frame (`beside`) or still in progress.
   *  54t-iii, round one, H1: one arm's reading went out and back for a picture as the lift began, the other arm's rep was joined with
   *  that stray, and its own arm's rep then counted alone: one snatch was two (Barbell Squat Snatch1, the phone 18 degrees further round). */
  private pairOf(rep: RepResult, side: 0 | 1, t: number, beside: RepResult | null): (typeof this.held)[number] | null {
    const best = this.held
      .filter((h) => h.side !== side && this.together(h.rep, rep))
      .reduce<(typeof this.held)[number] | null>((a, h) => (a === null || overlapOf(h.rep, rep) > overlapOf(a.rep, rep) ? h : a), null);
    if (best === null) return null;
    const shared = overlapOf(best.rep, rep);
    if (beside !== null && this.together(beside, rep) && overlapOf(beside, rep) > shared) return null;
    const other = this.matchers[side === 0 ? 1 : 0];
    if (other.repStart === null || !this.joinable(rep, side, t)) return best;
    return Math.min(rep.end, other.repBack ?? t) - Math.max(rep.start, other.repStart) > shared ? null : best;
  }

  /** Tells each held rep that can no longer be one with the other side's rep in progress. */
  private release(t: number): void {
    const free = this.held.filter((h) => !this.joinable(h.rep, h.side, t));
    this.held = this.held.filter((h) => !free.includes(h));
    this.told.push(...free.map((h) => h.rep));
  }

  /** Whether a side's judged rep could still be one with the other side's rep in progress at `t`: that rep began before this
   *  one came back, and, still out, has not yet lasted so long that they are two (`areOne`; still out, it lasts past this one's end,
   *  so their time together is already known and only its length grows, until this one may be the brief one). One back and waiting
   *  to be judged is waited for. */
  private joinable(rep: RepResult, side: 0 | 1, t: number): boolean {
    const other = this.matchers[side === 0 ? 1 : 0];
    const start = other.repStart;
    if (start === null || start > rep.end) return false;
    if (other.repBack !== null) return true;
    const overlap = rep.end - Math.max(rep.start, start);
    const length = rep.end - rep.start;
    return areOne(overlap, length, t - start, this.limits, this.misread) || (this.misread && overlap >= this.limits.inside * length);
  }

  /** The next joined rep to tell, counted as it is told. */
  private give(): RepResult | null {
    const rep = this.told.shift() ?? null;
    if (rep?.verdict === "counted") this.counted();
    return rep;
  }

  private counted(): void {
    this.count++;
    for (const m of this.matchers) m.markCounted();
  }

  /** A side's frame where its matcher gave none at the set's end. */
  private quiet(t: number): MatchFrame {
    return { t, state: "waiting", count: 0, progress: null, rep: null, seen: false, turned: null, poised: false, sideOn: false, heelsHidden: false, unjudged: false, early: false };
  }

  private joined(t: number, frames: readonly [MatchFrame, MatchFrame], rep: RepResult | null): MatchFrame {
    const [a, b] = frames;
    const state: MatchState = a.state === "rep" || b.state === "rep" ? "rep" : a.state === "ready" || b.state === "ready" ? "ready" : "waiting";
    const most = (x: number | null, y: number | null): number | null => (x === null ? y : y === null ? x : Math.max(x, y));
    return {
      t,
      state,
      count: this.count,
      progress: most(a.progress, b.progress),
      rep,
      seen: a.seen || b.seen,
      turned: most(a.turned, b.turned),
      poised: a.poised || b.poised,
      sideOn: a.sideOn || b.sideOn,
      heelsHidden: a.heelsHidden || b.heelsHidden,
      unjudged: a.unjudged || b.unjudged,
      // One arm read standing counts: nothing is asked of a person the camera has.
      early: state === "waiting" && (a.early || b.early),
    };
  }
}
