// THE PEOPLE WHO TRAIN IN DRIVE'S TOWN (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11): how each exercise moves, worked out from where the
// hands and feet are. Each is given how far it is, in rounds (0.5 is half of one), and says where the body's joints are, in metres: its own
// middle at 0, 0, facing z, standing on 0.

const TAU = Math.PI * 2;
const UPPER_ARM = 0.28;
const FOREARM = 0.27;
const THIGH = 0.43;
const SHIN = 0.42;
const SPINE = 0.46;
/** How far the hips and the shoulders are from the middle. */
const HIP = 0.1;
const SHOULDER = 0.2;
/** Where an ankle is while its foot is flat on the floor. */
const ANKLE = 0.08;

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const long = (a) => Math.hypot(a[0], a[1], a[2]);
const mix = (a, b, k) => a + (b - a) * k;
/** Down and up again, once a round, at rest at both ends. */
const wave = (t) => (1 - Math.cos(t * TAU)) / 2;
const both = (make) => [make(-1), make(1)];

/** The knee or the elbow between `a` and `b`, bent towards `way`; and `b`, brought within reach. */
function bent(a, b, first, second, way) {
  const line = sub(b, a);
  const far = Math.min(long(line), (first + second) * 0.999);
  const along = times(line, 1 / (long(line) || 1));
  const at = (first * first - second * second + far * far) / (2 * far);
  const off = Math.sqrt(Math.max(0, first * first - at * at));
  const side = sub(way, times(along, dot(way, along)));
  const out = times(side, 1 / (long(side) || 1));
  return { mid: add(a, add(times(along, at), times(out, off))), end: add(a, times(along, far)) };
}

/** A direction of the body's own, once it leans forward by `lean`, to its side by `roll` and has turned by `turn`. */
function turned([x, y, z], { lean = 0, roll = 0, turn = 0 }) {
  const [a, b] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
  const [c, d] = [b * Math.cos(lean) - z * Math.sin(lean), b * Math.sin(lean) + z * Math.cos(lean)];
  return [a * Math.cos(turn) + d * Math.sin(turn), c, -a * Math.sin(turn) + d * Math.cos(turn)];
}

/** The shoulders of a body whose hips are at `hip`. */
const shouldersOf = (hip, how) => both((s) => add(hip, turned([s * SHOULDER, SPINE - 0.03, 0], how)));

/** The way a body hangs together. `hands` and `feet`, left then right, are where they are to be; `elbows` and `knees` which way those bend;
 *  `toes` how far each foot points down; `look` how far the head leans, by itself. */
function body({ hip, lean = 0, roll = 0, turn = 0, look = 0, hands, feet, elbows = [[-0.5, -1, -0.6], [0.5, -1, -0.6]], knees = [[-0.25, 0, 1], [0.25, 0, 1]], toes = [0, 0], flat = 0, props = {} }) {
  const how = { lean, roll, turn };
  const shoulders = shouldersOf(hip, how);
  const arms = shoulders.map((from, i) => ({ from, ...bent(from, hands[i], UPPER_ARM, FOREARM, elbows[i]) }));
  const legs = both((s) => add(hip, turned([s * HIP, 0, 0], how))).map((from, i) => ({ from, ...bent(from, feet[i], THIGH, SHIN, knees[i]) }));
  return { hip, how, neck: add(hip, turned([0, SPINE + 0.05, 0], how)), look: lean + look, arms, legs, toes, flat, props };
}

const stand = (wide = 0.15, z = 0) => both((s) => [s * wide, ANKLE, z]);

