// Works out the light on every point of a world: from its windows, lamps, sun and sky, and from wall to wall. Laptop only.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { V } from './mesh.mjs';
const PAD = 2;
/** Lays every flat surface's light in one picture. */
function layOut(surfaces, W) {
  const boxes = surfaces.map((s, i) => ({
    i,
    w: Math.max(2, Math.round(V.len(s.u) * s.fine)),
    h: Math.max(2, Math.round(V.len(s.v) * s.fine))
  })).sort((a, b) => b.h - a.h);
  let x = 0;
  let y = 0;
  let row = 0;
  for (const b of boxes) {
    b.w = Math.min(b.w, W - PAD);
    if (x + b.w + PAD > W) {
      x = 0;
      y += row;
      row = 0;
    }
    Object.assign(surfaces[b.i], {
      x,
      y,
      w: b.w,
      h: b.h
    });
    x += b.w + PAD;
    row = Math.max(row, b.h + PAD);
  }
  return y + row;
}
function build(tri) {
  const n = tri.length / 9;
  const lo = new Float32Array(n * 3);
  const hi = new Float32Array(n * 3);
  const mid = new Float32Array(n * 3);
  const order = Int32Array.from({
    length: n
  }, (_, i) => i);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) {
      const p = tri[i * 9 + a];
      const q = tri[i * 9 + 3 + a];
      const r = tri[i * 9 + 6 + a];
      lo[i * 3 + a] = Math.min(p, q, r);
      hi[i * 3 + a] = Math.max(p, q, r);
      mid[i * 3 + a] = (lo[i * 3 + a] + hi[i * 3 + a]) / 2;
    }
  }
  const box = [];
  const kid = [];
  const make = (from, to) => {
    const me = kid.length / 2;
    kid.push(0, 0);
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = from; k < to; k++) {
      const i = order[k];
      for (let a = 0; a < 3; a++) {
        b[a] = Math.min(b[a], lo[i * 3 + a]);
        b[a + 3] = Math.max(b[a + 3], hi[i * 3 + a]);
        c[a] = Math.min(c[a], mid[i * 3 + a]);
        c[a + 3] = Math.max(c[a + 3], mid[i * 3 + a]);
      }
    }
    box.push(...b);
    const leaf = () => {
      kid[me * 2] = -from - 1;
      kid[me * 2 + 1] = to - from;
      return me;
    };
    if (to - from <= 4) return leaf();
    let best = [Infinity, 0, 0];
    const area = (q) => {
      const d = [q[3] - q[0], q[4] - q[1], q[5] - q[2]];
      return d[0] < 0 ? 0 : d[0] * d[1] + d[1] * d[2] + d[2] * d[0];
    };
    const B = 12;
    for (let a = 0; a < 3; a++) {
      const w = c[a + 3] - c[a];
      if (w < 1e-6) continue;
      const bins = Array.from({
        length: B
      }, () => ({
        n: 0,
        b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
      }));
      for (let k = from; k < to; k++) {
        const i = order[k];
        const q = bins[Math.min(B - 1, Math.floor((mid[i * 3 + a] - c[a]) / w * B))];
        q.n++;
        for (let e = 0; e < 3; e++) {
          q.b[e] = Math.min(q.b[e], lo[i * 3 + e]);
          q.b[e + 3] = Math.max(q.b[e + 3], hi[i * 3 + e]);
        }
      }
      const grow = (s, q) => {
        for (let e = 0; e < 3; e++) {
          s.b[e] = Math.min(s.b[e], q.b[e]);
          s.b[e + 3] = Math.max(s.b[e + 3], q.b[e + 3]);
        }
        s.n += q.n;
      };
      const right = [];
      let s = {
        n: 0,
        b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
      };
      for (let q = B - 1; q > 0; q--) {
        grow(s, bins[q]);
        right[q] = [s.n, area(s.b)];
      }
      s = {
        n: 0,
        b: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
      };
      for (let q = 0; q < B - 1; q++) {
        grow(s, bins[q]);
        const cost = s.n * area(s.b) + right[q + 1][0] * right[q + 1][1];
        if (s.n > 0 && right[q + 1][0] > 0 && cost < best[0]) best = [cost, a, c[a] + w * (q + 1) / B];
      }
    }
    if (best[0] === Infinity) return leaf();
    let m = from;
    for (let k = from; k < to; k++) {
      if (mid[order[k] * 3 + best[1]] < best[2]) {
        const t = order[k];
        order[k] = order[m];
        order[m] = t;
        m++;
      }
    }
    if (m === from || m === to) return leaf();
    make(from, m);
    const r = make(m, to);
    kid[me * 2] = r;
    kid[me * 2 + 1] = 0;
    return me;
  };
  make(0, n);
  return {
    box: new Float32Array(box),
    kid: new Int32Array(kid),
    order
  };
}
const share = (T, a) => {
  const s = new T(new SharedArrayBuffer(a.length * T.BYTES_PER_ELEMENT));
  s.set(a);
  return s;
};

