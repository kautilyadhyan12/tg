// The video check (ROADMAP 54j): what a video itself does wrong, found before it is measured for an exercise.
//
// Kd's videos are what he can find: many are joined from several takes, some fade from one take to the next, some are
// filmed by a hand, or by a camera that pans, tilts or zooms. A phone stands still and films one take, so a video that
// does any of these is not what a member's phone sees: measured as it is, its jump or its slide sets an exercise's
// numbers wrong, and a proper rep is then refused. Earlier jobs found each by eye, one at a time (squat3's two cuts, the
// hip thrust reference's two pictures of another take, the rooftop lunges' fade, the Smith squat's moving camera).
//
// points.py `check` reads, for every measured frame, what the picture does AWAY from the person (the room: the picture
// with the person's box left out): how much it changed from the frame before, how it moved since a second before (a move
// is kept only when lining the room up by it matches better than leaving it, so a caption sliding over a plain wall is
// no move), and how much it changed since. This file judges those numbers, and the body points, into findings:
//   another take   the room changes all at once, in one frame, far more than it does around it, and either most of
//                  the room changed (a caption, a title or a screen recording's taskbar changes only the patches it
//                  covers) or the body jumped in that frame (the same place filmed again);
//   a fade         over a second the room becomes another, far more than it usually changes, the camera still;
//   camera moves   in a second the room slides, turns or zooms past a still phone's shake; or, added up second by
//                  second, it drifts past it; or the person grows or shrinks in the picture past what a step toward the
//                  phone does (a zoom on a room too plain to read). A slide is in metres at the person: how far the
//                  camera's move carries the person across the picture;
//   feet out       the feet are outside the picture (told, never a fault: an arm exercise is often filmed from the waist);
//   room unread    too few corners in the room to see a move (a plain wall): told;
// and names the clean part, the longest stretch with none of the first three.
//
// Every limit is set from Kd's real videos (test/videoCheckVideos.test.ts judges every kept one), never from the generated
// clips in his `final` folders, which show the member where to stand the phone and are never measured.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { keptVideoCheckSchema, type KeptVideoCheck, type MovementFrame, type VideoCheckRow, type VideoCheckSignals } from "@app/shared/movement";
import { LIMITS, bodySize } from "../src/index.js";
import { inCut } from "./movementVideos.js";

/** The kinds that break a video: what a phone standing still never films. */
export type FaultKind = "take" | "fade" | "camera";
/** The feet outside the picture and a room too plain to read are told, never a fault. */
export type FindingKind = FaultKind | "feet" | "unread";
export const FAULTS: readonly FindingKind[] = ["take", "fade", "camera"] satisfies readonly FaultKind[];

/** One thing the check found, from and to in seconds of the video's own clock. */
export interface VideoFinding {
  readonly kind: FindingKind;
  readonly from: number;
  readonly to: number;
  /** In a line, for Kd's table. */
  readonly what: string;
}

export interface VideoVerdict {
  readonly findings: readonly VideoFinding[];
  /** The longest stretch with no take, fade or moving camera, in seconds; null when there is none. */
  readonly clean: readonly [number, number] | null;
  /** The video's measured length, first frame to last, in seconds. */
  readonly seconds: number;
}