const ease = (k) => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * (3 - 2 * x);
};
/** What a row of numbers is at `t` of a round, eased from one line of `table` ([when, ...numbers]) to the next. */
function between(table, t) {
  const at = t - Math.floor(t);
  const i = table.findIndex((line) => line[0] > at) - 1;
  const [a, b] = [table[i], table[i + 1]];
  const k = ease((at - a[0]) / (b[0] - a[0]));
  return a.slice(1).map((v, j) => mix(v, b[j + 1], k));
}
/** A jump on to a box: how high the hips are, how far on the feet are and how high, how far the body leans, and where the arms are. */
const BOX_JUMP = [
  [0, 0.89, 0, 0, 0.04, 0.1],
  [0.2, 0.58, 0, 0, 0.8, -0.9],
  [0.34, 1.2, 0.26, 0.42, 0.3, 1.7],
  [0.46, 1.0, 0.62, 0.5, 0.62, 1.1],
  [0.6, 1.39, 0.62, 0.5, 0.02, 0.1],
  [0.72, 1.39, 0.62, 0.5, 0.02, 0.1],
  [0.84, 1.0, 0.26, 0.3, 0.4, 0.5],
  [0.92, 0.8, 0, 0, 0.3, 0.2],
  [1, 0.89, 0, 0, 0.04, 0.1],
  [1.01, 0.89, 0, 0, 0.04, 0.1],
];
/** How many pieces a thick rope is drawn in. */
const ROPE_PIECES = 9;

