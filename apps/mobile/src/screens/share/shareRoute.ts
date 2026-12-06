// A run's route on its share card (ROADMAP Stage 5 39a; Kd's ninth drawing, `rulings/2026-12-06-39-share-plan.md`): a
// white line in the card's bottom-left corner, drawn whole, whatever its size or shape, fitted to its OWN shape in a box
// no bigger than ROUTE_BOX, with room for the line's dark edge all round, so no part is ever cut. Nothing is trimmed
// from its ends (Kd, 2026-12-06: *"as no map is shown it is just line no cuting is needed"*). Pure.
import { ROUTE_LEAST_SPAN_M } from "../running/routeShape";

/** The most room a route has on a card, in the drawing's points (a card is 360 by 640). */
export const ROUTE_BOX = { w: 124, h: 121 } as const;
/** The line's dark edge and the white line on it, as drawn. */
export const ROUTE_EDGE_WIDTH = 10.5;
export const ROUTE_LINE_WIDTH = 5.5;
/** Room inside the box for half the edge's width and a little more, so a turn at the box's side is never cut. */
export const ROUTE_PAD = ROUTE_EDGE_WIDTH / 2 + 0.75;
/** Two points closer than this on the card are the same dot of the picture: one is enough. */
const SAME_DOT = 0.6;

export interface CardRoute {
  /** The line, in the box's own points: "M x y L x y …", a pause a gap, as on the run's page. */
  d: string;
  /** The box the route sits in, fitted to its shape: never over ROUTE_BOX. */
  w: number;
  h: number;
}

/** The route laid flat and fitted to its corner: north up, true to its shape, as big as the box allows, never blown up
 *  past ROUTE_LEAST_SPAN_M across (a walk round a room stays small). null with fewer than two points. */
export function cardRoute(track: readonly (readonly [number, number])[], starts: readonly number[]): CardRoute | null {
  const first = track[0];
  if (first === undefined || track.length < 2) return null;
  const cos = Math.cos((first[0] * Math.PI) / 180);
  const xs: number[] = [];
  const ys: number[] = [];
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lat, lng] of track) {
    // Metres east and north of the first point; y grows southward, as a picture's does.
    const x = (lng - first[1]) * 111_320 * cos;
    const y = -(lat - first[0]) * 111_132;
    xs.push(x);
    ys.push(y);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanX = Math.max(maxX - minX, 1e-9);
  const spanY = Math.max(maxY - minY, 1e-9);
  const inner = Math.min(ROUTE_BOX.w, ROUTE_BOX.h) - 2 * ROUTE_PAD;
  const scale = Math.min((ROUTE_BOX.w - 2 * ROUTE_PAD) / spanX, (ROUTE_BOX.h - 2 * ROUTE_PAD) / spanY, inner / ROUTE_LEAST_SPAN_M);
  const w = Math.min(ROUTE_BOX.w, (maxX - minX) * scale + 2 * ROUTE_PAD);
  const h = Math.min(ROUTE_BOX.h, (maxY - minY) * scale + 2 * ROUTE_PAD);
  const begins = new Set(starts);
  const parts: string[] = [];
  let last: [number, number] | null = null;
  for (let i = 0; i < xs.length; i++) {
    const x = ((xs[i] ?? 0) - minX) * scale + ROUTE_PAD;
    const y = ((ys[i] ?? 0) - minY) * scale + ROUTE_PAD;
    const starting = i === 0 || begins.has(i);
    const ending = i === xs.length - 1 || begins.has(i + 1);
    // Every stretch keeps its own first and last point, so a gap is never closed and an end never moves.
    if (!starting && !ending && last !== null && Math.hypot(x - last[0], y - last[1]) < SAME_DOT) continue;
    parts.push(`${starting ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`);
    last = [x, y];
  }
  return { d: parts.join(" "), w, h };
}
