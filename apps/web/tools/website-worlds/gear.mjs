// WHAT EACH KIND OF BUSINESS TRAINS WITH, beside the gym's own things in `parts.mjs`. Each stands on the floor at 0,0 and faces z, in metres,
// and fits the people of `websitePeople.js`: where a pose has its hands and feet, the thing they are on is here.
import * as A from './parts.mjs';
const TAU = Math.PI * 2;
const SIDES = [-1, 1];
const round = (n, make) => Array.from({
  length: n
}, (_, i) => make(i / n * TAU, i));

/** Colours only some kinds have. */
export function materials(S) {
  return S.mat('deck2', '#C99F6E', {
    gloss: 0.2
  }).mat('mirror', '#D5DBDC', {
    gloss: 1,
    metal: 1
  }).mat('bumpb', '#3E6FA6', {
    gloss: 0.2
  }).mat('bumpy', '#E2B43E', {
    gloss: 0.2
  }).mat('paperlamp', '#FFEFD2', {
    glow: 1.15
  }).mat('linen', '#E9DFCF').mat('sage', '#A9B79B').mat('hide', '#D9CDBE', {
    gloss: 0.22
  }).mat('foam', '#4B4F57').mat('brass', '#C9A25A', {
    gloss: 0.8,
    metal: 0.7
  }).mat('chalk', '#FBFBF8', {
    gloss: 0.3
  }).mat('petal', '#B08060', {
    own: 1,
    glow: 0.22
  }).mat('petal2', '#FFF3E6', {
    glow: 0.3
  }).mat('turf', '#6F9A55');
}

/** A low step for a class, where `step` puts its foot. */
export function step(S) {
  S.box(0, 0.045, 0.36, 0.66, 0.09, 0.3, 'foam', {
    edge: 0.015
  });
  S.box(0, 0.135, 0.36, 0.86, 0.09, 0.38, 'own', {
    edge: 0.03,
    step: 0.5
  });
}

/** A bike that stands still: its seat 0.92 high, its pedals where `bike` has its feet. */
export function spinBike(S) {
  for (const z of [-0.55, 0.62]) {
    S.box(0, 0.04, z, 0.52, 0.06, 0.09, 'steel');
  }
  S.box(0, 0.09, 0.03, 0.09, 0.06, 1.15, 'steel');
  S.bar([0, 0.1, -0.35], [0, 0.86, -0.16], 0.036, 'black', {
    seg: 8
  });
  S.bar([0, 0.3, 0.2], [0, 1.12, 0.46], 0.036, 'black', {
    seg: 8
  });
  S.bar([0, 0.34, -0.26], [0, 0.4, 0.2], 0.036, 'own', {
    seg: 8
  });
  S.box(0, 0.9, -0.17, 0.19, 0.07, 0.27, 'seat', {
    edge: 0.03
  });
  S.bar([-0.045, 0.36, 0.52], [0.045, 0.36, 0.52], 0.25, 'iron', {
    seg: 22
  });
  S.bar([-0.05, 0.36, 0.52], [0.05, 0.36, 0.52], 0.17, 'own', {
    seg: 18
  });
  S.bar([-0.1, 0.36, 0.17], [0.1, 0.36, 0.17], 0.06, 'steel', {
    seg: 12
  });
  for (const s of SIDES) {
    S.tube([[s * 0.05, 1.12, 0.46], [s * 0.2, 1.17, 0.5], [s * 0.2, 1.2, 0.68]], 0.017, 'black', {
      seg: 6
    });
  }
  S.box(0, 1.24, 0.5, 0.17, 0.11, 0.02, 'screen', {
    edge: 0.005
  });
}

