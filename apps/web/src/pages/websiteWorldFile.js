// THE FILE A 3D WORLD COMES IN (Showroom and Drive; ROADMAP Stage 2 item 29, Q13-d; spec Part 3 §16.11), as `tools/website-worlds/pack.mjs`
// packs it: solids with the light on each of their corners, flat surfaces whose light is a picture of its own, and marks (where the
// photos hang, where the business's name goes, where people stand). Every row of numbers is kept as what each adds to the one before.

/** A world's bytes, opened: `head`, what is in it, and `body`, its numbers. */
export async function openWorld(bytes) {
  const all = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const long = new DataView(all).getUint32(0, true);
  return { head: JSON.parse(new TextDecoder().decode(new Uint8Array(all, 4, long))), body: all.slice(4 + long) };
}

/** `n` corners' `each` numbers of one kind, added up again. */
export function summed(body, Kind, n, each, from) {
  const kept = new Kind(body, from, n * each);
  const out = new Kind(n * each);
  for (let k = 0; k < each; k += 1) {
    let was = 0;
    for (let i = 0; i < n; i += 1) {
      was += kept[k * n + i];
      out[k * n + i] = was;
    }
  }
  return out;
}

/** A direction in two numbers, as the solids keep it. */
export function folded([x, y, z]) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z);
  const [u, v] = [x / s, z / s];
  return y < 0 ? [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)] : [u, v];
}
/** And back. */
function unfolded(u, v) {
  const y = 1 - Math.abs(u) - Math.abs(v);
  return y < 0 ? [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), y, (1 - Math.abs(u)) * (v < 0 ? -1 : 1)] : [u, y, v];
}

/** How many bytes a solid's corner takes: its place (3 × 16 bits), its way (2 × 8), its light (3 × 8) and what it is made of (8). */
export const CORNER = 12;
/** The most corners one drawing can name. */
const MOST = 65535;
/** A place in the world as a corner keeps it: a part of the world's own size. */
export const placeIn = (head, value, axis) => Math.max(0, Math.min(65535, Math.round(((value - head.lo[axis]) / head.big) * 65535)));

/** Room for `corners` corners and the three ways of writing in it. */
export function cornersOf(corners) {
  const buffer = new ArrayBuffer(corners * CORNER);
  return { bytes: new Uint8Array(buffer), signed: new Int8Array(buffer), places: new Uint16Array(buffer) };
}

/** One shape written into `to` from corner `at`, where it stands in the world (`stands`, a 3 × 4 of numbers; null: where it was made). */
function write(to, at, { head, shape, stands, light }) {
  const { n, pos, nor, mat, lo, big } = shape;
  for (let i = 0; i < n; i += 1) {
    const o = at + i;
    if (stands === null) {
      for (let a = 0; a < 3; a += 1) to.places[o * 6 + a] = pos[a * n + i];
      to.signed[o * CORNER + 6] = nor[i];
      to.signed[o * CORNER + 7] = nor[n + i];
    } else {
      const p = [0, 1, 2].map((a) => lo[a] + (pos[a * n + i] * big) / 65535);
      const way = unfolded(nor[i] / 127, nor[n + i] / 127);
      const turned = [0, 1, 2].map((a) => stands[a * 4] * way[0] + stands[a * 4 + 1] * way[1] + stands[a * 4 + 2] * way[2]);
      for (let a = 0; a < 3; a += 1) to.places[o * 6 + a] = placeIn(head, stands[a * 4] * p[0] + stands[a * 4 + 1] * p[1] + stands[a * 4 + 2] * p[2] + stands[a * 4 + 3], a);
      const [u, v] = folded(turned);
      to.signed[o * CORNER + 6] = Math.round(u * 127);
      to.signed[o * CORNER + 7] = Math.round(v * 127);
    }
    // Green, and how much more or less of red and blue there is.
    const green = light[i];
    to.bytes[o * CORNER + 8] = green + light[n + i];
    to.bytes[o * CORNER + 9] = green;
    to.bytes[o * CORNER + 10] = green + light[2 * n + i];
    to.bytes[o * CORNER + 11] = mat[i];
  }
}