export const EXERCISES = {
  /** A loaded bar on the shoulders. */
  squat(t) {
    const k = wave(t);
    const how = { lean: mix(0.12, 0.62, k) };
    const hip = [0, mix(0.9, 0.5, k), mix(0, -0.24, k)];
    const bar = add(hip, turned([0, SPINE - 0.01, -0.1], how));
    return body({ hip, ...how, look: -0.5 * k, hands: both((s) => add(bar, [s * 0.36, 0, 0.02])), elbows: both((s) => [s * 0.4, -1, -0.5]), feet: stand(0.19), knees: both((s) => [s * 0.45, 0, 1]), props: { bar: [bar] } });
  },
  deadlift(t) {
    const k = wave(t);
    const hip = [0, mix(0.62, 0.9, k), mix(-0.26, 0, k)];
    const bar = [0, mix(0.26, 0.8, k), mix(0.13, 0.14, k)];
    return body({ hip, lean: mix(1.0, 0.02, k), look: mix(-0.6, 0, k), hands: both((s) => add(bar, [s * 0.27, 0, 0])), elbows: both((s) => [s, 0, -0.4]), feet: stand(0.13), props: { bar: [bar] } });
  },
  /** A bar from the shoulders to over the head. */
  press(t) {
    const k = wave(t);
    const bar = [0, mix(1.38, 1.9, k), mix(0.16, 0.03, k)];
    return body({ hip: [0, 0.9, 0], lean: mix(-0.06, 0.02, k), hands: both((s) => add(bar, [s * 0.27, 0, 0])), elbows: both((s) => [s * 0.5, -1, 0.35]), feet: stand(0.17), props: { bar: [bar] } });
  },
  /** On the back on a bench, its seat 0.46 high. */
  bench(t) {
    const k = wave(t);
    const hip = [0, 0.56, 0.24];
    const bar = [0, mix(0.8, 1.16, k), -0.2];
    return body({ hip, lean: -Math.PI / 2, look: 0.1, hands: both((s) => add(bar, [s * 0.33, 0, 0])), elbows: both((s) => [s, -0.9, 0.2]), feet: stand(0.27, 0.62), knees: both((s) => [s * 0.3, 1, 0.4]), props: { bar: [bar] } });
  },
  swing(t) {
    const k = wave(t);
    const hip = [0, mix(0.7, 0.9, k), mix(-0.2, 0.02, k)];
    const how = { lean: mix(0.95, -0.04, k) };
    const [a, b] = shouldersOf(hip, how);
    const mid = times(add(a, b), 0.5);
    const angle = mix(-0.5, 1.5, k);
    const hands = add(mid, times([0, -Math.cos(angle), Math.sin(angle)], 0.5));
    return body({ hip, ...how, look: -0.5 * (1 - k), hands: both((s) => add(hands, [s * 0.04, 0, 0])), elbows: both((s) => [s, 0, 0]), feet: stand(0.24), props: { bell: [{ at: hands, over: -angle }] } });
  },
  /** From a bar 2.17 high. */
  pullup(t) {
    const k = wave(t);
    const shoulder = mix(1.68, 2.0, k);
    const hip = [0, shoulder - SPINE, mix(0, 0.05, k)];
    return body({ hip, lean: -0.1, look: -0.12, hands: both((s) => [s * 0.3, 2.17, 0]), elbows: both((s) => [s, -0.8, 0.2]), feet: both((s) => [s * 0.07, hip[1] - 0.66, -0.36]), knees: both((s) => [s * 0.1, 0, 1]), toes: [0.9, 0.9] });
  },
  run(t) {
    const foot = (s) => {
      const a = (t + (s < 0 ? 0 : 0.5)) * TAU;
      return { at: [s * 0.08, ANKLE + 0.34 * Math.max(0, Math.cos(a)) ** 1.2 + 0.05 * Math.max(0, -Math.sin(a)), 0.4 * Math.sin(a) - 0.02], toe: Math.max(0, -Math.sin(a)) * 0.8 };
    };
    const feet = both(foot);
    const hip = [0, 0.86 + 0.045 * Math.cos(t * TAU * 2), 0];
    const how = { lean: 0.16, turn: 0.1 * Math.sin(t * TAU) };
    const arm = (s, from) => {
      const k = Math.sin((t + (s < 0 ? 0.5 : 0)) * TAU);
      return add(from, [-s * 0.06 - s * 0.05 * Math.max(0, k), mix(-0.2, 0.0, (k + 1) / 2), mix(-0.12, 0.3, (k + 1) / 2)]);
    };
    const from = shouldersOf(hip, how);
    return body({ hip, ...how, look: -0.1, hands: [arm(-1, from[0]), arm(1, from[1])], elbows: both((s) => [s * 0.2, -0.6, -1]), feet: feet.map((f) => f.at), toes: feet.map((f) => f.toe) });
  },
  /** One hand, then the other. */
  box(t) {
    const hits = [Math.max(0, Math.sin(t * TAU)) ** 3, Math.max(0, -Math.sin(t * TAU)) ** 3];
    const hip = [0, 0.84 + 0.02 * Math.cos(t * TAU * 2), 0];
    const how = { lean: 0.14, turn: 0.35 * (hits[0] - hits[1]) - 0.15 };
    const guard = shouldersOf(hip, how).map((from, i) => add(from, [i === 0 ? 0.06 : -0.06, 0.02, 0.2]));
    const hands = guard.map((at, i) => add(at, [(i === 0 ? 0.1 : -0.1) * hits[i], 0.02 * hits[i], 0.32 * hits[i]]));
    return body({ hip, ...how, hands, elbows: both((s) => [s * 0.5, -1, 0]), feet: [[-0.16, ANKLE, 0.22], [0.16, ANKLE, -0.24]], toes: [0, 0.35], props: { glove: hands.map((at) => ({ at })) } });
  },
  /** Arms and legs out and in, off the floor in between. */
  jacks(t) {
    const k = wave(t);
    const up = 0.07 * Math.abs(Math.sin(t * TAU));
    const angle = mix(0.3, 2.65, k);
    const hip = [0, 0.89 + up - 0.05 * k, 0];
    const from = shouldersOf(hip, {});
    return body({ hip, hands: from.map((at, i) => add(at, times([(i === 0 ? -1 : 1) * Math.sin(angle), -Math.cos(angle), 0.08], 0.52))), elbows: both((s) => [s, 0.2, -0.3]), feet: both((s) => [s * mix(0.1, 0.36, k), ANKLE + up, 0]), toes: [up * 5, up * 5] });
  },
  /** A step forward and down, a dumb-bell in each hand. */
  lunge(t) {
    const k = wave(t);
    const hip = [0, mix(0.86, 0.56, k), 0.02];
    const from = shouldersOf(hip, { lean: 0.06 });
    const hands = from.map((at, i) => add(at, [i === 0 ? -0.05 : 0.05, -0.53, 0]));
    return body({ hip, lean: 0.06, hands, elbows: both((s) => [s * 0.3, 0, -1]), feet: [[-0.1, ANKLE, 0.42], [0.1, ANKLE + 0.06, -0.42]], knees: [[0, 0, 1], [0, -0.2, 1]], toes: [0, 0.9], props: { dumb: hands.map((at) => ({ at })) } });
  },
  pushup(t) {
    const k = wave(t);
    const lean = mix(1.4, 1.52, k);
    const feet = both((s) => [s * 0.09, ANKLE + 0.03, -0.98]);
    const hip = [0, mix(0.4, 0.22, k), -0.18];
    return body({ hip, lean, look: -0.35, hands: both((s) => [s * 0.3, 0.05, 0.28]), elbows: both((s) => [s, 0.4, -0.6]), feet, toes: [1.3, 1.3], knees: both(() => [0, -1, 0]) });
  },
  /** One leg on the other, the hands together over the head. */
  tree(t) {
    const sway = 0.02 * Math.sin(t * TAU);
    const hip = [sway, 0.9, 0];
    return body({ hip, roll: -sway, hands: both((s) => [s * 0.03 + sway, 1.86, 0.02]), elbows: both((s) => [s, 0, -0.1]), feet: [[-0.06, ANKLE, 0], [0.04 + sway, 0.56, 0.05]], knees: [[0, 0, 1], [1, 0.1, 0.35]], toes: [0, 1.1] });
  },
  /** A long step to the side, the arms level. */
  warrior(t) {
    const k = 0.5 + 0.5 * Math.sin(t * TAU);
    const hip = [mix(-0.02, 0.05, k), mix(0.66, 0.58, k), 0];
    const y = hip[1] + SPINE - 0.03;
    return body({ hip, look: 0, hands: both((s) => [hip[0] + s * 0.76, y + 0.01, 0]), elbows: both((s) => [s * 0.2, 0, -1]), feet: [[-0.62, ANKLE, 0], [0.48, ANKLE, 0]], knees: [[-0.1, 0, 1], [1, 0, 0.35]] });
  },
  /** Hands and feet on the floor, the hips high. */
  downdog(t) {
    const k = 0.5 + 0.5 * Math.sin(t * TAU);
    const hip = [0, mix(0.8, 0.86, k), -0.06];
    return body({ hip, lean: 2.36, look: 0.35, hands: both((s) => [s * 0.2, 0.04, 0.68]), elbows: both((s) => [s, 0, 0.2]), feet: both((s) => [s * 0.12, ANKLE, -0.36]) });
  },
  /** Sitting on the floor, legs crossed, hands on the knees. */
  sit(t) {
    const k = 0.5 + 0.5 * Math.sin(t * TAU);
    const hip = [0, 0.13 + 0.01 * k, 0];
    return body({ hip, lean: 0.03, hands: both((s) => [s * 0.34, 0.24, 0.22]), elbows: both((s) => [s, -0.3, -0.4]), feet: both((s) => [s * -0.14, 0.07, 0.3]), knees: both((s) => [s, 0.12, 0.5]), toes: [0.5, 0.5] });
  },
  /** On the back, the legs up and slowly down. */
  legs(t) {
    const k = wave(t);
    const angle = mix(1.5, 0.45, k);
    const hip = [0, 0.13, 0];
    return body({ hip, lean: -1.35, look: 0.35, hands: both((s) => [s * 0.28, 0.12, 0.1]), elbows: both((s) => [s, 0, 0]), feet: both((s) => [s * 0.05, 0.13 + 0.84 * Math.sin(angle), 0.84 * Math.cos(angle)]), knees: both(() => [0, 1, 0.2]), toes: [1.3 - angle, 1.3 - angle] });
  },
  /** On a pedalling machine, its seat 0.92 high and its handles before it. */
  bike(t) {
    const hip = [0, 0.98, -0.12];
    const foot = (s) => {
      const a = (t + (s < 0 ? 0 : 0.5)) * TAU;
      return [s * 0.13, 0.36 + 0.17 * Math.cos(a), 0.17 + 0.17 * Math.sin(a)];
    };
    return body({ hip, lean: 0.62, look: -0.35, hands: both((s) => [s * 0.2, 1.2, 0.56]), elbows: both((s) => [s, -0.8, 0]), feet: both(foot), knees: both((s) => [s * 0.1, 0.4, 1]), toes: [0.2, 0.2] });
  },
  /** Up on a low step and down again, one leg and then the other. The step is 0.18 high and 0.34 before the middle. */
  step(t) {
    const k = wave(t);
    const s = Math.floor(t) % 2 === 0 ? 0 : 1;
    const hip = [0, mix(0.84, 1.04, k), mix(0.02, 0.3, k)];
    const how = { lean: 0.16 - 0.1 * k };
    const on = [s === 0 ? -0.1 : 0.1, 0.18 + ANKLE, 0.34];
    const off = [s === 0 ? 0.1 : -0.1, mix(ANKLE, 0.66, k), mix(-0.12, 0.48, k)];
    const swing = shouldersOf(hip, how).map((from, i) => add(from, [i === 0 ? -0.05 : 0.05, mix(-0.44, -0.12, i === s ? k : 1 - k), mix(-0.06, 0.32, i === s ? k : 1 - k)]));
    return body({ hip, ...how, hands: swing, elbows: both((q) => [q * 0.3, -0.6, -1]), feet: s === 0 ? [on, off] : [off, on] });
  },
  /** Two light weights out to the sides and down. */
  raise(t) {
    const angle = mix(0.12, 1.5, wave(t));
    const hip = [0, 0.89, 0];
    const hands = shouldersOf(hip, {}).map((from, i) => add(from, times([(i === 0 ? -1 : 1) * Math.sin(angle), -Math.cos(angle), 0.12], 0.52)));
    return body({ hip, hands, elbows: both((s) => [s * 0.2, -0.2, -1]), feet: stand(0.15), props: { dumb: hands.map((at) => ({ at })) } });
  },
  /** On to a box 0.5 high, its middle 0.62 before the start, and back down. */
  boxjump(t) {
    const [hipY, z, foot, lean, arm] = between(BOX_JUMP, t);
    const hip = [0, hipY, z - 0.32 * lean];
    const how = { lean };
    const hands = shouldersOf(hip, how).map((from, i) => add(from, times([(i === 0 ? -1 : 1) * 0.16, -Math.cos(arm), Math.sin(arm)], 0.5)));
    return body({ hip, ...how, look: -0.4 * lean, hands, elbows: both((s) => [s, -0.3, -0.6]), feet: both((s) => [s * 0.13, foot + ANKLE, z]) });
  },
  /** A thick rope in each hand, one up while the other goes down; they are tied down 2.4 before the middle. */
  ropes(t) {
    const hip = [0, 0.7, -0.12];
    const how = { lean: 0.5 };
    const hands = both((s) => [s * 0.2, 0.82 + 0.2 * s * Math.sin(t * TAU), 0.42]);
    const rope = hands.flatMap((from, i) => {
      const at = (k) => [mix(from[0], (i === 0 ? -1 : 1) * 0.06, k), mix(from[1], 0.04, k ** 0.6) + 0.13 * Math.sin(Math.PI * k) * (1 + Math.sin(t * TAU + (i === 0 ? Math.PI : 0) - k * 15)), mix(from[2], 2.4, k)];
      return Array.from({ length: ROPE_PIECES }, (_, j) => [at(j / ROPE_PIECES), at((j + 1) / ROPE_PIECES)]);
    });
    return body({ hip, ...how, look: -0.35, hands, elbows: both((s) => [s, -0.6, -0.5]), feet: stand(0.22), knees: both((s) => [s * 0.4, 0, 1]), props: { rope } });
  },
  /** On a rowing machine that lies along z, its seat 0.36 high and its footplates 0.52 before the middle. */
  row(t) {
    const k = wave(t);
    const hip = [0, 0.44, mix(0.12, -0.3, ease(k * 1.25))];
    const how = { lean: mix(0.42, -0.28, ease(k * 1.25 - 0.1)) };
    const grip = add([0, 0.74, 0], [0, 0, mix(0.74, -0.2, k)]);
    return body({ hip, ...how, look: -0.1, hands: both((s) => add(grip, [s * 0.16, 0, 0])), elbows: both((s) => [s * 0.6, -0.3, -1]), feet: both((s) => [s * 0.09, 0.3, 0.5]), knees: both((s) => [s * 0.12, 1, 0.3]), toes: [-0.7, -0.7], props: { grip: [grip] } });
  },
  /** On the elbows and the toes, straight as a board, one leg up at a time. */
  plank(t) {
    const lift = both((s) => 0.16 * Math.max(0, s * Math.sin(t * TAU)));
    const hip = [0, 0.36 + 0.01 * Math.sin(t * TAU * 2), -0.22];
    return body({ hip, lean: 1.5, look: -0.4, hands: both((s) => [s * 0.16, 0.05, 0.46]), elbows: both((s) => [s * 0.3, -1, -0.5]), feet: lift.map((up, i) => [i === 0 ? -0.1 : 0.1, 0.12 + up, -1.03]), toes: [1.3, 1.3], knees: both(() => [0, -1, 0]) });
  },
  /** On the front, the chest up from the floor. */
  cobra(t) {
    const k = 0.5 + 0.5 * Math.sin(t * TAU);
    return body({ hip: [0, 0.13, -0.12], lean: mix(1.02, 0.72, k), look: -0.9, hands: both((s) => [s * 0.24, 0.05, 0.26]), elbows: both((s) => [s * 0.5, 0.1, -1]), feet: both((s) => [s * 0.1, 0.09, -0.96]), toes: [1.75, 1.75], knees: both(() => [0, -1, 0.1]) });
  },
  /** On the back, the hips up from the floor and down. */
  bridge(t) {
    const up = mix(0.15, 0.42, wave(t));
    return body({ hip: [0, up, 0], lean: -Math.PI / 2 - Math.asin((up - 0.12) / 0.46), look: 0.6 * (up - 0.15), hands: both((s) => [s * 0.27, 0.05, 0.02]), elbows: both((s) => [s, 0.1, 0]), feet: both((s) => [s * 0.13, ANKLE, 0.44]), knees: both((s) => [s * 0.1, 1, 0.2]) });
  },
  /** Pilates' own: the back and the legs up from the mat together, and slowly down. */
  teaser(t) {
    const k = wave(t);
    const angle = mix(0.12, 0.82, k);
    const hip = [0, 0.13, 0];
    const how = { lean: mix(-1.44, -0.66, k) };
    const hands = shouldersOf(hip, how).map((from, i) => add(from, times([i === 0 ? -0.04 : 0.04, Math.sin(mix(0.9, 0.24, k)), Math.cos(mix(0.9, 0.24, k))], 0.52)));
    return body({ hip, ...how, look: 0.2, hands, elbows: both((s) => [s, -0.4, 0]), feet: both((s) => [s * 0.05, 0.13 + 0.84 * Math.sin(angle), 0.84 * Math.cos(angle)]), knees: both(() => [0, 1, 0]), toes: [1.4 - angle, 1.4 - angle] });
  },
  /** On the back on a reformer that lies along z, its carriage 0.42 high, pushed away from the bar at its foot. */
  reformer(t) {
    const k = wave(t);
    const hip = [0, 0.5, mix(0.42, 0.04, k)];
    return body({ hip, lean: -Math.PI / 2, look: 0.12, hands: both((s) => [s * 0.27, 0.48, hip[2] + 0.02]), elbows: both((s) => [s, 0.1, 0]), feet: both((s) => [s * 0.12, 0.72, 0.84]), knees: both((s) => [s * 0.2, 1, 0]), toes: [-0.9, -0.9], props: { carriage: [[0, 0, hip[2] - 0.3]] } });
  },
  /** The same, both feet in the straps, drawing rounds in the air. */
  straps(t) {
    const a = t * TAU;
    const hip = [0, 0.5, 0.2 + 0.05 * Math.cos(a)];
    const feet = both((s) => [s * (0.17 + 0.13 * Math.sin(a)), 1.12 + 0.12 * Math.cos(a), hip[2] + 0.5]);
    return body({ hip, lean: -Math.PI / 2, look: 0.12, hands: both((s) => [s * 0.27, 0.48, hip[2] + 0.02]), elbows: both((s) => [s, 0.1, 0]), feet, knees: both(() => [0, 1, 0]), toes: [0.7, 0.7], props: { carriage: [[0, 0, hip[2] - 0.3]], cord: feet.map((at, i) => [at, [i === 0 ? -0.3 : 0.3, 0.62, -1.06]]) } });
  },
  /** At an easy walk, a rolled mat under one arm. */
  walk(t) {
    const foot = (s) => {
      const a = (t + (s < 0 ? 0 : 0.5)) * TAU;
      return { at: [s * 0.08, ANKLE + 0.11 * Math.max(0, Math.cos(a)), 0.27 * Math.sin(a)], toe: Math.max(0, -Math.sin(a)) * 0.45 };
    };
    const feet = both(foot);
    const hip = [0, 0.87 + 0.012 * Math.cos(t * TAU * 2), 0];
    const from = shouldersOf(hip, { lean: 0.03 });
    const hold = add(from[1], [0.1, -0.36, 0.1]);
    return body({ hip, lean: 0.03, hands: [add(from[0], [-0.07, -0.47, 0.24 * Math.sin(t * TAU)]), hold], elbows: both((s) => [s * 0.3, -0.4, -1]), feet: feet.map((f) => f.at), toes: feet.map((f) => f.toe), props: { roll: [add(hold, [0.02, 0.06, 0.02])] } });
  },
  /** A trainer's two pads, held up for somebody who boxes. */
  pads(t) {
    const hits = [Math.max(0, -Math.sin(t * TAU)) ** 3, Math.max(0, Math.sin(t * TAU)) ** 3];
    const hip = [0, 0.85, -0.02];
    const hands = both((s) => s).map((s, i) => [s * 0.17, 1.33, 0.4 - 0.07 * hits[i]]);
    return body({ hip, lean: 0.08, hands, elbows: both((s) => [s * 0.6, -1, 0]), feet: [[-0.17, ANKLE, 0.14], [0.17, ANKLE, -0.2]], toes: [0, 0.25], props: { glove: hands.map((at) => ({ at })) } });
  },
  /** Down on the heels beside somebody on the floor, one hand showing. */
  crouch(t) {
    const k = 0.5 + 0.5 * Math.sin(t * TAU);
    const hip = [0, 0.4, -0.18];
    return body({ hip, lean: 0.42, look: -0.1, hands: [[-0.22, 0.5, 0.2], [mix(0.18, 0.1, k), mix(0.5, 0.64, k), 0.52]], elbows: both((s) => [s, -0.6, 0]), feet: [[-0.15, ANKLE, 0.12], [0.15, ANKLE + 0.04, -0.12]], knees: both((s) => [s * 0.5, 0.5, 1]), toes: [0, 0.6] });
  },
  /** Somebody who teaches: one hand on the hip, the other showing. */
  coach(t) {
    const k = 0.5 + 0.5 * Math.sin(t * TAU);
    const hip = [0, 0.9, 0];
    return body({ hip, turn: 0.12 * (k - 0.5), look: 0.05, hands: [[-0.27, 0.98, 0.02], [mix(0.42, 0.3, k), mix(1.2, 1.5, k), 0.4]], elbows: [[-1, -0.1, -0.5], [0.7, -1, 0]], feet: stand(0.16) });
  },
};

