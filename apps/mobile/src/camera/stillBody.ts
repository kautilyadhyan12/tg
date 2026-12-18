// The camera question's picture (ROADMAP Stage 5 53m-i; Kd's drawing docs/design/phone/pages/camera-question.webp): one frame
// of the exercise's own clip, with the body's points the phone's own model read in it (made on the laptop, sent with the
// Library). The phone draws the camera's lines, rings and gold corners over it by the camera's own rules (`BODY_RULES`,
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

/** The four gold corners of a box as one drawing's path, each arm `arm` long but never past a quarter of the box's width. */
export function cornersPath(box: BodyBox, arm: number): string {
  const a = Math.min(arm, (box.right - box.left) / 4);
  const { left: l, top: t, right: r, bottom: b } = box;
  const n = (v: number) => String(Math.round(v * 10) / 10);
  return [
    `M${n(l)} ${n(t + a)}L${n(l)} ${n(t)}L${n(l + a)} ${n(t)}`,
    `M${n(r - a)} ${n(t)}L${n(r)} ${n(t)}L${n(r)} ${n(t + a)}`,
    `M${n(r)} ${n(b - a)}L${n(r)} ${n(b)}L${n(r - a)} ${n(b)}`,
    `M${n(l + a)} ${n(b)}L${n(l)} ${n(b)}L${n(l)} ${n(b - a)}`,
  ].join("");
}

/** The most the picture is made larger than it must be to fill its band: past it, a 720-wide frame is soft on a phone. */
export const STILL_ZOOM_MOST = 1.3;

/** Where the picture sits in its band: `scale` (screen points a picture pixel), and its top-left corner in the band. */
export interface StillPlace {
  readonly scale: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Where the question's picture sits in its band (`width` × `height`), the body whole in the room between `clearTop` (the
 *  phone's clock) and `clearFoot` (where the band darkens into the words), as large as that room lets it be:
 *  - the picture always fills the band's height, so no edge of it shows above or below the body;
 *  - it fills the band's width too where the body still fits (a phone held upright, as Kd's drawing), else it is narrower
 *    and its sides melt into the page (an opened folding phone, a tall standing body), never cutting the body to fill it;
 *  - never past `STILL_ZOOM_MOST` of filling the band, and the body set in the middle of the room, held so that no edge of the
 *    picture comes inside the band where it fills it.
 *  `body` is the corners' box in the picture's own pixels; with none, the picture fills the band from its top, centred. */
export function stillPlace(band: { width: number; height: number; clearTop: number; clearFoot: number }, picture: { width: number; height: number }, body: BodyBox | null): StillPlace {
  const byHeight = band.height / picture.height;
  const cover = Math.max(byHeight, band.width / picture.width);
  let scale = cover;
  if (body !== null) {
    const roomHigh = Math.max(1, band.height - band.clearTop - band.clearFoot);
    const fits = Math.min(band.width / Math.max(1, body.right - body.left), roomHigh / Math.max(1, body.bottom - body.top));
    scale = Math.max(byHeight, Math.min(fits, cover * STILL_ZOOM_MOST));
  }
  const width = picture.width * scale;
  const height = picture.height * scale;
  // Across: the body in the middle; where the picture is wider than the band, held so no edge comes inside it.
  const middle = body === null ? picture.width / 2 : (body.left + body.right) / 2;
  let left = band.width / 2 - middle * scale;
  left = width >= band.width ? Math.min(0, Math.max(band.width - width, left)) : (band.width - width) / 2;
  // Down: the body in the middle of its room; held so no edge comes inside the band.
  const roomMiddle = band.clearTop + (band.height - band.clearTop - band.clearFoot) / 2;
  const top = body === null ? 0 : Math.min(0, Math.max(band.height - height, roomMiddle - ((body.top + body.bottom) / 2) * scale));
  return { scale, left, top, width, height };
}
