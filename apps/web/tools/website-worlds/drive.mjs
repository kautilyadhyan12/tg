// DRIVE: a small town on the page's own paper, a track round it, the business's building, its photos on boards along the track, a gate, a yard.
// What each kind of business has in it is `town-kinds.mjs`.
import { Scene, V, dice } from './mesh.mjs';
import * as A from './parts.mjs';
import * as G from './gear.mjs';
import { TOWN, P } from './town-kinds.mjs';
import { EXERCISES, dress } from '../../src/pages/websitePeople.js';
import { lightUp } from './trace.mjs';
const TAU = Math.PI * 2;
/** The road: a loop through these places ([x, z]), driven in this order. */
export const WAY = [[0.5, 33], [2.5, 22], [12, 13], [19, 2], [13.5, -9.5], [0, -14.5], [-14, -12.5], [-21, -2], [-17.5, 11], [-12.5, 22], [-11, 32.5], [-5.2, 38.4]];
const N = WAY.length;
/** The road at `t`, 0 to 1 once round: where it is and which way it goes. */
export function roadAt(t) {
  const u = (t % 1 + 1) % 1 * N;
  const i = Math.floor(u);
  const f = u - i;
  const p = [-1, 0, 1, 2].map((k) => WAY[(i + k + N) % N]);
  const at = (a) => 0.5 * (2 * p[1][a] + (p[2][a] - p[0][a]) * f + (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * f * f + (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * f ** 3);
  const by = (a) => 0.5 * (p[2][a] - p[0][a] + 2 * (2 * p[0][a] - 5 * p[1][a] + 4 * p[2][a] - p[3][a]) * f + 3 * (3 * p[1][a] - p[0][a] - 3 * p[2][a] + p[3][a]) * f * f);
  const [dx, dz] = [by(0), by(1)];
  const l = Math.hypot(dx, dz);
  return {
    x: at(0),
    z: at(1),
    dx: dx / l,
    dz: dz / l
  };
}
const WIDE = 2.35;
const nearRoad = (x, z) => {
  let best = Infinity;
  for (let i = 0; i < 240; i++) {
    const r = roadAt(i / 240);
    best = Math.min(best, Math.hypot(r.x - x, r.z - z));
  }
  return best;
};
function colours(S, kind = 'gym') {
  A.materials(S);
  G.materials(S);
  S.mat('deck', '#D8B48C').mat('sand', '#E2CFAC');
  return S.mat('paper', '#E7EEEA').mat('track', '#A65B45').mat('canvas', '#EFEBE3').mat('skin', '#C68A5E').mat('rope', '#F7F3EC').mat('road', '#6B7076').mat('kerb', '#FBFAF6').mat('line', '#FFFFFF').mat('grass', '#A9CC8B').mat('grass2', '#97BF79').mat('plaza', '#DDD6CB').mat('yard', '#58595E').mat('water', '#8CC7D6', {
    gloss: 0.9
  }).mat('crown', '#6FA857').mat('crown2', TOWN[kind].blossom ?? '#8BBF63').mat('crown3', '#4F8F52').mat('trunk', '#8A6446').mat('wall1', '#F5EFE6').mat('wall2', '#EBDCC8').mat('wall3', '#D9E4E2').mat('roof1', '#B9694A').mat('roof2', '#6C7F86').mat('roof3', '#D9A25C').mat('glass', '#5E8792', {
    gloss: 1
  }).mat('wood', '#B98552').mat('red', '#D94A3A', {
    glow: 0.5
  }).mat('lamp', '#FFF1CC', {
    glow: 1.4
  }).mat('rubberwheel', '#2B2B2F', {
    gloss: 0.1
  }).mat('cloud', '#FFFFFF', {
    glow: 0.12
  }).mat('hq', '#E9D9C3').mat('stonegrey', '#BDBBB4');
}

/** Where people train on a floor of their own: no tree stands there. */
const FLOORS = [[-9.6, -3.4, 4.6, 8.4], [21.6, 9.2, 30.4, 18.6], [-28.6, 8.4, -20.4, 16.6], [12.6, 19.6, 20.2, 27.2]];
export function town(kind = 'gym') {
  const K = TOWN[kind];
  const [ground, grain, rep] = K.floor;
  const S = colours(new Scene(), kind);
  const r = dice(77);
  const blocks = [];
  const people = [];
  const round = (x, z, rad) => blocks.push([x, z, rad]);
  /** Somebody training, facing `turn`; `free`: on something nobody can drive into already. */
  const trains = (what, x, z, turn = 0, {
    y = 0,
    phase = 0,
    free = false
  } = {}) => {
    people.push({
      do: what,
      x: +x.toFixed(2),
      z: +z.toFixed(2),
      turn: +turn.toFixed(3),
      ...(y ? {
        y
      } : {}),
      ...(phase ? {
        phase: +phase.toFixed(3)
      } : {})
    });
    if (!free) round(x, z, 0.8);
  };
  // The paper it all stands on, whose light is in the light picture; the road, the grass and the squares lie on it.
  S.flat([-36, 0, -44], [0, 0, 92], [74, 0, 0], 'paper', {
    fine: 8
  });
  S.surfaces[0].paper = true;
  S.sheets = [];
  const sheet = (y, pts, idx, name, o = {}) => S.sheets.push({
    y,
    pts,
    idx,
    mat: S.id(name),
    tex: 0,
    rep: 2,
    ...o
  });
  const strip = (y, half, name, from = 0, to = 1, n = 260, side = 0) => {
    const pts = [];
    const idx = [];
    for (let i = 0; i <= n; i++) {
      const q = roadAt(from + (to - from) * i / n);
      const [nx, nz] = [-q.dz, q.dx];
      pts.push([q.x + nx * (side + half), q.z + nz * (side + half)], [q.x + nx * (side - half), q.z + nz * (side - half)]);
      if (i < n) idx.push(i * 2, i * 2 + 3, i * 2 + 1, i * 2, i * 2 + 2, i * 2 + 3);
    }
    sheet(y, pts, idx, name);
  };
  const blob = (x, z, a, b, name, seed, y = 0.008) => {
    const q = dice(seed);
    const w = [0, 1, 2].map(() => [q() * 0.12, q() * TAU]);
    const pts = [[x, z]];
    const idx = [];
    const n = 48;
    for (let i = 0; i < n; i++) {
      const f = i / n * TAU;
      const k = 1 + w.reduce((s, [m, o], j) => s + m * Math.sin(f * (j + 2) + o), 0);
      pts.push([x + Math.cos(f) * a * k, z + Math.sin(f) * b * k]);
      idx.push(0, 1 + (i + 1) % n, 1 + i);
    }
    sheet(y, pts, idx, name);
  };
  const square = (x0, z0, x1, z1, name, y, o) => sheet(y, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], [0, 2, 1, 0, 3, 2], name, o);
  blob(0, 1, 13, 9.5, 'grass', 3);
  blob(-25, 6, 7, 13, 'grass', 4);
  blob(27.5, 9, 5.5, 12, 'grass', 5);
  blob(-2, -28, 20, 10, 'grass', 6, 0.006);
  blob(-24, -20, 8, 7, 'grass2', 7, 0.009);
  blob(27, 29, 7, 8, 'grass', 8);
  blob(-16, 33, 6, 7, 'grass', 9);
  blob(21, -20, 10, 7.5, 'grass2', 10, 0.009);
  strip(0.019, WIDE + 0.38, 'kerb');
  strip(0.024, WIDE, K.track);
  if (K.lines) {
    for (const side of [-WIDE + 0.13, -0.78, 0.78, WIDE - 0.13]) {
      strip(0.032, 0.05, 'line', 0, 1, 200, side);
    }
    strip(0.033, 2.2, 'line', 0.0955, 0.097, 1);
    strip(0.033, 2.2, 'line', 0.0985, 0.1, 1);
  }
  square(-9, -21.5, 8, -17.2, 'plaza', 0.012, {
    tex: 3,
    rep: 2.4
  });
  square(-8, -30.5, 7, -21.5, ground, 0.013, {
    tex: grain,
    rep
  });
  square(-1.6, -17.3, 1.6, -16.6, 'plaza', 0.0125);
  square(13.9, -22.6, 25.1, -14.6, ground, 0.014, {
    tex: grain,
    rep
  });
  square(-9.6, -3.4, 4.6, 8.4, 'kerb', 0.013);
  square(-9.4, -3.2, 4.4, 8.2, ground, 0.016, {
    tex: grain,
    rep
  });
  square(21.6, 9.2, 30.4, 18.6, 'kerb', 0.013);
  square(21.8, 9.4, 30.2, 18.4, ground, 0.016, {
    tex: grain,
    rep
  });
  square(-28.6, 8.4, -20.4, 16.6, 'kerb', 0.013);
  square(-28.4, 8.6, -20.6, 16.4, ground, 0.016, {
    tex: grain,
    rep
  });
  const tree = (x, z, size = 1, kind = 0, many = 1) => {
    const seed = kind === 1 ? 0 : 1 + many % 5;
    round(x, z, 0.45 * size);
    S.like(`tree${String(seed)}`, x, 0, z, many, size, () => {
      const q = dice(seed * 31 + 5);
      S.bar([0, 0, 0], [0.04, 1.3, 0], 0.13, 'trunk', {
        r2: 0.09,
        seg: 7
      });
      if (kind === 1) for (let k = 0; k < 3; k++) {
        S.bar([0, 0.8 + k * 0.85, 0], [0, 2.3 + k * 0.85, 0], 1.12 - k * 0.27, 'crown3', {
          r2: 0.02,
          seg: 9,
          caps: k === 0
        });
      } else {
        const c = ['crown', 'crown2', 'crown3'][Math.floor(q() * 3)];
        S.ball(0, 2.2, 0, 1.05, c, {
          seg: 10,
          flat: 0.92,
          rough: 0.16,
          seed
        });
        S.ball(0.62, 1.8, 0.28, 0.66, c, {
          seg: 8,
          rough: 0.16,
          seed: seed + 1
        });
        S.ball(-0.55, 1.9, -0.32, 0.7, c, {
          seg: 8,
          rough: 0.16,
          seed: seed + 2
        });
      }
    });
  };
  // Houses.
  const house = (x, z, turn, w0, d0, h0, wall, roof, own = false) => {
    const [w, d, h] = [4.8, 5, 2.8];
    round(x, z, 3);
    S.like(`house${wall}${roof}${String(own)}`, x, 0, z, turn, 1, () => {
      S.box(0, h / 2, 0, w, h, d, wall, {
        edge: 0.03,
        step: 0.8
      });
      S.at(0, h, 0, 0, 1, () => {
        const o = 0.35;
        const up = w * 0.36;
        S.slab([[-w / 2, 0], [w / 2, 0], [0, up]], 0, d, wall);
        for (const s of [-1, 1]) {
          S.at(s * (w / 4 + o / 2), up / 2 - 0.09, 0, 0, 1, () => S.box(0, 0.06, 0, Math.hypot(w / 2 + o, up * 1.14), 0.13, d + o * 2, roof, {
            edge: 0.02,
            step: 0.8
          }), 0, -s * Math.atan2(up, w / 2));
        }
        S.bar([0, up + 0.03, -d / 2 - o], [0, up + 0.03, d / 2 + o], 0.1, roof, {
          seg: 8
        });
        S.box(w * 0.24, up * 0.95, -d * 0.2, 0.42, 1.1, 0.42, 'wall2');
      });
      S.box(0, 0.95, d / 2 + 0.02, 0.85, 1.9, 0.07, own ? 'own' : 'wood');
      S.box(0, 0.06, d / 2 + 0.4, 1.3, 0.12, 0.8, 'stonegrey');
      for (const s of [-1, 1]) {
        S.box(s * w * 0.32, 1.55, d / 2 + 0.02, 0.95, 1.0, 0.06, 'kerb');
        S.box(s * w * 0.32, 1.55, d / 2 + 0.045, 0.78, 0.83, 0.04, 'glass', {
          edge: 0
        });
      }
      for (const s of [-1, 1]) {
        for (const zz of [-d * 0.22, d * 0.22]) {
          S.box(s * (w / 2 + 0.02), 1.55, zz, 0.06, 1.0, 0.95, 'kerb');
          S.box(s * (w / 2 + 0.045), 1.55, zz, 0.04, 0.83, 0.78, 'glass', {
            edge: 0
          });
        }
      }
    });
  };
  house(-18.2, 30.2, 1.1, 4.8, 4.6, 2.8, 'wall3', 'roof2', true);
  house(30.2, -4.6, -0.9, 5, 5.2, 3, 'wall2', 'roof3');
  house(-27.5, -4, 1.5, 4.8, 5.2, 2.9, 'wall1', 'roof1');
  house(-19.4, -20.8, 0.6, 5, 5, 2.9, 'wall3', 'roof1');

  // The business's own building, its front to the road.
  S.at(-0.5, 0, -26, 0, 1, () => {
    const [w, d, h, top] = [15, 9, 5.5, 3.7];
    blocks.push([-0.5 - w / 2, -26 - d / 2, -0.5 + w / 2, -26 + d / 2]);
    S.box(0, h / 2, -d / 2 + 0.12, w, h, 0.24, 'hq', {
      edge: 0.03,
      step: 0.7
    });
    for (const x of [-1, 1]) {
      S.box(x * (w / 2 - 0.12), h / 2, 0, 0.24, h, d, 'hq', {
        edge: 0.03,
        step: 0.7
      });
    }
    S.box(0, h - 0.1, 0, w, 0.2, d, 'hq', {
      edge: 0.02,
      step: 0.7
    });
    S.box(0, (h + top) / 2, d / 2 - 0.12, w, h - top, 0.24, 'hq', {
      edge: 0.03,
      step: 0.5
    });
    S.box(0, h + 0.1, 0, w + 0.4, 0.28, d + 0.4, 'kerb', {
      edge: 0.05,
      step: 0.8
    });
    S.box(0, 1.9, -d / 2 + 0.28, w - 0.5, 1.3, 0.06, 'own', {
      step: 0.5
    });
    for (const x of [-7.05, -1.75, 1.75, 7.05]) {
      S.box(x, top / 2, d / 2 - 0.12, 0.42, top, 0.26, 'hq', {
        edge: 0.03,
        step: 0.6
      });
    }
    for (const [x0, x1] of [[-6.84, -1.96], [1.96, 6.84]]) {
      S.box((x0 + x1) / 2, 0.14, d / 2 - 0.1, x1 - x0, 0.28, 0.3, 'stonegrey', {
        step: 0.8
      });
      for (let i = 0; i <= 3; i++) {
        S.box(x0 + (x1 - x0) * i / 3, top / 2, d / 2 - 0.05, 0.07, top, 0.09, 'black', {
          step: 1.2
        });
      }
      S.box((x0 + x1) / 2, top - 0.04, d / 2 - 0.05, x1 - x0, 0.09, 0.1, 'black');
    }
    for (const [x, z] of [[-4.6, 1.6], [4.6, 1.6], [-4.6, -2], [4.6, -2], [0, 0]]) {
      S.box(x, h - 0.24, z, 3.6, 0.06, 0.34, 'lamp', {
        edge: 0
      });
      S.light([x - 1.8, h - 0.3, z - 0.17], [3.6, 0, 0], [0, 0, 0.34], [52, 47, 40]);
    }
    S.box(0, 3.5, d / 2 + 0.75, 4.4, 0.16, 1.5, 'own', {
      edge: 0.03,
      step: 0.4
    });
    for (const s of [-1, 1]) {
      S.bar([s * 2, 3.44, d / 2 + 1.4], [s * 2, 0, d / 2 + 1.4], 0.05, 'black', {
        seg: 8
      });
    }
    S.box(-w / 2 - 0.02, 2.7, 0, 0.08, 4.6, d - 1.2, 'own', {
      step: 0.8
    });
    S.box(w / 2 + 0.02, 2.7, 0, 0.08, 4.6, d - 1.2, 'own', {
      step: 0.8
    });
    S.box(-4, h + 0.75, -1.5, 2.2, 1.1, 1.8, 'stonegrey');
    S.box(3.6, h + 0.6, -2, 1.5, 0.8, 1.5, 'wall2');
    for (const s of [-1, 1]) {
      S.like('plant', s * 2.75, 0, d / 2 + 1.15, s, 1.35, () => A.plant(S, 1.3, 40));
    }
    S.like('seat', -5.2, 0, d / 2 + 1.5, 0, 1.25, () => A.seatBench(S, 1.8));
    S.like('seat', 5.2, 0, d / 2 + 1.5, 0, 1.25, () => A.seatBench(S, 1.8));
  });
  for (const x of [-7.4, 6.4]) {
    round(x, -18.4, 1.1);
    S.like('hedge', x, 0, -18.4, 0, 1, () => {
      S.box(0, 0.28, 0, 2.4, 0.56, 1, 'wood', {
        edge: 0.04
      });
      for (let k = -2; k <= 2; k++) {
        S.ball(k * 0.44, 0.75, 0, 0.36, k % 2 ? 'crown' : 'crown2', {
          seg: 8,
          rough: 0.2,
          seed: 60 + k
        });
      }
    });
  }

  // Boards with the business's photos.
  const photos = [];
  const board = (x, z, turn, w = 3.3, h = 2.7, y = 2.75) => {
    const n = [Math.sin(turn), 0, Math.cos(turn)];
    photos.push({
      at: [x, y, z],
      n,
      w,
      h,
      free: true
    });
    S.like('board', x, 0, z, turn, 1, () => {
      for (const s of [-0.62, 0.62]) {
        S.bar([s, 0, -0.16], [s, y, -0.16], 0.07, 'black', {
          seg: 8
        });
      }
      S.box(0, 0.06, -0.16, 1.9, 0.12, 0.6, 'stonegrey');
    });
    round(x, z, 1.1);
  };
  for (const [x, z, turn, w, h] of [[0.4, 17.6, -0.05, 3.9, 3.1], [4.9, 14.2, 0.05, 3.9, 3.1], [8.9, 10.4, 0.1], [24.4, 5.4, -0.45], [24.2, -5.6, -0.5], [10.4, -17.4, 0.1], [-12.6, -18.4, 0.2], [-25.2, -8.4, 0.45], [-26.2, 1.6, 0.5], [-22.2, 17.2, 0.4]]) {
    board(x, z, turn, w, h);
  }

  // The memberships: three great cards, and the gate that lifts.
  S.at(12.4, 0, 2.6, 0.42, 1, () => {
    [['white', 'own', -1.55, -0.28, 0.1], ['own', 'white', 0, 0, 0], ['black', 'own', 1.55, -0.28, -0.1]].forEach(([a, b, x, z, turn]) => S.at(x, 0.35, z, turn * 3, 1, () => {
      S.box(0, 1.62, 0, 2.1, 3.1, 0.16, a, {
        edge: 0.05,
        step: 0.5
      });
      S.box(0, 2.72, 0.09, 1.7, 0.34, 0.03, b);
      S.at(0, 1.72, 0.09, 0, 1, () => {
        S.bar([0, 0.2, 0], [0, 0.2, 0.05], 0.27, b, {
          seg: 20
        });
        S.slab(Array.from({
          length: 13
        }, (_, i) => [Math.cos(i / 12 * Math.PI) * 0.5, -0.62 + Math.sin(i / 12 * Math.PI) * 0.48]), 0.025, 0.05, b);
      });
      for (let k = 0; k < 11; k++) {
        S.box(-0.7 + k * 0.14, 0.5, 0.09, k % 3 === 0 ? 0.07 : 0.035, 0.46, 0.03, b, {
          edge: 0
        });
      }
    }));
    S.box(0, 0.18, -0.1, 5.4, 0.36, 1.3, 'stonegrey', {
      edge: 0.05
    });
  });
  round(12.4, 2.6, 2.4);
  const g = roadAt(3.0 / N);
  const post = [g.x, 0, g.z];
  for (const s of [-1, 1]) {
    const [x, z] = [g.x + g.dz * s * 3.25, g.z - g.dx * s * 3.25];
    S.at(x, 0, z, Math.atan2(g.dx, g.dz), 1, () => {
      const post = K.posts === 'wood' ? 'oak' : 'steel';
      S.box(0, 2.5, 0, 0.34, 5, 0.34, post, {
        edge: 0.04
      });
      S.box(0, 0.08, 0, 1.1, 0.16, 1.5, post, {
        edge: 0.04
      });
      S.box(0, 1.0, 0.3, 0.34, 0.16, 0.42, 'own');
      S.box(0, 1.16, 0.48, 0.34, 0.3, 0.1, 'own');
      if (post === 'steel') for (let k = 0; k < 9; k++) {
        S.box(0, 1.5 + k * 0.38, 0.172, 0.1, 0.1, 0.01, 'dark', {
          edge: 0
        });
      } else S.box(0, 5.06, 0, 0.5, 0.12, 0.5, 'own', {
        edge: 0.03
      });
    });
    round(x, z, 0.5);
  }

  // The yard, the floors and the building's inside, each kind's own (`town-kinds.mjs`).
  blocks.push([14.2, -22.9, 25.0, -14.9], [21.8, 10.4, 29.9, 18.2]);
  K.fill({
    S,
    round,
    train: trains,
    put: (x, z, turn, size, make, key, y = 0) => key === undefined ? S.at(x, y, z, turn, size, () => make(S)) : S.like(key, x, y, z, turn, size, () => make(S)),
    rig,
    ring: () => ring(S),
    bag: (x, z, turn) => bag(S, x, z, turn)
  });

  // Lamps, benches, stones, clouds.
  for (const t of [0.04, 0.13, 0.215, 0.33, 0.42, 0.505, 0.585, 0.675, 0.765, 0.855, 0.94]) {
    const q = roadAt(t);
    const s = 3.35;
    const [x, z] = [q.x + q.dz * s, q.z - q.dx * s];
    if (Math.hypot(x - 12.4, z - 2.6) < 4 || Math.abs(x) < 5 && z < -8 || nearRoad(x, z) < 3.2 || blocks.some((v) => v.length === 3 && Math.hypot(v[0] - x, v[1] - z) < v[2] + 0.5)) continue;
    S.like('lamp', x, 0, z, Math.atan2(-q.dz, -q.dx) + Math.PI / 2, 1, () => {
      S.bar([0, 0, 0], [0, 3.5, 0], 0.055, 'black', {
        r2: 0.04,
        seg: 8
      });
      S.bar([0, 0, 0], [0, 0.25, 0], 0.11, 'black', {
        seg: 10
      });
      S.tube([[0, 3.45, 0], [0, 3.7, 0.15], [0, 3.74, 0.6]], 0.035, 'black', {
        seg: 6
      });
      S.box(0, 3.7, 0.8, 0.22, 0.07, 0.5, 'black');
      S.box(0, 3.655, 0.8, 0.17, 0.02, 0.42, 'lamp', {
        edge: 0
      });
    });
    round(x, z, 0.25);
  }
  for (let i = 0; i < 22; i++) {
    const x = -30 + r() * 60;
    const z = -30 + r() * 68;
    if (nearRoad(x, z) < 3.6 || x > -9 && x < 26 && z < -13 && z > -32 || FLOORS.some(([a, b, c, d]) => x > a - 0.6 && x < c + 0.6 && z > b - 0.6 && z < d + 0.6)) continue;
    S.like('stone', x, 0.08, z, i, 0.6 + r() * 0.9, () => S.ball(0, 0, 0, 0.28, 'stonegrey', {
      seg: 7,
      flat: 0.7,
      rough: 0.35,
      seed: 100
    }));
  }
  let seed = 1;
  const spots = [];
  for (const [cx, cz, a, b, many] of [[-26, 6, 6, 13, 13], [29, 9, 4, 12, 11], [-2, -34, 20, 5, 17], [-25, -21, 6, 6, 8], [28, 29, 5, 7, 9], [-17, 34, 4, 6, 6], [20, -29, 11, 4, 9], [31, -17, 3, 7, 5], [-13.5, 0.5, 2.6, 7, 4], [7, -6.5, 4, 2.4, 3], [-20, 26, 5, 5, 4]]) {
    for (let k = 0, tries = 0; k < many && tries < 300; tries++) {
      const f = r() * TAU;
      const d = Math.sqrt(r());
      const x = cx + Math.cos(f) * a * d;
      const z = cz + Math.sin(f) * b * d;
      if (nearRoad(x, z) < 4.2 || blocks.some((q) => q.length === 3 ? Math.hypot(q[0] - x, q[1] - z) < q[2] + 1.3 : Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - z, 0, z - q[3])) < 1.4) || spots.some(([p, q]) => Math.hypot(p - x, q - z) < 2.3) || x > -11 && x < 10 && z < -16 && z > -31.5 || x > 12.6 && x < 26.4 && z > -24 && z < -13 || Math.abs(x - 12.4) < 4 && Math.abs(z - 2.6) < 4 || FLOORS.some(([a, b, c, d]) => x > a - 1.6 && x < c + 1.6 && z > b - 1.6 && z < d + 1.6)) continue;
      spots.push([x, z]);
      tree(x, z, 0.85 + r() * 0.55, r() < 0.32 ? 1 : 0, seed++);
      k++;
    }
  }
  S.mark('people', people);
  S.mark('blocks', blocks);
  S.mark('photos', photos);
  S.mark('post', post);
  S.mark('names', [{
    at: [-0.5, 4.62, -26 + 4.5],
    n: [0, 0, 1],
    w: 9.6,
    h: 1.3,
    say: 'dark'
  }]);
  S.mark('probes', {
    town: [0, 2.2, 9]
  });
  S.mark('spots', {
    open: [30, 0.004, 34, 0, 1, 0],
    ...Object.fromEntries(photos.map((p, i) => [`photo${i}`, [p.at[0] + p.n[0] * 0.05, p.at[1], p.at[2] + p.n[2] * 0.05, ...p.n]]))
  });
  return S;
}
const ball = (S, x, y, z, r, name, o = {}) => S.ball(x, y, z, r, name, {
  seg: 14,
  ...o
});
/** A bar to hang from, three posts long. */
function rig(S) {
  for (const x of [-1.8, 0, 1.8]) {
    S.box(x, 1.13, 0, 0.09, 2.26, 0.09, 'steel', {
      step: 0.6
    });
    S.box(x, 0.03, 0, 0.12, 0.06, 0.9, 'steel');
  }
  S.bar([-1.9, 2.17, 0], [1.9, 2.17, 0], 0.03, 'own', {
    seg: 10
  });
}
/** A bag to punch, on its own stand. */
function bag(S, x, z, turn) {
  S.at(x, 0, z, turn, 1.45, () => {
    S.box(0, 0.04, -0.35, 1, 0.08, 0.7, 'steel');
    S.box(0, 1.15, -0.62, 0.09, 2.3, 0.09, 'steel', {
      step: 0.6
    });
    S.box(0, 2.28, -0.3, 0.08, 0.08, 0.72, 'steel');
    S.bar([0, 2.25, 0], [0, 1.95, 0], 0.015, 'chrome', {
      seg: 6
    });
    S.lathe(0, 0.75, 0, [[0.001, 0], [0.16, 0.02], [0.18, 0.06], [0.18, 1.14], [0.16, 1.18], [0.001, 1.2]], 'own', {
      seg: 18
    });
    S.lathe(0, 1.28, 0, [[0.183, 0], [0.184, 0.14]], 'white', {
      seg: 18
    });
  });
}
/** A boxing ring, 5 metres across. */
function ring(S) {
  S.box(0, 0.45, 0, 5.2, 0.9, 5.2, 'own', {
    edge: 0.05,
    step: 0.6
  });
  S.box(0, 0.9, 0, 5.0, 0.04, 5.0, 'canvas', {
    edge: 0.01,
    step: 0.5
  });
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      S.bar([x * 2.35, 0.9, z * 2.35], [x * 2.35, 2.75, z * 2.35], 0.08, 'black', {
        seg: 10
      });
      S.box(x * 2.2, 1.95, z * 2.2, 0.24, 1.2, 0.24, x === z ? 'own' : 'white', {
        edge: 0.05
      });
    }
  }
  for (const y of [1.5, 1.95, 2.4]) {
    for (const s of [-1, 1]) {
      S.bar([-2.3, y, s * 2.3], [2.3, y, s * 2.3], 0.035, 'rope', {
        seg: 6,
        step: 3
      });
      S.bar([s * 2.3, y, -2.3], [s * 2.3, y, 2.3], 0.035, 'rope', {
        seg: 6,
        step: 3
      });
    }
  }
}
/** Everything made since `from` as deep as `k` of its width. */
function squash(S, from, k) {
  const L = S.now;
  for (let i = from; i < L.P.length / 3; i++) {
    L.P[i * 3 + 2] *= k;
    const n = V.norm([L.N[i * 3], L.N[i * 3 + 1], L.N[i * 3 + 2] / k]);
    [0, 1, 2].forEach((a) => {
      L.N[i * 3 + a] = n[a];
    });
  }
}
/** A limb along the upright line from 0: `line` is [how thick, how far along]. */
const limb = (line, name = 'skin', seg = 10) => (S) => S.lathe(0, 0, 0, line, name, {
  seg
});
/** People, a limb at a time (`people.js` puts them together), and what they hold. */
const LIMBS = {
  arm: limb([[0.001, -0.06], [0.04, -0.045], [0.06, -0.005], [0.058, 0.08], [0.05, 0.2], [0.048, 0.28], [0.03, 0.315], [0.001, 0.325]]),
  hand: limb([[0.001, -0.035], [0.028, -0.025], [0.039, 0], [0.045, 0.06], [0.034, 0.21], [0.034, 0.235], [0.047, 0.265], [0.05, 0.3], [0.036, 0.335], [0.001, 0.35]]),
  thigh: limb([[0.001, -0.085], [0.06, -0.065], [0.09, -0.01], [0.092, 0.08], [0.074, 0.3], [0.066, 0.43], [0.04, 0.475], [0.001, 0.49]]),
  shin: limb([[0.001, -0.045], [0.034, -0.034], [0.054, 0], [0.064, 0.1], [0.05, 0.26], [0.042, 0.38], [0.044, 0.43], [0.001, 0.45]]),
  torso: (S) => {
    S.lathe(0, 0, 0, [[0.001, 0.02], [0.125, 0.03], [0.142, 0.1], [0.155, 0.2], [0.19, 0.33], [0.205, 0.41], [0.185, 0.465], [0.1, 0.505], [0.055, 0.52], [0.001, 0.525]], 'skin', {
      seg: 16
    });
    squash(S, 0, 0.62);
  },
  hips: (S) => {
    S.lathe(0, 0, 0, [[0.001, -0.12], [0.1, -0.105], [0.16, -0.05], [0.165, 0.0], [0.145, 0.07], [0.001, 0.09]], 'skin', {
      seg: 16
    });
    squash(S, 0, 0.7);
  },
  head: (S) => {
    S.bar([0, -0.05, 0], [0, 0.09, 0.005], 0.052, 'skin', {
      seg: 10,
      caps: false
    });
    ball(S, 0, 0.19, 0.012, 0.125, 'skin', {
      flat: 1.12,
      seg: 16
    });
    ball(S, 0, 0.175, 0.137, 0.018, 'skin', {
      seg: 8
    });
    for (const s of [-1, 1]) {
      ball(S, s * 0.125, 0.18, 0.0, 0.026, 'skin', {
        seg: 8
      });
    }
  },
  hair: (S) => {
    ball(S, 0, 0.222, -0.022, 0.134, 'skin', {
      flat: 0.98,
      seg: 16
    });
  },
  bun: (S) => {
    ball(S, 0, 0.222, -0.022, 0.134, 'skin', {
      flat: 0.98,
      seg: 16
    });
    ball(S, 0, 0.3, -0.13, 0.062, 'skin', {
      seg: 10
    });
  },
  shoe: (S) => {
    S.box(0, -0.03, 0.055, 0.105, 0.1, 0.27, 'skin', {
      edge: 0.034,
      step: 1
    });
    S.box(0, -0.066, 0.058, 0.11, 0.028, 0.28, 'rope', {
      edge: 0.008,
      step: 1
    });
  },
  bar: (S) => {
    S.bar([-1.02, 0, 0], [1.02, 0, 0], 0.02, 'chrome', {
      seg: 7,
      step: 3
    });
    for (const s of [-1, 1]) {
      S.bar([s * 0.66, 0, 0], [s * 0.74, 0, 0], 0.25, 'own', {
        seg: 20,
        step: 3
      });
      S.bar([s * 0.75, 0, 0], [s * 0.82, 0, 0], 0.25, 'iron', {
        seg: 20,
        step: 3
      });
      S.bar([s * 0.83, 0, 0], [s * 0.88, 0, 0], 0.17, 'iron', {
        seg: 18,
        step: 3
      });
      S.bar([s * 0.88, 0, 0], [s * 0.92, 0, 0], 0.045, 'steel', {
        seg: 10,
        step: 3
      });
    }
  },
  bell: (S) => {
    S.at(0, -0.325, 0, 0, 1, () => A.kettlebell(S, 0, 0, 0.135, 'own'));
  },
  dumb: (S) => {
    for (const s of [-1, 1]) {
      S.bar([0, 0, s * 0.07], [0, 0, s * 0.18], 0.085, 'iron', {
        seg: 6
      });
    }
    S.bar([0, 0, -0.08], [0, 0, 0.08], 0.018, 'chrome', {
      seg: 6,
      caps: false
    });
  },
  grip: (S) => {
    S.bar([-0.24, 0, 0], [0.24, 0, 0], 0.022, 'black', {
      seg: 8,
      step: 2
    });
  },
  roll: (S) => {
    S.at(0, 0, 0, Math.PI / 2, 1, () => G.rolled(S, 'own', 0.08, 0.32));
  },
  carriage: (S) => G.reformerCarriage(S),
  rope: (S) => {
    S.bar([0, -0.03, 0], [0, 0.3, 0], 0.027, 'linen', {
      seg: 6,
      step: 2,
      caps: false
    });
  },
  cord: (S) => {
    S.bar([0, 0, 0], [0, 0.4, 0], 0.009, 'linen', {
      seg: 4,
      step: 2,
      caps: false
    });
  },
  glove: (S) => {
    ball(S, 0, 0, 0.02, 0.095, 'own', {
      flat: 0.9
    });
  }
};

