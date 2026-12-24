// LIQUID'S FLOWING COLOUR (ROADMAP Stage 2 item 29, Q13-b; spec Part 3 §16.11): a field of dots, each as big as the flow is there,
// that gathers into a figure under a sun. The demo worked the flow out for every point of the screen; here it is worked out once a
// dot, some five thousand of them, by the phone's own graphics. The page arrives with the same dots as a still picture, made by the
// very sums below (`tools/website-art-shapes.mjs`), and keeps it where this cannot run.
import { gridAt, runDots } from './websiteGraphics';

/** How each grid of dots stands in its box: its columns and rows, the row its things stand on (`foot`), where its middle is across
 *  the box and its foot down it, and how big a dot's place may be, as shares of the box's width and height. The styles say the same
 *  (`websiteLiquid.css`), for the still picture. */
export const GRIDS = {
  wide: { w: 70, h: 50, foot: 43, across: 0.68, down: 0.86, byWidth: 0.0103, byHeight: 0.02 },
  phone: { w: 39, h: 40, foot: 36, across: 0.5, down: 0.9, byWidth: 1 / 39, byHeight: 1 / 40 },
  row: { w: 120, h: 30, foot: 26, across: 0.5, down: 0.86, byWidth: 1 / 120, byHeight: 1 / 30 },
  rowphone: { w: 42, h: 24, foot: 21, across: 0.5, down: 0.86, byWidth: 1 / 42, byHeight: 1 / 24 },
  close: { w: 70, h: 50, foot: 43, across: 0.5, down: 0.88, byWidth: 1 / 70, byHeight: 1 / 50 },
};

/** Every dot of a box `W` by `H`, the grid's own and those that go on from it to the box's sides: `x, y, shape, near, sun` each. */
export function dotsOf(grid, points, W, H) {
  const { cell, left, top } = gridAt(grid, W, H);
  const from = { i: -Math.ceil(left / cell), j: -Math.ceil(top / cell) };
  const to = { i: Math.ceil((W - left) / cell), j: Math.ceil((H - top) / cell) };
  const out = [];
  for (let j = from.j; j < to.j; j += 1) {
    for (let i = from.i; i < to.i; i += 1) {
      const own = i >= 0 && i < grid.w && j >= 0 && j < grid.h;
      const p = (j * grid.w + i) * 4;
      out.push(left + (i + 0.5) * cell, top + (j + 0.5) * cell, own ? points[p] / 255 : 0, own ? points[p + 1] / 255 : 0, own ? points[p + 2] / 255 : 0);
    }
  }
  return new Float32Array(out);
}

const DOT = `
precision highp float;
attribute vec2 at;
attribute vec3 dots;
uniform vec2 size;
uniform vec2 foot;
uniform vec2 mouse;
uniform float cell;
uniform float tall;
uniform float t;
uniform float on;
uniform vec3 deep;
uniform vec3 tint;
varying vec3 colour;
varying float radius;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float cloud(vec2 p) { return .6 * noise(p) + .28 * noise(p * 1.9 + vec2(3.1, 1.7)) + .12 * noise(p * 3.7 + vec2(7.3, 2.2)); }
void main() {
  vec2 p = vec2(at.x - foot.x, foot.y - at.y) / (cell * tall) * .9 + vec2(on * .22, -on * .55);
  vec2 q = vec2(cloud(p + t * .07), cloud(p + vec2(5.2, 1.3) - t * .06));
  float f = cloud(p + 1.8 * q + vec2(t * .04, 0.));
  float s = min(1., dots.x * 1.6);
  float beside = smoothstep(0., .35, dots.y);
  float touch = 1. - smoothstep(0., .22, length((at - mouse) / size));
  float behind = dots.z * (1. - s) * (1. - beside * .7);
  float flow = max(smoothstep(.32, .74, f) * (1. - behind * .35) * .45, behind * (.62 + .38 * f));
  radius = cell * .5 * clamp(.1 + .62 * flow * (1. - beside * .62) * (1. - s) + s * (.76 + .28 * q.x) + .25 * touch, 0., .98);
  colour = mix(deep * .55, deep, flow);
  colour = mix(colour, mix(tint, vec3(1.), .75 * s), max(s, touch * .6));
  gl_Position = vec4(at.x / size.x * 2. - 1., 1. - at.y / size.y * 2., 0., 1.);
  gl_PointSize = cell;
}`;
const POINT = `
precision highp float;
uniform float cell;
varying vec3 colour;
varying float radius;
void main() {
  float in_ = 1. - smoothstep(radius - 1.3, radius, length(gl_PointCoord - .5) * cell);
  gl_FragColor = vec4(colour * in_, in_);
}`;

/** Seconds into its flow the picture stands still at: the page's code goes on from there. */
export const STILL_AT = 20;
const OFF = [-9999, -9999];

/** Draws the flow on `canvas` (`runDots`). Returns `set`, how far the visitor has scrolled, `point`, where the mouse is, and `stop`; null where
 *  there are no graphics. */
export function startFlow(box, canvas, pick) {
  let scrolled = 0;
  let mouse = OFF;
  const going = runDots(box, canvas, pick, {
    vertex: DOT,
    fragment: POINT,
    numbers: ['size', 'foot', 'mouse', 'cell', 'tall', 't', 'on', 'deep', 'tint'],
    parts: [
      ['at', 2],
      ['dots', 3],
    ],
    grids: GRIDS,
    lay({ grid, points, W, H, tell, colour }) {
      const { cell, left, top } = gridAt(grid, W, H);
      tell.size(W, H);
      tell.foot(left, top + grid.h * cell);
      tell.cell(cell);
      tell.tall(grid.h);
      tell.deep(...colour('--pg-deep'));
      tell.tint(...colour('--pg-fill'));
      return dotsOf(grid, points, W, H);
    },
    frame({ tell, since, scale }) {
      tell.t(STILL_AT + since);
      tell.on(scrolled);
      tell.mouse(mouse[0] * scale, mouse[1] * scale);
    },
  });
  if (going === null) return null;
  return {
    set(to) {
      scrolled = to;
      going.wake();
    },
    point(to) {
      mouse = to ?? OFF;
      going.wake();
    },
    stop: going.stop,
  };
}