export interface VideoCheckLimits {
  /** Another take: the room's change in one frame (a share of full white) is this many times its usual change around it
   *  (the 90th in a hundred of the frames within `takeAround` ms, the frames either side of it left out), */
  readonly takeTimes: number;
  readonly takeAround: number;
  /** a usual change under this taken as this: in a room that hardly changes, any small change looks large. So a take's
   *  change is never under `takeTimes` × this. */
  readonly takeFloor: number;
  /** and either at least this share of the room's patches changed, */
  readonly takeShare: number;
  /** or the body jumped in that frame: six or more of its well-seen points moved at least this much farther than in the
   *  frame before or after, in metres at the person. */
  readonly takeJump: number;
  /** A change under this is the same picture repeated by the video's maker, left out of what is usual. */
  readonly repeated: number;
  /** A fade: the room's change since a second before (lined up by the camera's move) is at least this, in its own
   *  standard deviations, */
  readonly fadeLeast: number;
  /** and this many times the video's own usual (the middle of all its frames'). */
  readonly fadeTimes: number;
  /** Camera moves, in one second: the room slides more than this, in metres at the person, */
  readonly cameraMetres: number;
  /** or zooms by more than this share, */
  readonly cameraZoom: number;
  /** or turns by more than this, in degrees. */
  readonly cameraTurn: number;
  /** Camera drifts: the same, added up second by second over a stretch. A phone standing still reads at most 1.5 cm
   *  over 41 s (usual_v11, floor_press_kettlebell_2, fresh_row_kettlebell, each also measured from its first picture to
   *  its last: 0.2 to 0.8 cm); a hand holding the phone reads 2 cm and more (sit_up_plate_1, l_sit_bars_1 and
   *  squat_jack_2 4 cm, seen moving in their pictures). The limit is twice the still phone's. */
  readonly driftMetres: number;
  readonly driftZoom: number;
  readonly driftTurn: number;
  /** The person grows or shrinks in the picture by more than this share (the middle of each second, over three
   *  seconds) from where a stretch began: a zoom, or a person walking to or from the phone. */
  readonly sizeChange: number;
  /** Feet outside the picture this long (ms) or longer are told. */
  readonly feetLeast: number;
  /** A room unread this long (ms) or longer is told. */
  readonly unreadLeast: number;
  /** Findings of one kind less than this apart (ms) are one. */
  readonly join: number;
}

export const VIDEO_CHECK_LIMITS: VideoCheckLimits = {
  takeTimes: 5,
  takeAround: 500,
  takeFloor: 0.002,
  takeShare: 0.6,
  takeJump: 0.1,
  repeated: 0.0003,
  fadeLeast: 0.35,
  fadeTimes: 3,
  cameraMetres: 0.08,
  cameraZoom: 0.04,
  cameraTurn: 2,
  driftMetres: 0.03,
  driftZoom: 0.05,
  driftTurn: 2,
  sizeChange: 0.15,
  feetLeast: 500,
  unreadLeast: 1000,
  join: 300,
};

/** The foot's points: each ankle, heel and toe. */
const FEET = [27, 28, 29, 30, 31, 32] as const;

const at = (row: VideoCheckRow | undefined): number => (row?.[0] ?? 0) / 1000;
const roomChange = (row: VideoCheckRow): number | null => row[1] ?? row[3];

function middle(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

/** The 90th in a hundred of a list, or 0 for none. */
function high(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(0.9 * sorted.length))] ?? 0;
}

/** Each frame's person's middle, in picture heights from the top left, or null with nobody. */
function centres(frames: readonly MovementFrame[]): ([number, number] | null)[] {
  return frames.map((f) => {
    const p = f.people[0];
    if (p === undefined) return null;
    return [(p.points.reduce((s, q) => s + q[0], 0) / p.points.length) * f.aspect, p.points.reduce((s, q) => s + q[1], 0) / p.points.length];
  });
}

/** Each frame's body size, picture heights a metre, or null where it cannot be read. */
function sizes(frames: readonly MovementFrame[]): (number | null)[] {
  return frames.map((f) => {
    const p = f.people[0];
    return p === undefined ? null : bodySize(p, f.aspect, p.points.map((q) => q[3] >= LIMITS.sure));
  });
}

/** How many of the body's points must jump together: a limb, never one point the model misplaced. */
const LIMB = 6;

/** Each frame's body jump, in metres at the person: how much farther its points moved in that frame than in the frame
 *  before or after it, the sixth most (LIMB); null where the body is not seen in those four frames. A movement spreads
 *  over several frames; a cut to another take puts the whole jump in one. */