/** What moves by itself, each made about 0,0 and lit alone in the open. */
const moversOf = (K) => ({
  car: (S) => {
    S.box(0, 0.62, 0, 1.72, 0.56, 3.5, 'own', {
      edge: 0.15,
      step: 0.4
    });
    S.box(0, 0.4, 0, 1.6, 0.24, 3.36, 'black', {
      edge: 0.05
    });
    S.box(0, 1.16, -0.22, 1.5, 0.68, 2.15, 'glass', {
      edge: 0.17,
      step: 0.5
    });
    S.box(0, 1.5, -0.24, 1.42, 0.12, 1.95, 'white', {
      edge: 0.05,
      step: 0.5
    });
    for (const s of [-1, 1]) {
      for (const z of [0.72, -0.22, -1.2]) {
        S.at(s * 0.735, 1.17, z, 0, 1, () => S.box(0, 0, 0, 0.05, 0.62, z === -0.22 ? 0.07 : 0.1, 'own', {
          edge: 0.01
        }), z === 0.72 ? -0.45 : z === -1.2 ? 0.2 : 0);
      }
      for (const z of [1.08, -1.1]) {
        S.bar([s * 0.8, 0.42, z], [s * 0.875, 0.42, z], 0.47, 'black', {
          seg: 22
        });
      }
      S.box(s * 0.58, 0.72, 1.74, 0.34, 0.2, 0.08, 'lamp', {
        edge: 0.03
      });
      S.box(s * 0.62, 0.72, -1.74, 0.26, 0.2, 0.06, 'red', {
        edge: 0.02
      });
      S.box(s * 0.95, 1.0, 0.72, 0.16, 0.13, 0.09, 'own', {
        edge: 0.03
      });
      S.box(s * 0.872, 0.76, -0.1, 0.015, 0.035, 0.2, 'white', {
        edge: 0
      });
    }
    S.box(0, 0.42, 1.76, 1.5, 0.2, 0.12, 'white', {
      edge: 0.04
    });
    S.box(0, 0.42, -1.76, 1.5, 0.2, 0.12, 'white', {
      edge: 0.04
    });
    S.box(0, 0.7, 1.75, 0.62, 0.14, 0.04, 'black');
    S.box(0, 0.62, -1.765, 0.5, 0.13, 0.02, 'white', {
      edge: 0
    });
    K.roof(S);
  },
  wheel: (S) => {
    S.bar([-0.13, 0, 0], [0.13, 0, 0], 0.39, 'rubberwheel', {
      seg: 22
    });
    S.bar([-0.14, 0, 0], [0.14, 0, 0], 0.22, 'white', {
      seg: 18
    });
    for (let k = 0; k < 5; k++) {
      const f = k / 5 * TAU;
      for (const s of [-1, 1]) {
        S.bar([s * 0.141, Math.cos(f) * 0.13, Math.sin(f) * 0.13], [s * 0.147, Math.cos(f) * 0.13, Math.sin(f) * 0.13], 0.04, 'iron', {
          seg: 8
        });
      }
    }
  },
  gate: K.gate,
  pin: K.sign,
  ball: (S) => {
    S.ball(0, 0, 0, 0.55, 'own', {
      seg: 20
    });
    for (const y of [-0.24, 0, 0.24]) {
      const q = Math.sqrt(0.55 ** 2 - y * y) + 0.004;
      S.lathe(0, y - 0.012, 0, [[q, 0], [q + 0.006, 0.012], [q, 0.024]], 'white', {
        seg: 22
      });
    }
  },
  cloud: (S) => {
    S.ball(0, 0, 0, 1.5, 'cloud', {
      seg: 14,
      flat: 0.62
    });
    S.ball(1.5, -0.12, 0.2, 1.05, 'cloud', {
      seg: 12,
      flat: 0.62
    });
    S.ball(-1.45, -0.1, -0.1, 1.1, 'cloud', {
      seg: 12,
      flat: 0.62
    });
    S.ball(0.3, 0.45, -0.4, 1.0, 'cloud', {
      seg: 12,
      flat: 0.7
    });
  }
});
const SKY = [0.78, 0.86, 0.96];
const GROUND = [0.72, 0.72, 0.68];
/** The shapes a kind's people are drawn with, and what they hold. */
function limbsOf(K, people, runners) {
  const used = {};
  for (const q of [...people.map((p, i) => ({
    i,
    ...p
  })), ...runners.map((q, i) => ({
    do: q.do ?? 'run',
    x: 0,
    z: 0,
    i: 40 + i * 7
  }))]) {
    dress(used, q, EXERCISES[q.do](0.3));
  }
  return Object.fromEntries(Object.entries({
    ...LIMBS,
    ...K.hold
  }).filter(([name]) => name in used));
}
export async function drive(kind = 'gym') {
  const K = TOWN[kind];
  const S = town(kind);
  const limbs = limbsOf(K, S.marks.people, K.runners);
  const light = {};
  const sun = {
    dir: [-0.55, 0.9, 0.62],
    rgb: [2.0, 1.75, 1.36],
    soft: 0.05
  }; // People turn every way, so they are lit where they are drawn, by the same sun and sky.
  for (const [name, make] of Object.entries(limbs)) {
    const alone = colours(new Scene(), kind);
    make(alone);
    S.layers[name] = alone.layers.still;
  }
  for (const [name, make] of Object.entries(moversOf(K))) {
    const alone = colours(new Scene(), kind);
    make(alone);
    const got = await lightUp(alone, {
      width: 64,
      rays: 100,
      passes: 1,
      sun: {
        dir: [0, 1, 0.12],
        rgb: [0.75, 0.68, 0.56],
        soft: 0.5
      },
      sky: SKY,
      ground: GROUND.map((v) => v * 0.7)
    });
    S.layers[name] = alone.layers.still;
    light[name] = got.light.still;
  }
  const round = Array.from({
    length: 241
  }, (_, i) => {
    const q = roadAt(i / 240);
    return [q.x, q.z, q.dx, q.dz].map((v) => +v.toFixed(3));
  });
  S.mark('more', {
    people: S.marks.people,
    runners: K.runners,
    open: {
      names: Object.keys(limbs),
      sky: SKY.map((v) => +(v * 0.92).toFixed(3)),
      ground: GROUND.map((v) => +(v * 0.62).toFixed(3)),
      sun: {
        dir: sun.dir,
        rgb: sun.rgb.map((v) => +(v * 0.8).toFixed(3))
      }
    },
    bright: 1.0,
    air: [-1e4, -1e5],
    frame: S.id('kerb'),
    road: round,
    wide: WIDE,
    stops: {
      about: 2.02 / N,
      memberships: 2.62 / N,
      facilities: 4.0 / N,
      visit: 5.3 / N
    },
    post: S.marks.post,
    blocks: S.marks.blocks.map((b) => b.map((v) => +v.toFixed(2)))
  });
  return [S, {
    width: 1024,
    sun,
    sky: SKY,
    ground: GROUND.map((v) => v * 0.75),
    layers: ['still'],
    also: [],
    lit: light
  }];
}
