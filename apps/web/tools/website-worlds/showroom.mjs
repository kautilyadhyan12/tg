// SHOWROOM: the front door, the reception, a passage with the business's photos, the training floor, the lounge at its end.
import { Scene } from './mesh.mjs';
import * as A from './parts.mjs';
import * as G from './gear.mjs';
import { HALL } from './showroom-kinds.mjs';
const UP = [0, 1, 0];
/** A wall from `a` to `b` ([x, z]), seen from the side where `a` is on the left; `holes`: [from, to, low, high] along it. */
function wall(S, a, b, h, name, holes = [], {
  fine = 12,
  low = 0
} = {}) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const d = [(b[0] - a[0]) / long, 0, (b[1] - a[1]) / long];
  const put = (s, e, y0, y1) => {
    if (e - s > 0.001 && y1 - y0 > 0.001) S.flat([a[0] + d[0] * s, y0, a[1] + d[2] * s], [d[0] * (e - s), 0, d[2] * (e - s)], [0, y1 - y0, 0], name, {
      fine
    });
  };
  let at = 0;
  for (const [s, e, y0, y1] of [...holes].sort((p, q) => p[0] - q[0])) {
    put(at, s, low, h);
    put(s, e, low, y0);
    put(s, e, y1, h);
    at = e;
  }
  put(at, long, low, h);
}
const floor = (S, x0, z0, x1, z1, y, name, o) => S.flat([x0, y, z0], [0, 0, z1 - z0], [x1 - x0, 0, 0], name, o);
const above = (S, x0, z0, x1, z1, y, name, o) => S.flat([x0, y, z0], [x1 - x0, 0, 0], [0, 0, z1 - z0], name, o);
/** A line of light let into a ceiling. */
const line = (S, x, y, z, w, d, strong = 26) => {
  S.box(x, y - 0.012, z, w, 0.024, d, 'warm', {
    edge: 0
  });
  S.light([x - w / 2, y - 0.03, z - d / 2], [w, 0, 0], [0, 0, d], [strong, strong * 0.86, strong * 0.68]);
};
export function showroom(kind = 'gym') {
  const K = HALL[kind];
  const [ground, grain, rep, shine = 0] = K.floor;
  const S = G.materials(A.materials(new Scene()));
  // Outside: the pavement and the front.
  floor(S, -11, 0, 11, 11, 0, 'paving', {
    tex: 3,
    rep: 2.4,
    fine: 7
  });
  wall(S, [-11, 0], [11, 0], 5, 'facade', [[6.1, 9.2, 0.25, 2.95], [9.7, 12.3, 0, 2.95], [12.8, 15.9, 0.25, 2.95]], {
    fine: 9
  });
  S.light([-11, 9, 1], [22, 0, 0], [0, 0, 13], [0.62, 0.66, 0.72]);
  S.light([-14, 0, 15], [0, 9, 0], [28, 0, 0], [0.5, 0.51, 0.54]);
  for (const [x0, x1] of [[-4.9, -1.8], [1.8, 4.9]]) {
    const w = x1 - x0;
    const n = 2;
    for (let i = 0; i <= n; i++) {
      S.box(x0 + w * i / n, 1.6, -0.1, 0.06, 2.7, 0.1, 'steel', {
        step: 0.7
      });
    }
    for (const y of [0.28, 2.05, 2.92]) {
      S.box((x0 + x1) / 2, y, -0.1, w, 0.06, 0.1, 'steel');
    }
    S.box((x0 + x1) / 2, 0.24, 0.0, w + 0.1, 0.04, 0.34, 'white');
  }
  for (const x of [-1.27, 1.27]) {
    S.box(x, 1.48, -0.1, 0.08, 2.96, 0.14, 'steel');
  }
  S.box(0, 2.9, -0.1, 2.6, 0.1, 0.14, 'steel');
  // The awning in the business's colour, and a lamp each side of the door.
  S.box(0, 3.02, 0.62, 3.6, 0.09, 1.25, 'own', {
    edge: 0.012,
    step: 0.35
  });
  S.box(0, 2.985, 1.235, 3.6, 0.17, 0.03, 'own', {
    step: 0.35
  });
  for (const x of [-1.45, 1.45]) {
    S.box(x, 2.1, 0.07, 0.1, 0.34, 0.1, 'black');
    S.box(x, 1.915, 0.07, 0.07, 0.02, 0.07, 'warm', {
      edge: 0
    });
  }
  S.like('plant2', -2.4, 0, 1.0, 6.14, 1.140, () => A.plant(S, 1.7, 3));
  S.like('plant0', 2.4, 0, 1.0, 1.56, 1.140, () => A.plant(S, 1.7, 1));
  S.like('seat', 4.9, 0, 0.75, 0, 1, () => A.seatBench(S, 1.9));
  S.box(0, 0.012, 1.0, 2.3, 0.024, 1.3, 'dark', {
    edge: 0.005
  });

  // The reception.
  const R = {
    x0: -5,
    x1: 5,
    z: -8,
    h: 3.5
  };
  floor(S, R.x0, R.z, R.x1, 0, 0, 'stone', {
    tex: 3,
    rep: 2.4,
    fine: 14,
    shine: 0.3
  });
  above(S, R.x0, R.z, R.x1, 0, R.h, 'plaster', {
    fine: 7
  });
  wall(S, [-5, 0], [-5, -8], R.h, 'plaster');
  wall(S, [5, -8], [5, 0], R.h, 'plaster');
  wall(S, [-5, -8], [5, -8], R.h, 'plaster', [[0.8, 4.2, 0, 2.7]]);
  wall(S, [5, 0], [-5, 0], R.h, 'plaster', [[0, 3.2, 0.25, 2.95], [3.7, 6.3, 0, 2.95], [6.8, 10, 0.25, 2.95]]);
  for (const [x0, x1] of [[1.8, 5], [-1.3, 1.3], [-5, -1.8]]) {
    S.light([x1, 0.26, -0.16], [x0 - x1, 0, 0], [0, 2.66, 0], [1.7, 1.7, 1.65], 2);
  }
  S.at(2.15, 0, -7.93, 0, 1, () => A.slats(S, 4.5, 3.0));
  S.box(2.15, 3.06, -7.86, 4.6, 0.05, 0.2, 'oak');
  S.box(2.15, 3.03, -7.8, 4.4, 0.012, 0.03, 'warm', {
    edge: 0
  });
  S.light([-0.05, 3.01, -7.78], [4.4, 0, 0], [0, 0, 0.05], [34, 26, 17]);
  S.at(2.05, 0, -5.75, 0, 1, () => A.desk(S));
  S.light([0.5, 0.98, -5.33], [3.1, 0, 0], [0, 0, 0.03], [30, 23, 15]);
  S.like('plant2', 4.45, 0, -7.35, 3.40, 1.184, () => A.plant(S, 1.7, 3));
  S.like('plant1', -4.4, 0, -0.75, 0.52, 1.035, () => A.plant(S, 1.7, 2));
  S.like('seat', -4.62, 0, -4.2, Math.PI / 2, 1, () => A.seatBench(S, 1.9));
  S.at(4.3, 0, -2.6, -Math.PI / 2, 1, () => A.sofa(S, 2.0));
  S.at(3.1, 0, -2.6, 0, 1, () => A.table(S));
  for (const x of [1.0, 2.05, 3.1]) {
    S.like('pendant1.05', x, R.h, -5.6, 0, 1, () => A.pendant(S, 1.05, 0.17));
  }
  for (const x of [1.0, 2.05, 3.1]) {
    S.light([x - 0.08, 2.24, -5.68], [0.16, 0, 0], [0, 0, 0.16], [22, 17, 11]);
  }
  for (const z of [-2.2, -4.4, -6.6]) {
    line(S, -2.4, R.h, z, 2.6, 0.07);
  }
  line(S, 2.4, R.h, -2.2, 2.6, 0.07);

  // The passage, whose walls carry the photos.
  const Q = {
    x0: -4.2,
    x1: -0.8,
    z0: -13.4,
    z1: -8,
    h: 2.7
  };
  floor(S, Q.x0, Q.z0, Q.x1, Q.z1, 0, 'stone', {
    tex: 3,
    rep: 2.4,
    fine: 14,
    shine: 0.3
  });
  above(S, Q.x0, Q.z0, Q.x1, Q.z1, Q.h, 'plaster', {
    fine: 9
  });
  wall(S, [Q.x0, Q.z1], [Q.x0, Q.z0], Q.h, 'plaster', [], {
    fine: 16
  });
  wall(S, [Q.x1, Q.z0], [Q.x1, Q.z1], Q.h, 'plaster', [], {
    fine: 16
  });
  for (const [x, turn] of [[Q.x0 + 0.28, 0], [Q.x1 - 0.28, 0]]) {
    S.box(x, Q.h - 0.012, -10.7, 0.05, 0.024, 4.9, 'warm', {
      edge: 0
    });
    S.light([x - 0.03, Q.h - 0.03, -13.15], [0.06, 0, 0], [0, 0, 4.9], [30, 24.5, 17]);
    void turn;
  }
  for (const x of [Q.x0 + 0.012, Q.x1 - 0.012]) {
    S.box(x, 0.05, -10.7, 0.02, 0.1, 5.4, 'oak2');
  }
  for (const z of [Q.z1 - 0.02, Q.z0 + 0.02]) {
    S.box(-2.5, Q.h - 0.02, z, 3.4, 0.05, 0.1, 'oak');
  }

  // The training floor, its windows on the right.
  const H = {
    x0: -7,
    x1: 8,
    z0: -30,
    z1: -13.4,
    h: 4.4
  };
  floor(S, H.x0, -25.4, H.x1, H.z1, 0, ground, {
    tex: grain,
    rep,
    fine: 13,
    shine
  });
  floor(S, H.x0, H.z0, H.x1, -25.4, 0, 'stone', {
    tex: 3,
    rep: 2.4,
    fine: 13,
    shine: 0.3
  });
  above(S, H.x0, H.z0, H.x1, H.z1, H.h, 'ceiling', {
    fine: 6
  });
  wall(S, [H.x0, H.z1], [H.x0, H.z0], H.h, 'plaster', [], {
    fine: 9
  });
  wall(S, [H.x0, H.z0], [H.x1, H.z0], H.h, 'plaster', [], {
    fine: 11
  });
  wall(S, [H.x1, H.z1], [H.x0, H.z1], H.h, 'plaster', [[8.8, 12.2, 0, 2.7]], {
    fine: 9
  });
  const bays = [[-29.4, -24.6], [-23.8, -19.2], [-18.4, -14]];
  wall(S, [H.x1, H.z0], [H.x1, H.z1], H.h, 'plaster2', bays.map(([a, b]) => [a - H.z0, b - H.z0, 0.35, 4.0]), {
    fine: 10
  });
  for (const [a, b] of bays) {
    const n = 4;
    for (let i = 0; i <= n; i++) {
      S.box(H.x1 + 0.06, 2.175, a + (b - a) * i / n, 0.09, 3.65, 0.055, 'steel', {
        step: 0.8
      });
    }
    for (const y of [0.36, 1.55, 2.75, 3.98]) {
      S.box(H.x1 + 0.06, y, (a + b) / 2, 0.09, 0.055, b - a, 'steel');
    }
    S.light([H.x1 + 0.12, 0.36, b], [0, 3.62, 0], [0, 0, a - b], [4.6, 4.5, 3.8], 2);
    S.box(H.x1 - 0.03, 0.34, (a + b) / 2, 0.24, 0.03, b - a, 'oak');
    S.box(H.x1 + 0.3, 2.2, a, 0.6, 4, 0.02, 'plaster2', {
      edge: 0
    });
    S.box(H.x1 + 0.3, 2.2, b, 0.6, 4, 0.02, 'plaster2', {
      edge: 0
    });
  }
  S.mark('more', {
    frame: S.id('black'),
    trees: {
      x: H.x1 + 4,
      y: [-2, 8.5],
      z: [-36, -8]
    },
    air: [-0.05, -10.5],
    bright: 1.15
  });
  for (const z of [-17.4, -21.4, -25.4]) {
    S.box(0.5, H.h - 0.17, z, 15, 0.34, 0.3, 'beam', {
      step: 0.8,
      edge: 0
    });
  }
  S.box(-1.2, H.h - 0.11, -21.7, 0.24, 0.22, 16.6, 'beam', {
    step: 0.8,
    edge: 0
  });
  for (const z of [-15.4, -19.4, -23.4, -27.6]) {
    for (const x of [-4.2, 2.6]) {
      line(S, x, H.h - 0.05, z, 3.4, 0.12, 62);
    }
  }
  // What it trains with, each kind's own (`showroom-kinds.mjs`).
  K.fill({
    S,
    put: (x, z, turn, size, make, key, y = 0) => key === undefined ? S.at(x, y, z, turn, size, () => make(S)) : S.like(key, x, y, z, turn, size, () => make(S))
  });
  // The lounge at the end, before a wall in the business's colour.
  S.box(3.6, 1.6, -29.95, 7.0, 3.2, 0.06, 'ownwall', {
    edge: 0.01,
    step: 0.3
  });
  S.box(3.6, 3.23, -29.86, 7.1, 0.05, 0.24, 'oak');
  S.light([0.2, 3.19, -29.8], [6.8, 0, 0], [0, 0, 0.05], [30, 24, 16]);
  S.box(3.6, 3.2, -29.8, 6.8, 0.012, 0.04, 'warm', {
    edge: 0
  });
  S.box(3.7, 0.008, -27.7, 4.6, 0.016, 3.0, 'rug', {
    step: 0.3,
    edge: 0.004
  });
  S.at(3.7, 0, -29.1, 0, 1, () => A.sofa(S, 2.5));
  S.like('chair', 5.75, 0, -27.7, -1.25, 1, () => A.armchair(S, 'cloth2'));
  S.like('chair', 1.65, 0, -27.7, 1.25, 1, () => A.armchair(S, 'cloth2'));
  S.at(3.7, 0, -27.5, 0, 1, () => {
    A.table(S, 0.48);
    S.like('plant1', 0.1, 0.42, 0, 2.46, 0.207, () => A.plant(S, 1.7, 2));
  });
  S.like('plant2', 7.2, 0, -29.3, 4.16, 1.300, () => A.plant(S, 1.7, 3));
  S.like('plant0', 0.1, 0, -29.3, 5.86, 1.129, () => A.plant(S, 1.7, 1));
  for (const x of [2.9, 3.7, 4.5]) {
    S.like('pendant1.75', x, H.h, -27.6, 0, 1, () => A.pendant(S, 1.75, 0.19));
  }
  S.at(-4.4, 0, -29.7, 0, 1, () => A.lockers(S, 10));
  S.like('seat', -4.4, 0, -28.4, 0, 1, () => A.seatBench(S, 1.9));

  // The doors, which slide apart.
  for (const [name, x] of [['doorL', -0.62], ['doorR', 0.62]]) {
    S.layer(name, () => {
      for (const dx of [-0.58, 0.58]) {
        S.box(x + dx, 1.42, -0.12, 0.05, 2.8, 0.05, 'steel', {
          step: 0.7
        });
      }
      for (const y of [0.05, 2.8]) {
        S.box(x, y, -0.12, 1.2, 0.07, 0.05, 'steel');
      }
      S.bar([x - Math.sign(x) * 0.42, 0.85, -0.04], [x - Math.sign(x) * 0.42, 1.55, -0.04], 0.017, 'oak', {
        seg: 8
      });
    });
  }
  // Photos: the middle of each, which way it faces, and the most it may take.
  const hung = (x, y, z, n, w, h) => ({
    at: [x, y, z],
    n,
    w,
    h
  });
  S.mark('photos', [hung(Q.x1, 1.52, -12.2, [-1, 0, 0], 1.45, 1.45), hung(Q.x1, 1.52, -10.45, [-1, 0, 0], 1.45, 1.45), hung(Q.x0, 1.52, -9.5, [1, 0, 0], 1.45, 1.45), hung(Q.x0, 1.52, -11.8, [1, 0, 0], 1.6, 1.45), hung(5, 1.95, -2.6, [-1, 0, 0], 1.9, 1.35), hung(5, 1.75, -5.2, [-1, 0, 0], 1.6, 1.5), hung(-5, 1.8, -3.1, [1, 0, 0], 1.6, 1.5), hung(-5, 1.8, -5.4, [1, 0, 0], 1.6, 1.5), hung(H.x0, 2.0, -25.6, [1, 0, 0], 1.7, 1.6), hung(H.x0, 2.0, -27.6, [1, 0, 0], 1.7, 1.6)]);
  S.mark('names', [{
    at: [0, 3.86, 0.03],
    n: [0, 0, 1],
    w: 6.4,
    h: 1.15,
    say: 'dark'
  }, {
    at: [2.15, 2.2, -7.88],
    n: [0, 0, 1],
    w: 3.7,
    h: 0.95,
    say: 'light'
  }, {
    at: [3.6, 2.1, -29.9],
    n: [0, 0, 1],
    w: 5.6,
    h: 1.0,
    say: 'on'
  }]);
  S.mark('probes', {
    front: [0, 1.7, 4],
    reception: [-0.4, 1.7, -3.6],
    hall: [0, 1.7, -20]
  });
  S.mark('spots', Object.fromEntries(S.marks.photos.map((p, i) => [`photo${i}`, [p.at[0] + p.n[0] * 0.04, p.at[1], p.at[2] + p.n[2] * 0.04, ...p.n]])));
  return S;
}
