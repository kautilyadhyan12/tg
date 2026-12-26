import { BODY_RULES } from "../../camera/skeleton";
import type { At, BodyShapes, StillPoint } from "../../camera/stillBody";
import { sizes } from "../../look/colours";
import { BACK_TOP, pictureTopHeight } from "../../look/sizing";
import type { Wave } from "./formReport";

// Where the form report's drawings lie (ROADMAP 65i-c; Kd's drawing docs/design/phone/pages/form-report.webp): each set's reps as
// waves, the tags on the exercise's picture, and the line of the last workouts. Pure, so tested on every exercise's own picture.

const n1 = (v: number): string => String(Math.round(v * 10) / 10);

// ── The waves ──────────────────────────────────────────────────────────────────────────

/** A strip's height in points, where its dashed line (the set's best) and its floor lie, as drawn. */
export const STRIP = { height: 46, best: 7, floor: 42 } as const;
/** At most this many reps on one strip, about as many as stay apart on a small phone; a longer set takes a second. */
export const STRIP_REPS = 20;
/** No wave is drawn wider than this, however few the reps. */
const WIDEST = 64;
/** Between two reps the strip shows a short gap, whatever the pause was: a phone paused for a minute is not a flat line. In ms of the
 *  set's own time. */
const GAP = { least: 150, most: 500, ends: 200 } as const;
/** How wide the mark of a rep nobody measured is, as a share of the set's middle rep, or this many ms with none measured. */
const UNSEEN = { share: 0.5, ms: 1000 } as const;

export interface DrawnRep {
  /** The rep's number in the set, from 1. */
  readonly rep: number;
  readonly score: number;
  /** The wave's line; or null for one the camera did not see in full, marked from `from` to `to` on the floor. */
  readonly path: string | null;
  readonly from: number;
  readonly to: number;
}

const measured = (w: Wave): w is Wave & { depth: number; outMs: number } => w.depth !== null && w.outMs !== null;
const middle = (values: readonly number[]): number | null => {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? null;
};

/** A set's reps as strips `width` wide: each wave as tall as the rep went against the set's best and as wide as it took, coming down
 *  only as far as the rep came back; one still out as the set ended stops at its top. */
export function stripsOf(waves: readonly Wave[], width: number): DrawnRep[][] {
  if (waves.length === 0 || !(width > 0)) return [];
  const usual = middle(waves.flatMap((w) => (w.outMs !== null && w.backMs !== null ? [w.outMs + w.backMs] : [])));
  const long = (w: Wave): number => (measured(w) ? Math.max(1, w.outMs + (w.backMs ?? 0)) : usual === null ? UNSEEN.ms : usual * UNSEEN.share);
  const count = Math.ceil(waves.length / STRIP_REPS);
  const each = Math.ceil(waves.length / count);
  const rows = Array.from({ length: count }, (_, k) => {
    let t: number = GAP.ends;
    const reps = waves.slice(k * each, (k + 1) * each).map((w, i, own) => {
      const start = t;
      const after = own[i + 1];
      const pause = after === undefined ? GAP.ends : measured(w) ? after.at - w.at - long(w) : GAP.most;
      t += long(w) + (after === undefined ? GAP.ends : Math.max(GAP.least, Math.min(GAP.most, pause)));
      return { w, rep: k * each + i + 1, start };
    });
    return { reps, ms: t };
  });
  // One scale for all of the set's strips.
  const scale = Math.min(width / Math.max(...rows.map((r) => r.ms)), WIDEST / Math.max(...waves.map(long)));
  const y = (share: number): number => STRIP.floor - (STRIP.floor - STRIP.best) * (Math.max(0, Math.min(100, share)) / 100);
  return rows.map(({ reps }) => {
    let from: number = STRIP.floor;
    return reps.map(({ w, rep, start }): DrawnRep => {
      const [x0, x2] = [start * scale, (start + long(w)) * scale];
      if (!measured(w)) {
        from = STRIP.floor;
        return { rep, score: w.score, path: null, from: x0, to: x2 };
      }
      const x1 = (start + w.outMs) * scale;
      const peak = y(w.depth);
      // A little under the set's best way back is every good rep's; only a rep that stopped short of it is drawn stopping short.
      const foot = w.back === null || w.back >= 95 ? STRIP.floor : y(100 - w.back);
      const curve = (xa: number, ya: number, xb: number, yb: number): string => `C${n1((xa + xb) / 2)} ${n1(ya)} ${n1((xa + xb) / 2)} ${n1(yb)} ${n1(xb)} ${n1(yb)}`;
      const path = `M${n1(x0)} ${n1(from)}${curve(x0, from, x1, peak)}${w.backMs === null ? "" : curve(x1, peak, x2, foot)}`;
      from = w.backMs === null ? STRIP.floor : foot;
      return { rep, score: w.score, path, from: x0, to: x2 };
    });
  });
}

