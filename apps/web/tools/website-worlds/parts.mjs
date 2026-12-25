// What stands in the worlds. Each stands on the floor at 0,0 and faces z, in metres.
import { V, dice } from './mesh.mjs';
const TAU = Math.PI * 2;
export function materials(S) {
  S.mat('plaster', '#EEE8E0').mat('plaster2', '#D9CBBA').mat('ceiling', '#BBA993').mat('beam', '#A48D76').mat('stone', '#D3C8BA', {
    gloss: 0.35
  }).mat('rubber', '#625C57', {
    gloss: 0.06
  }).mat('oak', '#C48F59', {
    gloss: 0.18
  }).mat('oak2', '#A87443', {
    gloss: 0.18
  }).mat('steel', '#3D3D43', {
    gloss: 0.5,
    metal: 0.25
  }).mat('black', '#333338', {
    gloss: 0.3
  }).mat('iron', '#37373D', {
    gloss: 0.42,
    metal: 0.2
  }).mat('chrome', '#C8C8CC', {
    gloss: 0.9,
    metal: 0.95
  }).mat('seat', '#453F40', {
    gloss: 0.22
  }).mat('pot', '#EAE2D6', {
    gloss: 0.2
  }).mat('soil', '#3A2A1E').mat('leaf', '#3F7D38', {
    gloss: 0.16,
    thin: true
  }).mat('leaf2', '#67A348', {
    gloss: 0.16,
    thin: true
  }).mat('stem', '#5B6B35').mat('white', '#F6F2EB', {
    gloss: 0.12
  }).mat('warm', '#FFDCA8', {
    glow: 5
  }).mat('screen', '#101822', {
    gloss: 0.85
  }).mat('lit', '#BFE3F2', {
    glow: 1.1
  }).mat('own', '#B08060', {
    own: 1,
    gloss: 0.3
  }).mat('ownwall', '#B08060', {
    own: 1
  }).mat('towel', '#F3EEE6').mat('cloth', '#CFC3B2').mat('cloth2', '#8D7F70').mat('paving', '#B3A99B').mat('trees', '#8FBF6A', {
    glow: 1.35
  }).mat('rug', '#E3D8C8').mat('dark', '#141315').mat('facade', '#D8C6B0').mat('pane', '#EAF4F4', {
    gloss: 1
  });
  return S;
}
const plate = (S, x, y, z, r, w, name, plain = false) => {
  const line = plain ? [[0.026, 0], [r * 0.95, 0], [r, w * 0.16], [r, w * 0.84], [r * 0.95, w], [0.026, w]] : [[0.026, 0], [r * 0.4, 0], [r * 0.44, w * 0.2], [r * 0.8, w * 0.2], [r * 0.85, 0], [r, w * 0.14], [r, w * 0.86], [r * 0.85, w], [r * 0.8, w * 0.8], [r * 0.44, w * 0.8], [r * 0.4, w], [0.026, w]];
  S.at(x, y, z, 0, 1, () => S.lathe(0, -w / 2, 0, line, name, {
    seg: plain ? 16 : 20
  }), 0, Math.PI / 2);
};
/** A loaded bar lying along x. */
export function barbell(S, y, z, set = ['iron', 'own', 'iron']) {
  S.bar([-1.08, y, z], [1.08, y, z], 0.0145, 'chrome', {
    seg: 8,
    step: 0.4
  });
  for (const s of [-1, 1]) {
    S.bar([s * 0.66, y, z], [s * 1.09, y, z], 0.026, 'chrome', {
      seg: 10
    });
    S.bar([s * 0.64, y, z], [s * 0.665, y, z], 0.045, 'chrome', {
      seg: 12
    });
    set.forEach((name, i) => plate(S, s * (0.7 + i * 0.062), y, z, i === set.length - 1 && set.length > 1 ? 0.17 : 0.225, 0.054, name));
    S.bar([s * (0.7 + set.length * 0.062 - 0.02), y, z], [s * (0.735 + set.length * 0.062), y, z], 0.04, 'steel', {
      seg: 10
    });
  }
}
export function bench(S, tilt = 0) {
  S.box(0, 0.42, 0.28, 0.3, 0.08, 0.72, 'seat', {
    edge: 0.028
  });
  S.at(0, 0.42, -0.1, 0, 1, () => S.box(0, 0, -0.36, 0.3, 0.08, 0.7, 'seat', {
    edge: 0.028
  }), tilt);
  S.bar([0, 0.36, 0.5], [0, 0.36, -0.7], 0.034, 'steel', {
    seg: 6
  });
  for (const z of [0.5, -0.7]) {
    S.bar([0, 0.36, z], [0, 0.03, z], 0.032, 'steel', {
      seg: 6
    });
    S.box(0, 0.025, z, 0.52, 0.05, 0.07, 'steel');
  }
}
export function rack(S, {
  load = ['iron', 'own', 'iron'],
  seat = true,
  y = 1.32
} = {}) {
  for (const x of [-0.6, 0.6]) {
    for (const z of [0.55, -0.65]) {
      S.box(x, 1.16, z, 0.075, 2.32, 0.075, 'steel', {
        edge: 0.008,
        step: 0.5
      });
      if (z > 0) for (let k = 0; k < 7; k++) {
        S.box(x, 0.6 + k * 0.22, z + 0.0385, 0.024, 0.024, 0.003, 'dark', {
          edge: 0
        });
      }
    }
    S.box(x, 0.04, -0.05, 0.085, 0.08, 1.45, 'steel');
    S.box(x, 2.28, -0.05, 0.075, 0.075, 1.2, 'steel');
  }
  for (const z of [0.55, -0.65]) {
    S.box(0, 2.28, z, 1.2, 0.075, 0.075, 'steel');
  }
  S.bar([-0.6, 2.17, 0.62], [0.6, 2.17, 0.62], 0.017, 'chrome', {
    seg: 8
  });
  S.box(0, 0.3, -0.65, 1.2, 0.075, 0.06, 'steel');
  for (const x of [-0.6, 0.6]) {
    S.box(x, y - 0.045, 0.64, 0.07, 0.05, 0.13, 'own');
    S.box(x, y + 0.01, 0.7, 0.07, 0.09, 0.02, 'own');
    S.box(x, 0.78, -0.05, 0.05, 0.06, 1.15, 'steel');
  }
  if (load !== null) barbell(S, y, 0.635, load);
  for (const s of [-1, 1]) {
    for (const [yy, r] of [[0.52, 0.225], [1.05, 0.2], [1.52, 0.17]]) {
      S.bar([s * 0.63, yy, -0.65], [s * 0.88, yy, -0.65], 0.024, 'chrome', {
        seg: 8
      });
      plate(S, s * 0.7, yy, -0.65, r, 0.05, 'iron', true);
      plate(S, s * 0.755, yy, -0.65, r, 0.05, 'iron', true);
    }
  }
  if (seat) S.at(0, 0, 0.35, 0, 1, () => bench(S));
}
export function treadmill(S, own = false) {
  S.box(0, 0.13, 0, 0.82, 0.14, 1.85, 'black', {
    edge: 0.03
  });
  S.box(0, 0.203, 0.1, 0.52, 0.012, 1.6, 'dark', {
    edge: 0
  });
  for (const x of [-0.34, 0.34]) {
    S.box(x, 0.212, 0.08, 0.12, 0.02, 1.62, 'iron');
  }
  S.box(0, 0.2, -0.78, 0.8, 0.2, 0.34, 'black', {
    edge: 0.06
  });
  if (own) S.box(0, 0.12, 0.93, 0.6, 0.05, 0.01, 'own', {
    edge: 0
  });
  for (const x of [-0.38, 0.38]) {
    S.bar([x, 0.2, -0.72], [x, 1.18, -0.92], 0.036, 'steel', {
      seg: 8
    });
    S.tube([[x, 1.12, -0.9], [x, 1.1, -0.72], [x, 1.02, -0.5], [x, 0.98, -0.28]], 0.024, 'black', {
      seg: 8
    });
  }
  S.at(0, 1.24, -0.92, 0, 1, () => {
    S.box(0, 0, 0, 0.84, 0.16, 0.09, 'black', {
      edge: 0.03
    });
    S.box(0, 0.24, -0.02, 0.62, 0.38, 0.05, 'black', {
      edge: 0.02
    });
    S.box(0, 0.24, 0.008, 0.56, 0.32, 0.006, 'screen', {
      edge: 0
    });
    S.box(-0.1, 0.2, 0.0125, 0.24, 0.02, 0.003, 'lit', {
      edge: 0
    });
    S.box(0.06, 0.29, 0.0125, 0.3, 0.05, 0.003, 'lit', {
      edge: 0
    });
  }, -0.42);
}
const hexed = (S, x, y, z, r, w, name) => {
  S.at(x, y, z, 0, 1, () => S.slab(Array.from({
    length: 6
  }, (_, i) => [Math.cos(i / 6 * TAU) * r, Math.sin(i / 6 * TAU) * r]), 0, w, name));
};
/** A dumb-bell lying along z. */
export const dumbbell = (S, x, y, z, size) => S.like('dumbbell', x, y, z, 0, size / 0.088, () => oneDumbbell(S, 0, 0, 0, 0.088));
const oneDumbbell = (S, x, y, z, r) => {
  const w = 0.05 + r * 0.95;
  for (const s of [-1, 1]) {
    hexed(S, x, y, z + s * (0.066 + w / 2), r, w, 'iron');
  }
  S.bar([x, y, z - 0.07], [x, y, z + 0.07], 0.015, 'chrome', {
    seg: 5,
    caps: false
  });
};
export function dumbbellRack(S, wide = 2.6, rows = 3) {
  for (const s of [-1, 1]) {
    const x = s * (wide / 2 - 0.05);
    S.at(x, 0, 0, 0, 1, () => {
      S.bar([0, 0.03, 0.34], [0, 0.4 + rows * 0.3, -0.16], 0.036, 'steel', {
        seg: 6
      });
      S.bar([0, 0.03, -0.32], [0, 0.4 + rows * 0.3, -0.18], 0.036, 'steel', {
        seg: 6
      });
      S.box(0, 0.03, 0, 0.08, 0.05, 0.78, 'steel');
    });
  }
  for (let k = 0; k < rows; k++) {
    S.at(0, 0.34 + k * 0.33, 0.2 - k * 0.145, 0, 1, () => {
      S.box(0, -0.05, 0.12, wide - 0.1, 0.05, 0.045, 'steel');
      S.box(0, -0.05, -0.12, wide - 0.1, 0.05, 0.045, 'steel');
      S.box(0, -0.075, 0.147, wide - 0.1, 0.09, 0.012, 'black');
      const r = 0.088 - k * 0.014;
      const n = Math.floor((wide - 0.3) / (r * 2.28));
      const gap = (wide - 0.3) / n;
      for (let i = 0; i < n; i++) {
        dumbbell(S, -(wide - 0.3) / 2 + gap * (i + 0.5), r * 0.86 - 0.02, 0, r * (0.86 + 0.14 * i / n));
      }
    }, 0.32);
  }
}
export function cable(S) {
  for (const s of [-1, 1]) {
    S.at(s * 0.85, 0, 0, 0, 1, () => {
      S.box(0, 0.04, 0, 0.32, 0.08, 0.95, 'steel');
      for (const z of [0.3, -0.3]) {
        S.box(0, 1.15, z, 0.07, 2.3, 0.07, 'steel', {
          step: 0.5
        });
      }
      S.box(0, 2.26, 0, 0.08, 0.08, 0.7, 'steel');
      for (let k = 0; k < 13; k++) {
        S.box(0, 0.16 + k * 0.056, -0.06, 0.2, 0.05, 0.22, k < 9 ? 'iron' : 'black', {
          edge: 0.006
        });
      }
      S.box(0, 0.48, 0.052, 0.03, 0.03, 0.02, 'own');
      for (const z of [-0.12, 0]) {
        S.bar([0.0, 0.1, z], [0, 2.2, z], 0.009, 'chrome', {
          seg: 6,
          caps: false
        });
      }
      S.bar([0, 0.9, -0.06], [0, 2.14, -0.06], 0.005, 'dark', {
        seg: 5,
        caps: false
      });
      S.box(0, 1.45, 0.3, 0.11, 0.18, 0.11, 'black', {
        edge: 0.02
      });
      S.at(-s * 0.09, 1.45, 0.3, 0, 1, () => {
        S.bar([-0.02, 0, 0], [0.02, 0, 0], 0.055, 'black', {
          seg: 16
        });
        S.bar([-s * 0.02, -0.05, 0], [-s * 0.05, -0.5, 0.05], 0.005, 'dark', {
          seg: 5
        });
        S.bar([-s * 0.05 - 0.07, -0.54, 0.05], [-s * 0.05 + 0.07, -0.54, 0.05], 0.018, 'own', {
          seg: 8
        });
      });
    });
  }
  S.box(0, 2.28, 0, 1.75, 0.09, 0.09, 'steel');
  S.bar([-0.55, 2.16, 0.12], [0.55, 2.16, 0.12], 0.017, 'chrome', {
    seg: 8
  });
}
export function plant(S, high = 1.7, seed = 1, big = 1) {
  const r = dice(seed);
  S.lathe(0, 0, 0, [[0.001, 0], [0.17 * big, 0], [0.2 * big, 0.03], [0.24 * big, 0.36 * big], [0.245 * big, 0.4 * big], [0.21 * big, 0.4 * big], [0.2 * big, 0.36 * big]], 'pot', {
    seg: 24
  });
  S.lathe(0, 0.35 * big, 0, [[0.2 * big, 0], [0.001, 0.01]], 'soil', {
    seg: 14
  });
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * TAU + r() * 0.5;
    const lean = 0.1 + r() * 0.26;
    const top = high * (0.6 + r() * 0.4);
    const base = [Math.cos(a) * 0.05, 0.36 * big, Math.sin(a) * 0.05];
    const tip = [Math.cos(a) * lean * high * 0.55, top, Math.sin(a) * lean * high * 0.55];
    const mid = [Math.cos(a) * lean * 0.2 * high, (top + 0.4) / 2, Math.sin(a) * lean * 0.2 * high];
    S.tube([base, mid, tip], (t) => 0.011 - t * 0.006, 'stem', {
      seg: 5
    });
    for (let k = 0; k < 9; k++) {
      const t = 0.34 + k / 9 * 0.68;
      const q = t < 0.5 ? V.add(V.mul(base, 1 - 2 * t), V.mul(mid, 2 * t)) : V.add(V.mul(mid, 2 - 2 * t), V.mul(tip, 2 * t - 1));
      const b = a + (k % 2 ? 1 : -1) * (0.7 + r() * 0.8) + r() * 0.4;
      const d = [Math.cos(b), 0, Math.sin(b)];
      S.leaf(q, d, 0.2 + r() * 0.16, 0.034 + r() * 0.016, 0.13 + r() * 0.05, 0.13 + r() * 0.1, r() < 0.55 ? 'leaf' : 'leaf2', 4);
    }
  }
}
export function hanging(S, long = 1.3, seed = 3) {
  const r = dice(seed);
  S.box(0, 0, 0, 0.36, 0.035, 0.26, 'oak');
  S.lathe(0, 0.018, 0, [[0.001, 0], [0.09, 0], [0.12, 0.17], [0.1, 0.17]], 'pot', {
    seg: 18
  });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * TAU;
    const d = [Math.cos(a) * 0.15, 0, Math.sin(a) * 0.12];
    const l = long * (0.4 + r() * 0.6);
    const pts = [[0, 0.18, 0], [d[0] * 0.6, 0.25, d[2] * 0.6], [d[0], 0.1, d[2]], [d[0] * 1.1, -l * 0.5, d[2] * 1.1], [d[0], -l, d[2]]];
    S.tube(pts, 0.004, 'stem', {
      seg: 4
    });
    const n = Math.round(l * 15);
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const y = 0.12 - l * t;
      const b = r() * TAU;
      S.leaf([d[0] * (1 + 0.1 * Math.sin(t * 3)), y, d[2]], [Math.cos(b), 0, Math.sin(b)], 0.085, 0.032, 0.02, 0.06, r() < 0.5 ? 'leaf' : 'leaf2', 2);
    }
  }
}
/** Upright laths of oak, `w` wide and `h` high, before a dark back. */
export function slats(S, w, h, {
  gap = 0.09,
  wide = 0.055,
  deep = 0.035,
  back = true,
  step = 1
} = {}) {
  if (back) S.box(0, h / 2, -deep, w, h, 0.02, 'oak2', {
    edge: 0,
    step: 0.5
  });
  const n = Math.floor(w / gap);
  for (let i = 0; i < n; i++) {
    S.like(`lath${String(h)}`, -w / 2 + (i + 0.5) * (w / n), 0, 0, 0, 1, () => S.box(0, h / 2, 0, wide, h, deep, 'oak', {
      edge: 0.005,
      step
    }));
  }
}
export function desk(S, w = 3.2) {
  S.at(0, 0.09, 0.36, 0, 1, () => slats(S, w, 0.92));
  S.box(0, 0.045, 0.3, w - 0.1, 0.09, 0.06, 'black');
  S.box(0, 0.53, 0, w - 0.02, 0.9, 0.62, 'oak2', {
    edge: 0.01
  });
  S.box(0, 1.05, 0.02, w + 0.12, 0.06, 0.86, 'white', {
    edge: 0.012,
    step: 0.4
  });
  S.box(0, 1.012, 0.42, w - 0.1, 0.012, 0.02, 'warm', {
    edge: 0
  });
  S.at(0.55, 1.08, -0.06, Math.PI + 0.2, 1, () => {
    S.box(0, 0.012, 0, 0.24, 0.02, 0.18, 'steel');
    S.bar([0, 0.02, -0.02], [0, 0.2, -0.02], 0.016, 'steel', {
      seg: 8
    });
    S.box(0, 0.31, 0, 0.6, 0.36, 0.025, 'black');
    S.box(0, 0.31, 0.0135, 0.57, 0.33, 0.002, 'screen', {
      edge: 0
    });
  });
  S.at(-1.15, 1.08, 0.1, 0, 0.42, () => plant(S, 1.25, 7, 0.9));
  S.box(-0.35, 1.1, 0.15, 0.22, 0.03, 0.3, 'white');
  S.box(-0.35, 1.122, 0.15, 0.2, 0.012, 0.28, 'own');
}
export function lockers(S, n = 6) {
  for (let i = 0; i < n; i++) {
    for (const row of [0, 1]) {
      const name = row === 0 || i % 5 !== 3 ? 'oak' : 'own';
      S.like(`locker${name}`, (i - (n - 1) / 2) * 0.42, 0.63 + row * 1.03, 0, 0, 1, () => {
        const [x, y] = [0, 0];
        S.box(x, y, 0, 0.41, 1.02, 0.48, name, {
          edge: 0.012
        });
        S.box(x + 0.13, y, 0.245, 0.02, 0.12, 0.02, 'black');
        for (let k = 0; k < 3; k++) {
          S.box(x, y + 0.34 + k * 0.035, 0.2415, 0.16, 0.012, 0.003, 'dark', {
            edge: 0
          });
        }
      });
    }
  }
  S.box(0, 0.05, 0, n * 0.42, 0.1, 0.44, 'black');
  S.box(0, 2.18, 0, n * 0.42 + 0.04, 0.05, 0.52, 'oak2');
}
export function seatBench(S, w = 1.6) {
  for (let k = 0; k < 4; k++) {
    S.box(0, 0.45, -0.165 + k * 0.11, w, 0.035, 0.09, 'oak');
  }
  for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) {
    for (const z of [-0.18, 0.18]) {
      S.box(x, 0.215, z, 0.035, 0.43, 0.035, 'steel');
    }
    S.box(x, 0.42, 0, 0.035, 0.03, 0.4, 'steel');
    S.box(x, 0.05, 0, 0.035, 0.03, 0.4, 'steel');
  }
}
export function kettlebell(S, x, z, r = 0.11, name = 'iron') {
  S.at(x, 0, z, 0, 1, () => {
    S.lathe(0, 0, 0, Array.from({
      length: 10
    }, (_, j) => {
      const f = -1.05 + j / 9 * 2.35;
      return [Math.max(0.001, Math.cos(f) * r), r * 0.87 + Math.sin(f) * r];
    }), name, {
      seg: 20
    });
    S.tube([[-0.05, 1.5], [-0.075, 1.85], [-0.062, 2.25], [-0.03, 2.42], [0.03, 2.42], [0.062, 2.25], [0.075, 1.85], [0.05, 1.5]].map(([a, b]) => [a * r / 0.11, b * r, 0]), r * 0.15, name, {
      seg: 8
    });
  });
}
export function box3(S, s = 0.55) {
  S.box(0, s / 2, 0, s, s, s, 'oak', {
    edge: 0.008
  });
  S.box(0, s * 0.8, s / 2 + 0.001, 0.13, 0.04, 0.004, 'dark', {
    edge: 0
  });
}
export function armchair(S, name = 'cloth') {
  S.box(0, 0.3, 0.03, 0.62, 0.2, 0.66, name, {
    edge: 0.06
  });
  S.box(0, 0.45, 0.07, 0.56, 0.16, 0.6, name, {
    edge: 0.06
  });
  S.at(0, 0.62, -0.3, 0, 1, () => S.box(0, 0.08, 0, 0.66, 0.62, 0.17, name, {
    edge: 0.065
  }), -0.18);
  for (const x of [-0.37, 0.37]) {
    S.box(x, 0.44, 0.02, 0.13, 0.4, 0.72, name, {
      edge: 0.055
    });
  }
  for (const x of [-0.3, 0.3]) {
    for (const z of [-0.25, 0.32]) {
      S.bar([x, 0.2, z], [x * 1.08, 0, z * 1.08], 0.019, 'oak2', {
        r2: 0.012,
        seg: 8
      });
    }
  }
}
export function sofa(S, w = 2.1, name = 'cloth') {
  S.box(0, 0.28, 0, w, 0.22, 0.86, name, {
    edge: 0.05
  });
  for (const x of [-w / 4 + 0.05, w / 4 - 0.05]) {
    S.box(x, 0.46, 0.06, w / 2 - 0.13, 0.18, 0.7, name, {
      edge: 0.065
    });
    S.at(x, 0.66, -0.27, 0, 1, () => S.box(0, 0.06, 0, w / 2 - 0.14, 0.46, 0.18, name, {
      edge: 0.075
    }), -0.2);
  }
  S.box(0, 0.5, -0.4, w, 0.6, 0.14, name, {
    edge: 0.05
  });
  for (const s of [-1, 1]) {
    S.box(s * (w / 2 - 0.05), 0.42, 0, 0.17, 0.42, 0.88, name, {
      edge: 0.06
    });
  }
  for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) {
    for (const z of [-0.33, 0.33]) {
      S.bar([x, 0.18, z], [x, 0, z], 0.02, 'oak2', {
        seg: 8
      });
    }
  }
  S.at(-w / 4, 0.68, 0.02, 0.2, 1, () => S.box(0, 0.05, 0, 0.42, 0.4, 0.13, 'own', {
    edge: 0.06
  }), -0.35);
}
export function table(S, r = 0.38, h = 0.42) {
  S.lathe(0, 0, 0, [[0.001, h - 0.035], [r - 0.01, h - 0.035], [r, h - 0.02], [r, h - 0.008], [r - 0.01, h], [0.001, h]], 'oak', {
    seg: 32
  });
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * TAU;
    S.bar([Math.cos(a) * r * 0.55, h - 0.04, Math.sin(a) * r * 0.55], [Math.cos(a) * r * 0.85, 0, Math.sin(a) * r * 0.85], 0.017, 'steel', {
      seg: 8
    });
  }
}
export function pendant(S, drop = 1.2, r = 0.2) {
  S.bar([0, 0, 0], [0, -drop, 0], 0.005, 'black', {
    seg: 5
  });
  S.lathe(0, -drop - r * 0.95, 0, [[r, 0], [r * 0.93, r * 0.45], [r * 0.6, r * 0.82], [r * 0.18, r], [0.01, r * 1.02]], 'black', {
    seg: 24
  });
  S.ball(0, -drop - r * 0.55, 0, r * 0.36, 'warm', {
    seg: 12
  });
}
export function towels(S) {
  S.box(0, 0.86, 0, 1.3, 0.05, 0.45, 'oak');
  S.box(0, 0.42, 0, 1.22, 0.04, 0.42, 'oak');
  S.box(0, 0.06, 0, 1.22, 0.04, 0.42, 'oak');
  for (const x of [-0.62, 0.62]) {
    S.box(x, 0.43, 0, 0.05, 0.86, 0.45, 'oak');
  }
  for (let k = 0; k < 4; k++) {
    S.box(-0.3, 0.92 + k * 0.066, 0, 0.44, 0.06, 0.32, k === 1 ? 'own' : 'towel', {
      edge: 0.022
    });
  }
  for (let i = 0; i < 4; i++) {
    S.at(-0.42 + i * 0.28, 0.44, 0, 0, 0.9, () => kettlebell(S, 0, 0, 0.09 + i * 0.006, i === 2 ? 'own' : 'iron'));
  }
  for (let i = 0; i < 3; i++) {
    S.ball(-0.38 + i * 0.38, 0.22, 0, 0.14, i === 1 ? 'own' : 'black', {
      seg: 18
    });
  }
}
export function platesTree(S) {
  S.box(0, 0.04, 0, 0.62, 0.08, 0.55, 'steel');
  S.bar([-0.16, 0.06, 0], [0, 1.25, 0], 0.035, 'steel', {
    seg: 6
  });
  S.bar([0.16, 0.06, 0], [0, 1.25, 0], 0.035, 'steel', {
    seg: 6
  });
  [[0.36, 0.225, 'iron'], [0.78, 0.2, 'own'], [1.12, 0.15, 'iron']].forEach(([y, r, name]) => {
    for (const s of [-1, 1]) {
      S.bar([s * 0.05, y, 0], [s * 0.38, y, 0], 0.022, 'chrome', {
        seg: 8
      });
      for (const k of [0, 1]) {
        plate(S, s * (0.2 + k * 0.06), y, 0, r, 0.052, k === 1 ? name : 'iron', k === 0);
      }
    }
  });
}
export function mat(S, name = 'own') {
  S.box(0, 0.007, 0, 0.62, 0.014, 1.75, name, {
    edge: 0.004,
    step: 0.3
  });
}