/** A rowing machine, for `row`: its rail along z, the wheel in front. */
export function rower(S) {
  S.box(0, 0.29, -0.08, 0.075, 0.06, 1.42, 'steel', {
    step: 0.8
  });
  S.box(0, 0.35, -0.1, 0.3, 0.05, 0.24, 'black', {
    edge: 0.02
  });
  S.box(0, 0.04, -0.72, 0.44, 0.06, 0.08, 'black');
  S.bar([0, 0.04, -0.72], [0, 0.28, -0.72], 0.028, 'steel', {
    seg: 8
  });
  S.box(0, 0.05, 1.12, 0.56, 0.07, 0.12, 'black');
  for (const s of SIDES) {
    S.at(s * 0.1, 0.27, 0.56, 0, 1, () => S.box(0, 0, 0, 0.12, 0.3, 0.03, 'black', {
      edge: 0.01
    }), -0.7);
  }
  S.bar([-0.09, 0.4, 0.98], [0.09, 0.4, 0.98], 0.28, 'iron', {
    seg: 22
  });
  S.bar([-0.1, 0.4, 0.98], [0.1, 0.4, 0.98], 0.2, 'own', {
    seg: 18
  });
  S.bar([0, 0.6, 0.86], [0, 1.02, 0.62], 0.022, 'steel', {
    seg: 8
  });
  S.box(0, 1.05, 0.6, 0.2, 0.15, 0.03, 'screen', {
    edge: 0.008
  });
}

/** A Pilates reformer, for `reformer` and `straps`; its carriage moves by itself in Drive (`carriage`: whether it stands on this one). */
export function reformer(S, carriage = true) {
  for (const s of SIDES) {
    S.box(s * 0.33, 0.31, -0.08, 0.07, 0.13, 2.2, 'oak', {
      edge: 0.015,
      step: 0.8
    });
    for (const z of [-1.08, 0.92]) {
      S.box(s * 0.33, 0.13, z, 0.07, 0.26, 0.09, 'oak');
    }
    S.bar([s * 0.3, 0.36, -1.1], [s * 0.3, 0.66, -1.1], 0.018, 'steel', {
      seg: 8
    });
    S.bar([s * 0.3, 0.63, -1.12], [s * 0.3, 0.63, -1.04], 0.04, 'black', {
      seg: 12
    });
    S.bar([s * 0.3, 0.36, 0.8], [s * 0.3, 0.76, 0.94], 0.02, 'chrome', {
      seg: 8
    });
  }
  for (const z of [-1.12, 0.98]) {
    S.box(0, 0.31, z, 0.72, 0.13, 0.07, 'oak');
  }
  S.bar([-0.31, 0.76, 0.94], [0.31, 0.76, 0.94], 0.036, 'own', {
    seg: 12
  });
  S.box(0, 0.345, 0.78, 0.58, 0.05, 0.28, 'hide', {
    edge: 0.02
  });
  for (const x of [-0.16, 0, 0.16]) {
    S.bar([x, 0.27, 0.62], [x, 0.27, 0.3], 0.02, 'chrome', {
      seg: 6
    });
  }
  if (carriage) S.at(0, 0, -0.35, 0, 1, () => reformerCarriage(S));
}
/** What somebody lies on, its middle at 0. */
export function reformerCarriage(S) {
  S.box(0, 0.385, 0, 0.6, 0.08, 1.02, 'hide', {
    edge: 0.03,
    step: 0.5
  });
  for (const s of SIDES) {
    S.box(s * 0.17, 0.47, -0.44, 0.1, 0.13, 0.07, 'foam', {
      edge: 0.025
    });
  }
  S.at(0, 0.45, -0.6, 0, 1, () => S.box(0, 0, 0, 0.3, 0.06, 0.24, 'own', {
    edge: 0.025
  }), 0.18);
}