function bodyJumps(frames: readonly MovementFrame[], bodySizes: readonly (number | null)[]): (number | null)[] {
  const move = (j: number, k: number): number | null => {
    const a = frames[j - 1];
    const b = frames[j];
    const pa = a?.people[0]?.points[k];
    const pb = b?.people[0]?.points[k];
    if (b === undefined || pa === undefined || pb === undefined || pa[3] < LIMITS.sure || pb[3] < LIMITS.sure) return null;
    return Math.hypot((pb[0] - pa[0]) * b.aspect, pb[1] - pa[1]);
  };
  return frames.map((f, i) => {
    const s = bodySizes[i];
    const s0 = bodySizes[i - 1];
    const p = f.people[0];
    if (i < 2 || i + 1 >= frames.length || p === undefined || s === null || s === undefined || s0 === null || s0 === undefined) return null;
    const farther: number[] = [];
    for (let k = 0; k < p.points.length; k++) {
      const [before, here, after] = [move(i - 1, k), move(i, k), move(i + 1, k)];
      if (before !== null && here !== null && after !== null) farther.push(here - Math.max(before, after));
    }
    const sixth = farther.sort((x, y) => y - x)[LIMB - 1];
    return sixth === undefined ? null : sixth / ((s + s0) / 2);
  });
}

/** Frames where the room changes all at once: each frame's index. */
function takeFrames(rows: readonly VideoCheckRow[], limits: VideoCheckLimits): number[] {
  const out: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row === undefined) continue;
    const change = roomChange(row);
    if (change === null || change < limits.takeTimes * limits.takeFloor) continue;
    const around: number[] = [];
    for (let j = 0; j < rows.length; j++) {
      const other = rows[j];
      if (other === undefined || Math.abs(j - i) <= 1 || Math.abs(other[0] - row[0]) > limits.takeAround) continue;
      const c = roomChange(other);
      if (c !== null && c >= limits.repeated) around.push(c);
    }
    if (change >= limits.takeTimes * Math.max(high(around), limits.takeFloor)) out.push(i);
  }
  return out;
}

/** A move of the room as [a, b, x, y]: x' = a·x − b·y + dx, y' = b·x + a·y + dy, in picture heights. */
type Move = readonly [number, number, number, number];
const NONE: Move = [1, 0, 0, 0];
function moveOf(row: VideoCheckRow | undefined): Move {
  if (row === undefined) return NONE;
  const [dx, dy, scale, turn] = [row[6], row[7], row[8], row[9]];
  if (dx === null || dy === null || scale === null || turn === null) return NONE;
  const r = (turn * Math.PI) / 180;
  return [scale * Math.cos(r), scale * Math.sin(r), dx, dy];
}
/** `second` after `first`. */
function then(first: Move, second: Move): Move {
  const [a1, b1, x1, y1] = first;
  const [a2, b2, x2, y2] = second;
  return [a2 * a1 - b2 * b1, a2 * b1 + b2 * a1, a2 * x1 - b2 * y1 + x2, b2 * x1 + a2 * y1 + y2];
}
/** A share of a move, as if it went on at one pace: its zoom, turn and slide each that share of the way. */
function partOf(m: Move, share: number): Move {
  const [a, b, x, y] = m;
  const scale = Math.hypot(a, b) ** share;
  const turn = Math.atan2(b, a) * share;
  return [scale * Math.cos(turn), scale * Math.sin(turn), x * share, y * share];
}
/** The move undone. */
function undone(m: Move): Move {
  const [a, b, x, y] = m;
  const d = a * a + b * b;
  const ia = a / d;
  const ib = -b / d;
  return [ia, ib, -(ia * x - ib * y), -(ib * x + ia * y)];
}
/** How far a move carries a point, in picture heights; how much it zooms, as a share; how far it turns, in degrees. */
function howFar(m: Move, point: readonly [number, number]): { readonly slide: number; readonly zoom: number; readonly turn: number } {
  const [a, b, x, y] = m;
  const [px, py] = point;
  return { slide: Math.hypot(a * px - b * py + x - px, b * px + a * py + y - py), zoom: Math.abs(Math.hypot(a, b) - 1), turn: Math.abs((Math.atan2(b, a) * 180) / Math.PI) };
}