/** `layers`: which solids stand in the light's way. `rays`: how many for each point, a pass. */
export async function lightUp(scene, {
  width = 512,
  rays = 64,
  passes = 3,
  sun = null,
  sky = [1, 1, 1],
  ground = [0.3, 0.3, 0.3],
  layers = ['still'],
  also = [],
  threads = 3
} = {}) {
  const height = layOut(scene.surfaces, width);
  const tri = [];
  const info = [];
  const corner = [];
  scene.surfaces.forEach((s, i) => {
    const c = [s.o, V.add(s.o, s.u), V.add(V.add(s.o, s.u), s.v), V.add(s.o, s.v)];
    tri.push(...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]);
    info.push(i, s.mat, i, s.mat);
    corner.push(0, 0, 0, 1, 0, 2, 0, 0, 0);
  });
  const solids = [...layers, ...also].map((name) => [name, scene.layers[name]]);
  const P = [];
  const N = [];
  let first = 0;
  const at = {};
  for (const [name, L] of solids) {
    at[name] = first;
    for (const v of L.P) {
      P.push(v);
    }
    for (const v of L.N) {
      N.push(v);
    }
    if (layers.includes(name)) for (let i = 0; i < L.I.length; i += 3) {
      const v = [L.I[i], L.I[i + 1], L.I[i + 2]];
      for (const q of v) {
        tri.push(L.P[q * 3], L.P[q * 3 + 1], L.P[q * 3 + 2]);
      }
      info.push(-1 - (first + v[0]), L.M[v[0]]);
      corner.push(first + v[0], first + v[1], first + v[2]);
    }
    first += L.P.length / 3;
  }
  // Two to a surface: which half each is.
  const cor = new Int32Array(tri.length / 9 * 3);
  scene.surfaces.forEach((_, i) => {
    cor[i * 6] = 0;
    cor[i * 6 + 3] = 1;
  });
  let k = scene.surfaces.length * 2;
  for (let q = scene.surfaces.length * 9; q < corner.length; q += 3, k++) {
    cor[k * 3] = corner[q];
    cor[k * 3 + 1] = corner[q + 1];
    cor[k * 3 + 2] = corner[q + 2];
  }
  const tree = build(tri);
  const texels = width * height;
  const points = texels + first;
  const sh = {
    tri: share(Float32Array, tri),
    info: share(Int32Array, info),
    cor: share(Int32Array, cor),
    box: share(Float32Array, tree.box),
    kid: share(Int32Array, tree.kid),
    order: share(Int32Array, tree.order),
    P: share(Float32Array, P),
    N: share(Float32Array, N),
    direct: share(Float32Array, new Float32Array(points * 3)),
    total: share(Float32Array, new Float32Array(points * 3)),
    next: share(Float32Array, new Float32Array(points * 3)),
    job: share(Int32Array, new Int32Array(1))
  };
  const data = {
    sh,
    width,
    height,
    texels,
    count: first,
    surfaces: scene.surfaces,
    lights: scene.lights,
    mats: scene.mats,
    sun,
    sky,
    ground,
    rays
  };
  const crew = Array.from({
    length: threads
  }, () => new Worker(new URL(import.meta.url), {
    workerData: data
  }));
  const all = (msg) => {
    sh.job[0] = 0;
    return Promise.all(crew.map((w) => new Promise((ok, no) => {
      w.once('message', ok);
      w.once('error', no);
      w.postMessage(msg);
    })));
  };
  await all({
    what: 'direct'
  });
  sh.total.set(sh.direct);
  for (let p = 0; p < passes; p++) {
    await all({
      what: 'gather',
      seed: p
    });
    soften(scene.surfaces, sh.next, width);
    for (let i = 0; i < points * 3; i++) {
      sh.total[i] = sh.direct[i] + sh.next[i];
    }
  }
  const probe = {};
  for (const [name, spot] of Object.entries(scene.marks.probes ?? {})) {
    const out = share(Float32Array, new Float32Array(64 * 32 * 3));
    await all({
      what: 'probe',
      spot,
      out
    });
    probe[name] = out;
  }
  const spots = {};
  for (const [name, spot] of Object.entries(scene.marks.spots ?? {})) {
    const out = share(Float32Array, new Float32Array(3));
    await all({
      what: 'spot',
      spot,
      out
    });
    spots[name] = [...out];
  }
  await Promise.all(crew.map((w) => w.terminate()));
  return {
    width,
    height,
    map: sh.total.slice(0, texels * 3),
    light: Object.fromEntries(solids.map(([name, L]) => [name, sh.total.slice((texels + at[name]) * 3, (texels + at[name]) * 3 + L.P.length)])),
    probe,
    spots,
    triangles: tri.length / 9
  };
}
/** Light that came by way of other walls changes slowly: each surface's is smoothed, its grain of chance taken out. */
function soften(surfaces, map, W) {
  for (const s of surfaces) {
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const line = new Float32Array(s.w * s.h * 3);
      for (let y = 0; y < s.h; y++) {
        for (let x = 0; x < s.w; x++) {
          let sum = 0;
          const c = [0, 0, 0];
          for (let k = -3; k <= 3; k++) {
            const [a, b] = [x + k * dx, y + k * dy];
            if (a < 0 || b < 0 || a >= s.w || b >= s.h) continue;
            const w = Math.exp(-(k * k) / 4.5);
            const i = ((s.y + b) * W + s.x + a) * 3;
            sum += w;
            for (let e = 0; e < 3; e++) {
              c[e] += map[i + e] * w;
            }
          }
          for (let e = 0; e < 3; e++) {
            line[(y * s.w + x) * 3 + e] = c[e] / sum;
          }
        }
      }
      for (let y = 0; y < s.h; y++) {
        for (let x = 0; x < s.w; x++) {
          for (let e = 0; e < 3; e++) {
            map[((s.y + y) * W + s.x + x) * 3 + e] = line[(y * s.w + x) * 3 + e];
          }
        }
      }
    }
  }
}
if (!isMainThread) {
  const {
    sh,
    width: W,
    texels,
    count,
    surfaces,
    lights,
    mats,
    sun,
    sky,
    ground,
    rays
  } = workerData;
  const {
    tri,
    info,
    cor,
    box,
    kid,
    order,
    P,
    N,
    direct,
    total,
    next,
    job
  } = sh;
  const n = tri.length / 9;
  const E = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) {
      E[i * 6 + a] = tri[i * 9 + 3 + a] - tri[i * 9 + a];
      E[i * 6 + 3 + a] = tri[i * 9 + 6 + a] - tri[i * 9 + a];
    }
  }
  const stack = new Int32Array(96);
  let hitT = 0;
  let hitI = -1;
  let hitU = 0;
  let hitV = 0;
  const cast = (ox, oy, oz, dx, dy, dz, far, any) => {
    const ix = 1 / (dx || 1e-9);
    const iy = 1 / (dy || 1e-9);
    const iz = 1 / (dz || 1e-9);
    hitT = far;
    hitI = -1;
    let top = 0;
    let node = 0;
    for (;;) {
      const b = node * 6;
      const x1 = (box[b] - ox) * ix;
      const x2 = (box[b + 3] - ox) * ix;
      const y1 = (box[b + 1] - oy) * iy;
      const y2 = (box[b + 4] - oy) * iy;
      const z1 = (box[b + 2] - oz) * iz;
      const z2 = (box[b + 5] - oz) * iz;
      const near = Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2));
      const end = Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2));
      if (end >= Math.max(0, near) && near < hitT) {
        const l = kid[node * 2];
        if (l < 0) {
          for (let k = -l - 1, e = k + kid[node * 2 + 1]; k < e; k++) {
            const i = order[k];
            const q = i * 6;
            const ax = E[q];
            const ay = E[q + 1];
            const az = E[q + 2];
            const bx = E[q + 3];
            const by = E[q + 4];
            const bz = E[q + 5];
            const px = dy * bz - dz * by;
            const py = dz * bx - dx * bz;
            const pz = dx * by - dy * bx;
            const det = ax * px + ay * py + az * pz;
            if (det > -1e-12 && det < 1e-12) continue;
            const inv = 1 / det;
            const tx = ox - tri[i * 9];
            const ty = oy - tri[i * 9 + 1];
            const tz = oz - tri[i * 9 + 2];
            const u = (tx * px + ty * py + tz * pz) * inv;
            if (u < 0 || u > 1) continue;
            const qx = ty * az - tz * ay;
            const qy = tz * ax - tx * az;
            const qz = tx * ay - ty * ax;
            const v = (dx * qx + dy * qy + dz * qz) * inv;
            if (v < 0 || u + v > 1) continue;
            const t = (bx * qx + by * qy + bz * qz) * inv;
            if (t > 0.0008 && t < hitT) {
              hitT = t;
              hitI = i;
              hitU = u;
              hitV = v;
              if (any) return true;
            }
          }
        } else {
          stack[top++] = l;
          node += 1;
          continue;
        }
      }
      if (top === 0) return hitI >= 0;
      node = stack[--top];
    }
  };
  let s = 1;
  const rnd = () => {
    s = s + 0x6d2b79f5 | 0;
    let t = Math.imul(s ^ s >>> 15, s | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const lamp = lights.map((l) => {
    const c = V.cross(l.u, l.v);
    return {
      ...l,
      area: V.len(c),
      n: V.norm(c),
      mid: V.add(l.o, V.mul(V.add(l.u, l.v), 0.5)),
      size: Math.max(V.len(l.u), V.len(l.v)),
      long: V.len(l.u) > V.len(l.v) * 4 ? l.u : V.len(l.v) > V.len(l.u) * 4 ? l.v : null
    };
  });
  const sunD = sun ? V.norm(sun.dir) : null;
  const acc = new Float64Array(3);
  const straight = (x, y, z, nx, ny, nz) => {
    acc.fill(0);
    if (sunD) {
      const c = nx * sunD[0] + ny * sunD[1] + nz * sunD[2];
      if (c > 0) {
        let open = 0;
        for (let k = 0; k < 6; k++) {
          if (!cast(x, y, z, sunD[0] + (rnd() - 0.5) * sun.soft, sunD[1] + (rnd() - 0.5) * sun.soft, sunD[2] + (rnd() - 0.5) * sun.soft, 200, true)) open++;
        }
        for (let e = 0; e < 3; e++) {
          acc[e] += sun.rgb[e] * c * open / 6;
        }
      }
    }
    for (const l of lamp) {
      let mx = l.mid[0] - x;
      let my = l.mid[1] - y;
      let mz = l.mid[2] - z;
      if (-(mx * l.n[0] + my * l.n[1] + mz * l.n[2]) < -l.size) continue;
      if (l.long) {
        const a = Math.max(-0.5, Math.min(0.5, -(mx * l.long[0] + my * l.long[1] + mz * l.long[2]) / l.size ** 2));
        mx += l.long[0] * a;
        my += l.long[1] * a;
        mz += l.long[2] * a;
      }
      const far = Math.hypot(mx, my, mz);
      const might = l.area / (far * far + 0.1);
      if (might < 0.0004) continue;
      const k = Math.max(1, Math.min(l.few > 1 ? rays > 100 ? 49 : 16 : 16, Math.ceil(Math.sqrt(might) * (l.few > 1 ? 30 : 14))));
      const g = l.long ? Math.max(4, Math.min(28, Math.ceil(5 * l.size / Math.max(0.12, far)))) : Math.ceil(Math.sqrt(k));
      const many = l.long ? g : g * g;
      let sum = 0;
      for (let q = 0; q < many; q++) {
        let a = (q % g + rnd()) / g;
        let b = l.long ? rnd() : (Math.floor(q / g) + rnd()) / g;
        if (l.long === l.v) [a, b] = [b, a];
        let dx = l.o[0] + l.u[0] * a + l.v[0] * b - x;
        let dy = l.o[1] + l.u[1] * a + l.v[1] * b - y;
        let dz = l.o[2] + l.u[2] * a + l.v[2] * b - z;
        const d = Math.hypot(dx, dy, dz);
        dx /= d;
        dy /= d;
        dz /= d;
        const c = nx * dx + ny * dy + nz * dz;
        const cl = -(dx * l.n[0] + dy * l.n[1] + dz * l.n[2]);
        if (c <= 0 || cl <= 0) continue;
        if (!cast(x, y, z, dx, dy, dz, d - 0.004, true)) sum += c * cl / Math.max(d * d, 0.01);
      }
      sum *= l.area / many / Math.PI;
      for (let e = 0; e < 3; e++) {
        acc[e] += l.rgb[e] * sum;
      }
    }
  };
  /** What comes along a line from what it hits. */
  const seen = (dx, dy, dz, glow) => {
    if (hitI < 0) {
      const k = dy > 0 ? 1 : 0;
      return k ? sky : ground;
    }
    const i = hitI;
    const m = mats[info[i * 2 + 1]];
    const w = 1 - hitU - hitV;
    const sf = info[i * 2];
    let r = 0;
    let g = 0;
    let b = 0;
    if (sf >= 0) {
      const q = surfaces[sf];
      const nn = q.nn ??= V.norm(V.cross(q.u, q.v));
      if (nn[0] * dx + nn[1] * dy + nn[2] * dz > 0) return [0, 0, 0];
      const half = cor[i * 3];
      const u = half === 0 ? hitU + hitV : hitU;
      const v = half === 0 ? hitV : hitU + hitV;
      const c = ((q.y + Math.min(q.h - 1, Math.floor(v * q.h))) * W + q.x + Math.min(q.w - 1, Math.floor(u * q.w))) * 3;
      r = total[c];
      g = total[c + 1];
      b = total[c + 2];
    } else {
      const [a, c, d] = [(texels + cor[i * 3]) * 3, (texels + cor[i * 3 + 1]) * 3, (texels + cor[i * 3 + 2]) * 3];
      r = total[a] * w + total[c] * hitU + total[d] * hitV;
      g = total[a + 1] * w + total[c + 1] * hitU + total[d + 1] * hitV;
      b = total[a + 2] * w + total[c + 2] * hitU + total[d + 2] * hitV;
    }
    const own = m.own;
    const e = glow ? m.glow : 0;
    return [(m.rgb[0] * (1 - own) + 0.35 * own) * (r + e), (m.rgb[1] * (1 - own) + 0.3 * own) * (g + e), (m.rgb[2] * (1 - own) + 0.28 * own) * (b + e)];
  };
  const round = (x, y, z, nx, ny, nz, many) => {
    acc.fill(0);
    const tx = Math.abs(ny) < 0.9 ? -nz : 0;
    const ty = Math.abs(ny) < 0.9 ? 0 : nz;
    const tz = Math.abs(ny) < 0.9 ? nx : -ny;
    const tl = Math.hypot(tx, ty, tz);
    const ax = tx / tl;
    const ay = ty / tl;
    const az = tz / tl;
    const bx = ny * az - nz * ay;
    const by = nz * ax - nx * az;
    const bz = nx * ay - ny * ax;
    const g = Math.ceil(Math.sqrt(many));
    for (let q = 0; q < g * g; q++) {
      const u = (q % g + rnd()) / g;
      const f = (Math.floor(q / g) + rnd()) / g * 2 * Math.PI;
      const r = Math.sqrt(u);
      const c = Math.sqrt(1 - u);
      const p = r * Math.cos(f);
      const o = r * Math.sin(f);
      const dx = ax * p + bx * o + nx * c;
      const dy = ay * p + by * o + ny * c;
      const dz = az * p + bz * o + nz * c;
      cast(x, y, z, dx, dy, dz, 200, false);
      const got = seen(dx, dy, dz, false);
      acc[0] += got[0];
      acc[1] += got[1];
      acc[2] += got[2];
    }
    for (let e = 0; e < 3; e++) {
      acc[e] /= g * g;
    }
  };
  const surfRows = [];
  surfaces.forEach((q, i) => {
    for (let y = 0; y < q.h; y++) {
      surfRows.push([i, y]);
    }
  });
  const eachPoint = (out, work) => {
    const lots = surfRows.length + Math.ceil(count / 64);
    for (;;) {
      const j = Atomics.add(job, 0, 1);
      if (j >= lots) return;
      s = j * 7919 + 17 | 0;
      if (j < surfRows.length) {
        const [i, y] = surfRows[j];
        const q = surfaces[i];
        const nn = q.nn ??= V.norm(V.cross(q.u, q.v));
        for (let x = 0; x < q.w; x++) {
          const a = (x + 0.5) / q.w;
          const b = (y + 0.5) / q.h;
          const c = ((q.y + y) * W + q.x + x) * 3;
          work(q.o[0] + q.u[0] * a + q.v[0] * b + nn[0] * 0.003, q.o[1] + q.u[1] * a + q.v[1] * b + nn[1] * 0.003, q.o[2] + q.u[2] * a + q.v[2] * b + nn[2] * 0.003, nn[0], nn[1], nn[2]);
          out[c] = acc[0];
          out[c + 1] = acc[1];
          out[c + 2] = acc[2];
        }
      } else {
        const from = (j - surfRows.length) * 64;
        for (let v = from; v < Math.min(count, from + 64); v++) {
          const [nx, ny, nz] = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
          const c = (texels + v) * 3;
          work(P[v * 3] + nx * 0.006, P[v * 3 + 1] + ny * 0.006, P[v * 3 + 2] + nz * 0.006, nx, ny, nz);
          out[c] = acc[0];
          out[c + 1] = acc[1];
          out[c + 2] = acc[2];
        }
      }
    }
  };
  parentPort.on('message', ({
    what,
    spot,
    out
  }) => {
    if (what === 'direct') eachPoint(direct, straight);else if (what === 'gather') eachPoint(next, (x, y, z, a, b, c) => round(x, y, z, a, b, c, rays));else if (what === 'probe') for (;;) {
      const y = Atomics.add(job, 0, 1);
      if (y >= 32) break;
      for (let x = 0; x < 64; x++) {
        const c = [0, 0, 0];
        for (let q = 0; q < 24; q++) {
          const el = (y + rnd()) / 32 * Math.PI;
          const az = (x + rnd()) / 64 * 2 * Math.PI;
          const d = [Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az)];
          cast(...spot, ...d, 200, false);
          let got = seen(...d, true);
          for (const l of lamp) {
            const den = V.dot(d, l.n);
            if (den >= 0) continue;
            const t = V.dot(V.sub(l.o, spot), l.n) / den;
            if (t <= 0 || t > hitT + 0.02) continue;
            const h = V.sub(V.add(spot, V.mul(d, t)), l.o);
            const a = V.dot(h, l.u) / V.dot(l.u, l.u);
            const b = V.dot(h, l.v) / V.dot(l.v, l.v);
            if (a >= 0 && a <= 1 && b >= 0 && b <= 1) got = l.rgb;
          }
          for (let e = 0; e < 3; e++) {
            c[e] += Math.min(12, got[e]) / 24;
          }
        }
        out.set(c, (y * 64 + x) * 3);
      }
    } else if (what === 'spot') {
      if (Atomics.add(job, 0, 1) === 0) {
        const [x, y, z, a, b, c] = spot;
        straight(x, y, z, a, b, c);
        const d = [...acc];
        round(x, y, z, a, b, c, 256);
        out.set(d.map((q, e) => q + acc[e]));
      }
    }
    parentPort.postMessage('done');
  });
}
