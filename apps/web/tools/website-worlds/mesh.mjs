// The modelling kit of the two 3D worlds: solids and flat surfaces, each of a named material. Runs on the laptop only.
const mul = (a, b) => {
  const r = new Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 4; j++) {
      r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0);
    }
  }
  return r;
};
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }
};
const lin = (hex) => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
/** A steady random row of numbers. */
export const dice = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = s + 0x6d2b79f5 >>> 0;
    let t = s;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
};
export class Scene {
  constructor() {
    this.mats = [];
    this.ids = new Map();
    this.layers = {};
    this.surfaces = [];
    this.lights = [];
    this.marks = {};
    this.M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
    this.stack = [];
    this.layer('still');
  }
  /** `own`: how much of its colour is the business's; `gloss`, `metal`, `glow` 0 to 1 or more; `thin`: seen from both sides. */
  mat(name, hex, {
    own = 0,
    gloss = 0,
    metal = 0,
    glow = 0,
    thin = false
  } = {}) {
    this.ids.set(name, this.mats.length);
    this.mats.push({
      name,
      rgb: lin(hex),
      own,
      gloss,
      metal,
      glow,
      thin
    });
    return this;
  }
  id(name) {
    const i = this.ids.get(name);
    if (i === undefined) throw new Error(`no material ${name}`);
    return i;
  }
  layer(name, fn) {
    const was = this.now;
    this.now = this.layers[name] ??= {
      P: [],
      N: [],
      M: [],
      I: []
    };
    if (fn) {
      fn();
      this.now = was;
    }
  }
  at(x, y, z, turn = 0, size = 1, fn = undefined, tilt = 0, roll = 0) {
    this.stack.push(this.M);
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [cx, sx] = [Math.cos(tilt), Math.sin(tilt)];
    const [cz, sz] = [Math.cos(roll), Math.sin(roll)];
    let m = mul([c, 0, s, x, 0, 1, 0, y, -s, 0, c, z], [1, 0, 0, 0, 0, cx, -sx, 0, 0, sx, cx, 0]);
    m = mul(m, [cz, -sz, 0, 0, sz, cz, 0, 0, 0, 0, 1, 0]);
    this.M = mul(this.M, mul(m, [size, 0, 0, 0, 0, size, 0, 0, 0, 0, size, 0]));
    fn();
    this.M = this.stack.pop();
  }
  /** What stands in a world more than once: made the first time `key` is asked for, sent once, and set down at each place. */
  like(key, x, y, z, turn, size, fn) {
    if (this.making) {
      this.at(x, y, z, turn, size, fn);
      return;
    }
    const all = this.protos ??= {};
    let one = all[key];
    if (!one) {
      const was = [this.now, this.M];
      this.now = one = all[key] = {
        P: [],
        N: [],
        M: [],
        I: []
      };
      this.M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
      this.making = true;
      fn();
      this.making = false;
      [this.now, this.M] = was;
    }
    const L = this.now;
    const first = L.P.length / 3;
    const n = one.P.length / 3;
    this.at(x, y, z, turn, size, () => {
      for (let i = 0; i < n; i++) {
        this.vert(one.P.slice(i * 3, i * 3 + 3), one.N.slice(i * 3, i * 3 + 3), one.M[i]);
      }
      for (const i of one.I) {
        L.I.push(first + i);
      }
      (L.placed ??= []).push({
        key,
        first,
        n,
        from: L.I.length - one.I.length,
        k: one.I.length,
        m: this.M.slice()
      });
    });
  }
  p(v) {
    const m = this.M;
    return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + m[3], m[4] * v[0] + m[5] * v[1] + m[6] * v[2] + m[7], m[8] * v[0] + m[9] * v[1] + m[10] * v[2] + m[11]];
  }
  n(v) {
    const m = this.M;
    return V.norm([m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[4] * v[0] + m[5] * v[1] + m[6] * v[2], m[8] * v[0] + m[9] * v[1] + m[10] * v[2]]);
  }
  vert(p, n, mat) {
    const L = this.now;
    const i = L.P.length / 3;
    L.P.push(...this.p(p));
    L.N.push(...this.n(n));
    L.M.push(mat);
    return i;
  }
  tri(a, b, c) {
    this.now.I.push(a, b, c);
  }
  /** A box by its middle and its size, its edges cut off a little so that light runs along them. `step`: its faces are in pieces no
   *  longer than this, for the light on them. */
  box(x, y, z, w, h, d, name, {
    edge = Math.min(0.012, w * 0.2, h * 0.2, d * 0.2),
    step = 0.6
  } = {}) {
    const m = this.id(name);
    const S = [w / 2, h / 2, d / 2];
    const C = [x, y, z];
    const cor = new Map();
    const face = (ax, sg) => {
      const u = (ax + 1) % 3;
      const v = (ax + 2) % 3;
      const U = S[u] - edge;
      const W = S[v] - edge;
      const nu = Math.max(1, Math.ceil(2 * U / step));
      const nv = Math.max(1, Math.ceil(2 * W / step));
      const n = [0, 0, 0];
      n[ax] = sg;
      const g = [];
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const q = [...C];
          q[ax] += sg * S[ax];
          q[u] += -U + 2 * U * i / nu;
          q[v] += -W + 2 * W * j / nv;
          g.push(this.vert(q, n, m));
        }
      }
      const at = (i, j) => g[j * (nu + 1) + i];
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          const [a, b, c, e] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          if (sg > 0) {
            this.tri(a, b, c);
            this.tri(a, c, e);
          } else {
            this.tri(a, c, b);
            this.tri(a, e, c);
          }
        }
      }
      for (const [i, j, su, sv] of [[0, 0, -1, -1], [nu, 0, 1, -1], [0, nv, -1, 1], [nu, nv, 1, 1]]) {
        const s = [0, 0, 0];
        s[ax] = sg;
        s[u] = su;
        s[v] = sv;
        cor.set(`${ax}|${s}`, at(i, j));
      }
    };
    for (const ax of [0, 1, 2]) {
      for (const sg of [-1, 1]) {
        face(ax, sg);
      }
    }
    if (edge <= 0) return;
    const turn = (a, b, c, out) => {
      const P = this.now.P;
      const g = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      const f = V.cross(V.sub(g(b), g(a)), V.sub(g(c), g(a)));
      if (V.dot(f, this.n(out)) >= 0) this.tri(a, b, c);else this.tri(a, c, b);
    };
    for (const ax of [0, 1, 2]) {
      const u = (ax + 1) % 3;
      const v = (ax + 2) % 3;
      for (const su of [-1, 1]) {
        for (const sv of [-1, 1]) {
          const s0 = [0, 0, 0];
          const s1 = [0, 0, 0];
          s0[ax] = -1;
          s1[ax] = 1;
          s0[u] = s1[u] = su;
          s0[v] = s1[v] = sv;
          const [a, b, c, e] = [cor.get(`${u}|${s0}`), cor.get(`${u}|${s1}`), cor.get(`${v}|${s1}`), cor.get(`${v}|${s0}`)];
          const out = [0, 0, 0];
          out[u] = su;
          out[v] = sv;
          turn(a, b, c, out);
          turn(a, c, e, out);
        }
      }
    }
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        for (const c of [-1, 1]) {
          const s = [a, b, c];
          turn(cor.get(`0|${s}`), cor.get(`1|${s}`), cor.get(`2|${s}`), s);
        }
      }
    }
  }
  /** A round bar from `a` to `b`. */
  bar(a, b, r, name, {
    r2 = r,
    seg = 10,
    caps = true,
    step = 0.8
  } = {}) {
    const m = this.id(name);
    const d = V.sub(b, a);
    const l = V.len(d);
    const ax = V.norm(d);
    const t = V.norm(V.cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const o = V.cross(ax, t);
    const k = Math.max(1, Math.ceil(l / step));
    const g = [];
    const lean = (r - r2) / l;
    for (let j = 0; j <= k; j++) {
      for (let i = 0; i <= seg; i++) {
        const f = i / seg * 2 * Math.PI;
        const n = V.add(V.mul(t, Math.cos(f)), V.mul(o, Math.sin(f)));
        const R = r + (r2 - r) * j / k;
        g.push(this.vert(V.add(V.add(a, V.mul(d, j / k)), V.mul(n, R)), V.norm(V.add(n, V.mul(ax, lean))), m));
      }
    }
    for (let j = 0; j < k; j++) {
      for (let i = 0; i < seg; i++) {
        const p = j * (seg + 1) + i;
        this.tri(g[p], g[p + 1], g[p + seg + 2]);
        this.tri(g[p], g[p + seg + 2], g[p + seg + 1]);
      }
    }
    if (caps) for (const [c, n, R, up] of [[a, V.mul(ax, -1), r, false], [b, ax, r2, true]]) {
      if (R > 0.001) {
        const mid = this.vert(c, n, m);
        const ring = [];
        for (let i = 0; i <= seg; i++) {
          const f = i / seg * 2 * Math.PI;
          ring.push(this.vert(V.add(c, V.add(V.mul(t, Math.cos(f) * R), V.mul(o, Math.sin(f) * R))), n, m));
        }
        for (let i = 0; i < seg; i++) {
          up ? this.tri(mid, ring[i], ring[i + 1]) : this.tri(mid, ring[i + 1], ring[i]);
        }
      }
    }
  }
  /** A bent bar through `pts`. */
  tube(pts, r, name, {
    seg = 8
  } = {}) {
    const m = this.id(name);
    const rings = [];
    let t = null;
    pts.forEach((p, j) => {
      const ax = V.norm(V.sub(pts[Math.min(pts.length - 1, j + 1)], pts[Math.max(0, j - 1)]));
      t = t === null ? V.norm(V.cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])) : V.norm(V.sub(t, V.mul(ax, V.dot(t, ax))));
      const o = V.cross(ax, t);
      rings.push(Array.from({
        length: seg + 1
      }, (_, i) => {
        const f = i / seg * 2 * Math.PI;
        const n = V.add(V.mul(t, Math.cos(f)), V.mul(o, Math.sin(f)));
        return this.vert(V.add(p, V.mul(n, typeof r === 'function' ? r(j / (pts.length - 1)) : r)), n, m);
      }));
    });
    for (let j = 0; j + 1 < rings.length; j++) {
      for (let i = 0; i < seg; i++) {
        this.tri(rings[j][i], rings[j][i + 1], rings[j + 1][i + 1]);
        this.tri(rings[j][i], rings[j + 1][i + 1], rings[j + 1][i]);
      }
    }
  }
  /** Turned round an upright line at x, z: `line` is [distance, height] from its foot up. */
  lathe(x, y, z, line, name, {
    seg = 20
  } = {}) {
    const m = this.id(name);
    const rows = line.map(([r, h], j) => {
      const a = line[Math.max(0, j - 1)];
      const b = line[Math.min(line.length - 1, j + 1)];
      const n = V.norm([b[1] - a[1], a[0] - b[0], 0]);
      return Array.from({
        length: seg + 1
      }, (_, i) => {
        const f = i / seg * 2 * Math.PI;
        return this.vert([x + Math.cos(f) * r, y + h, z + Math.sin(f) * r], [n[0] * Math.cos(f), n[1], n[0] * Math.sin(f)], m);
      });
    });
    for (let j = 0; j + 1 < rows.length; j++) {
      for (let i = 0; i < seg; i++) {
        this.tri(rows[j][i], rows[j + 1][i + 1], rows[j][i + 1]);
        this.tri(rows[j][i], rows[j + 1][i], rows[j + 1][i + 1]);
      }
    }
  }
  ball(x, y, z, r, name, {
    seg = 16,
    flat = 1,
    rough = 0,
    seed = 1
  } = {}) {
    const rows = Math.max(5, Math.round(seg / 2));
    const rnd = dice(seed);
    const L = this.now;
    const from = L.P.length / 3;
    this.lathe(x, y, z, Array.from({
      length: rows + 1
    }, (_, j) => {
      const f = -Math.PI / 2 + Math.PI * j / rows;
      return [Math.max(0.0005, Math.cos(f) * r), Math.sin(f) * r * flat];
    }), name, {
      seg
    });
    if (rough > 0) {
      const c = this.p([x, y, z]);
      const key = new Map();
      for (let i = from; i < L.P.length / 3; i++) {
        const k = [0, 1, 2].map((a) => Math.round(L.P[i * 3 + a] * 500)).join();
        if (!key.has(k)) key.set(k, 1 + (rnd() - 0.5) * rough);
        for (const a of [0, 1, 2]) {
          L.P[i * 3 + a] = c[a] + (L.P[i * 3 + a] - c[a]) * key.get(k);
        }
      }
    }
  }
  /** A flat shape, `pts` in order, thick by `d` along its face. `pts` are [along, up]; it stands facing z. */
  slab(pts, z, d, name) {
    const m = this.id(name);
    for (const [zz, n, back] of [[z + d / 2, [0, 0, 1], false], [z - d / 2, [0, 0, -1], true]]) {
      const g = pts.map(([a, b]) => this.vert([a, b, zz], n, m));
      for (let i = 1; i + 1 < g.length; i++) {
        back ? this.tri(g[0], g[i + 1], g[i]) : this.tri(g[0], g[i], g[i + 1]);
      }
    }
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const n = V.norm([q[1] - p[1], p[0] - q[0], 0]);
      const g = [[p, 1], [q, 1], [q, -1], [p, -1]].map(([c, s]) => this.vert([c[0], c[1], z + s * d / 2], n, m));
      this.tri(g[0], g[2], g[1]);
      this.tri(g[0], g[3], g[2]);
    });
  }
  /** One leaf: a bent strip from `a`, going `out` and falling. */
  leaf(a, dir, long, wide, up, fall, name, k = 5) {
    const m = this.id(name);
    const side = V.norm(V.cross(dir, [0, 1, 0]));
    let was = null;
    for (let j = 0; j <= k; j++) {
      const t = j / k;
      const c = V.add(a, V.add(V.mul(dir, long * t), [0, up * t - fall * t * t, 0]));
      const w = wide * Math.sin(Math.PI * Math.min(0.98, 0.12 + t * 0.86)) ** 0.8;
      const sl = V.norm(V.add(V.mul(dir, long), [0, up - 2 * fall * t, 0]));
      const n = V.norm(V.cross(side, sl));
      const nn = n[1] < 0 ? V.mul(n, -1) : n;
      const g = [this.vert(V.add(c, V.mul(side, -w)), V.norm(V.add(nn, V.mul(side, -0.35))), m), this.vert(V.add(c, V.mul(side, w)), V.norm(V.add(nn, V.mul(side, 0.35))), m)];
      if (was) {
        this.tri(was[0], was[1], g[1]);
        this.tri(was[0], g[1], g[0]);
      }
      was = g;
    }
  }
  /** A flat surface with its light in the light picture: a corner, its two sides, `tex` its grain and `rep` how many metres of it the
   *  grain covers, `fine` how many points of light a metre. It faces u x v. */
  flat(o, u, v, name, {
    tex = 0,
    rep = 2,
    fine = 12,
    shine = 0
  } = {}) {
    this.surfaces.push({
      o: this.p(o),
      u: V.sub(this.p(V.add(o, u)), this.p(o)),
      v: V.sub(this.p(V.add(o, v)), this.p(o)),
      mat: this.id(name),
      tex,
      rep,
      fine,
      shine
    });
  }
  /** A lamp or a window: a flat light, facing u x v, of so much light of each colour. */
  light(o, u, v, rgb, few = 1) {
    const [O, U, W] = [this.p(o), V.sub(this.p(V.add(o, u)), this.p(o)), V.sub(this.p(V.add(o, v)), this.p(o))];
    this.lights.push({
      o: O,
      u: U,
      v: W,
      rgb,
      few
    });
  }
  mark(name, v) {
    this.marks[name] = v;
  }
}
/** Leaves out of `S` the materials nothing in it is made of. `keep`: names used by number elsewhere. */
export function thin(S, keep = ['white', 'kerb', 'steel', 'black']) {
  const used = new Set(keep.filter((n) => S.ids.has(n)).map((n) => S.ids.get(n)));
  const each = [...Object.values(S.layers), ...Object.values(S.protos ?? {})];
  for (const L of each) {
    for (const m of L.M) {
      used.add(m);
    }
  }
  for (const s of [...S.surfaces, ...(S.sheets ?? [])]) {
    used.add(s.mat);
  }
  const order = [...used].sort((a, b) => a - b);
  const to = new Map(order.map((m, i) => [m, i]));
  for (const L of each) {
    L.M = L.M.map((m) => to.get(m));
  }
  for (const s of [...S.surfaces, ...(S.sheets ?? [])]) {
    s.mat = to.get(s.mat);
  }
  if (S.marks.more?.frame !== undefined) S.marks.more.frame = to.get(S.marks.more.frame);
  S.mats = order.map((m) => S.mats[m]);
  S.ids = new Map([...S.ids].filter(([, m]) => to.has(m)).map(([n, m]) => [n, to.get(m)]));
}