// ── The tags on the picture ────────────────────────────────────────────────────────────

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface TagToPlace {
  readonly key: string;
  readonly width: number;
  /** Where on the picture it may point, in the band's own points. */
  readonly at: readonly At[];
}

export interface PlacedTag {
  readonly key: string;
  readonly left: number;
  readonly top: number;
  /** Its line, from the body to the tag's nearer side. */
  readonly from: At;
  readonly to: At;
}

/** A tag's words: their size, the room round them and the dot before them, as drawn. */
export const TAG = { size: 12, line: 16, letter: 0.6, sides: 9, dot: 7, dotGap: 6, down: 4 } as const;
export const tagWidth = (label: string, textScale: number): number => Math.ceil(label.length * TAG.size * TAG.letter * textScale + TAG.sides * 2 + TAG.dot + TAG.dotGap + 2);
export const tagHeight = (textScale: number): number => Math.ceil(TAG.line * textScale + TAG.down * 2 + 2);

/** Where the tags are tried, a grid this fine. */
const STEP = { across: 10, down: 8 } as const;
/** The room between two tags, and between a tag and the body's lines. */
const CLEAR = 6;
/** How far a tag stands from what it points at: nearer and its line is lost. */
const REACH = 26;

const crosses = (a: At, b: At, c: At, d: At): boolean => {
  const side = (p: At, q: At, r: At): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
};
const inside = (p: At, b: Box): boolean => p[0] > b.left && p[0] < b.right && p[1] > b.top && p[1] < b.bottom;
const over = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const wider = (b: Box, by: number): Box => ({ left: b.left - by, top: b.top - by, right: b.right + by, bottom: b.bottom + by });
function lineOver(from: At, to: At, b: Box): boolean {
  if (inside(from, b) || inside(to, b)) return true;
  const corners: readonly At[] = [[b.left, b.top], [b.right, b.top], [b.right, b.bottom], [b.left, b.bottom]];
  return corners.some((c, i) => crosses(from, to, c, corners[(i + 1) % 4] ?? c));
}

/** The picture's band at the top of the report, as drawn on Kd's phone, never more of the screen than any page's picture: its height,
 *  (on a folding phone's narrow cover, tall enough that the tags stand clear of the body), how far up it the page's words reach, where the tags may stand, and the Back button they keep off. `clock`: the phone's own
 *  strip. */
export const REPORT_BAND = { tall: 0.71, least: 250, words: 36, side: 12 } as const;
export function reportBand(width: number, screenHeight: number, clock: number): { height: number; clearTop: number; clearFoot: number; room: Box; back: Box } {
  const height = Math.max(pictureTopHeight(width, screenHeight, REPORT_BAND.tall), REPORT_BAND.least);
  const top = clock + 8;
  return {
    height,
    clearTop: top,
    clearFoot: REPORT_BAND.words + 8,
    room: { left: REPORT_BAND.side, top, right: width - REPORT_BAND.side, bottom: height - REPORT_BAND.words },
    back: { left: sizes.edge - 4, top: clock + BACK_TOP - 4, right: sizes.edge + sizes.press + 4, bottom: clock + BACK_TOP + sizes.press + 4 },
  };
}

/** Where a tag this wide is tried across the room: from its left, and against its right. */
function lefts(room: Box, width: number): number[] {
  const most = room.right - width;
  const at: number[] = [];
  for (let left = room.left; left < most; left += STEP.across) at.push(left);
  if (most >= room.left) at.push(most);
  return at;
}

/** The head, which no line is drawn on: round the nose, `HEAD` of the picture's own height each way; null where it is not seen. A head is
 *  about an eighth of a standing body, and a body fills most of its picture. `drawn`: how tall the picture is drawn. */
const HEAD = 0.075;
export function headOf(points: readonly StillPoint[], place: (p: At) => At, drawn: number): Box | null {
  const nose = points[BODY_RULES.nose] ?? null;
  if (nose === null) return null;
  const [x, y] = place(nose);
  return wider({ left: x, top: y, right: x, bottom: y }, HEAD * drawn);
}

/** Where each tag stands: inside `room`, clear of `keepOff` (the Back button) and of each other, off the body's own lines and its
 *  head wherever there is room, near what it points at, no line crossing another. Tried every way round, the best of all kept. A tag
 *  with nothing to point at, or no room left, is left out. */