/** Runs of true, as [first index, last index]. */
function runs(flags: readonly boolean[]): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  flags.forEach((on, i) => {
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      out.push([start, i - 1]);
      start = -1;
    }
  });
  if (start >= 0) out.push([start, flags.length - 1]);
  return out;
}

/** Spans closer than `join` ms become one. */
function joined(spans: readonly (readonly [number, number])[], join: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last !== undefined && from - last[1] < join / 1000) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

const seconds = (t: number): string => `${t.toFixed(2)} s`;
const cm = (metres: number): string => `${String(Math.round(metres * 100))} cm`;
const percent = (share: number): string => `${String(Math.round(share * 100))}%`;

/** What the check finds in one video: its signals (points.py `check`) beside its body points, frame for frame. */
export function judgeVideo(signals: VideoCheckSignals, frames: readonly MovementFrame[], limits: VideoCheckLimits = VIDEO_CHECK_LIMITS): VideoVerdict {
  const rows = signals.frames;
  if (frames.length !== rows.length) throw new Error(`${signals.label}: the check holds ${String(rows.length)} frames and the body points ${String(frames.length)}: not read from the same measuring.`);
  const step = Math.max(1, Math.round(signals.fps));
  const first = at(rows[0]);
  const last = at(rows[rows.length - 1]);
  const findings: VideoFinding[] = [];
  const bodySizes = sizes(frames);
  const size = middle(bodySizes.filter((s) => s !== null));
  const middles = centres(frames);
  // How far a second's move carried the person (metres), and how much it zoomed and turned.
  const second = (i: number): { readonly slide: number; readonly zoom: number; readonly turn: number } => {
    const far = howFar(moveOf(rows[i]), middles[i] ?? [0.5, 0.5]);
    return { slide: size === null ? 0 : far.slide / size, zoom: far.zoom, turn: far.turn };
  };

  // Another take: a cut between the frame before and this one, where most of the room changed or the body jumped.
  const jumps = bodyJumps(frames, bodySizes);
  const takes = takeFrames(rows, limits).filter((i) => (rows[i]?.[13] ?? 0) >= limits.takeShare || (jumps[i] ?? 0) >= limits.takeJump);
  for (const [from, to] of joined(
    takes.map((i) => [at(rows[i]), at(rows[i])] as const),
    limits.join,
  )) {
    findings.push({ kind: "take", from, to, what: from === to ? `jumps to another take at ${seconds(from)}` : `jumps to another take at ${seconds(from)} and again by ${seconds(to)}` });
  }
  const nearTake = (i: number): boolean => takes.some((k) => k <= i && i - k <= step);

  // A camera that moves within a second, in metres at the person.
  const moving = rows.map((_, i) => {
    if (size === null || nearTake(i)) return false;
    const s = second(i);
    return s.slide > limits.cameraMetres || s.zoom > limits.cameraZoom || s.turn > limits.cameraTurn;
  });
  for (const [from, to] of joined(
    runs(moving).map(([a, b]) => [at(rows[Math.max(0, a - step)]), at(rows[b])] as const),
    limits.join,
  )) {
    const inside = rows.flatMap((r, i) => (moving[i] === true && at(r) >= from && at(r) <= to ? [second(i)] : []));
    const slide = Math.max(0, ...inside.map((s) => s.slide));
    const zoom = Math.max(0, ...inside.map((s) => s.zoom));
    const turn = Math.max(0, ...inside.map((s) => s.turn));
    const parts = [
      slide > limits.cameraMetres ? `slides up to ${cm(slide)} a second` : null,
      zoom > limits.cameraZoom ? `zooms up to ${percent(zoom)} a second` : null,
      turn > limits.cameraTurn ? `turns up to ${turn.toFixed(1)}° a second` : null,
    ].filter((p) => p !== null);
    findings.push({ kind: "camera", from, to, what: `the camera moves from ${seconds(from)} to ${seconds(to)}: ${parts.join(", ")}` });
  }
  const nearMoving = (i: number): boolean => moving.some((on, j) => on && j - i >= 0 && j - i <= step);

  // A fade: the room, lined up, becomes another over a second, far past its own usual change.
  const usual = middle(rows.flatMap((r) => (r[11] === null ? [] : [r[11]]))) ?? 0;
  const fading = rows.map((r, i) => r[11] !== null && r[11] >= limits.fadeLeast && r[11] >= limits.fadeTimes * usual && !nearTake(i) && !moving[i] && !nearMoving(i));
  for (const [from, to] of joined(
    runs(fading).map(([a, b]) => [at(rows[Math.max(0, a - step)]), at(rows[b])] as const),
    limits.join,
  )) {
    // Where the room's move could not be read, a camera moving over a plain room changes it just as a fade does.
    const unread = rows.filter((r, i) => fading[i] === true && at(r) >= from && at(r) <= to && r[10] === null).length * 2 > rows.filter((r, i) => fading[i] === true && at(r) >= from && at(r) <= to).length;
    findings.push({ kind: "fade", from, to, what: unread ? `the picture changes between ${seconds(from)} and ${seconds(to)}: a fade, or a camera moving over a room too plain to read` : `fades into another picture between ${seconds(from)} and ${seconds(to)}` });
  }

  // What breaks the video so far: a take's cut, a moving camera's second, a fade's.
  const fadeSpans = findings.filter((f) => f.kind === "fade");
  const broken = rows.map((r, i) => moving[i] === true || fadeSpans.some((f) => at(r) >= f.from && at(r) <= f.to));
  const stretches: [number, number][] = [];
  let start = 0;
  for (let i = 0; i <= rows.length; i++) {
    if (i === rows.length || broken[i] === true || takes.includes(i)) {
      if (i - 1 >= start) stretches.push([start, i - 1]);
      start = broken[i] === true ? i + 1 : i;
    }
  }

  // Within each unbroken stretch, the camera's slow drift and the person's size, second by second: the clean part is the
  // longest window whose drift and size both stay within their limits.
  let clean: [number, number] | null = null;
  for (const [a, b] of stretches) {
    const window = steadyWindow(rows, frames, bodySizes, a, b, step, size, limits, findings);
    if (window !== null && (clean === null || window[1] - window[0] > clean[1] - clean[0])) clean = window;
  }

  // Told: a room too plain to read; the feet outside the picture.
  if (size === null) findings.push({ kind: "unread", from: first, to: last, what: "the body's size cannot be read, so a moving camera cannot be measured" });
  for (const [a, b] of runs(rows.map((r, i) => i >= step && r[10] === null))) {
    const from = at(rows[a]);
    const to = at(rows[b]);
    if ((to - from) * 1000 >= limits.unreadLeast) findings.push({ kind: "unread", from, to, what: `the room cannot be read from ${seconds(from)} to ${seconds(to)} (too plain): a moving camera there is not seen` });
  }
  const out = frames.map((f) => {
    const p = f.people[0];
    return (
      p !== undefined &&
      FEET.some((k) => {
        const q = p.points[k];
        return q !== undefined && (q[0] < 0 || q[0] > 1 || q[1] < 0 || q[1] > 1);
      })
    );
  });
  for (const [a, b] of runs(out)) {
    const from = at(rows[a]);
    const to = at(rows[b]);
    if ((to - from) * 1000 >= limits.feetLeast) findings.push({ kind: "feet", from, to, what: `the feet are outside the picture from ${seconds(from)} to ${seconds(to)}` });
  }

  findings.sort((x, y) => x.from - y.from || x.kind.localeCompare(y.kind));
  return { findings, clean, seconds: last - first };
}