/** A mat on the floor, for whoever is at 0,0; `far`: how far on its middle is. */
export const mat = (S, name = 'own', far = 0) => S.box(0, 0.012, far, 0.66, 0.024, 1.86, name, {
  edge: 0.007,
  step: 0.6
});
/** A mat rolled up, along x. */
export function rolled(S, name = 'own', r = 0.075, half = 0.31) {
  S.bar([-half, 0, 0], [half, 0, 0], r, name, {
    seg: 14,
    step: 2
  });
  for (const s of SIDES) {
    S.bar([s * half * 0.55 - 0.02, 0, 0], [s * half * 0.55 + 0.02, 0, 0], r * 1.06, 'linen', {
      seg: 14,
      step: 2
    });
  }
}
/** Rolled mats in a shelf of oak, `w` wide. */
export function matShelf(S, w = 1.8, rows = 4) {
  const high = 0.12 + rows * 0.3;
  for (const s of SIDES) {
    S.box(s * w / 2, high / 2, 0, 0.05, high, 0.5, 'oak');
  }
  for (let k = 0; k <= rows; k++) {
    S.box(0, 0.06 + k * 0.3, 0, w, 0.035, 0.5, 'oak', {
      step: 1
    });
  }
  S.box(0, high / 2, -0.24, w, high, 0.02, 'oak2', {
    step: 1
  });
  const n = Math.floor(w / 0.21);
  for (let k = 0; k < rows; k++) {
    for (let i = 0; i < n; i++) {
      const name = ['own', 'sage', 'linen', 'own', 'foam'][(i * 2 + k * 3) % 5];
      S.like(`end${name}`, -w / 2 + w * (i + 0.5) / n, 0.18 + k * 0.3, 0.02, Math.PI / 2, 1, () => S.bar([-0.24, 0, 0], [0.24, 0, 0], 0.088, name, {
        seg: 12,
        step: 2
      }));
    }
  }
}
export const block = (S, name = 'oak') => S.box(0, 0.05, 0, 0.23, 0.1, 0.15, name, {
  edge: 0.012
});
/** A long cushion, along x. */
export const bolster = (S, name = 'own') => S.box(0, 0.09, 0, 0.66, 0.18, 0.24, name, {
  edge: 0.08
});
/** A round cushion to sit on. */
export const cushion = (S, name = 'own') => S.lathe(0, 0, 0, [[0.001, 0], [0.17, 0], [0.2, 0.05], [0.18, 0.1], [0.001, 0.12]], name, {
  seg: 18
});
/** A singing bowl on its cushion. */
export function bowl(S) {
  S.lathe(0, 0, 0, [[0.001, 0], [0.13, 0], [0.15, 0.04], [0.12, 0.08], [0.001, 0.08]], 'own', {
    seg: 18
  });
  S.lathe(0, 0.08, 0, [[0.001, 0], [0.07, 0], [0.13, 0.07], [0.14, 0.14], [0.125, 0.14], [0.11, 0.06], [0.001, 0.02]], 'brass', {
    seg: 22
  });
}
/** A lamp of white paper, hanging `drop` from the ceiling. */
export function lantern(S, drop = 1.2, r = 0.34) {
  S.bar([0, 0, 0], [0, -drop + r * 0.8, 0], 0.006, 'black', {
    seg: 5
  });
  S.ball(0, -drop, 0, r, 'paperlamp', {
    seg: 22,
    flat: 0.86
  });
}
export const bigBall = (S, r = 0.32, name = 'own') => S.ball(0, r, 0, r, name, {
  seg: 20
});
/** Big balls in a frame of steel, two rows of them. */
export function ballRack(S, w = 2.2) {
  const n = Math.floor(w / 0.72);
  for (const s of SIDES) {
    for (const z of [-0.26, 0.26]) {
      S.bar([s * w / 2, 0, z], [s * w / 2, 1.5, z], 0.02, 'steel', {
        seg: 6
      });
    }
  }
  for (const [k, y] of [0.12, 0.92].entries()) {
    for (const z of [-0.2, 0.2]) {
      S.bar([-w / 2, y, z], [w / 2, y, z], 0.018, 'steel', {
        seg: 6,
        step: 3
      });
    }
    for (let i = 0; i < n; i++) {
      S.ball(-w / 2 + w * (i + 0.5) / n, y + 0.27, 0, 0.31, ['own', 'linen', 'foam'][(i + k) % 3], {
        seg: 16
      });
    }
  }
}
/** A ring to press between the hands or the knees. */
export function pilatesRing(S, r = 0.19, thick = 0.014) {
  S.tube(round(25, (f) => [Math.cos(f * (25 / 24)) * r, Math.sin(f * (25 / 24)) * r, 0]), thick, 'steel', {
    seg: 6
  });
  for (const s of SIDES) {
    S.box(s * r, 0, 0, thick * 3.4, r * 0.62, thick * 4, 'own', {
      edge: thick
    });
  }
}
/** A round-backed barrel with a ladder, to stretch over. */
export function barrel(S) {
  S.at(0, 0.62, 0.3, 0, 1, () => S.bar([-0.3, 0, 0], [0.3, 0, 0], 0.32, 'hide', {
    seg: 26,
    step: 1
  }));
  for (const s of SIDES) {
    S.box(s * 0.33, 0.45, 0.3, 0.03, 0.8, 0.5, 'oak', {
      edge: 0.01
    });
  }
  for (const s of SIDES) {
    S.box(s * 0.33, 0.5, -0.5, 0.045, 1.0, 0.06, 'oak');
  }
  for (let k = 0; k < 4; k++) {
    S.bar([-0.33, 0.2 + k * 0.23, -0.5], [0.33, 0.2 + k * 0.23, -0.5], 0.02, 'oak', {
      seg: 8
    });
  }
  for (const s of SIDES) {
    S.box(s * 0.33, 0.05, -0.1, 0.05, 0.08, 1.0, 'oak');
  }
}

