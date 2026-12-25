// node apps/web/tools/website-worlds/check-town.mjs [kind]. The town: nothing stands on the road, nothing stands in anything else, and the road is clear all round.
import { town, roadAt, WAY } from './drive.mjs';
const kind = process.argv[2] ?? 'gym';
const S = town(kind);
const bad = [];
const rounds = S.marks.blocks.filter((b) => b.length === 3);
const boxes = S.marks.blocks.filter((b) => b.length === 4);
for (const [x, z, r] of rounds) {
  let d = Infinity;
  for (let i = 0; i < 480; i++) {
    const q = roadAt(i / 480);
    d = Math.min(d, Math.hypot(q.x - x, q.z - z));
  }
  if (d - r < 2.6) bad.push(`round ${x.toFixed(1)},${z.toFixed(1)} r ${r.toFixed(1)}: ${(d - r).toFixed(2)} from the road's middle`);
}
for (const [x0, z0, x1, z1] of boxes) {
  let d = Infinity;
  for (let i = 0; i < 480; i++) {
    const q = roadAt(i / 480);
    d = Math.min(d, Math.hypot(Math.max(x0 - q.x, 0, q.x - x1), Math.max(z0 - q.z, 0, q.z - z1)));
  }
  if (d < 2.6) bad.push(`box ${x0},${z0}: ${d.toFixed(2)}`);
}
const big = rounds.filter((r) => r[2] > 0.9);
for (const a of big) {
  for (const b of rounds) {
    if (a !== b && Math.hypot(a[0] - b[0], a[1] - b[1]) < a[2] + b[2] - 0.35) bad.push(`${a.map((v) => v.toFixed(1))} touches ${b.map((v) => v.toFixed(1))}`);
  }
}
for (const [x0, z0, x1, z1] of boxes) {
  for (const [x, z, r] of rounds) {
    if (Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) < r - 0.1) bad.push(`box ${x0},${z0} touches ${x.toFixed(1)},${z.toFixed(1)}`);
  }
}
console.log(bad.length ? bad.join('\n') : 'nothing on the road, nothing in anything');
for (let i = 0; i < WAY.length; i += 0.5) {
  const q = roadAt(i / WAY.length);
  process.stdout.write(`${i}:${q.x.toFixed(1)},${q.z.toFixed(1)} `);
}
console.log();
