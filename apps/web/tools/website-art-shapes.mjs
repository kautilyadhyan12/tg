// How Paper cutouts' and Liquid's pictures are made from Kd's cut-out drawings (ROADMAP Stage 2 item 29, Q13-b), for
// `website-art.mjs`. A picture here is `{ n, light, inside }`: a square n by n, how light each point is (0 to 255), and whether it
// is part of the thing (1) or the ground round it (0).
import { execFileSync } from 'node:child_process';

const read = (file, size, format, filter = '') =>
  execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `${filter}scale=${size}:${size}`, '-f', 'rawvideo', '-pix_fmt', format, '-'], { maxBuffer: 1 << 28 });

/** The middle value of a list of numbers. */
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** How rough a patch may be and still be the plain paper seen through a hole. Measured on Kd's 47 cut-outs: the holes are 2.4 to
 *  9.8, the drawings' own grey patches (a box's side, a stomach) 10.3 and more, at the very same grey. */
const PLAIN = 10;

/** A thing cut out of white-edged paper and laid on plain grey: the grey taken off, round it and inside its holes. */
export function cutOut(file, n = 640) {
  const light = read(file, n, 'gray');
  const smooth = read(file, n, 'gray', 'gblur=sigma=5,');
  // The grey itself, read a little in from each side.
  const ground = middle(Array.from({ length: n }, (_, i) => [smooth[8 * n + i], smooth[(n - 9) * n + i], smooth[i * n + 8], smooth[i * n + n - 9]]).flat());
  // The white edge, a little thicker than it is, so no gap in it lets the ground run into the thing.
  const edge = new Uint8Array(n * n);
  for (let p = 0; p < n * n; p += 1) {
    if (light[p] < 178) continue;
    const x = p % n;
    const y = (p - x) / n;
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) if (x + dx >= 0 && x + dx < n && y + dy >= 0 && y + dy < n) edge[p + dx + dy * n] = 1;
  }
  const seen = new Uint8Array(n * n);
  const off = new Uint8Array(n * n);
  for (let from = 0; from < n * n; from += 1) {
    if (seen[from] || edge[from]) continue;
    const patch = [from];
    seen[from] = 1;
    let grey = 0;
    let rough = 0;
    for (let i = 0; i < patch.length; i += 1) {
      const p = patch[i];
      grey += smooth[p];
      rough += (light[p] - smooth[p]) ** 2;
      const x = p % n;
      for (const q of [x > 0 ? p - 1 : -1, x < n - 1 ? p + 1 : -1, p - n, p + n]) {
        if (q < 0 || q >= n * n || seen[q] || edge[q]) continue;
        seen[q] = 1;
        patch.push(q);
      }
    }
    const touchesSide = patch.some((p) => p < n || p >= n * (n - 1) || p % n === 0 || p % n === n - 1);
    const hole = patch.length > 120 && Math.abs(grey / patch.length - ground) < 45 && Math.sqrt(rough / patch.length) < PLAIN;
    if (touchesSide || hole) for (const p of patch) off[p] = 1;
  }
  // Back up to the white edge itself.
  for (let turn = 0; turn < 3; turn += 1) {
    const more = [];
    for (let p = n; p < n * (n - 1); p += 1) if (!off[p] && light[p] < 178 && (off[p - 1] || off[p + 1] || off[p - n] || off[p + n])) more.push(p);
    for (const p of more) off[p] = 1;
  }
  return { n, light, inside: off.map((o) => 1 - o) };
}

/** A person or a thing on black, as Liquid's figures are drawn. */
export function onBlack(file, n = 640) {
  const light = read(file, n, 'gray');
  return { n, light, inside: light.map((l) => (l > 14 ? 1 : 0)) };
}

