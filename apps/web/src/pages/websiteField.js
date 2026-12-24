// HOW DOTS' DOTS MOVE (ROADMAP Stage 2 item 29, Q13-c; spec Part 3 §16.11). A figure made of dots stands in front of a sun of dots; as
// the visitor scrolls its dots fly apart, and come back together when they stop. The demo worked out every dot by itself, some six
// thousand at each frame, and kept a computer busy all the time; here the phone's graphics do, told a handful of numbers. Where each
// dot stands is `websiteDotGrids.js`, which the still picture is made of too.
import { FIELDS, REST, coverOf, fieldDots, figureDots, floorDots, shadeOf, sunOf } from './websiteDotGrids';
import { gridAt, runDots } from './websiteGraphics';
import { ease } from './websiteMotion';

const FIGURE = 0;
const SUN = 1;
const FIELD = 2;

/** Every dot of a box `W` by `H`, eight numbers each: where it is and how big, in dots, and how much it is seen; what it is, whether the
 *  figure stands in front of it, and, of the figure's, which way it flies and how far. The figure is last: it is in front. */
export function dotsOfField(name, points, low, W, H) {
  const grid = FIELDS[name];
  const light = (p) => points[p * 4] / 255;
  const { cell, left, top } = gridAt(grid, W, H);
  const around = { left: -left / cell, right: (W - left) / cell, top: -top / cell, bottom: (H - top) / cell };
  const { sun, field } = fieldDots(grid, sunOf(name, low), around, coverOf(grid, light));
  const out = [];
  for (const [x, y] of field) out.push(x, y, REST.size * grid.gap, REST.field, FIELD, 0, 0, 0);
  for (const [x, y, r, hidden] of sun) out.push(x, y, r, REST.sun, SUN, hidden, 0, 0);
  for (const [x, y, r] of floorDots(grid)) out.push(x, y, r, REST.sun, SUN, 0, 0, 0);
  figureDots(grid, light).forEach(([x, y, r, l], i) => {
    // The same way every time, and no two beside each other alike.
    out.push(x, y, r, shadeOf(l), FIGURE, 0, ((i * 7919) % 6283) / 1000, 0.4 + ((i * 31) % 60) / 100);
  });
  return new Float32Array(out);
}

const DOT = `
precision highp float;
attribute vec4 at;
attribute vec4 own;
uniform vec2 size;
uniform vec2 corner;
uniform vec2 middle;
uniform vec2 mouse;
uniform float cell;
uniform float gap;
uniform float tall;
uniform float t;
uniform float on;
uniform float grown;
uniform float burst;
uniform float fly;
uniform float spread;
uniform float push;
uniform float reach;
uniform vec3 deep;
uniform vec3 tint;
varying vec3 colour;
varying float radius;
varying float shade;
varying float wide;
void main() {
  vec2 p = corner + at.xy * cell;
  float r = at.z;
  shade = at.w;
  if (own.x < .5) {
    p += burst * ((p - middle) * spread + vec2(cos(own.z), sin(own.z)) * tall * fly * own.w);
    vec2 away = p - mouse;
    float far = max(1., length(away));
    p += away / far * push * (1. - smoothstep(0., reach, far)) * reach * .42;
    colour = tint;
  } else {
    float wave = .5 + .5 * sin(at.x * .045 + at.y * .03 - t * .9 - on) * cos(at.y * .055 - t * .5 + on * .6);
    vec2 off = p - mouse;
    float near = push * (1. - smoothstep(0., reach, length(off)));
    p += off / max(1., length(off)) * near * reach * .3;
    if (own.x < 1.5) r = (r * (1. + grown * .2 * (wave - .5)) + gap * .16 * near) * (1. - own.y * (1. - max(smoothstep(.03, .4, burst), smoothstep(.25, .8, near))));
    else r += gap * (.143 * wave * wave * grown + .16 * near);
    colour = deep;
  }
  radius = r * cell;
  wide = 2. * radius + 2.;
  gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.);
  gl_PointSize = wide;
}`;
const POINT = `
precision highp float;
varying vec3 colour;
varying float radius;
varying float shade;
varying float wide;
void main() {
  float in_ = clamp(radius + .5 - length(gl_PointCoord - .5) * wide, 0., 1.) * shade;
  gl_FragColor = vec4(colour * in_, in_);
}`;

