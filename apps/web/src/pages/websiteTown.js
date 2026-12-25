// DRIVE'S TOWN (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), as Kd passed it in the demo of 2026-12-25: people train all over it, a
// small car goes round its track to a place for each stop, by the scroll. Pure but for its own state: how far they have scrolled and how long it
// has been go in, where everything stands and where it is seen from come out.
import { ease } from './websiteMotion';
import { EXERCISES, PACE, dress } from './websitePeople';
import { legOf } from './websiteWalk';
import { between } from './websiteWorldView';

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
/** People train this many seconds after the last scroll or move of the mouse, then rest: a page nobody touches asks nothing. */
const AWAKE = 5;
const BALLS = [[6.4, 8.2], [-11.4, 7.6], [9.6, -4.4], [-2.6, 11.4]];
const BALL = 0.55;
/** Exercises done on the floor: the band looks lower and nearer where a class does nothing else, or they are half out of its picture. */
const ON_THE_FLOOR = ['legs', 'downdog', 'plank'];
const CLOUDS = [[-13, 13.5, -33], [11, 15.2, -37], [28, 12.6, -29]];

const angleOf = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** What is left of a gap after `dt` seconds of closing it. */
const closing = (dt, speed) => 1 - Math.exp(-dt * speed);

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
  const { road, post } = more;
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
  const runners = more.runners.map((r) => ({ ...r, t: null, far: 0 }));

  // ── The people: those at their exercises, and those on the track.
  /** Where one on the track is: with the car (`off` rounds before it), all the way round (`round`), or on the far side of it (`from`), over
   *  and over. */
  const wanted = (r, car) => {
    if (r.round !== undefined) return r.round / 12 + (life.t * WALKS) / long;
    if (r.from !== undefined) return 5.6 / 12 + (((r.from - 5.6) / 12 + (life.t * RUNS) / long) % (6.3 / 12));
    return car.t + r.off;
  };
  const onTrack = (car) =>
    runners.map((r, i) => {
      const want = wanted(r, car);
      const was = r.t;
      if (r.off === undefined || was === null) r.t = want;
      else r.t += (want - r.t) * closing(life.dt, 7);
      if (was !== null) r.far += Math.min(3, Math.abs(r.t - was) * long);
      const q = roadAt(r.t);
      const [x, z] = [q.x - Math.cos(q.turn) * r.lane, q.z + Math.sin(q.turn) * r.lane];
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
    const { limbs, under, track } = peopleWith(car);
    // The gate lifts for whoever comes near it.
    const nearest = Math.min(...[hide.includes('car') ? null : car, ...track].filter((q) => q !== null).map((q) => Math.hypot(q.x - gate.x, q.z - gate.z)));
    const lift = ease((9.4 - nearest) / 4.2);
    const wheels = [[-0.86, 1.08, 1], [0.86, 1.08, 1], [-0.86, -1.1, 0], [0.86, -1.1, 0]].map(([x, z, front]) => ({
      by: [car.x + (c * x + s * z) * CAR, 0.4 * CAR, car.z + (-s * x + c * z) * CAR],
      turn: car.turn + front * (car.steer ?? 0) * 0.5,
      over: car.rolled / 0.29,
      size: CAR,
    }));
    const shadow = { x: car.x, z: car.z, wide: 1.95 * CAR, long: 3.75 * CAR, turn: car.turn, much: 0.55 };
    return {
      near: 0.6,
      far,
      hide,
      moves: {
        ...limbs,
        car: { by: [car.x, 0, car.z], turn: car.turn, size: CAR },
        wheel: wheels,
        gate: { by: [post[0] + Math.sin(gate.turn) * 0.3, 1.3 + 3.1 * lift, post[2] + Math.cos(gate.turn) * 0.3], turn: gate.turn + Math.PI / 2 },
        pin: { by: [-0.5, 6.7 + 0.25 * Math.sin(car.rolled * 0.3), -23.2], turn: car.rolled * 0.09 },
        ball: BALLS.map(([x, z]) => ({ by: [x, BALL, z], turn: 0 })),
        cloud: CLOUDS.map(([x, up, z], i) => ({ by: [x + 3 * Math.sin(car.rolled * 0.02 + i * 2), up, z], turn: i })),
      },
      under: [...(hide.includes('car') ? [] : [shadow]), ...under, ...BALLS.map(([x, z]) => ({ x, z, wide: 0.95, long: 0.95, much: 0.4 }))],
    };
  };
  /** Where the car is, `p` of the way through the stops. */
  const byScroll = (p, stops) => {
    const { from, to, k } = legOf(p, stops);
    const t = stands[from] + (stands[to] - stands[from]) * k;
    const q = roadAt(t);
    return { ...q, t, from, to, k, steer: angleOf(roadAt(t + 0.012).turn - q.turn) * 1.6, rolled: t * long };
  };

  return {
    /** Somebody is here: the people train on. */
    wake() {
      life.awake = AWAKE;
    },
    /** `dt` seconds on. True while anything still moves by itself. */
    step(dt) {
      life.dt = dt * ease(life.awake / 1.4);
      life.t += life.dt;
      life.awake = Math.max(0, life.awake - dt);
      return life.awake > 0;
    },
    first({ p, stops, wide, head = [0, 0] }) {
      const car = byScroll(p, stops);
      const [[atA, farA], [atB, farB]] = [PLACES[car.from], PLACES[car.to]];
      // On the way from one place to the next the view goes with the car.
      const along = 0.6 * Math.sin(Math.PI * car.k) ** 2;
      const at = between(between(atA, atB, car.k), [car.x, 1, car.z], along);
      const far = (farA + (farB - farA) * car.k) * (1 + 0.12 * along);
      return { ...things(car), eye: above(at, far * back(wide), [head[0] * 0.3, head[1] * 0.35]), look: at, ...boxed(wide) };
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
