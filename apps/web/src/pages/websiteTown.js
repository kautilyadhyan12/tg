// DRIVE'S TOWN (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), as Kd passed it in the demo of 2026-12-25: people train all over it, a
// small car goes round its track to a place for each stop, by the scroll or driven by the visitor. Pure but for its own state: how far they
// have scrolled, what they press and how long it has been go in, where everything stands and where it is seen from come out.
import { ease } from './websiteMotion';
import { EXERCISES, PACE, dress } from './websitePeople';
import { legOf, placeOfStop } from './websiteWalk';
import { between, clamp } from './websiteWorldView';

/** What is looked at from each stop and how far back from it the view is. */
const PLACES = {
  open: [[3.4, 0.5, 13.5], 2.2],
  about: [[3.2, 1.4, 9.2], 1.26],
  memberships: [[14.4, 2.2, 3.2], 1.12],
  facilities: [[19.0, 1.5, -17.4], 0.94],
  visit: [[-0.6, 3.2, -19.7], 1.3],
};
/** How far round the track the car stands at each, in rounds; the others are the world's own (`marks.more.stops`). */
const STANDS = { open: 1 / 12, about: 2.02 / 12 };
const GATE = 3 / 12;
/** The car and its people beside what they were made at. */
const CAR = 0.74;
const PERSON = 1.45;
/** How fast people run and walk, in metres a second. */
const RUNS = 3.6;
const WALKS = 1.5;
/** People train this many seconds after the last scroll, press or move of the mouse, then rest: a page nobody touches asks nothing. */
const AWAKE = 5;
const BALLS = [[6.4, 8.2], [-11.4, 7.6], [9.6, -4.4], [-2.6, 11.4]];
const BALL = 0.55;
/** Exercises done on the floor: the band looks lower and nearer where a class does nothing else, or they are half out of its picture. */
const ON_THE_FLOOR = ['legs', 'downdog', 'plank'];
const CLOUDS = [[-13, 13.5, -33], [11, 15.2, -37], [28, 12.6, -29]];
/** The town ends here: nothing goes past it. */
const EDGES = [['x', -33, 35], ['z', -36, 47]];
/** The car's two ends, from its middle, and how round each is. */
const ENDS = [0.74, -0.74];
const ROUND = 0.7;

const angleOf = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** What is left of a gap after `dt` seconds of closing it. */
const closing = (dt, speed) => 1 - Math.exp(-dt * speed);

/** Moves `o`, a round thing of `r`, out of whatever it is in: one of `blocks` (`[x, z, r]` round, `[x0, z0, x1, z1]` square) or past the edge of
 *  the town. `hit(nx, nz)`: which way it was pushed. */
export function pushOut(o, r, blocks, hit) {
  for (const block of blocks) {
    let way;
    let deep;
    if (block.length === 3) {
      const [dx, dz] = [o.x - block[0], o.z - block[1]];
      const d = Math.hypot(dx, dz) || 0.001;
      deep = block[2] + r - d;
      way = [dx / d, dz / d];
    } else {
      const [x0, z0, x1, z1] = block;
      const [dx, dz] = [o.x - clamp(o.x, x0, x1), o.z - clamp(o.z, z0, z1)];
      const d = Math.hypot(dx, dz);
      if (d > 0) {
        deep = r - d;
        way = [dx / d, dz / d];
      } else {
        // Right inside it: out by the nearest side.
        const [side] = [[o.x - x0, -1, 0], [x1 - o.x, 1, 0], [o.z - z0, 0, -1], [z1 - o.z, 0, 1]].sort((a, b) => a[0] - b[0]);
        deep = side[0] + r;
        way = [side[1], side[2]];
      }
    }
    if (deep <= 0) continue;
    o.x += way[0] * deep;
    o.z += way[1] * deep;
    hit(way[0], way[1]);
  }
  for (const [axis, least, most] of EDGES) {
    const inside = clamp(o[axis], least + r, most - r);
    if (inside === o[axis]) continue;
    const side = Math.sign(inside - o[axis]);
    o[axis] = inside;
    hit(axis === 'x' ? side : 0, axis === 'z' ? side : 0);
  }
}