export function placeTags(tags: readonly TagToPlace[], height: number, room: Box, keepOff: readonly Box[], body: Pick<BodyShapes, "lines" | "joints"> & { readonly head: Box | null }): PlacedTag[] {
  interface Place { readonly tag: PlacedTag; readonly box: Box; readonly cost: number }
  const choices = tags.map((tag): Place[] => {
    const places: Place[] = [];
    if (tag.at.length === 0) return places;
    for (let top = room.top; top + height <= room.bottom; top += STEP.down) {
      for (const left of lefts(room, tag.width)) {
        const box: Box = { left, top, right: left + tag.width, bottom: top + height };
        if (keepOff.some((k) => over(box, k))) continue;
        let best: { from: At; to: At; far: number } | null = null;
        for (const from of tag.at) {
          const to: At = [from[0] <= (box.left + box.right) / 2 ? box.left : box.right, top + height / 2];
          const far = Math.hypot(to[0] - from[0], to[1] - from[1]) + Math.abs(to[1] - from[1]) * 0.5;
          if (best === null || far < best.far) best = { from, to, far };
        }
        if (best === null) continue;
        const near = wider(box, CLEAR);
        const hides =
          body.lines.filter(([x1, y1, x2, y2]) => lineOver([x1, y1], [x2, y2], near)).length * 220 +
          (body.joints.some((j) => inside(j, near)) ? 700 : 0) +
          (body.head !== null && over(box, body.head) ? 500 : 0);
        const cramped = best.far < REACH || inside(best.from, near) ? 260 : 0;
        places.push({ tag: { key: tag.key, left, top, from: best.from, to: best.to }, box, cost: best.far + hides + cramped });
      }
    }
    return places.sort((a, b) => a.cost - b.cost);
  });
  const orders = tags.length <= 1 ? [tags.map((_, i) => i)] : permutations(tags.map((_, i) => i));
  let kept: { tags: (PlacedTag | null)[]; cost: number } | null = null;
  for (const order of orders) {
    const placed: (Place | null)[] = tags.map(() => null);
    let cost = 0;
    for (const i of order) {
      const others = placed.flatMap((p) => (p === null ? [] : [p]));
      let best: { place: Place; cost: number } | null = null;
      for (const place of choices[i] ?? []) {
        // Cheapest first, so nothing after this one can be better.
        if (best !== null && place.cost >= best.cost) break;
        if (others.some((o) => over(wider(place.box, CLEAR), o.box))) continue;
        const tangled = others.filter((o) => crosses(place.tag.from, place.tag.to, o.tag.from, o.tag.to) || lineOver(place.tag.from, place.tag.to, o.box) || lineOver(o.tag.from, o.tag.to, place.box)).length * 300;
        if (best === null || place.cost + tangled < best.cost) best = { place, cost: place.cost + tangled };
      }
      placed[i] = best?.place ?? null;
      cost += best?.cost ?? (choices[i]?.length === 0 ? 0 : 5000);
    }
    if (kept === null || cost < kept.cost) kept = { tags: placed.map((p) => p?.tag ?? null), cost };
  }
  return (kept?.tags ?? []).flatMap((t) => (t === null ? [] : [t]));
}

function permutations(items: readonly number[]): number[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((x, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [x, ...rest]));
}

// ── The last workouts ──────────────────────────────────────────────────────────────────

/** The line's height in points; `roof` leaves room for the scores over it. */
export const PAST = { height: 78, roof: 28, foot: 68, side: 22 } as const;
/** The scores the line's height spans, at the least: a change of 2 never looks like a fall off a cliff. */
const SPAN = 25;

export interface PastPoint {
  readonly x: number;
  readonly y: number;
  /** Its day is written under it: as many as have room, always this workout's (or the latest's, where this one is not among them). */
  readonly dayShown: boolean;
}

/** Where each score lies on a line `width` wide; `dayWide`: how wide a day's words are ("20 Dec"). */
export function pastPoints(scores: readonly { readonly score: number; readonly here: boolean }[], width: number, dayWide: number): PastPoint[] {
  if (scores.length === 0) return [];
  const values = scores.map((s) => s.score);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const span = Math.max(SPAN, high - low);
  const bottom = Math.min(100 - span, Math.max(0, (low + high) / 2 - span / 2));
  const side = Math.max(PAST.side, dayWide / 2);
  const step = scores.length > 1 ? (width - side * 2) / (scores.length - 1) : 0;
  const every = step <= 0 ? 1 : Math.max(1, Math.ceil((dayWide + 4) / step));
  const here = scores.findIndex((s) => s.here);
  const last = here < 0 ? scores.length - 1 : here;
  return scores.map((s, i) => ({
    x: scores.length > 1 ? side + i * step : width / 2,
    y: PAST.foot - ((s.score - bottom) / span) * (PAST.foot - PAST.roof),
    dayShown: Math.abs(i - last) % every === 0,
  }));
}

// ── The counts ─────────────────────────────────────────────────────────────────────────

/** How many counts stand side by side on the wall timer: all of them, as drawn, where the longest word ("TECHNIQUE") fits its share;
 *  else two a row (a small phone at the phone's largest text), never a word cut in two. `inside`: the room between the timer's sides. */
export function countsAcross(counts: number, inside: number, textScale: number): number {
  const word = "TECHNIQUE".length * (11 * 0.7 * textScale + 1.1) + 4;
  return counts <= 2 || inside / counts >= word ? counts : 2;
}