/** A frame to hang from, `bays` long, each 1.8 wide and its bar 2.17 high, as `pullup` has its hands. */
export function longRig(S, bays = 3, {
  deep = 0,
  rings = []
} = {}) {
  const w = bays * 1.8;
  for (let i = 0; i <= bays; i++) {
    for (const z of deep > 0 ? [0, -deep] : [0]) {
      const x = -w / 2 + i * 1.8;
      S.box(x, 1.36, z, 0.085, 2.72, 0.085, 'steel', {
        step: 0.7
      });
      S.box(x, 0.03, z, 0.14, 0.06, deep > 0 ? 0.24 : 0.9, 'steel');
      if (deep > 0) S.box(x, 2.68, -deep / 2, 0.07, 0.07, deep, 'steel');
    }
  }
  for (const z of deep > 0 ? [0, -deep] : [0]) {
    S.box(0, 2.68, z, w, 0.07, 0.07, 'steel', {
      step: 1
    });
    S.bar([-w / 2 - 0.05, 2.17, z], [w / 2 + 0.05, 2.17, z], 0.03, 'own', {
      seg: 8,
      step: 1.8
    });
  }
  for (const bay of rings) {
    for (const s of SIDES) {
      const x = -w / 2 + (bay + 0.5) * 1.8 + s * 0.25;
      S.bar([x, 2.66, 0.02], [x, 1.62, 0.02], 0.012, 'linen', {
        seg: 5
      });
      S.at(x, 1.5, 0.02, 0, 1, () => S.tube(round(17, (f) => [Math.cos(f * (17 / 16)) * 0.115, Math.sin(f * (17 / 16)) * 0.115, 0]), 0.016, 'oak', {
        seg: 6
      }));
    }
  }
}
/** A rope to climb, hanging `long` from 0. */
export const climbRope = (S, long = 3.4) => {
  S.bar([0, 0, 0], [0, -long, 0], 0.024, 'linen', {
    seg: 7,
    step: 0.8
  });
  S.ball(0, -long, 0, 0.05, 'linen', {
    seg: 8
  });
};
/** A big clock with its figures lit, `y` high on a stand, or on a wall (`y` null). */
export function timer(S, y = 2.6) {
  if (y !== null) for (const s of SIDES) {
    S.bar([s * 0.5, 0, 0], [s * 0.5, y, 0], 0.035, 'steel', {
      seg: 8
    });
  }
  S.at(0, y ?? 0, 0, 0, 1, () => {
    S.box(0, 0, 0.02, 1.5, 0.46, 0.1, 'black', {
      edge: 0.02
    });
    // 12:45, each figure seven strokes.
    const ON = {
      1: 'bc',
      2: 'abged',
      4: 'fgbc',
      5: 'afgcd'
    };
    const AT = {
      a: [0, 0.13, 1],
      b: [0.075, 0.065, 0],
      c: [0.075, -0.065, 0],
      d: [0, -0.13, 1],
      e: [-0.075, -0.065, 0],
      f: [-0.075, 0.065, 0],
      g: [0, 0, 1]
    };
    [[-0.5, 1], [-0.22, 2], [0.22, 4], [0.5, 5]].forEach(([x, n]) => {
      for (const stroke of ON[n]) {
        const [a, b, flat] = AT[stroke];
        S.box(x + a, b, 0.075, flat ? 0.13 : 0.026, flat ? 0.026 : 0.11, 0.012, 'own', {
          edge: 0
        });
      }
    });
    for (const b of [-0.06, 0.06]) {
      S.box(0, b, 0.075, 0.03, 0.03, 0.012, 'own', {
        edge: 0
      });
    }
  });
}
/** A loaded bar with a CrossFit box's coloured plates, along x, its middle at `y`. */
export function colourBar(S, y = 0.225, z = 0) {
  S.bar([-1.08, y, z], [1.08, y, z], 0.0145, 'chrome', {
    seg: 8,
    step: 1
  });
  for (const s of SIDES) {
    [['own', 0.075], ['bumpb', 0.06], ['bumpy', 0.05]].reduce((x, [name, w]) => {
      S.bar([s * x, y, z], [s * (x + w), y, z], 0.225, name, {
        seg: 22,
        step: 2
      });
      S.bar([s * (x + w), y, z], [s * (x + w + 0.004), y, z], 0.07, 'steel', {
        seg: 14
      });
      return x + w + 0.006;
    }, 0.68);
  }
}
/** Its plates standing in a row. */
export function plateStack(S, n = 6) {
  S.box(0, 0.05, 0, n * 0.1 + 0.1, 0.1, 0.36, 'steel');
  for (let i = 0; i < n; i++) {
    S.bar([(i - n / 2) * 0.1 + 0.02, 0.29, 0], [(i - n / 2) * 0.1 + 0.08, 0.29, 0], 0.225, ['own', 'bumpb', 'bumpy', 'iron'][i % 4], {
      seg: 20
    });
  }
}
/** Soft heavy balls in a stand. */
export function wallBalls(S, w = 1.6) {
  const n = Math.floor(w / 0.38);
  for (const s of SIDES) {
    for (const z of [-0.17, 0.17]) {
      S.bar([s * w / 2, 0, z], [s * w / 2, 1.3, z], 0.02, 'steel', {
        seg: 6
      });
    }
  }
  for (const [k, y] of [0.16, 0.58, 1.0].entries()) {
    for (const z of [-0.12, 0.12]) {
      S.bar([-w / 2, y, z], [w / 2, y, z], 0.016, 'steel', {
        seg: 6,
        step: 3
      });
    }
    for (let i = 0; i < n; i++) {
      S.ball(-w / 2 + w * (i + 0.5) / n, y + 0.17, 0, 0.17, ['black', 'own', 'black', 'bumpb'][(i + k) % 4], {
        seg: 14
      });
    }
  }
}
/** A tractor's tyre, lying down. */
export function tyre(S) {
  S.lathe(0, 0, 0, [[0.34, 0.06], [0.4, 0], [0.62, 0], [0.7, 0.06], [0.7, 0.3], [0.62, 0.36], [0.4, 0.36], [0.34, 0.3], [0.34, 0.06]], 'black', {
    seg: 26
  });
  round(18, (f) => S.at(0, 0.18, 0, -f, 1, () => S.box(0.7, 0, 0, 0.05, 0.3, 0.09, 'black', {
    edge: 0.01
  })));
}
/** Boxes to jump on, 0.5 high, where `boxjump` lands. */
export const jumpBox = (S) => S.at(0, 0, 0.62, 0, 1, () => A.box3(S, 0.5));

