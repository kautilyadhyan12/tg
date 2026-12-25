// THE TWO 3D PLACES OF THE WEBSITE STYLES SHOWROOM AND DRIVE (ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), made from code: this builds one
// kind of business's place, works out the light in it, and writes `place.world` and `light.webp` into `src/assets/website/{style}/{kind}/`.
// The page opens them with `websiteWorldFile.js`. Needs ffmpeg, and some minutes: the light goes from wall to wall.
//
//   node apps/web/tools/website-worlds/pack.mjs drive gym                  as the website has it; then `stills.mjs drive gym`
//   node apps/web/tools/website-worlds/pack.mjs drive gym draft C:/tmp/    a quick look, written elsewhere (`quick`: quicker still)
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { EventEmitter } from 'node:events';
EventEmitter.defaultMaxListeners = 40;
import { V, thin } from './mesh.mjs';
import { lightUp } from './trace.mjs';
const [style = 'showroom', kind = 'gym', how = 'good', where] = process.argv.slice(2);
if (how !== 'good' && where === undefined) throw new Error('A quick look is not for the website: say where to write it.');
const which = `${style} ${kind}`;
const t0 = Date.now();
const OUT = where === undefined ? new URL(`../../src/assets/website/${style}/${kind}/`, import.meta.url) : pathToFileURL(`${where}/`);
mkdirSync(OUT, {
  recursive: true
});
const make = {
  showroom: async () => {
    const S = (await import('./showroom.mjs')).showroom(kind);
    return [S, {
      width: 1024,
      sun: {
        dir: [1, 0.62, 0.28],
        rgb: [3.6, 2.8, 1.9],
        soft: 0.03
      },
      sky: [0, 0, 0],
      ground: [0, 0, 0],
      layers: ['still'],
      also: ['doorL', 'doorR']
    }];
  },
  drive: async () => (await import('./drive.mjs')).drive(kind)
}[style];
const [S, opts] = await make();
thin(S);
if (how !== 'good') for (const s of S.surfaces) {
  s.fine *= 0.5;
}
const got = await lightUp(S, {
  ...opts,
  width: how !== 'good' ? opts.width / 2 : opts.width,
  rays: {
    quick: 9,
    draft: 36,
    good: 144
  }[how],
  passes: how === 'quick' ? 1 : 3
});
// Light is kept as its square root, 4 being the most.
const MOST = 4;
const code = (v) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, v) / MOST) * 255)));
const raw = Buffer.from(Uint8Array.from(got.map, code));
const at = (f) => decodeURIComponent(new URL(f, OUT).pathname.slice(1));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${got.width}x${got.height}`, '-i', '-', '-c:v', 'libwebp', '-quality', '86', '-compression_level', '6', at('light.webp')], {
  input: raw
});
const lo = [Infinity, Infinity, Infinity];
const hi = [-Infinity, -Infinity, -Infinity];
const names = Object.keys(S.layers);
for (const n of names) {
  const P = S.layers[n].P;
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], P[i]);
    hi[i % 3] = Math.max(hi[i % 3], P[i]);
  }
}
for (const s of S.surfaces) {
  for (const c of [s.o, V.add(V.add(s.o, s.u), s.v)]) {
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], c[a]);
      hi[a] = Math.max(hi[a], c[a]);
    }
  }
}
const big = Math.max(...hi.map((h, a) => h - lo[a]));
const q = (v, a) => Math.round((v - lo[a]) / big * 65535);
const parts = [];
const head = {
  lo,
  big,
  most: MOST,
  mats: S.mats.map((m) => [...m.rgb.map((c) => +c.toFixed(4)), m.own, m.gloss, m.metal, m.glow]),
  groups: [],
  marks: {
    photos: S.marks.photos,
    names: S.marks.names,
    path: S.marks.path,
    more: S.marks.more,
    spots: got.spots
  }
};
let size = 0;
const add = (arr) => {
  const pad = (4 - size % 4) % 4;
  if (pad) {
    parts.push(Buffer.alloc(pad));
    size += pad;
  }
  const from = size;
  const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
  parts.push(b);
  size += b.length;
  return from;
};
let verts = 0;
let tris = 0;
/** Each axis apart, each number less the one before it: neighbours are alike, so it packs small. */
const steps = (n, a, of) => {
  const out = new Uint16Array(n * a);
  for (let k = 0; k < a; k++) {
    let was = 0;
    for (let i = 0; i < n; i++) {
      const v = of(i, k);
      out[k * n + i] = v - was & 65535;
      was = v;
    }
  }
  return out;
};
const bytes = (n, a, of) => {
  const out = new Uint8Array(n * a);
  for (let k = 0; k < a; k++) {
    let was = 0;
    for (let i = 0; i < n; i++) {
      const v = of(i, k);
      out[k * n + i] = v - was & 255;
      was = v;
    }
  }
  return out;
};
/** The corners of `I` in the order they are first used, and `I` by that order; a leaf is seen from both sides. */
const inOrder = (M, I) => {
  const T = [];
  for (let i = 0; i < I.length; i += 3) {
    T.push(I[i], I[i + 1], I[i + 2]);
    if (S.mats[M[I[i]]].thin) T.push(I[i], I[i + 2], I[i + 1]);
  }
  const map = new Map();
  const order = [];
  const idx = T.map((v) => {
    let j = map.get(v);
    if (j === undefined) {
      j = order.length;
      map.set(v, j);
      order.push(v);
    }
    return j;
  });
  return {
    order,
    idx
  };
};
/** One shape: its corners in its own box, which way they face, what they are of. */
const shapeOf = (P, N, M, I, box) => {
  const {
    order,
    idx
  } = inOrder(M, I);
  const n = order.length;
  if (n > 65535) throw new Error(`${n} corners, more than one group holds`);
  let [low, span] = box ?? [];
  if (!box) {
    low = [0, 1, 2].map((a) => order.reduce((m, v) => Math.min(m, P[v * 3 + a]), Infinity));
    span = Math.max(...[0, 1, 2].map((a) => order.reduce((m, v) => Math.max(m, P[v * 3 + a]), -Infinity) - low[a]));
    low = low.map((v) => +v.toFixed(5));
    span = +(span * 1.00001 + 1e-5).toFixed(5);
  }
  const nor = new Int8Array(n * 2);
  order.forEach((v, i) => {
    const [x, y, z] = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]];
    const s = Math.abs(x) + Math.abs(y) + Math.abs(z);
    let [a, b] = [x / s, z / s];
    if (y < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
    nor[i] = Math.round(a * 127);
    nor[n + i] = Math.round(b * 127);
  });
  const unit = (box ? 0.004 : 0.0015) * (65535 / span);
  const near = Math.max(1, Math.round(unit));
  return {
    order,
    head: {
      n,
      k: idx.length,
      lo: low,
      big: span,
      pos: add(steps(n, 3, (i, a) => Math.max(0, Math.min(65535, Math.round((P[order[i] * 3 + a] - low[a]) / span * 65535 / near) * near)))),
      nor: add(nor),
      mat: add(Uint8Array.from(order, (v) => M[v])),
      idx: add(steps(idx.length, 1, (i) => idx[i]))
    }
  };
};
const protos = new Map();
head.shapes = [];
for (const [key, p] of Object.entries(S.protos ?? {})) {
  const got = shapeOf(p.P, p.N, p.M, p.I);
  protos.set(key, {
    at: head.shapes.length,
    order: got.order
  });
  head.shapes.push(got.head);
}
for (const name of names) {
  const L = S.layers[name];
  const light = got.light[name] ?? opts.lit?.[name] ?? new Float32Array(L.P.length).fill(1);
  const placed = L.placed ?? [];
  const taken = new Uint8Array(L.I.length);
  for (const p of placed) {
    taken.fill(1, p.from, p.from + p.k);
  }
  // Light: how bright, then how much redder and bluer than that, which hardly changes from corner to corner.
  const lit = (vs) => {
    const c = vs.map((v) => [0, 1, 2].map((a) => code(light[v * 3 + a])));
    const to = (v, k) => Math.round(v / k) * k;
    return add(bytes(vs.length, 3, (i, a) => a === 0 ? Math.min(255, to(c[i][1], 3)) : to(c[i][a === 1 ? 0 : 2] - c[i][1], 6) & 255));
  };
  const rest = shapeOf(L.P, L.N, L.M, L.I.filter((_, i) => !taken[i]), [lo, big]);
  verts += rest.head.n;
  tris += rest.head.k / 3;
  const group = {
    name,
    ...rest.head,
    light: lit(rest.order),
    set: []
  };
  for (const p of placed) {
    const one = protos.get(p.key);
    verts += p.n;
    tris += head.shapes[one.at].k / 3;
    group.set.push([one.at, p.m.map((v) => +v.toFixed(4)), lit(one.order.map((v) => v + p.first))]);
  }
  head.groups.push(group);
}
// The flat surfaces: four corners each, with where its light is and where its grain starts.
head.flats = S.surfaces.map((s) => {
  const u = V.norm(s.u);
  const v = V.norm(s.v);
  const c = [s.o, V.add(s.o, s.u), V.add(V.add(s.o, s.u), s.v), V.add(s.o, s.v)];
  const W = got.width;
  const H = got.height;
  const l = [(s.x + 0.5) / W, (s.y + 0.5) / H, (s.x + s.w - 0.5) / W, (s.y + s.h - 0.5) / H].map((n) => +n.toFixed(5));
  return {
    p: c.flat().map((n) => +n.toFixed(4)),
    n: V.norm(V.cross(s.u, s.v)).map((n) => +n.toFixed(3)),
    l,
    g: c.map((p) => [+(V.dot(p, u) / s.rep).toFixed(4), +(V.dot(p, v) / s.rep).toFixed(4)]).flat(),
    m: s.mat,
    t: s.tex,
    s: s.shine,
    ...(s.paper ? {
      w: 1
    } : {})
  };
});
head.sheets = (S.sheets ?? []).map((s) => ({
  y: s.y,
  n: s.pts.length,
  k: s.idx.length,
  p: add(steps(s.pts.length, 2, (i, a) => Math.round(s.pts[i][a] * 100) + 20000)),
  i: add(steps(s.idx.length, 1, (i) => s.idx[i])),
  m: s.mat,
  t: s.tex,
  r: s.rep
}));
head.probes = Object.fromEntries(Object.entries(got.probe).map(([k, v]) => [k, add(Uint8Array.from(v, (c) => Math.max(0, Math.min(255, Math.round(Math.sqrt(c / 12) * 255)))))]));
head.probeSpots = S.marks.probes;
const json = Buffer.from(JSON.stringify(head));
const len = Buffer.alloc(4);
len.writeUInt32LE(json.length);
const gap = Buffer.alloc((4 - (json.length + 4) % 4) % 4, 32);
len.writeUInt32LE(json.length + gap.length);
const all = Buffer.concat([len, json, gap, ...parts]);
const small = gzipSync(all, {
  level: 9
});
writeFileSync(new URL('place.world', OUT), small);
console.log(which, how, `${((Date.now() - t0) / 1000).toFixed(1)} s`, `corners ${verts} (sent ${head.groups.reduce((a, g) => a + g.n, 0) + head.shapes.reduce((a, g) => a + g.n, 0)}), triangles ${tris}, file ${(small.length / 1024).toFixed(0)} KB (whole ${(all.length / 1024).toFixed(0)}), light picture ${got.width}x${got.height}`, Object.fromEntries(Object.entries(S.layers).map(([k, l]) => [k, l.P.length / 3])));
process.exit(0);