/** A part of a video judged as if it were the whole video: its frames from `part[0]` to `part[1]` seconds, its first
 *  frame's change and its first second's moves and changes since left unread, as for a video that starts there. A video
 *  an exercise plays only in part is judged so: a person walking up to the phone before the part is not the part's. */
export function judgePart(signals: VideoCheckSignals, frames: readonly MovementFrame[], part: readonly [number, number], limits: VideoCheckLimits = VIDEO_CHECK_LIMITS): VideoVerdict {
  if (frames.length !== signals.frames.length) throw new Error(`${signals.label}: the check holds ${String(signals.frames.length)} frames and the body points ${String(frames.length)}: not read from the same measuring.`);
  const step = Math.max(1, Math.round(signals.fps));
  // The part's frames by the proof's own rule (movementVideos.ts `inCut`), on the body points' clock.
  const t0 = frames[0]?.t ?? 0;
  const inside = signals.frames.flatMap((row, i) => {
    const frame = frames[i];
    return frame !== undefined && inCut(part, t0, frame.t) ? [{ row, frame }] : [];
  });
  if (inside.length < 2) throw new Error(`${signals.label}: fewer than two frames between ${seconds(part[0])} and ${seconds(part[1])}.`);
  const rows = inside.map(({ row }, k): VideoCheckRow => {
    const first = k === 0;
    const early = k < step;
    return [row[0], first ? null : row[1], first ? null : row[2], first ? null : row[3], row[4], row[5], early ? null : row[6], early ? null : row[7], early ? null : row[8], early ? null : row[9], early ? null : row[10], early ? null : row[11], early ? null : row[12], first ? null : row[13]];
  });
  return judgeVideo({ ...signals, frames: rows }, inside.map(({ frame }) => frame), limits);
}