/** How long a piece of cord is. */
const CORD = 0.4;

/** How many rounds of each are done in a second: a run is quick, a stretch slow. */
export const PACE = { squat: 0.42, deadlift: 0.4, press: 0.45, bench: 0.45, swing: 0.62, pullup: 0.4, run: 1.45, box: 0.9, jacks: 0.95, lunge: 0.42, pushup: 0.55, tree: 0.16, warrior: 0.16, downdog: 0.16, sit: 0.18, legs: 0.3, bike: 1.2, coach: 0.35, step: 0.62, raise: 0.42, boxjump: 0.36, ropes: 1.5, row: 0.5, plank: 0.3, cobra: 0.16, bridge: 0.34, teaser: 0.26, reformer: 0.34, straps: 0.3, walk: 0.85, pads: 0.9, crouch: 0.3 };

/** How people look: skin, hair, top, legs and shoes. `own` is the business's own colour. */
const SKIN = ['#8D5A3C', '#E3B08C', '#C68A5E', '#5E3B28', '#F0C7A6'];
const HAIR = ['#1E1714', '#5B3A22', '#2A2220', '#140F0D', '#A9713A'];
const TOPS = ['own', '#F7F3EC', 'own', '#2F3138', '#F7F3EC', 'own'];
const LEGS = ['#2F3138', '#3F4654', '#23252B'];
const looks = (i) => ({ skin: SKIN[i % 5], hair: HAIR[(i * 3) % 5], top: TOPS[i % 6], legs: LEGS[i % 3], shoe: i % 2 === 0 ? '#F4F1EA' : 'own', bun: i % 3 === 1, long: i % 4 !== 2 });

