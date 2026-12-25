// The camera question's picture (ROADMAP Stage 5 53m-i; Kd's drawing docs/design/phone/pages/camera-question.webp): one frame
// of the exercise's own clip, with the body's points the phone's own model read in it (made on the laptop, sent with the
// Library). The phone draws the camera's lines, rings and corners over it by the camera's own rules (`BODY_RULES`,
// `BODY_SIZES`), as modules/pose-camera's BodyOverlay draws the live camera, so the two look one; and sets the picture in its
// band so the body is seen whole above the question's words. Pure.
import type { BodyRules } from "./skeleton";

/** A point as the Library sends it: x and y as shares of the picture, or none where the camera would not draw it. */
export type StillPoint = readonly [number, number] | null;
export type At = readonly [number, number];

/** The corners' box round the body and its head. */
export interface BodyBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface BodyShapes {
  /** Each line drawn, from one end to the other. */
  readonly lines: readonly (readonly [number, number, number, number])[];
  /** Each ringed joint. */
  readonly joints: readonly At[];
  /** The corners' box, once four joints are seen; none before. */
  readonly box: BodyBox | null;
}

/** The body's lines, rings and corners' box, each point placed by `place`, by the camera's own rules: a line where both its
 *  ends are seen, a ring on each joint seen, and the corners once four joints are, `room` of the body's height out from its
 *  joints and its head, twice that above it (BodyOverlay's own). */