/** In one unbroken stretch (frames a to b): the room's moves added up second by second, and the person's size each
 *  second (the middle of three). Says, as a finding, a drift or a size change past its limit over the stretch; gives the
 *  longest window, in whole seconds, over which neither passes it, or the whole stretch when neither does. */
function steadyWindow(
  rows: readonly VideoCheckRow[],
  frames: readonly MovementFrame[],
  bodySizes: readonly (number | null)[],
  a: number,
  b: number,
  step: number,
  size: number | null,
  limits: VideoCheckLimits,
  findings: VideoFinding[],
): [number, number] | null {
  // Second marks: the stretch's first frame, then every step frames, and its last.
  const marks: number[] = [];
  for (let i = a; i <= b; i += step) marks.push(i);
  if (marks[marks.length - 1] !== b) marks.push(b);
  // The room's place at each mark, from the stretch's start: each second's move after the one before. The last part,
  // shorter than a second, takes its share of the second up to its last frame, as if that second went at one pace.
  const placed: Move[] = [NONE];
  for (let k = 1; k < marks.length; k++) {
    const gap = (marks[k] ?? a) - (marks[k - 1] ?? a);
    placed.push(then(placed[k - 1] ?? NONE, partOf(moveOf(rows[marks[k] ?? a]), Math.min(1, gap / step))));
  }
  const centre = centres(frames.slice(a, a + 1))[0] ?? [0.5, 0.5];
  // The person's size each second, the middle of three seconds' middles.
  const perSecond = marks.map((m, k) => middle(bodySizes.slice(m, (marks[k + 1] ?? b + 1)).filter((s) => s !== null)));
  const smooth = perSecond.map((_, k) => middle(perSecond.slice(Math.max(0, k - 1), k + 2).filter((s) => s !== null)));

  const within = (i: number, j: number): { slide: number; zoom: number; turn: number; grow: number } => {
    const rel = then(undone(placed[i] ?? NONE), placed[j] ?? NONE);
    const far = howFar(rel, centre);
    const s0 = smooth[i];
    const s1 = smooth[j];
    return { slide: size === null ? 0 : far.slide / size, zoom: far.zoom, turn: far.turn, grow: s0 === null || s0 === undefined || s1 === null || s1 === undefined ? 0 : s1 / s0 - 1 };
  };
  const steady = (i: number, j: number): boolean => {
    const w = within(i, j);
    return w.slide <= limits.driftMetres && w.zoom <= limits.driftZoom && w.turn <= limits.driftTurn && Math.abs(w.grow) <= limits.sizeChange;
  };

  // Over the whole stretch, from its start: the most it drifted and grew.
  let most = { slide: 0, zoom: 0, turn: 0, grow: 0 };
  for (let j = 1; j < marks.length; j++) {
    const w = within(0, j);
    most = { slide: Math.max(most.slide, w.slide), zoom: Math.max(most.zoom, w.zoom), turn: Math.max(most.turn, w.turn), grow: Math.abs(w.grow) > Math.abs(most.grow) ? w.grow : most.grow };
  }
  const from = at(rows[a]);
  const to = at(rows[b]);
  const drift = [
    most.slide > limits.driftMetres ? `drifts ${cm(most.slide)}` : null,
    most.zoom > limits.driftZoom ? `zooms ${percent(most.zoom)}` : null,
    most.turn > limits.driftTurn ? `turns ${most.turn.toFixed(1)}°` : null,
  ].filter((p) => p !== null);
  if (drift.length > 0) findings.push({ kind: "camera", from, to, what: `the camera ${drift.join(", ")} between ${seconds(from)} and ${seconds(to)}, slowly, second by second` });
  if (Math.abs(most.grow) > limits.sizeChange) {
    findings.push({ kind: "camera", from, to, what: `the person ${most.grow > 0 ? "grows" : "shrinks"} ${percent(Math.abs(most.grow))} in the picture between ${seconds(from)} and ${seconds(to)}: the camera zooms, or the person walks ${most.grow > 0 ? "toward" : "away from"} the phone` });
  }
  if (drift.length === 0 && Math.abs(most.grow) <= limits.sizeChange) return [from, to];

  // The longest steady window, in whole seconds.
  let best: [number, number] | null = null;
  for (let i = 0; i < marks.length; i++) {
    let j = i;
    while (j + 1 < marks.length && steady(i, j + 1)) j++;
    const w: [number, number] = [at(rows[marks[i] ?? a]), at(rows[marks[j] ?? a])];
    if (best === null || w[1] - w[0] > best[1] - best[0]) best = w;
  }
  return best;
}