/** The cut-out as a WebP `size` wide, what is round it clear. */
export function writeCutOut({ n, light, inside }, to, size, quality) {
  const rgba = Buffer.alloc(n * n * 4);
  for (let p = 0; p < n * n; p += 1) rgba.set([light[p], light[p], light[p], inside[p] * 255], p * 4);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${n}x${n}`, '-i', '-', '-vf', `scale=${size}:${size}`, '-c:v', 'libwebp', '-pix_fmt', 'yuva420p', '-quality', String(quality), to], { input: rgba });
}

/** One of Pull-back's pictures `width` wide, clear at its very sides and whole a tenth of the way in. */
export function writeSoftEdged(file, to, width, quality, filter = '') {
  const rgba = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `${filter}scale=${width}:-2`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 });
  const height = rgba.length / 4 / width;
  const soft = (at, all) => smoothstep(0, 0.1, Math.min(at + 0.5, all - at - 0.5) / all);
  const across = Float32Array.from({ length: width }, (_, x) => soft(x, width));
  for (let y = 0; y < height; y += 1) {
    const down = soft(y, height);
    for (let x = 0; x < width; x += 1) rgba[(y * width + x) * 4 + 3] = Math.round(255 * down * across[x]);
  }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-i', '-', '-c:v', 'libwebp', '-pix_fmt', 'yuva420p', '-quality', String(quality), to], { input: rgba });
}

// ── Liquid ──

/** How bright each of a thing's points is as the flowing colour draws it, 0 to 1. A cut-out is drawn a little lighter than it is,
 *  so a dark one is seen; a figure drawn on black has its dark side lifted, or half of it is lost among the dots. */
const brightness = ({ light, inside }, asIs) => Float32Array.from(light, (l, p) => (inside[p] ? (asIs ? 255 * (l / 255) ** 0.65 : l * 0.85 + 38) / 255 : 0));
/** The box a thing fills in its square, 0 to 1. */
function bounds(thing) {
  const { n, bright } = thing;
  let [x0, y0, x1, y1] = [n, n, -1, -1];
  for (let p = 0; p < n * n; p += 1) {
    if (bright[p] <= 0.12) continue;
    const x = p % n;
    const y = (p - x) / n;
    [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  }
  return [x0 / n, y0 / n, (x1 + 1) / n, (y1 + 1) / n];
}
export const thingOf = (picture, asIs = false) => {
  const thing = { n: picture.n, bright: brightness(picture, asIs) };
  return { ...thing, box: bounds(thing) };
};

/** A grid of dots, `w` by `h`, with things standing on it. `things`: `{ thing, x, size, flip }`, x and size in dots; `foot`: the row
 *  they stand on; `sun`: `{ x, y, r }`. Each dot's `shape`, how bright the thing there is; `near`, how close it is to one; `sun`, 1 on
 *  the sun and on the line under their feet. */
export function dotGrid({ w, h, things, foot, sun, floor }) {
  const FINE = 6;
  const fine = new Float32Array(w * h * FINE * FINE);
  for (const { thing, x, size, flip } of things) {
    const [x0, , x1, y1] = thing.box;
    const mid = (x0 + x1) / 2;
    const left = x - (flip ? 1 - mid : mid) * size;
    const top = foot - y1 * size;
    for (let fy = Math.max(0, Math.floor(top * FINE)); fy < Math.min(h * FINE, (top + size) * FINE); fy += 1) {
      for (let fx = Math.max(0, Math.floor(left * FINE)); fx < Math.min(w * FINE, (left + size) * FINE); fx += 1) {
        const u = ((fx + 0.5) / FINE - left) / size;
        const v = ((fy + 0.5) / FINE - top) / size;
        if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
        const b = thing.bright[Math.floor(v * thing.n) * thing.n + Math.floor((flip ? 1 - u : u) * thing.n)];
        const at = fy * w * FINE + fx;
        if (b > fine[at]) fine[at] = b;
      }
    }
  }
  const shape = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let dy = 1; dy < FINE - 1; dy += 1) for (let dx = 1; dx < FINE - 1; dx += 1) sum += fine[(y * FINE + dy) * w * FINE + x * FINE + dx];
      shape[y * w + x] = sum / (FINE - 2) ** 2;
    }
  }
  // Round each thing the flow thins out, so the thing stands out: its light spread a dot and a half.
  const near = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      let all = 0;
      for (let dy = -3; dy <= 3; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const weight = Math.exp(-(dx * dx + dy * dy) / 4.5);
          all += weight;
          if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) sum += weight * shape[(y + dy) * w + x + dx];
        }
      }
      near[y * w + x] = Math.min(1, (sum / all) * 3);
    }
  }
  const lit = new Float32Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const [cx, cy] = [x + 0.5, y + 0.5];
      const inSun = sun !== undefined && cy < foot && Math.hypot(cx - sun.x, cy - sun.y) < sun.r;
      const onFloor = Math.abs(cy - foot - 0.5) < 0.5 && cx > floor[0] && cx < floor[1];
      if (inSun || onFloor) lit[y * w + x] = 1;
    }
  }
  return { w, h, shape, near, sun: lit };
}

/** The grid as a picture a point a dot, for the page's code to read: red the shape, green how near, blue the sun. */
export function writeGrid({ w, h, shape, near, sun }, to) {
  const rgb = Buffer.alloc(w * h * 3);
  for (let p = 0; p < w * h; p += 1) rgb.set([shape[p], near[p], sun[p]].map((v) => Math.round(Math.min(1, v) * 255)), p * 3);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-i', '-', '-c:v', 'libwebp', '-pix_fmt', 'bgra', '-lossless', '1', to], { input: rgb });
}

const smoothstep = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const fract = (x) => x - Math.floor(x);
const mix = (a, b, k) => a + (b - a) * k;
const hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise(x, y) {
  const [ix, iy] = [Math.floor(x), Math.floor(y)];
  const curve = (f) => f * f * f * (f * (f * 6 - 15) + 10);
  const [fx, fy] = [curve(x - ix), curve(y - iy)];
  return mix(mix(hash(ix, iy), hash(ix + 1, iy), fx), mix(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx), fy);
}
const cloud = (x, y) => 0.6 * noise(x, y) + 0.28 * noise(x * 1.9 + 3.1, y * 1.9 + 1.7) + 0.12 * noise(x * 3.7 + 7.3, y * 3.7 + 2.2);
/** The flow at a dot, 0 to 1, `t` seconds on: the very sums of the page's own drawing (`websiteFlow.js`). */
function flowAt(x, y, t) {
  const qx = cloud(x + t * 0.07, y + t * 0.07);
  const qy = cloud(x + 5.2 - t * 0.06, y + 1.3 - t * 0.06);
  return cloud(x + 1.8 * qx + t * 0.04, y + 1.8 * qy);
}

/** The still picture of the grid, as the page arrives with it: the dots of the things alone (`shape`), or of the colour that flows
 *  round them and the sun (`flow`), each a clear picture whose dots the page colours. `dot`: how many points wide a dot's place is. */
export function writeDots({ w, h, shape, near, sun }, which, to, dot) {
  const [W, H] = [w * dot, h * dot];
  const alpha = Buffer.alloc(W * H);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = y * w + x;
      const s = Math.min(1, shape[p] * 1.6);
      const inbox = smoothstep(0, 0.35, near[p]);
      let size;
      if (which === 'shape') size = s > 0.06 ? 0.1 + 0.88 * s : 0;
      else {
        // The page's own rows are counted from the foot, as its drawing counts them.
        const f = flowAt(((x + 0.5) / h) * 0.9, ((h - y - 0.5) / h) * 0.9, 20);
        const behind = sun[p] * (1 - s) * (1 - inbox * 0.7);
        const flow = Math.max(smoothstep(0.32, 0.74, f) * (1 - behind * 0.35) * 0.45, behind * (0.62 + 0.38 * f));
        // The field ends softly at the picture's sides.
        const side = Math.min(1, Math.min(x + 1, w - x, y + 1, h - y) / 7);
        size = s > 0.06 ? 0 : (0.1 + 0.62 * flow * (1 - inbox * 0.62)) * (sun[p] > 0 ? 1 : side * side);
      }
      const r = (dot / 2) * Math.min(0.98, size);
      if (r < 0.35) continue;
      const [cx, cy] = [(x + 0.5) * dot, (y + 0.5) * dot];
      for (let py = Math.floor(cy - r - 1); py <= cy + r + 1; py += 1) {
        for (let px = Math.floor(cx - r - 1); px <= cx + r + 1; px += 1) {
          if (px < 0 || px >= W || py < 0 || py >= H) continue;
          const a = Math.min(1, Math.max(0, r + 0.5 - Math.hypot(px + 0.5 - cx, py + 0.5 - cy)));
          if (a > 0) alpha[py * W + px] = Math.round(a * 255);
        }
      }
    }
  }
  const rgba = Buffer.alloc(W * H * 4, 255);
  for (let p = 0; p < W * H; p += 1) rgba[p * 4 + 3] = alpha[p];
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-i', '-', '-c:v', 'libwebp', '-pix_fmt', 'bgra', '-lossless', '1', to], { input: rgba });
}
