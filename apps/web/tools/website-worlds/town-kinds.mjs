// WHAT DRIVE'S TOWN HAS FOR EACH KIND OF BUSINESS (Kd, 2026-12-25): who trains where and with what, what lies across the road, what the car
// carries, what turns over the roof. The town round it, the road, the boards and the three cards are everybody's (`drive.mjs`).
//
// `fill(t)` sets a kind's things down. `t.train(what, x, z, turn, how)` puts somebody there; `t.put(x, z, turn, size, make)` a thing;
// `t.round(x, z, r)` and `t.block(...)` say where the car cannot go. Its places: the floor in the middle of the road (x -9.4 to 4.4, z -3.2 to
// 8.2), the yard (13.9 to 25.1, -22.6 to -14.6), the round floor (about 16.4, 23.4), the class floor (21.8 to 30.2, 9.4 to 18.4), the far floor
// (-28.4 to -20.6, 8.6 to 16.4), and inside the building (x -7 to 6, z -29.5 to -22.5).
import * as A from './parts.mjs';
import * as G from './gear.mjs';
const TAU = Math.PI * 2;
/** Everybody is this much bigger than life, so that a visitor sees who trains before they see the car. */
export const P = 1.45;
/** The turn that faces from one place to another. */
const facing = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
/** `at` moved `far` the way `turn` faces and `side` to its left. */
const from = (x, z, turn, far, side = 0) => [x + Math.sin(turn) * far + Math.cos(turn) * side, z + Math.cos(turn) * far - Math.sin(turn) * side];