/** The figure's colour: the business's, nearly white. The styles say the same for the still picture. */
const TINT = 0.12;
/** How long the field takes to begin its waves, in seconds: it arrives still. */
const WAKING = 1.6;
/** How near the mouse is felt, in points. */
const REACH = 115;

/** How far apart the dots are, 0 to 1, on their way past: scattered as they come in, together in the middle, and, in the band (`leaves`),
 *  scattered again as they go. */
export const apart = (sp, leaves) => Math.max(1 - ease((sp - 0.06) / 0.34), leaves ? ease((sp - 0.82) / 0.18) : 0);

/** The figure thrown by a scroll: `flung(p)` is told how far the visitor has scrolled, `step()` moves it on by a sixtieth of a second and
 *  `at` is how far apart its dots are. They are pulled home as by a spring, so they swing a little past and settle. */
export function thrown() {
  let was = null;
  let asked = 0;
  let force = 0;
  let speed = 0;
  const now = {
    at: 0,
    flung(p) {
      if (was !== null) asked = Math.max(asked, Math.min(1, Math.abs(p - was) * 180));
      was = p;
    },
    step() {
      force += (asked - force) * 0.12;
      asked = 0;
      speed = (speed + (force - now.at) * 0.05) * 0.84;
      now.at += speed;
    },
    resting: () => Math.abs(speed) < 0.0004 && force < 0.002 && Math.abs(now.at) < 0.002,
  };
  return now;
}

/** Draws the dots on `canvas` (`runDots`). `low`: the figure lies down, and the sun behind it is lower. `past`: null on the first screen,
 *  where a scroll throws the figure; `band` or `close` where it comes together on its way past. Returns `set`, how far the visitor has
 *  scrolled, `point`, where the mouse is, and `stop`; null where there are no graphics. */
export function startField(box, canvas, pick, { low, past }) {
  const figure = thrown();
  let scrolled = 0;
  let to = null;
  let mouse = [0, 0];
  let push = 0;
  const going = runDots(box, canvas, pick, {
    vertex: DOT,
    fragment: POINT,
    numbers: ['size', 'corner', 'middle', 'mouse', 'cell', 'gap', 'tall', 't', 'on', 'grown', 'burst', 'fly', 'spread', 'push', 'reach', 'deep', 'tint'],
    parts: [
      ['at', 4],
      ['own', 4],
    ],
    grids: FIELDS,
    lay({ name, grid, points, W, H, scale, tell, colour }) {
      const { cell, left, top } = gridAt(grid, W, H);
      tell.size(W, H);
      tell.corner(left, top);
      tell.middle(left + (grid.w / 2) * cell, top + (grid.foot - 0.4 * grid.r) * cell);
      tell.cell(cell);
      tell.gap(grid.gap);
      tell.tall(grid.r * cell);
      tell.fly(past === null ? 0.22 : 0.6);
      tell.spread(past === null ? 0.35 : 0);
      tell.reach(REACH * scale);
      tell.deep(...colour('--pg-deep'));
      tell.tint(...colour('--pg-fill').map((v) => v * TINT + 1 - TINT));
      return dotsOfField(name, points, low, W, H);
    },
    frame({ tell, since, passed, scale }) {
      const steps = Math.min(4, Math.max(1, Math.round(passed / 16.7)));
      for (let i = 0; i < steps; i += 1) {
        if (past === null) figure.step();
        push += ((to === null ? 0 : 1) - push) * 0.12;
        if (to !== null) mouse = push < 0.05 ? to : mouse.map((v, k) => v + (to[k] - v) * 0.2);
      }
      tell.t(since);
      tell.grown(Math.min(1, since / WAKING));
      tell.on(scrolled * 9);
      tell.burst(past === null ? figure.at : apart(scrolled, past === 'band'));
      tell.push(push);
      tell.mouse(mouse[0] * scale, mouse[1] * scale);
      return (past === null && !figure.resting()) || Math.abs((to === null ? 0 : 1) - push) > 0.01 || (to !== null && Math.hypot(to[0] - mouse[0], to[1] - mouse[1]) > 1);
    },
  });
  if (going === null) return null;
  return {
    set(p) {
      scrolled = p;
      if (past === null) figure.flung(p);
      going.wake();
    },
    point(at) {
      to = at;
      going.wake();
    },
    stop: going.stop,
  };
}