/** A round floor of boards, `r` across its half and `h` high. */
export function deck(S, r, h = 0.3) {
  S.lathe(0, 0, 0, [[r - 0.06, 0], [r - 0.02, 0.02], [r - 0.02, h - 0.05], [r, h - 0.04], [r, h - 0.005], [r - 0.01, h]], 'oak2', {
    seg: 44
  });
  // Its top in rings, so that the light on it is there to be seen.
  S.lathe(0, h, 0, [...Array.from({
    length: 6
  }, (_, i) => [(r - 0.01) * (6 - i) / 6, 0]), [0.001, 0]], 'deck', {
    seg: 44
  });
}
/** Where somebody is treated: a padded table on wheels. */
export function couch(S) {
  S.box(0, 0.72, 0.18, 0.68, 0.11, 1.3, 'hide', {
    edge: 0.04,
    step: 0.6
  });
  S.at(0, 0.74, -0.5, 0, 1, () => S.box(0, 0.02, -0.27, 0.68, 0.11, 0.56, 'hide', {
    edge: 0.04
  }), 0.3);
  S.box(0, 0.63, 0, 0.5, 0.06, 1.6, 'steel');
  for (const s of SIDES) {
    for (const z of [-0.6, 0.6]) {
      S.bar([s * 0.22, 0.6, z], [s * 0.27, 0.05, z * 1.05], 0.022, 'steel', {
        seg: 6
      });
    }
  }
  S.box(0, 0.06, 0, 0.62, 0.05, 1.4, 'steel');
  S.box(0, 0.8, 0.5, 0.5, 0.03, 0.36, 'own', {
    edge: 0.01
  });
}
/** A wall to pull bands from, with rungs. */
export function rungs(S, w = 0.9, h = 2.4) {
  for (const s of SIDES) {
    S.box(s * w / 2, h / 2, 0, 0.06, h, 0.12, 'oak', {
      step: 0.8
    });
  }
  for (let k = 0; k < 13; k++) {
    S.bar([-w / 2, 0.16 + k * 0.17, 0.02], [w / 2, 0.16 + k * 0.17, 0.02], 0.019, 'oak', {
      seg: 7,
      step: 1
    });
  }
}
/** Mirrors on a wall that faces z, `w` wide, in panels 1.25 wide. */
export function mirrors(S, w, h = 2.4) {
  const n = Math.round(w / 1.25);
  S.box(0, h / 2 + 0.12, 0.01, w + 0.08, h + 0.08, 0.02, 'steel', {
    step: 1.4
  });
  for (let i = 0; i < n; i++) {
    S.box(-w / 2 + w * (i + 0.5) / n, h / 2 + 0.12, 0.024, w / n - 0.012, h, 0.012, 'mirror', {
      edge: 0,
      step: 0.7
    });
  }
}
/** A rail to hold, `w` long, on a wall that faces z. */
export function barre(S, w) {
  for (const y of [0.82, 1.08]) {
    S.bar([-w / 2, y, 0.24], [w / 2, y, 0.24], 0.022, 'oak', {
      seg: 8,
      step: 1.2
    });
  }
  const n = Math.round(w / 1.6);
  for (let i = 0; i <= n; i++) {
    S.tube([[-w / 2 + w * i / n, 0.7, 0.03], [-w / 2 + w * i / n, 0.74, 0.24], [-w / 2 + w * i / n, 1.08, 0.24]], 0.014, 'steel', {
      seg: 6
    });
  }
}
/** A board with the day's session on it, on a wall that faces z. */
export function sessionBoard(S, w = 2.6, h = 1.5) {
  S.box(0, 0, 0.02, w, h, 0.04, 'black', {
    edge: 0.01,
    step: 0.6
  });
  S.box(0, 0, 0.045, w - 0.1, h - 0.1, 0.01, 'chalk', {
    edge: 0,
    step: 0.6
  });
  S.box(-w * 0.22, h * 0.3, 0.053, w * 0.36, 0.09, 0.006, 'own', {
    edge: 0
  });
  [0.62, 0.5, 0.7, 0.44].forEach((long, k) => S.box(-w * 0.4 + w * long * 0.55 / 2, h * 0.1 - k * 0.2, 0.053, w * long * 0.55, 0.045, 0.006, 'steel', {
    edge: 0
  }));
  for (let k = 0; k < 5; k++) {
    for (const x of [0.24, 0.38]) {
      S.box(w * x, h * 0.28 - k * 0.19, 0.053, 0.2, 0.035, 0.006, k === 1 ? 'own' : 'foam', {
        edge: 0
      });
    }
  }
}
// ── Great things: what lies across the road and what turns over the roof.
/** A dumb-bell along z, its middle at 0, `half` long each way and its ends `r` round. */
export function greatDumbbell(S, half, r) {
  S.bar([0, 0, -half * 0.62], [0, 0, half * 0.62], r * 0.16, 'chrome', {
    seg: 14,
    step: 1
  });
  for (const s of SIDES) {
    S.bar([0, 0, s * half * 0.6], [0, 0, s * half * 0.67], r * 0.3, 'chrome', {
      seg: 16
    });
    S.bar([0, 0, s * half * 0.67], [0, 0, s * half * 0.79], r, 'own', {
      seg: 8
    });
    S.bar([0, 0, s * half * 0.8], [0, 0, s * half * 0.92], r * 0.86, 'iron', {
      seg: 8
    });
    S.bar([0, 0, s * half * 0.92], [0, 0, s * half], r * 0.62, 'own', {
      seg: 8
    });
  }
}
/** A mat rolled up along z, tied with two bands. */
export function greatRoll(S, half, r) {
  S.bar([0, 0, -half], [0, 0, half], r, 'own', {
    seg: 30,
    step: 0.8
  });
  for (const s of SIDES) {
    S.bar([0, 0, s * half * 0.5 - r * 0.22], [0, 0, s * half * 0.5 + r * 0.22], r * 1.04, 'linen', {
      seg: 30
    });
    // The mat's own turns, seen at its end.
    S.at(0, 0, s * (half + 0.004), 0, 1, () => S.tube(Array.from({
      length: 60
    }, (_, i) => [Math.cos(i * 0.42) * r * (0.12 + 0.8 * i / 59), Math.sin(i * 0.42) * r * (0.12 + 0.8 * i / 59), 0]), r * 0.028, 'linen', {
      seg: 5
    }));
  }
}
/** A foam roller along z, its pattern raised. */
export function greatFoam(S, half, r, bumps = 0.62) {
  S.bar([0, 0, -half], [0, 0, half], r * 0.96, 'own', {
    seg: 28,
    step: 0.8
  });
  for (const s of SIDES) {
    S.bar([0, 0, s * half], [0, 0, s * (half + 0.01)], r * 0.6, 'foam', {
      seg: 24
    });
  }
  const rows = Math.round(half * 2 / (r * bumps));
  for (let k = 0; k < rows; k++) {
    round(9, (f) => {
      const a = f + k % 2 * (TAU / 18);
      const z = -half + (k + 0.5) * half * 2 / rows;
      S.at(0, 0, z, 0, 1, () => S.box(0, r * 0.955, 0, r * 0.46, r * 0.09, half * 1.6 / rows, 'own', {
        edge: r * 0.035
      }), 0, a);
    });
  }
}
/** A lotus flower, open. */
export function lotus(S, r = 1) {
  const m = S.id('petal');
  const pale = S.id('petal2');
  for (const [n, long, up, name, off] of [[8, 1.0, 0.35, m, 0], [8, 0.92, 0.75, m, 0.5], [6, 0.7, 1.15, pale, 0.2]]) {
    round(n, (f) => {
      const a = f + off * TAU / n;
      // One petal: a pointed dish, drawn on both of its sides.
      for (const back of [false, true]) {
        const g = [];
        for (let j = 0; j <= 7; j++) {
          for (let i = -2; i <= 2; i++) {
            const t = j / 7;
            const wide = 0.3 * Math.sin(Math.PI * Math.min(0.985, 0.1 + 0.89 * t)) ** 0.9;
            const u = i / 2;
            const out = long * Math.cos(up) * t + 0.08;
            const high = long * Math.sin(up) * t + 0.22 * t * t + 0.12 * u * u * wide * 3;
            const x = u * wide;
            const s = [Math.cos(a), Math.sin(a)];
            const nn = [-Math.sin(up) * (back ? -1 : 1), Math.cos(up) * (back ? -1 : 1), -u * 0.5 * (back ? -1 : 1)];
            g.push(S.vert([(s[0] * out - s[1] * x) * r, high * r, (s[1] * out + s[0] * x) * r], [s[0] * nn[0] - s[1] * nn[2], nn[1], s[1] * nn[0] + s[0] * nn[2]], name));
          }
        }
        for (let j = 0; j < 7; j++) {
          for (let i = 0; i < 4; i++) {
            const [p, q, v, w] = [j * 5 + i, j * 5 + i + 1, (j + 1) * 5 + i + 1, (j + 1) * 5 + i].map((k) => g[k]);
            if (back) {
              S.tri(p, q, v);
              S.tri(p, v, w);
            } else {
              S.tri(p, v, q);
              S.tri(p, w, v);
            }
          }
        }
      }
    });
  }
  S.lathe(0, 0.1 * r, 0, [[0.001, 0], [0.12 * r, 0.02 * r], [0.14 * r, 0.14 * r], [0.001, 0.18 * r]], 'brass', {
    seg: 16
  });
}
/** A stopwatch, standing up and facing z both ways. */
export function stopwatch(S, r = 1) {
  S.bar([0, r, -0.17 * r], [0, r, 0.17 * r], r, 'own', {
    seg: 36
  });
  for (const s of SIDES) {
    S.bar([0, r, s * 0.17 * r], [0, r, s * 0.19 * r], r * 0.84, 'white', {
      seg: 32
    });
    round(12, (f, i) => S.at(0, r, s * 0.2 * r, 0, 1, () => S.box(0, r * 0.7, 0, r * (i % 3 === 0 ? 0.07 : 0.035), r * 0.14, 0.02 * r, 'iron', {
      edge: 0
    }), 0, f));
    S.at(0, r, s * 0.215 * r, 0, 1, () => S.box(0, r * 0.27, 0, r * 0.06, r * 0.62, 0.02 * r, 'red', {
      edge: 0
    }), 0, -0.7 * s);
    S.bar([0, r, s * 0.19 * r], [0, r, s * 0.24 * r], r * 0.08, 'iron', {
      seg: 14
    });
  }
  S.bar([0, 1.98 * r, 0], [0, 2.18 * r, 0], r * 0.1, 'chrome', {
    seg: 12
  });
  S.bar([0, 2.18 * r, 0], [0, 2.34 * r, 0], r * 0.19, 'chrome', {
    seg: 16
  });
  for (const s of SIDES) {
    S.at(0, r, 0, 0, 1, () => S.bar([0, r * 0.98, 0], [0, r * 1.18, 0], r * 0.09, 'chrome', {
      seg: 10
    }), 0, s * 0.75);
  }
}
/** Three plates of a CrossFit box, one before the other, standing up. */
export function greatPlates(S, r = 1) {
  [['own', 1, 0], ['bumpb', 0.86, 0.2], ['bumpy', 0.72, 0.38]].forEach(([name, k, z]) => {
    for (const s of z === 0 ? [0] : SIDES) {
      S.bar([0, r, s * z * r - 0.1 * r], [0, r, s * z * r + 0.1 * r], r * k, name, {
        seg: 34
      });
      S.bar([0, r, s * z * r - 0.115 * r], [0, r, s * z * r + 0.115 * r], r * k * 0.36, 'steel', {
        seg: 20
      });
    }
  });
  S.bar([0, r, -0.8 * r], [0, r, 0.8 * r], r * 0.1, 'chrome', {
    seg: 14
  });
}