/** Rows of a class that does one thing together: `list` of [x, z]. */
const together = (t, what, list, turn, how = {}) => list.forEach(([x, z], i) => t.train(what, x, z, turn, {
  phase: 0.012 * i,
  ...how
}));
/** Somebody on a mat. */
const onMat = (t, what, x, z, turn, {
  far = 0,
  across = false,
  name = 'own',
  ...how
} = {}) => {
  t.put(x, z, turn + (across ? Math.PI / 2 : 0), P, (S) => G.mat(S, name, far), `mat${name}${String(far)}`, how.y);
  t.train(what, x, z, turn, how);
};
/** How far on the middle of the mat is, for what lies along it. */
const MAT = {
  plank: -0.3,
  cobra: -0.2,
  downdog: 0.16,
  teaser: 0.06,
  legs: 0.06,
  bridge: -0.12,
  sit: 0.1
};
const mats = (t, what, list, turn, how = {}) => list.forEach(([x, z, n], i) => onMat(t, what, x, z, turn, {
  far: MAT[what] ?? 0,
  name: n ?? ['own', 'sage', 'linen'][i % 3],
  phase: 0.012 * i,
  ...how
}));
/** A trainer and who they train: `far` apart, the trainer at `round` from the way the other faces. */
const pair = (t, what, x, z, turn, {
  coach = 'coach',
  far = 1.9,
  round = 0.7,
  free = false,
  ...how
} = {}) => {
  t.train(what, x, z, turn, {
    free,
    ...how
  });
  const [cx, cz] = from(x, z, turn + round, far);
  t.train(coach, cx, cz, facing(cx, cz, x, z), {
    free,
    phase: 0.3
  });
};
/** People in a ring, facing its middle, or out of it. */
const ringOf = (t, what, [x, z], r, n, {
  out = false,
  y = 0,
  turn = 0,
  mat,
  ...how
} = {}) => {
  for (let i = 0; i < n; i++) {
    const f = turn + i / n * TAU;
    const [px, pz] = [x + Math.sin(f) * r, z + Math.cos(f) * r];
    const look = f + (out ? 0 : Math.PI);
    if (mat) onMat(t, what, px, pz, look, {
      far: MAT[what] ?? 0,
      name: ['own', 'sage', 'linen'][i % 3],
      y,
      free: true,
      phase: 0.02 * i,
      ...how
    });else t.train(what, px, pz, look, {
      y,
      free: true,
      phase: how.phases ? i / n : 0.02 * i
    });
  }
};
const ROUND = [16.4, 23.4];
const CLASS = [[23.6, 12.2], [26.2, 11.4], [28.6, 12.4], [24.8, 15.0], [27.6, 15.2]];
const RUBBER = {
  floor: ['yard', 2, 2],
  track: 'track',
  lines: true,
  posts: 'steel'
};
const BOARDS = {
  floor: ['deck', 1, 3],
  track: 'sand',
  lines: false,
  posts: 'wood'
};
/** Two run with the car; the others go round where the visitor is not yet. */
const RUNNERS = [{
  off: 0.034,
  lane: -1.55
}, {
  off: 0.058,
  lane: 1.55
}, {
  from: 6.2,
  lane: 1.4
}, {
  from: 7.5,
  lane: -1.4
}, {
  from: 9.6,
  lane: 1.4
}, {
  from: 10.8,
  lane: -1.4
}];
/** Out for a walk, a mat under the arm, all the way round. */
const WALKERS = [0.35, 0.62, 2.1, 4.9, 6.1, 7.4, 8.9, 10.6].map((at, i) => ({
  do: 'walk',
  round: at,
  lane: i % 2 === 0 ? -1.45 : 1.45
}));
const loadedBar = (S, half, r, plates) => {
  S.bar([0, 0, -half], [0, 0, half], r * 0.11, 'chrome', {
    seg: 12
  });
  for (const s of [-1, 1]) {
    S.bar([0, 0, s * half * 0.862], [0, 0, s * half * 0.886], r * 0.26, 'chrome', {
      seg: 16
    });
    let at = half * 0.89;
    for (const [name, k, w] of plates) {
      S.bar([0, 0, s * at], [0, 0, s * (at + w)], r * k, name, {
        seg: 34
      });
      at += w + r * 0.02;
    }
    S.bar([0, 0, s * at], [0, 0, s * (at + r * 0.24)], r * 0.13, 'chrome', {
      seg: 14
    });
  }
};
/** Two bars to carry a load on the car's roof, and `make` lying across them along x. */
const onRoof = (make, y = 1.86) => (S) => {
  for (const z of [0.42, -0.86]) {
    S.bar([-0.66, 1.62, z], [0.66, 1.62, z], 0.03, 'black', {
      seg: 8
    });
    for (const s of [-1, 1]) {
      S.bar([s * 0.6, 1.55, z], [s * 0.6, 1.63, z], 0.03, 'black', {
        seg: 6
      });
    }
  }
  S.at(0, y, -0.22, 0, 1, () => make(S));
};
export const TOWN = {
  gym: {
    ...RUBBER,
    runners: RUNNERS,
    gate: (S) => loadedBar(S, 4.2, 1.0, [['own', 1, 0.28], ['iron', 1, 0.24], ['own', 0.68, 0.18]]),
    roof: onRoof((S) => {
      S.bar([0, 0, -1.06], [0, 0, 1.06], 0.028, 'chrome', {
        seg: 8
      });
      for (const s of [-1, 1]) {
        for (const [a, b, r, name] of [[0.66, 0.74, 0.25, 'iron'], [0.75, 0.82, 0.25, 'own'], [0.83, 0.88, 0.185, 'iron']]) {
          S.bar([0, 0, s * a], [0, 0, s * b], r, name, {
            seg: 22
          });
        }
      }
    }),
    sign: (S) => {
      S.lathe(0, 0, 0, [[0.001, 0], [0.12, 0.34], [0.5, 1.02], [0.72, 1.5], [0.75, 1.85], [0.62, 2.25], [0.34, 2.5], [0.001, 2.58]], 'own', {
        seg: 28
      });
    },
    fill(t) {
      const {
        S
      } = t;
      t.put(-2.6, -0.6, 0, P, (q) => t.rig(q));
      for (const x of [-5.2, -2.6, 0]) {
        t.round(x, -0.6, 0.5);
      }
      t.train('pullup', -2.6 - 0.9 * P, -0.6, 0);
      t.train('pullup', -2.6 + 0.9 * P, -0.6, 0, {
        phase: 0.45
      });
      t.put(-7.6, 0.6, 0.35, P, () => A.rack(S, {
        load: null,
        seat: false
      }));
      t.train('squat', -7.45, 1.1, 0.35, {
        phase: 0.4
      });
      t.train('deadlift', 2.6, 1.6, -0.35, {
        phase: 0.15
      });
      t.train('swing', -6.6, 5.6, 0.1);
      t.train('swing', -4.0, 5.9, 0.05, {
        phase: 0.06
      });
      t.train('swing', -1.4, 5.9, 0, {
        phase: 0.03
      });
      t.train('coach', 1.6, 6.2, -1.25);
      for (const [x, z, r, n] of [[-8.6, 4.2, 0.13, 'own'], [-8.2, 3.6, 0.12, 'iron'], [3.6, 4.4, 0.13, 'own']]) {
        t.put(x, z, 0.4, 1.6, () => A.kettlebell(S, 0, 0, r, n));
      }
      t.train('press', 7.9, 5.0, 0.35, {
        phase: 0.25
      });
      t.train('lunge', 13.9, -3.6, 0.7, {
        phase: 0.5
      });
      // The yard.
      t.put(15.9, -20.6, 0.35, P, () => A.rack(S, {
        load: null,
        seat: false
      }));
      t.put(23.0, -20.4, -0.4, P, () => A.rack(S, {
        load: null
      }));
      t.put(19.5, -21.7, 0, 5.2, () => A.kettlebell(S, 0, 0, 0.115, 'own'));
      t.put(23.9, -16.4, -0.9, 1.3, () => A.dumbbellRack(S, 2.0, 3));
      t.put(14.8, -16.1, 0.3, 1.3, () => A.box3(S, 0.5));
      t.bag(20.4, -18.2, 0.2);
      t.train('squat', 15.9 + Math.sin(0.35) * 0.5, -20.6 + Math.cos(0.35) * 0.5, 0.35, {
        free: true
      });
      t.train('bench', 23 - Math.sin(0.4) * 0.35 * P, -20.4 + Math.cos(0.4) * 0.35 * P, -0.4, {
        phase: 0.3,
        free: true
      });
      t.train('swing', 17.5, -16.3, 0.15, {
        phase: 0.1,
        free: true
      });
      t.train('box', 20.35, -17.0, Math.PI + 0.2, {
        free: true
      });
      t.train('lunge', 22.4, -16.0, -0.35, {
        phase: 0.6,
        free: true
      });
      // A boxing ring, a class, and one floor more.
      t.put(...ROUND, 0.5, 1, () => t.ring());
      t.round(...ROUND, 3.7);
      for (const s of [-1, 1]) {
        t.train('box', ROUND[0] + s * 0.72 * Math.cos(0.5), ROUND[1] - s * 0.72 * Math.sin(0.5), 0.5 - s * Math.PI / 2, {
          y: 0.9,
          phase: s < 0 ? 0 : 0.4,
          free: true
        });
      }
      together(t, 'jacks', CLASS, -0.5, {
        free: true
      });
      t.train('coach', 22.6, 17.2, 2.6, {
        free: true
      });
      t.put(-24.5, 11.4, 0.6, P, () => A.rack(S, {
        load: null,
        seat: false
      }));
      t.train('press', -24.1, 12.0, 0.6);
      t.train('deadlift', -26.6, 14.4, 0.9, {
        phase: 0.4
      });
      t.train('pushup', -22.4, 14.8, 0.9, {
        phase: 0.2
      });
      // Inside.
      for (const x of [-6.2, -4.6, -3.0]) {
        t.put(x, -23.6, Math.PI, 1.3, () => A.treadmill(S, true), 'treadmill');
        t.train('run', x, -23.75, 0, {
          y: 0.28,
          phase: 0.2 * x,
          free: true
        });
      }
      t.put(2.8, -25.8, 0, P, () => A.rack(S, {
        load: null,
        seat: false
      }));
      t.train('squat', 2.8, -23.6, 0, {
        phase: 0.2,
        free: true
      });
      t.train('press', 5.2, -23.0, 0, {
        phase: 0.55,
        free: true
      });
      t.put(5.3, -28.6, 0, 1.3, () => A.dumbbellRack(S, 2, 3));
      t.put(-5.1, -28.8, 0, 1.3, () => A.cable(S));
    }
  },
  studio: {
    ...RUBBER,
    floor: ['deck', 1, 3],
    runners: RUNNERS,
    gate: (S) => G.greatDumbbell(S, 4.5, 0.98),
    roof: onRoof((S) => S.at(0, 0.02, 0, 0, 1, () => G.greatDumbbell(S, 0.98, 0.3))),
    sign: (S) => S.at(0, 1.3, 0, Math.PI / 2, 1, () => G.greatDumbbell(S, 1.35, 0.72)),
    fill(t) {
      const {
        S
      } = t;
      // A step class, all of them up at once, before whoever teaches it.
      const steps = [[-7.6, -0.2], [-4.9, -0.6], [-2.2, -0.6], [0.5, -0.2], [-6.3, 3.6], [-3.6, 3.3], [-0.9, 3.6]];
      for (const [x, z] of [...steps, [2.6, 6.4]]) {
        t.put(x, z, x > 2 ? facing(2.6, 6.4, -2, 1) : 0, P, () => G.step(S), 'step');
      }
      together(t, 'step', steps, 0);
      t.train('step', 2.6, 6.4, facing(2.6, 6.4, -2, 1));
      t.train('raise', 7.9, 5.0, 0.35, {
        phase: 0.25
      });
      t.train('lunge', 13.9, -3.6, 0.7, {
        phase: 0.5
      });
      // The yard: light weights.
      t.put(19.5, -21.6, 0, P, () => A.dumbbellRack(S, 2.6, 3));
      t.put(15.6, -21.2, 0.35, 1.3, () => G.ballRack(S, 2.2));
      t.put(23.6, -21.2, -0.35, 1.3, () => G.matShelf(S, 1.7, 4));
      together(t, 'raise', [[17.3, -18.9], [21.4, -18.9], [15.9, -16.4], [22.9, -16.4]], 0.05, {
        free: true
      });
      t.train('raise', 19.3, -16.6, Math.PI, {
        free: true
      });
      // A round floor, a boxing class and a floor of mats.
      t.put(...ROUND, 0, 1, () => G.deck(S, 3.5, 0.34));
      t.round(...ROUND, 3.7);
      ringOf(t, 'jacks', ROUND, 2.05, 4, {
        y: 0.34,
        turn: 0.4,
        out: true
      });
      together(t, 'box', CLASS, -0.5, {
        free: true
      });
      t.train('coach', 22.6, 17.2, 2.6, {
        free: true
      });
      mats(t, 'legs', [[-26.3, 11.0], [-23.2, 11.8], [-25.6, 14.6]], 0.7);
      // Inside: bikes, all ridden.
      for (const [i, x] of [-6.3, -4.6, -2.9, 2.2, 3.9, 5.6].entries()) {
        t.put(x, -24.0, 0, P, () => G.spinBike(S), 'bike');
        t.train('bike', x, -24.0, 0, {
          phase: 0.17 * i,
          free: true
        });
      }
      t.put(-4.6, -28.9, 0, 1.3, () => G.ballRack(S, 2.8));
      t.put(3.9, -28.9, 0, 1.3, () => A.dumbbellRack(S, 2.4, 3));
    }
  },
  crossfit_box: {
    ...RUBBER,
    hold: {
      bar: (S) => G.colourBar(S, 0)
    },
    runners: RUNNERS,
    gate: (S) => loadedBar(S, 4.2, 1.0, [['own', 1, 0.3], ['bumpb', 1, 0.24], ['bumpy', 1, 0.18]]),
    roof: onRoof((S) => S.at(0, 0, 0, Math.PI / 2, 1, () => G.colourBar(S, 0))),
    sign: (S) => S.at(0, 0, 0, Math.PI / 2, 1, () => G.greatPlates(S, 1.3)),
    fill(t) {
      const {
        S
      } = t;
      t.put(-4.4, -1.3, 0, P, () => G.longRig(S, 3, {
        rings: [1]
      }));
      for (const x of [-8.3, -5.7, -3.1, -0.5]) {
        t.round(x, -1.3, 0.5);
      }
      t.train('pullup', -7.0, -1.3, 0);
      t.train('pullup', -1.8, -1.3, 0, {
        phase: 0.45
      });
      for (const [x, z, turn, phase] of [[-6.9, 2.4, 0.15, 0], [-3.7, 2.9, 0.05, 0.42]]) {
        t.put(x, z, turn, P, () => G.jumpBox(S), 'jumpbox');
        t.train('boxjump', x, z, turn, {
          phase
        });
        t.round(...from(x, z, turn, 0.62 * P), 0.7);
      }
      t.train('ropes', 2.4, -1.4, 0.1);
      t.round(...from(2.4, -1.4, 0.1, 2.4 * P), 0.35);
      t.train('deadlift', 0.1, 4.6, -0.2, {
        phase: 0.2
      });
      t.train('swing', -7.4, 6.6, 0.3, {
        phase: 0.1
      });
      t.train('coach', 2.9, 6.6, -1.5);
      t.train('press', 7.9, 5.0, 0.35, {
        phase: 0.25
      });
      t.train('swing', 13.9, -3.6, 0.7, {
        phase: 0.5
      });
      // The yard: rowers, a tyre, and the clock over them.
      for (const [x, z, turn, phase] of [[16.0, -20.0, 0.35, 0], [18.8, -20.3, 0.2, 0.04], [21.6, -20.2, 0.05, 0.02]]) {
        t.put(x, z, turn, P, () => G.rower(S), 'rower');
        t.train('row', x, z, turn, {
          phase,
          free: true
        });
      }
      t.put(19.0, -22.2, 0, P, () => G.timer(S, 2.7));
      t.put(24.0, -21.0, -0.5, 1.3, () => G.wallBalls(S, 1.7));
      t.put(24.1, -17.0, 0, P, () => G.tyre(S));
      t.train('press', 22.0, -16.4, -0.35, {
        phase: 0.3,
        free: true
      });
      t.train('squat', 18.6, -16.2, 0.05, {
        phase: 0.1,
        free: true
      });
      t.train('deadlift', 15.6, -16.3, 0.3, {
        phase: 0.5,
        free: true
      });
      // Thick ropes, all tied down in the middle.
      t.put(...ROUND, 0, 1, () => {
        S.bar([0, 0, 0], [0, 0.5, 0], 0.2, 'steel', {
          seg: 14
        });
        S.bar([0, 0.5, 0], [0, 0.56, 0], 0.26, 'own', {
          seg: 16
        });
      });
      ringOf(t, 'ropes', ROUND, 2.4 * P - 0.1, 4, {
        turn: 0.45,
        phases: true
      });
      t.round(...ROUND, 4);
      together(t, 'swing', CLASS, -0.5, {
        free: true
      });
      t.train('coach', 22.6, 17.2, 2.6, {
        free: true
      });
      t.train('press', -26.4, 11.2, 0.6);
      t.train('deadlift', -23.2, 12.2, 0.9, {
        phase: 0.4
      });
      t.train('pushup', -25.6, 14.8, 0.9, {
        phase: 0.2
      });
      // Inside.
      t.put(3.2, -25.2, 0, P, () => G.longRig(S, 2));
      t.train('pullup', 3.2 - 0.9 * P, -25.2, 0, {
        free: true
      });
      t.train('pullup', 3.2 + 0.9 * P, -25.2, 0, {
        phase: 0.5,
        free: true
      });
      for (const [i, x] of [-6.2, -4.5, -2.8].entries()) {
        t.put(x, -25.0, 0, P, () => G.rower(S), 'rower');
        t.train('row', x, -25.0, 0, {
          phase: 0.03 * i,
          free: true
        });
      }
      t.put(-4.5, -29.0, 0, 1.3, () => G.wallBalls(S, 2.4));
      t.put(3.2, -29.0, 0, 1.4, () => G.plateStack(S, 14));
    }
  },
  yoga_studio: {
    ...BOARDS,
    blossom: '#E9B9BC',
    runners: WALKERS,
    gate: (S) => G.greatRoll(S, 4.3, 0.86),
    roof: onRoof((S) => {
      G.greatRoll(S, 0.86, 0.17);
      for (const s of [-1, 1]) {
        S.at(s * 0.36, -0.03, 0, 0, 1, () => S.bar([0, 0, -0.8], [0, 0, 0.8], 0.14, s < 0 ? 'sage' : 'linen', {
          seg: 18
        }));
      }
    }),
    sign: (S) => S.at(0, 0.5, 0, 0, 1, () => G.lotus(S, 1.35)),
    fill(t) {
      const {
        S
      } = t;
      // One class, all in the same pose, before whoever teaches it.
      mats(t, 'warrior', [[-7.2, -0.6], [-3.4, -1.0], [0.4, -0.6], [-5.3, 3.4], [-1.5, 3.4]], 0, {
        across: true
      });
      onMat(t, 'warrior', 2.4, 6.4, facing(2.4, 6.4, -2, 0), {
        across: true,
        name: 'own'
      });
      for (const [x, z] of [[-8.7, 1.2], [-1.6, 0.6], [2.2, 1.0], [-3.4, 5.0], [0.4, 5.2]]) {
        t.put(x, z, 0.4, 1.7, () => G.block(S), 'block');
      }
      onMat(t, 'tree', 7.9, 5.0, 0.35);
      onMat(t, 'tree', 13.9, -3.6, 0.7, {
        name: 'sage',
        phase: 0.4
      });
      // The yard.
      t.put(19.5, -22.0, 0, 1.35, () => G.matShelf(S, 2.6, 4));
      mats(t, 'downdog', [[15.9, -19.4], [22.6, -19.4, 'linen']], 0.9, {
        free: true
      });
      mats(t, 'tree', [[18.0, -18.7, 'linen'], [20.6, -18.7, 'own']], 0, {
        free: true
      });
      mats(t, 'cobra', [[16.6, -15.9, 'own'], [22.4, -16.0, 'sage']], 0.75, {
        free: true
      });
      onMat(t, 'sit', 19.4, -15.9, 0, {
        far: 0.1,
        name: 'own',
        free: true
      });
      for (const [x, z, n] of [[14.9, -17.3, 'own'], [24.1, -17.6, 'own'], [18.0, -20.6, 'sage']]) {
        t.put(x, z, 0.3, 1.5, () => G.bolster(S, n), `bolster${n}`);
      }
      for (const [x, z] of [[14.8, -21.6], [24.2, -21.6]]) {
        t.put(x, z, x, 1.5, () => A.plant(S, 1.5, 11), 'plantb');
      }
      // A round floor where they sit in a ring.
      t.put(...ROUND, 0, 1, () => G.deck(S, 3.5, 0.3));
      t.round(...ROUND, 3.7);
      ringOf(t, 'sit', ROUND, 2.25, 6, {
        y: 0.3,
        turn: 0.2,
        mat: false
      });
      for (let i = 0; i < 6; i++) {
        const f = 0.2 + i / 6 * TAU;
        t.put(ROUND[0] + Math.sin(f) * 2.25, ROUND[1] + Math.cos(f) * 2.25, 0, 2.1, () => G.cushion(S, i % 2 ? 'sage' : 'own'), `cushion${i % 2}`, 0.3);
      }
      t.put(...ROUND, 0, 2.4, () => G.bowl(S), undefined, 0.3);
      mats(t, 'tree', CLASS, -0.5, {
        free: true
      });
      t.train('coach', 22.6, 17.2, 2.6, {
        free: true
      });
      mats(t, 'downdog', [[-26.4, 11.0], [-23.2, 11.8], [-25.4, 14.6]], 0.7);
      // Inside, under lanterns.
      mats(t, 'sit', [[-6.3, -24.2], [-4.2, -24.2], [2.6, -24.2], [4.7, -24.2], [-5.3, -26.8], [3.6, -26.8]], 0, {
        free: true
      });
      for (const [x, z, d] of [[-5.3, -24.6, 1.5], [-3.2, -27, 1.1], [2.0, -27, 1.2], [3.8, -24.6, 1.6]]) {
        t.put(x, z, 0, 1, () => G.lantern(S, d, 0.42), undefined, 5.3);
      }
      t.put(-0.5, -29.2, 0, 1.4, () => G.matShelf(S, 3.4, 4));
    }
  },
  pilates_studio: {
    ...BOARDS,
    runners: WALKERS,
    gate: (S) => G.greatFoam(S, 4.3, 0.86),
    roof: onRoof((S) => {
      for (const s of [-1, 1]) {
        S.at(s * 0.26, 0, 0, 0, 1, () => G.greatFoam(S, 0.8, 0.2, 1.3));
      }
    }),
    sign: (S) => S.at(0, 1.25, 0, Math.PI / 2, 1, () => G.pilatesRing(S, 1.15, 0.085)),
    fill(t) {
      const {
        S
      } = t;
      const machine = (what, x, z, turn, how = {}) => {
        t.put(x, z, turn, P, () => G.reformer(S, false), 'reformer');
        t.train(what, x, z, turn, how);
        if (!how.free) for (const far of [-1.1, 0.9]) {
          t.round(...from(x, z, turn, far), 0.7);
        }
      };
      [['reformer', -7.3], ['straps', -4.4], ['reformer', -1.5], ['straps', 1.4]].forEach(([what, x], i) => machine(what, x, 0.4, 0.55, {
        phase: 0.03 * i
      }));
      mats(t, 'teaser', [[-6.6, 5.4], [-3.5, 5.7], [-0.4, 5.6]], 0.95);
      t.train('coach', 2.7, 6.4, -1.3);
      onMat(t, 'plank', 8.0, 5.2, 1.0, {
        far: -0.3
      });
      t.train('raise', 13.9, -3.6, 0.7, {
        phase: 0.5
      });
      // The yard.
      machine('straps', 16.6, -19.6, 0.75, {
        free: true
      });
      machine('reformer', 20.4, -19.8, 0.75, {
        free: true,
        phase: 0.3
      });
      mats(t, 'bridge', [[15.8, -16.3], [19.2, -16.2, 'linen']], 0.95, {
        free: true
      });
      t.train('coach', 22.9, -17.0, -0.9, {
        free: true
      });
      t.put(24.0, -21.2, -0.4, 1.3, () => G.ballRack(S, 2.2));
      t.put(18.7, -22.2, 0, 1.4, () => G.barrel(S));
      // A round floor, a class, and one floor more.
      t.put(...ROUND, 0, 1, () => G.deck(S, 3.5, 0.3));
      t.round(...ROUND, 3.7);
      ringOf(t, 'teaser', ROUND, 2.0, 5, {
        y: 0.3,
        turn: 0.3,
        mat: true
      });
      mats(t, 'bridge', CLASS, 0.6, {
        free: true
      });
      t.train('coach', 22.6, 17.2, 2.6, {
        free: true
      });
      mats(t, 'plank', [[-26.2, 11.4], [-23.0, 12.2], [-25.2, 15.0]], 0.8);
      // Inside.
      for (const [i, x] of [-6.2, -4.3, -2.4, 2.4, 4.6].entries()) {
        machine(i % 2 ? 'straps' : 'reformer', x, -24.8, 0, {
          free: true,
          phase: 0.05 * i
        });
      }
      t.put(-4.4, -29.0, 0, 1.3, () => G.ballRack(S, 3.0));
      t.put(3.6, -29.1, 0, 1.4, () => G.matShelf(S, 2.6, 4));
    }
  },
  personal_trainer: {
    ...RUBBER,
    // Two by two: a trainer beside whoever they train.
    runners: [{
      off: 0.034,
      lane: -2
    }, {
      off: 0.04,
      lane: -1.25
    }, {
      from: 6.4,
      lane: 2
    }, {
      from: 6.47,
      lane: 1.25
    }, {
      from: 9.8,
      lane: -2
    }, {
      from: 9.87,
      lane: -1.25
    }],
    gate: (S) => G.greatDumbbell(S, 4.5, 0.98),
    roof: onRoof((S) => S.at(0, 0.02, 0, 0, 1, () => G.greatDumbbell(S, 0.98, 0.3))),
    sign: (S) => S.at(0, 0, 0, Math.PI / 2, 1, () => G.stopwatch(S, 1.15)),
    fill(t) {
      const {
        S
      } = t;
      t.put(-7.2, -0.6, 0.3, P, () => A.rack(S, {
        load: null,
        seat: false
      }));
      pair(t, 'squat', -6.95, 0.1, 0.3, {
        round: 0.9,
        far: 2.2
      });
      t.put(-2.0, -2.2, 0, P, () => A.dumbbellRack(S, 2.4, 3));
      t.round(-2.9, -2.2, 0.9);
      t.round(-1.1, -2.2, 0.9);
      pair(t, 'box', 0.4, 1.0, 0.95, {
        coach: 'pads',
        far: 1.6,
        round: 0
      });
      onMat(t, 'plank', -6.0, 6.0, 0.95, {
        far: -0.3
      });
      t.train('crouch', ...from(-6.0, 6.0, 0.95, 0.5, -1.35), facing(...from(-6.0, 6.0, 0.95, 0.5, -1.35), -6.0, 6.0), {
        phase: 0.3
      });
      pair(t, 'lunge', -0.6, 5.7, 0.2, {
        round: 1.1,
        far: 2.0,
        phase: 0.2
      });
      t.put(3.4, -1.6, 0.4, 1.5, () => G.bigBall(S, 0.36), 'bigball');
      t.put(-8.8, 3.2, 0.4, 1.6, () => A.kettlebell(S, 0, 0, 0.13, 'own'));
      pair(t, 'raise', 7.4, 5.2, 0.35, {
        round: 1.2,
        far: 1.7
      });
      t.train('lunge', 13.9, -3.6, 0.7, {
        phase: 0.5
      });
      // The yard.
      t.put(23.0, -20.4, -0.4, P, () => A.rack(S, {
        load: null
      }));
      t.train('bench', 23 - Math.sin(0.4) * 0.35 * P, -20.4 + Math.cos(0.4) * 0.35 * P, -0.4, {
        free: true
      });
      t.train('coach', 20.9, -19.0, 1.5, {
        free: true,
        phase: 0.2
      });
      t.put(16.2, -21.4, 0.3, P, () => A.cable(S));
      pair(t, 'deadlift', 16.0, -17.0, 0.3, {
        free: true,
        round: 0.75,
        far: 2.6
      });
      onMat(t, 'bridge', 20.6, -16.2, 0.95, {
        far: -0.12,
        free: true
      });
      t.train('crouch', ...from(20.6, -16.2, 0.95, 0.1, -1.3), facing(...from(20.6, -16.2, 0.95, 0.1, -1.3), 20.6, -16.2), {
        free: true
      });
      t.put(24.1, -16.9, 0.3, 1.5, () => G.bigBall(S, 0.36), 'bigball');
      // A round floor to stretch on, and two floors more.
      t.put(...ROUND, 0, 1, () => G.deck(S, 3.5, 0.3));
      t.round(...ROUND, 3.7);
      onMat(t, 'cobra', ROUND[0] - 0.9, ROUND[1] + 0.2, 0.9, {
        far: -0.2,
        y: 0.3,
        free: true
      });
      t.train('crouch', ROUND[0] + 1.0, ROUND[1] + 0.9, facing(ROUND[0] + 1.0, ROUND[1] + 0.9, ROUND[0] - 0.7, ROUND[1] + 0.3), {
        y: 0.3,
        free: true
      });
      pair(t, 'swing', 24.2, 12.6, -0.4, {
        free: true,
        round: -0.8
      });
      pair(t, 'step', 27.6, 14.6, -0.5, {
        free: true,
        round: -0.9
      });
      t.put(27.6, 14.6, -0.5, P, () => G.step(S), 'step');
      t.put(-25.6, 11.0, 0.6, P, () => A.rack(S, {
        load: null,
        seat: false
      }));
      pair(t, 'press', -25.2, 11.7, 0.6, {
        round: 0.9,
        far: 2.3
      });
      // Inside: a private room.
      t.put(-5.6, -23.6, Math.PI, 1.3, () => A.treadmill(S, true), 'treadmill');
      t.train('run', -5.6, -23.75, 0, {
        y: 0.28,
        free: true
      });
      t.train('coach', -3.7, -23.6, -1.4, {
        free: true
      });
      t.put(3.6, -24.6, 0.5, P, () => G.couch(S));
      t.train('coach', 5.6, -24.0, -1.5, {
        free: true,
        phase: 0.5
      });
      t.put(-4.4, -28.9, 0, 1.3, () => A.dumbbellRack(S, 2.4, 3));
      t.put(4.4, -29.2, 0, P, () => G.rungs(S, 1.2));
    }
  }
};
