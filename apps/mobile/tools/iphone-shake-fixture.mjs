// The real iPhone seconds the iPhone's shake code is checked on (ROADMAP Stage 5 41c; modules/run-motion/check/ios): raw
// accelerometer readings from MotionSense (Malekzadeh et al., MIT licence, github.com/mmalekzadeh/motion-sense), iPhone 6s in
// a front trouser pocket, 50 a second, in g with gravity in them, as an iPhone's own accelerometer hands them over. Kept at
// every second reading, the phone's 25 a second, five seconds from the middle of a jog, a walk, standing and sitting, for six
// of the 24 people. Beside each second, its number worked out as 37i's tool works it out (run-motion-measure.mjs: the
// standard deviation of the acceleration's size over the second, in m/s²), so the iPhone's code must give the numbers the
// app's limits were set from. The worst thing (41c's plan): an iPhone's g read as m/s² makes a runner's shake 9.8 times
// smaller, and Auto-pause takes every second of a run for a stop.
//
//   node apps/mobile/tools/iphone-shake-fixture.mjs <folder holding B_Accelerometer_data>
//
// writes apps/mobile/modules/run-motion/check/motionsense-seconds.json. The recordings themselves are not in git.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const G = 9.80665;
const RATE = 50;
const STEP = 2;
const SECONDS = 5;
/** Seconds into each recording where the five begin: well past putting the phone in the pocket. */
const FROM_S = 20;
const PEOPLE = [1, 5, 9, 13, 17, 21];
const TRIALS = { jogging: "jog_9", walking: "wlk_7", standing: "std_6", sitting: "sit_5" };
/** Four decimals of a g: finer than the iPhone's own accelerometer reads. */
const round = (v) => Math.round(v * 10_000) / 10_000;

function sdOf(sizes) {
  const n = sizes.length;
  const mean = sizes.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(Math.max(0, sizes.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n));
}

const folder = process.argv[2];
if (folder === undefined) {
  console.error("Name the folder that holds B_Accelerometer_data.");
  process.exit(1);
}

const clips = [];
for (const person of PEOPLE) {
  for (const [activity, trial] of Object.entries(TRIALS)) {
    const lines = readFileSync(join(folder, "B_Accelerometer_data", trial, `sub_${String(person)}.csv`), "utf8").trim().split(/\r?\n/);
    const head = lines[0].split(",");
    const [cx, cy, cz] = ["x", "y", "z"].map((name) => head.indexOf(name));
    const rows = lines.slice(1).map((line) => line.split(",").map(Number));
    const from = FROM_S * RATE;
    const kept = rows.slice(from, from + SECONDS * RATE).filter((_, i) => i % STEP === 0);
    const g = kept.flatMap((v) => [round(v[cx]), round(v[cy]), round(v[cz])]);
    const per = RATE / STEP;
    const sd = [];
    for (let s = 0; s < SECONDS; s++) {
      const sizes = [];
      for (let i = s * per; i < (s + 1) * per; i++) sizes.push(Math.hypot(g[i * 3] * G, g[i * 3 + 1] * G, g[i * 3 + 2] * G));
      sd.push(sdOf(sizes));
    }
    clips.push({ person: `MotionSense ${String(person)}`, activity, g, sd });
  }
}

const out = {
  source: "MotionSense (Malekzadeh, Clegg, Cavallaro, Haddadi, 2018), B_Accelerometer_data, github.com/mmalekzadeh/motion-sense",
  licence: "MIT License, Copyright (c) 2018 Mohammad Malekzadeh",
  phone: "iPhone 6s in a front trouser pocket",
  readingsPerSecond: RATE / STEP,
  units: "g: x, y, z of each reading in turn; sd: each second's number in m/s², as 37i's tool works it out",
  clips,
};
const where = join(dirname(fileURLToPath(import.meta.url)), "..", "modules", "run-motion", "check", "motionsense-seconds.json");
writeFileSync(where, `${JSON.stringify(out)}\n`);
for (const c of clips) console.log(`${c.person.padEnd(15)} ${c.activity.padEnd(9)} ${c.sd.map((v) => v.toFixed(2)).join(" ")}`);
console.log(`written: ${where}`);