/** The solids, each `{ name, bytes, index }`: a shape that stands in many places is kept once in the file and written at each. */
export function solidsOf({ head, body }) {
  const unpack = (h) => ({
    n: h.n,
    k: h.k,
    lo: h.lo,
    big: h.big,
    pos: summed(body, Uint16Array, h.n, 3, h.pos),
    nor: new Int8Array(body, h.nor, h.n * 2),
    mat: new Uint8Array(body, h.mat, h.n),
    idx: summed(body, Uint16Array, h.k, 1, h.idx),
  });
  const shapes = (head.shapes ?? []).map(unpack);
  const out = [];
  for (const group of head.groups) {
    const pieces = [{ shape: unpack(group), stands: null, light: group.light }, ...group.set.map(([i, stands, light]) => ({ shape: shapes[i], stands, light }))];
    let run = [];
    let corners = 0;
    const put = () => {
      const to = cornersOf(corners);
      const index = new Uint16Array(run.reduce((sum, one) => sum + one.shape.k, 0));
      let at = 0;
      let next = 0;
      for (const { shape, stands, light } of run) {
        write(to, at, { head, shape, stands, light: summed(body, Uint8Array, shape.n, 3, light) });
        for (let i = 0; i < shape.k; i += 1) index[next + i] = shape.idx[i] + at;
        at += shape.n;
        next += shape.k;
      }
      out.push({ name: group.name, bytes: to.bytes, index });
      run = [];
      corners = 0;
    };
    for (const piece of pieces) {
      if (corners + piece.shape.n > MOST) put();
      run.push(piece);
      corners += piece.shape.n;
    }
    put();
  }
  return out;
}

/** How many numbers a flat surface's corner takes: its place, its way, its light's place, its grain's place and what it is made of. */
export const FLAT = 11;

/** The flat surfaces, together where they have one grain and shine alike: `{ grain, shine, paper, corners, index }`. What lies on the
 *  first of them (a road on the ground) has that one's light. */
export function flatsOf({ head, body }) {
  const kinds = new Map();
  const kindOf = (key, made) => {
    if (!kinds.has(key)) kinds.set(key, { ...made, corners: [], index: [] });
    return kinds.get(key);
  };
  for (const f of head.flats) {
    const kind = kindOf(`${f.w ? 'paper' : f.t}|${f.s}`, { grain: f.t, shine: f.s, paper: Boolean(f.w) });
    const from = kind.corners.length / FLAT;
    const [u0, v0, u1, v1] = f.l;
    [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].forEach((lit, c) => kind.corners.push(...f.p.slice(c * 3, c * 3 + 3), ...f.n, ...lit, ...f.g.slice(c * 2, c * 2 + 2), f.m));
    kind.index.push(from, from + 1, from + 2, from, from + 2, from + 3);
  }
  if ((head.sheets ?? []).length > 0) {
    const { p, l } = head.flats[0];
    const [x0, z0, x1, z1] = [p[0], p[2], p[6], p[8]];
    for (const s of head.sheets) {
      const kind = kindOf(`on|${s.t}`, { grain: s.t, shine: 0, paper: false });
      const from = kind.corners.length / FLAT;
      const at = summed(body, Uint16Array, s.n, 2, s.p);
      for (let i = 0; i < s.n; i += 1) {
        // Kept in hundredths of a metre, from 200 m before the middle.
        const [x, z] = [at[i] / 100 - 200, at[s.n + i] / 100 - 200];
        kind.corners.push(x, s.y, z, 0, 1, 0, l[0] + ((l[2] - l[0]) * (z - z0)) / (z1 - z0), l[1] + ((l[3] - l[1]) * (x - x0)) / (x1 - x0), x / s.r, z / s.r, s.m);
      }
      for (const i of summed(body, Uint16Array, s.k, 1, s.i)) kind.index.push(from + i);
    }
  }
  return [...kinds.values()];
}
