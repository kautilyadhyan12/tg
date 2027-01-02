// The videos a movement is proven on (spec Part 2 §12.5; ROADMAP 52a). Kd gave them on 2026-11-19 (his folder
// `D:\exercise video collection`); the videos never go to git, only their body points (test/movement-points), measured
// as the phone measures (scripts/keptVideos.ts `KEPT_MODEL`).
//
// For each: which movement it shows (null: none the engine has, which must count 0 and say nothing under every one; a
// video of one movement must count 0 and say nothing under every other); who is in it, so all
// of one person's videos are left out together when the numbers are tried on a body they were not set from; where the
// phone stood; the reps a person counts by eye (a rep is from standing, down, and back to standing: a video that
// starts low or ends half way does not count that one); and whether it may set the movement's numbers. A video sets
// numbers only when its pictures were drawn (16 frames spread over it) and the person was seen exercising, followed by
// the model, in each, and that look names the very file by its check number: asked for one person, the model gives one
// body whoever it is (51c). bodyCheck.ts `videoOf` adds what the file itself must show.

import type { FaultKind } from "./videoCheck.js";

export type View = "side" | "front" | "between";

/** A video check's finding looked at by eye (`checked`): its kinds of fault, and why the video stands. */
export interface Checked {
  readonly kinds: readonly FaultKind[];
  readonly why: string;
}

export interface MovementVideo {
  /** The body-points file, under packages/movement/test, without its ending. */
  readonly file: string;
  /** One set of a video that holds several (52a-ii-b-i): from and to, seconds of the video's own clock, its first frame
   *  at 0. A person who turns to face the phone another way between squats starts a new set here, so each way of facing
   *  is played as a set of its own, the engine started afresh for it as a live set is; a turn in the middle of a set
   *  played whole is 52d's, and the whole still counts where one was cut (usual_v04, 3 of 3: movementFloor.test.ts). */
  readonly cut?: readonly [number, number];
  /** Filmed with the phone standing on the floor (52a-ii-b-ii-a): the floor's replay is not tried on it. */
  readonly floor?: boolean;
  /** The movement it shows (a file in movements/); null for one the engine does not have. Under every other movement it
   *  must count 0 and say nothing. */
  readonly movement: string | null;
  /** For a movement counted one side at a time, each rep's side by eye, in order (the person's own left and right, as the
   *  pictures show them): every counted rep must be given the side the eye gave it. */
  readonly sides?: readonly ("left" | "right")[];
  /** The known cases under another movement than the squat, by its name: `open`, `told`, `leftOutOpen`, `replayOpen` and
   *  `phoneOpen` below are about the squat (`forMovement`). */
  readonly under?: Readonly<Record<string, KnownCases>>;
  /** One name for one person. */
  readonly person: string;
  readonly view: View;
  /** Reps counted by eye; null where a person could not be sure, or the camera itself moves (a phone stands still, so a
   *  moving camera makes still feet look as if they moved): the video is then reported, never judged. */
  readonly reps: number | null;
  /** For a hold (52c-ii), when the pictures show it held, seconds of the video's own clock: from the first picture held to
   *  the last, each hold a pair. Its clock must give that time, and every other video none. */
  readonly held?: readonly (readonly [number, number])[];
  /** It may set the movement's numbers: its pictures were looked at, and `sha256` names that very file. */
  readonly sets: boolean;
  readonly sha256?: string;
  /** What the pictures showed, in a line. */
  readonly seen: string;
  /** What the video check (videoCheck.ts, ROADMAP 54j) finds in the part played of a video that sets numbers, looked at
   *  by eye: the kinds of fault found there, and why it stands or the job that settles it. A fault of a kind not listed
   *  fails the check's test, and so does a kind listed that the check no longer finds. */
  readonly checked?: Checked;
  /** The mistakes, by their camera files' ids, this video shows on every rep as filmed (54l-ii: Kd's wrong-form hip
   *  extension, filmed to show it): its reps set no line for them and it is never a good-form video for them; the judge
   *  must mark them, and no other, and the coach say their words (formCheck.ts `shownRows`). Its reps still count. */
  readonly shows?: readonly string[];
  /** As `shows`, where the reps are this exercise's own good form and the mistake only of another exercise of the same movement (54q-i: a
   *  knee raise, done with a straight-leg raise chosen, is that raise with its knees bent). Its reps set no line for the mistake, the judge
   *  must mark them where it sees them, and they are proper reps everywhere else, the form score's among them. */
  readonly showsForAnother?: readonly string[];
  /** A known wrong count, kept in the table in plain sight until the job named here fixes it. */
  readonly open?: string;
  /** Another movement whose dips the squat's own words reach, counted 0: why, in plain sight. Every other movement says
   *  nothing. */
  readonly told?: string;
  /** A known wrong count with this video's person left out of the numbers (`count`), the video right with every person's
   *  numbers: kept in plain sight until the job named in `why` fixes it. `replays`: the replays under which the count with
   *  the person left out is that same one (`holds` lets it through there only). */
  readonly leftOutOpen?: LeftOutOpen;
  /** A known wrong count under some replays only (replays.ts), the video right as filmed: kept in plain sight until the
   *  job named in `why` fixes it. */
  readonly replayOpen?: { readonly replays: readonly string[]; readonly why: string };
  /** A known difference between the phone's run and the laptop's (phoneCounts.ts), kept in plain sight until the job
   *  named in `why` closes it: `differences` are the judge's words for it, exactly; any other difference is a fault. */
  readonly phoneOpen?: { readonly why: string; readonly differences: readonly string[] };
}

/** A known wrong count with a video's person left out of the numbers (`count`), the video right with every person's
 *  numbers. `replays`: the replays under which the count with the person left out is that same one. `fewer`: with the
 *  person left out the video counts fewer than by eye, never more, as filmed and under every replay (the numbers then come
 *  from people who do not move as this one does, and their reps read as another movement). */
export interface LeftOutOpen {
  readonly count: number;
  readonly why: string;
  readonly replays?: readonly string[];
  readonly fewer?: boolean;
}

/** The known cases of a video under one movement (`MovementVideo.under`). */
export interface KnownCases {
  readonly open?: string;
  /** This movement's own words said to a dip of this other movement's video under a replay, never a count: why, in plain
   *  sight (54h: a man rising onto his toes as he turns round, under the calf raise). */
  readonly told?: string;
  readonly leftOutOpen?: LeftOutOpen;
  readonly replayOpen?: { readonly replays: readonly string[]; readonly why: string };
  readonly phoneOpen?: { readonly why: string; readonly differences: readonly string[] };
}

const other = (file: string, person: string, view: View, seen: string): MovementVideo => ({ file, movement: null, person, view, reps: 0, sets: false, seen });

/** The entry as a movement reads it: the known cases about the squat only under the squat; under another movement its own
 *  (`under`). */
export function forMovement(entry: MovementVideo, movement: string): MovementVideo {
  if (movement === "squat") return entry;
  const read: { -readonly [K in keyof MovementVideo]: MovementVideo[K] } = { ...entry };
  delete read.open;
  delete read.told;
  delete read.leftOutOpen;
  delete read.replayOpen;
  delete read.phoneOpen;
  delete read.under;
  return { ...read, ...(entry.under?.[movement] ?? {}) };
}

/** Whether the video shows another movement than this one: it must count 0 and say nothing under it. */
export const isOther = (entry: MovementVideo, movement: string): boolean => entry.movement !== movement;

/** Whether a frame at `t` ms, in a video whose first frame is at `t0` ms, is in a set's `cut` (seconds from that first
 *  frame): the one rule for a set's frames, for the proof (`framesOf`) and the video check (`judgePart`) alike. */
export const inCut = (cut: readonly [number, number], t0: number, t: number): boolean => t - t0 >= cut[0] * 1000 && t - t0 <= cut[1] * 1000;

/** The frames of one set of a video (`cut`), or the whole video. */
export function framesOf<F extends { readonly t: number }>(entry: MovementVideo, frames: readonly F[]): readonly F[] {
  const cut = entry.cut;
  const t0 = frames[0]?.t;
  if (cut === undefined || t0 === undefined) return frames;
  return frames.filter((f) => inCut(cut, t0, f.t));
}

/** The name a set goes by in the tables: the file's label, and for a set its time in the video. */
export function labelOf(entry: MovementVideo, label: string): string {
  return entry.cut === undefined ? label : `${label} ${String(entry.cut[0])}-${String(entry.cut[1])} s`;
}

/** A man's own videos, filmed on 2026-11-20 with his phone on the floor and on a raised stand (52a-ii-b): one person,
 *  both rooms left out together. Kept as body points only, under labels that name nobody. */
export const FLOOR_PERSON = "man, his own phone, on the floor and raised";

/** Under the squat, a thruster's squat counts as a squat (54s-ii, Kd's ruling): written on each thruster video. */
const SQUAT_COUNTS_A_THRUSTER =
  "54s-ii, Kd's ruling: under the squat a thruster's squat counts as a squat, never more than its reps (20 of the 26 as filmed). Without " +
  "the bar the camera cannot tell a thruster from a squat whose arms rise overhead as the person stands (Kd's own, usual_v11 30 to 39 s): " +
  "the arm's climb from the bottom, the elbows' straightening, both together and the elbows' bend at the bottom all overlap, and a proper " +
  "squat refused is the counter's fault.";
/** Under the push press (54t-ii), a clean and jerk's jerk: after the clean the lifter stands still with the bar in the rack, dips,
 *  drives and splits under it overhead, a split jerk in every way the push press reads, and its jerks are twins of the push press
 *  (54s-i). Written on each clean and jerk video, never mended: what came before the rack, the clean, is not the jerk's own. */
const PUSH_PRESS_COUNTS_A_JERK =
  "54t-ii: the jerk of a clean and jerk is a split jerk, the push press's twin (54s-i): after the clean the lifter stands still with the " +
  "bar on the shoulders, dips, drives and splits under it overhead, and the push press counts that jerk, once. The clean before it is not " +
  "the jerk's own movement, and a member doing clean and jerks under the push press has done a jerk each time.";
/** Under the squat and the squat jack (54t-ii), a clean's catch: the bar caught on the shoulders in a quick quarter squat, the hips
 *  sinking 0.2 to 0.3 of a leg with the knees at 102 to 115 degrees, or in a clean and jerk a full front squat, at the squat's own lines.
 *  Written on each video. Kd ruled 2026-12-22 that it counts as a squat, as a thruster's squat does (54s-ii). */
const SQUAT_COUNTS_A_CATCH = (what: string): string =>
  `54t-ii: ${what}. Without the bar the camera cannot tell a clean's catch, the bar caught on the shoulders in a quarter or a full front squat ` +
  "and stood up from, from a front squat: the hands rise to the shoulders before it as Kd's own squats raise the arms (their " +
  "hands move up to 1.10 of a leg before the bottom). Kd ruled 2026-12-22 that it counts as a squat, as a thruster's does (54s-ii).";
/** Under the squat (54t-iii), a snatch's catch and a snatch balance's squat: the bar overhead in a quarter squat (a power snatch) or a full
 *  overhead squat, stood up from. Written on each video, as a clean's catch is (`SQUAT_COUNTS_A_CATCH`). */
const SQUAT_COUNTS_A_SNATCH = (what: string): string =>
  `54t-iii: ${what}. It is an overhead squat, the squat's own twin (54k-i), or a power snatch's quarter squat with the bar overhead: Kd ruled ` +
  "2026-12-22 that a clean's catch counts as a squat, and said go on 2026-12-27 to a plan that said a snatch's does.";
/** Under the snatch (54t-iii), a squat snatch, with a bar or one dumbbell: the same lift caught lower. Written on each video, never mended: a
 *  member doing power snatches who drops lower than they had to has still snatched the bar. */
const SNATCH_COUNTS_A_SQUAT_SNATCH = (what: string): string =>
  `54t-iii: under the snatch ${what}. A squat snatch is the same lift caught lower: the bar goes from the floor or the thighs to straight arms ` +
  "overhead in one lift, and a proper rep is never refused for going lower than it had to.";
/** Under the push press (54t-iii), a snatch balance: a dip and drive that sends the bar from the shoulders to straight arms overhead, as a
 *  jerk does (its twins, 54s-i), caught in a full squat. A line on how far the hips drop would refuse a deep split jerk: Kd's drop 0.31 to
 *  0.48 of a leg under the bar, his snatch balances 0.51 to 0.66 (measured 2026-12-27). */
const PUSH_PRESS_COUNTS_A_BALANCE = (reps: string): string =>
  `54t-iii: under the push press ${reps}. A snatch balance dips, drives the bar from the shoulders to straight arms overhead and drops under it, ` +
  "as a jerk does; only its deep squat parts them, and Kd's split jerks drop up to 0.48 of a leg against its 0.51, so a line there would refuse proper jerks.";
/** Under a movement whose rep ends within 15 s (`MatchLimits.longest`), a clean and jerk played slowly (54t-ii): as filmed its one
 *  rep under that movement, the whole lift, is another movement, and played 1.5 or 2 times as slowly it lasts 19.7 to 26.2 s, past the
 *  15 s, so that rep is ended there and what follows is read afresh. Nobody does a clean and jerk so slowly. */
const SLOW_CLEAN_AND_JERK = (what: string): string =>
  `54t-ii: played 1.5 or 2 times as slowly, her clean and jerk lasts 19.7 to 26.2 s, past the 15 s ${what}. A clean and jerk is done in 8 to 13 s ` +
  "(Kd's three), and the clean and jerk's own file gives it 30.";
/** Under the kettlebell snatch (54t-i), a body lost in the middle of a rep the snatch had begun: its standing reads the knees and the
 *  hips only where the camera sees them (the bearded man's feet are below the picture), so it begins a rep where the swing does not,
 *  and the camera says what it says to any rep it loses. Written on each video, never a count. */
const SNATCH_LOSES = (what: string): string =>
  `54t-i: ${what}, and the kettlebell snatch, whose drive is the trunk's lean and whose standing reads the knees and hips only where ` +
  'seen, has begun a rep: the body lost before it is back up, it is told "Keep your whole body in view.", as any rep the camera loses is, and counted 0.';
/** Under two movements of the arms (54r), what a man does with his hands before his first leg press. Written on his video, never cut away. */
const HANDS_AS_HE_SETS_UP = (movement: string): string =>
  `54r: before his first leg press (0 to 5 s) he lifts a hand off the handle to his belt and puts it back, and that one bend of the arm, the other joints still, counts once under ${movement}. ` +
  "The camera cannot see that the hand is empty; his five leg presses count nothing there.";
/** Under the reverse crunch (54q-i), legs lifted with the hips left on the bench: never counted, and told what to do. */
const NO_CURL =
  "54q-i, Kd's go to the plan: the legs go up and the hips stay on the bench, the trunk tipping 4 to 6 degrees where a curl tips it 30 to 43: counted 0 and told " +
  "\"Curl your hips off the bench to count.\" His own wrong-form video shows it, and the camera cannot tell the other from it.";
const floorOther = (label: string, phone: "floor" | "raised", view: View, seen: string): MovementVideo => ({ ...other(`movement-points/${label}`, FLOOR_PERSON, view, seen), ...(phone === "floor" ? { floor: true } : {}) });

export const MOVEMENT_VIDEOS: readonly MovementVideo[] = [
  // ── The squat: the eight people its numbers are set from ───────────────────────────────────────────────
  {
    file: "body-points/squat_reference",
    movement: "squat",
    person: "woman, light gym, arms forward",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "64ba24b76a8d665aa8b80d773bee3c8403921bba66bfcb7f2e46a41af500f67c",
    seen: "2026-11-18 (51c), 16 frames: she is the only person, side on, the whole body in each. Kd's folder holds the same clip again as squat normal/squat1.mp4, left out: one person once.",
  },
  {
    file: "movement-points/squat_normal_2",
    movement: "squat",
    person: "man, green mat, arms crossed",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "ce5f49dcbfcb877c92c2085088e2aeeca567c34a36430a8807d149328a629813",
    seen: "2026-11-19, 16 frames: the one man side on in each. Cut at 4.55 s: at 4.95 s the clip cuts from him half way down to him standing, hands on hips.",
  },
  {
    file: "movement-points/prisoner_squat_1",
    movement: "squat",
    person: "woman, living room, hands behind the head",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "c28b8a45ebb99f1acc4caedadaed84614237be010856efb7378caf257b67d9de",
    seen: "2026-11-19, 16 frames: the one woman facing the phone in each; a play button over her in the first second.",
    checked: {
      kinds: ["take"],
      why:
        "54j, 2026-12-03: at 8.43 s the video starts again from its first picture. Her three squats are all before it; the 1.1 s after it is " +
        "her standing and lifting her hands, no squat.",
    },
  },
  {
    file: "movement-points/prisoner_squat_2",
    movement: "squat",
    person: "man, red top, gym",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "e14dc998fa5bbebb6db97a3c1971be8fa7cffab8131f4cfe3f8f8864925481d8",
    seen: "2026-11-19, 16 frames: the one man, a little turned, in each; at the end he talks to the camera, arms down.",
  },
  {
    file: "movement-points/prisoner_squat_3",
    movement: "squat",
    person: "woman, turf, barefoot",
    view: "between",
    reps: 5,
    sets: true,
    sha256: "8806f6f9ce1cad1aaed328bee64899efdc354d61fd0dc01f9f0d06333c46c77a",
    seen: "2026-11-19, 16 frames and the last 1.6 s: the one woman, turned half way, in each; the fifth rep ends standing as the video ends.",
    checked: {
      kinds: ["camera"],
      why:
        "54j, 2026-12-03: filmed by a hand that drifts 14 cm over the 8.3 s, under 2 cm a second, never turning 2 degrees. Told Kd that day: " +
        "he kept it setting numbers.",
    },
  },
  {
    file: "movement-points/prisoner_squat_4",
    movement: "squat",
    person: "woman, teal sign, studio",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "f092fb73104f2b4e6dcc3dfb2e82238a2f35b6513f507ca0cc24f1e2ff9e891e",
    seen: "2026-11-19, 16 frames: the one woman, turned most of the way, in each. The video starts with her low, rising: not a rep.",
  },
  {
    file: "movement-points/sumo_squat_2a",
    movement: "squat",
    person: "woman, white studio, wide feet",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "94452c33a124f7ea9ff1593b6ddd1e868374312f2c2dfdc67db28d23e4ca1118",
    seen: "2026-11-19, 16 frames: the one woman in each, a title over her in the first frame and text above her. The first 12.1 s of sumo squat2.mp4, before it cuts to a man.",
    checked: {
      kinds: ["fade"],
      why: "54j, 2026-12-03: the title over her fades off by 0.5 s, as she stands; her first squat begins at about 0.7 s.",
    },
  },
  {
    file: "movement-points/sumo_squat_2b",
    movement: "squat",
    person: "man, white studio, wide feet",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "ead49a9f9c0baa64dabcd1b17cd85bafcbcbd064b176cb12914b3b2aa28bfd9a",
    seen: "2026-11-19, 16 frames and the last 1.6 s: the one man in each; sumo squat2.mp4 from 12.4 s, after the cut; his third rep ends standing as it ends.",
  },
  // ── A phone on the floor (52a-ii-b-i): a man's own squats, each way he faced a set of its own, counted by eye from
  //    pictures at 2 to 2.5 a second (exercise folder 1's reviews/floor-phone). Good-form squats: every one counts. ───
  { file: "movement-points/floor_phone_test", cut: [0, 12], floor: true, movement: "squat", person: FLOOR_PERSON, view: "side", reps: 3, sets: false,
    seen: "2026-11-20 (52a-ii-b-i), 16 frames of the set drawn with the model's points: the one man, followed in each. The phone on a shiny floor, upright; sandals. From the first picture, at the phone with his hands on the floor, as he walks back from it, then three squats side on. Judged, never setting a number: the model finds nobody in some of its first frames.",
    replayOpen: {
      replays: ["8 a second", "uneven", "shaky", "chip's gap", "faster"],
      why:
        "53, where a phone on the floor is tried in front of a live person: side on, on the shiny floor, the model slides his near foot's heel and toes about on " +
        "the picture and, after he stands up from each squat, settles them 4 to 5 cm higher, so his proper squats read the feet 3 to 4 cm off the floor as " +
        "filmed (the rule is 4 cm, held there by the jumps it must refuse); a centimetre of shake, the chip's gap, pictures skipped or the same reps done " +
        "faster put a rep over it, or leave its feet unseen. Measured in 52a-ii-b-ii-b-ii: read from the foot points alone, every way that keeps these " +
        "squats lets 8 cm jumps through on this set (taken against where the feet settle, 114 of 810; against where they were just before and after, 158), " +
        "and the hips' own rise and fall, which would tell them apart, also lets a split squat's step through.",
    } },
  { file: "movement-points/floor_phone_test", cut: [13.9, 21.1], floor: true, movement: "squat", person: FLOOR_PERSON, view: "between", reps: 3, sets: true, sha256: "023bdc68c259df01ea372e9cb1be961e3c56be8c7e3ca9fb0b8797511a0920a1",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames of the set drawn with the model's points: the one man, followed in each. The phone on a shiny floor: three squats half turned to it, the floor's reflection under his toes.",
    phoneOpen: {
      why:
        "53, where a phone on the floor is tried in front of a live person: on the phone's reading his third squat's feet read about 4 cm off the floor (the " +
        "laptop's 3), over the rule held at 4 by the jumps it must refuse.",
      differences: ["the laptop counts 3, the phone 2", "the phone does not say 19.3 s counted"],
    },
    replayOpen: {
      replays: ["slower", "twice as slow"],
      why:
        "53, where a phone on the floor is tried in front of a live person: the same reps done 1.5 or 2 times as slowly read the third squat's feet over the 4 cm " +
        "rule, as the phone's reading does as filmed: half turned on the shiny floor his toe point lies on the floor's reflection, up to 8 cm down the " +
        "picture, and his heel 5 cm up from the first moment of that squat.",
    } },
  { file: "movement-points/floor_phone_test", cut: [22.3, 31.4], floor: true, movement: "squat", under: { curl: { open: "Counted 1 under the curl: facing the phone he lifts his left forearm from hanging to 155 degrees in 0.7 s as he sinks, the upper arm still, his hips not yet moving on the picture: a curl's movement with no weight (54m-i's limit, no job yet (its handoff, for Kd): the camera cannot see a weight in the hand)." } }, person: FLOOR_PERSON, view: "front", reps: 3, sets: true, sha256: "023bdc68c259df01ea372e9cb1be961e3c56be8c7e3ca9fb0b8797511a0920a1",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames of the set drawn with the model's points: the one man, followed in each. The phone on a shiny floor: three squats facing it." },
  { file: "movement-points/usual_v04", cut: [0, 9.2], floor: true, movement: "squat", person: FLOOR_PERSON, view: "front", reps: null, sets: false,
    seen: "The phone on a dull floor: one deep squat held about 5 s facing the phone, hands to the floor (3.6 to 9.0 s). Reported, never judged: a hold is not a rep." },
  { file: "movement-points/usual_v04", cut: [9.8, 17.5], floor: true, movement: "squat", person: FLOOR_PERSON, view: "side", reps: 2, sets: true, sha256: "490c374accbcd5e80d72c67af894dfbd4045fff42c1ce8f90becc99cfa65375f",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames drawn with the model's points over 9.8 to 23.2 s, this set and the next: the one man, followed in each. The phone on a dull floor: two squats side on; sandals. From 16.9 to 19.0 s he turns round, through facing the phone, to side on the other way (his shoulder line in 3D from 73 to -75 degrees; 52a-ii-b-ii-b-ii).",
    phoneOpen: {
      why:
        "53, where the camera screen tries a phone on the floor in front of a live person: in the first picture of his second squat the phone's model " +
        "puts his near foot 10 cm up, in the next 2 cm (the laptop's stays down), a picture no real foot can be in, read as the feet leaving the floor " +
        "(9 cm) and moving (10 cm). Letting a foot reading count only where a picture beside it agrees let 14 of 540 drawn jumps count (52a-ii-b-i), " +
        "and a middle of each foot point over 0.1 s, tried in 52a-ii-b-ii-b-ii, did not take it away (the foot's travel reads it too) and let 6 " +
        "more of 810 count: neither was kept.",
      differences: ["the laptop counts 2, the phone 1", "the phone does not say 15.6 s counted"],
    } },
  { file: "movement-points/usual_v04", cut: [19.2, 23.2], floor: true, movement: "squat", under: { curl: { open: "Counted 1 under the curl: after his last squat he lifts a hand, the forearm rising 85 degrees with the upper arm still: a curl's movement with no weight (54m-i's limit, no job yet (its handoff, for Kd): the camera cannot see a weight in the hand)." } }, person: FLOOR_PERSON, view: "side", reps: 1, sets: true, sha256: "490c374accbcd5e80d72c67af894dfbd4045fff42c1ce8f90becc99cfa65375f",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames drawn with the model's points over 9.8 to 23.2 s, this set and the one before: the one man, followed in each. The phone on a dull floor: after turning round he squats once side on, facing the other way (52a-ii-b-ii-b-ii)." },
  { file: "movement-points/usual_v11", cut: [1.3, 7.4], movement: "squat", person: FLOOR_PERSON, view: "between", reps: 2, sets: true, sha256: "e9f6f3f98f7b27d7b5737c32734a3ad8025a0e88af06d0ca668c485f42e36707",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames of the set drawn with the model's points: the one man, followed in each. The phone raised to about his knees or hips (not measured), upright; barefoot: two squats half turned." },
  { file: "movement-points/usual_v11", cut: [8.3, 14.2], movement: "squat", under: { curl: { replayOpen: { replays: ["twice as slow"], why: "Between squats a forearm rises 75 degrees with the upper arm still: played twice as slowly it lasts a curl's time and counts 1. No job yet (54m-i's handoff, for Kd)." } } }, person: FLOOR_PERSON, view: "side", reps: 2, sets: true, sha256: "e9f6f3f98f7b27d7b5737c32734a3ad8025a0e88af06d0ca668c485f42e36707",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames of the set drawn with the model's points: the one man, followed in each. The phone raised: two squats side on." },
  { file: "movement-points/usual_v11", cut: [15.3, 21.6], movement: "squat", person: FLOOR_PERSON, view: "front", reps: 2, sets: true, sha256: "e9f6f3f98f7b27d7b5737c32734a3ad8025a0e88af06d0ca668c485f42e36707",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames of the set drawn with the model's points: the one man, followed in each. The phone raised: two squats facing it." },
  { file: "movement-points/usual_v11", cut: [22, 29.5], movement: "squat", person: FLOOR_PERSON, view: "between", reps: 2, sets: true, sha256: "e9f6f3f98f7b27d7b5737c32734a3ad8025a0e88af06d0ca668c485f42e36707",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames of the set drawn with the model's points: the one man, followed in each. The phone raised: two squats half turned the other way." },
  { file: "movement-points/usual_v11", cut: [30, 39], movement: "squat", person: FLOOR_PERSON, view: "between", reps: 2, sets: true, sha256: "e9f6f3f98f7b27d7b5737c32734a3ad8025a0e88af06d0ca668c485f42e36707",
    seen: "2026-11-20 (52a-ii-b-i), 16 frames of the set drawn with the model's points: the one man, followed in each. The phone raised: two squats half turned.",
    replayOpen: {
      replays: ["shaky", "chip's gap", "slower"],
      why:
        "53, where a phone on the floor is tried in front of a live person: right with every person's numbers under all three; with his own videos left out, " +
        "the numbers come from the eight people filmed from about hip height (\"feet stay in place\" 5 cm, his own pair reading 4.8 to 5.3), and a " +
        "centimetre of shake, the chip's gap or the same reps done 1.5 times as slowly put one of these two squats over them.",
    } },
  // ── Twins of the squat, tried and never setting a number: a count here is expected, not a fault ─────────
  {
    file: "body-points/chair_squat_reference",
    movement: "squat",
    person: "woman, orange wall, chair",
    view: "side",
    reps: 2,
    sets: false,
    seen: "Kd's chair squat: down to a chair and up, side on. It starts seated, so the first stand is not a rep.",
  },
  {
    file: "movement-points/goblet_squat_kettlebell",
    movement: "squat",
    person: "woman, kettlebell at the chest",
    view: "front",
    reps: 2,
    sets: false,
    seen: "2026-11-19, 16 frames and the first 1.2 s at 8 a second: the one woman in each, text above her; she stands at the start (first counted 1: the first picture was misread as half way down).",
  },
  {
    file: "movement-points/sumo_squat_1",
    movement: "squat",
    person: "man, red top, corner",
    view: "between",
    reps: null,
    sets: false,
    seen: "2026-11-19, 16 frames: a white card with nobody at 0.33 s, a text card over him at the end; he steps into his stance in the first frame. Reported only.",
  },
  // ── Looked at while the rules were chosen after all: a twin of the squat, tried, never setting a number ──────────
  { file: "movement-points/fresh_front_squat_barbell", movement: "squat", person: "woman, barbell in front", view: "side", reps: 3, sets: false,
    seen: "A barbell front squat, three reps; she gets up from the third in the last 0.3 s. Looked at for the feet's rule (the model slides her toe point 7 cm down the picture at the bottom; her heel comes up 3 cm as she stands tall), so no longer a test on a video nobody had looked at." },
  // ── Fresh videos (2026-11-19), measured after the squat's rules and numbers were fixed and never used to choose
  //    them: the test on videos nobody had looked at. Reps counted by eye before the engine was run on them. ────────
  { file: "movement-points/fresh_back_squat_barbell", movement: "squat", person: "woman, barbell on the back", view: "side", reps: null, sets: false, seen: "Fresh: a barbell back squat, side on, three reps by eye; the camera pans and zooms with her (the rack moves on the picture by her feet's 14 cm), so it is reported, never judged." },
  { file: "movement-points/fresh_squat_smith", movement: "squat", person: "man, Smith machine", view: "front", reps: 0, sets: false, seen: "Fresh: 3.5 s of a Smith machine squat that starts at the bottom and rises: no rep from standing." },
  { file: "movement-points/fresh_goblet_squat_plate", movement: "squat", person: "woman, plate at the chest", view: "side", reps: 4, sets: false, seen: "Fresh: a weight-plate goblet squat; it starts low and rises (not a rep), then four reps." },
  // ── The plate goblet squat's two more people (54c, Kd's Weight plates/Weight-Plate Goblet Squat 1 and 2), a twin of the
  //    squat, never setting a number: measured 2026-12-02, 16 pictures drawn with the model's points, one person and a
  //    still camera in each. ─────────────────────────────────────────────────────────────────────────────────────────────
  {
    file: "movement-points/goblet_squat_plate_1",
    movement: "squat",
    person: "man, green plate, yellow wall",
    view: "front",
    reps: 2,
    sets: false,
    seen: "2026-12-02 (54c), 16 frames drawn with the model's points: the one man, facing the phone and a little to its right, the plate at his chest, a caption over his feet. He stands, then two squats (the bottoms at 1.2 to 1.5 s and 3.6 to 3.9 s), standing tall again as it ends at 4.5 s; a play button over him in the first 0.6 s.",
  },
  {
    file: "movement-points/goblet_squat_plate_2",
    movement: "squat",
    person: "woman, pink top, grey gym",
    view: "front",
    reps: 2,
    sets: false,
    seen: "2026-12-02 (54c), 16 frames drawn with the model's points: the one woman, facing the phone, a wide stance, the plate at her chest. The picture fades in over its first 0.9 s; she stands, then two squats (the bottoms at 1.8 to 2.3 s and 5.4 to 5.9 s), standing tall again as it ends at 6.8 s. A pink stand comes into the picture's left edge from 3.6 s; the gym behind her never moves.",
  },
  // ── The Smith machine squat's three more people (54f, Kd's smith machines/Smith-Machine Squat 2 to 4; his first is
  //    fresh_squat_smith above), a twin of the squat, never setting a number: measured 2026-12-03, 8 pictures drawn with the
  //    model's points, one person in each. Squat 3 is its reference video, the one members are shown (Kd, 2026-12-03). ──
  {
    file: "movement-points/smith_squat_3",
    movement: "squat",
    person: "man, Smith machine, mirror behind",
    view: "between",
    reps: 3,
    sets: false,
    seen: "2026-12-03 (54f), 8 frames drawn with the model's points: the one man, half turned to the picture's right, the Smith machine's bar on his upper back; a mirror behind him holds his reflection, never followed. A video player's bar lies over the picture's foot in its first moment. He stands, then three squats (the bottoms at 3.0 to 3.4, 8.6 to 9.0 and 13.8 to 14.0 s), standing tall again as it ends at 15.4 s.",
  },
  {
    file: "movement-points/smith_squat_4",
    movement: "squat",
    person: "man, Smith machine, grey gym",
    view: "front",
    reps: 2,
    sets: false,
    seen: "2026-12-03 (54f), 8 frames drawn with the model's points: the one man, facing the phone and a little to its right, the bar on his upper back. It starts with his knees bent, and he squats and stands (not a rep, begun low), then two squats (the bottoms at 4.4 to 4.6 and 7.5 to 7.7 s), standing tall again as it ends at 9.0 s; a play button over him in its first moment.",
  },
  {
    file: "movement-points/smith_squat_2",
    movement: "squat",
    person: "man, Smith machine, black vest",
    view: "front",
    reps: null,
    sets: false,
    seen:
      "2026-12-03 (54f), 8 frames drawn with the model's points: the one man, facing the phone, the bar on his upper back; he stands, then three squats (the bottoms at 3.0 to 3.4, 8.2 to 8.8 and 12.6 to 13.4 s), standing as it ends at 14.2 s. " +
      "Reported, never judged: the camera moves through the set, the floor and the rack rising up the picture as it goes on (pictures at 0, 0.5, 4.5 and 10 s looked at side by side), so his feet are read rising off the floor where they never moved; a member's phone stands still.",
    phoneOpen: {
      why:
        "None: a video reported, never judged. As the camera moves, the laptop reads his feet rising 0.0409 of a leg in his first " +
        "squat, past \"feet stay down\" (0.04), so the laptop counts his last two squats and the phone, whose points differ, all " +
        "three.",
      differences: [
        "the laptop counts 2, the phone 3",
        "the laptop says 5.9 s counted, the phone 1.1 s counted",
        "the laptop says 10.6 s counted, the phone 5.9 s counted",
        "the phone also says 10.6 s counted",
      ],
    },
  },
  { file: "movement-points/fresh_front_squat_kettlebell", movement: "squat", person: "man, kettlebells in front", view: "front", reps: null, sets: false, seen: "Fresh: a kettlebell front squat facing the phone, three reps by eye; the camera tilts down in its first 0.6 s and moves later (the wall's foot and the bikes shift): reported, never judged." },
  // ── The squats with a weight (54k-i): Kd's eight folders of squats with a barbell, kettlebells or a pipe, twins of the squat,
  //    each counted by eye from pictures 3 a second, the person followed by the model in every picture measure-points drew.
  //    One video is filmed from a low camera, judged as the floor man's first set is (the floor is the first place a count
  //    must hold, and from it the pose model's foot points wander: 54w reads a foot only as far as it moved whole); the rest
  //    are filmed from about hip height, where the squat's people already set them. The reference of each, its clip's
  //    source, is named in its `seen`. ──
  { file: "movement-points/back_squat_barbell_1", movement: "squat", person: "man, barbell on the back, dark studio", view: "between", reps: null, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Back Squat1, the back squat's clip source: the one man, bare-chested, facing the phone and turned to the picture's left, the bar on his upper back. He stands, then two squats (the bottoms at 3.3 to 3.6 and 6.6 to 7.0 s), and a third ends at its bottom as the video does (10.9 s). Reported, never judged: the camera moves through each squat (the video check: it slides up to 33 cm a second at 1.7 to 2.7, 4.2 to 6.1 and 8.5 to 9.6 s), so his feet are read moving where they never moved (0 of 2); a member's phone stands still." },
  { file: "movement-points/back_squat_barbell_2", movement: "squat", person: "man, barbell on the back, red wall", view: "between", reps: 2, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Back Squat2, where the back squat's phone stands proven (its clip source's camera moves): the one man, half turned to the picture's right, the bar on his upper back; a play button and a player's bar over him in the first second. He stands, then two squats (the bottoms at 2.9 to 3.1 and 6.2 to 6.4 s), standing as it ends at 7.8 s." },
  { file: "movement-points/back_squat_barbell_3", movement: "squat", under: { curl: { replayOpen: { replays: ["shaky"], why: "The hands on a barbell across his back: with every point shaken 1 cm a forearm reads rising 55 degrees as a curl's, the upper arm still, and counts 1. No job yet (54m-i's handoff, for Kd)." } } }, person: "drawn man, barbell on the back, white room", view: "side", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Back Squat3: a drawn, computer-made man, side on facing the picture's left, the bar on his upper back, in a plain white room. He stands, then three squats (the bottoms at 2.3 to 3.0, 6.0 to 6.3 and 9.0 to 9.6 s), standing again at 10.3 s; the picture fades as it ends (the video check: from 9.9 s)." },
  { file: "movement-points/front_squat_barbell_1", movement: "squat", person: "man, barbell in front, black clothes", view: "between", reps: 2, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Front Squat1, the front squat's reference: the one man in black, facing the phone and turned to the picture's left, the bar in the front rack. It starts at the bottom of a squat and he stands at 1.6 s (not a rep, begun low); then two squats (the bottoms at 2.6 to 3.3 and 5.0 to 5.6 s), standing as it ends at 8.1 s; a pause sign over him at 6.6 to 7.0 s." },
  { file: "movement-points/front_squat_kettlebell_1", movement: "squat", person: "man, kettlebells in front, snow", view: "front", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Kettlebell Front Squat1, where the kettlebell front squat's phone stands proven (its clip source holds no whole squat): the one man outdoors in snow, facing the phone, a bell at each shoulder. He stands, then three squats (the bottoms at 1.0 to 1.3, 3.0 to 3.3 and 5.0 to 5.3 s), standing at 6.0 s as it ends at 6.25 s." },
  { file: "movement-points/front_squat_kettlebell_2", cut: [0, 4.2], movement: "squat", person: "man, kettlebells in front, dark wall", view: "between", reps: 0, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Kettlebell Front Squat2, the kettlebell front squat's clip source, played to 4.2 s: the one man, facing the phone a little turned, a bell at each shoulder. It starts at the bottom of a squat, he stands at 1.6 to 2.3 s and squats to the bottom again at 3.6 to 4.1 s; at 4.2 s the video jumps to him standing with the bells on the floor, a rise nobody made. No whole squat: it must count 0." },
  { file: "movement-points/front_squat_kettlebell_3", movement: "squat", person: "man, kettlebells in front, green top", view: "front", reps: 2, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Kettlebell Front Squat3: the one man in a green top, facing the phone, a bell at each shoulder, lettering on the wall behind him; a play button in the first moment. He stands, then two squats (the bottoms at 1.0 to 1.6 and 4.0 to 4.6 s), standing as it ends at 5.9 s." },
  { file: "movement-points/goblet_squat_kettlebell_0", movement: "squat", person: "woman, kettlebell at the chest, red top", view: "side", reps: 1, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Kettlebell Goblet Squat (no number), the goblet squat's reference: the one woman in a red top, side on facing the picture's right and a little turned, the bell at her chest; a play button in the first 0.3 s. It starts low and she stands at 1.3 s (not a rep, begun low); then one squat (the bottom at 2.3 to 3.0 s), standing at 3.6 s as it ends at 4.2 s." },
  { file: "movement-points/goblet_squat_kettlebell_2", movement: "squat", person: "man, orange kettlebell at the chest", view: "front", reps: 1, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Kettlebell Goblet Squat2: the one man, facing the phone, an orange bell at his chest, a caption at the picture's foot. It starts low (the bottom at 0.3 to 1.6 s) and he stands at 2.3 s (not a rep, begun low); then one squat (the bottom at 4.0 to 5.3 s), standing at 5.6 s as it ends at 6.1 s.",
    replayOpen: {
      replays: ["uneven"],
      why: "none while the video is played whole: he is back up only in its last pictures (standing at 5.8 s of 6.1). With pictures dropped unevenly the last one taken shows his knees still 25 degrees bent, so the set ends before he is up, which a live set, ended once he stands, never does.",
    } },
  { file: "movement-points/zercher_squat_1", movement: "squat", person: "man, barbell in the elbows, blue top", view: "between", reps: 4, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Zercher Squat1, the Zercher squat's reference: the one man in a blue top, facing the phone and turned to the picture's left, the bar in the crooks of his elbows, inside a rack; a play button in the first moment. He stands, then four squats (the bottoms at 1.3 to 1.6, 4.0 to 4.3, 6.6 to 7.0 and 9.5 to 10.0 s), standing at 10.6 s as it ends at 11.0 s." },
  { file: "movement-points/zercher_squat_2", movement: "squat", person: "man, barbell in the elbows, cap", view: "between", reps: 2, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Zercher Squat2: the one man in a cap, half turned to the picture's right, the bar in his elbows. He stands, then two squats (the bottoms at 1.6 to 2.3 and 4.3 to 5.0 s), standing as it ends at 6.7 s. The camera drifts 5 cm over the video, slowly (held by a hand, the video check): his squats count as by eye all the same." },
  { file: "movement-points/zercher_squat_3", movement: "squat", person: "man, barbell in the elbows, red top", view: "front", reps: null, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Zercher Squat3: a teaching video of one man, two takes joined by a fade (3.3 to 4.4 s), the second with lines drawn over him, its camera moving in both (the video check: up to 59 cm a second); a squat in each take. Reported, never judged." },
  { file: "movement-points/front_squat_pvc_1", movement: "squat", person: "woman, pipe in front, flag", view: "between", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: PVC Front Squat1: the one woman, facing the phone and turned a little, the pipe in the front rack, a flag on the wall behind her. It starts at the bottom of a squat and she stands at 1.3 s (not a rep, begun low); then three squats (the bottoms at 2.6 to 3.3, 5.0 to 5.6 and 7.6 to 8.3 s), standing at 8.6 s as it ends at 9.2 s." },
  { file: "movement-points/front_squat_pvc_2", movement: "squat", person: "man, pipe in front, teal wall", view: "between", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: PVC Front Squat2, the PVC front squat's reference: the one man in white, facing the phone and turned to the picture's right, the pipe in the front rack, a teal wall. It starts at the bottom of a squat and he stands at 0.6 s (not a rep, begun low); then three squats (the bottoms at 2.3 to 2.6, 5.0 to 5.3 and 7.6 to 8.3 s), standing at 9.0 s as it ends at 9.3 s." },
  { file: "movement-points/front_squat_pvc_3", cut: [1.75, 9.15], movement: "squat", person: "man, pipe in front, blue top", view: "front", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: PVC Front Squat3, played from 1.75 s, where he first stands, as a live set begins: the one man in a blue top, facing the phone, the pipe across his shoulders with his arms crossed. It starts at the bottom of a squat and he stands for under a second (1.3 to 2.2 s) before his first squat, which the camera, never having seen him stand still, waits through; then three squats (the bottoms at 2.6 to 3.3, 5.3 to 6.0 and 7.6 to 8.3 s), standing at 8.6 s." },
  { file: "movement-points/front_squat_pvc_4", movement: "squat", person: "man, pipe in front, black top", view: "between", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: PVC Front Squat4: the one man in black, facing the phone and turned to the picture's left, the pipe in the front rack, a caption at the picture's edge; a play button in the first moment. He stands, then three squats (the bottoms at 0.6 to 1.3, 3.0 to 3.3 and 5.3 to 5.6 s), standing at 6.3 s as it ends at 6.9 s." },
  { file: "movement-points/overhead_squat_barbell_1", cut: [2.15, 12.6], movement: "squat", person: "man, barbell overhead, dark gym", view: "front", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Overhead Squat1, the overhead squat's reference, played from 2.15 s, where he first stands, as a live set begins: the one man, facing the phone a little turned, the bar overhead on straight arms. It starts at the bottom of a squat and he stands for under a second (2.0 to 2.8 s) before his first squat, which the camera, never having seen him stand still, waits through; then three squats (the bottoms at 3.6 to 4.3, 7.0 to 7.6 and 10.6 to 11.3 s), standing at 12.0 s." },
  { file: "movement-points/overhead_squat_barbell_2", cut: [0, 9.4], movement: "squat", person: "woman, barbell overhead, platform", view: "front", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Overhead Squat2: the one woman, facing the phone on a lifting platform, the bar overhead; a play button at 1.6 s. She stands, then three squats (the bottoms at 2.3 to 3.0, 5.0 to 5.6 and 7.6 to 8.3 s); a fourth (the bottom at 10.3 to 11.0 s) is still rising as the video ends at 11.9 s, not a rep. The camera drifts 10 cm over the video, slowly (held by a hand, the video check)." },
  { file: "movement-points/overhead_squat_barbell_3", movement: "squat", person: "man, barbell overhead, red top", view: "between", reps: null, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Overhead Squat3: the one man in a red top, half turned to the picture's left, the bar overhead; it starts at the bottom of a squat, then three squats. Reported, never judged: the camera moves (the video check: 8 cm a second at 1.2 to 2.2 s, then drifting 12 cm), and his feet read moving where they never moved." },
  { file: "movement-points/overhead_squat_barbell_4", movement: "squat", person: "woman and man, overhead, joined takes", view: "front", reps: null, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: Barbell Overhead Squat4: three takes of two people joined (the video check: at 3.7 and 8.1 s), a woman with a bar overhead, a man raising a pipe overhead, the woman again, captions over them. Reported, never judged." },
  { file: "movement-points/overhead_squat_pvc_1", movement: "squat", person: "man, pipe overhead, olive top", view: "front", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: pvc overhead squat1: the one man in olive, facing the phone, the pipe overhead. His first squat begins in the video's first picture (his left knee already bent 36 degrees), before he is seen standing, so it is not a rep, as a video that starts low; then three squats (the bottoms at 3.6 to 4.3, 6.6 to 7.6 and 9.6 to 10.6 s), standing at 11.3 s as it ends at 12.4 s." },
  { file: "movement-points/overhead_squat_pvc_2", movement: "squat", person: "woman, pipe overhead, green turf", view: "front", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: pvc overhead squat2: the one woman, facing the phone on green turf, the pipe overhead on a wide grip; a spinner and a play button over her in the first second. She stands, then three squats (the bottoms at 1.3 to 1.6, 4.0 to 4.3 and 6.6 to 7.0 s), standing at 7.3 s as it ends at 8.0 s." },
  { file: "movement-points/overhead_squat_pvc_3", movement: "squat", person: "man, pipe overhead, black, turf gym", view: "front", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: pvc overhead squat3: the one man in black, facing the phone on green turf with a ring on the floor, the pipe overhead. He stands, then three squats (the bottoms at 0.6 to 1.0, 3.3 to 3.6 and 6.3 to 6.6 s), standing at 7.0 s as it ends at 7.9 s." },
  { file: "movement-points/overhead_squat_pvc_4", cut: [2.2, 8.36], movement: "squat", person: "man, pipe overhead, black, turf gym", view: "side", reps: 2, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: pvc overhead squat4: the same man and room as pvc overhead squat3, side on facing the picture's left, the pipe overhead. Played from 2.2 s: he stands under 0.7 s before his first squat, a play button over his legs for most of it (0.3 to 0.7 s), so the camera never sees him stand still clear of it, and the model reads his feet wrongly under it. He stands, then three squats (the bottoms at 1.3, 3.6 to 4.0 and 6.6 s), standing at 7.3 s as it ends at 8.4 s." },
  { file: "movement-points/overhead_squat_pvc_5", movement: "squat", person: "man, pipe overhead, teal top", view: "between", reps: 3, sets: false,
    seen: "2026-12-08 (54k-i), pictures 3 a second: pvc overhead squat5, the PVC overhead squat's reference: the one man in teal, facing the phone and turned to the picture's left, the pipe overhead, a dark wall. He stands, then three squats (the bottoms at 1.3 to 1.6, 3.6 to 4.0 and 6.0 to 6.3 s), standing at 7.0 s as it ends at 7.5 s." },
  {
    file: "movement-points/overhead_squat_pvc_6",
    floor: true,
    movement: "squat",
    person: "man, pipe overhead, low camera",
    view: "between",
    reps: 5,
    sets: false,
    replayOpen: {
      replays: ["shaky", "chip's gap", "faster"],
      why:
        "53, where a phone on the floor is tried in front of a live person: from so low the model's foot points read his feet up to 4.0 cm off " +
        "the floor in his proper squats as filmed, where \"feet stay down\" is 4 cm, held there by the jumps it must refuse (LIFT_CEILING); a " +
        "centimetre of shake, the chip's gap or the same squats done faster put one or two of them past it (3, 4 and 4 of 5), as on the floor " +
        "man's first set. Read whole since 54w, his feet's travel holds under every replay.",
    },
    seen:
      "2026-12-08 (54k-i), 16 frames drawn with the model's points: the one man followed in every one, half turned to the phone on a red platform, the camera low near the floor and looking up at him, the pipe overhead. He stands, then five squats (the bottoms at 1.3 to 1.6, 4.0 to 4.6, 6.6 to 7.3, 9.3 to 10.0 and 12.0 to 12.6 s), standing at 13.0 s as it ends at 13.5 s. From so low the model guesses his right foot's toe point up to 21 cm from where it first stood and its heel up to 14 cm (54w, read on every picture), where the foot never moves and throws both feet 8 to 10 cm apart for 0.2 s just after he stands from his second.",
  },
  // ── The squat jump (52c-i): Kd's four videos (squat/Squat Jump), each a different person, counted by eye from pictures
  //    at 4 a second; a rep is a dip and the jump out of it, so a dip begun before the video, or one it ends in, does not
  //    count. None stands still between jumps: a standing is read on the move (matcher.ts `movingStanding`), from the few
  //    pictures a jumper is upright on the floor. Each starts low, as a clip cut from a set does, where a live set begins
  //    with the person standing: so each is played from the first picture of them upright on the floor, held for a second
  //    as every video's first picture is (at 15 or 8 pictures a second the first such picture of a clip is often never
  //    taken, and the reps before it go unmeasured). ────────────────────────────────────────────────────────────────
  {
    file: "movement-points/squat_jump_1",
    cut: [0.69, 6.7],
    movement: "squat-jump",
    person: "woman, squat jump, dark gym",
    view: "side",
    reps: 4,
    under: {
      "squat-jump": {
        leftOutOpen: {
          count: 1,
          fewer: true,
          why:
            "54, once more squat-jump videos come: she leans 51 to 54 degrees at the bottom of each dip, further than any of the other three " +
            "squat-jump people or the squat's nine (at most 44), so with her left out \"chest up\" is set at 51 and three of her four dips read as " +
            "another movement. With every person's numbers she counts 4 of 4; her research file's moderate lean is 30 to 45 degrees.",
        },
      },
    },
    sets: true,
    sha256: "1fca93c957e5de8ec1a930367d4115c7a273e15448477a0815d4253dc21316e9",
    seen: "2026-11-23 (52c-i), 16 frames drawn with the model's points: the one woman, side on, in each. She starts low and jumps at 0.75 s; played from 0.7 s, the first picture of her upright on the floor, as she takes off. Then four dips each with its jump (2.0, 3.4, 4.75 and 6.0 s); she is in a dip again as it ends.",
  },
  {
    file: "movement-points/squat_jump_2",
    cut: [1.86, 7.2],
    movement: "squat-jump",
    under: {
      "squat-jump": {
        replayOpen: {
          replays: ["twice as slow"],
          why:
            "none: a jump cannot be done twice as slowly, gravity sets its time in the air. Played so, her third jump leaves the floor " +
            "more than the moment after the rep (0.4 s) after she is back up, and reads under the jump's line, so that rep is another " +
            "movement, with no word; done 1.5 times as slowly every rep counts.",
        },
      },
    },
    person: "woman, squat jump, mirror",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "507a46a0a187350e871f152d769da8d1ae4cfab6bfa9b72811afc8a635fbde07",
    seen: "2026-11-23 (52c-i), 16 frames drawn with the model's points: the woman followed in each, never her reflection in the mirror beside her. She starts low and jumps at 0.5 s, lands straight into a dip and jumps out of it at 1.5 s; played from 1.87 s, the first picture of her upright on the floor, as she lands. Then four dips each with its jump (2.75, 3.75, 5.0 and 6.25 s); she is rising out of a dip as it ends.",
  },
  {
    file: "movement-points/squat_jump_3",
    cut: [0.69, 8.6],
    movement: "squat-jump",
    person: "man, squat jump, white",
    view: "front",
    reps: 5,
    sets: true,
    sha256: "046e1b6931d78e3dbf2ca316cffbaff7fa71f055245963efb5e5d740f0ee8eba",
    seen: "2026-11-23 (52c-i), 16 frames drawn with the model's points: the one man, facing the phone, in each; a title from 1.75 s. He starts low; played from 0.7 s, the first picture of him upright on the floor, as he takes off. Then five dips each with its jump (2.2, 3.6, 5.1, 6.5 and 7.9 s); he is in a dip again as it ends.",
  },
  {
    file: "movement-points/squat_jump_4",
    cut: [0.42, 5.4],
    movement: "squat-jump",
    person: "woman, squat jump, white",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "286bcc1484ce9f77293a726f15951f12b938db5b3ddc6644f5a78a6b2b6f4d30",
    seen: "2026-11-23 (52c-i), 16 frames drawn with the model's points: the one woman in each; text above her. Played from 0.43 s, the first picture of her upright on the floor, as she takes off from her low start, to 5.4 s: at 5.5 s the video cuts to her close up, her feet off the picture. Then three dips each with its jump (1.9, 3.25 and 4.75 s), and she is in a dip as the cut comes.",
  },
  // ── The lunge (52c-i), counted one side at a time: Kd's forward and reverse lunges, counted by eye from pictures at 2 a
  //    second, each rep's front leg from pictures of its bottom (which leg lies nearer the phone, and the person's own
  //    left and right from the way they face). A lunge is from standing, a step, down, and back up. ──────────────────
  {
    file: "movement-points/lunge_forward_kettlebell",
    movement: "lunge",
    person: "man, green top, kettlebell at the chest",
    view: "side",
    reps: 3,
    sides: ["left", "left", "left"],
    sets: true,
    sha256: "89be33a47047da134772bc83df59a430240f110f8f034767c1bef8d9d957d9a0",
    seen: "2026-11-23 (52c-i): the one man, side on, facing right, his right side to the phone. Three forward lunges, each with his left leg in front (the far leg).",
  },
  {
    file: "movement-points/fresh_lunge_forward_kettlebell_0",
    movement: "lunge",
    person: "man, blue top, black gym",
    view: "side",
    reps: 3,
    sides: ["right", "left", "right"],
    sets: true,
    sha256: "d3f3758c41a7d541b6501fad8eb50974a69b87b43ae2b3737ef59876936b5565",
    seen: "2026-11-23 (52c-i): the one man, side on, facing left, his left side to the phone, kettlebells at his sides. Three forward lunges, the legs taking turns: right (the far leg), left (the near), right.",
  },
  {
    file: "movement-points/fresh_lunge_forward_plate",
    cut: [3.1, 15.1],
    movement: "lunge",
    person: "man, blue top, black gym",
    view: "side",
    reps: 3,
    sides: ["left", "right", "left"],
    sets: true,
    sha256: "2e162d1c8a62b94b9f7ad9cf53776ad38163ff0f29d1857b3e4a044808a46158",
    seen:
      "2026-11-23 (52c-i): the same man as the kettlebell lunges (the same gym), a plate at his chest, facing left. Counted by eye then from the lunge after his first: three, the legs taking turns: left, right, left. " +
      "Played from 3.1 s since 54g (Kd, 2026-12-04, rulings/2026-12-03-54g.md), where he stands tall before his next lunge (seen at 3.1, 3.4 and 3.8 s): the video holds 4 lunges, the first begun in its first picture, where he stands with soft knees (his front knee 158 degrees by the model) and lifts his right foot to step (seen at 0, 0.5, 1, 1.5, 2 and 2.5 s: landing, the bottom, standing again). As filmed the camera never sees him stand before that first lunge and counts 3; played 1.5 or 2 times as slowly or from a phone on the floor, his step's landing stands still past the split stance's line (160) and it counts all 4. A live set begins with the person standing in view.",
  },
  {
    file: "movement-points/lunge_forward_barbell",
    movement: "lunge",
    person: "man, barbell, white gym",
    view: "side",
    reps: 2,
    sides: ["right", "right"],
    sets: true,
    sha256: "c9b9b67569294fa3bc24dc0da063da898bb85f8fe39e40f3b12284a7c5a3cfbf",
    seen:
      "2026-11-23 (52c-i): the one man, facing right and a little away, the bar's plate over his back. Two forward lunges, each with his right leg in front (the near leg, its foot lower on the picture). " +
      "His shins read 46 to 57 degrees apart at the bottom, the narrowest of the first six lunge people: with his own videos left out \"legs split\" was set at 52 and he counted 0, until 54g's split squats, narrower still, set it at 26 without him.",
    checked: {
      kinds: ["camera"],
      why:
        "54j, 2026-12-03: the camera follows him as he walks, up to 39 cm a second, the whole video, so where his feet land and how far he " +
        "goes are not his own. Told Kd that day: he kept it setting numbers, and 54k-iii measures it beside the new lunge people. " +
        "54k-iii, 2026-12-09, measured: without the two moving-camera parts (Barbell Forward Lunge1 and the rooftop man's first take) only the lunge's \"knees bent\" moves, " +
        "119 to 110 (the shallowest lunge, 103.84 degrees, is theirs), a joint's own angle, which a camera sliding along beside a person does not change; both keep setting numbers.",
    },
  },
  {
    file: "movement-points/fresh_lunge_forward_barbell_2",
    cut: [0, 3.45],
    movement: "lunge",
    person: "man, barbell, rooftop",
    view: "side",
    reps: 1,
    sides: ["left"],
    sets: true,
    sha256: "2613636862a1dcce25b42742297c0ee89cad216b4d304a83516a9fc0c1b0fd8d",
    seen: "2026-11-23 (52c-i): the one man on a rooftop, facing left, his left side to the phone. The video fades from one take to the next at 3.5 s (the same place; the person lost for half a second, which a phone's live picture never does), so each take is a set of its own. This one: one forward lunge, his left leg in front (the near leg).",
    checked: {
      kinds: ["camera"],
      why:
        "54j, 2026-12-03: in the part played the camera follows him for its first 1.5 s, up to 15 cm a second, then stands. Told Kd that day: " +
        "he kept it setting numbers, and 54k-iii measures it beside the new lunge people. " +
        "54k-iii, 2026-12-09, measured: without the two moving-camera parts (Barbell Forward Lunge1 and the rooftop man's first take) only the lunge's \"knees bent\" moves, " +
        "119 to 110 (the shallowest lunge, 103.84 degrees, is theirs), a joint's own angle, which a camera sliding along beside a person does not change; both keep setting numbers.",
    },
  },
  {
    file: "movement-points/fresh_lunge_forward_barbell_2",
    cut: [4.33, 11.3],
    movement: "lunge",
    under: { curl: { replayOpen: { replays: ["chip's gap", "passer-by", "slower", "twice as slow"], why: "The hands on a barbell behind his neck: the pose model's hand points flicker, the forearm reading 160 to 178 degrees up, in 0.1 to 0.3 s, under the curl's half second; moved by the chip's gap or played slower they last longer and count 1 to 4. No job yet (54m-i's handoff, for Kd)." } } },
    person: "man, barbell, rooftop",
    view: "side",
    reps: 3,
    sides: ["left", "left", "left"],
    sets: true,
    sha256: "2613636862a1dcce25b42742297c0ee89cad216b4d304a83516a9fc0c1b0fd8d",
    seen: "2026-11-23 (52c-i): the second take, after the fade, standing at its start: three forward lunges, each with his left leg in front (the near leg).",
  },
  {
    file: "movement-points/lunge_reverse_dumbbell",
    movement: "lunge",
    person: "woman, dumbbells, green turf",
    view: "side",
    reps: 2,
    sides: ["right", "right"],
    sets: true,
    sha256: "45747edf338bc8f8793a7f4ba66d872ece941f8c741a4892096a0aa388efef22",
    seen: "2026-11-23 (52c-i): the one woman, facing left, her left side to the phone. She starts at the bottom of a reverse lunge (not a rep), then two, each with her right leg in front (the far leg: her near arm and back leg lie in front of it).",
  },
  {
    file: "movement-points/fresh_lunge_reverse_dumbbell_1",
    movement: "lunge",
    person: "woman, dumbbells, white studio",
    view: "between",
    reps: 3,
    sides: ["right", "right", "right"],
    sets: true,
    sha256: "20bcb06d679d7851af810b9837d6deae4abfa613b96bb2cedd19db7a53a8eb68",
    seen: "2026-11-23 (52c-i): the one woman, turned half way to the phone, facing its left. Three reverse lunges, each with her right leg in front (on the picture's left as she faces it).",
  },
  {
    file: "movement-points/fresh_lunge_forward_kettlebell_2",
    movement: "lunge",
    person: "woman, kettlebells, cream room",
    view: "between",
    reps: 3,
    sides: ["left", "left", "left"],
    under: {
      lunge: {
        replayOpen: {
          replays: ["slower", "twice as slow"],
          why:
            "53: played 1.5 or 2 times as slowly, her step into her third lunge lowers her hips 0.14 of a leg, a rep begins there and " +
            "ends as another movement (her shins 9 to 11 degrees apart), and the lunge that follows is not measured, with no word. Her " +
            "first lunge, begun 0.2 s after the video's first picture from a stance at the edge of standing tall (her knees 156 and " +
            "169 degrees), was lost shaken until 54g, where a rep may start from the straighter knee: it counts now. Her other lunges " +
            "count under every replay.",
        },
      },
    },
    sets: false,
    seen: "2026-11-23 (52c-i), judged, never setting a number: the one woman, half turned, facing left. In the first picture she has already stepped forward, upright, then goes down and back up (a lunge: first counted as begun low from pictures at 2 a second, put right from pictures drawn at 0, 0.1, 0.2, 0.3, 0.43 and 0.6 s), then two more, each with her left leg in front (the near leg, its foot lowest on the picture); she is stepping back up out of the last, her hips up, as the video ends.",
  },
  // ── The step-up (54k-iii), a movement of its own: Kd's Dumbbell Step-Up folder, two women, each counted by eye from pictures
  //    four a second with their times and drawn with the model's points (8 pictures each, the one woman followed in each). A
  //    step-up is from one foot up on the box, up to stand on it, and back down to the foot on the box; between step-ups a
  //    woman may put that foot down too. Which leg is not told (the pose model swaps the second woman's legs from picture to
  //    picture while she stands split: her ankles' places on the picture change sides at 0.1, 0.5, 0.7, 3.0, 3.2 and 3.4 s). ──
  {
    file: "movement-points/fresh_step_up_dumbbell_1",
    movement: "step-up",
    person: "woman, dumbbells, red box",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "f476299fce7a7a31ad3e247861773415c2f6b8a30060f0181302d632f817d02f",
    seen:
      "2026-12-09 (54k-iii; Kd's Dumbbell Step-Up1, the clip's source): the one woman, side on, facing right, a low red box in front of her. She stands, puts her right foot on the box (0.75 s), " +
      "steps up to stand on it (2.0 to 3.25 s), steps back down to her right foot on the box (3.5 s), puts it on the floor (4.75 to 5.5 s), puts it back (5.75 s), steps up again (7.0 to 8.75 s) " +
      "and back down to it (9.0 s), and puts it on the floor as the video ends (10.25 s): two step-ups, each on her right leg (her right hip the nearer, by the 3D points). A play button lies over her for its first half second.",
  },
  {
    file: "movement-points/step_up_dumbbell",
    movement: "step-up",
    person: "woman, dumbbells, black bench",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "b647180ec5a625881db51e1c547fb7cc80f98ab9fa32efb25949a512ff242c5e",
    seen:
      "2026-12-09 (54k-iii; Kd's Dumbbell Step-Up2): the one woman, side on, facing left, a low black bench in front of her. In the first picture she stands with one foot on the bench (a play button over her knee for 0.25 s), " +
      "steps up to stand on it (1.25 to 2.25 s), steps back down (2.75 s), puts that foot on the floor (3.5 s), stands, puts the other foot on the bench (4.5 s), steps up (5.25 s; on it 6.0 to 6.8 s), " +
      "steps back down (7.0 s) and puts that foot down too (8.0 s): two step-ups. From about 7.0 s the camera zooms out a little to the end; a taskbar's window shows at the bottom right from 1.25 to 1.75 s.",
  },
  // ── The deadlift (54l), a movement of its own: Kd's five deadlift folders and his two Romanian deadlift folders (measured
  //    2026-12-10 as one movement: his kettlebell deadlifts bend the knees to 134 to 155 degrees at the bottom, his Romanian
  //    deadlifts to 126 to 164). Each video counted by eye from pictures three a second with their times, and drawn with the
  //    model's points (8 or 16 pictures, the one lifter followed in each). A rep is from standing tall, the trunk bending
  //    forward at the hips as the weight goes down, and back up to standing tall; a video that begins at the bottom, the
  //    weight on the floor, is played from where the person first stands, as a live set begins. ──────────────────────────
  {
    file: "movement-points/fresh_deadlift_barbell_0",
    movement: "deadlift",
    person: "man, conventional deadlift, red shorts, white room",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "7982afa10392480bfdb851608aa60ce310fca119734429c4b25922e17502ece4",
    seen:
      "2026-12-10 (54l; Kd's Straight barbell/Conventional Barbell Deadlift, the reference the clip members are shown was made from): the one man, side on, facing left, a barbell on the floor in front of him. " +
      "He stands beside it in the first picture, bends down and grips it (0.7 to 2.3 s), pulls it up to stand tall (2.6 to 4.0), lowers it to the floor (4.3 to 5.6), stands (5.9 to 7.6), lowers it (7.9 to 9.6) and stands with it as the video ends (9.9 to 11.0): three pulls.",
    checked: {
      kinds: ["fade"],
      why:
        "54l, 2026-12-10: no fade of the room. From 9.8 s the video player's red bar and buttons go away while he stands up with the bar, and a taskbar shows in its last picture; drawn picture by picture from 9.5 s, " +
        "the room and the man go on unbroken to the end.",
    },
  },
  {
    file: "movement-points/deadlift_barbell",
    movement: "deadlift",
    cut: [1.0, 10.3],
    person: "woman, conventional deadlift, black top",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "1efac041a1fe74fa1cb65ea4ea51a55e08bb61083b1f54900c9dcef9cde9e3bc",
    seen:
      "2026-12-10 (54l; Kd's Straight barbell/Conventional Barbell Deadlift1): the one woman, half turned, facing right, a barbell in front of her. She is at the bottom gripping it as the video begins, a play button over her " +
      "(0 to 0.7 s), stands with it (1.0 to 2.3), lowers it to the floor (2.6 to 4.6), stands (5.0 to 6.6), lowers it (6.9 to 8.9) and stands as it ends (9.2 to 9.9): played from 1.0 s, where she first stands, two pulls.",
    checked: {
      kinds: ["camera"],
      why:
        "54l, 2026-12-10: the camera slides about 11 cm a second for a second (5.2 to 6.3 s) while she stands between her two pulls, never turning 2 degrees; the deadlift reads the trunk's lean, an angle a slide does not turn, " +
        "and where her feet stand is read in the moment before each pull, after the slide.",
    },
  },
  {
    file: "movement-points/deadlift_sumo_1",
    movement: "deadlift",
    cut: [1.0, 11.0],
    person: "man, sumo deadlift, red shorts, red shoes",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "e65f760c8bcaa9ff9cb48d50653335f0453772f676bc4ed6b6e6c25b11e4e6b0",
    seen:
      "2026-12-10 (54l; Kd's crossfit/Sumo Barbell Deadlift1): the one man, half turned, facing left, feet wide, words over the top of the picture. He is coming up from the floor with the bar as the video begins (0 to 0.7 s), " +
      "stands (1.0 to 2.3), lowers it to the floor (2.6 to 4.3), stands (4.6 to 6.0), lowers it (6.3 to 7.9), stands (8.2 to 9.6) and is lowering it again as it ends (9.9 to 11.0): played from 1.0 s, two pulls.",
  },
  {
    file: "movement-points/deadlift_sumo_2",
    movement: "deadlift",
    cut: [2.7, 15.1],
    person: "woman, sumo deadlift, green plates",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "6643e3816768c4e883c83c619efe6c313dd3b6f53b8007415c1320e714212d6d",
    seen:
      "2026-12-10 (54l; Kd's crossfit/Sumo Barbell Deadlift2, the reference the clip members will be shown is made from): the one woman, half turned, facing right, feet wide, green plates, words at the bottom left. " +
      "She is at the bottom gripping the bar as it begins (0 to 2.3 s), stands (2.6 to 3.3), lowers it to the floor and sets up there (3.6 to 6.9), stands (7.3 to 8.6), lowers it (8.9 to 12.5), stands (12.9 to 13.9) " +
      "and is lowering it again as it ends (14.2 to 15.1): played from 2.7 s, where she first stands, two pulls.",
  },
  {
    file: "movement-points/deadlift_sumo_3",
    movement: "deadlift",
    cut: [1.0, 8.1],
    replayOpen: {
      replays: ["uneven"],
      why:
        "54 (the squat's twins), when a sumo squat holding a weight between the legs is filmed: his pulls, the hips low, move as such a squat " +
        "does (knees 67 to 82 degrees, hips and knees 7 to 17 apart, the chest 46 to 48), and with pictures dropped unevenly his feet read still " +
        "and the squat counts his first. A backstop on the hands hanging below the hips was tried in 54l and taken out at its review: the sumo " +
        "squat's own research file holds a dumbbell or kettlebell between the legs, which it would have refused.",
    },
    person: "man, sumo deadlift, black vest, dark gym",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "fadfbe2b461f5f5e37caa7a15315706c727535f7159b998e6dcc466fb250bba0",
    seen:
      "2026-12-10 (54l; Kd's crossfit/Sumo Barbell Deadlift3): the one man, facing the phone and a little to his left, feet wide, other people far behind him; a player's red bar at the bottom from 4.4 s. " +
      "He is coming up from the floor as it begins (0 to 0.7 s), stands (1.0 to 1.3), lowers the bar to the floor (2.0 to 3.3), stands (3.6 to 4.3), lowers it (4.6 to 6.3), stands (6.6 to 7.3) and is lowering it as it ends (7.6 to 8.0): " +
      "played from 1.0 s, two pulls.",
  },
  {
    file: "movement-points/deadlift_sumo_4",
    movement: "deadlift",
    cut: [0.7, 8.8],
    person: "man, sumo deadlift, no shirt",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "2f84f341a6a27943cd46cbd491e62b78b664e720da322cff836af88fd07eabd9",
    seen:
      "2026-12-10 (54l; Kd's crossfit/Sumo Barbell Deadlift4): the one man, facing the phone, feet wide, green plates. A play button lies over him as it begins, the bar rising from the floor (0 to 0.3 s); he stands (0.7 to 1.3), " +
      "lowers the bar to the floor (1.7 to 3.3), stands (3.6 to 4.6), lowers it (5.0 to 6.6), stands (6.9 to 8.2) and is lowering it as it ends (8.6): played from 0.7 s, two pulls.",
  },
  {
    file: "movement-points/deadlift_sumo_5",
    movement: "deadlift",
    person: "woman, sumo deadlift, grey leggings",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "dc767b94db72f3fcf58fbbc14b02e24bfcf575993fdcbecd91ebc528b9fad990",
    seen:
      "2026-12-10 (54l; Kd's crossfit/Sumo Barbell Deadlift5): the one woman, half turned to the phone, facing her right, small in the picture, words across the bottom. She stands with the bar (0 to 1.7 s), lowers it to the floor (2.0 to 4.0), " +
      "stands (4.3 to 5.6), lowers it (5.9 to 7.9), stands (8.2 to 9.6) and is lowering it as it ends (9.9 to 10.5): two pulls.",
  },
  {
    file: "movement-points/deadlift_kettlebell",
    movement: "deadlift",
    person: "woman, kettlebell deadlift, red racks",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "41a70c83814f64a1c5ad04d638fc72846d0ece678dff8357632bf5a6e47549bc",
    seen:
      "2026-12-10 (54l; Kd's Kettlebells/Kettlebell Deadlift, the reference the clip members are shown was made from): the one woman, side on, facing right, small in the picture in a wide gym, a kettlebell held in both hands. " +
      "She stands as it begins, bends at the hips, the bell to the floor between her feet (0.3 to 2.4 s), stands (3.0 to 3.6), bends (3.8 to 5.8), stands (6.6 to 7.0), bends (7.2 to 9.2) and stands as it ends (9.6 to 10.1): three.",
    checked: {
      kinds: ["camera"],
      why:
        "54l, 2026-12-10: filmed by a hand that drifts 8 cm and turns 2.0 degrees over the 10 s, slowly, second by second; the deadlift reads the trunk's lean, which a slow slide does not turn, and a 2-degree turn moves by 2 degrees at most.",
    },
  },
  {
    file: "movement-points/fresh_deadlift_kettlebell_1",
    movement: "deadlift",
    cut: [0, 6.67],
    person: "woman, kettlebell deadlift, wooden floor",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "36493df4310bb39d8f8b1ce9430bf8ac6389b04103f270003b11561832495ccb",
    seen:
      "2026-12-10 (54l; Kd's Kettlebells/Kettlebell Deadlift1, to the picture before it flashes white): the one woman, side on, facing right, a kettlebell held in both hands, words at the top left, a play button over her as it begins. " +
      "She stands (0 to 1.7 s), bends at the hips, the bell nearly to the floor (2.0 to 3.6), stands (4.3 to 5.6) and is bending again (5.9 to 6.67): one. The picture flashes white from 7.7 to 8.2 s in the middle of her second, " +
      "which a phone never does: the rest is a set of its own (below).",
  },
  {
    file: "movement-points/fresh_deadlift_kettlebell_1",
    movement: "deadlift",
    cut: [9.3, 13.8],
    person: "woman, kettlebell deadlift, wooden floor",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "36493df4310bb39d8f8b1ce9430bf8ac6389b04103f270003b11561832495ccb",
    seen:
      "2026-12-10 (54l; Kd's Kettlebells/Kettlebell Deadlift1, after the white flash): the same woman coming up from the bottom of her second (9.3 to 9.6 s), standing (9.6 to 10.9), bending (11.2 to 13.2) and back up as it ends (13.5): one.",
  },
  {
    file: "movement-points/fresh_deadlift_kettlebell_2",
    movement: "deadlift",
    person: "man, kettlebell deadlift, blue shorts",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "d24f8cc6abbc211381bccf4b625fc73ddb079b07fce5c89c41fc8044fde0600a",
    seen:
      "2026-12-10 (54l; Kd's Kettlebells/Kettlebell Deadlift2): the one man, half turned to the phone, facing left, a kettlebell held in both hands, words at the top and the bottom, a play button over him at 1.0 to 1.3 s. " +
      "He stands (0 to 0.7 s), bends at the hips, the bell to the floor (1.0 to 2.6), stands (3.0 to 3.6), bends (4.0 to 5.3) and stands as it ends (5.6): two.",
  },
  {
    file: "movement-points/fresh_rack_pull_barbell",
    movement: "deadlift",
    cut: [3.1, 8.1],
    person: "man, rack pull, grey T-shirt",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "09fadc379949d613d3af46ef82fdd57070fc8a85bf03622f3ba59c890a67316b",
    seen:
      "2026-12-10 (54l; Kd's Straight barbell/Barbell Rack Pull1, the reference the clip members are shown was made from, filmed by a hand from his front left and a little above): the one man at a rack, yellow and blue plates. " +
      "He stands as it begins (0 to 1.0 s), lowers the bar to the pins at his knees (1.3 to 3.0), stands (3.3 to 4.0), lowers it (4.3 to 6.0), stands (6.3 to 6.9) and is lowering it (7.3 to 7.9) as the video jumps to another take at 8.13 s. " +
      "Played from 3.1 to 8.1 s, where the camera only drifts: one.",
    checked: {
      kinds: ["camera"],
      why:
        "54l, 2026-12-10: in the part played the hand drifts 10 cm over 5 s, slowly, never turning 2 degrees; the deadlift reads the trunk's lean, which a slow slide does not turn. Before 3.07 s the camera slides up to 16 cm a second, " +
        "and the part played starts after it.",
    },
  },
  {
    file: "movement-points/rack_pull_barbell_2",
    movement: "deadlift",
    cut: [1.2, 9.0],
    person: "man, rack pull, green floor",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "4de5100bc2554fb042f7e0e2ea31fe6090a8e6b0a3ecd82820e77767366a0e4b",
    seen:
      "2026-12-10 (54l; Kd's Straight barbell/Barbell Rack Pull2): the one man facing the phone in a rack with blue uprights, a green floor. He is bent over the bar on the pins as it begins, a play button over him at 0.7 to 1.0 s, " +
      "stands (1.3 to 2.6), lowers the bar to the pins at his knees (3.0 to 5.6), stands (5.9 to 7.3) and is lowering it as it ends (7.6 to 8.9): played from 1.2 s, where he first stands, one.",
  },
  {
    file: "movement-points/deadlift_snatch_grip_pvc_1",
    movement: "deadlift",
    cut: [0, 4.4],
    person: "man, PVC snatch-grip deadlift, black T-shirt",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "19aa867dec38857966b71e43793034c52dd91004b0f497e0fd8335242e04e915",
    seen:
      "2026-12-10 (54l; Kd's crossfit/PVC Snatch-Grip Deadlift, the reference the clip members will be shown is made from): the one man, side on, facing right, a pipe in a wide grip, a word at the bottom left. " +
      "He is bent over the pipe as it begins, a play button over him (0 to 1.0 s), stands (1.3 to 2.3), bends at the hips, the pipe below his knees (2.6 to 3.6), and stands (4.0 to 4.3) before the video jumps to the player's end screen at 4.43 s: " +
      "played to 4.4 s, one.",
  },
  {
    file: "movement-points/deadlift_snatch_grip_pvc_2",
    movement: "deadlift",
    cut: [2.5, 7.6],
    person: "woman, PVC snatch-grip deadlift, red leggings",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "2141e213bee3d765cd08aede13eb72f041c48fae1d6b627abe0054b79d0a57b9",
    seen:
      "2026-12-10 (54l; Kd's crossfit/PVC Snatch-Grip Deadlift2): the one woman, facing the phone, a pipe in a wide grip, words at the bottom left. She is bent over as it begins, a play button over her (0 to 2.3 s), " +
      "stands (2.6 to 4.3), bends at the hips, the pipe below her knees (4.6 to 6.9) and stands (7.25 to 7.55) as the picture darkens to black (7.6 to 8.2): played from 2.5 to 7.6 s, one.",
  },
  {
    file: "movement-points/romanian_deadlift_barbell",
    movement: "deadlift",
    person: "woman, barbell Romanian deadlift, white room",
    view: "side",
    reps: null,
    sets: false,
    under: {
      "kettlebell-snatch": { told: SNATCH_LOSES("the picture fades to white at 5.9 s as she bends again") },
      swing: {
        told:
          "54t-i: the picture fades to white at 5.9 s as she bends again, and the swing, whose drive is the trunk's lean, has begun a rep: the body lost before it " +
          "is back up, it is told \"Keep your whole body in view.\", as any rep the camera loses is, and counted 0.",
      },
    },
    seen:
      "2026-12-10 (54l; Kd's Straight barbell/Barbell Romanian Deadlift1, the reference the clip members are shown was made from): the one woman, side on and a little to the phone, facing right, filmed by a hand. " +
      "She is at the bottom as it begins (0 to 1.7 s), stands (2.0 to 4.0) and is bending again (4.3 to 5.6) as the picture fades to white (5.9): no whole rep from standing, and the camera slides up to 11 cm a second (1.0 to 3.5 s). Reported, never judged.",
  },
  {
    file: "movement-points/fresh_romanian_deadlift_barbell_0",
    movement: "deadlift",
    person: "man, barbell Romanian deadlift, teal wall",
    view: "between",
    reps: null,
    sets: false,
    under: { "kettlebell-snatch": { told: SNATCH_LOSES("the picture fades to black from 12.2 s as he bends again") } },
    seen:
      "2026-12-10 (54l; Kd's Straight barbell/Barbell Romanian Deadlift): the one man, half turned to the phone, green plates, filmed by a hand that slides up to 11 cm a second three times (4.2 to 11.5 s). " +
      "He is bent over as it begins (0 to 2.6 s), stands (3.6 to 4.6), bends (5.0 to 7.0), stands (7.3 to 8.9), bends (9.2 to 10.6), stands (10.9 to 11.9) and is bending as it fades to black (12.2 to 13.5): reported, never judged.",
  },
  {
    file: "movement-points/fresh_romanian_deadlift_barbell_2",
    movement: "deadlift",
    cut: [0, 17.6],
    person: "man, barbell Romanian deadlift, grey T-shirt",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "438d115cddb6b87e71f03a5373f80025a09a7d8f8d18a2ce8d56783b3b27888b",
    seen:
      "2026-12-10 (54l; Kd's Straight barbell/Barbell Romanian Deadlift2): the one man, half turned to the phone, facing right, a barbell with black plates. He stands with it (0.4 to 4.0 s), bends at the hips very slowly, " +
      "the bar to below his knees (4.4 to 10.4), stands (11.2 to 14.0), bends (14.4 to 15.6), stands (16.0 to 16.4) and bends again (16.8 to 17.6) as the video jumps to another take at 17.67 s, him standing beside the bar on the floor: played to 17.6 s, two.",
    checked: {
      kinds: ["camera"],
      why:
        "54l, 2026-12-10: filmed by a hand that drifts 13 cm over the 17.6 s, under 1 cm a second, never turning 2 degrees; the deadlift reads the trunk's lean, which a slow slide does not turn.",
    },
  },
  {
    file: "movement-points/romanian_deadlift_dumbbell",
    movement: "deadlift",
    person: "man, dumbbell Romanian deadlift, black cap",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "b2b880bfeb4cda1cddfadc823b882905ed20370fefbc6ce76d6ab87a7ebce627",
    seen:
      "2026-12-10 (54l; Kd's Dumbbells/Dumbbell Romanian Deadlift2): the one man facing the phone, a dumbbell in each hand, a gym's name on the wall, a play button over him as it begins. " +
      "He stands (0 to 1.6 s), bends at the hips, the dumbbells to his shins (2.0 to 3.6), stands (4.0 to 5.2), bends (5.6 to 7.2) and stands as it ends (7.6): two.",
  },
  {
    file: "movement-points/fresh_romanian_deadlift_dumbbell_0",
    movement: "deadlift",
    person: "man, dumbbell Romanian deadlift, captions",
    view: "side",
    reps: 4,
    sets: true,
    sha256: "960da8f300886f86a8ec00725d57f1792165cc819dbc11f0fe1e8e015f17cc8f",
    seen:
      "2026-12-10 (54l; Kd's Dumbbells/Dumbbell Romanian Deadlift): the one man, side on, facing right, a dumbbell in each hand, captions over the top and the bottom. He stands (0 to 0.8 s), bends slowly at the hips (1.2 to 4.0), " +
      "stands (4.4 to 5.2), bends (5.6 to 9.2), stands (9.6 to 10.4), bends (10.8 to 14.0), stands (14.4 to 15.2), bends (15.6 to 19.2) and stands as it ends (19.6): four.",
    checked: {
      kinds: ["camera"],
      why:
        "54l, 2026-12-10: filmed by a hand that drifts 4 cm over the 19.7 s, never turning 2 degrees; the deadlift reads the trunk's lean, which a slow slide does not turn.",
    },
  },
  {
    file: "movement-points/fresh_romanian_deadlift_dumbbell_1",
    movement: "deadlift",
    person: "woman, dumbbell Romanian deadlift, teal leggings",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "26768fba2714d8abbb435c9652649d0dc47e89c7f1e2ba50a5cd0ef138f63ef5",
    seen:
      "2026-12-10 (54l; Kd's Dumbbells/Dumbbell Romanian Deadlift1, the reference the clip members are shown was made from): the one woman, side on, facing left, a dumbbell in each hand, words at the bottom left, " +
      "a play button over her at 0.4 to 0.8 s. She stands (0 to 0.8 s), bends at the hips (1.2 to 3.2), stands (3.6 to 4.4), bends (4.8 to 7.2), stands (7.6 to 8.8), bends (9.2 to 11.6) and stands as it ends (12.0): three.",
  },
  {
    file: "movement-points/fresh_romanian_deadlift_dumbbell_3",
    movement: "deadlift",
    person: "woman, dumbbell Romanian deadlift, green floor",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "80a94ffe057f120292adcdacaed6ab66af1859d27b0d536942457f0435947921",
    seen:
      "2026-12-10 (54l; Kd's Dumbbells/Dumbbell Romanian Deadlift3): the one woman, side on, facing right, a dumbbell in each hand, a green floor, a play button over her as it begins. " +
      "She stands (0 to 0.4 s), bends slowly at the hips (0.8 to 4.0), stands (4.4 to 5.2), bends (5.6 to 9.2) and stands as it ends (9.6): two.",
    checked: {
      kinds: ["camera"],
      why:
        "54l, 2026-12-10: filmed by a hand that drifts 7 cm over the 9.7 s, never turning 2 degrees; the deadlift reads the trunk's lean, which a slow slide does not turn.",
    },
  },
  // ── The pulls nearest a deadlift (54l's review, L6), from the folders of later jobs (54t): each pulls a weight from the floor or
  //    the thigh and then raises it with the arms; under the deadlift and every other movement each counts 0 and says nothing. Three
  //    more were measured and left out of the list for 54t: the squat counts Kd's Barbell Hang Power Clean1 and Barbell Power Snatch1
  //    once each, their catch a quarter squat, and tells his Dumbbell Power Clean1 "Go lower to count." (54l's handoff). Since 54t-ii the
  //    high pulls and the hang power cleans are each their own movement's, with the cleans (below). ──────────
  // ── The good morning (54l-ii), a movement of its own, with the 45-degree hip extension on it: Kd's Barbell Good Morning folder
  //    and his 45-Degree Hip Extension folder (measured 2026-12-10 as one movement: the hips fold while the knees stay nearly
  //    straight and the hands stay at the shoulders or the chest; standing in a good morning, the thighs resting on the bench's
  //    pad at about 45 degrees in a hip extension). Each video counted by eye from pictures three a second with their times, and
  //    drawn with the model's points (8 or 16 pictures, the one lifter followed in each). A rep is from the top, the hips open,
  //    the trunk bending forward at the hips, and back up to the top. ─────────────────────────────────────────────────────────
  {
    file: "movement-points/fresh_good_morning_1",
    movement: "good-morning",
    person: "man, good morning, black zip top",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "7d29b9ce0206ecfabd29ba0948a9e18f8a64fb8efd1710c80f9dfef690418d2d",
    seen:
      "2026-12-10 (54l-ii; Kd's Straight barbell/Barbell Good Morning1, the video the clip members are shown was made from): the one man, turned a little from facing the phone, facing left, a barbell across his " +
      "upper back, \"Good morning\" over the top. He stands, only just beginning to bow, his head a little lower than when he stands at the end, a play button over him (0 s), bends to the bottom (1.0 to 2.0) and stands (3.0 to 3.6) as it ends: one.",
  },
  {
    file: "movement-points/fresh_good_morning_2",
    movement: "good-morning",
    person: "man, good morning, green T-shirt",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "f0450127ae4c6c67c285919f4b2b37773f9a8eff5804c4168025cedd115d7b70",
    seen:
      "2026-12-10 (54l-ii; Kd's Straight barbell/Barbell Good Morning2, filmed from about where the clip stands the phone): the one man, turned a little from facing the phone, facing left, a barbell across his upper " +
      "back, a \"STUDIO\" sign and a green floor, a play button over him as it begins. He stands (0 to 0.3 s), bends (0.7 to 2.7), stands (3.7 to 5.0), bends (5.3 to 7.7), stands (8.7 to 10.0), bends (10.3 to 12.3) and " +
      "stands (13.0 to 13.6) as it ends: three.",
  },
  {
    file: "movement-points/good_morning_barbell",
    movement: "good-morning",
    person: "man, good morning, split screen",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "e4533196c8f3379c57c9a21ab9b230a543e1e336bcdea9f3a2006b653ed2c320",
    seen:
      "2026-12-10 (54l-ii; Kd's Straight barbell/Barbell Good Morning3): two views side by side, the left half a close-up of him from behind, the right half the whole man facing the phone, a barbell across his " +
      "upper back; the model follows the whole man on the right in all 16 pictures drawn. He stands (0 to 0.3 s, a play button), bends (0.7 to 1.7), stands (2.0 to 3.7), bends (4.0 to 5.3) and stands (6.0 to 6.6) " +
      "as it ends: two.",
  },
  {
    file: "movement-points/hip_extension_1",
    movement: "hip-extension",
    cut: [0.53, 6.37],
    person: "man, hip extension, cap and white vest",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "75514de76060146bfa829fbcb6172ef785dcc38462af7240a9f2a4b7b9e24238",
    seen:
      "2026-12-10 (54l-ii; Kd's Parallel-Bar Dip/45-Degree Hip Extension1, the video the clip members are shown was made from): the one man on a 45-degree bench, side on, facing left, a cap, green lines drawn " +
      "over his back and a green tick, the player's buttons over the top left as it begins. Another take until 0.53 s and from 6.40; played from 0.53, where he is rising from the bottom (0.53 to 1.3), at the top " +
      "(1.7 to 2.0), down (2.3 to 3.7), up (4.0 to 4.7), and down to the bottom as the part ends (5.0 to 6.3): one.",
  },
  {
    file: "movement-points/hip_extension_2",
    movement: "hip-extension",
    cut: [0.4, 6.57],
    person: "man, hip extension, cap and white vest",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "2e5b3ff91c68fcd74aa9ab5e4e49a969d23dad3480c08885640ccb8d6672e66f",
    seen:
      "2026-12-10 (54l-ii; Kd's Parallel-Bar Dip/45-Degree Hip Extension2): the same man on the same bench, side on, facing left, a purple curve drawn over his back and a green tick, a play button over him as it " +
      "begins (0 to 0.33 s). At the top (0 to 0.7 s), down (1.0 to 2.3), up (2.7 to 3.7), down (4.0 to 5.3) and up (5.7 to 6.3) as it ends: played from 0.4 s, where the play button has gone, two.",
  },
  {
    file: "movement-points/hip_extension_3",
    movement: "hip-extension",
    person: "man, hip extension, cap and white vest",
    view: "side",
    reps: 2,
    shows: ["leans_back_top"],
    sets: true,
    sha256: "1f12cf7492219ec1073550f9961e6749b7d05ed6ac8eaf957602b2b0f2153b2d",
    seen:
      "2026-12-10 (54l-ii; Kd's Parallel-Bar Dip/45-Degree Hip Extension3 wrong form, his wrong-form video): the same man on the same bench, side on, facing left, a red cross, a red patch over his lower back and " +
      "a red arrow at the top. At the bottom as it begins (0 to 0.7 s), up and on past a straight line, leaning back (1.3 to 2.0), down (2.3 to 3.3), up leaning back (4.0 to 4.7), down (5.0 to 6.3) and up " +
      "leaning back (7.0 to 7.8) as it ends: two, each top past a straight line.",
  },
  {
    file: "movement-points/hip_extension_4",
    movement: "hip-extension",
    person: "man, hip extension, red shorts",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "efeb08a5c361237567ca6f5729ef7a23c39bc94ea311ac3086e05b845f31594f",
    seen:
      "2026-12-10 (54l-ii; Kd's Parallel-Bar Dip/45-Degree Hip Extension4): the one man on a 45-degree bench, side on from a little behind, facing right, a dark vest and red shorts, a red and white gym, a play " +
      "button and the player's bar over him as it begins (0 to 0.4 s). At the top (0 to 0.7), down slowly to the bottom (2.0 to 3.7), up (4.0 to 6.3), down (6.7 to 9.0), up (9.3 to 11.0), down (11.3 to 13.0) and " +
      "up (13.3 to 14.4) as it ends: three.",
  },
  // ── The curl (54m-i), a movement of its own driven by each arm: Kd's eight curl folders, standing, seated, on an incline
  //    bench and at a preacher bench. Each video counted by eye from pictures three a second with their times, and drawn
  //    with the model's points (8 pictures, the one person followed in each). A rep is from the arm extended, the forearm
  //    rising as the elbow bends, and back down to the arm extended; a video that begins with the weight up, or ends on
  //    the way down, does not count that one. ────────────────────────────────────────────────────────────────────────
  {
    file: "movement-points/fresh_curl_barbell",
    movement: "curl",
    person: "man, bald, red shorts, barbell",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "fc7aa65c9ff74d2d454f7eea32d6eb75956f98e26688fb408f29c3578b44f234",
    seen:
      "2026-12-10 (54m-i; Kd's Straight barbell/Barbell Biceps Curl, the reference the clip members will be shown is made from; kept 2026-11-19 as " +
      "another movement's): side on, facing the picture's left, a play button, a green glow on the arm and a red arc drawn over the picture. The bar at " +
      "his thighs as it begins (0 s), curled to the shoulders (0.7 to 1.3 s), lowered to the thighs (2.3 to 3.0), curled (4.0 to 4.6) and lowered " +
      "(5.7); it ends on its way up again: two curls.",
  },
  {
    file: "movement-points/curl_barbell_1",
    movement: "curl",
    person: "man, black cap backwards, black vest, barbell",
    view: "between",
    reps: null,
    sets: false,
    seen: 
      "2026-12-10 (54m-i; Kd's Straight barbell/Barbell Biceps Curl1): the one man half turned towards the phone, his feet in view. The bar is up as it " +
      "begins, lowered to the thighs (1.3 to 1.9 s), curled up (2.5 to 2.9) and half way down as the video ends (3.9): no whole curl. Reported, never judged.",
  },
  {
    file: "movement-points/curl_ez_bar",
    movement: "curl",
    person: "man, black T-shirt, grey shorts, EZ bar",
    view: "side",
    reps: null,
    sets: false,
    sha256: "d872a56f8498d17bbbc2e0afc6d78361d037473e043d0b6f0111fdfed450caf5",
    seen:
      "2026-12-10 (54m-i; Kd's EZ curl bar/Standing EZ-Bar Biceps Curl; kept 2026-11-19 as another movement's): side on, facing the picture's right, a play " +
      "button over the first second. The bar at the thighs (0.3 s), curled (1.0 to 1.3), lowered (2.0 to 2.3), curled (3.0 to 3.3), lowered (4.0) and held at " +
      "the thighs to the end (5.9): two curls by eye. Reported, never judged: the camera follows him, drifting 10 cm over the first 4.2 s and sliding up to " +
      "10 cm and turning up to 2.4 degrees a second from 3.3 to 5.3 s (the video check).",
  },
  {
    file: "movement-points/fresh_curl_ez_bar_1",
    movement: "curl",
    person: "man, white T-shirt, green shorts, EZ bar",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "4fcc8e435fe42d960a7c2f2092d9ee3caadb73daf7fb81df2f2f0cadbb2b0085",
    under: {
      "high-pull": {
        replayOpen: {
          replays: ["passer-by at the bottom"],
          why:
            "54t-ii: with a passer-by in front as the bar is up, under the high pull one of his curls counts one: the passer-by hides his shoulders, and the shrug that " +
            "keeps a curl out of the high pull is read only where the camera sees it. No job yet, for Kd.",
        },
      },
    },
    seen: 
      "2026-12-10 (54m-i; Kd's EZ curl bar/Standing EZ-Bar Biceps Curl1; kept 2026-11-19 as another movement's): facing the phone, words along the bottom. " +
      "Curls at 0.9, 2.7, 4.5 and 6.3 s, the bar at the thighs between (1.8 to 2.1, 3.6 to 3.9, 5.1 to 5.7); the last ends with the video: three curls.",
  },
  {
    file: "movement-points/curl_ez_bar_2",
    movement: "curl",
    person: "man, blue cap, black vest, blue shorts, EZ bar",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "dd10c833943931800d4f61f566e802b30cd3480d3e36af9714cfd34aa36bae44",
    seen: 
      "2026-12-10 (54m-i; Kd's EZ curl bar/Standing EZ-Bar Biceps Curl2, the reference): side on, facing the picture's left, a green tick, the video's own " +
      "green lines drawn on his arm. Curls at 1.0 to 1.3, 3.7 to 4.3 and 6.7 to 7.3 s, the bar at the thighs between (2.0 to 2.7, 5.0 to 6.0) and at the end " +
      "(8.4): three curls.",
  },
  {
    file: "movement-points/curl_seated_dumbbell_1",
    movement: "curl",
    person: "man, cap, headphones, beard, dark top, seated",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "dd1bc8e9bf3f7a750182d2e01a2e4b3e8e73506bfcbf52f3c42130d0db853104",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Seated Dumbbell Biceps Curl correct, the reference): seated on an upright bench, side on, facing the picture's left, " +
      "a green tick and words at the bottom. Both dumbbells hang at his sides as it begins, curled (1.0 to 2.0 s), lowered (3.0 to 4.3), curled (5.3 to 6.0) " +
      "and lowered (7.0 to 7.7): two curls.",
  },
  {
    file: "movement-points/curl_seated_dumbbell_wrong",
    movement: "curl",
    person: "man, cap, headphones, beard, dark top, seated",
    view: "side",
    reps: null,
    sets: false,
    sha256: "8746ce1e802e967918768adf10a6f1fe2c83c24302b8670d6b2f18c7314865f9",
    seen:
      "2026-12-10 (54m-i; Kd's Dumbbells/Seated Dumbbell Biceps Curl wrong): the same man and bench, a warning sign and the words \"Most flexion is coming " +
      "from shoulder\": each curl swings the upper arms forward. Hanging as it begins, curled (1.3 to 1.9 s), lowered (2.7 to 3.5), curled (4.3 to 4.8), " +
      "lowered (5.6). Reported, never judged: the camera reads his upper arms moving 57 and 42 degrees in the two, so his first is past the curl's own line " +
      "(another movement, no word) and his second reads as a proper curl; the drift is a mistake the camera does not check (seated_dumbbell_curl.json says " +
      "why).",
  },
  {
    file: "movement-points/curl_incline_dumbbell_1",
    movement: "curl",
    person: "man, black cap, black vest, incline bench",
    view: "side",
    reps: null,
    sets: false,
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Incline Dumbbell Biceps Curlcorrect1): two takes: a close one with lines drawn on him (0 to 1.3 s), a fade, then a " +
      "wider one from 1.7 s whose camera moves until 3.5 s, and at 4.7 s a third take of him sitting upright. Reported, never judged.",
  },
  {
    file: "movement-points/curl_incline_dumbbell_2",
    movement: "curl",
    person: "man, incline bench, clean side view",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "41b6470c645f34fea16217dccce73c0248ebaa4980879492cfa7a60735f0903e",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Incline Dumbbell Biceps Curlcorrect2, the reference): lying back on an incline bench, side on, his head to the " +
      "picture's right. The dumbbells hang as it begins, curled (0.9 to 1.8 s), lowered (2.7 to 3.6), curled (4.8 to 5.1), lowered (6.3 to 6.9) and curled " +
      "again as it ends (8.1): two curls.",
  },
  {
    file: "movement-points/curl_incline_dumbbell_3",
    movement: "curl",
    under: {
      curl: {
        phoneOpen: {
          why:
            "Reported, never judged, on both (the pose model puts his forearm 60 to 70 degrees from hanging at the top of each curl, the " +
            "dumbbell at his shoulder): the laptop's reading tells none of his three curls anything, and since round one's \"curled up\" at " +
            "78 the phone's tells one to curl higher. No job yet: the pose model's reading of an incline curl's top (54m-i's handoff).",
          differences: [
            "the phone also says 7.3 s short (curled up)",
            "the coach says \"\" on the laptop, \"Curl all the way up to count.\" on the phone",
          ],
        },
      },
    },
    person: "man, bald, shirtless, incline bench, red gym",
    view: "side",
    reps: null,
    sets: false,
    sha256: "815d7d9a5298ea3cc6f685296519f99ee9ac82a9fa64e1ead30e701e1f98e9a3",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Incline Dumbbell Biceps Curlcorrect3): lying back on an incline bench, side on, a green arc and a green tick drawn " +
      "over him, a blue bar at the top. Hanging (0), curled (0.7 to 1.3 s), lowered (2.3 to 3.3), curled (4.3 to 4.7), lowered (5.7 to 6.3), curled (7.7 to " +
      "8.3) and lowered (9.3): three curls by eye. Reported, never judged: the pose model puts his forearm low at the top of each, " +
      "60 to 70 degrees from hanging where the pictures show the dumbbell at his shoulder, so his curls read as rises of 40 to 60 degrees.",
  },
  {
    file: "movement-points/curl_incline_dumbbell_5",
    movement: "curl",
    under: {
      curl: {
        phoneOpen: {
          why:
            "The picture holds the same man twice, one above the other. At the top of his third curl the phone's pose model reads his elbow nearly straight in 3D for half a second, his forearm at 68 to 76 degrees, so his curl reads as back down there and its second half as one more.",
          differences: [
            "the laptop counts 4, the phone 5",
            "the laptop says 10.3 s counted, the phone 7.7 s counted",
            "the phone also says 10.3 s counted",
          ],
        },
      },
    },
    person: "man, navy T-shirt, black trousers, incline bench",
    view: "side",
    reps: 4,
    sets: true,
    sha256: "ac6f6f21a080b109cfd8338d4fe7dc1e09ac04bcb0cad19cfce058244abe9ad9",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Incline Dumbbell Biceps Curlcorrect5): the same take twice, one above the other, with a drawn figure and green " +
      "marks; the model follows the upper one. Curls at 1.3 to 1.7, 4.7 to 5.3, 7.0 to 7.7 and 11.0 to 11.3 s, the arms hanging between: four curls.",
  },
  {
    file: "movement-points/curl_incline_dumbbell_6",
    movement: "curl",
    person: "man, maroon cap, white T-shirt, incline bench",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "7172d041a0cb422a57d2462218760162a35b5f76c7b71980d755ae827c3225f7",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Incline Dumbbell Biceps Curlcorrect6): lying back on an incline bench, side on, the video's own green lines on his " +
      "arm. Curled as it begins (0 to 0.3 s), lowered (1.7 to 2.3), curled (3.3 to 4.0), lowered (5.0 to 5.7) and curled again as it ends (7.0): one curl.",
  },
  {
    file: "movement-points/curl_incline_dumbbell_wrong",
    movement: "curl",
    person: "man, bald, shirtless, incline bench, red gym",
    view: "side",
    reps: null,
    sets: false,
    sha256: "24ebe0bdfac87de06ebc85e102d727d37ffd3ed82a64e0eac99fc22b3bb89f31",
    seen:
      "2026-12-10 (54m-i; Kd's Dumbbells/Incline Dumbbell Biceps Curlwrong form): the same man and bench as Curlcorrect3, a red arc and a red cross: each " +
      "curl swings the upper arm forward. Curled as it begins (0 to 1.7 s), lowered (2.7 to 3.0), curled (4.0 to 5.3), lowered (6.3 to 6.7), curled (7.7 to " +
      "8.7) and lowered (9.7). Reported, never judged: his upper arm swings forward past level, past the curl's own line (another movement, no word); the " +
      "drift is a mistake the camera does not check (incline_dumbbell_curl.json says why).",
  },
  {
    file: "movement-points/preacher_curl_ez_bar_0",
    movement: "curl",
    person: "man, sleeveless, grey shorts, preacher bench",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "49a6130aeab982bd74ff95fd1a8ad289daf26d8a0eabc249dbf832f7f043ed85",
    seen: 
      "2026-12-10 (54m-i; Kd's EZ curl bar/EZ-Bar Preacher Curl): seated at a preacher bench, half turned towards the phone, a play button over the first " +
      "second. The bar low, the arms extended, as it begins, curled (1.0 to 2.0 s), lowered (3.0 to 4.3), curled (5.0 to 5.7), lowered (6.7 to 7.7), curled " +
      "(8.3 to 9.3), lowered (10.3 to 10.7), curled (11.7 to 12.3) and lowered (13.0 to 14.0): four curls.",
  },
  {
    file: "movement-points/preacher_curl_ez_bar_1",
    movement: "curl",
    person: "man, khaki T-shirt, preacher bench, green floor",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "890cba1c53f6ea09de5352cea9169d0bdd6bdf1fd9e6b09cd9419519f1b74c36",
    seen: 
      "2026-12-10 (54m-i; Kd's EZ curl bar/EZ-Bar Preacher Curl1): seated at a preacher bench facing the phone, words at the bottom left. Curled as it begins " +
      "(0 to 1.3 s), lowered (2.3 to 3.3), curled (4.0 to 4.3), lowered (5.3 to 6.3), curled (7.0 to 7.3) and lowered (8.3): two curls.",
  },
  {
    file: "movement-points/preacher_curl_ez_bar_2",
    movement: "curl",
    person: "man, grey T-shirt, preacher bench, head out of the picture",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "7aa354022689ea29e1f78b1da0a5d8a78bfbd52c7448048286a0c358de69d3ee",
    seen: 
      "2026-12-10 (54m-i; Kd's EZ curl bar/EZ-Bar Preacher Curl2): seated at a preacher bench facing the phone, his head above the picture, a play button " +
      "over the first second. The bar low as it begins, curled (0.7 to 1.3 s), lowered (2.3 to 3.3), curled (4.0 to 4.7), lowered (5.7 to 6.3) and curled " +
      "again as it ends (7.3): two curls.",
  },
  {
    file: "movement-points/preacher_curl_ez_bar_3",
    movement: "curl",
    cut: [0, 4.2],
    person: "man, bald, shirtless, red preacher bench",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "8522053adc8da613593de10c55149da117cee29156c700b1eeac3b1a88908f1d",
    under: {
      "leg-raise": {
        told:
          "54q-i: played twice as slowly, one of his legs hidden by the bench and the other guessed, the thigh is read hanging and then 71 degrees up: " +
          "told \"Lift your legs higher to count.\" once, never counted; as filmed and under every other replay nothing is said.",
      },
    },
    seen: 
      "2026-12-10 (54m-i; Kd's EZ curl bar/EZ-Bar Preacher Curl3, the reference): side on at a red preacher bench, green lines and a white ball drawn beside " +
      "him. The bar low (0 to 1.0 s), curled (2.0 to 2.3), lowered (4.0); the video jumps to another take at 4.3 s, the bar up: played to 4.2 s, one curl.",
  },
  {
    file: "movement-points/preacher_curl_dumbbell_1",
    movement: "curl",
    person: "man, long hair, beard, black vest, red shoes, one arm",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "dcdf4e6464314445848e6478cea20deee64d1b8448a59504d9fffb6c4edcd28b",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Dumbbell Preacher Curl1, the reference): seated at a preacher bench facing the phone, curling one dumbbell with his " +
      "right arm, his left resting bent on the pad; a white box over the top left corner from 1.0 to 1.7 s and a fade to black at the end. Curled as it " +
      "begins (0.5 to 1.1 s), lowered (2.1 to 2.4), curled (3.5 to 4.0), lowered (5.1 to 5.3), curled (6.4 to 7.2) and lowered (8.3): two curls.",
    checked: { kinds: ["fade"], why: "Not a fade: a white box over the top left corner of the picture from 1.0 to 1.7 s, the room the same before and after it (8 pictures drawn); and the video fades to black over its last 0.2 s, the man still read." },
  },
  {
    file: "movement-points/preacher_curl_dumbbell_2",
    movement: "curl",
    under: {
      curl: {
        replayOpen: { replays: ["uneven"], why: "The video begins with him lowering the dumbbell and curling again at once, still at the bottom for about 0.13 s: with pictures dropped unevenly his first curl has no start, silently. A live set begins held still. No job yet (54m-i's handoff, for Kd)." },
        phoneOpen: {
          why:
            "The video begins with him lowering the dumbbell and curling again at once, his arm still at the bottom for 0.13 s on the phone's reading, where a set's start needs 0.2: the laptop's reading found a still moment on the way down, the phone's did not, and his first curl has no start. A live set starts held still (the camera screen asks it).",
          differences: [
            "the laptop counts 2, the phone 1",
            "the laptop says 2.1 s counted, the phone 5.8 s counted",
            "the phone does not say 5.6 s counted",
          ],
        },
      },
    },
    person: "man, glasses, black vest, red shorts, one arm",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "3adca32cc0e27179f0e172e17e9f7dcb2364bb0d5a32037804b609d21ed18856",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Dumbbell Preacher Curl2): leaning over a preacher pad side on, facing the picture's right, curling one dumbbell with " +
      "his right arm, his left resting on the pad. Lowering as it begins, the arm extended (1.1 to 1.9 s), curled (2.7 to 3.2), lowered (5.1 to 5.3), curled " +
      "(6.1 to 6.9) and lowered (8.3): two curls.",
    checked: { kinds: ["camera"], why: "The camera zooms up to 8% a second from 2.0 to 3.9 s and drifts 4 cm after: a zoom changes no angle the curl reads." },
  },
  {
    file: "movement-points/preacher_curl_hammer_1",
    movement: "curl",
    under: { curl: { replayOpen: { replays: ["chip's gap"], why: "The video begins with the dumbbell up and his arm turns at the bottom with no pause before his first curl: moved by the phone chip's gap, the counter finds no still moment there and that curl has no start, silently. A live set begins held still. No job yet (54m-i's handoff, for Kd)." } } },
    person: "man, long hair, beard, black vest, red shoes, one arm",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "ed2404a61fcccb8a9f2f6daf4b41409f3109eb7a7cc40766bd02dfedf6b34424",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Dumbbell Hammer Preacher Curl): the man of Dumbbell Preacher Curl1, at the same bench facing the phone, curling one " +
      "dumbbell thumb up with his right arm, his left resting on the pad. Curled as it begins (0 to 0.7 s), lowered (2.0 to 2.3), curled (3.0 to 4.0), " +
      "lowered (5.0 to 5.7), curled (6.3 to 7.3) and lowered (8.3): two curls.",
  },
  {
    file: "movement-points/preacher_curl_hammer_2",
    movement: "curl",
    under: { curl: { replayOpen: { replays: ["15 a second", "8 a second", "uneven", "faster"], why: "The video begins mid-set, the dumbbell up, and his arm turns at the bottom with no pause before his one curl: at 30 pictures a second the counter finds him still there, with fewer pictures, pictures dropped unevenly or the curl done faster it does not, and the curl has no start, silently. A live set begins held still. No job yet (54m-i's handoff, for Kd)." } } },
    person: "man, red T-shirt, one arm",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "3121e9a2ee62d1a3110385ffeaf61e5581d8bf4d1ab5b25668f96940218ed437",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Dumbbell Hammer Preacher Curl2, the reference): leaning over a preacher pad, three quarters to the phone, facing the " +
      "picture's left, curling one dumbbell thumb up with his right arm, his left resting on the pad. Curled as it begins (0.7 to 1.0 s), lowered (2.3 to " +
      "2.7), curled (3.3 to 4.0) and lowered (5.0): one curl.",
  },
  {
    file: "movement-points/preacher_curl_cable_1",
    movement: "curl",
    cut: [1.1, 7],
    person: "man, grey long sleeves, beard, cable",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "45ab771c7e57b7960e29cf5539167003cd5b71f9db3df7209096e443605d213e",
    seen:
      "2026-12-10 (54m-i; Kd's Dumbbells/Cable Preacher Curl1): seated at a preacher bench, a cable from a low pulley in front of him, half turned. The arms " +
      "extended (0 to 2.7 s), curled (3.3 to 4.0), lowered (5.0 to 6.0), curled (6.8 to 7.4) and half way down as it ends (8.4): played from 1.1 s, past the " +
      "camera's first slide, to 7.0 s, before the picture changes from 7.1 s: one curl.",
    checked: { kinds: ["camera"], why: "After its first second the hand-held camera drifts 13 cm over 6 s, about 2 cm a second, under the angles the curl reads." },
  },
  {
    file: "movement-points/preacher_curl_cable_2",
    movement: "curl",
    person: "woman, short fair hair, blue top, cable",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "40a9af3bf091b45ae39d6a8d4b964fd6d7deff4d3f79808ec9395be3b1ebed7b",
    seen: 
      "2026-12-10 (54m-i; Kd's Dumbbells/Cable Preacher Curl2, the reference): seated at a preacher bench, from her front left about 45 degrees and close, " +
      "her hips below the picture, a play button over the first second. The arms extended (0 to 0.3 s), curled (1.0 to 2.3), lowered (3.3 to 4.3), curled " +
      "(5.0 to 6.3) and lowered (7.3): two curls.",
  },
  {
    file: "body-points/bicep_curl_reference",
    movement: "curl",
    person: "man, Kd's bicep curl reference",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "ce6f8351f78f82755f174841d19e5aa34b5658a54f4da66fac2008056fc2b49d",
    seen: 
      "2026-12-10 (54m-i; Kd's bicep curl reference, kept 2026-11-16): side on, his feet below the picture. The dumbbell hangs (0.7 to 1.7 s), curled (2.7 to " +
      "3.0), lowered (4.3 to 4.7), and curled again as it ends (5.7): one curl.",
  },
  // ── The triceps extension (54m-ii), a movement of its own driven by each arm: Kd's three triceps folders, overhead (seated and
  //    standing), on an incline bench and lying on a flat bench. Each video counted by eye from pictures three a second with their
  //    times, and drawn with the model's points (8 pictures, the one person followed in each). A rep is from the arm extended, the
  //    upper arm raised, the forearm lowered behind the head or towards the forehead as the elbow bends, and back up to the arm
  //    extended; a video that begins with the weight lowered, or ends on the way down, does not count that one. ──────────────
  {
    file: "movement-points/triceps_overhead_dumbbell_2",
    movement: "triceps-extension",
    person: "woman, maroon top, white trousers, standing",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "409593122d59ba89bc8cc77248284cdb2c0d6b51cff7f2a03eddc580d788f47a",
    seen:
      "2026-12-12 (54m-ii; Kd's Dumbbells/Dumbbell overhead Triceps Extension2, the source of the standing clip members will be shown): standing, " +
      "side on, facing the picture's left, one dumbbell in both hands; the right half of a comparison video, its word \"DIFFERENCE\", a triceps " +
      "picture and ticks along the top, her feet below the picture. Arms straight overhead (0 to 1.0 s), lowered behind her head (1.7 to 3.3), " +
      "up (4.0 to 4.7), lowered (5.3 to 6.7) and up (7.0 to 7.7) as it ends: two.",
  },
  {
    file: "movement-points/triceps_overhead_dumbbell_3",
    movement: "triceps-extension",
    person: "woman, dark hair tied up, black top and leggings, seated",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "e9775fa1803f3d4081d7947d5b02c90bda50991534034911d99c41a7a491a6d3",
    seen:
      "2026-12-12 (54m-ii; Kd's Dumbbells/Dumbbell overhead Triceps Extension3, the source of the seated clip): seated on a flat bench, half " +
      "turned, facing the picture's right, one dumbbell in both hands. Lowered behind her head as it begins (0 to 1.7 s), up (2.0 to 3.3), " +
      "lowered (4.3 to 5.0), up (5.7 to 6.7), lowered (7.7 to 8.3), up (8.7 to 10.3), lowered (11.0 to 11.7) and up (12.3 to 12.7) as it ends: " +
      "three.",
  },
  {
    file: "movement-points/triceps_overhead_dumbbell_1",
    movement: "triceps-extension",
    person: "man, black cap, black T-shirt, seated, from behind",
    view: "front",
    reps: null,
    sets: false,
    sha256: "8f6f08e240fc662f538c4044483e09917b7bc86c3283885299f4fbd41ceb5715",
    seen:
      "2026-12-12 (54m-ii; Kd's Dumbbells/Dumbbell overhead Triceps Extension1): seated on an upright bench, filmed from behind, words over his " +
      "back. Reported, never judged: the video check finds the camera drifting 5 cm and zooming, the man growing 24% in the picture over the " +
      "7.3 s, and the pose model finds nobody in 52 of its 221 pictures, at each bottom, the dumbbell behind his head.",
  },
  {
    file: "movement-points/triceps_incline_dumbbell_1",
    cut: [0.4, 7.98],
    movement: "triceps-extension",
    person: "man, navy T-shirt and shorts, blue bench",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "c066d340166db0219318263cbf5a5b8f4f0d3ecf9884653b0e5c1b5050e81c42",
    under: {
      "reverse-crunch": {
        told:
          "54q-i: lying back on an incline bench with the arms overhead, and somebody passing in front as he moves, his hips are read to close 21 degrees: told \"Curl your hips " +
          "off the bench to count.\" once, never counted; as filmed and under every other replay nothing is said.",
      },
    },
    seen:
      "2026-12-12 (54m-ii; Kd's Dumbbells/Incline Dumbbell Triceps Extension1): on an incline bench, side on, his head at the picture's right, " +
      "a play button over him as it begins (0 to 0.4 s). Arms straight up (0), lowered beside his head (0.7 to 2.0), up (2.3 to 3.0), lowered " +
      "(3.7 to 4.7), up (5.0 to 5.3), lowered (6.0 to 7.0) and up (7.7) as it ends: three. It is played from 0.4 s, after the play " +
      "button, which the pose model reads as his arm bent at 94 degrees in the first picture; at 0.4 s his arms are still nearly straight " +
      "(the elbow at 136 degrees), his first rep barely begun.",
  },
  {
    file: "movement-points/triceps_incline_dumbbell_2",
    movement: "triceps-extension",
    person: "man, white vest, close up",
    view: "side",
    reps: null,
    sets: false,
    sha256: "89f56e134bb0f9b50e90899dfe8b5d24e05e5533c98a1bf1c0a432271eb52b19",
    seen:
      "2026-12-12 (54m-ii; Kd's Dumbbells/Incline Dumbbell Triceps Extension2): an incline bench filmed close by a hand, mostly his arm and " +
      "head. Reported, never judged: the video check finds the camera moving, zooming and sliding for most of its 20 s, the clean part 8.2 to " +
      "10.2 s, and nobody in 53 pictures.",
  },
  {
    file: "movement-points/triceps_incline_dumbbell_3",
    cut: [0, 9.27],
    movement: "triceps-extension",
    person: "man, red T-shirt, black shorts",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "d0572227d037b3507708966b0110c740ba1d8634bfba7a8288ef772988afffbd",
    seen:
      "2026-12-12 (54m-ii; Kd's Dumbbells/Incline Dumbbell Triceps Extension3): on an incline bench, half turned to the phone, his head at the " +
      "picture's left, a play button as it begins; at 9.3 s the player's \"Up next\" screen (played to before it). Arms straight up (0.5 s), " +
      "lowered beside his head (2.0 to 2.7), up (3.5 to 4.0), lowered (5.0 to 5.3), up (6.0 to 6.4), lowered (7.3 to 7.7) and up (8.7 to 9.1): " +
      "three.",
  },
  {
    file: "movement-points/triceps_incline_dumbbell_4",
    movement: "triceps-extension",
    under: {
      "bench-press": {
        replayOpen: {
          replays: ["slower", "twice as slow"],
          why:
            "54n-i: under the bench press, the first lowering of his arms as the video begins (0.3 to 0.8 s, under the play button) " +
            "counts one press when done 1.5 or 2 times as slowly: its upper arms drop 39 degrees and its forearms stand 30.3 above " +
            "them at the bottom, at the line of \"forearms upright\" (30); as filmed it takes 0.47 s and is refused for its speed. A " +
            "line above it refused the phone's reading of the close-grip bench rep at its own clip's place (33.8). Never told anything.",
        },
      },
    },
    person: "man, beard, black T-shirt and shorts, red ball",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "537a65f0a5da7665006649c087fb0dc61aede6c33a3c7837dde2a1ff69571076",
    seen:
      "2026-12-12 (54m-ii; Kd's Dumbbells/Incline Dumbbell Triceps Extension4, the source of the clip members will be shown): on an incline " +
      "bench, three quarters from his right and a little above, his head at the picture's left, a play button over him as it begins (0 to " +
      "0.5 s). Arms straight up (0), lowered beside his head (0.7 to 1.3), up (2.0 to 2.7), lowered (3.7 to 4.3), up (4.7 to 5.3), lowered (5.7 " +
      "to 6.7) and up (7.3) as it ends: three.",
    checked: {
      kinds: ["camera"],
      why:
        "54m-ii, 2026-12-12: filmed by a hand that drifts 6 cm over the 7.7 s, under 1 cm a second, never turning or zooming past the check's " +
        "lines; the rules read the arms' and the trunk's angles, which a slide of the picture does not move, and the hips' place moves under 2 cm in a rep.",
    },
  },
  {
    file: "movement-points/triceps_extension_lying_ez",
    movement: "triceps-extension",
    under: {
      "triceps-extension": {
        open:
          "Counted 0 of 2, told \"Keep your upper body in view.\" at each bottom: the pose model finds nobody in the pictures where the " +
          "bar goes behind his head, side on (3.0 to 4.4 s, 6.9 to 8.3 s, from 10.4 s), so no rep is seen whole. Why is not known from his " +
          "videos: the same drawn man lowering the bar to his forehead, the plate over his face, is found throughout and counts 2 of 2 " +
          "(Lying EZ-Bar Triceps Extension wrong); only this video has a green disc drawn behind his head; no unpainted person side on " +
          "lowering behind the head is among them. Kd's ruling (2026-12-12): the lying extension is counted by hand, not offered on the " +
          "camera, until a real side-on video lowered behind the head shows the camera holds a person.",
        phoneOpen: {
          why:
            "The phone's own pose model loses him at each bottom too, and counts 0 as the laptop does; the two lose sight of him at " +
            "slightly different pictures, so the phone says \"Keep your upper body in view.\" at another moment than the laptop.",
          differences: ["the laptop says 5.9 s unseen (depth), the phone 9.4 s unseen (depth)", "the phone does not say 9.4 s unseen (depth)"],
        },
      },
    },
    person: "man, white T-shirt, black cap, lying, the arm painted",
    view: "side",
    reps: 2,
    sets: false,
    sha256: "6c32865a004f59ac104247c962ba87b19bee5449233afd557fbfb78bfcf90ee0",
    seen:
      "2026-12-12 (54m-ii; Kd's EZ curl bar/Lying EZ-Bar Triceps Extension correct, the source of the clip members will be shown; kept 2026-11 " +
      "as another movement's): lying on a flat bench, side on, his head at the picture's right, the bar seen end on, his upper arm painted green " +
      "with a dashed line, a green arc and a tick drawn over the picture, his legs out of it. The upper arms tilted back towards his head; the " +
      "bar lowered behind it, below the bench, as it begins (0 to 0.5 s), up (1.5), lowered (3.0 to 4.0), up (5.0 to 5.5), lowered (6.5 to " +
      "7.5), up (8.5 to 9.0) and lowered (10.0 to 10.5) as it ends: two. The pose model finds nobody in 108 of its 334 pictures, at each bottom, " +
      "his forearm across his face.",
  },
  {
    file: "movement-points/triceps_lying_ez_wrong",
    movement: "triceps-extension",
    person: "man, white T-shirt, black cap, lying, the arm painted",
    view: "side",
    reps: 2,
    sets: false,
    sha256: "db0012267870c1d02dc99e01c49d3612c6e6c73bf3789fe407258d366c7595ec",
    seen:
      "2026-12-12 (54m-ii; Kd's EZ curl bar/Lying EZ-Bar Triceps Extension wrong): the same drawn man and bench as the clip's source, his upper " +
      "arm painted red, a red arc and a cross drawn over the picture, a video player's black box over its top left now and then. The upper arms " +
      "held straight up and the bar lowered to his forehead, which his research file allows (\"arms vertical or tilted a few degrees back toward " +
      "your head\"; \"toward your forehead or just behind your head\"): none of its named mistakes. Up (1.0 to 1.5 s), lowered (2.7 to 3.7), up " +
      "(4.5 to 5.0), lowered (6.0 to 7.0), up (8.0 to 8.8) and lowered (10.0 to 10.5) as it ends: two. It sets no number: the pose model " +
      "finds nobody in 4 of its pictures.",
    checked: {
      kinds: ["fade"],
      why:
        "54m-ii, 2026-12-12: a video player's black box appears over the top left corner and goes (2.0 to 3.5 s, 6.5 to 7.0 s); the man, the " +
        "bench and the room never move: one take.",
    },
  },
  {
    file: "movement-points/triceps_lying_ez_1",
    cut: [0, 4.47],
    movement: "triceps-extension",
    under: {
      "triceps-extension": {
        replayOpen: {
          replays: ["chip's gap"],
          why:
            "The video begins at the bottom, and his arms are up for 0.3 s only before his one rep (1.7 to 2.0 s): moved by the phone " +
            "chip's own gap, the arm is never seen held still there, and the rep has no start, silently. A live set begins held still.",
        },
      },
    },
    person: "man, shirtless, dark hair, lying, EZ bar",
    view: "between",
    reps: 1,
    sets: false,
    sha256: "784d7e72fe4c9a8fb00ce9d3a67bd12c49bdaa40b23e93467069ce9cf3328212",
    seen:
      "2026-12-12 (54m-ii; Kd's EZ curl bar/Lying EZ-Bar Triceps Extension1): lying on an adjustable bench, filmed from beyond his head and a " +
      "little to his left, a play button and a tick as it begins, words along the bottom. The bar behind his head as it begins (0 to 1.0 s), up " +
      "(1.7 to 2.0), lowered behind his head (2.7 to 3.3) and up (4.0 to 4.3): one. At 4.5 s the video starts again (played to before it). It sets " +
      "no number: the pose model finds nobody in its first 21 pictures.",
  },
  {
    file: "movement-points/triceps_lying_ez_wrong_1",
    movement: "triceps-extension",
    person: "man, shirtless, dark hair, lying, EZ bar",
    view: "between",
    reps: null,
    sets: false,
    sha256: "4bb9a3167a190a89df809b4acd93b7301f5db1f6fd7205d941006ba90cfdf6a1",
    seen:
      "2026-12-12 (54m-ii; Kd's EZ curl bar/Lying EZ-Bar Triceps Extension wrong1): the same man, bench and phone place, a red cross as it begins. " +
      "The upper arms held straight up over his chest and the bar lowered to his forehead, which his research file allows, as the painted wrong " +
      "video: none of its named mistakes. Up (0 to 0.7 s), lowered (1.3 to 2.0), up (2.7 to 3.3) and lowered (4.0) as it ends: one. " +
      "Reported, never judged: the pose model finds nobody in its first two pictures and he begins lowering 0.8 s in, before the camera " +
      "has learnt his body and seen him held still at the top, as a live set begins; his second ends with the video, at the bottom.",
  },
  // ── The bench press (54n-i), a movement of its own: Kd's six bench press folders (flat, incline in two folders and decline
  //    barbell, decline dumbbell, the close-grip kettlebell floor press) and his two bench press clips of 2026-10-01, lying on a
  //    flat, incline or decline bench or on the floor, the arms pressing the weight up from the chest. Each video counted by eye
  //    from pictures three or four a second with their times, and drawn with the model's points (8 pictures, the one lifter
  //    followed in each, but where written). A rep is from the arms pressed up, the weight lowered to the chest or the upper arms
  //    to the floor, and back up; a video that begins with the weight lowered, or ends on the way down, does not count that one. ──
  {
    file: "movement-points/bench_flat_barbell",
    cut: [0, 6.13],
    movement: "bench-press",
    person: "man, black cap, white vest, flat bench in a rack",
    view: "front",
    reps: 0,
    sets: true,
    sha256: "d47bee64db210fbc0838cff9a0d82b315140462feb4725b3f1fa332b9e905567",
    seen:
      "2026-12-12 (54n-i; Kd's Straight barbell/Flat Barbell Bench Press, the source of the three flat grip clips members will be shown): on a " +
      "flat bench in a rack, filmed from the foot end and above, a mirror behind him, a play button over him as it begins. Its first take " +
      "(to 6.13 s) is all at the top: the bar held over his chest while his hands slide out along it, close grip (0 to 1.8 s), medium (2.0 " +
      "to 4.0) and wide (4.3 to 6.1), no rep.",
    under: {
      "triceps-extension": {
        told:
          "54n-i: played twice as slowly, his hands sliding out along the bar (0.6 to 0.8 s as filmed) tip his forearms 34 degrees from " +
          "upright with the bar still at the top, which the triceps extension reads as a rep short of its depth and tells \"Go lower to " +
          "count.\"; never counted, and as filmed or played 1.5 times as slowly told nothing.",
      },
    },
  },
  {
    file: "movement-points/bench_flat_barbell",
    cut: [6.25, 8.5],
    movement: "bench-press",
    person: "man, black cap, white vest, flat bench in a rack",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "d47bee64db210fbc0838cff9a0d82b315140462feb4725b3f1fa332b9e905567",
    seen:
      "2026-12-12 (54n-i; Kd's Flat Barbell Bench Press, its second take, from 6.17 s, the source of the close grip clip): the same man, bench " +
      "and phone place, words and a muscle drawing over the top. It holds one rep with each grip, close, medium and wide, each played as a set " +
      "of its own, since a set keeps one grip: close, the bar up (6.2 s), at his chest (7.5 to 7.9) and up (8.5): one, played to 8.5 s, " +
      "where his hands begin to slide out to the medium grip. Played from 6.25 " +
      "s, where both readings have him at the top: the phone's reading of the picture at 6.20 s, the take's first, throws his size 0.62 " +
      "times, and a set's first picture held as its start taught the lock that size.",
  },
  {
    file: "movement-points/bench_flat_barbell",
    cut: [8.7, 10.85],
    movement: "bench-press",
    person: "man, black cap, white vest, flat bench in a rack",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "d47bee64db210fbc0838cff9a0d82b315140462feb4725b3f1fa332b9e905567",
    seen:
      "2026-12-12 (54n-i; Kd's Flat Barbell Bench Press, the medium grip rep of its second take, the source of the medium grip clip): the bar " +
      "up (8.7 s), at his chest (9.2 to 9.9) and up (10.5 to 10.85): one.",
  },
  {
    file: "movement-points/bench_flat_barbell",
    cut: [10.85, 12.8],
    movement: "bench-press",
    person: "man, black cap, white vest, flat bench in a rack",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "d47bee64db210fbc0838cff9a0d82b315140462feb4725b3f1fa332b9e905567",
    seen:
      "2026-12-12 (54n-i; Kd's Flat Barbell Bench Press, the wide grip rep of its second take, the source of the wide grip clip): the bar up " +
      "(10.85 s), at his chest (11.2 to 11.9) and up (12.5), as the picture slowly widens over its last second: one.",
    checked: {
      kinds: ["camera", "fade"],
      why:
        "54n-i, 2026-12-12: no fade and no other take, the same man, bench and mirror in every picture (sheet drawn three a second); from " +
        "11.70 s to the end the picture widens 11% a second, which the check also reads as the room changing. The rules read the arms' " +
        "and the trunk's angles, which a zoom does not change, and the lock's size room (1.35) takes the 11% a second.",
    },
  },
  {
    file: "movement-points/bench_incline_barbell_1",
    cut: [0, 6.43],
    movement: "bench-press",
    person: "man, black T-shirt, incline bench in a rack, white wall",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "1148991bc346758ed972e81fa852e4c71f89057f197a5111fd5e31329d807e03",
    seen:
      "2026-12-12 (54n-i; Kd's Straight barbell/Incline Barbell Bench Press (with a suitable rack)1): on an incline bench in a rack, from his " +
      "front right and a little above, a play button as it begins and words at the bottom left. The bar up (0), at his chest (0.7 to 1.2 s), " +
      "up (1.6 to 2.3), at his chest (3.0 to 3.4), up (4.0 to 4.6), at his chest (5.2 to 5.6) and up (6.0 to 6.4): three. A blue card with " +
      "the maker's name follows at 6.5 s (played to before it).",
  },
  {
    file: "movement-points/bench_incline_barbell_2",
    movement: "bench-press",
    person: "man, teal vest, yellow incline bench",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "38c1a00eb8bc8f85562dd36b364420d9474b1b3ab1da69b75e601cf606b98eee",
    seen:
      "2026-12-12 (54n-i; Kd's Incline Barbell Bench Press (with a suitable rack)2, the source of the incline clip members will be shown): on " +
      "an incline bench with its own uprights, from his front right and a little above, his knees towards the phone, a play button over him " +
      "at 0.3 to 0.7 s. The bar up (0), at his chest (1.0 to 1.3 s), up (2.3 to 3.0), at his chest (4.0 to 4.3), up (5.0 to 5.7), at his " +
      "chest (6.7 to 7.0) and up (7.7 to 8.0): three.",
  },
  {
    file: "movement-points/bench_incline_barbell_3",
    cut: [0, 27.9],
    movement: "bench-press",
    under: {
      "bench-press": {
        phoneOpen: {
          why:
            "Reported, never judged (the model follows the coach behind the bench): in its slowed side-on take, close, his head behind " +
            "the plate, the phone's reading counts one press more than the laptop's (27.4 s), where the laptop's reads his elbows 154 at " +
            "the bottom.",
          differences: ["the laptop counts 2, the phone 3", "the phone also says 26.4 s counted"],
        },
      },
      "clean-and-jerk": {
        phoneOpen: {
          why:
            "54t-ii, reported, never judged (the model follows the coach behind the bench): under the clean and jerk, at 14.8 s, as the " +
            "model's points jump between him and the coach, the laptop's reading loses the hands at the top of a rep it had begun and says " +
            "\"Keep your whole body in view.\"; the phone's reading begins no rep there. Counted 0 on both.",
          differences: ["the phone does not say 14.8 s unseen (depth)"],
        },
      },
    },
    person: "man, olive T-shirt, incline bench, a coach behind",
    view: "front",
    reps: null,
    sets: false,
    sha256: "4f2b6d75cd052b98029f5e65e8a51c7160293cbe55165979fe0b7af850649010",
    seen:
      "2026-12-12 (54n-i; Kd's Straight barbell/Incline Barbell Bench Press): a coaching video of nine takes and fades, red captions over " +
      "him, presses slowed down, from his feet and then side on and close. Reported, never judged: from his feet a coach stands behind the " +
      "bench, and the model follows the coach's trunk with the lifter's legs in four of its eight pictures drawn. Played to before its last " +
      "take (27.93 s), which jumps from him lying side on to him seated from his feet: the sit-up read that jump as a sit-up.",
  },
  {
    file: "movement-points/bench_decline_barbell_1",
    cut: [0, 5.73],
    movement: "bench-press",
    under: {
      "bench-press": {
        open:
          "Counted 0 of 1, told nothing: filmed from above his head, as the bar comes down (0.83 to 1.6 s) the model's shoulders and arms " +
          "break from the lengths the body check learnt at the top, and it refuses them, so his one rep is never seen whole; his second is " +
          "cut off by the take change. Not the clip's source: the decline barbell clip is made from Decline Barbell Bench Press3.",
      },
    },
    person: "man, shirtless, dark hair, decline bench, dark gym",
    view: "between",
    reps: 1,
    sets: false,
    sha256: "6164a476123473fa4cac77570f9a0bf2e7b2daab956447113f667dfaa68d13db",
    seen:
      "2026-12-12 (54n-i; Kd's Straight barbell/Decline Barbell Bench Press (with a suitable rack)1), its first take: on a decline bench, " +
      "from above his head and to his left, a play button as it begins, a maker's name at the top right. The bar up (0 to 0.7 s), at his " +
      "chest (1.8 to 2.4), up (3.0 to 4.0) and lowered again (4.7 to 5.7) as the take ends: one. At 5.77 s a second take, side on and close, " +
      "the plates in front of him, where the model loses him (played to before it).",
  },
  {
    file: "movement-points/bench_decline_barbell_2",
    movement: "bench-press",
    person: "man, shirtless, red, decline bench in a rack",
    view: "between",
    reps: null,
    sets: false,
    sha256: "9a5ad47f513a8b2d1185f19545c94a0ef5c05b5eec7051ca42df78ea9b185dae",
    seen:
      "2026-12-12 (54n-i; Kd's Decline Barbell Bench Press (with a suitable rack)2): on a decline bench behind the uprights of a rack, from his " +
      "left and above his head, a man seated in the background. Reported, never judged: the video check finds the camera held by a hand, " +
      "sliding up to 16 cm a second from 3.2 to 6.4 s.",
  },
  {
    file: "movement-points/bench_decline_barbell_3_head",
    movement: "bench-press",
    person: "man, bald, shirtless, red bench, wooden floor",
    view: "front",
    reps: 4,
    sets: true,
    sha256: "5b857d48398c2bf8fda37e49c9266d55546821fa23496171925f3c515d0c795a",
    seen:
      "2026-12-12 (54n-i; the top half of Kd's Decline Barbell Bench Press (with a suitable rack)3, the source of the decline barbell clip members " +
      "will be shown; the video holds the same set filmed two ways, one above the other, cut apart on the laptop and never kept): on a decline " +
      "bench, from the head end and above, looking along him, green lines drawn on his arms. The bar up (0 to 0.7 s), at his chest (1.0 to " +
      "2.0), up (2.7 to 3.7), at his chest (4.3 to 4.7), up (5.7 to 6.0), at his chest (7.0 to 7.3), up (8.0 to 8.7), at his chest (9.3 to " +
      "10.0) and up (10.7): four.",
  },
  {
    file: "movement-points/bench_decline_barbell_3_side",
    movement: "bench-press",
    person: "man, bald, shirtless, red bench, wooden floor",
    view: "side",
    reps: 4,
    sets: true,
    sha256: "88383696dc4ff7f8107e5d57abfd4c916f9101818635e048824a676f03a80b5b",
    seen:
      "2026-12-12 (54n-i; the bottom half of Kd's Decline Barbell Bench Press (with a suitable rack)3, cut apart on the laptop and never " +
      "kept): the same set side on, his head at the picture's right, his legs above the picture, green lines drawn on his near arm. The bar " +
      "up (0 to 0.7 s), at his chest (1.7 to 2.2), up (2.7 to 3.3), at his chest (4.3 to 4.8), up (5.6 to 6.0), at his chest (7.0 to 7.6), " +
      "up (8.2 to 8.8), at his chest (9.7 to 10.3) and up (10.8): four.",
  },
  {
    file: "movement-points/bench_decline_dumbbell_1",
    cut: [2.1, 5.46],
    movement: "bench-press",
    person: "man, bald, shirtless, red bench, wooden floor",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "d6d12599953a739b8104ffa7eb80ad2847908f2788d68321d357e11b6fd09166",
    seen:
      "2026-12-12 (54n-i; Kd's 1 Dumbbells (continued)/Decline Dumbbell Bench Press1, the source of the decline dumbbell clip members will be " +
      "shown): on a red decline bench, from the head end and above, looking along him, a green tick and two green lines drawn on it. It " +
      "begins with the dumbbells coming down (0 to 0.3 s), at his chest (0.3 to 1.5) and up (2.0 to 2.6), then at his chest (3.5 to 4.5) and " +
      "up (5.0 to 5.3): one, played from 2.1 s, where he first holds them up, as a live set begins and as his clip is made (2.2 to 5.4 s).",
  },
  {
    file: "movement-points/bench_decline_dumbbell_2",
    cut: [0, 3.17],
    movement: "bench-press",
    person: "man, curly hair, grey long sleeves, decline bench",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "797b4a892e627b8721209629d70388e300a70ccc077ee1b548d959b6b6de40f7",
    seen:
      "2026-12-12 (54n-i; Kd's Decline Dumbbell Bench Press2): on a decline bench, from above his head and to his right, a play button as it " +
      "begins, a muscle drawing and a percentage at the top. The dumbbells up (0 to 0.4 s), at his chest (0.8 to 1.7), up (2.3 to 3.2): one. " +
      "At 3.20 s it jumps to a take marked \"40%\" in red that the video cuts off (played to before it).",
    under: {
      "triceps-extension": {
        told:
          "54n-i: played 1.5 times or twice as slowly, as he presses the dumbbells up from his chest (1.5 to 2.0 s as filmed) his forearms " +
          "lean 41 to 46 degrees from upright, and with his upper arms unread from above his head the triceps extension tells that " +
          "\"Keep your upper body in view.\"; never counted, and as filmed told nothing.",
      },
    },
  },
  {
    file: "movement-points/bench_decline_dumbbell_3",
    movement: "bench-press",
    person: "man, orange T-shirt, decline bench, blue floor",
    view: "between",
    reps: null,
    sets: false,
    sha256: "85f59bcacfccfd5f4b68a8ff8a0494f67c2604c35ac2b7115ec8061daffebbb9",
    seen:
      "2026-12-12 (54n-i; Kd's Decline Dumbbell Bench Press3): on a decline bench, from beside his head, a play button as it begins. Reported, " +
      "never judged: the camera is held by a hand, sliding up to 9 cm a second and turning up to 3.8 degrees a second from 0.37 to 2.27 s.",
  },
  {
    file: "movement-points/floor_press_kettlebell_0",
    movement: "bench-press",
    person: "man, beard, black top, floor, white room",
    view: "side",
    reps: 4,
    sets: true,
    sha256: "8a62ae167aaf00f7cac2dac968b69c329f511229b1c13831466958179187676d",
    seen:
      "2026-12-12 (54n-i; Kd's Kettlebells/Close-Grip Kettlebell Floor Press, the source of the floor press clip members will be shown; " +
      "measured 2026-11-24 as another movement): lying on the floor side on, knees bent and feet flat, his head at the picture's right, a " +
      "player's buttons as it begins. The bell up (0 to 0.7 s), down, his upper arms on the floor (1.3 to 2.0), up (2.3 to 3.0), down (3.7 " +
      "to 4.3), up (4.7 to 5.0), down (5.7 to 6.3), up (6.7 to 7.3), down (8.0 to 8.3), up (8.7 to 9.3) and lowering (9.7) as it ends: four.",
  },
  {
    file: "movement-points/floor_press_kettlebell_1",
    movement: "bench-press",
    under: {
      "bench-press": {
        open:
          "Counted 0 of 3, told nothing: side on, at each bottom his upper arms point at the phone, the picture refuses them and the 3D " +
          "points read them 25 to 50 degrees above level, so each press reads as small dips of 17 to 23 degrees and the elbows 138 to 173. " +
          "It sets no number. The floor press's clip source, side on with his upper arms along the floor, counts every rep.",
      },
    },
    person: "man, shirtless, grey trousers, pink bell",
    view: "side",
    reps: 3,
    sets: false,
    sha256: "a58d1936ffc98552f23bf8b9318efb84bdb60695347cc21a9c63aadc9a4190ef",
    seen:
      "2026-12-12 (54n-i; Kd's Close-Grip Kettlebell Floor Press1): lying on the floor side on, knees bent and feet flat, his head at the " +
      "picture's right, a pink bell held by its body in both hands. Up (0 to 0.3 s), down (1.0 to 1.7), up (2.3 to 2.7), down (3.7 to 4.3), " +
      "up (4.7 to 5.3), down (5.7 to 6.7) and up (7.0 to 7.3): three.",
  },
  {
    file: "movement-points/floor_press_kettlebell_2",
    movement: "bench-press",
    person: "woman, black top, grey leggings, floor, mat",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "d8216085f9036344035cdb41f535350e1d2ab6856e558b40c036986a402be278",
    seen:
      "2026-12-12 (54n-i; Kd's Close-Grip Kettlebell Floor Press2; measured 2026-11-24 as another movement): lying on a mat side on and a " +
      "little from her feet, knees bent and feet flat, her head at the picture's right, a play button as it begins. The bell up (0 to 1.3 s), " +
      "down, held on the floor (2.6 to 3.7), up (4.4 to 5.5), down (6.6 to 7.2) and up (7.8 to 8.4): two.",
  },
  {
    file: "body-points/barbell_bench_press_reference",
    movement: "bench-press",
    under: {
      "bench-press": {
        open:
          "Counted 0 of 4, told nothing: filmed low from his feet, the picture and the 3D points both read his trunk upright (0 to 1.7 " +
          "degrees), so to the camera he is a person pressing overhead, and \"lying back\" refuses every press. From there a lying press " +
          "and a standing one look alike; the flat bench clips stand the phone high at the foot of the bench.",
      },
    },
    person: "man, black T-shirt, flat bench, from his feet",
    view: "front",
    reps: 4,
    sets: false,
    seen:
      "2026-12-12 (54n-i; Kd's barbell bench press reference of 2026-10-01, measured 2026-11-18 as another movement): a man walks to the " +
      "bench in front of the phone and lies down (0 to 2 s), filmed from his feet, low; he takes the bar off the hooks and settles (2 to 7 s), " +
      "then the bar up (7.4 to 8.8), at his chest (9.6 to 10.6), up (11.2 to 12.0), at his chest (12.8 to 13.4), up (14.0 to 14.8), at his " +
      "chest (15.6 to 16.4), up (17.0 to 17.8), at his chest (18.6 to 19.2), up (20.0 to 21.4) and back on the hooks: four. It sets no number " +
      "(keptVideos.ts: his knees off the picture and his feet below it).",
  },
  {
    file: "body-points/dumbbell_bench_press_reference_head_end",
    cut: [7.0, 12.4],
    movement: "bench-press",
    person: "man, dark hair, white T-shirt, flat bench, dumbbells",
    view: "front",
    reps: 3,
    sets: false,
    seen:
      "2026-12-12 (54n-i; Kd's dumbbell bench press reference of 2026-10-01, measured 2026-11-18 as another movement, from 7.0 s): a flat " +
      "bench filmed from the head end, behind him, captions over him. After \"Instead...\", pressed with his elbows tucked (\"Press at a 45 ° " +
      "angle\"): up (7.0), at his chest (7.9 to 8.0), up (8.6 to 8.8), at his chest (9.8), up (10.4 to 10.6), at his chest (11.6) and up " +
      "(12.2): three. It sets no number (keptVideos.ts: the model marks his knees and feet hidden).",
  },
  {
    file: "body-points/dumbbell_bench_press_reference_head_end",
    cut: [1.7, 6.9],
    movement: "bench-press",
    person: "man, dark hair, white T-shirt, flat bench, dumbbells",
    view: "front",
    reps: 2,
    sets: false,
    seen:
      "2026-12-12 (54n-i; the same video to 6.9 s, \"Making This Dumbbell Chest Press Mistake\" and \"Elbows Flared at 90 °\"): pressed with his " +
      "elbows out to his sides. It begins at his chest (0.8 to 1.2 s); from 1.7 s, where he first holds them up: up (1.8 to 2.0), at his chest " +
      "(2.8 to 3.0), up (3.6 to 4.0), at his chest (4.8 to 5.0) and up (5.6 to 6.9): two.",
  },
  // ── The chest fly (54n-ii), a movement of its own: Kd's Decline and Incline Dumbbell Chest Fly folders, six men (1 Dumbbells
  //    (continued)), each counted by eye from pictures at 4 a second with the time printed on each, the model's points drawn on
  //    8 of them, 2026-12-22. An incline fly is seen from in front of the bench, past the feet: from behind it the bench hides him.
  {
    file: "movement-points/fly_decline_1",
    movement: "chest-fly",
    person: "man, black top, decline bench, brick wall",
    view: "front",
    reps: 1,
    sets: false,
    sha256: "b5692f12299e7c12e98f73d424e3c79f04e39e278febc8f57d548e68ec45b015",
    seen:
      "2026-12-22 (54n-ii; Kd's 1 Dumbbells (continued)/Decline Dumbbell Chest Fly1, the source of the decline fly clip members will be shown): " +
      "on a decline bench, from the head end and above, looking along him. The dumbbells up (0 to 0.8 s), out wide (2.1 to 2.7), up (3.8 to " +
      "4.4) and out wide (5.8 to 6.4) as it ends: one. It sets no number: the camera slides up to 16 cm a second from 0 to 1.67 s and drifts after.",
  },
  {
    file: "movement-points/fly_decline_2",
    movement: "chest-fly",
    person: "man, black vest, blue wrist wraps, decline bench",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "7a32b8b4e0c7a69d098b96ff0f1d2356a6876704b910a6dcad6e2f0755db49e7",
    seen:
      "2026-12-22 (54n-ii; Kd's Decline Dumbbell Chest Fly2): on a low decline bench, from above his head and to one side. Out wide as it " +
      "begins (0 to 0.3 s), up (1.3 to 1.8), wide (2.8 to 3.0), up (4.0 to 4.3), wide (5.0 to 5.5), up (6.2 to 6.5), wide (7.3 to 7.5), up " +
      "(8.2 to 8.5) and wide (9.3) as it ends: three. His elbows bend the most of the decline flies.",
  },
  {
    file: "movement-points/fly_decline_3",
    cut: [0, 5.0],
    movement: "chest-fly",
    under: {
      "triceps-extension": {
        told:
          "54n-ii: at 15 pictures a second and done twice as slowly, one forearm opening out reads as lowered 42 degrees of the triceps " +
          "extension's 43, his upper arms still high, and it tells that \"Go lower to count.\".",
        replayOpen: {
          replays: ["slower"],
          why:
            "Done 1.5 times as slowly that same forearm reads 43.1 and counts one: the triceps extension has no line on how far the elbows " +
            "bend, which a fly barely does (147 at the bottom). As filmed it counts none and says nothing. No job yet.",
        },
      },
    },
    person: "man, pink vest, decline bench in a rack",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "f6d8e203c7f27bc9d678d90e8258ef0115428872ad3ca87ba13b9714df101ff3",
    seen:
      "2026-12-22 (54n-ii; Kd's Decline Dumbbell Chest Fly3): on a decline bench inside a rack, its bar on the hooks above him, from the head " +
      "end, a play button over him as it begins. Up (0 s), wide (1.0 to 1.5), up (2.0 to 2.3), wide (3.3 to 3.5), up (4.3 to 4.5) and " +
      "lowering: two. His third is cut off just short of the top (6.67 s), so the set is played to 5.0 s.",
  },
  {
    file: "movement-points/fly_incline_1",
    cut: [0, 6.93],
    movement: "chest-fly",
    person: "man, shirtless, black shorts, dumbbell racks",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "455872daa9baa58b02f38bfe4c9acb1478bdc1e5a1983418742ce6eed879c747",
    seen:
      "2026-12-22 (54n-ii; Kd's Incline Dumbbell Chest Fly, his good-form video): on an incline bench, from in front, his legs below the " +
      "picture, a green tick and the dumbbells' path drawn in green. Up (0 s), wide (1.5 to 2.2), up (3.3 to 3.6), wide (5.5 to 5.8) and up " +
      "(6.8 to 6.9): two. At 6.97 and 14.33 s the same take begins again, so only its first round is played.",
    checked: { kinds: ["camera"], why: "The camera drifts 7 cm over the 6.9 s played, 1 cm a second, slowly and without turning: it changes no angle or width the fly reads." },
  },
  {
    file: "movement-points/fly_incline_2",
    movement: "chest-fly",
    person: "man, green T-shirt, cap, incline bench, green turf",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "bb042de2962ce8c7c861972a8d173160be4e60b6ac3f75fa9408b77f1bf8ff2e",
    seen:
      "2026-12-22 (54n-ii; Kd's Incline Dumbbell Chest Fly2): on an incline bench, from in front and a little to one side, his whole body in " +
      "the picture. Up (0 s), wide (1.5 to 2.0), up (3.2), wide (5.0 to 5.5), up (6.7), wide (8.7 to 9.0), up (10.2), wide (12.1 to 12.4) and " +
      "up (13.1): four.",
  },
  {
    file: "movement-points/fly_incline_wrong",
    cut: [6.47, 13.6],
    movement: "chest-fly",
    person: "man, shirtless, black shorts, dumbbell racks",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "f5f6b0a54729d89e5948e13fe3d361a9c1e3a35d7b66443945d75fe924b8801c",
    seen:
      "2026-12-22 (54n-ii; Kd's Incline Dumbbell Chest Fly wrong form, his wrong-form video): the same man on the same bench, a red cross and " +
      "the path drawn in red, his arms straighter than in his good-form video as they open. Up (6.5 s), wide (8.6 to 8.9), up (10.0 to 10.4), " +
      "wide (12.3 to 12.6) and up (13.5): two. At 6.47 s the same take begins again, from the top, where its first round began part way down. " +
      "Drawn large at its bottom, its elbows still bend 35 to 40 degrees, more than the research file's soft bend (15 to 30): a proper fly, so it " +
      "shows no mistake a line could be set from.",
    checked: { kinds: ["camera"], why: "The camera drifts 5 cm over the 7.1 s played, under 1 cm a second, slowly and without turning: it changes no angle or width the fly reads." },
  },
  {
    file: "movement-points/fly_incline_behind",
    movement: "chest-fly",
    under: {
      "chest-fly": {
        open:
          "Counted 0 of 2, told nothing: from behind the bench its back hides his body, and the pose model finds nobody in 162 of the 275 " +
          "pictures, cut close, upside down or asked for weaker guesses too (measured 2026-12-22). So an incline fly's phone goes in front of the bench.",
      },
    },
    person: "man, white T-shirt, incline bench, from behind",
    view: "front",
    reps: 2,
    sets: false,
    sha256: "3add638070e977af4c7ffbca8e1a2fa21d5116d94c0a16d69b3a24cbc745ab49",
    seen:
      "2026-12-22 (54n-ii; Kd's own incline_fly_original, the source of the incline fly clip members will be shown): on an incline bench, from " +
      "behind it. He sits back (0 to 0.5 s), the dumbbells up (1.0 to 2.5), wide (4.0 to 4.5), up (5.7 to 6.0), wide (7.5 to 8.0) and up (9.0): two.",
  },
  // ── The machine chest fly and the machine chest press (54n-iii), two movements of their own: Kd's Multi-Gym Chest Fly and Multi-Gym
  //    Chest Press folders, each counted by eye from pictures at 3 or 4 a second with the time printed on each, the model's points
  //    drawn on 8 of them, 2026-12-27. A rep starts the way the machine does: a fly from the arms open, a press from the hands at the
  //    chest. The fly is counted from in front alone: from the side the camera sees one arm go out and back, as in a press. ──────────
  {
    file: "movement-points/fly_machine_5",
    movement: "machine-fly",
    person: "man, white vest, blue trousers, machine fly",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "3c43ee1fd9d3f30e01b8e2f4b71025b5f59a36f7fc5a2ae4e1d864760d7105bc",
    seen:
      "2026-12-27 (54n-iii; Kd's Multi-Gym/Multi-Gym Chest Fly5, the source of the machine fly clip members are shown): sat at the machine, from in " +
      "front, his whole body in the picture. Arms open (0 s), hands together (0.8 to 1.1), open (2.0 to 3.2), together (4.0 to 4.3), open (5.3 " +
      "to 6.4), together (7.2 to 7.5) and open (8.5 to 8.8): three.",
    checked: { kinds: ["fade"], why: "From 2.3 s a small picture of another video lies over the ceiling at the top right; the man, the machine and the camera go on without a jump." },
  },
  {
    file: "movement-points/fly_machine_1",
    cut: [0, 8.0],
    movement: "machine-fly",
    under: {
      "machine-fly": {
        open:
          "Counted 0 of 1, told nothing: side on her far hand is hidden behind her, so how far apart the hands are is read nowhere. The machine " +
          "fly's phone stands in front, where its clip does.",
      },
    },
    person: "woman, brown leggings, machine fly",
    view: "side",
    reps: 1,
    sets: false,
    sha256: "13a85ca09c774ba1722effd902219d92efd6618522ed4d79f98ce07974f8ee36",
    seen:
      "2026-12-27 (54n-iii; Kd's Multi-Gym Chest Fly1): side on. Hands together (0 s), open (1.3 to 2.0), together (3.0 to 4.5), open (5.9 to 6.3) and " +
      "together (7.5 to 8.0): one from open to open. The video jumps to another take at 8.07 s.",
  },
  {
    file: "movement-points/fly_machine_2",
    cut: [0, 7.1],
    movement: "machine-fly",
    under: {
      "machine-fly": { open: "Counted 0 of 1, told nothing: side on, as the woman's (fly_machine_1): how far apart his hands are is read nowhere." },
      "seated-row": {
        open:
          "54o-i: counted 1: side on, his hands together out in front and one arm then opening, the camera sees one arm held out, its elbow closing and " +
          "coming back to the body, as a seated row's does; how far apart the hands are is read nowhere from there. Its hands meet higher than a row's, 75 to 80 " +
          "degrees from hanging against the row's 74, but the arm comes down past that line slowly enough to be read held out. No line tried parts them " +
          "without losing real rows. A pec machine used with Seated Row chosen; no job yet.",
      },
    },
    person: "man, white vest, black cap, machine fly",
    view: "side",
    reps: 1,
    sets: false,
    sha256: "ad0077e50b4fdc7851dfb22f9fe3809a3c17ad57e524a3da57b969ad4b73affe",
    seen:
      "2026-12-27 (54n-iii; Kd's Multi-Gym Chest Fly2): side on, his arm drawn over in green. Half open (0 s), hands together (0.5 to 1.7), open (3.0 " +
      "to 3.7), together (4.5 to 5.7) and open (7.0): one from open to open. The video jumps to another take at 7.13 s.",
  },
  {
    file: "movement-points/fly_machine_3",
    cut: [0, 1.7],
    movement: "machine-fly",
    person: "man, K-27 gym, machine fly",
    view: "side",
    reps: null,
    sets: false,
    sha256: "be37738ef8884a7d6c6b6e0b38f2d1fb36ecc90acfb717573ea5aabfa819c55b",
    seen: "2026-12-27 (54n-iii; Kd's Multi-Gym Chest Fly3): side on, 1.7 s of one opening, the camera zooming, then a whirl to him sitting with his hands down: no whole rep.",
  },
  {
    file: "movement-points/fly_machine_4",
    cut: [0, 2.5],
    movement: "machine-fly",
    person: "man, K-27 gym, machine fly",
    view: "side",
    reps: null,
    sets: false,
    sha256: "75f08f5af800488796a53833f58c4b674ee8a3bb498b9a4d7cb5b7791fdd4d69",
    seen: "2026-12-27 (54n-iii; Kd's Multi-Gym Chest Fly4): the same man side on, his hands together and one opening before the video jumps to another take at 2.53 s: no whole rep.",
  },
  {
    file: "movement-points/chest_press_machine_1",
    cut: [0.4, 7.4],
    movement: "machine-press",
    person: "man, black top, home multi-gym, machine press",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "a731aa457b516a712b7e1231b5208e0936602b546649686535e16ece835a1bf6",
    seen:
      "2026-12-27 (54n-iii; Kd's Multi-Gym Chest Press1): sat at a home multi-gym, from his front right, his whole body in the picture. Half way out as it begins, so it is played from " +
      "0.4 s, where his arms are out: out (0.4 to 0.7), hands at his chest (1.5 to 2.4), out (3.1 to 3.4), at his chest (4.4 to 5.0), out (5.8 to 6.4) and at his chest (7.1 to 7.4): two.",
  },
  {
    file: "movement-points/chest_press_machine_2",
    movement: "machine-press",
    under: {
      curl: {
        told:
          "54n-iii: done twice as slowly, one forearm rising from beside his chest as he pushes up and out reads as a curl 39 degrees up of the curl's 47, and it " +
          "tells that \"Curl all the way up to count.\". As filmed and under every other replay the curl says nothing. No job yet.",
      },
    },
    person: "man, white vest, black trousers, plate machine press",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "84b475b5d135a02d5b90d38eff537b4d39889b8d821d78eac32a4de47cb63f10",
    seen:
      "2026-12-27 (54n-iii; Kd's Multi-Gym Chest Press2): from low down at his front right, the handles going up as well as out. Hands at his chest (0 to " +
      "0.7 s), out (1.3 to 2.5), chest (3.5 to 5.0), out (5.6 to 6.4), chest (7.4 to 9.0), out (9.6 to 10.6), chest (11.7 to 13.2), out (13.6 to 14.7) and " +
      "chest (15.7): four. His first is easily lost (round one, L1): he rests 0.7 s before it, his far arm hidden, the near elbow read in 3D alone, 144 falling " +
      "to 81. As filmed all four count; with every point shaken 1 cm three do in 3 draws of 40, and with the phone 8 degrees or more further round.",
  },
  {
    file: "movement-points/chest_press_machine_3",
    cut: [6.0, 15.15],
    movement: "machine-press",
    person: "man, black T-shirt, white machine, machine press",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "534c17ebceede05144e290a6bc1185c283ed78a8cf340a30bc7f4c1d569e72b4",
    seen:
      "2026-12-27 (54n-iii; Kd's Multi-Gym Chest Press3, the source of the machine press clip members are shown): from his front right, his feet below the " +
      "picture. He talks, a play button over him, pushes once with open palms and then closes his hands (0 to 5.7 s), so it is played from 6.0 s, his hands at his " +
      "chest: out (6.7 to 7.5), chest (8.7 to 9.1), out (9.6 to 10.5), chest (11.8 to 12.4), out (12.8 to 13.8) and chest (14.7 to 15.15): three. A fourth is out at " +
      "15.6 to 16.1 s and not yet all the way back as the video ends.",
  },
  {
    file: "movement-points/chest_press_machine_4",
    cut: [0, 7.2],
    movement: "machine-press",
    under: {
      "machine-press": {
        open:
          "Counted 0 of 2, told nothing: almost straight in front of her, her arms point at the lens and her elbows read 125 to 141 degrees at the chest and 144 to " +
          "165 pushed out, a third of what the three pressers filmed from one side show. A line low enough for her counted a man's rests as presses. The machine " +
          "press's phone stands a little to one side, where its clip does.",
      },
    },
    person: "woman, black top, pink shoes, machine press",
    view: "front",
    reps: 2,
    sets: false,
    sha256: "8577f711df55716b2d5bb24052eb76c4f7198ea67f243badef4757bafe7ce4e6",
    seen:
      "2026-12-27 (54n-iii; Kd's Multi-Gym Chest Press4): nearly facing the phone, her elbows out at the height of her shoulders, a play button over her at the " +
      "start. Arms out (0 to 0.4 s), hands at her chest (1.3 to 2.1), out (2.8 to 3.3), chest (4.0 to 4.8), out (5.5 to 6.1) and chest (6.7 to 7.2): two. The " +
      "camera drifts 5 cm over them, and the video fades to a sign on the machine at 7.3 s.",
  },
  // ── The sit-up (52c-ii), floor work: Kd's weighted sit-ups and decline sit-ups (Weight plates/Weight-Plate Weighted
  //    Sit-Up, Parallel-Bar Dip/decline sit up), each a different person, counted by eye from 16 pictures drawn with the
  //    model's points. A sit-up is from lying back, up, and back down; a video that starts sat up does not count its first
  //    lying back, and a set may end sat up after its last sit-up (the movement's `lastRep`). ──────────────────────────
  {
    file: "movement-points/sit_up_plate_0",
    movement: "sit-up",
    person: "man, green turf, plate held up",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "95f54ecf94327105d6b406b451129d874b84a2bd427ee6174d4702fa763db541",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the one man, side on, his legs straight, the plate held up over him in each. He starts lying, then three sit-ups (the tops at 1.6, 4.8 and 8.0 s), and is lying again as it ends; a play button over him in the first second.",
  },
  {
    file: "movement-points/sit_up_plate_1",
    movement: "sit-up",
    person: "woman, blue gym, plate overhead",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "f32b3183ef8ecad24d7cf413aa97ce815ac3a63e8fca4e562a1e8ef4c16a7807",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the one woman, side on, her knees bent, in each. She lies until 1.2 s, then two sit-ups (the tops at 2.1 and 4.0 s), and is lying back as it ends at 4.8 s; a play button over her from 1.3 to 1.6 s.",
    checked: {
      kinds: ["camera"],
      why:
        "54j round one, 2026-12-03: filmed by a hand that drifts 4 cm over the 4.8 s, never turning 2 degrees: the posters and the rack " +
        "slide to the right (4.2 cm from the first picture to the last). Told Kd that day: he kept it setting numbers.",
    },
  },
  {
    file: "movement-points/sit_up_plate_2",
    movement: "sit-up",
    person: "man, grey top, GO ALL OUT",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "c91fb9ce8435d1bb528251aa7beb4a528bdaf67ad0f40ca3e9489f6032cc32dd",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the one man, side on, his knees bent, a plate at his chest, in each. He starts sat up and lies back (not a rep), then three sit-ups (the tops at 3.4, 5.3 and 8.1 s), and is still sat up after the third as it ends.",
  },
  {
    file: "movement-points/sit_up_plate_3",
    movement: "sit-up",
    person: "man, black top, mat on a wooden floor",
    view: "between",
    reps: 2,
    under: {
      "sit-up": {
        leftOutOpen: {
          count: 1,
          fewer: true,
          why:
            "54, once more sit-up videos filmed from the feet come: the only one of the five people filmed from his feet and turned, the picture " +
            "shortens his legs and his hips read 0.14 to 0.15 of a leg moved while he sits up, where the four filmed side on read at most 0.11, so " +
            "with his own video left out \"hips stay down\" is set at 0.15 (0.14 until 52e) and his first sit-up, 0.15, reads as another movement; " +
            "his second, 0.14, counts. With every person's numbers " +
            "(0.21) he counts 2 of 2, and a hip thrust's lowering, its hips dropping 0.24 or more, is never a sit-up.",
        },
      },
    },
    sets: true,
    sha256: "40a6a00d8713e6f02999ecadd65228dc55ec4c13e1c67429cddb9d413f18ba3c",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the one man, his feet towards the phone and turned to its left, in each. He starts sat up, the plate overhead, and lies back (not a rep), then two sit-ups (the tops at 3.6 and 6.2 s), and is lying as it ends.",
  },
  {
    file: "movement-points/decline_sit_up_1",
    cut: [2.9, 9.0],
    movement: "sit-up",
    person: "man, teal wall, decline bench",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "f5efa03d0ea3ad562170ba8f422d4d8d9135b491f497843611d57ba79fb8d46b",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points, and 4 more from 0 to 0.4 s: the one man on a decline bench, side on, his hands at his head, in each. It starts with him half way up and rising (not a rep), then he lies back at 2.9 s and does two sit-ups (the tops at 4.2 and 7.3 s), lying back as it ends. Played from 2.9 s, the first picture of him lying back, as a live set begins: held a second as every first picture is, a picture half way up reads as lying back already (his trunk 60 degrees and more from upright), and a rep would be counted that began before the video.",
  },
  {
    file: "movement-points/decline_sit_up_2",
    movement: "sit-up",
    person: "man, black cap, decline bench, muscle figure",
    view: "side",
    reps: null,
    sets: false,
    seen:
      "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the man on a decline bench in each, never the drawn muscle figure beside him; the video draws its own green arc and circles over his hips and shoulders. Reported, never judged: by the camera his trunk comes up 25 to 35 degrees from the bench in each, a decline crunch by Kd's research file's own measure (30 to 45 degrees of curl), and by eye his rises are hard to tell from one. " +
      "Looked at again 2026-12-09 (54k-iv): by the video's own drawn line from his hip to his shoulder he comes up about 60 degrees from " +
      "lying, two whole sit-ups from 2.2 to 9.2 s; the pose model puts his shoulders low, near his ribs (at 3.6 s 40 pixels of 256 below " +
      "them), so the camera reads 30 and counts 0. Kd, told so: \"LEAVE IT\".",
  },
  // ── The hip thrust (52c-ii), floor work: Kd's dumbbell, barbell and Smith machine hip thrusts, counted by eye from 16
  //    pictures drawn with the model's points. A hip thrust is from the hips low, up until the body is level, and back down.
  {
    file: "movement-points/hip_thrust_dumbbell",
    movement: "hip-thrust",
    person: "woman, white cap, dumbbell",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "9c332ba365d67cb9acc604028a0357f56092831a88a32960aa4ff699b84b684e",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the one woman, side on, her upper back on the bench, a dumbbell at her hips, in each; people walk about far behind her. Low until 2.1 s, then three hip thrusts (the tops at 3.2, 7.2 and 11.0 s), and low again as it ends.",
  },
  {
    file: "movement-points/hip_thrust_barbell",
    movement: "hip-thrust",
    person: "man, barbell, wooden platform",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "9b077f4e7ca15af72fd12a2adda4bcd39edc71148485f81c482a8f2c3fdca672",
    seen:
      "2026-11-24 (52c-ii), 16 frames drawn with the model's points, looked at again 2026-12-03 (54f): the one man in each, followed in every one, filmed from in front of his feet and above. He settles low, then three hip thrusts (the tops at 3.3, 6.0 and 8.9 s), and slides down off the bench to the floor as it ends. " +
      "Judged since 54f, when the hip thrust came to be counted by its hips opening (movements/hip-thrust.json): his hips' height on the picture is not given at the top of each thrust, from in front and above, but the angle at his hips is.",
    checked: {
      kinds: ["camera"],
      why:
        "54j, 2026-12-03: filmed by a hand that drifts 13 cm over the 10.7 s, about 1 cm a second, never turning 2 degrees; his hips' height " +
        "on the picture is read beside it. Told Kd that day: he kept it setting numbers.",
    },
  },
  {
    file: "movement-points/hip_thrust_smith_1",
    cut: [0, 8.2],
    movement: "hip-thrust",
    person: "woman, Smith machine, blue top",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "e4b38c8f0604fe3fcb9ddf066485e870b253f776e8a7b245c8ee47fc47a4e716",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the one woman in each, facing the phone, the Smith machine's bar on her hips. Two hip thrusts (the tops at 2.1 and 6.5 s), low between them and as it ends. " +
      "Looked at again 2026-12-03 (54f): the video jumps to another take for two pictures at 8.27 s (its frames 248 and 249, her " +
      "hips higher; a phone's live picture never does), so the set ends at 8.2 s, after her second thrust, sitting low.",
  },
  {
    file: "movement-points/hip_thrust_smith_2",
    movement: "hip-thrust",
    person: "man, Smith machine, Legend rack",
    view: "side",
    reps: null,
    sets: false,
    seen:
      "2026-11-24 (52c-ii), 16 frames drawn with the model's points: reported, never judged. The model loses the man in places (no body at 6.9 s, his legs alone at 2.3 s), a title runs over him from 2 s, and the video ends on a black card from 7.9 s: his thrusts cannot be told apart by eye in the pictures.",
    under: {
      "hip-thrust": {
        phoneOpen: {
          why:
            "None: a video reported, never judged. Counted by the angle at his hips since 54f, the laptop's reading of his first thrust " +
            "breaks off for longer than a break and decides nothing, the phone's does not, so the phone counts it where the laptop says it " +
            "could not see it.",
          differences: ["the laptop counts 1, the phone 2", "the laptop says 0.6 s unseen (depth), the phone 0.6 s counted"],
        },
      },
    },
  },
  // ── Holds (52c-ii): Kd's L-sits on the bars, timed by eye from 16 pictures drawn with the model's points (Parallel-Bar
  //    Dip/Parallel-Bar Tuck L-Sit: both clips are of the full L-sit, the legs straight), and his support hold, which is
  //    timed only (movements/support-hold.json says why). ──────────────────────────────────────────────────────────────
  {
    file: "movement-points/l_sit_bars_1",
    movement: "l-sit",
    person: "man, beanie, parallel bars",
    view: "side",
    reps: 0,
    held: [[0, 7.87]],
    sets: true,
    sha256: "00649cf9cd23c245ad4fa7fa421d1c6ef81cd8544fd4ce9ba7ce0ee7a3dd5666",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the one man, side on, in an L-sit on the bars in each, his legs straight out in front, from the first picture to the last (7.87 s); a play and pause button over him in places.",
    checked: {
      kinds: ["camera"],
      why:
        "54j round one, 2026-12-03: filmed by a hand that drifts 4 cm over the 7.9 s, never turning 2 degrees: the sign and the rack sit " +
        "lower at the end (3.8 cm from the first picture to the last). Told Kd that day: he kept it setting numbers.",
    },
  },
  {
    file: "movement-points/l_sit_bars_2",
    movement: "l-sit",
    person: "man, dip station, TikTok",
    view: "between",
    reps: 0,
    held: [[0, 3.1]],
    sets: true,
    sha256: "516d1a71c33de618423c339973044fd48cd315caf8faef905de930b11c0041fb",
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points and 6 more from 3.07 to 3.23 s: the one man in an L-sit on a dip station, turned half way, from the first picture to 3.10 s; at 3.13 s the video cuts to him in a support with his knees bent and hanging (\"Bent leg sit\"), to its end at 3.83 s.",
    checked: {
      kinds: ["take"],
      why: "54j, 2026-12-03: the cut at 3.13 s is the one seen above; the hold it times ends at 3.1 s, before it.",
    },
  },
  {
    file: "movement-points/support_hold_bars",
    movement: "support-hold",
    person: "man, parallel bars, text panel",
    view: "front",
    reps: 0,
    held: [[0, 6.7]],
    sets: false,
    seen: "2026-11-24 (52c-ii), 16 frames drawn with the model's points: the one man facing the phone in a support hold on the bars in each, his arms straight and his legs hanging, until 6.7 s; then he bends his elbows and steps down. A text panel beside him. Timed only, so it sets no number.",
  },
  // ── The squat jack (54b): Kd's two videos, each man standing up between jacks, as the squat jack is done (Kd, 2026-12-02:
  //    "why would they not stand up that is how squat jack is done after all"). ──────────────────────────────────────
  {
    file: "movement-points/squat_jack_1",
    movement: "squat-jack",
    person: "man, squat jack, turf",
    view: "front",
    reps: 5,
    sets: true,
    sha256: "6a63c04163999607bde7dd21030d011cdccf09621ac0055c9eb147188fab0e1b",
    seen: "2026-12-02 (54b), 16 frames drawn with the model's points (measured/squat_jack_1) and the first 1.6 s and last 1.2 s of the video: the one man, facing the phone a little turned, followed by the model's points in each; a poster of a man on the wall behind him. He stands with his feet together, jumps them out into a wide squat and jumps up as they come in, five times (dips from 0.3, 1.6, 2.9, 4.3 and 5.6 s of the video), and ends standing with his feet together.",
  },
  {
    file: "movement-points/squat_jack_2",
    // From his standing between the jack begun before the video and his first whole one, as the squat jumps are played
    // from their first upright picture (a live set begins with the person standing): he lands from each jack with his knees
    // already bending, and played whole his standing came from one picture, at 1.5 s, which 8 pictures a second never take.
    cut: [1.3, 7.4],
    movement: "squat-jack",
    person: "man, squat jack, bedroom",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "923371867622434ffbbda65d056d5d1e864b3d9d52ecb0f5183d1f623957ad20",
    under: {
      "squat-jump": {
        replayOpen: {
          replays: ["passer-by"],
          why:
            "54, with more squat jacks: the passer-by hides his feet from 4.1 to 4.5 s of the video, as they come together before his third " +
            "jack, so the narrowest the camera sees is where they stood on their way in and out, and the width they jump out to reads 0.10 at " +
            "the bottom, under the squat jump's line of 0.13 (\"feet stay in line\"); jumping up as his feet come in, the jack is counted as one " +
            "squat jump. As filmed, and under every other replay that must hold, his jacks count 0 under the squat jump (measured 2026-12-02).",
        },
      },
    },
    seen: "2026-12-02 (54b), 16 frames drawn with the model's points (measured/squat_jack_2) and the first 1.6 s and last 1.2 s of the video: the one man, half turned to the phone, followed by the model's points in each. The video starts with his feet already out, sinking into his first squat, a jack begun before it; played from 1.3 s, as he stands tall with his feet together after it (the pictures at 1.0 to 1.4 s show him so). Then four whole jacks, each from his feet together (dips from 1.6, 3.1, 4.6 and 6.2 s of the video), and he ends standing as his feet come in from the last.",
    checked: {
      kinds: ["camera"],
      why:
        "54j round one, 2026-12-03: in the part played, filmed by a hand that drifts 4 cm and turns 1.5 degrees over the 6.1 s: the " +
        "painting and the furniture on the right slide left. Told Kd that day: he kept it setting numbers.",
    },
  },
  // ── The arms do the rep while the legs stay still (54d, Kd's Weight plates/Weight-Plate Front Raise and Overhead Press):
  //    the front raise and the overhead press, each with its reference video (Front Raise2, Overhead Press3), the clip
  //    members are shown, side on (Kd, 2026-12-02). Measured 2026-12-02, 16 pictures drawn with the model's points, one
  //    person and a still camera in each; reps counted by eye from the pictures, a raise or press from the start position
  //    and back down to it. ──────────────────────────────────────────────────────────────────────────────────────────
  {
    file: "movement-points/front_raise_plate_2",
    movement: "front-raise",
    person: "woman, black top, green turf",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "d6d5e1da8802460feb0a028a4d12e05aa6b7df949748a0804b3c958d88dab99f",
    seen: "2026-12-02 (54d), 16 frames drawn with the model's points: the reference video. The one woman, side on, facing the picture's left, a play button over her in the first 0.8 s and a caption under her. The plate hangs at her thighs at the start; two raises to level and back to her thighs (the tops at 1.1 and 3.3 s), and a third reaches level as it ends at 5.6 s.",
  },
  {
    file: "movement-points/front_raise_plate",
    movement: "front-raise",
    person: "man, maroon top, wooden floor",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "09320d59c1f02496cd35bd1ce66f4c26df183db2a91281f6c87a3160b86ecc14",
    under: {
      "high-pull": {
        replayOpen: {
          replays: ["passer-by"],
          why: "54t-ii: with a passer-by in front, under the high pull his second raise, the plate to his chin with his elbows soft (134), counts one: the passer-by hides his shoulders, and their shrug is the line that keeps a raise or a curl out of the high pull, read only where the camera sees it (read always, it lost Kd's own high pulls played slower). No job yet, for Kd.",
        },
      },
      "front-raise": {
        leftOutOpen: {
          count: 2,
          replays: ["uneven"],
          why:
            "54, once more front raise people are filmed: with his own videos left out, \"hips stay\" is set from the other two at 0.06 of a leg, " +
            "and under uneven pictures his first raise reads 0.064 and is another movement, with no word. With every person's numbers it is " +
            "0.07 and he counts 3 of 3 under every replay; his proper raises read at most 0.064, and a squat filmed from the floor, hidden at " +
            "its bottom, 0.057, so no number from a source parts them yet (measured 2026-12-02).",
        },
      },
    },
    seen: "2026-12-02 (54d), 16 frames drawn with the model's points: the one man, half turned to the phone (facing the picture's left), the plate held at its top and bottom edges. It hangs at his hips at the start; three raises to about shoulder height and back (the tops at 2.0, 3.6 and 5.3 s), and a fourth reaches the top as it ends at 6.7 s. Play and sound buttons over the first 1.3 s.",
  },
  {
    file: "movement-points/front_raise_plate_3",
    cut: [1.65, 7],
    movement: "front-raise",
    person: "man, white cap, yellow plate",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "0302ff2919a1cc8b37eca0520d02b2f078f2aefa755a9efe0d1ee41e9cc76d56",
    under: {
      "high-pull": {
        replayOpen: {
          replays: ["passer-by", "passer-by at the bottom"],
          why: "54t-ii: with a passer-by in front, under the high pull one raise, the plate to his chin with his elbows soft (119 to 125), counts one: the passer-by hides his shoulders, and their shrug is the line that keeps a raise or a curl out of the high pull, read only where the camera sees it (read always, it lost Kd's own high pulls played slower). No job yet, for Kd.",
        },
      },
    },
    seen: "2026-12-02 (54d), 16 frames drawn with the model's points: the one man, half turned to the phone (facing the picture's left), a caption over his hips. The video starts with the plate raised (the model's arms not yet on it in its first picture) and lowers it to his thighs by 1.6 s, a rep begun before the video; played from 1.65 s, as his arms hang lowest after it (a live set begins with the person at the start position). Then three raises to shoulder height (the tops at 2.5, 4.7 and 6.4 s), the third lowered to his thighs as it ends at 7.0 s.",
  },
  {
    file: "movement-points/overhead_press_plate_3",
    movement: "overhead-press",
    person: "man, black cap, staircase",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "f93139931faed330538e80243cbe6102e1eecbaa7f18918414c16815b223e5cd",
    seen: "2026-12-02 (54d), 16 frames drawn with the model's points: the reference video. The one man, side on, facing the picture's left, a play button in the first 0.9 s. The plate at his chest at the start; three presses to straight arms and back to the chest (the tops at 1.5, 3.6 and 5.6 s), at the chest again as it ends at 6.4 s.",
  },
  {
    file: "movement-points/overhead_press_plate_1",
    movement: "overhead-press",
    person: "woman, half turned, plate press",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "5c3397dd50335b903dd9bd961476aa7f9852cd596523a2f8dfc978d4b83277ff",
    under: {
      "overhead-press": {
        leftOutOpen: {
          count: 1,
          replays: ["chip's gap"],
          why:
            "54, once more press people are filmed: with her own videos left out, \"hands level\" is set from the other two at 0.17 of a leg, " +
            "and under the phone's chip gap her first press reads 0.206 and is another movement, with no word. With every person's numbers it " +
            "is 0.24 and she counts 2 of 2 under every replay; a kettlebell halo, the movement it keeps out, reads 0.34 or more. Her research " +
            "file names the grip (9 and 3 or 10 and 2 o'clock) but no tip, so the line is not yet set from a source (measured 2026-12-02).",
        },
      },
    },
    seen: "2026-12-02 (54d), 16 frames drawn with the model's points: the one woman, half turned to the phone. The plate at her chest at the start; two presses overhead and back to the chest (the tops at 1.3 and 3.4 s), and a third reaches the top as it ends at 5.8 s.",
    checked: {
      kinds: ["camera"],
      why:
        "54j, 2026-12-03: filmed by a hand that moves and turns the whole video, up to 24 cm and 4.5 degrees a second, so which way is down " +
        "leans with it. Told Kd that day: he kept it setting numbers, and 54k-ii measures it beside the new press people.",
    },
  },
  {
    file: "movement-points/overhead_press_plate_2",
    movement: "overhead-press",
    person: "man, facing the phone, plate press",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "42abe4b6fd1e92903655526f916ef9a425296ea6e6c0ad3858cd25ff4f1df928",
    seen: "2026-12-02 (54d), 16 frames drawn with the model's points: the one man, facing the phone. The video starts with the plate overhead and lowers it to his chest by 1.5 s, no rep from standing; then one press overhead (the top at 2.8 to 3.3 s), lowered to his chin as it ends at 4.2 s.",
  },
  {
    file: "movement-points/fresh_overhead_press_plate",
    movement: "overhead-press",
    person: "fresh: weight-plate overhead press, one",
    view: "front",
    reps: 0,
    sets: false,
    seen: "2026-12-02 (54d), Kd's unnumbered Overhead Press, the picture cut off at his thighs: three presses by eye, but with no knee in view he is never read standing, so the camera counts nothing and says nothing. Kept for the arms only: at his chest they read 51 to 60 degrees, why the press's start position allows 90.",
  },
  {
    file: "movement-points/overhead_press_kettlebell",
    movement: "overhead-press",
    person: "kettlebell overhead press",
    view: "front",
    reps: 3,
    sets: false,
    seen: "2026-12-02 (54d), a twin of the plate press, never setting a number: a kettlebell in each hand, facing the phone. The bells at his shoulders at the start; three presses to straight arms and back to the shoulders (the tops at 0.8, 3.0 and 5.3 s), at his shoulders as it ends at 6.4 s.",
  },
  {
    file: "movement-points/fresh_overhead_press_barbell",
    movement: "overhead-press",
    person: "fresh: barbell overhead press, one",
    view: "front",
    reps: 3,
    sets: false,
    seen: "2026-12-02 (54d), a twin of the plate press, never setting a number: a barbell, facing the phone and a little turned. The bar at his chest at the start; three presses to straight arms and back to the chest (the tops at 1.6, 4.1 and 6.6 s), at his chest as it ends at 8.6 s; the screen recorder's buttons appear over it.",
  },
  // ── The overhead presses (54k-ii): Kd's barbell, kettlebell and dumbbell folders, three exercises on the press's movement
  // (Kd, 2026-12-08: the two "strict" folders are the same exercise as their partners). Each counted by eye from pictures 3 a
  // second; each that sets numbers drawn in 16 pictures with the model's points, the one person followed in each.
  {
    file: "movement-points/strict_press_barbell_1",
    cut: [0, 7.33],
    movement: "overhead-press",
    person: "man, half turned, in a rack",
    view: "between",
    reps: 2,
    sets: false,
    under: {
      "calf-raise": {
        told:
          "54k-ii: at the top of each press he comes up onto his toes, and drawn farther from the phone the calf raise reads that rise " +
          "short and tells it \"Rise higher onto your toes to count.\"; never counted, and as filmed told nothing.",
      },
      "overhead-press": {
        open:
          "54k-ii, written: at the top of his second press his right hand passes behind a plate, and for four pictures (3.93 to 4.03 s) " +
          "the pose model reads it 0.4 to 0.66 of a leg below his left before hiding it, so \"hands level\" makes that press another " +
          "movement, with no word (1 of 2). Read over the press's upper half instead, a kettlebell halo's hands read level and it was " +
          "told to straighten its arms.",
        phoneOpen: {
          why:
            "54k-ii: the phone's own reading misreads the same hand behind the plate at the top of his first press too (hands level 0.7 " +
            "of a leg), so on the phone neither press counts (0 of 2), each another movement, with no word.",
          differences: ["the laptop counts 1, the phone 0", "the phone does not say 0.5 s counted"],
        },
      },
    },
    seen: "2026-12-08 (54k-ii), Barbell Strict Shoulder Press1, its first take: one man pressing in a rack, half turned to the phone, the rack's uprights and the plates across his arms. The bar at his chest at the start; two presses (the tops at 1.0 to 2.0 and 3.8 to 5.0 s), and a third reaches the top as the take changes at 7.37 s.",
  },
  {
    file: "movement-points/strict_press_barbell_1",
    cut: [7.37, 11.7],
    movement: "overhead-press",
    person: "man, half turned, in a rack",
    view: "between",
    reps: 1,
    sets: false,
    under: {
      "overhead-press": {
        open:
          "54k-ii, written: the caption \"Barbell Strict Press\" lies across his thighs from 7.4 to 8.7 s, so his knees are not read and he " +
          "is never standing ready for the one whole press (8.7 to 11.3 s); 0 of 1. A member's own camera has no caption.",
      },
    },
    seen: "2026-12-08 (54k-ii), Barbell Strict Shoulder Press1, its second take, the clip's source (Kd's PROMPTS.md: from 8.5 s): the same man, more side on. The bar at his chest to 8.7 s, one press to the top and back (9.2 to 11.3 s); played to 11.7 s, as his last press begins, still overhead as the video ends (as 54k-i's overhead squat that ends rising).",
  },
  {
    file: "movement-points/strict_press_barbell_2",
    movement: "overhead-press",
    person: "woman, yellow shorts, from behind",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "6adde79ea992b178b191620eb4f22cb19503de096651d2153d12d24c549b5307",
    seen: "2026-12-08 (54k-ii), 16 frames drawn with the model's points: the one woman, from behind and to her right, in a rack. The bar at her chest at the start; one press (the top at 1.0 to 2.3 s) back to her chest by 3.0 s, and a second reaches the top as it ends at 4.0 s.",
  },
  {
    file: "movement-points/strict_press_barbell_3",
    cut: [0, 11],
    movement: "overhead-press",
    person: "man, shirtless, dark room",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "1456a5f3ba0baead4d7998c8823d6e2f578f9c7652c586750684882020a3b3c9",
    checked: {
      kinds: ["camera"],
      why:
        "54k-ii, 2026-12-09: a filmed camera that slowly zooms in on him (he grows about a tenth over 11 s; the rings behind him keep " +
        "their place and stay level, seen in pictures at 0.4, 5 and 10.5 s). The press reads only angles of the arms, knees and trunk, " +
        "which a zoom does not change: his knees read 2.3 and 2.7 degrees of change over his presses.",
    },
    seen: "2026-12-08 (54k-ii), 16 frames drawn with the model's points over 0 to 11 s: the one man, facing the phone in a dark room. The bar at his chest at the start; two presses held long at the top (0.5 to 3.1 and 5.3 to 7.7 s), each back to his chest, and a third overhead as the picture turns to the maker's name at 11.07 s.",
  },
  {
    file: "movement-points/strict_press_barbell_4_front",
    movement: "overhead-press",
    person: "woman, blue shirt, two views",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "5684f37357f64b163714e1a7ad295e3943f32b83e2c6fca26a0c194971b3e82b",
    seen: "2026-12-08 (54k-ii), the left half of Barbell Strict Shoulder Press4 (two takes of her side by side; cut apart on the laptop, never kept), 16 frames drawn with the model's points: the one woman, facing the phone. The bar at her chin at the start; three presses (the tops at 0.3 to 1.7, 3.1 to 4.3 and 5.7 to 7.1 s), each back to her chest.",
  },
  {
    file: "movement-points/strict_press_barbell_4_side",
    cut: [1.5, 7.83],
    movement: "overhead-press",
    person: "woman, blue shirt, two views",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "67575c2b4b6d74799c60b506d2ed8a01e0cc439eeea8714542b42eac875f5f45",
    seen: "2026-12-08 (54k-ii), the right half of the same video, 16 frames drawn with the model's points: the same woman side on, the plate hiding her near hand while the bar is at her chest. The bar overhead at the start, down to her chest by 1.5 s, played from there, where she first stands as a live set begins (Kd, 2026-12-08, of 54k-i's videos that start mid-squat); two presses (the tops at 2.9 to 3.6 and 5.8 to 6.4 s), each back to her chest.",
  },
  {
    file: "movement-points/strict_press_barbell_5",
    cut: [1.15, 6.85],
    movement: "overhead-press",
    person: "man, side on, home rack",
    view: "side",
    reps: 2,
    sets: false,
    under: {
      "overhead-press": {
        open:
          "54k-ii, written: from behind his left, his knees stand bent about 11 degrees with the bar at his chest and straighten as it " +
          "goes up (his right knee 167 to 179 on the picture), a small push from the legs the strict press's research file asks not " +
          "to make (\"lock your knees\"); his second press reads 11.0 and is another movement, with no word (1 of 2). A line that let " +
          "it through would sit within 3.5 degrees of the facing push press's dip.",
      },
    },
    seen: "2026-12-08 (54k-ii), Barbell Strict Shoulder Press5: one man side on from behind his left, at home. The bar overhead at the start, at his chest by 1.15 s, played from there; two presses (the tops at 2.1 to 3.0 and 4.2 to 5.0 s), each back to his chest, no pause at the bottom.",
  },
  {
    file: "movement-points/overhead_press_barbell_1",
    movement: "overhead-press",
    person: "man, bald, in a rack",
    view: "between",
    reps: null,
    sets: false,
    seen: "2026-12-08 (54k-ii), Barbell Overhead Press1: a camera that slides up to 31 cm a second and a picture that ends at his hips, so his knees are never seen: reported, never judged; the camera counts nothing and says nothing.",
  },
  {
    file: "movement-points/overhead_press_kettlebell_2",
    movement: "overhead-press",
    person: "woman, green top, kettlebell",
    view: "front",
    reps: 0,
    sets: false,
    seen: "2026-12-08 (54k-ii), Kettlebell Overhead Press2: one woman pressing a bell with both hands, the picture cut off above her knees: with no knee in view she is never read standing, so the camera counts nothing and says nothing, as the plate press cut at the thighs (54d). Kept for her arms.",
  },
  {
    file: "movement-points/shoulder_press_dumbbell_1",
    cut: [2.2, 7],
    movement: "overhead-press",
    person: "woman, white top, gym windows",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "ff204e28182bd6101ae4e83c54a96bee91e816a35f4d3dbbdf99341149c1a41c",
    checked: {
      kinds: ["camera"],
      why:
        "54k-ii, 2026-12-09: a phone held by a hand drifts 5 cm over the 4.8 s played, slowly. The press reads only angles, which a " +
        "slow slide does not turn; as 54d's hand-held plate press, kept setting numbers on Kd's word (2026-12-03).",
    },
    seen: "2026-12-08 (54k-ii), Dumbbell Shoulder Press standing1 from 1.0 s, the clip's source (Kd's PROMPTS.md), to 7.0 s, before the camera turns round her; 16 frames drawn with the model's points: the one woman, half turned to the phone. The dumbbells overhead at 1.0 s, at her shoulders by 2.2 s, played from there; one press (the top at 4.2 to 5.4 s) back to her shoulders by 6.2 s.",
  },
  {
    file: "movement-points/shoulder_press_dumbbell_2",
    movement: "overhead-press",
    person: "woman, pink top, dumbbells",
    view: "front",
    reps: null,
    sets: false,
    seen: "2026-12-08 (54k-ii), Dumbbell Shoulder Press standing2: a camera that slides and zooms, and a picture that ends at her hips: reported, never judged; with no knee in view she is never read standing.",
  },
  {
    file: "movement-points/shoulder_press_dumbbell_3",
    cut: [1.65, 7.96],
    movement: "overhead-press",
    person: "woman, grey top, dumbbells",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "2780ce6ec4bdf1125c130ac971f34b3c07d83720123b5b393bfcd0d29d3d53dd",
    seen: "2026-12-08 (54k-ii), 16 frames drawn with the model's points: the one woman, half turned, nearly side on, her hands at the picture's top edge overhead. The dumbbells overhead at the start, at her shoulders by 1.65 s, played from there; two presses (the tops at 2.9 to 4.5 and 5.6 to 7.3 s), each back to her shoulders.",
  },
  {
    file: "movement-points/shoulder_press_dumbbell_4",
    cut: [0, 6.5],
    movement: "overhead-press",
    person: "woman, mauve top, dumbbells",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "e44a04ea3a314f2ae0d7e4427e4641509ab9302f0c5a7ac7afbb9333f079d98e",
    seen: "2026-12-08 (54k-ii), 16 frames drawn with the model's points over 0 to 6.5 s, before the video turns to her side on: the one woman, facing the phone. The dumbbells at her shoulders at the start; two presses (the tops at 0.6 to 2.2 and 3.6 to 5.3 s), each back to her shoulders.",
  },
  {
    file: "movement-points/strict_press_dumbbell_1",
    cut: [0, 3.1],
    movement: "overhead-press",
    person: "woman, black top, mirrors",
    view: "side",
    reps: 1,
    sets: true,
    under: {
      "calf-raise": {
        told:
          "54k-ii: at the top of her press she comes up onto her toes, and under the phone's chip gap the calf raise reads that rise " +
          "short and tells it \"Rise higher onto your toes to count.\"; never counted, and as filmed told nothing.",
      },
    },
    sha256: "2ed5deb8bf9c3d830df5468ba42b999af8438e82c1ad19e0c8c6cbca0550cd70",
    seen: "2026-12-08 (54k-ii), Dumbbell Strict Shoulder Press1, its side-on take to 3.1 s, as the picture begins to fade into the next take (Kd's side clip's source); 16 frames drawn with the model's points: the one woman side on. The dumbbells at her shoulders at the start; one press (the top at 0.7 to 1.9 s) back to her shoulders by 2.1 s, and a second begun as the fade begins.",
  },
  {
    file: "movement-points/strict_press_dumbbell_1",
    cut: [5.8, 9.2],
    movement: "overhead-press",
    person: "woman, black top, mirrors",
    view: "front",
    reps: 1,
    sets: false,
    under: {
      "overhead-press": {
        replayOpen: {
          replays: ["uneven"],
          why:
            "54k-ii, written: at her shoulders before the press the dumbbells sink a few degrees a picture, and with pictures dropped as " +
            "the phone's live mode drops them the camera never sees her still there, so the press never begins (0 of 1). A live set " +
            "begins standing still, and is told \"Hold still so the camera can find you.\" until it does.",
        },
      },
    },
    seen: "2026-12-08 (54k-ii), the same video's facing take, 5.3 to 9.2 s (Kd's front clip's source, from 5.8 s): the dumbbells overhead at 5.3 s, at her shoulders from 5.8 s, played from there; one press (the top at 7.7 to 8.0 s) back to her shoulders by 8.7 s, before she turns at 9.3 s.",
  },
  {
    file: "movement-points/strict_press_dumbbell_2",
    movement: "overhead-press",
    person: "man, black shirt, dumbbells",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "26c0782d70ec9ed4d7f905c07f1aa6031b179adc0d70daf30d698305082d1a30",
    seen: "2026-12-08 (54k-ii), 16 frames drawn with the model's points: the one man, facing the phone, a caption over his belly. The dumbbells at his shoulders at the start; one press held overhead for 3.5 s (0.8 to 5.1 s), back to his shoulders by 5.3 s.",
  },
  {
    file: "movement-points/strict_press_dumbbell_3",
    movement: "overhead-press",
    person: "man, black shirt, dumbbells",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "228272e3cc26e155146333c0542ee27f13d6274d2ea8d7197c821f7e1720bacf",
    seen: "2026-12-08 (54k-ii), 16 frames drawn with the model's points: the same man side on. The dumbbells at his shoulders to 1.5 s; one press held overhead for 4.5 s (1.7 to 6.2 s), back to his shoulders by 6.5 s.",
  },
  // ── The push press (54s-i), a movement of its own, with the jerks on it: Kd's Barbell Push Press, Kettlebell Push Press,
  //    Barbell Push Jerk and Barbell Split Jerk folders (measured 2026-12-11 as one movement: the bar or bell in the rack at
  //    the shoulders, the knees dip and drive, the arms finish straight overhead; a jerk bends the knees again, or splits the
  //    feet, to catch it), and the kettlebell press video whose man drives each press with his legs. Each video counted by eye
  //    from pictures three a second with their times, and drawn with the model's points (16 pictures, the one lifter followed
  //    in each). A rep is from the rack, the dip, the arms overhead, and back down. Kd's kettlebell push presses all press one
  //    bell with one arm, the free arm held out. A video that begins in a dip or with the weight overhead is played from where
  //    the weight first rests at the shoulders, as a live set begins (Kd, 2026-12-08, of 54k-i's). ─────────────────────────
  {
    file: "movement-points/push_press_barbell_1",
    movement: "push-press",
    cut: [2.1, 8.73],
    person: "woman, push press, grey top",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "b217c3a4f7c8c971d8489c393a7f521bedfcc89ea3b83251088984b8d3cf49b3",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Push Press1, the video the clip members are shown was made from): the one woman, turned a little from side on, facing right, a barbell, a round " +
      "\"FUNCTIONAL\" sign behind her, the player's bar over her feet from 4.4 to 5.5 s. She begins in a dip (0 to 0.3 s) and presses (0.4 to 1.9), the bar back at her shoulders at 2.1, " +
      "where it is played from; then she dips and presses with no pause between (2.3, 4.5 and 6.6 s), the bar overhead at 3.0 to 3.7, 5.2 to 5.6 and 7.2 to 8.0, and back on her " +
      "shoulders in a dip as it ends: three.",
  },
  {
    file: "movement-points/push_press_barbell_2",
    movement: "push-press",
    cut: [1.63, 9.3],
    person: "man, push press, bandana",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "833a70845d18aca8ea82ad4f566b234ecbc38510272b0fcd1de60f929dc9cdf8",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Push Press2): the one man facing the phone, shirtless, a bandana, a rack behind him, a logo in the bottom corner. The bar overhead as it " +
      "begins, at his shoulders at 1.63 s, where it is played from (at 1.6 s the phone's reading still has his arm above level); he dips as the bar lands and presses with no pause between (1.8, 4.2 and 6.8 s), overhead at 2.6 to 3.4, 5.0 to 5.8 and " +
      "7.6 to 8.4, and dips with the bar on his shoulders as it ends: three.",
    told:
      "54s-i: a push press's dip is a quarter squat to the camera, which reads no arms: the squat tells it \"Go lower to count.\" and counts " +
      "nothing, as it would a quarter squat (52b-i, Kd's ruling: keep it).",
  },
  {
    file: "movement-points/push_press_barbell_3",
    movement: "push-press",
    person: "woman, red top, push press",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "5d7f830597f4e7f6c679e1ee4fae3d8db256f12684770d1bfb33ff5ab34224a3",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Push Press3, kept since 54k-ii): the one woman facing the phone, a red top, a white room, \"RESS\" in the top corner. The bar at her shoulders " +
      "to 0.5 s, a small dip (her knees 14 degrees on the picture), overhead from 1.0 to 2.7, back at her shoulders 3.3 to 5.6, a dip, overhead 6.0 to 8.0, and back as it ends: two.",
    checked: {
      kinds: ["camera"],
      why:
        "54s-i, 2026-12-11: the room is white but for a caption and the bar's plates, which rise with her first press as the check reads a slide " +
        "(0 to 1 s); her planted feet stay within 1 in 100 of the picture's height there, so the camera stands still.",
    },
    under: {
      "overhead-press": {
        replayOpen: {
          replays: ["8 a second"],
          why:
            "54k-ii, written: her first dip is past the press's \"legs still\" line for about 0.2 s, and at 8 pictures a second, the " +
            "phone's slowest, the steadied knee in the pictures taken reads it 7.6 degrees, under the line: that push press counts (1 of " +
            "2 refused). At 15 a second and the phone's usual 17 to 25, both are refused. Accepted as a known case, Kd's \"a\" (2026-12-09).",
        },
      },
    },
  },
  {
    file: "movement-points/push_press_barbell_4",
    movement: "push-press",
    person: "woman, push press, side on",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "fc4c38fdd13862e67c518f1d4306e018ce19910e3ad5a61fd400a7641c40497b",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Push Press4, kept since 54k-ii): the one woman side on, facing right, a red top, a white room, words at the left edge. The bar overhead as " +
      "it begins (a press before the video), lowered to her shoulders with a bend of the knees at 2.3 to 2.7 s, at rest there 3.0 to 4.3, a dip at 4.7, overhead 5.0 to 7.0, and back to her " +
      "shoulders with a bend of the knees as it ends: one.",
    told:
      "54k-ii: a push press's dip is a quarter squat, her knees bent to 120 degrees side on: the squat tells it \"Go lower to count.\" " +
      "and counts nothing, as it would a quarter squat.",
    phoneOpen: {
      why:
        "54k-ii: the squat tells her dip \"Go lower to count.\" on both, the laptop by its depth and the phone by its knees, the same " +
        "words by two of the squat's rules; neither counts it.",
      differences: ["the laptop says 4.8 s short (depth), the phone 4.8 s short (knees bent)"],
    },
  },
  {
    file: "movement-points/push_press_barbell_5",
    movement: "push-press",
    cut: [2.3, 8.6],
    person: "man, shirtless, dark room",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "50ec7821e0935c02a029d5a856ee3c745cbf01a1cac3e801cba1217b01c30731",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Push Press5, kept since 54k-ii): the shirtless man of the strict press, facing the phone in a dark room. He begins in a dip (0 to 0.3 s) " +
      "and presses (0.7 to 1.7), the bar at his shoulders from 2.3 s, where it is played from; a dip, overhead 4.0 to 4.7, back at 5.0, a dip at 6.0 to 6.3, overhead 7.0 to 7.7, and back " +
      "at 8.3; an end card from 8.67 s, not played: two.",
    checked: {
      kinds: ["camera"],
      why:
        "54s-i, 2026-12-11: a dark room whose only corners outside him are the bar's plates, which rise and fall with each press as the check " +
        "reads slides (2.5 to 3.9 and 5.5 to 6.9 s, his presses); his planted feet move about 2 cm across the picture there and 5 cm over the part " +
        "played, slowly. Every rule of the push press reads a joint's angle, which so slow a drift does not change.",
    },
    told:
      "54k-ii: a push press's dip is a quarter squat, his knees bent to about 128 degrees: the squat tells it \"Go lower to count.\" and " +
      "counts nothing, as it would a quarter squat.",
  },
  {
    file: "movement-points/push_press_kettlebell_1",
    movement: "push-press",
    person: "woman, kettlebell push press, green",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "ebf8b64d5a591edd8ad8b73425d1d7f81251d0c44b87a5b19610f2ec0318286a",
    seen:
      "2026-12-11 (54s-i; Kd's Kettlebells/Kettlebell Push Press1): the one woman facing the phone and turned a little, green leggings, one kettlebell in her right hand, her left arm out " +
      "for balance, a play button over her as it begins. The bell at her shoulder to 0.9 s, a dip at 1.0 to 1.3, overhead 1.6 to 2.9, back at her shoulder 3.4, at rest 4.0 to 4.6, a dip " +
      "at 4.8 to 5.0, overhead 5.4 to 6.6, and back at her shoulder at 7.5 as it ends: two.",
    told:
      "54s-i: a push press's dip is a quarter squat to the camera, which reads no arms: the squat tells it \"Go lower to count.\" and counts " +
      "nothing, as it would a quarter squat (52b-i, Kd's ruling: keep it).",
    checked: {
      kinds: ["camera"],
      why:
        "54s-i, 2026-12-11: filmed by a hand that drifts 7 cm over the 8 s, slowly, second by second, never turning 2 degrees. Every rule of the push " +
        "press reads a joint's angle, which a camera drifting beside her does not change.",
    },
  },
  {
    file: "movement-points/push_press_kettlebell_2",
    movement: "push-press",
    person: "woman, kettlebell push press, red frame gym",
    view: "front",
    reps: 4,
    sets: true,
    sha256: "f47f88bfc4e61b7fdc56b415bf296950b6dbc85181f75234741946ab21a612b7",
    seen:
      "2026-12-11 (54s-i; Kd's Kettlebells/Kettlebell Push Press2, the video the clip members are shown was made from): the one woman facing the phone and turned a little, one kettlebell " +
      "in her left hand, her right arm out for balance, red frames and rings behind her, filmed by a hand that drifts. The bell at her shoulder, a dip at 0.5 to 0.8 s, overhead 1.2 to 1.6, " +
      "back 2.0, a dip 2.2 to 2.4, overhead 2.8 to 3.2, back 3.6, a dip 3.8 to 4.2, overhead 4.6 to 5.0, back 5.4, a dip 5.6 to 6.0, and overhead from 6.4 as it ends: four, the last " +
      "held overhead at the end.",
    checked: {
      kinds: ["camera"],
      why:
        "54s-i, 2026-12-11: filmed by a hand that drifts 10 cm over the 6.7 s, slowly, second by second, never turning 2 degrees. Every rule of the push press reads a joint's angle " +
        "(the arm's lean, the elbow, the knees), which a camera drifting beside her does not change, and its lock and turn stay inside their room.",
    },
  },
  {
    file: "movement-points/fresh_push_press_kettlebell",
    movement: "push-press",
    person: "man, kettlebell push press, shirtless",
    view: "side",
    reps: 4,
    sets: true,
    sha256: "58dfa32f2300eddefc1307016cd4c58d9410422c7704e019794d793151092bc3",
    seen:
      "2026-12-11 (54s-i; Kd's Kettlebells/Kettlebell Push Press.mp4, kept since 52a as a fresh video): the one man side on, facing right, shirtless, one kettlebell in his right hand, " +
      "his left arm held straight out for balance, a play button over him as it begins. The bell at his shoulder to 1.6 s, a dip 1.8 to 2.4, overhead 2.8 to 3.8, back 4.2, a dip 5.2 to " +
      "5.8, overhead 6.2 to 7.4, back 7.6, a dip 8.0 to 8.2, overhead 8.6 to 9.4, back 9.6, a dip 9.8 to 10.2, and overhead from 10.6 as it ends: four, the last held overhead at the end.",
    under: {
      "push-press": {
        replayOpen: {
          replays: ["8 a second", "uneven"],
          why:
            "54s-i, written: counts 3 of 4. With fewer pictures his bell comes back down to his shoulder for his fourth press read in 3D only, " +
            "and he dips into the next press at once, so his third and fourth presses run together as one: a " +
            "rep comes back down only on the picture or once he stands tall. A live set that pauses in the rack, as the research file asks, stands tall there.",
        },
      },
    },
    told:
      "Its dip bends the knees to 120 to 127 degrees, a quarter squat by the squat's own form standard (110 to 140), so it counts 0 since 52b-i (3 of 4 " +
      "dips before); the squat's movement does not read the arms, so to the camera the dips that went most of the way are a quarter squat, told " +
      "\"Go lower to count.\", as a quarter squat is.",
  },
  {
    file: "movement-points/overhead_press_kettlebell_1",
    movement: "push-press",
    person: "man, one kettlebell in both hands",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "e96b0325e5708d6a2df8bb302527d74138e55ae69c3a3b339c1300bccc8ef0de",
    seen:
      "2026-12-11 (54s-i; Kd's Kettlebells/Kettlebell Overhead Press1, kept since 54k-ii as another movement): one man facing the phone, a grey studio, words over his chest, pressing one " +
      "bell held in both hands; before each press he dips both knees (1.0 to 1.3 s and 6.0 to 6.4) and drives up from his legs, the research file's \"using leg drive\": a push press. " +
      "Overhead 1.8 to 3.8 and 6.6 to 8.5, the bell at his chest between and at the end: two.",
  },
  {
    file: "movement-points/push_jerk_barbell_1",
    movement: "push-press",
    cut: [3.0, 8.6],
    person: "man, push jerk, platform",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "92ebd9efd411e115844ba41a0a691c0d8452d1f8d81d29afd6c80000d58c2c63",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Push Jerk1, the video the clip members are shown was made from, from 4.5 s): the one man facing the phone on a wooden platform, a blue " +
      "\"TRAIN LIKE ONE\" banner behind him. A jerk begun before the video is caught as it begins and lowered at 2.4 s; the bar at his shoulders from 3.0 s, where it is played from; a dip " +
      "at 5.0 to 5.2, the catch in a quarter squat with straight arms at 5.6 to 6.4, standing 6.6 to 8.0, and the bar back at his shoulders at 8.6, where it is played to: the camera " +
      "slides from 8.63 s, through his next jerk (10.2 to 12.4): one.",
    checked: {
      kinds: ["camera"],
      why:
        "54s-i, 2026-12-11: filmed by a camera that drifts 5 cm over the part played, slowly, never turning 2 degrees; where it slides, from 8.63 s, is not played. Every rule of the " +
        "push press reads a joint's angle, which such a drift does not change.",
    },
  },
  {
    file: "movement-points/push_jerk_barbell_2",
    movement: "push-press",
    cut: [1.53, 4.6],
    person: "man, push jerk, caption",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "929b22e50a6a7c0f82e043b70618f1f9fcd3466510aa47b77dd946320cd67688",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Push Jerk2): the one man turned a little from facing the phone, shirtless, a gym, \"CYCLING THE PUSH JERK\" over the top and a caption " +
      "at the bottom. The bar overhead as it begins, lowered to his shoulders at 1.5 s, where it is played from; he dips as it lands (1.7 to 1.9), catches it overhead in a quarter squat " +
      "(2.1 to 2.4), stands, lowers it (3.2 to 3.6), dips and catches it again (3.7 to 4.3), and the video jumps to another take at 4.63 s, not played: two, the last overhead as it ends.",
  },
  {
    file: "movement-points/push_jerk_barbell_3",
    movement: "push-press",
    person: "man, push jerk, OPEX",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "73deee549a48c7054aced14f3cf2e856c5e773b6ac5a746c06795cbf0604497c",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Push Jerk3, kept since 54k-ii): the one man facing the phone, an \"OPEX\" wall, \"PUSH JERK\" in the bottom corner. The bar at his " +
      "shoulders to 1.3 s, a dip at 1.4 to 1.8, the catch overhead in a quarter squat 2.2 to 2.4, standing 2.6 to 3.0, lowered 3.2 to 3.8, at his shoulders 4.4 to 5.6, a dip at 5.8 to " +
      "6.0, the catch 6.4 to 6.8, standing 7.0 to 7.4, lowered 7.6 to 8.2, his knees bending to take it as it ends (8.4 to 8.8): two.",
    under: {
      "push-press": {
        open:
          "54s-i, written: counts 1 of 2. His second jerk's bar comes back to his shoulders in the video's last half second, his upper arms pointing at the phone so only the " +
          "3D points read them, and he bends his knees to take it as the video ends: a rep comes back down only on the picture or once he stands tall, and neither happens " +
          "before the end. A live set would count it as he stands up.",
      },
    },
  },
  {
    file: "movement-points/split_jerk_barbell_1",
    movement: "push-press",
    person: "man, split jerk, black",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "95add8735d5a09cbe67600be37f8c64da3a5489066e6149fdf47b9129fcf5708",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Split Jerk1): the one man facing the phone, dressed in black, a rack behind him, a play button and a logo in the corners. The bar at his " +
      "shoulders, a dip at 0.8 s, the split catch with straight arms 1.6 to 2.0, the feet back together 2.4 to 3.2, lowered 3.6 to 4.0, at his shoulders 4.4 to 5.6, a dip at 6.0, the split " +
      "6.4 to 7.2, the feet together 7.6 to 8.4, and the bar overhead as it ends: two.",
  },
  {
    file: "movement-points/split_jerk_barbell_2",
    movement: "push-press",
    cut: [0.45, 4.76],
    person: "woman, split jerk, Rogue rack",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "794152fde8197803ef74df5e2b8fde3e3bd242da76c1bf9948a1bb934a872500",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Split Jerk2, the video the clip members are shown was made from, from its fifth picture): the one woman turned a little from side on, " +
      "facing left, a \"ROGUE\" rack beside her, a play button over her as it begins. She begins at the bottom of her dip (her knees 96 and 104 degrees) and drives up through standing at " +
      "0.45 s, where it is played from, as a live set begins standing; the split catch with straight arms 0.7 to 2.7, the bar lowered 2.9 to 3.6, her feet back together, at her " +
      "shoulders to the end: one. Played so, the knees' bend the camera reads for her rep is her split, her dip being before it.",
  },
  {
    file: "movement-points/split_jerk_barbell_3",
    movement: "push-press",
    cut: [0, 5.2],
    person: "man, split jerk, Rogue rack",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "21187dc5d8bed2f7924033324cd6807b8ca0343a15646013629bc7609e67c38f",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Split Jerk3): the one man turned a little from side on, facing left, the same \"ROGUE\" rack, a play button over him as it begins. The bar at " +
      "his shoulders to 0.8 s, a deep dip at 1.0 to 1.4, the split catch 1.8 to 3.8, lowered 4.2 to 4.6, at his shoulders at 5.0, and a dip at 5.4 to 5.9 as it ends, the jerk after it " +
      "not done: played to 5.2 s, before that dip, as a video cut off in a rep is: one.",
    under: {
      "squat-jump": {
        replayOpen: {
          replays: ["slower", "twice as slow"],
          why:
            "54t-ii: played 1.5 or 2 times as slowly, under the squat jump his dip and his feet jumping into the split count one squat jump: his arms pass overhead " +
            "after its rep is back up and judged, where as filmed (counted 1 until 54t-ii) they do so while it looks, and it counts 0. A longer look would hold back " +
            "every squat jump's count. No job yet, for Kd.",
        },
      },
    },
  },
  {
    file: "movement-points/split_jerk_barbell_4",
    movement: "push-press",
    person: "woman, split jerk, far",
    view: "side",
    reps: null,
    sets: false,
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Split Jerk4): a woman side on, far from the phone in a wide gym, her near arm all the model reads. The video begins as she drives up out of " +
      "her dip, so no standing comes before her one split jerk (0.3 to 2.0 s), as none does before a live set's first rep: reported, never judged.",
  },
  {
    file: "movement-points/split_jerk_barbell_5",
    movement: "push-press",
    person: "man, split jerk, white top",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "87528e5611e368dfd82e1bde79687aa60af0b58a8375ff5d0edd53f593bca93d",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Split Jerk5): the one man turned a little from facing the phone, a white top, a wooden platform, filmed by a hand that drifts, a play " +
      "button over him as it begins. The bar at his shoulders, a dip at 0.4 s, the split 0.8 to 2.4, the feet together 2.8 to 3.6, lowered 4.0, at his shoulders to 5.4, a dip at 5.6, the " +
      "split 6.0 to 7.6, the feet together 8.0 to 8.4, lowered 8.8, at his shoulders to 9.8, a dip at 10.0, the split 10.4 to 12.4, and the bar overhead as it ends: three.",
    under: {
      "squat-jack": {
        told:
          "54s-i: his split landings read to the squat jack as wide squats not deep enough: told \"Go lower to count.\", never counted.",
        replayOpen: {
          replays: ["15 a second", "uneven"],
          why: "54t-ii, written 54s-i: with fewer or uneven pictures one of his split landings reads as a wide squat deep enough and counts 1; the squat jack reads no arms, and his bar is overhead.",
        },
        phoneOpen: {
          why: "54s-i: the phone's reading tells two more of his split landings \"Go lower to count.\"; neither counts.",
          differences: [
            "the laptop says 10.5 s short (knees bent), the phone 1.0 s short (knees bent)",
            "the phone also says 6.1 s short (knees bent)",
            "the phone also says 10.5 s short (knees bent)",
            "the coach says \"Go lower to count.\" on the laptop, \"Go lower to count. / Go lower to count.\" on the phone",
          ],
        },
      },
    },
    checked: {
      kinds: ["camera"],
      why:
        "54s-i, 2026-12-11: filmed by a hand that drifts 7 cm over the 13 s, slowly, second by second, never turning 2 degrees. Every rule of the push press reads a joint's angle, which " +
        "such a drift does not change.",
    },
  },
  {
    file: "movement-points/split_jerk_barbell_6",
    movement: "push-press",
    cut: [0, 1.97],
    person: "man, split jerk, Paramount",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "7b065a55b7af0cd822a9378214b7e90de498c9443fc6efd1e11428e9a8a902c8",
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Split Jerk6): the one man facing the phone on a wooden platform, a \"PARAMOUNT\" wall, a play button over him as it begins. The bar at his " +
      "shoulders, a dip at 0.1 to 0.4 s, the split catch with straight arms from 0.8, held overhead to 1.97 s, where the video jumps to him dropping the bar, not played: one, overhead as " +
      "it ends.",
    told:
      "54s-i: a push press's dip is a quarter squat to the camera, which reads no arms: the squat tells it \"Go lower to count.\" and counts " +
      "nothing, as it would a quarter squat (52b-i, Kd's ruling: keep it).",
  },
  {
    file: "movement-points/split_jerk_barbell_7",
    movement: "push-press",
    person: "woman, split jerk, striped socks",
    view: "side",
    reps: null,
    sets: false,
    under: {
      snatch: {
        phoneOpen: {
          why:
            "54t-iii: on the phone's reading her hand seems to hang for half a second while the bar rests at her shoulders, still enough since a hand need be " +
            "still only within 0.15 of a leg, so her jerk is taken for a lift from the hang: a snatch. At 0.1 it was not, and a proper dumbbell snatch was lost.",
          differences: ["the laptop counts 0, the phone 1", "the phone also says 0.8 s counted"],
        },
      },
      "squat-snatch": {
        phoneOpen: {
          why: "54t-iii: the same jerk, caught too high for a full squat: told so on the phone's reading alone.",
          differences: ["the phone also says 0.8 s short (full squat)", 'the coach says "" on the laptop, "Catch it in a full squat to count." on the phone'],
        },
      },
    },
    seen:
      "2026-12-11 (54s-i; Kd's crossfit/Barbell Split Jerk7): a woman side on, facing left, striped socks; her one split jerk (1.0 to 3.0 s) is filmed by a camera that slides up to 11 cm " +
      "a second until 2.0 s, and she drops the bar at the end: reported, never judged, as a moving camera's video is.",
  },
  // ── The squat into a press (54s-ii): Kd's Barbell Thruster and Kettlebell Thruster folders, the thruster (a front squat whose
  //    drive carries the weight straight overhead), and his Barbell Sots Press Behind The Neck folder, the Sots press (a press made
  //    sitting still at the bottom of a deep squat), two movements of their own. Each video counted by eye from pictures three a
  //    second with their times, and drawn with the model's points (16 pictures, the one lifter followed in each). A rep is from
  //    the weight at the shoulders (or, in a run of thrusters, overhead), the squat, and the weight straight overhead. A video
  //    that begins in a squat or with the weight overhead is played from where the weight first rests at the shoulders, as a live
  //    set begins (Kd, 2026-12-08, of 54k-i's). ──────────────────────────────────────────────────────────────────────────────
  {
    file: "movement-points/thruster_barbell_1",
    movement: "thruster",
    cut: [1.6, 10.6],
    person: "woman, thruster, OPEX wall",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "5dece79ca848ca4d2c6484285f1e87f0c1c7c0736125aee53645c76e8506a637",
    seen:
      "2026-12-12 (54s-ii; Kd's crossfit/Barbell Thruster1, the video the clip members are shown was made from): the one woman half turned to the phone, facing left, an \"OPEX\" wall, a " +
      "play button over her as it begins. The bar on the floor to 1.0 s, cleaned to her shoulders by 1.6, where it is played from; she squats (2.0 to 2.6) and drives the bar overhead " +
      "(3.3 to 4.0), lowers it into the next squat with no pause (4.3 to 5.3), overhead 6.0 to 6.6, again (7.0 to 8.0), overhead 8.6 to 9.6, takes it back to her shoulders standing " +
      "(10.0 to 10.6), where it is played to, and lowers it to the floor (11.0 to 12.1): three.",
    open: SQUAT_COUNTS_A_THRUSTER,
  },
  {
    file: "movement-points/thruster_barbell_2",
    movement: "thruster",
    cut: [2.3, 7.94],
    person: "man, thruster, checklist caption",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "b7e0895df30f074d47c12f33c0c5857c9df65b0ee4a1c608e4bbaea0bb05edc1",
    seen:
      "2026-12-12 (54s-ii; Kd's crossfit/Barbell Thruster2): the one man facing the phone, a white T-shirt, a \"THRUSTER CHECKLIST\" caption on the floor beside his feet, a play button " +
      "over him to 1.0 s, where the model reads one of his legs as split. A thruster begun as the video begins (the squat 0.3 to 1.0, overhead 1.6 to 2.0); the bar back at his " +
      "shoulders at 2.3, where it is played from; the squat 2.6 to 3.0, overhead 3.6 to 4.0, the squat 4.6 to 5.0, overhead 5.6 to 6.0, the squat 6.6 to 7.0, and overhead from 7.3 " +
      "as it ends: three, the last overhead at the end.",
    open: SQUAT_COUNTS_A_THRUSTER,
  },
  {
    file: "movement-points/thruster_barbell_3",
    movement: "thruster",
    cut: [2.3, 16.6],
    floor: true,
    person: "man, thruster, red shorts",
    view: "front",
    reps: 4,
    sets: true,
    sha256: "841ae95ff82cd7282a9bb9495ed461a5ff194218448f82429cda9793cc10b67d",
    seen:
      "2026-12-12 (54s-ii; Kd's crossfit/Barbell Thruster3): the one man facing the phone, red shorts, a gym, \"Barbell Thrusters\" over the floor in front of him, filmed from near the " +
      "floor. He begins at the bottom of a squat (0 to 0.6 s) and drives the bar overhead (1.3 to 2.3), lowering it into the next squat from 2.3, where it is played from; each squat " +
      "held at the bottom for about a second (2.6 to 3.6, 5.6 to 7.0, 9.0 to 10.3, 12.3 to 13.6), overhead 4.3 to 5.0, 7.3 to 8.3, 11.0 to 11.6 and 14.3 to 15.0, and the bar back " +
      "at his shoulders standing as it ends (15.6 to 16.6): four.",
    open: SQUAT_COUNTS_A_THRUSTER,
  },
  {
    file: "movement-points/thruster_barbell_4",
    movement: "thruster",
    cut: [0.3, 7.2],
    person: "man, thruster, captions over his legs",
    view: "between",
    reps: 3,
    sets: false,
    seen:
      "2026-12-12 (54s-ii; Kd's crossfit/Barbell Thruster4): the one man half turned to the phone, facing right, shirtless, a cap, an American flag behind him; the caption \"In 10 " +
      "Minutes: Build to 3 RM Thruster\" (\"Details below\" from 5.0 s) over his shins and feet all through, so the model guesses his feet through the words: it sets no number. The bar " +
      "at his shoulders at 0.3 s, where it is played from; the squat 0.6 to 1.3, overhead 1.6 to 2.3, the squat 3.0 to 3.6, overhead 4.0 to 4.6, the squat 5.3 to 6.3, overhead 6.6 to " +
      "7.0; the video jumps to another take at 7.27 s, played to 7.2: three, the last overhead at the end.",
    open: SQUAT_COUNTS_A_THRUSTER,
    phoneOpen: {
      why:
        "54s-ii: under the squat, a caption over his legs: at 5.5 s the laptop's reading cannot see his feet stay down and says " +
        "\"Keep your whole body in view.\", where the phone's reading says nothing; neither counts.",
      differences: ["the phone does not say 5.5 s unseen (feet stay down)"],
    },
  },
  {
    file: "movement-points/thruster_barbell_5",
    movement: "thruster",
    cut: [2.0, 10.7],
    person: "man, thruster, skyline mural",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "1f9f1ade9165de4d07da75f541147277cbde205b5dc4e22c058b8d26600edc07",
    seen:
      "2026-12-12 (54s-ii; Kd's crossfit/Barbell Thruster5): the one man half turned to the phone, facing right, a patterned shirt, a city skyline painted behind him, a play button " +
      "over him to 0.3 s. He begins at the bottom of a squat (0 to 0.3) and drives the bar overhead (1.0 to 1.6), lowering it from 2.0, where it is played from; the squat 2.3 to 2.6, " +
      "overhead 3.3 to 4.0, the squat 4.6 to 5.0, overhead 5.6 to 6.3, the squat 7.0 to 7.3, overhead 8.0 to 8.6, the squat 9.3 to 9.6, and overhead from 10.3 as it ends: four, the " +
      "last overhead at the end.",
    open: SQUAT_COUNTS_A_THRUSTER,
  },
  {
    file: "movement-points/thruster_barbell_6",
    movement: "thruster",
    cut: [3.6, 12.8],
    person: "woman, thruster, garage gym",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "ec315dc1271dacd60e1eaf9f3046bdc78c2e13ac222a7b41de84217b11a9aada",
    seen:
      "2026-12-12 (54s-ii; Kd's crossfit/Barbell Thruster6): the one woman facing the phone, a white top, a garage gym, a bar with a blue sleeve. She lifts the bar from the floor (0.6 " +
      "to 2.6 s), cleans it into a squat (3.0 to 3.3) and stands with it at her shoulders, still, from 3.6 to 5.3, where it is played from; the squat 5.6 to 6.3, overhead 7.0 to 7.6, " +
      "the squat 8.3 to 8.6, overhead 9.6 to 10.0, the squat 10.6 to 11.0, overhead 11.6 to 12.3, lowered at 12.6 and dropped to the floor by 13.0, played to 12.8: three.",
    open: SQUAT_COUNTS_A_THRUSTER,
    under: {
      thruster: {
        replayOpen: {
          replays: ["twice as slow"],
          why:
            "54s-ii, written: counts 2 of 3. Done twice as slowly, her first thruster reads its arm climbing 87.4 degrees from the bottom of " +
            "the squat (93.65 as filmed), under the line of 89 that keeps out Kd's own squat with his arms raised overhead as he stood (86.2). " +
            "A thruster is one quick movement (the research files: without pausing): no member presses one twice as slowly as she does.",
        },
      },
    },
  },
  {
    file: "movement-points/thruster_kettlebell_1",
    movement: "thruster",
    cut: [0.6, 6.72],
    person: "woman, kettlebell thruster, green",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "175cf076a98ede909dd22cd6d19ef91f051b11a41724522bdd29f777cbb446ea",
    seen:
      "2026-12-12 (54s-ii; Kd's Kettlebells/Kettlebell Thruster.mp4, the video the clip members are shown was made from): the one woman facing the phone and turned a little, green top " +
      "and shorts, one kettlebell held by the horns in both hands, a play button over her as it begins. She picks the bell up (0 to 0.3 s) and holds it at her chest from 0.6, where it " +
      "is played from; the squat 1.3 to 2.0, overhead 2.6 to 3.0, the squat 3.3 to 3.6, overhead 4.3 to 4.6, the squat 5.3 to 5.6, and overhead from 6.3 as it ends: three, the last " +
      "overhead at the end.",
    open: SQUAT_COUNTS_A_THRUSTER,
  },
  {
    file: "movement-points/thruster_kettlebell_2",
    movement: "thruster",
    person: "man, kettlebell thruster, cap",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "87467c05aaec588ac0417d676f30c7c2b208a782451abdd6485381ab4a36c046",
    seen:
      "2026-12-12 (54s-ii; Kd's Kettlebells/Kettlebell Thruster1): the one man facing the phone and turned a little, a cap, surfboards behind him, one kettlebell held by the horns at " +
      "his chest, a play button over him at 0.3 to 0.6 s. The bell at his chest to 0.6; the squat 1.0 to 1.6, overhead 2.3 to 2.6, at his chest 3.3 to 3.6, the squat 4.3 to 5.0, " +
      "overhead 5.6 to 6.0, at his chest 6.6, the squat 7.3 to 8.0, overhead 8.6 to 9.0, and back at his chest as it ends: three.",
    open: SQUAT_COUNTS_A_THRUSTER,
  },
  {
    file: "movement-points/thruster_kettlebell_3",
    movement: "thruster",
    floor: true,
    person: "woman, kettlebell thruster, filmed from below",
    view: "front",
    reps: null,
    sets: false,
    seen:
      "2026-12-12 (54s-ii; Kd's Kettlebells/Kettlebell Thruster2): a woman facing the phone, filmed from the floor looking up, a gym with coloured lights, \"Kettlebell Thruster\" over " +
      "her thighs, one kettlebell held by the horns. Her feet are below the picture in most pictures (the video check finds them outside it for all but moments), so the camera reads " +
      "no hips' height and no squat begins; a member's set-up asks for the whole body in the picture: reported, never judged. Three thrusters by eye, the first begun before the video.",
  },
  {
    file: "movement-points/sots_press_barbell_1",
    movement: "sots-press",
    cut: [1.3, 6.7],
    person: "man, Sots press, MT shirt",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "98279f959ecddb1969a29b2c1bdb632c367779a270d09232387d0151a3321221",
    seen:
      "2026-12-12 (54s-ii; Kd's crossfit/Barbell Sots Press Behind The Neck1): the one man facing the phone and turned a little, a grey \"MT\" T-shirt, a rack behind him, in a deep " +
      "squat all through, a play button over him as it begins. The bar overhead as it begins (a press before the video), lowered to his upper back by 1.3 s, where it is played from; " +
      "pressed overhead 2.3 to 3.0, back on his back 3.6 to 4.6, pressed overhead 5.0 to 5.6, back at 6.0; the video jumps to another take at 6.73 s, played to 6.7: two.",
    checked: {
      kinds: ["camera"],
      why:
        "54s-ii, 2026-12-12: filmed by a hand that drifts 13 cm over the 6.7 s, slowly, second by second, never turning 2 degrees. Every rule of the Sots press reads a joint's angle " +
        "(the arm's lean, the elbow, the knees) or the hips' height above his own feet, which a camera drifting beside him does not change.",
    },
  },
  {
    file: "movement-points/sots_press_barbell_2",
    movement: "sots-press",
    cut: [4.6, 12.03],
    person: "man, Sots press, bandana",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "ba06b9ed1782ba763b83adce979635c780b29c155ae3be0b5f17a492fb8f8618",
    seen:
      "2026-12-12 (54s-ii; Kd's crossfit/Barbell Sots Press Behind The Neck2, the video the clip members are shown was made from): the one man facing the phone and turned a little, " +
      "shirtless, a bandana, a bar with green plates, in a deep squat all through, a play button over him at 2.6 to 3.0 s. The bar overhead as it begins, lowered to his upper back by " +
      "4.6, where it is played from; pressed 5.0 to 5.6, overhead 6.0 to 6.6, lowered 7.0 to 7.3, at rest on his back 7.3 to 8.6, pressed 9.0 to 9.3, overhead 9.5 to 10.0, and back " +
      "on his back 10.6 to 12.0: two.",
  },
  {
    file: "movement-points/swing_kettlebell",
    movement: "swing",
    person: "woman, two-handed swing, blonde",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "022272884c1bf5d0b7aaabeb62bd536086cdc31c4a88bdb015cb1a8621a62997",
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/Two-Handed Kettlebell Swing.mp4, the video the clip members are shown was made from): the one woman side on facing the picture's left, " +
      "blonde, a blue-grey T-shirt and black shorts, a wooden wall, one kettlebell in both hands, a play button over her as it begins. Bent over the bell on the floor as it begins, " +
      "she hikes it back (0.9 to 1.7 s) and swings it up: the bell at the top 2.3 to 2.8, between her legs 3.3 to 3.5, at the top 4.1 to 4.4, between her legs 5.0 to 5.1, at the top " +
      "5.8 to 6.1, between her legs 6.7 to 6.8, at the top 7.4 to 7.7; she swings it back once more (8.3 to 8.5) and parks it on the floor, bent over it to the end: three, from the " +
      "first top (the first swing begins low, as a video begun bent over is counted).",
  },
  {
    file: "movement-points/fresh_swing_kettlebell_1",
    movement: "swing",
    person: "man, two-handed swing, grey T-shirt",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "e535ac7214152b56f3ab7c90da36b48abbf56f49b21e75d4f74049192f3395bc",
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/Two-Handed Kettlebell Swing1): the one man half turned to the phone, a grey T-shirt and navy shorts, barefoot, a chequered bench and " +
      "surfboards behind him, one kettlebell in both hands, a play button over him as it begins. Hiking the bell as it begins (0 to 0.4 s), the bell at the top 0.9 to 1.2, between " +
      "his legs 1.8 to 1.9, at the top 2.6 to 2.8, between his legs 3.4 to 3.6, and at the top as it ends (4.0 to 4.35): two, from the first top.",
  },
  {
    file: "movement-points/fresh_swing_kettlebell_2",
    movement: "swing",
    person: "woman, two-handed swing, pink top",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "cc779e218e81536f6ac8528338a9bc1ff4510243a54bca4a372d96b45c2dcd04",
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/Two-Handed Kettlebell Swing2): the one woman side on facing the picture's left, a pink top, olive shorts and white socks, a rack behind " +
      "her, one kettlebell in both hands, a play button over her as it begins. The bell at the top as it begins (0 to 0.6 s), between her legs 1.2 to 1.4, at the top 1.9 to 2.2, " +
      "between her legs 2.8 to 2.9, at the top 3.5 to 3.7, between her legs 4.4 to 4.5, and at the top as it ends (5.1 to 5.4): three.",
  },
  {
    file: "movement-points/fresh_swing_one_hand",
    movement: "swing",
    cut: [0, 4.4],
    person: "man, one-handed swing, ThinkFit",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "82e7e9be5f722088e1e0f3a473fecc2e5c98c77ede329d42ae331e04297daeb9",
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/One-Handed Kettlebell Swing.mp4): the one man side on facing the picture's right, a black T-shirt and blue shorts, barefoot on green turf " +
      "before a \"THINKFIT\" wall, one pink kettlebell in his right hand, his free arm thrown back at each bottom, a play button over him at 0.5 to 1.0 s. Half bent over the bell as it " +
      "begins (0 to 0.37 s: his trunk 21 degrees forward, his knees 129 to 143), between his legs 0.5 to 0.7, at the top 1.3 to 1.5, between his legs 2.2 to 2.3, at the top 3.0 to " +
      "3.2, and between his legs 4.1 to 4.4; the video jumps to another take at 4.43 s (him facing the phone, the bell on the floor), played to 4.4: one, from the first top (the " +
      "first swing begins half bent, never standing).",
    checked: {
      kinds: ["camera"],
      why:
        "54t-i, 2026-12-21: filmed by a hand that slides up to 8 cm a second from 1.0 to 2.4 s and drifts 4 cm after, never turning. The swing is counted from the trunk's lean " +
        "and read on the arms' lean, angles a camera sliding beside him does not change; the heights it reads stand on his own feet in each picture.",
    },
  },
  {
    file: "movement-points/swing_one_hand_1",
    movement: "swing",
    person: "man, one-handed swing, by a window",
    view: "between",
    reps: 2,
    sets: true,
    replayOpen: {
      replays: ["on the floor"],
      why:
        "54t-i: drawn as a phone on the floor would see it (shown, not held), his second swing reads as a squat to the squat, which reads no " +
        "arms: his knees at 105 degrees, his chest 35 forward and his hips and knees bending together. As filmed and under every held replay " +
        "the squat counts none of the 13 swings; the bell low between the legs tells a swing apart, and the squat cannot read it, since a sumo " +
        "squat holds its weight there too (54l's review, H1). The squat's own job (54, the squat's twins) mends it.",
    },
    sha256: "3d8db3e57aeb7d4f4f3cbc9155b85eccf49fdd127b92daea56c89384d7d4121e",
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/One-Handed Kettlebell Swing1): the one man half turned to the phone, a navy T-shirt and black shorts, green shoes, a shuttered window " +
      "behind him, one kettlebell in his right hand, his free arm thrown back at each bottom, a play button over him as it begins. Rising from a swing as it begins (0 to 0.3 s), the " +
      "bell at the top 0.7 to 0.9, between his legs 1.5 to 1.7, at the top 2.3 to 2.5, between his legs 3.2 to 3.3, and at the top as it ends (3.9 to 4.16): two, from the first top.",
  },
  {
    file: "movement-points/swing_one_hand_2",
    movement: "swing",
    cut: [0.6, 4.16],
    person: "man, one-handed swing, drawn",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "d6df71cb97b53463895084dd9368ba00df856b14787bf167bb8f910409082813",
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/One-Handed Kettlebell Swing2, the video the clip members are shown was made from): a drawn, computer-made man side on facing the " +
      "picture's left, turned a little to the phone, a black T-shirt and red shorts, in a white room with windows and a blue ball, one kettlebell in his left hand, the free arm " +
      "hanging, \"ing\" of a caption at the picture's left, a play button over him to 0.6 s, where it is played from (the model put his head wrong under it). Rising from the bell " +
      "between his legs at 0.6, the bell at the top 1.0 to 1.2, between his legs 1.8 to 2.0, at the top 2.6 to 2.8, between his legs 3.5 to 3.6, and rising to the top as it ends " +
      "(4.0 to 4.16): two, from the first top.",
  },
  {
    file: "movement-points/fresh_snatch_kettlebell",
    movement: "kettlebell-snatch",
    person: "man, kettlebell snatch, beard",
    view: "side",
    reps: 4,
    sets: true,
    under: {
      swing: {
        replayOpen: {
          replays: ["twice as slow"],
          why:
            "54t-i: done twice as slowly his bell locks out overhead 1.2 to 1.4 s after he stands, past the swing's one second's look after a rep (its own bell " +
            "tops 0.3 to 0.5 s after), so the swing reads his arm rising to 134 and 138 degrees, under its 142, and counts two of his four. A kettlebell snatch " +
            "cannot be done twice as slowly: its bell is carried up by the hips' snap (the research file: \"Snap your hips\"); as filmed, and 1.5 times as slowly, " +
            "every one is another movement under the swing, silent.",
        },
      },
    },
    sha256: "1164f94d03cb7cae9e8a47a1a05117996c95a858523b72687966662f67c7cee0",
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/Kettlebell Snatch.mp4, the video the clip members are shown was made from): the one man side on facing the picture's right, a beard " +
      "and a long bun, a grey T-shirt and black trousers, before a \"SWING THIS KETTLEBELL STUDIO\" banner, one kettlebell in his right hand, a caption \"Swing This KB Snatch Tips\" " +
      "at the bottom, a play button over him at 0.3 to 0.7 s; his feet below the picture nearly all through, the bell above it at each lockout. Overhead as it begins (0 to 0.6 s), " +
      "between his legs 1.5 to 1.6, overhead 2.3 to 2.8, between his legs 3.5 to 3.7, overhead 4.4 to 4.7, between his legs 5.5 to 5.6, overhead 6.3 to 6.7, between his legs " +
      "7.5 to 7.6, overhead 8.3 to 8.7 as it ends: four.",
    checked: {
      kinds: ["camera"],
      why:
        "54t-i, 2026-12-21: filmed by a hand that drifts 13 cm over the 8.7 s, slowly, second by second. The snatch is counted from the trunk's lean and read on the arm's lean, " +
        "angles a camera drifting beside him does not change; with his feet below the picture no height is read, and none decides.",
    },
  },
  {
    file: "movement-points/snatch_kettlebell_1",
    movement: "kettlebell-snatch",
    person: "man, kettlebell snatch, beanie",
    view: "front",
    reps: null,
    sets: false,
    under: {
      snatch: {
        open:
          "54t-iii: under the snatch his first kettlebell snatch, 0.6 to 2.8 s, counts one: the bell goes from the floor to a straight arm overhead in one lift " +
          "and he drops 0.32 of a leg under it, a power snatch with one hand, in every way the snatch reads.",
      },
    },
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/Kettlebell Snatch1): the one man facing the phone, shirtless, a red-trimmed black beanie, grey shorts and red shoes, a rack and green " +
      "plates beside him and people training behind him, one kettlebell in his right hand, a play button over him as it begins. Hiking the bell from the floor as it begins (0 to " +
      "0.4 s, the first snatch begun low), overhead 1.3 to 2.3, between his legs 2.9 to 3.1, overhead 3.9 to 4.4, between his legs 5.4 to 5.6, overhead 6.3 to 7.0, and between " +
      "his legs 7.6 to 7.8 as it ends: two by eye. Reported, never judged: the hand-held camera follows him closer, sliding up to 24 cm a second from 0.6 s, and his feet leave " +
      "the picture at times after 2.5 s, so the floor every height stands on moves with it (his hands read 1.79 legs up at the bottom of his first snatch); the model also finds " +
      "nobody at 5.53 and 7.93 s.",
  },
  {
    file: "movement-points/snatch_kettlebell_2",
    movement: "kettlebell-snatch",
    person: "woman, kettlebell snatch, maroon leggings",
    view: "front",
    reps: 2,
    sets: false,
    under: {
      snatch: {
        replayOpen: {
          replays: ["tilted left", "tilted right", "15 a second", "uneven", "shaky", "slower", "twice as slow"],
          why:
            "54t-iii: with the phone leaning, pictures dropped or shaken, or done more slowly, under the snatch her kettlebell snatches count one or two: the bell " +
            "goes from between her legs to a straight arm overhead in one lift and she dips under it, a power snatch with one hand; as filmed none.",
        },
      },
      "kettlebell-snatch": {
        open:
          "54t-i: facing the phone her trunk leans straight at it, and the picture refuses its lean from 40 degrees in 3D on (the deadlift's finding, 54l-i): a rep " +
          "begins only on the picture's own reading of the drive, so no snatch begins, and her small sways at lockout, 13 to 14 degrees, are no snatch either (her " +
          "two counted 0, nothing said). The snatch, as the swing, is counted side on or half turned, where its clip and its reference stand the phone (the bell " +
          "swung towards a phone in front is also in its path). She sets no number: her sways would set them from nothing.",
      },
    },
    seen:
      "2026-12-21 (54t-i; Kd's Kettlebells/Kettlebell Snatch2): the one woman facing the phone, a black T-shirt and maroon leggings, windows and plants behind her, one kettlebell " +
      "in her right hand, the free arm held out to her side, a caption \"THE SNATCH DROP\" at the bottom from 0.3 s, a play button over her as it begins. The bell rising from her " +
      "shoulder as it begins (0 to 0.3 s), overhead 0.6 to 1.0, between her legs 1.7 to 1.8, overhead 2.6 to 3.1, between her legs 3.8 to 4.0, and overhead 4.7 to 4.9 as it " +
      "ends: two.",
  },
  // ── The cleans (54t-ii): the clean, the high pull and the clean and jerk, three movements of their own, each counted from both hands
  //    rising from the thighs or the floor (`wrists height`). Kd's crossfit folders Barbell Clean and Jerk (5), Barbell Hang Power Clean (5),
  //    Dumbbell Power Clean (3) and Barbell Sumo Deadlift High Pull (7): each video counted by eye from 16 pictures drawn with the model's
  //    points (measured/<label>-look16), the one lifter followed in each. ───────────────────────────────────────────────────────────
  {
    file: "movement-points/hang_power_clean_barbell_1",
    movement: "clean",
    person: "man, cleans, F T-shirt",
    view: "side",
    reps: 2,
    sets: true,
    open: SQUAT_COUNTS_A_CATCH("under the squat his second catch, 4.8 to 5.6 s, counts one squat (its hips 0.22 of a leg down, its knees at 111.8)"),
    under: {
      "calf-raise": {
        told:
          "54t-ii: moved by the phone chip's gap, under the calf raise his drive, rising onto his toes as the bar leaves his thighs, is short of a calf raise: " +
          'told "Rise higher onto your toes to count." once, never counted. A clean\'s drive rises onto the toes as a calf raise does.',
      },
    },
    sha256: "fc7d47a7dd91daa475d0a46c9ac57e3ccb4c6310ce3dc5ddb5ee9eca9287ecd0",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Hang Power Clean1, the video the clip members are shown was made from, from 0.47 s): the one man side on facing the " +
      "picture's right, a navy T-shirt with an \"F\", grey shorts, a dark gym with a whiteboard behind him, a play button over him as it begins. At the hang, the bar at his " +
      "thighs, 0 to 0.4 s; dips 0.4, drives 0.8, catches the bar on his shoulders in a quarter squat 1.2 to 1.7, stands with it there 2.1 to 2.5, lowers it 2.9, at the hang " +
      "3.3 to 3.7, dips 4.2, drives 4.6, catches 5.0 to 5.4 and stands with it at his shoulders 5.8 to 6.2 as it ends: two.",
  },
  {
    file: "movement-points/hang_power_clean_barbell_2",
    movement: "clean",
    person: "woman, hang power clean, lime shorts",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "7590a2a7d93a62e6602485e04b186175c72768b389bd5d53e3b5524fd4e7b428",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Hang Power Clean2, measured in 54l): the one woman facing the phone, a white top and lime shorts, a busy gym behind her, a " +
      "play button over her as it begins. At the hang 0 to 1.0 s, hinges 1.3 to 1.7, drives 2.0, catches the bar on her shoulders 2.3 to 2.6, stands with it there 3.0 to " +
      "3.6, lowers it 4.0, drops it to the floor 4.3 and stands empty-handed 4.6 to 5.0: one.",
    checked: {
      kinds: ["camera"],
      why:
        "54t-ii, 2026-12-21: filmed by a hand that drifts 7 cm over its 5 s, never turning. The clean is counted from both hands' height above her own feet in each picture " +
      "and read on her joints' angles and her hands against her shoulders, which a slow drift beside her does not change.",
    },
  },
  {
    file: "movement-points/hang_power_clean_barbell_3",
    movement: "clean",
    cut: [0, 7.75],
    person: "woman, hang power clean, orange top",
    view: "side",
    reps: 1,
    sets: true,
    replayOpen: {
      replays: ["15 a second", "8 a second", "uneven", "twice as slow"],
      why: SQUAT_COUNTS_A_CATCH(
        "with fewer pictures, pictures dropped unevenly or done twice as slowly, under the squat her catch, 5.7 to 6.7 s, counts one squat (its hips 0.31 to 0.32 " +
          "of a leg down, its knees at 102 to 103); as filmed it stays just short of the squat's lines",
      ),
    },
    told: SQUAT_COUNTS_A_CATCH('at 8 pictures a second, under the squat her hang dip, 5.1 to 5.6 s, is read as a quarter squat short of its line and told "Go lower to count." once'),
    under: {
      deadlift: {
        open:
          "54t-ii: under the deadlift her hang dip, 5.0 to 5.5 s, counts one Romanian deadlift: she lowers the bar to just above her knees, her trunk 29 " +
          "degrees forward and her shoulders 0.31 of a leg down, past the deadlift's 0.30, and stands; her clean's turnover begins 0.2 s after, as its catch " +
          "begins the deadlift's next dip, and a rep is judged on what it had when the next begins, before the bar reaches her shoulders. Side on, the bar's " +
          "plate hides her hands, so \"hands stay low\" reads nothing. A Romanian deadlift to the knee moves just so: the next job that mends a deadlift's " +
          "moment after mends it.",
      },
    },
    sha256: "02fe25a9a383a8c672dcf346857b2ff64e7ad5fad2b1176570cae1f69afe23b4",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Hang Power Clean3): the one woman side on facing the picture's right, an orange top and grey shorts, a brick wall and a " +
      "television behind her, a play button over her at 1.1 s. Bent over the bar 0 to 2.7 s, stands up with it 3.3 (a deadlift, its bar on the floor first), at the hang 3.3 " +
      "to 4.9, dips 5.0, drives 5.4, catches the bar on her shoulders 6.0, stands with it there 6.5 to 7.1, lets it drop 7.6 and is bent over it 8.2: one. Played to 7.75 s: as she bends down after the bar, fast, the plain sign of a changed body fires at 7.80.",
  },
  {
    file: "movement-points/hang_power_clean_barbell_4",
    movement: "clean",
    person: "woman, cleans, ELEIKO wall",
    view: "front",
    reps: 1,
    sets: true,
    under: {
      "squat-jack": {
        replayOpen: {
          replays: ["15 a second", "8 a second", "uneven", "faster"],
          why: SQUAT_COUNTS_A_CATCH(
            "with fewer pictures, pictures dropped unevenly or done faster, under the squat jack her catch, 2.3 to 3.3 s, counts one jack: her feet jump apart " +
              "0.16 of a leg as she catches the bar in a squat, its hips 0.24 to 0.32 of a leg down and its knees at 107 to 108",
          ),
        },
      },
    },
    sha256: "4e127244a0fa76cd2167af392c1b9f6a27571de80adfa0df9ca10f5dc6e850ed",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Hang Power Clean4): the one woman facing the phone, a little turned, a grey T-shirt and black leggings, a brick wall with " +
      "an \"ELEIKO\" banner behind her, a play button over her as it begins. Bent at the bar as it begins, at the hang 0.4 to 1.2 s, dips 1.6, drives 2.0, catches the bar on " +
      "her shoulders in a squat 2.4 to 3.2, her elbows high, stands with it there 3.6 to 4.8, lowers it 5.2 and puts it on the floor 5.6 to 6.0: one.",
  },
  {
    file: "movement-points/hang_power_clean_barbell_5",
    movement: "clean",
    cut: [0, 2.6],
    person: "man, hang power clean, XULT caption",
    view: "front",
    reps: 1,
    sets: true,
    told: SQUAT_COUNTS_A_CATCH('under the squat his catch, 1.5 to 2.0 s, is a quarter squat short of its line and told "Go lower to count." (its hips 0.14 of a leg down)'),
    under: {
      curl: {
        told:
          "54t-ii: with a passer-by in front as the bar comes up, under the curl his clean, both forearms rising, is a curl lost from view: told \"Keep your upper " +
          "body in view.\" once, never counted.",
      },
    },
    sha256: "b78063f7d0e30587d388a086c4c1eac41922eaf43da2db0569593ae629b1e1b2",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Hang Power Clean5): the one man facing the phone, a little turned, a navy vest and purple shorts, blue XULT plates, a " +
      "caption \"Keep arms straight when pulling\" over the top of the picture all through, a play button over him to 0.3 s. At the hang 0 to 0.6 s, dips 0.6 to 1.0, drives " +
      "1.2, catches the bar on his shoulders 1.4 to 1.9 and stands with it there 2.1 to 2.5; the video jumps to another take at 2.63 s (his face, close), played to 2.6: " +
      "one.",
  },
  {
    file: "movement-points/power_clean_dumbbell_1",
    movement: "clean",
    cut: [1.5, 7.6],
    person: "man, dumbbell power clean, shirtless",
    view: "front",
    reps: 2,
    sets: true,
    told: SQUAT_COUNTS_A_CATCH('under the squat his second catch is a quarter squat short of its line and told "Go lower to count." (its knees at 126)'),
    under: {
      curl: {
        open:
          "54t-ii: under the curl his first clean from the floor, 1.1 to 2.6 s, counts one: facing the phone his bent trunk is refused on the picture, and what is left, " +
          "both forearms rising from the thighs to the shoulders with the upper arms still, is a curl's own movement. The two lines tried against it (the hips sinking " +
          "into the catch; the hands' travel, 0.85 of a leg against a curl's 0.63) each refused a proper preacher curl, whose seated lifter's leg the camera never sees " +
          "straight (round one, H3): a proper curl is never lost for it. No job yet, for Kd.",
      },
    },
    sha256: "098dba24b869ed5f36b075eb2451e41257630e7e5b799e7369a88ccd4477a133",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Dumbbell Power Clean1, the video the clip members are shown was made from, from 4.6 s): the one man facing the phone, shirtless, " +
      "black shorts, a dark room, a dumbbell in each hand. Holding them at his shoulders as it begins (0 to 0.8 s), lowers them past his thighs 1.6, at the floor 2.0 to " +
      "2.4, cleans them to his shoulders 2.8 and stands with them there 3.2 to 3.6, lowers them 4.0, at the floor 4.4 to 4.8, cleans them 5.4, stands 6.0 to 6.4, at the " +
      "floor 7.1, and cleans them again 7.9 to 8.7, cut off by a logo card from 8.83 s. Played from 1.5 s, the weights coming down, as a live set begins with them down, to " +
      "7.6: two.",
  },
  {
    file: "movement-points/power_clean_dumbbell_2",
    movement: "clean",
    person: "woman, dumbbell power clean, OPEX",
    view: "front",
    reps: 3,
    sets: true,
    sha256: "2ea844ac64e3306aaa81df4490d4d0cbf6cb53126a56fc7862d7b9613adfa4f1",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Dumbbell Power Clean2): the one woman facing the phone, an olive top and black shorts, a grey wall with \"OPEX\", a dumbbell in each " +
      "hand, \"POWER CLEAN\" low on the left from 1.2 s. Standing with the dumbbells at her thighs 0 to 0.6 s, at the floor 1.2 to 1.8, cleans them to her shoulders 2.4 to " +
      "3.0, stands with them there 3.1, lowers them 3.7, at the floor 4.3 to 4.9, cleans 5.5, stands 6.1, lowers 6.7, at the floor 7.3, cleans 7.9 to 8.5 and stands with " +
      "them at her shoulders 9.1 as it ends: three.",
  },
  {
    file: "movement-points/power_clean_dumbbell_3",
    movement: "clean",
    person: "woman, dumbbell power clean, teal top",
    view: "side",
    reps: 3,
    sets: true,
    open: SQUAT_COUNTS_A_CATCH("under the squat her second catch, 5.0 to 5.6 s, counts one squat (its hips 0.31 of a leg down, its knees at 114.2)"),
    phoneOpen: {
      why: "54t-ii: under the squat her second catch, on the edge of the squat's lines (its knees at 114.2), counts one squat on the laptop's reading and none on the phone's.",
      differences: ["the laptop counts 1, the phone 0", "the phone does not say 5.0 s counted"],
    },
    under: {
      curl: {
        replayOpen: {
          replays: ["passer-by"],
          why:
            "54t-ii: with a passer-by in front between her cleans, hiding her trunk as she bends to the floor, under the curl one of her cleans counts one, as Dumbbell " +
            "Power Clean1's does as filmed: both forearms rise from the thighs to the shoulders. No job yet, for Kd.",
        },
      },
      "squat-jack": {
        told:
          "54t-ii: under the squat jack, as she lowers the dumbbells after her third clean, her feet step apart as she sinks to the floor and the jack " +
          'reads them going wide, short of its depth: told "Go lower to count." once, never counted as filmed.',
        replayOpen: {
          replays: ["shaky", "chip's gap", "slower", "twice as slow"],
          why: SQUAT_COUNTS_A_CATCH("with shaken points, the chip's gap or done slower, under the squat jack her feet stepping apart as she sinks count one jack"),
        },
        phoneOpen: {
          why: SQUAT_COUNTS_A_CATCH("on the phone's reading, as filmed, under the squat jack two of her catches, 2.5 and 5.0 s, count as jacks, her feet read going wide as she sinks"),
          differences: [
            "the laptop counts 0, the phone 2",
            "the laptop says 7.7 s short (knees bent), the phone 2.5 s counted",
            "the phone also says 5.0 s counted",
            'the coach says "Go lower to count." on the laptop, "" on the phone',
          ],
        },
      },
    },
    sha256: "a029a1a769a44e623d5ea4379d1af729db70caab908fa56771d5b55208a42a50",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Dumbbell Power Clean3): the one woman side on facing the picture's right, a teal T-shirt and navy leggings, a white brick wall, a " +
      "dumbbell in each hand, a \"Subscribe\" caption low on the left. Standing with the dumbbells at her thighs 0 to 0.6 s, at the floor 1.7, cleans them to her shoulders " +
      "2.3 to 2.8, stands with them there 3.4, at the floor 4.0, cleans 4.6 to 5.1, stands 5.7, lowers them 6.3, at the floor 6.8, cleans 7.4 to 8.0 and stands with them at " +
      "her shoulders 8.5 as it ends: three.",
  },
  {
    file: "movement-points/sumo_deadlift_high_pull_1",
    movement: "high-pull",
    cut: [0, 3.0],
    person: "man, cleans, F T-shirt",
    view: "between",
    reps: null,
    sets: false,
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Sumo Deadlift High Pull1, measured in 54l): the man of the hang power clean reference, half turned to the phone. Rising " +
      "from the bar as it begins, the bar at his chest 0.6 to 0.8 s with his elbows out, lowering 1.0, at the hang 1.3 to 1.5, back to the floor 1.9 to 3.0; the video jumps " +
      "to another take at 3.03 s, played to 3.0. Reported, never judged: by eye his one pull, begun before the video, reaches his lower chest, and the model's points put " +
      "his hands 0.36 of a leg below his shoulders at its top, short of a high pull's chin, so a person cannot be sure it is one.",
  },
  {
    file: "movement-points/sumo_deadlift_high_pull_2",
    movement: "high-pull",
    person: "man, sumo deadlift high pull, facing, small",
    view: "front",
    reps: null,
    sets: false,
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Sumo Deadlift High Pull2, measured in 54l): a man facing the phone, small in the picture, a white T-shirt, a blue wall, " +
      "filmed by a hand that drifts 17 cm. At the bar 0.6 to 1.5 s, stands up with it 1.8 to 2.1, the bar at his hips with a small shrug 2.1 to 3.6 (the model's points put " +
      "his hands half a leg below his shoulders), back to the floor 3.9 to 4.2. Reported, never judged: by eye a sumo deadlift with a shrug, the bar never above his belly, " +
      "and the camera moves.",
  },
  {
    file: "movement-points/sumo_deadlift_high_pull_3",
    movement: "high-pull",
    person: "woman, cleans, ELEIKO wall",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "3636321f08279d1c064cf6cc8259e524b0b79f95d9372da624d98e1e3bb58f05",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Sumo Deadlift High Pull3, the video the clip members are shown was made from, from 2.7 s): the woman of Barbell Hang Power " +
      "Clean4, half turned to the phone, a wide stance, the \"ELEIKO\" banner behind her, a play button over her as it begins. Standing 0 to 0.6 s, walks into the bar 0.6, " +
      "bent at it 1.2 to 2.4, pulls it to her chin 3.4 to 3.7, her elbows high and out, lowers it 4.3, bent at the bar 4.9, pulls 5.5, lowers 6.1, bent at it 6.8, pulls 7.9 " +
      "and lowers it 8.5, bent at it 9.1 as it ends: three.",
  },
  {
    file: "movement-points/sumo_deadlift_high_pull_4",
    movement: "high-pull",
    cut: [0, 5.57],
    person: "man, high pull, grey T-shirt, white doors",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "27eadf092f14235e54e45bdf65020a7a162b4767134888e486d3fea8a65ed6c8",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Sumo Deadlift High Pull4): the one man half turned to the phone, a grey T-shirt and black leggings, white doors and " +
      "kettlebells behind him, a play button over him as it begins. Bent at the bar as it begins, pulls it to his chin 0.6 to 0.8 s, lowers it 1.3 to 1.7, at the bar 1.7 to " +
      "2.1, pulls 2.5 to 3.0, lowers 3.4 to 3.8, pulls 4.2 to 4.6 and lowers it 5.1 to 5.5; the video jumps to another take at 5.60 s, played to 5.57: three.",
  },
  {
    file: "movement-points/sumo_deadlift_high_pull_5",
    movement: "high-pull",
    cut: [1.45, 7.7],
    person: "man, sumo deadlift high pull, SF T-shirt",
    view: "front",
    reps: 3,
    sets: true,
    open:
      "54t-ii: under the squat, as the sumo deadlift facing the phone of 54l-i, two of his pulls count as squats: each time he lowers the bar from his chin " +
      "to the floor and pulls it up he moves as a sumo squat holding a weight between the legs does (his hips 0.39 to 0.41 of a leg down, his knees at 98), " +
      "and the squat cannot tell the bar's height from a sumo squat's goblet (54l's review, H1). Until such a sumo squat is filmed (54, the squat's twins).",
    under: {
      thruster: {
        told:
          "54t-ii: under the thruster, the bar coming down from his chin reads as racked for a moment, and his sumo pull's dip is short of the thruster's squat: " +
          'told "Go lower to count." on two of his pulls, never counted. A thruster is pressed from the shoulders, never pulled from the floor.',
      },
    },
    sha256: "680d071caa13b9a194e64051e5eb68da105b2e2f4b45303f3b071434f855e1a0",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Sumo Deadlift High Pull5): the one man facing the phone, a black \"SF\" T-shirt and shorts, a wide stance, a dark gym with a " +
      "kettlebell logo. Pulling up as it begins, the bar at his knees, at his chin 0.5 to 1.0 s, at the bar 1.5, his chin 2.6 to 3.1, the bar 3.6, his chin 4.6 to 5.1, the " +
      "bar 5.6, his chin 6.7 to 7.2, the bar 7.7 as it ends. Played from 1.45 s, his arms straight as he lowers the bar after the first, begun before the video (a live set begins at the bar): three.",
  },
  {
    file: "movement-points/sumo_deadlift_high_pull_6",
    movement: "high-pull",
    person: "man, high pull, red T-shirt, white background",
    view: "between",
    reps: 1,
    sets: true,
    under: {
      deadlift: {
        told:
          "54t-ii: with a passer-by in front at the bottom of his pull, the deadlift loses the rep it had begun as he stands up with the bar and says what the " +
          'camera says to any rep it loses, "Keep your whole body in view.", never a count.',
      },
    },
    sha256: "1071f187f2bf859ca1b6d77a17fa31d00385399134bf6cb5b25bd7ea8e036952",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Sumo Deadlift High Pull6): the one man half turned to the phone on a plain white background, a red T-shirt and black " +
      "shorts, green plates, \"PULL\" at the top left and a play button over him to 0.4 s. Rising from the bar as it begins, the bar at his chin 0.5 to 0.9 s, lowering 1.0 to " +
      "1.6, back on the floor 2.0 to 2.6 as it ends: one.",
  },
  {
    file: "movement-points/sumo_deadlift_high_pull_7",
    movement: "high-pull",
    person: "woman, sumo deadlift high pull, black wall",
    view: "between",
    reps: 4,
    sets: true,
    open:
      "54t-ii: under the squat her second pull, 3.1 to 3.9 s, is a sumo squat holding a weight between the legs in every reading but one, by 0.12 of a degree " +
      "(its knees at 114.6 against 115, its hips and knees 34.12 apart against 34), as Barbell Sumo Deadlift High Pull5's and the sumo deadlift's facing the " +
      "phone (54l's review, H1): counted 0 as filmed, once from a phone on the floor (shown). Held as another movement it would draw the squat's \"chest up\" " +
      "in to 44 with a person left out, refusing proper squats, so it sets no line of the squat's. Until such a sumo squat is filmed (54, the squat's twins).",
    phoneOpen: {
      why:
        "54t-ii: under the squat, on the phone's reading, as she lowers the bar after her first pull in her wide stance, 3.1 s, the squat reads a sumo " +
        'squat short of its knees and tells her "Go lower to count." once, as a push press\'s dip is (52b-i); the laptop\'s reading says nothing. Never counted.',
      differences: ["the phone also says 3.1 s short (knees bent)", 'the coach says "" on the laptop, "Go lower to count." on the phone'],
    },
    under: {
      "calf-raise": {
        told:
          "54t-ii: with fewer pictures, under the calf raise her second pull's finish, 4.0 to 4.6 s, rising onto her toes as the bar reaches her chin, is short " +
          'of a calf raise: told "Rise higher onto your toes to count." once, never counted.',
        replayOpen: {
          replays: ["passer-by"],
          why:
            "54t-ii: with a passer-by in front between her pulls, under the calf raise her second pull's finish, 4.2 to 4.4 s, counts one calf raise: what the " +
            "passer-by leaves of her rise onto her toes is 0.11 of a leg up, over her toes, the knees straight. A high pull's finish rises onto the toes as a calf " +
            "raise does. No job yet, for Kd.",
        },
      },
      deadlift: {
        replayOpen: {
          replays: ["twice as slow"],
          why:
            "54t-ii: done twice as slowly, under the deadlift three of her pulls count as sumo deadlifts: she stands up with the bar first and pulls it to her " +
            "chin after the deadlift has judged the rep, her hands still more than 0.27 of a leg under her shoulders while it looks. A sumo deadlift high " +
            "pull is a sumo deadlift with the pull on top. No job yet, for Kd.",
        },
      },
      curl: {
        replayOpen: {
          replays: ["twice as slow"],
          why:
            "54t-ii: done twice as slowly, under the curl her last pull, 7.4 to 7.8 s as filmed, counts one curl: her elbows bend to 103 degrees with the upper " +
            "arm 40 degrees from hanging, a curl's own movement. No job yet, for Kd.",
        },
      },
    },
    sha256: "698fc4481bb7f51ba216a501d76de78465e88ab5c59e511c03c3159f6d158bff",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Sumo Deadlift High Pull7): the one woman half turned to the phone, a black top and grey leggings, a wide stance, a black " +
      "brick wall and a rack, a play button over her as it begins. Bent at the bar as it begins, standing up with it 1.1 to 1.6 s, pulls it to her chin 2.7, lowers 3.3, " +
      "pulls 4.4, lowers 4.9, pulls 6.0, lowers 6.6, pulls 7.7 and lowers it 8.2 as it ends: four.",
  },
  {
    file: "movement-points/clean_and_jerk_barbell_1",
    movement: "clean-and-jerk",
    cut: [0, 10.15],
    person: "man, clean and jerk, cap",
    view: "between",
    reps: 1,
    sets: true,
    replayOpen: {
      replays: ["twice as slow"],
      why: SQUAT_COUNTS_A_CATCH("done twice as slowly, under the squat his catch in a deep front squat, 3.6 to 5.0 s as filmed, counts one squat (its hips 0.78 of a leg down, its knees at 54)"),
    },
    under: {
      "push-press": { open: PUSH_PRESS_COUNTS_A_JERK },
      "squat-jack": {
        told:
          "54t-ii: with fewer or uneven pictures, shaken points or done faster, under the squat jack his split jerk's landing, his feet jumping apart as he " +
          'sinks under the bar overhead, reads as a jack short of its depth: told "Go lower to count." once, never counted (the split jerks of 54s-i, the same).',
      },
    },
    sha256: "28cb11ac254cfbc6c57b69cea13c92fad7ac234e72bf500429ce4b0d6b2cd6b4",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Clean and Jerk1): the one man half turned to the phone, a cap and a black T-shirt, a warehouse gym with people far behind " +
      "him, a play button over him at 0.7 s. Bent at the bar 0 to 1.5 s, pulls it 1.5 to 2.9, catches it on his shoulders in a front squat 4.4, stands with it there 5.1 to " +
      "7.4, dips 8.1, splits under it overhead 8.8, brings his feet together under it 9.6, drops it to the floor by 10.3 and is bent over it 11.0 as it ends: one. Played to 10.15 s: as he drops the bar and bends after it, fast, the plain sign of a changed body fires at 10.20.",
  },
  {
    file: "movement-points/clean_and_jerk_barbell_2",
    movement: "clean-and-jerk",
    person: "man, clean and jerk, green turf",
    view: "between",
    reps: null,
    sets: false,
    under: { "push-press": { open: PUSH_PRESS_COUNTS_A_JERK } },
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Clean and Jerk2): a man half turned to the phone, a black T-shirt, green turf and a rack behind him. Bent at the bar 0 to " +
      "0.8 s, stands up 1.6, catches the bar on his shoulders 2.4, stands with it there 3.2 to 8.0, splits under it overhead 9.6, overhead 10.4, back on his shoulders 11.2, " +
      "lowering it 12.0. Reported, never judged: the video check finds the camera drifting 29 cm and zooming 5% over the whole video (a hand); one by eye.",
  },
  {
    file: "movement-points/clean_and_jerk_barbell_3",
    movement: "clean-and-jerk",
    person: "woman, clean and jerk, people behind",
    view: "front",
    reps: null,
    sets: false,
    open:
      "54t-ii, reported: under the squat her deep jerk dip, 9.2 to 9.9 s, counts one squat: with the bar on her shoulders she sinks 0.32 of a leg, her knees at 98, " +
      "a front squat's dip in every way the squat reads. The push press's dip is told \"Go lower to count.\" as a quarter squat (52b-i); hers goes as deep as a squat.",
    under: {
      "push-press": {
        open: PUSH_PRESS_COUNTS_A_JERK,
        phoneOpen: {
          why: "54t-ii, reported (the camera moves): under the push press her jerk counts one on the laptop's reading and none on the phone's.",
          differences: ["the laptop counts 1, the phone 0", "the phone does not say 10.1 s counted"],
        },
      },
      thruster: {
        phoneOpen: {
          why:
            "54t-ii, reported (the camera moves): under the thruster, on the phone's reading her deep jerk dip with the bar on her shoulders, 9.3 s, " +
            'reads as a thruster\'s squat short of its depth and is told "Go lower to count." once; the laptop\'s says nothing. Never counted.',
          differences: ["the phone also says 9.3 s short (depth)", 'the coach says "" on the laptop, "Go lower to count." on the phone'],
        },
      },
    },
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Clean and Jerk3): a woman facing the phone, a little turned, a white vest, other people behind her, a play button over her " +
      "at 0.9 s. Bent at the bar 0 to 3.5 s, pulls 4.4, catches the bar on her shoulders 5.2, stands with it there 6.1 to 8.7, dips deep 9.6, splits under it 10.5, overhead " +
      "11.3 to 12.2, lowering it as it ends. Reported, never judged: the video check finds the camera sliding up to 9 cm a second from 0.47 to 1.77 s and drifting 8 cm " +
      "after, and her feet out of the picture from 12.03 s; one by eye.",
  },
  {
    file: "movement-points/clean_and_jerk_barbell_4",
    movement: "clean-and-jerk",
    cut: [0, 11.9],
    person: "woman, clean and jerk, LA athletics",
    view: "between",
    reps: 1,
    sets: true,
    under: {
      "push-press": { open: PUSH_PRESS_COUNTS_A_JERK },
      "squat-jack": {
        replayOpen: {
          replays: ["passer-by at the bottom"],
          why: SQUAT_COUNTS_A_CATCH(
            "with a passer-by in front at the bottom, under the squat jack her catch in a deep front squat, 2.6 to 4.1 s, counts one jack: her feet jump apart " +
              "0.22 of a leg as she drops under the bar, its hips 0.59 of a leg down",
          ),
        },
      },
    },
    sha256: "ce95faf3b4e68e330d5ade1537af31b1f057126cfabdd2ef7114cf0fcaf6df5c",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Clean and Jerk4, the video the clip members are shown was made from, from 1.70 s): the one woman half turned to the phone, " +
      "a grey top and black shorts, wooden doors and \"LA athletics\" lit up behind her, a play button over her as it begins. Crouched at the bar 0 to 1.6 s, pulls it 2.5, " +
      "catches it on her shoulders in a deep front squat 3.3, stands 4.1, holds it there 4.9 to 5.7, dips 6.5, splits under it overhead 7.4 to 8.2, brings her feet together " +
      "under it 9.0 to 9.8, lowers it to her shoulders 10.6 and to the floor 11.4, crouched at it 12.3 as it ends: one. Played to 11.9 s: as she crouches to the bar, fast, the plain sign of a changed body fires at 11.93.",
  },
  {
    file: "movement-points/clean_and_jerk_barbell_5",
    movement: "clean-and-jerk",
    cut: [0, 13.85],
    person: "woman, clean and jerk, USA weightlifting",
    view: "front",
    reps: 1,
    sets: true,
    replayOpen: {
      replays: ["twice as slow"],
      why: SQUAT_COUNTS_A_CATCH("done twice as slowly, under the squat her catch in a deep front squat, 1.4 to 3.0 s as filmed, counts one squat (its hips 0.67 of a leg down, its knees at 52)"),
    },
    under: {
      "push-press": { open: PUSH_PRESS_COUNTS_A_JERK },
      "face-pull": {
        told:
          "54o-ii: with 8 pictures a second, her arms between the clean and the jerk read held out at her shoulders' height and her elbows closing a little read as a face pull stopped " +
          'short: told "Pull the rope to your face to count." once, never counted. As filmed and under every other replay the face pull says nothing.',
      },
      "high-pull": {
        replayOpen: {
          replays: ["slower", "twice as slow"],
          why: SLOW_CLEAN_AND_JERK(
            "the high pull gives one rep: it is ended there, and the bar coming down from overhead to her hips and lifting a little, 13.0 to 13.9 s as filmed, " +
              "is read afresh as a pull to the chin, one",
          ),
        },
      },
      "squat-jack": {
        told:
          "54t-ii: under the squat jack, her split jerk's landing, her feet jumping apart as she sinks under the bar overhead, reads as a jack short of its depth: " +
          'told "Go lower to count." once, never counted (the split jerks of 54s-i, the same).',
      },
    },
    sha256: "24ba0d94606bf370f65ff98190defe649fc3635b88d7547e6dea70f3dd9fbaf8",
    seen:
      "2026-12-21 (54t-ii; Kd's crossfit/Barbell Clean and Jerk5): the one woman facing the phone, a little turned, a black top and maroon leggings, racks and a \"USA " +
      "Weightlifting\" banner behind her, a play button over her as it begins. Crouched at the bar 0 to 1.0 s, pulls it 1.0, catches it on her shoulders in a deep front " +
      "squat 2.0, stands 2.9, holds it there 3.8 to 7.6, dips 8.6, splits under it overhead 9.6, brings her feet together under it 10.5 to 12.4, lowers it 13.4 and puts it " +
      "on the floor 14.3 as it ends: one. Played to 13.85 s: as she lowers the bar and bends after it, fast, the plain sign of a changed body fires at 13.90.",
  },
  // ── The rows (54o-i), two movements of their own: the bent-over row (Kd's Bent-Over Barbell Row and One-Arm Kettlebell Row folders) and the
  //    seated row (his low row cable, seated plate loaded low row and "seated row variation look at vid"), each counted by eye from pictures
  //    at 2 to 6 a second with the time printed on each, the model's points drawn on 8 of them, 2026-12-28. A rep is from the arm hanging or
  //    held out straight, the elbow back, and the arm straight again. ──────────
  {
    file: "movement-points/row_barbell",
    movement: "bent-over-row",
    person: "man, black T-shirt, red shorts, barbell row",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "b1f7f3deedb90cdbdee5f9829d46708e69880005fa33dc2d93899097efef3f55",
    seen:
      "2026-12-28 (54o-i; Kd's Bent-Over Barbell Row2, the source of the barbell row clip members are shown; kept since 52a as another movement's): " +
      "from his left and a little in front. Arms straight (0 to 0.6 s), bar at his belly (1.0 to 1.3), straight (1.9 to 2.4), belly (2.9 to 3.1), " +
      "straight (4.0 to 4.4), belly (4.8 to 5.1), straight (5.8 to 6.1): three. He stands up with the bar from 6.2 s.",
  },
  {
    file: "movement-points/row_barbell_3",
    cut: [0, 4.37],
    movement: "bent-over-row",
    person: "man, maroon vest, barbell row",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "4748b289ae3654017c25ed41584af822ad8efeba588ae529e4164ae11c1da043",
    seen:
      "2026-12-28 (54o-i; Kd's Bent-Over Barbell Row3, \"Correct form\"): side on, facing right. Arms straight (0 s), bar at his belly (0.7 to 1.0), " +
      "straight (2.0 to 2.4), belly (3.1 to 3.5) and all but straight as the picture changes to another take (4.37): two.",
  },
  {
    file: "movement-points/row_barbell_1",
    cut: [15.45, 17.4],
    movement: "bent-over-row",
    person: "man, black cap and vest, barbell row",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "a502f2a70834c901435b9d72f76bf1356337b36b5ed79d1e606a1efc5ffe381f",
    seen:
      "2026-12-28 (54o-i; Kd's Bent-Over Barbell Row1, a coach's video of many short takes; this one ticked as the right path): side on. Arms " +
      "straight (15.5 s), bar at his belly (16.2 to 16.4), straight (17.3): one.",
  },
  {
    file: "movement-points/row_barbell_1",
    cut: [17.6, 20.0],
    movement: "bent-over-row",
    person: "man, black cap and vest, barbell row",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "a502f2a70834c901435b9d72f76bf1356337b36b5ed79d1e606a1efc5ffe381f",
    seen:
      "2026-12-28 (54o-i; the same video's next take): half turned to the phone, a drawing of the back's muscles beside him. Arms straight (17.7 " +
      "s), bar at his belly (18.7 to 18.9), straight (19.9): one.",
    checked: { kinds: ["camera"], why: "A phone held by hand: it slides and drifts beside him. A row is read from the arm's own angles, which a camera sliding along beside a person does not change." },
  },
  {
    file: "movement-points/row_kettlebell_correct",
    cut: [1.4, 4.07],
    movement: "bent-over-row",
    person: "woman, black cap, burgundy leggings, kettlebell row",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "fed4f1524babde8d3be1d56493ea02eeaf6e57729278bfa8ae0d8a83e01a4e5a",
    seen:
      "2026-12-28 (54o-i; Kd's One-Arm Kettlebell Row correct, the source of the kettlebell row clip members are shown): side on, the bell in the " +
      "hand nearer the phone, the other on a bench. Bell at her hip (0 to 0.3 s), arm straight (1.6 to 2.1), hip (2.8 to 3.1), straight (4.0): one " +
      "from straight to straight, played from 1.4 s. The video jumps to a wrong-form take at 4.10 s.",
  },
  {
    file: "movement-points/row_kettlebell_wrong",
    cut: [1.4, 4.93],
    movement: "bent-over-row",
    person: "woman, black cap, burgundy leggings, kettlebell row",
    view: "side",
    reps: 1,
    sets: false,
    sha256: "89c7cb9d54ef5b5c0acc5f8965243c98fe93d4ca4c8933b46fda117d3647164b",
    seen:
      "2026-12-28 (54o-i; Kd's One-Arm Kettlebell Row wrong): the same woman, pulling the bell straight up to her chest, not to her hip. On its way " +
      "up as it begins; arm straight (1.6 to 1.9 s), bell up (2.5), straight (3.6 to 3.9), up (4.5) and not yet down as it ends: one from straight " +
      "to straight, played from 1.4 s.",
  },
  {
    file: "movement-points/fresh_row_kettlebell",
    cut: [0, 5.5],
    movement: "bent-over-row",
    person: "man, blue T-shirt, yellow shorts, kettlebell row",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "fcd4ea393923358bd344d3ec64cd55fb80e3761c4d4f9a095c36902e7537383b",
    seen:
      "2026-12-28 (54o-i; Kd's One-Arm Kettlebell Row1; kept since 52a as another movement's): side on, facing right, the bell in the hand nearer " +
      "the phone, one foot forward, a play button over him to 0.4 s. Arm straight (0.2 to 1.1 s), bell at his hip (1.6 to 1.8), straight (2.4 to " +
      "2.7), hip (3.1 to 3.4), straight (4.0 to 4.3), hip (4.7 to 4.9), straight (5.4): three. The video jumps to another take at 5.57 s.",
  },
  {
    file: "movement-points/row_kettlebell_2",
    movement: "bent-over-row",
    person: "man, blue T-shirt, white wall, kettlebell row",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "578bd4b2154f9aa5fd5aa7b9ad063fd0e2b4e9b9efde1b66b4750d6669c27fc6",
    seen:
      "2026-12-28 (54o-i; Kd's One-Arm Kettlebell Row2): side on, facing left, the bell in the hand nearer the phone, one foot forward, a play " +
      "button over him to 0.6 s. Arm straight (0 to 2.1 s), bell at his hip (2.6 to 3.3), straight (4.2 to 5.2), hip (5.7 to 6.6), straight (7.2 to " +
      "8.2) and at his hip again as the video ends (8.7 to 9.8): two.",
  },
  {
    file: "movement-points/row_cable_1",
    cut: [3.5, 14.35],
    movement: "seated-row",
    person: "man, blue vest, red shorts, cable row",
    view: "side",
    reps: 5,
    sets: true,
    sha256: "d987409bf948ed0eb37b98c5c29a0d7fbfbb6ed3a95fedd1605c9d7126f6cefd",
    seen:
      "2026-12-28 (54o-i; Kd's low row cable, the source of the cable row clip members are shown): side on, facing left, his back swinging about 70 " +
      "degrees with each pull. After a close-up of the handle (to 1.57 s): arms out (1.7), pulled (2.6 to 2.8), out (3.6 to 4.0), pulled (4.8), out " +
      "(5.7 to 6.2), pulled (7.1), out (8.0 to 8.4), pulled (9.2), out (10.2 to 10.6), pulled (11.4), out (12.3 to 12.7), pulled (13.5) and out " +
      "(14.3): six. He bends his knees to put the handle down after 14.4 s.",
  },
  {
    file: "movement-points/row_cable_3",
    movement: "seated-row",
    person: "man, black vest, grey shorts, cable row",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "a26d7eee298fef1c7572cff4937e123854496756bce196acb779a56d8073d13c",
    seen:
      "2026-12-28 (54o-i; Kd's seated row3): side on and a little from the front, facing right. Pulled (0 to 0.7 s), arms out (2.1 to 3.3), pulled " +
      "(4.2 to 5.1) and out (6.2 to 6.6): one from out to out.",
    checked: { kinds: ["camera"], why: "A phone held by hand: it slides and drifts beside him. A row is read from the arm's own angles, which a camera sliding along beside a person does not change." },
  },
  {
    file: "movement-points/row_cable_wide_bar",
    movement: "seated-row",
    person: "man, black cap, dark gym, cable row",
    view: "side",
    reps: 7,
    sets: true,
    sha256: "ec6813d565d2ec07c176f927ef360eb84b6dc5913988f4605f392b8590781890",
    seen:
      "2026-12-28 (54o-i; the left half of Kd's seated row1, one man filmed twice side by side, cut apart on the laptop and never kept): facing " +
      "right, a wide bar, elbows out, his shins below the picture. Pulled (0 to 0.4 s), then out and pulled, the pulls at 3.0, 6.0, 9.0, 12.1, " +
      "15.1, 18.2 and 21.2 s and out again at 22.7: seven.",
  },
  {
    file: "movement-points/row_cable_close_grip",
    movement: "seated-row",
    person: "man, black cap, dark gym, cable row",
    view: "side",
    reps: 7,
    sets: true,
    sha256: "62b76a9fd2090960aaa613b71c0bac0e15711580ca955859f4426f425d1ce013",
    seen:
      "2026-12-28 (54o-i; the right half of the same video): the same man, a close grip, elbows by his sides. Pulled (0 to 0.4 s), then out and " +
      "pulled, the pulls at 3.2, 6.0, 9.3, 12.1, 15.3, 18.1 and 21.4 s and out again at 22.7: seven.",
  },
  {
    file: "movement-points/row_cable_two_handles",
    movement: "seated-row",
    person: "man, black cap, dark gym, cable row",
    view: "side",
    reps: 4,
    sets: true,
    sha256: "55d25309ebc931b34576ddd7fac09c13aa8ed2d372181e305be7016790b80de1",
    seen:
      "2026-12-28 (54o-i; the top half of Kd's seated row2, the same man filmed twice one above the other, cut apart on the laptop and never kept): " +
      "two single handles. Arms out (0 s), the pulls at 1.2, 4.7, 7.5 and 10.8 s, and out again at 12.2: four; he begins another as it ends.",
  },
  {
    file: "movement-points/row_cable_rope",
    movement: "seated-row",
    under: {
      curl: {
        told:
          "54o-i: under the curl, his rope rows done twice as slowly are told \"Keep your upper body in view.\" once, never counted: one forearm turns up as the rope " +
          "comes to his chest, and the picture then gives neither elbow. As filmed and under every other replay the curl says nothing.",
      },
      "seated-row": {
        replayOpen: {
          replays: ["8 a second"],
          why:
            "54o-i: with 8 pictures a second, and some ways of dropping pictures unevenly, his third pull is lost, 3 of 4: his elbows out and high, the picture gives neither elbow " +
            "from the arms out to the rope at his chest, and a rep begins only on the picture's own reading. As filmed, at 15 a second and shaken all four count. The " +
            "phone answers 17 to 20 a second.",
        },
      },
    },
    person: "man, black cap, dark gym, cable row",
    view: "side",
    reps: 4,
    sets: true,
    sha256: "53f67fbd2f7957a5d5aab611d06eb86a155e9defd52a83d749e6a33c49504dd6",
    seen:
      "2026-12-28 (54o-i; the bottom half of the same video): the same man, a rope, elbows high and out. Arms out (0 s), the pulls at 1.4, 5.0, 7.8 " +
      "and 11.2 s, and out again at 12.4: four.",
  },
  {
    file: "movement-points/row_plate_1",
    cut: [0, 12.65],
    movement: "seated-row",
    person: "man, grey vest, black cap, Technogym plate row",
    view: "side",
    reps: 4,
    sets: true,
    sha256: "d03d0da6326e8289d5368df2bc0432b3a856551be0043bf508f5a2c962632b98",
    seen:
      "2026-12-28 (54o-i; Kd's seated plate loaded low row1): side on, facing left, his chest at the pad, the big plate over his head. Pulled (0 to " +
      "0.6 s), out (1.7 to 2.2), then the pulls at 2.7, 4.9, 7.2 and 10.3 s, each out again after, the last at 11.9 to 12.6: four. A fifth is not yet all the way out as the video jumps to another take (14.37 s).",
    checked: { kinds: ["camera"], why: "A phone held by hand: it slides and drifts beside him. A row is read from the arm's own angles, which a camera sliding along beside a person does not change." },
  },
  {
    file: "movement-points/row_plate_2",
    cut: [0, 6.83],
    movement: "seated-row",
    person: "man, black vest, brown shorts, plate row",
    view: "between",
    reps: null,
    sets: false,
    sha256: "d0f80d97549fe6ed781d6dbaaa97ba8b426048c4a508af5cb5e31a413420b68c",
    seen:
      "2026-12-28 (54o-i; Kd's seated plate loaded low row2): from behind him and to his right, the camera walking round him and back (it slides up " +
      "to 10 cm a second from 3.8 s) and then jumping to another take (6.87 s). A moving camera, reported, never judged.",
  },
  {
    file: "movement-points/row_plate_3",
    movement: "seated-row",
    person: "man, black hoodie, maroon shorts, plate row",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "375bcca73efa3e5a91c69e7d9fcc1bb3b710c0d20df7d7cffa3b5e4bbc18e03b",
    seen:
      "2026-12-28 (54o-i; Kd's seated plate loaded low row3, the source of the plate-loaded row clip members are shown): side on, facing left, the " +
      "big plate over his face with the arms out. Pulled (0 to 0.5 s), out (1.5 to 1.9), pulled (2.6), out (3.7 to 4.1), pulled (4.6 to 4.8), out " +
      "(5.9 to 6.4), pulled (6.9) and out (8.0 to 8.6): three; he begins another as it ends.",
    checked: { kinds: ["fade", "camera"], why: "A phone held by hand: it slides and drifts beside him. A row is read from the arm's own angles, which a camera sliding along beside a person does not change." },
  },
  {
    file: "movement-points/row_plate_4",
    cut: [0, 16.2],
    movement: "seated-row",
    person: "man, black T-shirt, green machine, plate row",
    view: "side",
    reps: 5,
    sets: true,
    sha256: "189f865faec1796c49999339e68fbc710513fec824b46fb21c02266e6b5bca5f",
    seen:
      "2026-12-28 (54o-i; Kd's seated plate loaded low row4): side on, facing left, a play button over him to 0.4 s. Arms out (0 s), pulled (1.0), " +
      "out (2.1 to 3.1), pulled (4.0), out (4.9 to 6.0), pulled (6.8), out (7.5 to 8.9), then he sits back with his arms all but straight to show " +
      "the start (9.2 to 10.4), out (11.0 to 11.6), pulled (12.1), out (13.2 to 14.2), pulled (14.8) and out (15.7 to 16.2): five.",
    checked: { kinds: ["camera"], why: "A phone held by hand: it slides and drifts beside him. A row is read from the arm's own angles, which a camera sliding along beside a person does not change." },
  },
  // ── The leg machines (54r): Kd's leg extension, lying Leg Curl, Multi-Gym Leg Curl and horizontal leg press ─────────────
  {
    file: "movement-points/leg_extension_1",
    cut: [1.9, 7.3],
    movement: "leg-extension",
    under: {
      "leg-extension": {
        open:
          "54r: filmed from half in front, where the roller lies over both his feet with the legs out and the model guesses them: his knee reads 108 degrees bent, " +
          "138 on the way up, and from there nothing true until he is on his way down. So the camera counts nothing and says nothing there, and the coach tells the " +
          "member to stand the phone to the side (`side` and `overPicture` in CAMERA_EXERCISES). Read without the rule on how the foot swings up it counted 2 as filmed, 0 to 3 " +
          "with the phone 4 degrees further round, and told him his straight legs were not.",
      },
    },
    person: "man, black vest, curly hair, white machine",
    view: "between",
    reps: 2,
    sets: false,
    sha256: "54ae06a51733335e27d0608380743d137f8fbaa7b9b74a745bfe7837b79cfb6a",
    seen:
      "2027-01-01 (54r; Kd's leg extension1, the source of the clip members are shown): from his front left, about half turned, the roller lying " +
      "across both his shins. Legs bent (1.9 to 2.4 s), out (3.3 to 3.5), bent (4.6 to 5.2), out (6.2 to 6.5) and bent again as the video ends " +
      "(7.25): two. From 3.2 s to 4.1 and from 6.1 to 6.9, the legs out, the roller hides both feet and the model puts the near foot up to half a " +
      "shin from where it is.",
  },
  {
    file: "movement-points/leg_extension_2",
    cut: [1.6, 7.5],
    movement: "leg-extension",
    person: "man, black T-shirt, shaved head, multi-gym",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "a7227eacedef14c5be33712fa12bdc2ddc2514d2b0019b73b1e6864d631ef189",
    seen:
      "2027-01-01 (54r; Kd's leg extension2): side on and a little from his front, facing left, on a multi-gym. Legs out (0 to 0.4 s), then " +
      "played from 1.6 s, where they first hang bent: bent (1.6 to 1.7), out (2.3 to 3.0), bent (4.3 to 4.7), out (5.3 to 6.0) and bent (7.3): " +
      "two.",
  },
  {
    file: "movement-points/leg_extension_3",
    cut: [2.6, 8.7],
    movement: "leg-extension",
    person: "man, black sleeveless top, grey shorts, white room",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "89a5a36783ec7e95873f1cee9ed8e9af197c485f6a3c806f1431d2766b983325",
    seen:
      "2027-01-01 (54r; Kd's leg extension3): side on, facing left, a play button over his thigh to 0.4 s. Played from 2.6 s, where his legs " +
      "first hang bent and still, to 8.7, before the picture begins to fade into a maker's name: bent (2.6 to 3.5), out (4.4 to 5.0), bent (6.0 " +
      "to 7.2) and out again as it ends: one.",
  },
  {
    file: "movement-points/leg_curl_lying_1",
    cut: [0.2, 10.3],
    movement: "lying-leg-curl",
    person: "man, white vest, orange leg curl machines",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "6f25689f11109ec825cbf5e78ac93fd6940f0e88dff5e4803f7838f876b09947",
    seen:
      "2027-01-01 (54r; Kd's lying Leg Curl1, the source of the clip members are shown): side on, his head to the right, lying face down on a " +
      "bench raised at the hips, a small second picture over the machine from 3.9 s. Played from 0.2 s, past the one picture the model finds nobody in. Curled (to 0.9 s), legs nearly straight (3.0 to 3.9), " +
      "curled (5.2 to 5.7), straight (7.8 to 8.3) and curled again as it ends: one. The maker of the Multi-Gym Leg Curl1 clip, by the vest and " +
      "the machines: taken for the same man.",
  },
  {
    file: "movement-points/leg_curl_lying_2",
    cut: [0.3, 7.8],
    movement: "lying-leg-curl",
    person: "man, black T-shirt and shorts, lying leg curl",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "3e640901c79c2694711c59f8f90ec86a69878ab90da4638bf1411d768347c444",
    seen:
      "2027-01-01 (54r; Kd's lying Leg Curl2): side on and a little from behind, his head to the left, a play button over his hips to 0.3 s. " +
      "Curled (0 to 0.7 s), straight (2.0 to 2.3), curled (3.0 to 3.4), straight (4.7 to 5.0), curled (5.9 to 6.3) and straight as it ends (7.3 " +
      "to 7.6): two.",
  },
  {
    file: "movement-points/leg_curl_lying_3",
    cut: [0, 6.95],
    movement: "lying-leg-curl",
    person: "woman, white top, blue leggings, lying leg curl",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "756f964459697d9f679a3787a5232c9e810e7ca71d085dd3f992a7c0de55db99",
    seen:
      "2027-01-01 (54r; Kd's lying Leg Curl3): side on, her head to the right, a play button over her hips to 0.3 s. Legs nearly straight (0 s), " +
      "curled (0.4 to 0.9), straight (2.8 to 3.2), curled (4.0 to 4.4) and straight (6.4 to 6.9): two. Played to 6.95 s: then the hand holding " +
      "the camera moves.",
    checked: { kinds: ["camera"], why: "A phone held by hand: it drifts beside the person. These movements are read from the legs' own angles, which a camera sliding along beside a person does not change." },
  },
  {
    file: "movement-points/leg_curl_standing_1",
    movement: "standing-leg-curl",
    person: "man, white vest, orange leg curl machines",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "286453568b1f2bf44b685edc1038d07373ba6a1a6dfeb2a31931d5ff3fee80c7",
    seen:
      "2027-01-01 (54r; Kd's Multi-Gym Leg Curl1, the source of the standing leg curl clip members are shown): side on, facing left, bent over " +
      "the pad, the leg nearer the phone working, the other standing on the step; a small second picture in the corner from 5.7 s. Curled (0.3 " +
      "s), straight (1.9 to 2.4), curled (3.7 to 4.0), straight (5.2 to 6.0) and curled again as it ends: one.",
  },
  {
    file: "movement-points/leg_curl_standing_2",
    cut: [0, 9.4],
    movement: "standing-leg-curl",
    person: "man, white shorts, home gym, standing leg curl",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "6e51ad5e98a618f36e471a919cc1662b9cd7d077bcf2cc86a05f986b7d9baa5e",
    seen:
      "2027-01-01 (54r; Kd's Multi-Gym Leg Curl2): side on, facing left, leaning on the machine's arms, the leg nearer the phone working, " +
      "captions over his knees. Nearly straight (0 s), curled (0.9 to 1.5), straight (3.0 to 3.7), curled (4.5 to 5.7), straight (7.0 to 7.8) and " +
      "curled (8.6 to 9.2): two. Played to 9.4 s: then he puts that foot down and changes legs.",
  },
  {
    file: "movement-points/leg_press_1",
    movement: "leg-press",
    person: "man, green T-shirt, tattooed arm, black machine",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "0bf967e020a08a08591d541679a2092d3550397cbcb4f2039d098c6e297a0fa3",
    seen:
      "2027-01-01 (54r; Kd's horizontal leg press1): side on, facing left, the plate moving away from a still seat. Legs out (0 to 0.5 s), bent " +
      "(2.0 to 2.6), out (3.5 to 4.0), bent (5.3 to 6.3), out (7.0 to 7.6), bent (9.3 to 10.0) and out as it ends: two from bent to bent.",
    checked: { kinds: ["camera"], why: "A phone held by hand: it drifts beside the person. These movements are read from the legs' own angles, which a camera sliding along beside a person does not change." },
  },
  {
    file: "movement-points/leg_press_2",
    cut: [5.5, 15.4],
    movement: "leg-press",
    person: "man, black T-shirt and trousers, staff only door",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "7b2c06327c1932e548d58f044e23cd8bcb2a065a0fc2e80b03ac4e53dc3930cd",
    seen:
      "2027-01-01 (54r; Kd's horizontal leg press2): side on, facing left, his seat sliding back on its rails. Played from 5.5 s, where his legs " +
      "first rest bent after he has talked with them out, his hands on his thighs, to 15.4, before the picture fades: bent (5.8 to 6.3 s), out " +
      "(7.5 to 8.2), bent (9.2 to 9.6), out (10.6), bent (11.8 to 12.1), out (13.1), bent (14.2 to 14.4) and out as it ends: three.",
    checked: { kinds: ["camera"], why: "A phone held by hand: it drifts beside the person. These movements are read from the legs' own angles, which a camera sliding along beside a person does not change." },
  },
  {
    file: "movement-points/leg_press_3",
    movement: "leg-press",
    under: {
      curl: { open: HANDS_AS_HE_SETS_UP("the curl, whose known limit it is (54m-i: a curl's arm movement with no weight)") },
      "seated-row": { open: HANDS_AS_HE_SETS_UP("the seated row") },
    },
    person: "man, olive polo shirt, green shorts, red floor",
    view: "side",
    reps: 5,
    sets: true,
    sha256: "63abbde9d495b978968d7e8086a1f8cfe3c02d5b256224c5c88ea8ad7889759f",
    seen:
      "2027-01-01 (54r; Kd's horizontal leg press3, the source of the clip members are shown): side on, facing left, his seat sliding back on its " +
      "rails, a play button over him to 1 s. Bent (0 to 5.4 s, moving his hands as he sets up), out (6.3 to 8.4), bent (11.0 to 13.8), out (14.5 " +
      "to 16.1), bent (17.7 to 19.1), out (19.7 to 20.4), bent (21.7 to 22.8), out (23.3 to 23.9), bent (25.3 to 26.5), out (27.0 to 27.6) and " +
      "bent as it ends (28.9): five.",
  },
  // ── The pulls from above (54o-ii), three movements of their own: the lat pulldown (Kd's Multi-Gym Lat Pulldown and reverse grip Lat Pulldown
  //    folders), the straight-arm pulldown (his "atraught arm Lat Pulldown") and the face pull (his cable face pull), each counted by eye from
  //    pictures at 3 to 5 a second with the time printed on each, the model's points drawn on 8 of them, 2027-01-01. A rep is from the arms
  //    held up or out, the pull, and the arms back. ──────────
  {
    file: "movement-points/lat_pulldown_1",
    cut: [0, 11.9],
    movement: "lat-pulldown",
    person: "man, bare back, pale shorts, home multi-gym",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "e25eabe25c82ef7b4a263003f2706559c8f52eeb6775909710fa9e8184a99c45",
    seen:
      "2027-01-01 (54o-ii; Kd's Multi-Gym Lat Pulldown1): from behind him and to his right, his feet below the picture in some of it. The bar on its way up as " +
      "it begins; arms up (0.75 to 1.25 s), bar at his chest (2.25), up (3.5 to 4.0), chest (4.75 to 5.25), up (6.25 to 6.75), chest (7.75 to 8.0), up (9.0 to " +
      "9.5), chest (10.5) and up (11.75): four. The video jumps to another take at 11.93 s.",
  },
  {
    file: "movement-points/lat_pulldown_2",
    movement: "lat-pulldown",
    person: "man, bare back, pale shorts, home multi-gym",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "56277bac736a6653c654c1fc03cd3449f0a7f1aedbfbe0ae1dfc4e127bfcf4c4",
    seen:
      "2027-01-01 (54o-ii; Kd's Multi-Gym Lat Pulldown2): the same man, from behind him and to his left, a play button over his back to 0.5 s. Arms up (0 s), bar " +
      "at his chest (0.75 to 1.0), up (2.0 to 2.75), chest (3.75 to 4.0), up (5.0 to 6.0), chest (6.75 to 7.0) and up as it ends (8.0 to 8.27): three.",
    checked: { kinds: ["camera"], why: "The picture zooms in on him from 5.43 s, up to 14% a second. A pulldown is read from the arms' own angles, which a zoom does not change." },
  },
  {
    file: "movement-points/lat_pulldown_3",
    cut: [0.5, 5.7],
    movement: "lat-pulldown",
    person: "man, black top, home multi-gym, machine press",
    view: "between",
    reps: 1,
    sets: true,
    sha256: "3f095844d91d704f0435fd315374af3ab027debdf31ea19b82629f9b0fbd82a6",
    seen:
      "2027-01-01 (54o-ii; Kd's Multi-Gym Lat Pulldown3, the source of the lat pulldown clip members are shown): from his front right, his whole body in the " +
      "picture, the man of his Chest Press1. Half way down as it begins, so it is played from 0.5 s: bar at his chest (0.5 to 0.75), arms up (2.25 to 2.5), " +
      "chest (3.25 to 3.5) and up (5.0 to 5.5): one. He pulls again from 5.7 s and is not back up as the video ends (7.7).",
  },
  {
    file: "movement-points/reverse_pulldown_1",
    cut: [0, 11.5],
    movement: "lat-pulldown",
    person: "man, black top, home multi-gym, machine press",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "26f7ddde47cb8200f9f4cc14f75ccf5dfb4b093be96e35b29adb22ce249b0d83",
    seen:
      "2027-01-01 (54o-ii; Kd's reverse grip Lat Pulldown1, the source of the reverse-grip clip members are shown): the same man from the same place, his palms " +
      "facing him. Arms up (0 to 0.25 s), bar at his chest (1.0 to 1.75), up (3.25 to 3.75), chest (4.5 to 5.5), up (7.0 to 7.5), chest (8.25 to 9.25) and up " +
      "(10.75 to 11.25): three. The video jumps to another take at 11.57 s.",
  },
  {
    file: "movement-points/reverse_pulldown_2",
    cut: [0, 4.45],
    movement: "lat-pulldown",
    person: "woman, yellow vest, green leggings, lat pulldown",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "7c0ceaaf45dc3f0fc0921e2808f1f915938742ba4865ca627bd6466a2541a8c6",
    seen:
      "2027-01-01 (54o-ii; Kd's reverse grip Lat Pulldown2): from straight behind her, a play button over her back to 0.25 s. Arms up (0 s), bar at her chest " +
      "(1.25 to 1.75) and up (3.75 to 4.25): one. The video jumps to another take at 4.50 s.",
  },
  {
    file: "movement-points/reverse_pulldown_4",
    cut: [0, 4.2],
    movement: "lat-pulldown",
    person: "man, black T-shirt, beige shorts, lat pulldown",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "dcdec651f5a063712ff029710e17b018a3168bfdba11fc922baf9e7adab61f43",
    seen:
      "2027-01-01 (54o-ii; Kd's reverse grip Lat Pulldown4): side on, facing left, a play button over him to 0.5 s and a drawn arrow over his arm in some of it. " +
      "Arms up (0 to 0.6 s), bar at his chest (1.4), up (2.2 to 2.6), chest (3.2 to 3.4) and up (3.8 to 4.2): two. The video jumps to another take at 4.23 s.",
  },
  {
    file: "movement-points/straight_arm_pulldown_1",
    movement: "straight-arm-pulldown",
    person: "woman, black top and leggings, long hair, straight-arm pulldown",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "30658d442189d80e7be22a162dc48b13dd76d61961427b1917d4806a2cd3df1e",
    seen:
      "2027-01-01 (54o-ii; Kd's atraught arm Lat Pulldown1, the source of the straight-arm clip members are shown): side on, facing left, her back dipping about " +
      "15 degrees as her arms rise. Arms up (0 to 0.33 s), bar at her thighs (1.67 to 2.33), up (5.33 to 6.0), thighs (7.33 to 7.67), up (11.0 to 11.33), thighs " +
      "(12.67 to 13.0) and up (15.0 to 15.6): three.",
  },
  {
    file: "movement-points/straight_arm_pulldown_2",
    movement: "straight-arm-pulldown",
    person: "woman, grey top and leggings, ponytail, straight-arm pulldown",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "9898acbba82e8da850db9198d5ed4ebca81018068f8efedb4b464f77eb9ad230",
    seen:
      "2027-01-01 (54o-ii; Kd's atraught arm Lat Pulldown2): side on, facing left, a play button over her arms in the first pictures. Bar at her thighs (0.67 to " +
      "1.0 s), arms up (3.33 to 3.67), thighs (5.0 to 5.33), up (8.0 to 8.33), thighs (9.67 to 10.0), up (12.33 to 12.67), thighs (14.0 to 14.33) and up (16.33 " +
      "to 16.7): three from up to up.",
  },
  {
    file: "movement-points/straight_arm_pulldown_4",
    movement: "straight-arm-pulldown",
    person: "woman, black vest and shorts, rope, straight-arm pulldown",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "ddbdc257e689ac46e5bcd6d1fcdaf7f85d697261b3ac1ebcfc33e37920435b23",
    seen:
      "2027-01-01 (54o-ii; Kd's atraught arm Lat Pulldown4): side on, facing left, a rope, her feet below the picture. Rope at her thighs (0.33 to 0.67 s), arms " +
      "up (2.67), thighs (3.67 to 4.33), up (6.0 to 6.33), thighs (7.33 to 8.0), up (9.67 to 10.0), thighs (11.0 to 11.67) and up as it ends (13.0): three from " +
      "up to up.",
  },
  {
    file: "movement-points/face_pull_1",
    cut: [0.5, 10.6],
    movement: "face-pull",
    person: "man, green T-shirt, grey shorts, face pull",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "63da71d2ebf9db98b3c715dc8c0c6906affbe68e9bf06408978be6a5e2e78e1c",
    seen:
      "2027-01-01 (54o-ii; Kd's cable face pull1): standing, from his left and a little in front, his legs below the picture from the knees. Half way in as it " +
      "begins, so it is played from 0.5 s: rope at his face (0.5 to 1.67 s), arms out (2.33 to 3.67), face (4.33 to 5.33), out (6.33 to 7.33), face (8.0 to 9.33) and out (10.0 to 10.6): two from out to out.",
  },
  {
    file: "movement-points/face_pull_3",
    cut: [0, 8.3],
    movement: "face-pull",
    under: {
      "face-pull": { open: "Counted 0 of 2, told nothing: from straight behind him his own back hides both arms while they are held out. The face pull's phone stands at the side." },
    },
    person: "man, turquoise vest, seated face pull",
    view: "front",
    reps: 2,
    sets: false,
    sha256: "80c758f39b71a09146e71726459f7f5a7514a5cb23b09a4ed940e04ef6b0f0e9",
    seen:
      "2027-01-01 (54o-ii; Kd's cable face pull3): sat on a bench, from straight behind him. Rope at his face (0 to 0.67 s), arms out (1.67 to 2.0), face (3.0 to " +
      "4.0), out (4.67 to 5.33), face (5.67 to 7.0) and out (7.67 to 8.0): two from out to out. With the arms out his back hides them. The video jumps to " +
      "another take at 8.37 s.",
  },
  {
    file: "movement-points/face_pull_4",
    cut: [0, 7.0],
    movement: "face-pull",
    under: {
      "face-pull": {
        replayOpen: {
          replays: ["8 a second", "uneven", "twice as slow"],
          why:
            "54o-ii: from behind, his upper arm points at the phone as he pulls and the elbow is guessed, 76 to 139 degrees while he holds the rope still at his face: " +
            "both count as filmed, and one or none under these replays or with the phone further round, never one too many. The face pull's phone stands at the " +
            "side, and the coach says so (Kd, 2027-01-01: no more time on the angle from behind).",
        },
      },
    },
    person: "man, black top, home multi-gym, machine press",
    view: "between",
    reps: 2,
    sets: false,
    sha256: "ea032529708545d6c955484a9800986b226d241bea75bedf6826b070a1ac86aa",
    seen:
      "2027-01-01 (54o-ii; Kd's cable face pull4, the source of the face pull clip members are shown): standing, from behind him and to his left, the man of the " +
      "Chest Press1. Rope at his face (0 to 0.1 s), arms out (0.75 to 1.25), face (2.0 to 2.75), out (3.5 to 4.25), face (5.0 to 5.75) and out (6.5 to 6.9): two " +
      "from out to out. The video jumps to another take at 7.07 s.",
  },
  // ── The dips (54q-ii): Kd's Parallel-Bar Dip, Band-Assisted Parallel-Bar Dip and Weighted Parallel-Bar Dip folders ──────
  {
    file: "movement-points/parallel_bar_dip_1",
    movement: "dip",
    person: "woman, black top and leggings, dark gym, parallel bars",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "562df939d067c84476e99ae712ccd838d6835595dc2a1c2ffcfda2809991ae01",
    seen:
      "2027-01-02 (54q-ii; Kd's Parallel-Bar Dip1, the source of the clip members are shown): from her front right, about half turned, her far arm behind " +
      "her trunk but at the bottom. Arms straight (0 to 0.5 s), down (1.5 to 1.8), straight (2.5 to 3.1), down (3.8 to 4.1), straight (5.0 to 5.4), down (6.1 to " +
      "6.5) and all but straight as it ends (7.2): three.",
  },
  {
    file: "movement-points/parallel_bar_dip_2",
    movement: "dip",
    person: "man, long fair hair, blue rack, parallel bars",
    view: "side",
    reps: null,
    sets: false,
    seen:
      "2027-01-02 (54q-ii; Kd's Parallel-Bar Dip2): side on, facing right, a play button over his hips to 0.6 s, captions over his thighs from 1.3. " +
      "Arms straight (0 to 0.5 s), down (1.6 to 1.8) and straight as it ends (2.9): one. The camera zooms with him, up to 12% a second, so it is reported, never judged.",
  },
  {
    file: "movement-points/band_assisted_dip_1",
    cut: [4.4, 9.4],
    movement: "dip",
    person: "man, white T-shirt, black cap worn backwards, green band",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "9f082d695da0605ea019b0458a20cc654c0569f675f896bc1bf807c0ffb47b1a",
    seen:
      "2027-01-02 (54q-ii; Kd's Band-Assisted Parallel-Bar Dip1, the source of the clip members are shown): side on, facing left, his knees bent in the band. " +
      "Played from 4.4 s, once the hand holding the camera is still: arms straight (4.5 to 5.0), down (6.0 to 6.3), straight (7.0 to 7.6), down (8.4 to 8.6) and " +
      "straight as it ends (9.3): two.",
  },
  {
    file: "movement-points/band_assisted_dip_2",
    movement: "dip",
    person: "woman, white cap, blue vest, pink bars",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "f6d649a62957a322f5b2b65f122236f685ed004d47e17e3eb9382c68b307178d",
    seen:
      "2027-01-02 (54q-ii; Kd's Band-Assisted Parallel-Bar Dip2): from her front left, nearer side on, her knees bent in a thin band, the bars' posts and the dark " +
      "floor hiding her legs, which the model guesses. Arms nearly straight (0 to 1.8 s), down (2.7 to 3.1), straight (4.0), down (4.9 to 5.1), straight (6.0), down " +
      "(7.0 to 7.3), straight (8.2), down (9.3 to 9.6) and nearly straight as it ends (10.2): four.",
    checked: { kinds: ["camera"], why: "The room and the bars stand still in every picture looked at: it is her size that reads smaller, her legs guessed at." },
  },
  {
    file: "movement-points/weighted_dip_1",
    movement: "dip",
    person: "man, green trousers, plates on a belt, yellow bars",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "227154cf6b446f658801dfe29f77def25cbb175029ec24989954295635ab63a5",
    seen:
      "2027-01-02 (54q-ii; Kd's Weighted Parallel-Bar Dip, the source of the clip members are shown): side on and a little from his front, facing left, plates " +
      "hanging from a belt, a play button over his hips to 0.3 s. Arms straight (0 s), down (1.0 to 1.3), straight (2.4 to 3.2), down (3.9 to 4.2), straight (5.6 to " +
      "6.8), down (7.7 to 8.0), slowly up, and straight (10.2 to the end): three.",
  },
  // ── The leg raises (54q-i): Kd's three Captain's Chair folders, Parallel-Bar Knee Raise and Parallel-Bar Leg Raise. A rep is from the legs
  //    hanging, up, and back to hanging; where a video opens with the legs up it is played from where they first hang, as a live set begins. ──
  {
    file: "movement-points/captains_chair_knee_raise_1",
    movement: "leg-raise",
    person: "man, black T-shirt and trousers, white shoes, grey gym",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "a75681a4d8dd1270d71d9e5c260dd3c3e2fc0a8e64d2d72e8308105edb2c6355",
    seen:
      "2027-01-02 (54q-i; Kd's Captain's Chair Knee Raise, the source of the clip members are shown): from his front left, about half turned, a play button " +
      "over his hips to 1.1 s. Legs hanging (0 to 0.4 s), knees at the chest (1.2), hanging (2.5 to 2.9), up (3.5 to 3.9), hanging (5.0 to 5.3), up (5.9 to " +
      "6.1) and all but hanging as it ends (7.0): three.",
  },
  {
    file: "movement-points/captains_chair_knee_raise_2",
    cut: [1, 5.84],
    movement: "leg-raise",
    person: "woman, pink top, black leggings, white shoes",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "61e8ac7d30af9c21d936a59c67610005a5bc6ea537ef0ff21b6a8202a16ac556",
    seen:
      "2027-01-02 (54q-i; Kd's Captain's Chair Knee Raise2): facing the phone, a little turned. It opens with her knees up: played from 1 s, her legs " +
      "hanging. Up (2.3 to 2.5), hanging (3.3 to 3.9), up (4.6 to 4.9), hanging as it ends (5.5 to 5.8): two.",
    checked: { kinds: ["camera"], why: "A hand holds the camera: the chair, the hands and the shoulders move together by less than the rule on them allows, and every other line is an angle of the body's own." },
  },
  {
    file: "movement-points/parallel_bar_knee_raise_3",
    cut: [0.6, 6.4],
    movement: "leg-raise",
    person: "woman, white top, dark red leggings, purple captain's chair",
    view: "between",
    reps: 2,
    sets: false,
    showsForAnother: ["knees_bend_too_much"],
    seen:
      "2027-01-02 (54q-i; Kd's Parallel-Bar Knee Raise3, done on a captain's chair): from her front left, a hand holding the camera and following her, her " +
      "feet below the picture as her legs hang. Hanging (0.6 to 1.5 s), up (2.2 to 2.4), hanging (3.3 to 4.0), up (4.7 to 4.9), hanging (5.9 to 6.4): two; a " +
      "third is cut off at its top by another screen.",
  },
  {
    file: "movement-points/parallel_bar_knee_raise_4",
    cut: [0, 5.05],
    movement: "leg-raise",
    person: "woman, pink top, black shorts and hat",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "172e4c27457411853c96d353aec420ea9c613050da82ce66b60d28d5d4357d54",
    showsForAnother: ["knees_bend_too_much"],
    seen:
      "2027-01-02 (54q-i; Kd's Parallel-Bar Knee Raise4, done on a captain's chair): side on, facing left, a play button over her hips to 0.4 s. Legs hanging " +
      "(0 to 0.6 s), knees up over the hips, the shins out in front (1.5 to 1.9), hanging (3.4 to 5): one. At 5.1 s another screen covers her.",
  },
  {
    file: "movement-points/captains_chair_oblique_knee_raise_1",
    cut: [1.4, 3.97],
    movement: "leg-raise",
    person: "man, black vest and shorts, brown shoes, blue wall",
    view: "front",
    reps: 1,
    sets: true,
    sha256: "aeebbbe3ad81e1a6bebd7d14910337d66ca6e418b0b8027a09d4335c251cbb20",
    seen:
      "2027-01-02 (54q-i; Kd's Captain's Chair Oblique Knee Raise, the source of the clip members are shown), its first take: facing the phone. It opens with " +
      "a raise begun before the video: played from 1.4 s, his legs hanging. Knees up to his left side (2.6 to 2.8), hanging (3.5 to 3.9): one.",
  },
  {
    file: "movement-points/captains_chair_oblique_knee_raise_1",
    cut: [4.05, 8.3],
    movement: "leg-raise",
    person: "man, black vest and shorts, brown shoes, blue wall",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "aeebbbe3ad81e1a6bebd7d14910337d66ca6e418b0b8027a09d4335c251cbb20",
    under: {
      "squat-jump": {
        phoneOpen: {
          why:
            "54q-i: under the squat jump, on the phone's own reading alone, his first raise counts one: his knees bend, his feet lift 0.14 of a leg together and come down " +
            "again, and how far his feet stand apart is not read. No job: nobody chooses a squat jump to hang on a captain's chair.",
          differences: ["the laptop counts 0, the phone 1", "the phone also says 5.3 s counted"],
        },
      },
    },
    seen:
      "2027-01-02 (54q-i; Kd's Captain's Chair Oblique Knee Raise), its second take, the camera nearer: legs hanging, swung a little to his left (4.0 to 4.9 " +
      "s), knees up to his right side (5.4 to 5.6), hanging (6.2 to 7.0), up (7.5 to 7.7), hanging as it ends (8.2): two.",
    checked: { kinds: ["camera"], why: "His hips turn to the side with each raise, and the room stands still in every picture looked at." },
  },
  {
    file: "movement-points/straight_leg_raise_chair",
    movement: "leg-raise",
    person: "woman, navy leggings, red and white ankle bands, captain's chair",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "3898c293eb94722716314a4c3468ae020be62068f4b5f96c88ff6c639296a71a",
    seen:
      "2027-01-02 (54q-i; Kd's Captain's Chair Straight-Leg Raise1, the source of the clip members are shown): side on, facing right. Legs hanging (0 to 0.7 " +
      "s), straight legs a little above level (1.5 to 1.6), hanging (2.6 to 2.9), up (3.5 to 3.8), hanging (4.7 to 5.0), up (5.6 to 5.9), all but hanging as " +
      "it ends (6.6): three.",
  },
  {
    file: "movement-points/captains_chair_straight_leg_raise_3",
    cut: [1.2, 6.85],
    movement: "leg-raise",
    person: "man, red T-shirt, white shorts",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "be906e0094a3d5186b26b30bc83dc111760ff88f0dff7f82d1241364c721fbb9",
    seen:
      "2027-01-02 (54q-i; Kd's Captain's Chair Straight-Leg Raise3): facing the phone, so the raised legs point at it. It opens with a raise begun before the " +
      "video: played from 1.2 s, his legs hanging. Up (2.9 to 3.1), hanging (3.8 to 4.9), up (5.3 to 5.6), hanging (6.6 to 6.8): two; a third is cut off on " +
      "its way up.",
    checked: { kinds: ["camera"], why: "A hand holds the camera: the chair, the hands and the shoulders move together by less than the rule on them allows, and every other line is an angle of the body's own." },
  },
  {
    file: "movement-points/parallel_bar_leg_raise_3",
    cut: [3.2, 12.27],
    movement: "leg-raise",
    person: "man, grey gilet, jeans, captain's chair",
    view: "between",
    reps: 2,
    sets: false,
    seen:
      "2027-01-02 (54q-i; Kd's Parallel-Bar Leg Raise3, done on a captain's chair): nearly side on, facing right, a hand holding the camera, his toes at the " +
      "picture's edge with the legs up. It opens with the legs on their way up: played from 3.2 s, hanging. Up, level (5.7 to 6.4), hanging (7.8 to 8.7), up " +
      "(9.9 to 10.9), all but hanging as it ends (12.2): two.",
  },
  {
    file: "movement-points/knee_raise_bars",
    cut: [1.1, 5.4],
    movement: "leg-raise",
    person: "woman, long fair hair, black jumper, green-lit gym",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "80a6b132cabf7e334a6ea96129aad0c97f69fb0f4192612f78ba7d4386b2b40c",
    showsForAnother: ["knees_bend_too_much"],
    seen:
      "2027-01-02 (54q-i; Kd's Parallel-Bar Knee Raise1, the source of the clip members are shown), its first half: side on, facing right, held on " +
      "straight arms. It opens with her knees up: played from 1.1 s, her legs hanging a little in front of her. Up (2.1 to 2.2), down (3.1 to 3.4), up (4.0), " +
      "down (5.0 to 5.4): two. From 4.5 s the hand holding the camera lowers it slowly, so the second half is a set of its own.",
    checked: { kinds: ["camera"], why: "The hand holding the camera drifts 18 cm over the two raises, slowly. Every line of the leg raise is stated, none fitted, so it sets none wrong, and both raises count." },
  },
  {
    file: "movement-points/knee_raise_bars",
    cut: [5, 9.3],
    movement: "leg-raise",
    person: "woman, long fair hair, black jumper, green-lit gym",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "80a6b132cabf7e334a6ea96129aad0c97f69fb0f4192612f78ba7d4386b2b40c",
    showsForAnother: ["knees_bend_too_much"],
    seen:
      "2027-01-02 (54q-i; Kd's Parallel-Bar Knee Raise1), its second half: legs hanging a little in front of her (5.0 to 5.4 s), up (6.0), down (7.1 to 7.4), " +
      "up (8.0), down as it ends (9.1): two. The camera is lowered slowly all through, 0.1 of her leg over the four seconds.",
    checked: { kinds: ["camera"], why: "The camera drifts 10 cm over the two raises, as in its first half: both count." },
  },
  {
    file: "movement-points/parallel_bar_knee_raise_2",
    cut: [4.9, 10.7],
    movement: "leg-raise",
    person: "man, camouflage cap, black vest, outdoor bars",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "449d5e7c0d77854ec4b1ce097d9d4f75f0d3a16216db53848acb1dc5c9e2fa9f",
    showsForAnother: ["knees_bend_too_much"],
    seen:
      "2027-01-02 (54q-i; Kd's Parallel-Bar Knee Raise2): side on, facing left, held on straight arms. To 3.5 s he hangs still, his knees hidden behind the bars' " +
      "post, then raises them once (4.3): played from 4.9 s, where they hang in view. Legs hanging (5.0 to 5.5), up (6.1 to 6.3), hanging (6.9 to 7.4), up (8.0 to " +
      "8.2), hanging (8.9 to 9.3), up (9.9 to 10.1), hanging as it ends (10.7): three.",
  },
  {
    file: "movement-points/leg_raise_bars",
    movement: "leg-raise",
    person: "man, bare chest, black trousers, white room, low parallel bars",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "7b84e6a8f6e8c810e388c0f5ce682f8f9f558b77e2e6d57f69aa5910e81af20a",
    seen:
      "2027-01-02 (54q-i; Kd's Parallel-Bar Leg Raise1): half turned to the phone, held on straight arms. Legs hanging (0 to 2.9 s), straight legs up past " +
      "level, the feet at his face (3.5 to 3.7), hanging (4.4 to 4.9), up (5.7 to 5.9), hanging (6.6 to 7.2), up (7.9 to 8.0), hanging as it ends (8.8): " +
      "three.",
  },
  {
    file: "movement-points/parallel_bar_leg_raise_2",
    movement: "leg-raise",
    person: "man, black T-shirt, grey trousers, red rack",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "ace8ed8939d492be5bb1d0cd96969d0602cd712f300d0dbbc36e1b0be0f5583f",
    under: {
      "l-sit": {
        replayOpen: {
          replays: ["slower", "twice as slow"],
          why:
            "54q-i: played 1.5 or 2 times as slowly, his straight legs are held at level or above for 1.4 to 1.8 s at the top of each raise, in an L-Sit's own shape, and its " +
            "clock runs for them: 4.2 and 5.5 s over his three raises. None to fix: for that long it is one (the limit told Kd at 54q-ii).",
        },
      },
    },
    seen:
      "2027-01-02 (54q-i; Kd's Parallel-Bar Leg Raise2, the source of the clip members are shown): side on, facing left, held on straight arms, a play button " +
      "over his hips from 1.2 to 1.6 s. Legs hanging a little in front (0 to 1.2 s), straight legs above level (2.2 to 2.4), hanging (3.2 to 3.6), up (4.5 to " +
      "4.7), hanging (5.5 to 5.8), up (6.7 to 6.9), all but hanging as it ends (7.6): three.",
  },
  // ── The reverse crunches (54q-i): Kd's Decline-Bench Reverse Crunch folder. A rep is from the hips down on the bench, curled up off it, and back. ──
  {
    file: "movement-points/reverse_crunch_decline_1",
    cut: [0.6, 12.27],
    movement: "reverse-crunch",
    person: "man, white vest, red shorts, decline bench",
    view: "side",
    reps: 6,
    sets: true,
    sha256: "693b64f5c6663bed03fa8f6c566d06c96fbf1f9911bd2692f88d63301a50c756",
    seen:
      "2027-01-02 (54q-i; Kd's Decline-Bench Reverse Crunch1, his right-form video): side on, lying head to the right, the knees bent all through. It opens " +
      "on his way down: played from 0.6 s, his hips on the bench. Hips curled up (1.4 to 1.6 s), down (2.5), up (3.3 to 3.5), down (4.4), up (5.1 to 5.4), " +
      "down (6.4), up (7.1 to 7.3), down (8.3 to 8.5), up (9.5 to 9.8), down (10.6), up (11.4 to 11.7) and the hips back on the bench as it ends, the knees still over them: six.",
    checked: { kinds: ["fade"], why: "No fade: looked at again picture by picture from 10.7 s, his sixth curl is one unbroken curl, his legs crossing the sign behind him, and a screen recorder's small picture comes up in a corner at 12.2 s. At 9.0 s the video goes back 0.2 s in the middle of his way up, his hips still on the bench: that curl takes that much longer." },
  },
  {
    file: "movement-points/reverse_crunch_decline_2",
    cut: [1.7, 6.6],
    movement: "reverse-crunch",
    person: "man, dark red T-shirt, black shorts, blue rack, decline bench",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "9231f62bf3d9b933f653227960c6b1b6816679f0d06631ad47b234efea86374a",
    seen:
      "2027-01-02 (54q-i; Kd's Decline-Bench Reverse Crunch variation2): side on, lying head to the right, the legs let out straight at the bottom and sent " +
      "straight up at the top. It opens near the top: played from 1.7 s, his hips on the bench. Up (3.0 to 3.2 s), down (4.4 to 4.5), up (5.6 to 5.9), his " +
      "hips back on the bench as it ends, the knees still over them: two.",
  },
  {
    file: "movement-points/decline_reverse_crunch_variation_1",
    movement: "reverse-crunch",
    person: "woman, pink top and shorts, blue socks, decline bench",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "24ce09dbb8d7ed6d336396b4399be8a994c372d5fb22281c93a4ce5769957ee9",
    seen:
      "2027-01-02 (54q-i; Kd's Decline-Bench Reverse Crunch variation1, the source of the clip members are shown): side on, lying head to the right. Neither " +
      "of its two takes holds a whole rep: the way up of the second (1.53 to 2.21 s) and the way down of the first (0.50 to 1.47) are joined at the top, " +
      "where the two pictures are the same, on the laptop (Kd, 2027-01-02: the good parts of a video may be used). Hips on the bench (0 s), curled up, the " +
      "legs straight up (0.7), down (1.6): one.",
    checked: { kinds: ["take", "camera"], why: "The join itself, at 0.7 s, both pictures with her legs straight up; the two takes stand 2 to 3 cm apart." },
  },
  // ── Every other movement: 0 and silence ──────────────────────────────────────────────────────────────
  {
    file: "movement-points/split_squat_smith",
    floor: true,
    movement: "lunge",
    person: "woman, Smith machine split squat, from behind",
    view: "side",
    reps: 1,
    sides: ["left"],
    sets: true,
    sha256: "f03a38e003658e7684d725f19350aa864ed812609d0e3ade0b1b892b02210f37",
    seen:
      "2026-12-03 (54g; Kd's smith machines/Smith-Machine Split Squat1), 16 frames drawn with the model's points: the one woman in each, filmed from behind and a little to her right by a phone low on the floor (the floor fills most of the picture), the Smith machine's bar on her upper back. " +
      "She starts at the bottom (not a rep, begun low), stands, then one split squat with her left leg in front (the bottom at 2.3 to 3.2 s; the legs drawn left and right at 1.2, 2.8 and 4.3 s), stands again at 4.1 to 4.6 s, and is half way up from her second as it ends at 6.83 s (her knees 110 degrees): a rep counts once back up, so it is a set of one. " +
      "Until 54g its entry said two, going down again as it ends: the pictures at 6.4 and 6.8 s show her rising. The video check finds it clean.",
  },
  // ── The calf raise (54h): Kd's Smith machine, plain and dumbbell calf raises, nine people. Each video's feet drawn four
  //    times a second and its pictures drawn with the model's points (2026-12-04); a rep is from the heels down, up onto the
  //    toes and down again, so a video that starts with the heels up, or ends on the way down, does not count that one.
  {
    file: "movement-points/calf_raise_smith_1",
    cut: [0, 8.7],
    movement: "calf-raise",
    person: "man, Smith machine calf raise, grey top",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "2e8efe55b8bc2a84d1c454887cabbfef6f26aebf03d27e257761fbb23ebee8ae",
    seen:
      "2026-12-04 (54h; Kd's smith machines/Smith-Machine Standing Calf Raise1), the feet drawn four times a second and 16 frames with the model's points: the one man in each, filmed from behind and to his left, the Smith machine's bar on his upper back, his toes on the floor. " +
      "His heels are up as it begins (0 to 1.25 s), down at 1.5 to 3.0 s, up at 3.25 to 4.75, down at 5.0 to 6.25, up at 6.5 to 7.75 and down at 8.0 to 8.5: two calf raises from the heels down. Cut at 8.7 s: at 8.73 s the video jumps to another take.",
    under: {
      "calf-raise": {
        replayOpen: {
          replays: ["twice as slow"],
          why:
            "54k-iv, with more calf raise videos from behind: done twice as slowly, his first calf raise carries his hips 0.031 of a leg up the picture, under the line (0.04), so it reads as another movement and says nothing; as filmed 0.081 and 0.073.",
        },
      },
    },
  },
  {
    file: "movement-points/calf_raise_smith_2",
    cut: [0, 11.5],
    movement: "calf-raise",
    person: "man, Smith machine calf raise, red shorts",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "68f559e6a7e8bc46376941fbb83797d00d902adf923c11ef892361a0af4fd86c",
    seen:
      "2026-12-04 (54h; Kd's smith machines/Smith-Machine Standing Calf Raise2, the reference the clip members are shown was made from), the feet drawn four times a second and 16 frames with the model's points: the one man in each, filmed from behind and a little to his left, the Smith machine's bar on his upper back, the front of his feet on a low step; his head is above the picture in every frame and a video player's buttons and bar lie over it at moments. " +
      "His heels are rising as it begins and up at 0.75 to 1.75 s, coming down at 2.0 to 2.5, down below the step at 2.75 to 5.0, up at 5.25 to 6.0, down at 7.25 to 8.75, up at 9.5 to 10.25 and down again at 11.0 as the picture fades: two calf raises from the heels down.",
    checked: {
      kinds: ["camera"],
      why:
        "54h, 2026-12-04: the camera drifts 8 cm over 10.5 s, slowly; the heels' lift and the hips over the toes are each read against the same picture's toes, so a drift moves both ends alike. From 10.53 s the picture fades to the player's end screen while he lowers his heels: played to 11.5 s, where the model still reads him, the fade is not whole and the check does not call it one.",
    },
    under: {
      "calf-raise": {
        replayOpen: {
          replays: ["uneven"],
          why:
            "none while the video is played whole: his heels are already rising in its first picture, which a live set, begun with the heels down, never is. With pictures dropped unevenly that half rise, from his first standing, carries his hips 0.042 of a leg up the picture (the line 0.04) and counts as a third; played from where his heels are first down (2.75 or 3.5 s) the camera has not yet learned his body there and loses one of his two under other replays.",
        },
      },
      "overhead-press": {
        told:
          "54h's review: his hands hold the Smith machine's bar at the top of the picture all through, his elbows bent and his upper arms raised, his head above the picture; done twice as slowly, as he rises onto his toes the model's guess of his elbows at the picture's edge swings, and his upper arms read 30 to 125 degrees, a press that reached overhead with its arms bent to 112, told \"Straighten your arms overhead.\"; never counted, and as filmed told nothing. Since 54k-ii, with the press's own stillness, also done 1.5 times as slowly (elbows 113).",
      },
    },
  },
  {
    file: "movement-points/calf_raise_smith_3",
    movement: "calf-raise",
    person: "man, Smith machine calf raise, white socks",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "479021e60b7b9bb023657f2d7ff1f29d8f01abfa6252bb7294f3a47fe0615265",
    seen:
      "2026-12-04 (54h; Kd's smith machines/Smith-Machine Standing Calf Raise3), the feet drawn four times a second and 16 frames with the model's points: the one man in each, filmed from behind, the Smith machine's bar on his upper back, the front of his feet on a step. " +
      "His heels are down below the step as it begins (0 to 0.5 s), up at 0.75 to 2.25, down at 2.75 to 3.5, up at 3.75 to 5.0, down at 5.5 to 6.25, up at 6.5 to 7.5 and half way down as it ends at 8.17 s: two calf raises.",
    under: {
      "calf-raise": {
        leftOutOpen: {
          count: 1,
          replays: ["farther"],
          why:
            "54k-iv, with more calf raise videos from behind: with his own videos left out the line on how far the hips rise up the picture is 0.05 (0.04 with him), and filmed farther his second calf raise carries them 0.043, so it reads as another movement and says nothing; with every person's numbers it counts.",
        },
      },
    },
  },
  {
    file: "movement-points/calf_raise_smith_4",
    movement: "calf-raise",
    person: "woman, Smith machine calf raise, teal leggings",
    view: "between",
    reps: null,
    sets: false,
    seen:
      "2026-12-04 (54h; Kd's smith machines/Smith-Machine Standing Calf Raise4): the one woman, filmed from behind and to her right, the Smith machine's bar on her upper back, words over the picture. The camera drifts 20 cm over 6.8 s and from 5.8 s slides and zooms in on her legs: a moving camera, reported, never judged.",
  },
  {
    file: "movement-points/calf_raise",
    movement: "calf-raise",
    person: "woman, calf raise, pink top at a table",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "726f469969474560c0ff9d0d3a1fd2ae766f976eb2984aab70251cab53149fb2",
    seen:
      "2026-12-04 (54h; Kd's 1 Dumbbells (continued)/calf raise/calf raise1, the video the plain calf raise's clip was made from), the feet drawn four times a second and 16 frames with the model's points: the one woman side on, a hand resting on a table, on a flat floor. " +
      "Her heels are down as it begins (0 s), up at 0.25 to 2.25 s, down at 2.5 to 3.5, up at 3.75 to 5.5, down at 5.75 to 6.75, up at 7.0 to 8.75 and down at 9.0 to its end at 9.66 s: three calf raises. A screen recording: the taskbar appears at the bottom at 9.43 s.",
  },
  {
    file: "movement-points/fresh_calf_raise_2",
    cut: [0, 10.8],
    movement: "calf-raise",
    person: "woman, calf raise, grey top at a wall",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "feec949a17dfef2c1e48aafd4fca2fa263c93e88a2904927b02a4169b6d8aeb1",
    seen:
      "2026-12-04 (54h; Kd's 1 Dumbbells (continued)/calf raise/calf raiseor), the feet drawn four times a second and 16 frames with the model's points: the one woman side on, both hands on a wall, on a flat floor. " +
      "Her heels are up as it begins (0.25 to 1.25 s), down at 2.0 to 3.0, up at 3.25 to 4.5, down at 5.0 to 6.75, up at 7.0 to 8.0 and down from 8.25 s: two calf raises from the heels down. Cut at 10.8 s: at 10.83 s it jumps to the player's end screen.",
    checked: {
      kinds: ["camera"],
      why: "54h, 2026-12-04: the camera drifts 8 cm over 10.8 s, slowly, under 1 cm a second; the heels' lift and the hips over the toes are each read against the same picture's toes, so a drift moves both ends alike.",
    },
  },
  {
    file: "movement-points/fresh_calf_raise_dumbbell_1",
    movement: "calf-raise",
    person: "woman, dumbbell calf raise, purple top",
    view: "between",
    reps: 4,
    sets: true,
    sha256: "178f097610c780237882a65164674cc860db8c280f7a7a746b141932b0bec60a",
    seen:
      "2026-12-04 (54h; Kd's 1 Dumbbells (continued)/Standing Dumbbell Calf Raise/Standing Dumbbell Calf Raise1, the video the dumbbell calf raise's clip was made from), the feet drawn four times a second and 16 frames with the model's points: the one woman facing the phone and a little turned, a dumbbell in each hand, on a flat floor. " +
      "Her heels are down as it begins (0 to 1.0 s), up at 1.25 to 1.5, down at 2.0 to 2.25, up at 2.5 to 2.75, down at 3.25 to 3.5, up at 3.75 to 4.25, down at 4.5 to 5.0, up at 5.25 to 5.5 and down at its end, 6.1 s: four calf raises.",
  },
  {
    file: "movement-points/fresh_calf_raise_dumbbell_2",
    movement: "calf-raise",
    person: "woman, dumbbell calf raise, red socks",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "e618305f4515a0decb8ef92680198cbf9d955f458ca36098e87710ab544bf792",
    seen:
      "2026-12-04 (54h; Kd's 1 Dumbbells (continued)/Standing Dumbbell Calf Raise/Standing Dumbbell Calf Raise2), the feet drawn four times a second and 16 frames with the model's points: the one woman facing the phone, a dumbbell in each hand, on a mat, a title beside her. " +
      "Her heels are down as it begins (0 to 1.0 s), up at 1.5 to 1.75, down at 2.25 to 3.5, up at 3.75 to 4.0 and down at 4.5 to its end at 5.2 s: two calf raises.",
    under: {
      "calf-raise": {
        open:
          "54h's review (H3): filmed straight from the front, her heels hidden behind her feet, the model reads them rising 0.042 to 0.048 of a leg, under the line (0.05), where they rose about 5 cm: so facing the phone within FACING_HIDES_HEELS (she faces it 18 to 20 degrees off) the camera reads no drive on her heels, counts nothing, says nothing of her calf raises and tells her on the screen to turn a little to one side. From the dumbbell calf raise's reference place, a little turned (fresh_calf_raise_dumbbell_1, 43 to 45 degrees), every one counts.",
      },
    },
  },
  {
    file: "movement-points/calf_raise_dumbbell",
    movement: "calf-raise",
    person: "woman, dumbbell calf raise, maroon leggings",
    view: "side",
    reps: null,
    sets: false,
    seen:
      "2026-12-04 (54h; Kd's 1 Dumbbells (continued)/Standing Dumbbell Calf Raise/Standing Dumbbell Calf Raise): the one woman side on, a dumbbell in each hand. The camera drifts 9 cm in its first 2.6 s and slides up to 19 cm a second after 4.7 s: a moving camera, reported, never judged.",
  },
  other("body-points/bicycle_crunch_reference", "Kd's bicycle crunch", "side", "Kd's bicycle crunch reference, on the floor."),
  other("movement-points/fresh_step_up_dumbbell_0", "fresh: woman rowing a dumbbell by a box", "side", "Fresh (Kd's first Dumbbell Step-Up.mp4, no longer in his folder): a woman bent over beside a box rowing a dumbbell with one arm for most of it, stepping a foot onto the box in its last second."),
  {
    file: "movement-points/fresh_split_squat_smith_0",
    cut: [0, 8.63],
    movement: "lunge",
    person: "man, Smith machine split squat, Legend rack",
    view: "side",
    reps: 3,
    sides: ["right", "right", "right"],
    sets: true,
    sha256: "00ca6b5fffc0bb03c654701734f08b907bc9bbfa5e53cd70f558655a60b422d7",
    seen:
      "2026-12-03 (54g; Kd's smith machines/Smith-Machine Split Squat, first measured 2026-11-23 in 52c-i), 16 frames drawn with the model's points: the one man in each, side on facing the picture's right, his back half to the phone, the bar on his upper back; a mirror behind holds his reflection, never followed, and a caption lies over his feet from 2.4 s. " +
      "He stands in his split stance, then three split squats with his right leg in front (the bottoms at 2.1 to 2.5, 4.7 to 5.1 and 7.3 to 7.7 s; the legs drawn left and right at 2.4, 5.0 and 7.5 s), standing nearly tall between them. " +
      "The video check finds another take at 8.67 s, a white card with nobody: the set ends at 8.63 s, its clean part.",
  },
  {
    file: "movement-points/fresh_split_squat_smith_2",
    movement: "lunge",
    person: "man, Smith machine split squat, red top",
    view: "between",
    reps: 3,
    sides: ["right", "right", "right"],
    sets: true,
    sha256: "c1d79f3c44d5fbadf00039557ea689196caeab8f4c28a195d228281126a81015",
    seen:
      "2026-12-03 (54g; Kd's smith machines/Smith-Machine Split Squat2, the reference video members are shown: Kd, 2026-12-03), 16 frames drawn with the model's points: the one man in each, facing the phone and a little to its left, the bar on his upper back; a play button over him in the first 0.6 s. " +
      "He stands in his split stance, then three split squats with his right leg in front (the bottoms at 2.5 to 2.9, 4.9 to 5.1 and 6.9 to 7.1 s; the legs drawn left and right at 0.3, 2.8, 3.8, 5.0 and 7.0 s), never standing tall between them: his back knee stays bent (123 to 132 degrees at every top), as it does to the end at 8.1 s. " +
      "The model guesses his back knee at the bottom (read 38 to 45 degrees where it is near 90): the count never reads it alone. The video check finds it clean.",
  },
  {
    file: "movement-points/fresh_split_squat_smith_3",
    movement: "lunge",
    person: "man, Smith machine split squat, moving camera",
    view: "side",
    reps: 2,
    sets: false,
    under: {
      lunge: {
        open:
          "None to fix, since 54g: the camera moves (54j's video check) and, side on, his far leg is hidden in most pictures, so " +
          "\"legs split\" keeps out both his split squats (the first's shins 18.9 degrees apart): 0 of 2. A member's phone stands still.",
      },
    },
    seen:
      "2026-11-23 (52c-i; Kd's smith machines/Smith-Machine Split Squat3), counted by eye from pictures at 2 and 4 a second. Side on, his back half to the phone: he sets up until 3.5 s, steps back, then two split squats (the bottoms at 4.3 and 6.8 s). " +
      "An open case under the lunge since 54g, judged under every other movement (0 each): the video check finds the camera moving, sliding up to 10 cm a second until 2.73 s and drifting 8 cm after, the room too plain to read from 6.2 s (a member's phone stands still). Side on, his far leg is hidden in most pictures, and both his dips read as another movement.",
  },
  // Lying, seated or held on the bars (52c-ii): the movements nearest floor work and holds, never counted or timed. Since 54q-i the leg
  // raises and the reverse crunches are movements of their own, above; these two lift the legs and leave the hips on the bench.
  { ...other("movement-points/decline_reverse_crunch_wrong", "man, white vest, red shorts, decline bench", "side", "2027-01-02 (54q-i; Kd's Decline-Bench Reverse Crunch wrong, its own crosses over it): side on, lying head to the right, the legs swung up and let down with the hips on the bench all through. It opens with the legs up: played from 0.9 s, where they are down. Up (1.5 to 1.7 s, 2.9 to 3.1, 4.3 to 4.5, 5.6 to 5.8): four."), cut: [0.9, 6], under: { "reverse-crunch": { told: NO_CURL } } },
  { ...other("movement-points/decline_reverse_crunch_2", "woman, pink top and shorts, blue socks, decline bench", "side", "2027-01-02 (54q-i; Kd's Decline-Bench Reverse Crunch2): side on, lying head to the right, the knees drawn in over her, her hips hardly leaving the bench (0.5 and 2.5 s): two, in two takes that join with the legs down (1.3 s). Played to 2.97 s, before a third."), cut: [0, 2.97], under: { "reverse-crunch": { told: NO_CURL } } },
  // ── A phone on the floor or raised, the usual positions of other exercises (52a-ii-b-i): no squat in any ───────────
  floorOther("usual_v02", "floor", "front", "The phone on the floor, upright: he stands and turns round slowly."),
  { ...floorOther("usual_v03", "floor", "front", "The phone on the floor, on its long side: he stands and turns round."), under: { curl: { replayOpen: { replays: ["slower", "twice as slow"], why: "He stands and turns round, an arm swinging up 116 degrees with the elbow bent: played 1.5 or 2 times as slowly it lasts a curl's time and counts 1. No job yet (54m-i's handoff, for Kd)." } } } },
  { ...floorOther("usual_v05", "floor", "front", "The phone on the floor, upright: he sits cross-legged and turns round."), under: { curl: { open: "Counted 2 under the curl: sitting cross-legged on the floor he raises a hand to his chin twice, the forearm rising 93 and 132 degrees with the upper arm still, his legs hidden: a curl's movement with no weight (54m-i's limit, no job yet (its handoff, for Kd): the camera cannot see a weight in the hand)." } } },
  {
    ...floorOther("usual_v06", "floor", "side", "The phone on the floor, on its long side: on all fours, he turns round."),
    under: { "bent-over-row": { told: "54o-i: under the bent-over row with the phone tilted 15 degrees right, getting up off all fours, bent over with one arm hanging, the arm goes back 46 degrees and out of sight (38.0 to 38.8 s): told \"Keep your upper body in view.\" once, never counted; as filmed and under every other replay nothing is said." } },
  },
  {
    ...floorOther("usual_v07", "floor", "side", "The phone on the floor, on its long side: he lies on the floor, raises a leg, sits up."),
    under: { curl: { replayOpen: { replays: ["twice as slow"], why: "Sitting up from the floor a forearm rises 134 degrees with the elbow bent: played twice as slowly it counts 1. No job yet (54m-i's handoff, for Kd)." } } },
    movement: "sit-up",
    reps: 2,
    seen:
      "The phone on the floor, on its long side: he lies on the floor and raises a leg, bent and straight (8 to 21 s); then two sit-ups, his legs straight, lying flat, sitting up and lying back (the tops at 22.8 and 26.8 s, drawn 2026-11-24, 52c-ii); then, a knee bent, he rolls onto his side and crawls to the phone. Judged under the sit-up from a phone on the floor, never setting a number.",
  },
  {
    ...floorOther("usual_v08", "floor", "side", "The phone on the floor, upright; barefoot: he sits on a chair side on, gets up, sits (a chair squat's movement: 54)."),
    under: { "kettlebell-snatch": { told: SNATCH_LOSES("as the video ends he walks to the phone and bends down to it, out of the picture from 18.1 s") }, curl: { told: "Told \"Curl all the way up to count.\" under the curl with 15 or 8 pictures a second, pictures dropped unevenly, the chip's gap, or played slower or twice as slowly, never as filmed: getting up from the chair he swings a forearm up to 63 to 66 degrees from hanging, short of the curl's line, 78 (54m-i's limit, no job yet: its handoff, for Kd)." } },
    open:
      "54, where the chair squat is made on the squat: sitting down on a chair and getting up is a chair squat's movement, which this list " +
      "counts as a twin of the squat (chair_squat_reference). Drawn 2026-11-25 (52d-i), a picture a second: he walks from the phone, sits at " +
      "2 s, stands at 12 s turning the chair round, sits again facing the other way at 14 s and stands at 17 s, then walks to the phone. Under " +
      "the squat his second sit-and-stand (13.8 to 17.1 s, the hips 0.24 of a leg down, the knees at 100 degrees) counted 1 as filmed, a chair " +
      "squat by eye, until 54w: his knees never bent past 90 degrees, his feet are read as the model gives them, 6.8 cm moved as he sits down " +
      "facing the other way, past the squat's 6, and it counts 0, as the first, begun as he walks to the chair and ended turning it, always has. " +
      "Before 52d-i nothing was counted: the standing taken while he was at the phone, found again 1.3 to 1.8 times smaller, was kept and no dip " +
      "began; the lock now takes him afresh. Under the replays it counts 0, and 1 at 15 pictures a second (onePerson.test.ts has each), where " +
      "it tells one of his sits \"Go lower to count.\", false for a person on a chair, written down for 54 by Kd's choice (rulings/2026-11-25-52d-i.md).",
    phoneOpen: {
      why:
        "54, where the chair squat is made: on the phone's reading his first sit, begun as he walks to the chair, is read as a chair squat " +
        "that stopped short and told to go lower, and his second sit-and-stand is judged 0.2 s later; the laptop reads the first as another movement. " +
        "So the coach (53b-i) says on the phone what its screen says, and \"That one counts.\" at the second. Since 54w the laptop reads his " +
        "feet in the second 6.8 cm moved, past the squat's 6, and the phone 4.9, so the laptop counts none and the phone that one.",
      differences: [
        "the laptop counts 0, the phone 1",
        "the phone also says 2.9 s short (depth)",
        "the phone also says 14.0 s counted",
        'the coach says "" on the laptop, "Go lower to count. / That one counts." on the phone',
      ],
    },
  },
  floorOther("usual_v09", "floor", "side", "The phone on the floor, upright: he stands at a chair, one leg lifted and bent."),
  { ...floorOther("usual_v10", "floor", "side", "The phone on the floor, on its long side: he sits on a chair, gets up, sits (54)."), under: { "kettlebell-snatch": { told: SNATCH_LOSES("as the video ends he comes to the phone, out of the picture from 24.8 s") }, curl: { told: "Told \"Curl all the way up to count.\" once under the curl with pictures dropped unevenly, or played slower or twice as slowly, never as filmed: as he gets up from the chair a forearm rises to 71 from hanging, the elbow bent, short of the curl's line, 78. No job yet (54m-i's handoff, for Kd)." } } },
  { ...floorOther("usual_v12", "raised", "between", "The phone raised, upright: he sits on a chair from the front and the side, stands, puts one knee on the chair."), under: { curl: { open: "Counted 4 under the curl: standing with one knee on the chair he waves his left hand, the forearm rising 79 to 154 degrees with the upper arm still: a curl's movement with no weight, and told \"Curl all the way up to count.\" four times as his hand rises short of the curl's line and \"Keep your upper body in view.\" once (54m-i's limit, no job yet (its handoff, for Kd): the camera cannot see a weight in the hand).", told: "Told \"Curl all the way up to count.\" four times under the curl as he waves his hand, the forearm rising short of the curl's line, and \"Keep your upper body in view.\" once as it goes out of sight (54m-i's limit, no job yet: its handoff, for Kd)." }, "standing-leg-curl": { told: "54r: done 1.5 times as slowly, as he stands on one leg and puts the other knee on the chair, a standing leg curl's own movement, and that leg goes out of sight, it is told \"Keep your whole body in view.\" once, never counted. As filmed and under every other replay it says nothing." } } },
  {
    ...floorOther("usual_v13", "raised", "side", "The phone raised, on its long side: he lies on a bed, raises a leg, sits up."),
    movement: "sit-up",
    reps: 2,
    seen:
      "The phone raised, on its long side: he sits on the bed and lies down; two sit-ups, his legs straight, lying flat, sitting up and lying back (the tops at 9.2 and 13.5 s, drawn 2026-11-24, 52c-ii); he raises a leg, then both (16 to 20 s), sits up with his knees bent and gets off the bed. Judged under the sit-up, never setting a number.",
  },
  {
    ...floorOther("usual_v14", "raised", "front", "The phone raised, upright: he stands and turns round."),
    under: {
      curl: {
        told:
          "Told \"Keep your upper body in view.\" under the curl, tilted, with pictures dropped unevenly and played twice as slowly: as he turns " +
          "round an arm rises 131 to 147 degrees like a curl and goes out of sight behind his body before it comes down, a curl lost from view." +
          " No job yet (54m-i's handoff, for Kd).",
      },
      "calf-raise": {
        told:
          "54k-iv, with more calf raise videos: done twice as slowly, as he turns he rises onto his toes, his heels 0.043 of a leg over them, his hips 0.050 up the picture, his knees straight and his feet travelling 6 cm, a calf raise short of its line by every reading, and is told \"Rise higher onto your toes to count.\"; never counted, and as filmed told nothing.",
      },
    },
  },
  // ── The snatches (54t-iii) ──
  {
    file: "movement-points/snatch_power_barbell_1",
    movement: "snatch",
    person: "man, INVICTUS T-shirt",
    view: "front",
    reps: 1,
    sets: true,
    open: SQUAT_COUNTS_A_SNATCH("under the squat his catch, 6.0 to 6.7 s, counts one squat (its hips 0.22 of a leg down)"),
    sha256: "f3663adc965f7c4a7bc4f2174a794d154ffcd78a3b6fccf9372f0c54ce401af1",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Power Snatch1, the video the clip members are shown was made from): the one bearded man facing the phone, " +
      "a black INVICTUS T-shirt and blue knee sleeves, a green V on a grey gym wall, a small second view of him in the top left corner, a play button over " +
      "him as it begins. Low behind the bar 0 to 0.6 s, stands up with it to the hang 1.2 to 1.9 and holds it there to 4.4, dips 5.0, drives 5.6, catches it " +
      "overhead with his knees bent 6.2, stands tall with it 6.9 to 8.1 and lets it drop 8.7: one.",
  },
  {
    file: "movement-points/snatch_power_barbell_2",
    movement: "snatch",
    person: "man, power snatch, EMPIRE wall",
    view: "front",
    reps: 3,
    sets: true,
    open:
      SQUAT_COUNTS_A_SNATCH("under the squat his three catches, 3.4, 6.0 and 8.6 s, count three squats (their hips 0.23 of a leg down)"),
    under: {
      "squat-snatch": {
        told:
          "54t-iii: under the squat snatch his first and third catches drop his hips 0.30 and 0.29 of a leg, short of a full squat, and he is told \"Catch it in a full squat to count.\", as filmed and under every held replay but one; never counted. It is what a member who chose the squat snatch and caught the bar high should hear.",
      },
      thruster: {
        replayOpen:
          { replays: ["uneven", "faster"], why: "54t-iii: with pictures dropped unevenly or done faster, under the thruster his first pull from the floor, bent over it 56.93 degrees against its 57, and the bar's way overhead after it read as one squat into a press, 1.9 to 3.1 s, and count one; as filmed his trunk is past its line." },
      },
    },
    sha256: "57c09ba6e4ebde2d109ecf6f624d32fe14f857ca041bf3b38a0d4040b7264684",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Power Snatch2): the one fair-haired man facing the phone, a black T-shirt and shorts, a dark wall with " +
      "white drawings and EMPIRE. Stands behind the bar 0 to 1.0 s, bends to it 1.9 to 2.5, pulls 2.9, catches it overhead with his knees bent 3.5 to 3.7, " +
      "lowers it 4.3 to 5.0; again, the catch 6.0 to 6.2, and again, 8.7 to 8.9, standing with it overhead as the video ends: three.",
    checked: {
      kinds: ["camera"],
      why:
        "54t-iii, 2026-12-27: filmed by a phone that drifts 4 cm over its 9 s, under half a centimetre a second, never turning. A snatch is counted from the hands' " +
        "height above his own feet in each picture and read on his joints' angles, which a slow drift beside him does not change.",
    },
  },
  {
    file: "movement-points/snatch_squat_barbell_1",
    movement: "squat-snatch",
    cut: [0, 9.85],
    person: "man, squat snatch, black T-shirt",
    view: "between",
    reps: 2,
    sets: true,
    open:
      SQUAT_COUNTS_A_SNATCH("under the squat his second catch, 7.1 to 8.4 s, and his sinking to the bar before it, 4.6 to 6.9, count two squats"),
    under: {
      snatch: {
        open: SNATCH_COUNTS_A_SQUAT_SNATCH("his two squat snatches count two"),
      },
    },
    sha256: "b1fd88b25fde41e153106362908f6e272d3f284b4c281a363b9b397b0b098267",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Squat Snatch1, the video the clip members are shown was made from): the one man half turned to the phone, " +
      "facing the picture's left, a black T-shirt and shorts, a rack beside him, a busy gym behind glass. Low behind the bar 0 to 0.7 s, the bar at his hips " +
      "1.3, catches it in a full squat 2.0, stands with it overhead 2.6 to 3.0, lowers it 3.3 to the floor 5.2; again, the catch 7.7 to 7.9, stood 8.5: two. " +
      "Played to 9.85 s, the player's end screen after.",
  },
  {
    file: "movement-points/snatch_squat_barbell_2",
    movement: "squat-snatch",
    cut: [0, 12.2],
    person: "man, squat snatch, dark garage",
    view: "between",
    reps: 1,
    sets: true,
    under: {
      snatch: {
        open: SNATCH_COUNTS_A_SQUAT_SNATCH("his squat snatch counts one"),
      },
    },
    sha256: "5d5c14e19fca3d2b8a08493708627e26ac83767ef75cf942ac43b0fea8a8292e",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Squat Snatch2): the one bare-chested man half turned to the phone, black shorts, a dark garage door, the " +
      "player's bar and buttons over him at times. Still behind the bar 0 to 4.9 s, the bar at his hips 5.7, catches it in a full squat 6.5 to 7.3, stands " +
      "with it overhead 8.1, lowers it 8.9 to 9.8 and bends over it 10.6 to 12.2: one. Played to 12.2 s: the model loses him for a picture at 12.3, and his " +
      "second lift, slowed down, is still in its squat as the video changes at 18.1.",
  },
  {
    file: "movement-points/snatch_squat_barbell_3",
    movement: "squat-snatch",
    person: "woman, squat snatch, red CrossFit top",
    view: "front",
    reps: 2,
    sets: true,
    open: SQUAT_COUNTS_A_SNATCH("under the squat her second catch, 6.8 to 8.7 s, counts one squat"),
    under: {
      snatch: {
        open: SNATCH_COUNTS_A_SQUAT_SNATCH("her two squat snatches count two"),
      },
    },
    sha256: "49f70a68f16efab77392308a9026370a02cee0d13c5030266c7118edc446dd73",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Squat Snatch3): the one woman facing the phone, a red CrossFit top and black shorts, a plain white studio, " +
      "words beside her from 9.7 s. Low behind the bar as it begins, catches it in a full squat 1.2 to 1.8 s, stands with it overhead 2.4 to 3.6, lowers it " +
      "4.0 to the floor 4.8 to 5.8; again, the catch 7.2 to 8.1, stood 8.8 to 10.7, the bar at her hips 11.3, on the floor 12.1: two.",
    checked: {
      kinds: ["camera"],
      why:
        "54t-iii, 2026-12-27: the studio is plain white, and the check reads her own movement as the room's. By eye the picture stands still: the CrossFit mark in " +
        "its corner and her shadow do not move, and her heels and toes lie in the same rows of it from 0.2 to 12 s (0.875 to 0.911 of its height).",
    },
  },
  {
    file: "movement-points/snatch_squat_barbell_4",
    movement: "squat-snatch",
    cut: [3.6, 7.2],
    person: "man, squat snatch, ELEIKO plates",
    view: "between",
    reps: 1,
    sets: true,
    under: {
      snatch: {
        open: SNATCH_COUNTS_A_SQUAT_SNATCH("his squat snatch counts one"),
      },
    },
    sha256: "c39e5156a82a0a87f84b138b0c8334049d04a7e3339f091742ffd5046f6d0556",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Squat Snatch4): the one bearded man half turned to the phone, facing the picture's left, a black singlet, " +
      "ELEIKO plates, a plain grey studio, a play button over him to 3.7 s. Low behind the bar to 4.1 s, the bar at his hips 4.6, catches it in a full squat " +
      "5.0 to 5.5, stands with it overhead 6.2 to 7.2: one. Played from 3.6 to 7.2 s, one take; before it he is still behind the bar in another, after it " +
      "the same lift is shown slowed down, 16 s long.",
  },
  {
    file: "movement-points/snatch_squat_dumbbell_1",
    movement: "squat-snatch",
    cut: [0.4, 3.2],
    person: "man, dumbbell squat snatch, red T-shirt",
    view: "between",
    reps: 1,
    sets: true,
    under: {
      snatch: {
        open: SNATCH_COUNTS_A_SQUAT_SNATCH("his dumbbell squat snatch counts one"),
      },
    },
    sha256: "f71824f2faee0bf518b015c0a5973436ff04bc76b2b1c9df0b8d477b94f85c98",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Dumbbell Squat Snatch1): the one man half turned to the phone, a red T-shirt and black shorts, a plain white " +
      "studio, the dumbbell in his left hand, the nearer the phone. Bent over it 0.4 to 0.7 s, the dumbbell at his thigh 1.0, catches it overhead 1.5 and " +
      "sits into a full squat 2.1 to 2.5, stands with it overhead 3.2: one. Played from 0.4 to 3.2 s: the picture fades in before it and out after it.",
  },
  {
    file: "movement-points/snatch_squat_dumbbell_2",
    movement: "squat-snatch",
    cut: [1.5, 10.28],
    person: "woman, dumbbell squat snatch, video caption",
    view: "between",
    reps: null,
    sets: false,
    open:
      SQUAT_COUNTS_A_SNATCH("under the squat her catches, 5.8 and 8.7 s, and her sinking to the dumbbell before each, 4.7 and 7.5, count four squats"),
    under: {
      thruster: {
        open:
          "54t-iii, reported, never judged (the dumbbell in her far hand, the arm hidden behind her): under the thruster her second catch, 5.8 to 6.5 s, its arm come into view overhead as she stands, reads as a squat into a press and counts one.",
      },
    },
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Dumbbell Squat Snatch2): the one woman half turned from the phone, facing the picture's left, a black top and " +
      "shorts, a white sheet on a block wall, a caption over her as it begins, the dumbbell in her right hand, the far one. Three snatches caught in a full " +
      "squat, 3.0, 6.1 and 8.9 s. Reported, never judged: her body hides the arm that holds the weight, its elbow read in 44 of 100 pictures and its wrist " +
      "in 47, so the camera sees her free arm alone (54t-i's near hand); a member is told to hold it in the hand nearer the phone.",
  },
  {
    file: "movement-points/snatch_squat_dumbbell_3",
    movement: "squat-snatch",
    cut: [0, 6.2],
    person: "woman, dumbbell squat snatch, olive top",
    view: "front",
    reps: 2,
    sets: true,
    replayOpen:
      { replays: ["uneven", "faster", "slower", "twice as slow", "on the floor"], why: SQUAT_COUNTS_A_SNATCH("with pictures dropped unevenly, done at another pace or drawn as a phone on the floor would see them, under the squat her catches count one or two squats; as filmed none") },
    under: {
      snatch: {
        open:
          SNATCH_COUNTS_A_SQUAT_SNATCH("her second dumbbell squat snatch counts one, her first lost to its \"arms straight\", her elbow bending as she lowers the weight"),
      },
    },
    sha256: "b965d342804a49acd30fd0eb5f40e57891e485edc38dc24cde5018d281cc3c1b",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Dumbbell Squat Snatch3): the one dark-haired woman facing the phone, an olive top and pale leggings, a black " +
      "container wall with white letters, SQUAT SNATCH along the foot of the picture. The dumbbell low between her knees as it begins, caught overhead 1.0 " +
      "s, in a full squat 1.6, stood 2.2, at her hips 2.7, low 3.1; again, the squat 4.3, stood 5.3, at her hips 5.9: two. Played to 6.2 s: the third is " +
      "still coming up as the picture fades into another take at 7.9.",
  },
  {
    file: "movement-points/snatch_squat_dumbbell_4",
    movement: "squat-snatch",
    cut: [0, 5.9],
    person: "woman, dumbbell squat snatch, olive top",
    view: "side",
    reps: 1,
    sets: true,
    open: SQUAT_COUNTS_A_SNATCH("under the squat her catch, 3.0 to 4.5 s, counts one squat"),
    under: {
      snatch: {
        open: SNATCH_COUNTS_A_SQUAT_SNATCH("her dumbbell squat snatch counts one"),
      },
      "kettlebell-snatch": {
        open:
          "54t-iii: under the kettlebell snatch her swing between the legs and the straight arm overhead after it, 2.1 to 2.6 s, count one: a one-arm snatch from the hang, with a dumbbell, whose squat comes after the kettlebell snatch has judged its rep.",
      },
      swing: {
        replayOpen:
          { replays: ["faster", "twice as slow"], why: "54t-iii: done faster or twice as slowly, under the swing her dumbbell's swing between the legs counts one, her arm read at 141.85 degrees after it against the swing's 142 (faster), or overhead only after the swing's one second's look, as the bearded man's kettlebell snatch is (54t-i)." },
      },
    },
    sha256: "b0bd66c48cd135b6323efa1d69158c9c28275a811714cf36568736689a47331d",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Dumbbell Squat Snatch4, the video the clip members are shown was made from): the woman of Dumbbell Squat Snatch3, " +
      "side on facing the picture's right, the dumbbell in her right hand, the nearer the phone. Sits into a squat with it overhead as it begins, stands 1.2 " +
      "s, swings it down between her legs 2.1 to 2.4, catches it overhead 3.1 and in a full squat 3.7, stands 4.5 to 4.8, swings it down 5.7: one from its " +
      "start to its end. Played to 5.9 s: the next is not stood up from when the video jumps to another take at 7.9.",
  },
  {
    file: "movement-points/snatch_squat_dumbbell_5",
    movement: "squat-snatch",
    person: "woman, dumbbell squat snatch, black and white",
    view: "between",
    reps: null,
    sets: false,
    open: SQUAT_COUNTS_A_SNATCH("under the squat her third lift, 6.6 to 9.0 s, counts one squat"),
    under: {
      "high-pull": {
        open:
          "54t-iii, reported, never judged (the dumbbell in her far hand, the arm hidden behind her): under the high pull the hand the camera last saw rising to her chest, 6.6 to 10.5 s, reads as a pull with no catch and counts one.",
      },
      swing: {
        open:
          "54t-iii, reported, never judged: under the swing her bending over to put the dumbbell down and standing up, 10.3 to 11.5 s, her free arm swinging out level, counts one.",
      },
    },
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Dumbbell Squat Snatch5): the one woman half turned from the phone, facing the picture's left, black and white, a " +
      "rack of balls and dumbbells behind her, the dumbbell in her right hand, the far one. Three snatches from the floor caught in a full squat, 1.7, 4.8 " +
      "and 8.1 s, then she puts it down 11.0. Reported, never judged: her body and head hide the arm that holds the weight, its elbow read in 47 of 100 " +
      "pictures, as in Dumbbell Squat Snatch2.",
  },
  {
    file: "movement-points/snatch_balance_barbell_1",
    movement: "snatch-balance",
    cut: [0, 7.9],
    person: "man, INVICTUS T-shirt",
    view: "front",
    reps: 1,
    sets: true,
    open:
      SQUAT_COUNTS_A_SNATCH("under the squat his snatch balance, 2.2 to 3.7 s, and his knees giving as he lowers the bar to his back, 5.5 to 6.2 (its hips 0.21 of a leg down), count two squats, and between them he is told \"Go lower to count.\" once"),
    under: {
      "push-press": {
        open: PUSH_PRESS_COUNTS_A_BALANCE("his snatch balance counts one"),
      },
    },
    sha256: "0cb68e2e4bb5fe6172ae1dbbaea71e11559217c4596c35d78f4b49ad724787a8",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Snatch Balance1, the video the clip members are shown was made from): the man of Barbell Power Snatch1 in " +
      "the same gym, facing the phone, a small second view of him in the top left corner, a play button over him as it begins. The bar on his upper back 0 " +
      "to 1.6 s, dips 1.7, drives 2.0, catches it overhead in a full squat 2.6 to 3.2, stands with it 3.8 to 4.8, lowers it to his back, his knees giving, " +
      "5.2 to 5.8, and stands there to 7.9: one. Played to 7.9 s, the player's end screen after.",
  },
  {
    file: "movement-points/snatch_balance_barbell_2",
    movement: "snatch-balance",
    cut: [1.13, 12],
    person: "man, snatch balance, dark singlet",
    view: "front",
    reps: 1,
    sets: true,
    under: {
      "push-press": {
        open: PUSH_PRESS_COUNTS_A_BALANCE("his snatch balance counts one"),
      },
    },
    sha256: "e26b2fd6d8149a737f648ca092b7131e4af055706aa9d6ee127e8b232ea732bd",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Snatch Balance2): the one dark-haired man facing the phone, a black singlet and white shoes, a violet " +
      "wall. In a squat with the bar overhead 1.1 to 2.6 s, stands with it 3.3, the bar back on his shoulders 4.0 to 7.5, dips 7.7, catches it overhead 8.4 " +
      "and in a full squat 9.1 to 9.8, stands 10.6 to 11.3, the bar on his shoulders 12.0: one from its start to its end. Played from 1.13 to 12 s, one " +
      "take.",
  },
  {
    file: "movement-points/snatch_balance_barbell_3",
    movement: "snatch-balance",
    cut: [0, 14.5],
    person: "man, snatch balance, dark singlet",
    view: "between",
    reps: 2,
    sets: true,
    told:
      SQUAT_COUNTS_A_SNATCH("under the squat his knees giving as he lowers the bar to his back, 4.9 and 14.0 s, are quarter squats short of its line, told \"Go lower to count.\""),
    replayOpen:
      { replays: ["twice as slow"], why: SQUAT_COUNTS_A_SNATCH("done twice as slowly, under the squat one of them counts one squat") },
    under: {
      "push-press": {
        open: PUSH_PRESS_COUNTS_A_BALANCE("his two snatch balances count two"),
      },
    },
    sha256: "bea4ab1ad5753c3229981bd19dba6b2eb706d3412dbb24f61715ad0da2936af0",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Snatch Balance3): the man of Barbell Snatch Balance2 half turned to the phone, ROGUE plates. The bar on " +
      "his upper back as it begins, dips 1.0 s, a full squat with it overhead 1.9 to 3.2, stands and lowers it 4.8, waits 5.8 to 9.7, dips and catches it " +
      "10.7, a full squat 11.6 to 12.6, stands with it 13.5, lowers it 14.5: two. Played to 14.5 s: another take after.",
  },
  {
    file: "movement-points/snatch_balance_barbell_4",
    movement: "snatch-balance",
    cut: [0, 13.6],
    person: "woman, snatch balance, OPEX",
    view: "between",
    reps: 1,
    sets: true,
    told:
      SQUAT_COUNTS_A_SNATCH("under the squat her knees giving as she lowers the bar to her back, 10.4 to 10.8 s, are a quarter squat short of its line, told \"Go lower to count.\"; with a passer-by, \"Keep your whole body in view.\" too"),
    replayOpen:
      { replays: ["8 a second", "slower", "twice as slow"], why: SQUAT_COUNTS_A_SNATCH("at 8 pictures a second or done more slowly, under the squat her snatch balance counts one squat") },
    under: {
      "calf-raise": {
        open:
          "54t-iii: under the calf raise her drive, rising onto her toes with the bar on her back, 5.9 to 6.1 s, counts one: the drive of a snatch balance rises onto the toes as a calf raise does, her knees 15 degrees from straight and her trunk upright.",
      },
      curl: {
        told:
          "54t-iii: done 1.5 times as slowly or more, under the curl her forearms rising as she lowers the bar behind her head are a curl short of its line: told \"Curl all the way up to count.\" once, never counted.",
      },
    },
    sha256: "b20875eeb66686ffb3c81343d74f739c411c91fd055ea718cfa31f2acdf7569e",
    seen:
      "2026-12-27 (54t-iii; Kd's crossfit/Barbell Snatch Balance4): the one woman half turned to the phone, facing the picture's right, a black top and " +
      "leggings, red shoes, a white OPEX wall. The bar on her upper back 0 to 5.4 s, dips and drives 5.6 to 6.0, catches it overhead 6.3, a full squat 7.0 " +
      "to 7.6, stands with it 9.1 to 10.0, lowers it to her back 10.9 and stands there to the end: one. Played to 13.6 s, before the last picture.",
  },
  // The bar-facing burpee (54u, 2026-12-28), Kd's crossfit folder. Four of its six videos: he took two out that day, and nothing is kept of them.
  {
    file: "movement-points/burpee_bar_facing_1",
    movement: "burpee",
    under: { "bent-over-row": { told: "54o-i: under the bent-over row with the burpees done twice as slowly, bent over on planted hands as he lets himself down, one elbow goes back and out of sight: told \"Keep your upper body in view.\", never counted; as filmed and under every other replay nothing is said." } },
    cut: [2.95, 15.2],
    person: "man, burpee, black T-shirt, blue wall",
    view: "side",
    reps: 3,
    sets: true,
    sha256: "ba4c8a870ac306566263e800c03703f1bcf6de3a0a737e52c2b7c6a88ee3879a",
    seen:
      "2026-12-28 (54u; Kd's crossfit/Bar-Facing Burpee1): the one man side on to the phone, small in an upright picture, a black T-shirt and grey shorts, a " +
      "bar with black plates end-on, a blue gym wall. Lands from a jump 3.0 s, chest on the floor 4.7 to 5.1, over the bar 6.7; down 8.6 to 9.0, over 10.4; " +
      "down 12.5 to 12.9, over 14.3, turned round 15.0: three. Played from 2.95 s, where he first stands: before it he is already bent to the floor as the " +
      "video begins. His feet leave the side of the picture each time he lies on the right.",
  },
  {
    file: "movement-points/burpee_bar_facing_2",
    movement: "burpee",
    cut: [1.9, 10.15],
    person: "man, burpee, grey T-shirt, purple wall",
    view: "side",
    reps: 4,
    sets: false,
    under: {
      burpee: {
        replayOpen: {
          replays: ["8 a second"],
          why: "54u: at 8 pictures a second his third jump, 5.8 to 6.1 s, turning fast in the air, is given in two pictures and reads 0.14 m against 0.16, his feet not seen for long enough to say so, and he is told to keep his whole body in view: 3 of 4. At 10 and 12 a second, begun on another picture, one is lost in 2 of 6 and 2 of 8 starts (the reviews' L1 and N5). On the phone's own reading all four count at 8 to 18 a second. A small, blurred picture (416 across), the worst of the four; for a sharper video of a fast burpee.",
        },
      },
    },
    sha256: "bcba7fa6d6e6c6816dbc93ea2f6ebc527b9da387c1182304ddbed0f6bb4b8266",
    seen:
      "2026-12-28 (54u; Kd's crossfit/Bar-Facing Burpee2): the one man side on to the phone, small in an upright picture, a grey T-shirt and dark shorts, a bar " +
      "with green plates end-on, a purple gym wall, words under him. Fast, never upright between two: over the bar 2.0 s, chest on the floor 3.0, over 4.0; " +
      "4.9 and 5.9; 6.9 and 7.9; 8.9 and 9.9; landing 10.1: four. Played from 1.9 to 10.15 s: he is already going down as the video " +
      "begins, and it ends with him in the air over a fifth. " +
      "The model finds nobody in one picture, 6.77 s, so it sets no number.",
  },
  {
    file: "movement-points/burpee_bar_facing_3",
    movement: "burpee",
    cut: [1.8, 9.6],
    person: "man, burpee, white cap, green turf",
    view: "side",
    reps: 2,
    sets: false,
    sha256: "c20df6c898cde397f68e5c1ea23463c8f8e21397335a477f705abd9e3ab93930",
    seen:
      "2026-12-28 (54u; Kd's crossfit/Bar-Facing Burpee3): the one man side on to a phone a little above him, a white cap, a dark T-shirt and grey trousers, a " +
      "bar with black plates end-on, green turf. Over the bar 2.1 s, chest on the floor 3.4 to 3.8, over 5.3; down 6.7 to 7.1, over 8.6, standing 9.3: two. " +
      "Played from 1.8 s, where he first stands: the video begins with him on the floor. " +
      "The model finds nobody in one picture, 9.4 s, so it sets no number.",
  },
  {
    file: "movement-points/burpee_bar_facing_4",
    movement: "burpee",
    cut: [0, 9.3],
    person: "man, burpee, red T-shirt, bald",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "8e08112ca3fa8c0c2b502269851a8153e70418f4b546c986d0a10ae462015a8a",
    seen:
      "2026-12-28 (54u; Kd's crossfit/Bar-Facing Burpee4, the video the clip members are shown was made from): the one bald man side on to the phone, a red " +
      "T-shirt and blue shorts, a bar with green plates end-on, a dark gym. Stands 0 to 0.4 s, chest on the floor 1.2 to 1.5, over the bar 2.7; stands and " +
      "bends 3.3 to 4.0, down 4.8 to 5.4, over 8.1, standing 9.0: two. Played to 9.3 s, before the picture fades out.",
  },
  // ── The halos (54p): Kd's Weight-Plate Halo and Kettlebell Halo folders, one movement ─────────────────────────────────────
  {
    file: "movement-points/halo_plate",
    movement: "halo",
    person: "weight-plate halo",
    view: "front",
    reps: 4,
    sets: true,
    sha256: "7a5e3dcff4ce39f1e2cbd45342be6af1e59a1d118afeebe29c781cc2e2c7adc7",
    seen:
      "2027-01-02 (54p; Kd's Weight-Plate Halo, the source of the clip members are shown; kept in 54d as another movement): one woman facing " +
      "the phone and a little to her right, a black plate held by its sides. Plate at her chest (0 to 0.33 s), behind her head (1.33), chest " +
      "(2.33 to 2.67), behind (3.67), chest (5.0 to 5.33), behind (6.33 to 6.67), chest (7.67 to 8.0), behind (9.0) and chest (10.33): four " +
      "circles, two each way.",
  },
  {
    file: "movement-points/halo_plate_1",
    movement: "halo",
    person: "woman, grey T-shirt, plate halo",
    view: "side",
    reps: 2,
    sets: true,
    sha256: "712f96d8b971e06fb58d06638b1edde2660a01f60837e1538c9b5db46035a596",
    seen:
      "2027-01-02 (54p; Kd's Weight-Plate Halo1): one woman side on and then turned a little to the phone, a play button over her until 0.5 s. " +
      "Plate at her belly (0 s), behind her head (1.17 to 1.33), chest (2.0 to 2.67), behind (3.5 to 3.67) and belly (4.67 to 6.0): two.",
    checked: {
      kinds: ["camera"],
      why:
        "54p: the phone drifts 7 cm in its first 5 s and slides up to 9 cm a second from 4.2 s. A halo is read from the arms against the body, " +
        "never from where the body lies on the picture, so a sliding picture changes none of it; both circles are judged.",
    },
  },
  {
    file: "movement-points/halo_plate_2",
    cut: [0.95, 6.2],
    movement: "halo",
    person: "woman, black top, patterned leggings, plate halo",
    view: "between",
    reps: 2,
    sets: false,
    sha256: "6dd381a46c9cf317d717770884fceb480b804f3cb2eea2e980fa51ce0c10bd0b",
    seen:
      "2027-01-02 (54p; Kd's Weight-Plate Halo2): one woman half turned, her feet below the picture, the plate as wide as her shoulders. Plate " +
      "at her thighs (0 to 0.33 s), chest (1.0), behind her head (2.17 to 2.33), chest (3.33 to 3.67), behind (4.83 to 5.0) and chest (6.0): " +
      "two. The plate covers her face at 3.0 to 3.2 and 4.3 s, and the model finds nobody in three pictures, so it sets no number.",
  },
  {
    file: "movement-points/halo_kettlebell_0",
    cut: [0.5, 3.97],
    movement: "halo",
    person: "man, bare chest, red shorts, kettlebell halo",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "706762eeee66fcf4f07dc79a95548e5ad50df41e755c1e260458bf104dc1b4c9",
    seen:
      "2027-01-02 (54p; Kd's Kettlebell Halo, the source of the clip members are shown): one man half turned, a yellow bell held bottom up by " +
      "the horns, a caption over his thighs. He comes round from behind as it begins, so it is played from 0.5 s, where the bell first rests, as a live set begins; bell at his chest (0.45 to 0.6 s), behind his head (1.4), " +
      "chest (2.2), behind (2.9 to 3.0) and chest (3.8 to 3.97): two, one each way.",
  },
  {
    file: "movement-points/halo_kettlebell",
    movement: "halo",
    person: "man, black T-shirt, kettlebell halo",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "f5fe818b6aad541d2e8ab52b770f657fe0ec73f06032d9740a19f84f09289006",
    seen:
      "2027-01-02 (54p; Kd's Kettlebell Halo1; kept since 52a as another movement): one man half turned, a black bell held bottom up. Bell at " +
      "his chest (0 s), behind his head (1.33 to 1.5), chest (2.67 to 3.67), behind (5.0 to 5.33) and chest (6.5 to 6.97): two, one each way.",
  },
  {
    file: "movement-points/halo_kettlebell_2",
    movement: "halo",
    under: {
      "face-pull": {
        told:
          "54p: with fewer pictures, or done more slowly, under the face pull the bell coming round her head to her chin is an elbow closing at her face, short of a pull: " +
          'told "Pull the rope to your face to count.", never counted, and as filmed told nothing.',
      },
    },
    person: "woman, black vest, mirror, kettlebell halo",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "336f6aa775c946bed394630812939f61f22334d14973e322ec37fd2766c74cd1",
    seen:
      "2027-01-02 (54p; Kd's Kettlebell Halo2): one woman half turned, her reflection from behind in the mirror beside her, never followed. " +
      "Bell behind her head as it begins; at her chin (1.67 to 2.0 s), behind (3.0 to 3.33), chin (4.33 to 4.67), behind (5.67) and chest " +
      "(7.0): two, one each way.",
  },
  // ── The pass-throughs (54p): Kd's PVC Shoulder Pass-Through folder ────────────────────────────────────────────────────────
  {
    file: "movement-points/pass_through_1",
    movement: "pass-through",
    under: {
      "face-pull": {
        told:
          "54p: done twice as slowly, under the face pull his far arm, guessed behind his body, closes as the pipe passes level, short of a pull: " +
          'told "Pull the rope to your face to count.", never counted, and as filmed told nothing.',
      },
    },
    person: "man, black T-shirt, pass-through",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "c44d2e1aa98acbf5ee68eb39ae5a5bd8e1247a5df1bd5454fce2330e5e201769",
    seen:
      "2027-01-02 (54p; Kd's PVC Shoulder Pass-Through1): one man about 65 degrees from facing, a white pipe. Pipe at his hips (0 to 0.33 s), " +
      "behind him (2.33), in front (4.0), behind (5.67), in front (7.0), behind (9.0) and coming down in front as it ends (10.2): three.",
    checked: {
      kinds: ["camera"],
      why:
        "54p: the phone drifts 6 cm over the 10 s, slowly. A pass-through is read from the arms against the body, never from where the body lies " +
        "on the picture.",
    },
  },
  {
    file: "movement-points/pass_through_2",
    cut: [0, 11.65],
    movement: "pass-through",
    person: "man, white vest, pass-through",
    view: "between",
    reps: 2,
    sets: true,
    sha256: "0686ea7e724bc6e13c7d511867ead0e82e60b799b5df4126caeb114b512c8a7e",
    seen:
      "2027-01-02 (54p; Kd's PVC Shoulder Pass-Through2): one man half turned, a black pipe held very wide. Pipe rising in front as it begins; " +
      "behind his hips (2.67 to 2.93 s), at his thighs (5.6), behind (8.67 to 8.8) and at his thighs (11.6): two. The video jumps to a title at " +
      "11.7 s.",
  },
  {
    file: "movement-points/pass_through_3",
    movement: "pass-through",
    person: "man, teal T-shirt, cap, pass-through",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "42fed3fceb7d773cc3cf8ce2537e8238049737c9d3f680c8a16959f7de029e40",
    seen:
      "2027-01-02 (54p; Kd's PVC Shoulder Pass-Through3): one man half turned, a black pipe. Pipe at his thighs (0 to 0.67 s), behind him " +
      "(2.33), thighs (4.0), behind (5.5), thighs (7.0), behind (8.8) and thighs (10.33): three.",
  },
  {
    file: "movement-points/pass_through_4",
    cut: [0, 12.25],
    movement: "pass-through",
    under: {
      "calf-raise": {
        told:
          "54p: the phone slides down 9 cm beside her as the band comes back over her head, 10.3 to 11.0 s, so she seems to rise, her heels read 5 cm up: under the calf raise " +
          'told "Rise higher onto your toes to count.", as filmed and under most replays. A phone standing still shows no such rise.',
        replayOpen: {
          replays: ["shaky", "slower"],
          why: "54p: the same slide of the phone, its rise read a little further under these two: one calf raise counted. The phone's, never hers: no job.",
        },
      },
    },
    person: "woman, black T-shirt, band pass-through",
    view: "side",
    reps: 1,
    sets: true,
    sha256: "af941d4538abdac8697bded5505ed140aa34e7e058f35c1e020c9923b2d8a42f",
    seen:
      "2027-01-02 (54p; Kd's PVC Shoulder Pass-Through4, the source of the clip members are shown): one woman side on, facing left, a purple " +
      "band held wide. Overhead as it begins, on its way behind; behind her (2.33 to 2.67 s), at her thighs (5.33 to 6.0), behind (8.9 to 9.3) " +
      "and at her thighs (12.0): one whole pass-through from the front, after half of one. The video jumps to another take at 12.3 s.",
    checked: {
      kinds: ["camera"],
      why:
        "54p: the phone drifts 16 cm over the 12 s, slowly. A pass-through is read from the arms against the body, never from where the body lies " +
        "on the picture.",
    },
  },
  // ── The chest-supported reverse flies (54p): Kd's Chest-Supported Dumbbell Reverse Fly folder ─────────────────────────────
  {
    file: "movement-points/reverse_fly_1",
    movement: "reverse-fly",
    person: "man, navy T-shirt, cap, reverse fly",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "be643d24676ff1864b0ff710d6d36c9da51aa3f7824448cb95d6f41437ba767b",
    seen:
      "2027-01-02 (54p; Kd's Chest-Supported Dumbbell Reverse Fly1, the source of the clip members are shown): one man chest down on an incline " +
      "bench, filmed from in front of its head end. Dumbbells together under him (0 to 0.27 s), arms out wide (1.0), together (1.9 to 2.1), out " +
      "(2.7) and nearly together as it ends (3.47): two.",
  },
  {
    file: "movement-points/reverse_fly_2",
    movement: "reverse-fly",
    person: "man, grey hair, reverse fly",
    view: "between",
    reps: 3,
    sets: true,
    sha256: "fee1f5cb600a9590fe4485357a9ec62df88297a9c8bd7ca12ee69fbd0edc57c2",
    seen:
      "2027-01-02 (54p; Kd's Chest-Supported Dumbbell Reverse Fly2): one man chest down on an incline bench, three quarters from in front, a " +
      "caption under him. Arms hanging (0 to 0.67 s), out (1.33 to 1.67), hanging (2.33 to 3.33), out (4.0 to 4.33), hanging (5.0 to 7.0), out " +
      "(7.67) and hanging (8.33 to 8.67): three.",
  },
  {
    file: "movement-points/reverse_fly_3",
    movement: "reverse-fly",
    person: "man, black T-shirt, green tick, reverse fly",
    view: "front",
    reps: 2,
    sets: true,
    sha256: "01b14a73f72221efbecdd915f2a66f76d52d087eb70cabeafffc69c07bb72448",
    seen:
      "2027-01-02 (54p; Kd's Chest-Supported Dumbbell Reverse Fly3): one man chest down on an incline bench, from in front of its head end, his " +
      "legs hidden, a green tick drawn over his left hand at the top. On his way up as it begins; arms hanging (1.27 to 2.27 s), out (2.77 to " +
      "3.0), hanging (3.77 to 4.0), out (4.77 to 5.0) and hanging (5.5): two from hanging to hanging.",
  },
];