/** The eye, looking down on `at` from `far` times the usual way off, moved round it and up by a hand. */
const above = (at, far, [yaw, pitch] = [0, 0]) => {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  const [x, y, z] = [1.6, 9.2 + pitch * 6, 16.6 - pitch * 3];
  return [at[0] + (x * c + z * s) * far, at[1] + y * far, at[2] + (z * c - x * s) * far];
};
/** How the first screen's view lies in its box, and how much further back it is over the words than beside them. */
const boxed = (wide) => ({ tall: 34, across: wide ? 0.28 : 0, down: wide ? 0 : 0.05 });
const back = (wide) => (wide ? 1 : 1.2);
/** All of the town, from `round` it. */
const whole = (round, wide) => ({ eye: [Math.sin(round) * 47, 29, Math.cos(round) * 47], look: [0, 0, -2], tall: wide ? 38 : 44 });
const roundAt = (sp) => -0.72 + 0.4 * sp;

/** The town of a world whose file says `head`. */
export function townOf({ marks: { more } }) {
  const { road, blocks, post } = more;
  const pieces = road.length - 1;
  /** Where the track is, `t` rounds along it, and which way it goes. */
  const roadAt = (t) => {
    const u = (((t % 1) + 1) % 1) * pieces;
    const i = Math.floor(u);
    const [x, z, dx, dz] = between(road[i], road[i + 1], u - i);
    return { x, z, turn: Math.atan2(dx, dz) };
  };
  const long = road.slice(1).reduce((sum, q, i) => sum + Math.hypot(q[0] - road[i][0], q[1] - road[i][1]), 0);
  const stands = { ...STANDS, ...more.stops, about: STANDS.about };
  const gate = roadAt(GATE);
  /** The class the band goes past, half way along it. */
  const past = roadAt(7.55 / 12);
  const onFloor = more.people.filter((q) => Math.hypot(q.x - past.x, q.z - past.z) < 9.5).every((q) => ON_THE_FLOOR.includes(q.do));

  const life = { t: 0, awake: AWAKE, dt: 0 };
  const own = { on: false, x: 0, z: 0, turn: 0, v: 0, steer: 0, rolled: 0, eye: [0, 0], blend: 0, drop: 0, fall: 0, held: null };
  const balls = BALLS.map(([x, z]) => ({ x, z, vx: 0, vz: 0, roll: 0, turn: 0 }));
  const runners = more.runners.map((r) => ({ ...r, t: null, far: 0 }));

  // ── The people: those at their exercises, and those on the track.
  /** Where one on the track is: with the car (`off` rounds before it), all the way round (`round`), or on the far side of it (`from`), over
   *  and over. */
  const wanted = (r, car) => {
    if (r.round !== undefined) return r.round / 12 + (life.t * WALKS) / long;
    if (r.from !== undefined) return 5.6 / 12 + (((r.from - 5.6) / 12 + (life.t * RUNS) / long) % (6.3 / 12));
    return car.t === undefined ? null : car.t + r.off;
  };
  const onTrack = (car) =>
    runners.map((r, i) => {
      const want = wanted(r, car);
      const was = r.t;
      if (r.off === undefined || was === null) r.t = want ?? r.off;
      // While the visitor drives they run on by themselves, and come back to the car after.
      else if (want === null) r.t += (life.dt * RUNS) / long;
      else r.t += (want - r.t) * closing(life.dt, 7);
      if (was !== null) r.far += Math.min(3, Math.abs(r.t - was) * long);
      const q = roadAt(r.t);
      let [x, z] = [q.x - Math.cos(q.turn) * r.lane, q.z + Math.sin(q.turn) * r.lane];
      const [dx, dz] = [x - car.x, z - car.z];
      const d = Math.hypot(dx, dz) || 1;
      // They step aside for whoever drives at them.
      if (own.on && d < 2.1) [x, z] = [car.x + (dx / d) * 2.1, car.z + (dz / d) * 2.1];
      // Whoever runs with the car runs faster as it goes faster.
      const walks = r.do === 'walk';
      return { do: walks ? 'walk' : 'run', x, z, turn: q.turn, phase: (walks ? 0 : r.far / 7) + i * 0.37, i: 40 + i * 7 };
    });
  const peopleWith = (car) => {
    const limbs = {};
    const track = onTrack(car);
    const all = [...more.people.map((q, i) => ({ i, ...q })), ...track];
    for (const q of all) dress(limbs, { size: PERSON, ...q }, EXERCISES[q.do](life.t * PACE[q.do] + (q.phase ?? 0)));
    const under = all.map((q) => ({ x: q.x, z: q.z, y: (q.y ?? 0) + 0.045, wide: q.do === 'bench' || q.do === 'pushup' ? 1.3 : 0.95, long: 0.95, turn: q.turn, much: 0.34 }));
    return { limbs, under, track };
  };

  // ── Everything that moves, with the car where it is.
  const things = (car, { hide = [], far = [70, 112, 1] } = {}) => {
    const [s, c] = [Math.sin(car.turn), Math.cos(car.turn)];
    const y = car.y ?? 0;
    const { limbs, under, track } = peopleWith(car);
    // The gate lifts for whoever comes near it.
    const nearest = Math.min(...[hide.includes('car') ? null : car, ...track].filter((q) => q !== null).map((q) => Math.hypot(q.x - gate.x, q.z - gate.z)));
    const lift = ease((9.4 - nearest) / 4.2);
    const wheels = [[-0.86, 1.08, 1], [0.86, 1.08, 1], [-0.86, -1.1, 0], [0.86, -1.1, 0]].map(([x, z, front]) => ({
      by: [car.x + (c * x + s * z) * CAR, y + 0.4 * CAR, car.z + (-s * x + c * z) * CAR],
      turn: car.turn + front * (car.steer ?? 0) * 0.5,
      over: car.rolled / 0.29,
      size: CAR,
    }));
    const shadow = { x: car.x, z: car.z, wide: 1.95 * CAR + y * 0.2, long: 3.75 * CAR + y * 0.2, turn: car.turn, much: 0.55 * clamp(1 - y / 6) };
    return {
      near: 0.6,
      far,
      hide,
      moves: {
        ...limbs,
        car: { by: [car.x, y, car.z], turn: car.turn, size: CAR },
        wheel: wheels,
        gate: { by: [post[0] + Math.sin(gate.turn) * 0.3, 1.3 + 3.1 * lift, post[2] + Math.cos(gate.turn) * 0.3], turn: gate.turn + Math.PI / 2 },
        pin: { by: [-0.5, 6.7 + 0.25 * Math.sin(car.rolled * 0.3), -23.2], turn: car.rolled * 0.09 },
        ball: balls.map((b) => ({ by: [b.x, BALL, b.z], turn: b.turn, over: b.roll })),
        cloud: CLOUDS.map(([x, up, z], i) => ({ by: [x + 3 * Math.sin(car.rolled * 0.02 + i * 2), up, z], turn: i })),
      },
      under: [...(hide.includes('car') ? [] : [shadow]), ...under, ...balls.map((b) => ({ x: b.x, z: b.z, wide: 0.95, long: 0.95, much: 0.4 }))],
    };
  };
  /** Where the car is while the scroll drives it. */
  const byScroll = (p, stops) => {
    const { from, to, k } = legOf(p, stops);
    const t = stands[from] + (stands[to] - stands[from]) * k;
    const q = roadAt(t);
    return { ...q, t, from, to, k, steer: angleOf(roadAt(t + 0.012).turn - q.turn) * 1.6, rolled: t * long };
  };

  // ── Driven by hand.
  /** Held in one place for two seconds while it is being driven, the car is put back on the nearest bit of track. */
  const freed = (go, dt) => {
    const { held } = own;
    if (go === 0 || held === null || Math.hypot(own.x - held.x, own.z - held.z) > 0.8 || Math.abs(angleOf(own.turn - held.turn)) > 0.5) {
      own.held = { x: own.x, z: own.z, turn: own.turn, long: 0 };
      return;
    }
    held.long += dt;
    if (held.long < 2) return;
    const off = (v) => Math.hypot(v[0] - own.x, v[1] - own.z);
    const [x, z, dx, dz] = road.reduce((best, v) => (off(v) < off(best) ? v : best));
    Object.assign(own, { x, z, turn: Math.atan2(dx, dz), v: 0, steer: 0, held: null, drop: 2.2, fall: 0 });
  };
  const bumped = () => {
    const [s, c] = [Math.sin(own.turn), Math.cos(own.turn)];
    for (const end of ENDS) {
      const o = { x: own.x + s * end, z: own.z + c * end };
      const [x, z] = [o.x, o.z];
      pushOut(o, ROUND, blocks, (nx, nz) => {
        const along = Math.abs(s * nx + c * nz);
        own.v *= 1 - 0.75 * along;
        own.turn += Math.sign((s * nz - c * nx) * end || 1) * (1 - along) * -0.02;
      });
      own.x += o.x - x;
      own.z += o.z - z;
      const near = ROUND + BALL;
      for (const b of balls) {
        const [dx, dz] = [b.x - o.x, b.z - o.z];
        const d = Math.hypot(dx, dz);
        if (d >= near || d === 0) continue;
        const [nx, nz] = [dx / d, dz / d];
        const kicked = Math.max(1.5, Math.abs(own.v) * 1.25);
        [b.x, b.z] = [o.x + nx * near, o.z + nz * near];
        if (b.vx * nx + b.vz * nz < kicked) [b.vx, b.vz] = [nx * kicked, nz * kicked];
      }
    }
  };
  /** What the visitor asks of the car: `[go, steer]`, -1 to 1 each. `keys`: those held down, as `DRIVING_KEYS` names them. `pull`: how far, across
   *  and down the picture in points, the way they drag it is; null for none. */
  const asked = ({ keys, pull }) => {
    const held = (name) => (keys.has(name) ? 1 : 0);
    const far = pull === null ? 0 : Math.hypot(...pull);
    if (far <= 10) return [held('on') - held('back'), held('left') - held('right')];
    const off = angleOf(Math.atan2(pull[0], pull[1]) - own.turn);
    return [clamp(far / 80, 0.25, 1) * (Math.abs(off) > 1.9 ? 0.55 : 1), clamp(off * 2.4, -1, 1)];
  };
  const drivenOn = (dt, hand) => {
    const [go, steer] = asked(hand);
    const want = go * (go < 0 ? 5 : 12.5);
    own.v += clamp(want - own.v, -(go === 0 ? 7 : 20) * dt, (go === 0 ? 7 : 11) * dt);
    own.steer += (steer - own.steer) * closing(dt, 9);
    // Held against something it still turns, so that nobody is stuck.
    const goes = go === 0 ? own.v : Math.sign(go) * Math.max(own.v * Math.sign(go), 2.4);
    own.turn += own.steer * clamp(goes / 4.6, -1.1, 1.1) * 2.3 * dt;
    own.x += Math.sin(own.turn) * own.v * dt;
    own.z += Math.cos(own.turn) * own.v * dt;
    own.rolled += own.v * dt;
    bumped();
    freed(go, dt);
    // The view goes a little before the car.
    const ahead = 0.34 * own.v;
    const to = [own.x + Math.sin(own.turn) * ahead, own.z + Math.cos(own.turn) * ahead];
    own.eye = between(own.eye, to, closing(dt, 3.4));
    return Math.abs(own.v) > 0.02 || go !== 0 || Math.hypot(own.eye[0] - own.x, own.eye[1] - own.z) > 0.05 || Math.abs(own.steer) > 0.01;
  };
  const rolledOn = (dt) => {
    let rolls = false;
    for (const b of balls) {
      const v = Math.hypot(b.vx, b.vz);
      if (v < 0.05) {
        [b.vx, b.vz] = [0, 0];
        continue;
      }
      rolls = true;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      const slows = Math.exp(-dt * 0.9);
      [b.vx, b.vz] = [b.vx * slows, b.vz * slows];
      b.turn = Math.atan2(b.vx, b.vz);
      b.roll += (v * dt) / BALL;
      pushOut(b, BALL, blocks, (nx, nz) => {
        const into = b.vx * nx + b.vz * nz;
        if (into < 0) [b.vx, b.vz] = [b.vx - 1.7 * into * nx, b.vz - 1.7 * into * nz];
      });
    }
    return rolls;
  };
  /** The car set down on the track again, with one small bounce. */
  const dropped = (dt) => {
    if (own.drop <= 0) return false;
    own.fall -= 26 * dt;
    own.drop += own.fall * dt;
    if (own.drop <= 0) {
      own.fall = Math.abs(own.fall) > 3.2 ? -own.fall * 0.34 : 0;
      own.drop = own.fall > 0 ? 0.001 : 0;
    }
    return own.drop > 0;
  };

  return {
    /** Somebody is here: the people train on. */
    wake() {
      life.awake = AWAKE;
    },
    /** `dt` seconds on. True while anything still moves by itself. */
    step(dt, hand) {
      own.blend = clamp(own.blend + (own.on ? dt : -dt) / 0.7);
      const falls = dropped(dt);
      const drives = own.on && drivenOn(dt, hand);
      const rolls = rolledOn(dt);
      if (own.on && Math.abs(own.v) > 0.1) life.awake = AWAKE;
      life.dt = dt * ease(life.awake / 1.4);
      life.t += life.dt;
      life.awake = Math.max(0, life.awake - dt);
      return falls || drives || rolls || life.awake > 0 || (own.on ? own.blend < 1 : own.blend > 0);
    },
    /** The visitor takes the wheel where the car is, or gives it back. */
    take(p, stops) {
      const car = byScroll(p, stops);
      Object.assign(own, { on: true, x: car.x, z: car.z, turn: car.turn, rolled: car.rolled, v: 0, steer: 0, eye: [car.x, car.z], drop: 0, fall: 0, held: null });
    },
    give() {
      Object.assign(own, { on: false, drop: 2.6, fall: 0 });
    },
    driving: () => own.on,
    car: () => ({ x: own.x, z: own.z, turn: own.turn }),
    /** Which of `stops` the car is by, while the visitor drives: its number, or null. */
    nearStop(stops) {
      let best = null;
      let nearest = 8.2;
      stops.forEach((stop, i) => {
        const q = roadAt(stands[placeOfStop(stop)]);
        const d = Math.hypot(q.x - own.x, q.z - own.z);
        if (d < nearest) [nearest, best] = [d, i];
      });
      return best;
    },
    first({ p, stops, wide, head = [0, 0] }) {
      const car = byScroll(p, stops);
      const [[atA, farA], [atB, farB]] = [PLACES[car.from], PLACES[car.to]];
      // On the way from one place to the next the view goes with the car.
      const along = 0.6 * Math.sin(Math.PI * car.k) ** 2;
      let at = between(between(atA, atB, car.k), [car.x, 1, car.z], along);
      let far = (farA + (farB - farA) * car.k) * (1 + 0.12 * along);
      let shown = { ...car, y: own.drop };
      if (own.blend > 0) {
        const k = ease(own.blend);
        at = between(at, [own.eye[0], 1, own.eye[1]], k);
        far += (1.15 - far) * k;
        if (own.on) shown = { x: own.x, z: own.z, turn: own.turn, steer: own.steer, rolled: own.rolled, y: own.drop };
      }
      return { ...things(shown), eye: above(at, far * back(wide), [head[0] * 0.3, head[1] * 0.35]), look: at, ...boxed(wide) };
    },
    band({ sp, wide }) {
      const t = (6.6 + 1.9 * sp) / 12;
      const q = roadAt(t);
      const at = onFloor ? [q.x - 3.6, 0.7, q.z + 2.4] : [q.x - 1.5, 1.7, q.z + 0.5];
      return { ...things({ ...q, t: t - 0.03, rolled: t * long }, { hide: ['car', 'wheel'] }), eye: onFloor ? [at[0] + 9.5, at[1] + 5.4, at[2] + 11] : [at[0] + 5, at[1] + 5.4, at[2] + 14], look: at, tall: wide ? 27 : 34 };
    },
    close({ sp, wide }) {
      const car = { ...roadAt(stands.visit), t: stands.visit, rolled: 40 + 6 * sp };
      return { ...things(car, { far: [84, 150, 1], hide: ['cloud'] }), ...whole(roundAt(sp), wide) };
    },
  };
}