/** Puts people's limbs in `into`, by the shape each is drawn with. `person`: `{ x, y, z, turn, size, i }`; `pose` from `EXERCISES`. */
export function dress(into, { x, y = 0, z, turn = 0, size = 1, i = 0 }, pose) {
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  const place = (p) => [x + (p[0] * c + p[2] * s) * size, y + p[1] * size, z + (-p[0] * s + p[2] * c) * size];
  const put = (shape, one) => (into[shape] ??= []).push({ size, ...one });
  const bone = (shape, a, b, tint) => {
    const [p, q] = [place(a), place(b)];
    const d = sub(q, p);
    put(shape, { by: p, turn: Math.atan2(d[0], d[2]), over: Math.acos(Math.max(-1, Math.min(1, d[1] / (long(d) || 1)))), ...(tint === undefined ? {} : { tint }) });
  };
  const look = looks(i);
  const { hip, how, neck, arms, legs, toes, props } = pose;
  const all = { turn: turn + how.turn, over: how.lean, roll: how.roll };
  put('torso', { by: place(hip), ...all, tint: look.top });
  put('hips', { by: place(hip), ...all, tint: look.legs });
  const head = { by: place(neck), turn: all.turn, over: pose.look, roll: how.roll };
  put('head', { ...head, tint: look.skin });
  put(look.bun ? 'bun' : 'hair', { ...head, tint: look.hair });
  for (const { from, mid, end } of arms) {
    bone('arm', from, mid, look.top);
    bone('hand', mid, end, look.skin);
  }
  legs.forEach(({ from, mid, end }, j) => {
    bone('thigh', from, mid, look.legs);
    bone('shin', mid, end, look.long ? look.legs : look.skin);
    put('shoe', { by: place(end), turn, over: toes[j], tint: look.shoe });
  });
  for (const at of props.bar ?? []) put('bar', { by: place(at), turn });
  for (const { at, over } of props.bell ?? []) put('bell', { by: place(at), turn, over });
  for (const { at } of props.dumb ?? []) put('dumb', { by: place(at), turn });
  for (const { at } of props.glove ?? []) put('glove', { by: place(at), turn });
  for (const at of props.grip ?? []) put('grip', { by: place(at), turn });
  for (const at of props.roll ?? []) put('roll', { by: place(at), turn });
  for (const at of props.carriage ?? []) put('carriage', { by: place(at), turn });
  for (const [a, b] of props.rope ?? []) bone('rope', a, b);
  for (const [a, b] of props.cord ?? []) {
    // As many short pieces as it is long, so that one shape makes a cord of any length.
    const n = Math.ceil(long(sub(b, a)) / CORD);
    for (let j = 0; j < n; j++) bone('cord', add(a, times(sub(b, a), j / n)), add(a, times(sub(b, a), (j + 1) / n)));
  }
}