/** The video's verdict in a line. */
export function verdictLine(v: VideoVerdict): string {
  if (v.findings.length === 0) return "clean";
  const clean = v.clean === null ? "no clean part" : `clean part ${v.clean[0].toFixed(2)} to ${v.clean[1].toFixed(2)} s`;
  return `${v.findings.map((f) => f.what).join("; ")}; ${clean}`;
}

const fixed = (x: number, places: number): number => Number(x.toFixed(places));
const fixedOrNull = (x: number | null, places: number): number | null => (x === null ? null : fixed(x, places));

/** The signals rounded once, finer than any limit reads them: as kept for the tests and as the command judges them, so
 *  both give one verdict. */
export function roundSignals(s: VideoCheckSignals): VideoCheckSignals {
  return {
    ...s,
    frames: s.frames.map((r): VideoCheckRow => [
      fixed(r[0], 1),
      fixedOrNull(r[1], 5),
      fixedOrNull(r[2], 5),
      fixedOrNull(r[3], 5),
      fixed(r[4], 4),
      fixed(r[5], 4),
      fixedOrNull(r[6], 6),
      fixedOrNull(r[7], 6),
      fixedOrNull(r[8], 6),
      fixedOrNull(r[9], 4),
      r[10],
      fixedOrNull(r[11], 4),
      fixedOrNull(r[12], 4),
      fixedOrNull(r[13], 3),
    ]),
  };
}

/** Where a kept video's check lives, beside its body points (test/body-points and test/movement-points alike). */
export const VIDEO_CHECKS = join(import.meta.dirname, "../test/video-checks");

/** A kept video's check, as measure-points --keep writes it: the signals rounded, the body-points file they were read
 *  beside, and the video they were read from. */
export function keptCheckOf(signals: VideoCheckSignals, points: string, video: { readonly name: string; readonly sha256: string }): KeptVideoCheck {
  return { ...roundSignals(signals), points, video };
}

/** A kept video's check, or null when it has none. A file that is not one is refused. */
export function readKeptCheck(label: string): KeptVideoCheck | null {
  const path = join(VIDEO_CHECKS, `${label}.json`);
  if (!existsSync(path)) return null;
  return keptVideoCheckSchema.parse(JSON.parse(readFileSync(path, "utf8")));
}