export function bodyShapes(points: readonly StillPoint[], rules: BodyRules, place: (p: At) => At): BodyShapes {
  const at = (k: number | undefined): At | null => {
    const p = k === undefined ? undefined : points[k];
    return p === null || p === undefined ? null : place(p);
  };
  const lines: (readonly [number, number, number, number])[] = [];
  for (let i = 0; i + 1 < rules.lines.length; i += 2) {
    const a = at(rules.lines[i]);
    const b = at(rules.lines[i + 1]);
    if (a !== null && b !== null) lines.push([a[0], a[1], b[0], b[1]]);
  }
  const joints = rules.joints.flatMap((k) => {
    const p = at(k);
    return p === null ? [] : [p];
  });
  if (joints.length < 4) return { lines, joints, box: null };
  const xs = joints.map((p) => p[0]);
  const ys = joints.map((p) => p[1]);
  const nose = at(rules.nose);
  if (nose !== null) ys.push(nose[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const room = (maxY - minY) * rules.room;
  return { lines, joints, box: { left: minX - room, top: minY - room * 2, right: maxX + room, bottom: maxY + room } };
}

/** The four corners of a box as one drawing's path, each arm `arm` long but never past a quarter of the box's width or height
 *  (somebody lying down has a low box), turning round over `turn`, never past half its arm: BodyOverlay's own. */
export function cornersPath(box: BodyBox, arm: number, turn: number): string {
  const a = Math.min(arm, (box.right - box.left) / 4, (box.bottom - box.top) / 4);
  const c = Math.min(turn, a / 2);
  const { left: l, top: t, right: r, bottom: b } = box;
  const n = (v: number) => String(Math.round(v * 10) / 10);
  return [
    `M${n(l)} ${n(t + a)}L${n(l)} ${n(t + c)}Q${n(l)} ${n(t)} ${n(l + c)} ${n(t)}L${n(l + a)} ${n(t)}`,
    `M${n(r - a)} ${n(t)}L${n(r - c)} ${n(t)}Q${n(r)} ${n(t)} ${n(r)} ${n(t + c)}L${n(r)} ${n(t + a)}`,
    `M${n(r)} ${n(b - a)}L${n(r)} ${n(b - c)}Q${n(r)} ${n(b)} ${n(r - c)} ${n(b)}L${n(r - a)} ${n(b)}`,
    `M${n(l + a)} ${n(b)}L${n(l + c)} ${n(b)}Q${n(l)} ${n(b)} ${n(l)} ${n(b - c)}L${n(l)} ${n(b - a)}`,
  ].join("");
}

/** The most the picture is made larger than it must be to fill its band: past it, a 720-wide frame is soft on a phone. */
export const STILL_ZOOM_MOST = 1.3;
/** The least share of the band's height the picture is made, for a body too tall for its room at the band's height (a calf
 *  raise standing at full height at the largest text on a small phone): smaller than this and it is a thumbnail. */
export const STILL_SHRINK_LEAST = 0.7;
/** How far a head out beyond the corners' box at a side reaches past its nose, as a share of that box's width (65d): Kd's
 *  45-degree hip extension, its body lying across the picture, 89 of 632 pixels from his nose to the end of his hair. */
export const HEAD_PAST_NOSE = 0.15;

/** Where the picture sits in its band: `scale` (screen points a picture pixel), and its top-left corner in the band. */
export interface StillPlace {
  readonly scale: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Where the question's picture sits in its band (`width` × `height`), the body whole in the room between `clearTop` (under the
 *  phone's clock) and `clearFoot` (where the band darkens into the words), as large as that room lets it be:
 *  - as large as the body fits the room, never past `STILL_ZOOM_MOST` of filling the band, nor under `STILL_SHRINK_LEAST` of
 *    its height;
 *  - the body in the middle of the room, across and down;
 *  - wherever the picture is as wide or as tall as the band, no edge of it comes inside the band on that side (as Kd's drawing:
 *    a squat runs edge to edge from the top of the phone), but that a body whose head is near its picture's own top may bring
 *    the picture down to the room's top, and one whose feet are near its foot (the Romanian deadlift's) may lift its foot into
 *    the band's darkened foot, where it melts;
 *  - where it is narrower or shorter (an opened folding phone, a body standing at full height), its edges melt into the page
 *    (`QuestionPicture`): never the body cut to fill the band.
 *  - a head out beyond the corners at a side (`noseAcross`, 65d) is kept on the phone too: the picture is made smaller, past
 *    `STILL_SHRINK_LEAST` if it must, and moved across, only where the head would be cut off.
 *  `body` is the corners' box in the picture's own pixels; with none, the picture fills the band, centred across, a tall one from its
 *  top (its head is near it) and a wide one centred down too (65e: the flat bench presses' lifter is at the picture's middle and
 *  below, and would sink into the darkened foot of an opened folding phone's short band). */
export function stillPlace(
  band: { width: number; height: number; clearTop: number; clearFoot: number },
  picture: { width: number; height: number },
  body: BodyBox | null,
  noseAcross: number | null = null,
): StillPlace {
  const past = body === null ? 0 : (body.right - body.left) * HEAD_PAST_NOSE;
  const from = body === null ? 0 : noseAcross !== null && noseAcross < body.left ? noseAcross - past : body.left;
  const to = body === null ? picture.width : noseAcross !== null && noseAcross > body.right ? noseAcross + past : body.right;
  const byHeight = band.height / picture.height;
  const cover = Math.max(byHeight, band.width / picture.width);
  const roomHigh = Math.max(1, band.height - band.clearTop - band.clearFoot);
  const fitsAcross = band.width / Math.max(1, to - from);
  const fits = body === null ? cover : Math.min(fitsAcross, roomHigh / Math.max(1, body.bottom - body.top));
  const least = body === null ? byHeight * STILL_SHRINK_LEAST : Math.min(byHeight * STILL_SHRINK_LEAST, fitsAcross);
  const scale = Math.max(least, Math.min(fits, cover * STILL_ZOOM_MOST));
  const width = picture.width * scale;
  const height = picture.height * scale;
  // Across: the body in the middle; where the picture is wider than the band, held so no edge comes inside it.
  const middle = body === null ? picture.width / 2 : (body.left + body.right) / 2;
  const inMiddle = band.width / 2 - middle * scale;
  const across = body === null ? inMiddle : Math.min(band.width - to * scale, Math.max(-from * scale, inMiddle));
  const left = width >= band.width ? Math.min(0, Math.max(band.width - width, across)) : (band.width - width) / 2;
  // Down: the body in the middle of its room (at the least size, a body still taller starts at the room's top); its top no lower
  // than the room's top, and where the picture is as tall as the band, its foot no higher than the band's darkened foot.
  const down =
    body === null ? (picture.width > picture.height ? (band.height - height) / 2 : 0) : (body.bottom - body.top) * scale <= roomHigh ? band.clearTop + roomHigh / 2 - ((body.top + body.bottom) / 2) * scale : band.clearTop - body.top * scale;
  const top = height >= band.height ? Math.max(band.height - band.clearFoot - height, Math.min(down, band.clearTop)) : Math.min(down, band.clearTop);
  return { scale, left, top, width, height };
}
