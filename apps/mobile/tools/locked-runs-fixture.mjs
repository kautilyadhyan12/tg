// Writes modules/run-motion/check/locked-runs.json (ROADMAP Stage 5 41d's round one): treadmill runs on an iPhone locked for
// 25 minutes, what the iPhone's own step count answers for each mark of the time asleep, and the readings StepGaps.swift
// must make of it. It is the contract between the two sides: GitHub's Mac checks that the Swift makes exactly these readings
// (check/ios/main.swift), and the app's own recorder is fed exactly these (test/screens/iphoneLocked.test.tsx). The rule
// below is StepGaps' own, written once more in JavaScript only to make the file; were the two ever to differ, the Mac's
// check fails.
//
//   node apps/mobile/tools/locked-runs-fixture.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const EVERY_MS = 5_000;
const MOST_READINGS = 9_000;
const MOST_STEPS_PER_SECOND = 6;

/** The answer before the lock: a minute on screen, three steps a second, after the counter's first 9,000. */
const FROM = { at: 1_765_000_061_000, steps: 9_180 };
const LOCKED_MS = 25 * 60_000;

function marksOf(from, to) {
  const gap = to.at - from.at;
  const parts = Math.min(MOST_READINGS, Math.ceil(gap / EVERY_MS));
  const marks = [];
  for (let k = 1; k < Math.max(1, parts); k++) marks.push(from.at + (gap * k) / parts);
  return marks;
}

const stepped = (a, b) => {
  const seconds = (b.at - a.at) / 1000;
  return seconds > 0 ? (b.steps - a.steps) / seconds <= MOST_STEPS_PER_SECOND : b.steps <= a.steps;
};

function spread(from, to, marks) {
  const parts = marks.length + 1;
  const out = [];
  let made = from.steps;
  for (let k = 1; k <= parts; k++) {
    const steps = k === parts ? to.steps : from.steps + Math.floor(((to.steps - from.steps) * k) / parts);
    if (steps <= made) continue;
    out.push([k === parts ? to.at : marks[k - 1], steps]);
    made = steps;
  }
  return out;
}

function filled(from, to, marks, totals) {
  if (totals.length !== marks.length || totals.some((t) => t === null || !Number.isFinite(t))) return spread(from, to, marks);
  const out = [];
  let made = from.steps;
  let before = from;
  for (let i = 0; i < marks.length; i++) {
    const here = { at: marks[i], steps: Math.min(to.steps, Math.max(before.steps, totals[i])) };
    if (!stepped(before, here)) return spread(from, to, marks);
    if (here.steps > made) {
      out.push([here.at, here.steps]);
      made = here.steps;
    }
    before = here;
  }
  if (!stepped(before, to)) return spread(from, to, marks);
  if (to.steps > made) out.push([to.at, to.steps]);
  return out;
}

/** A case: what the iPhone's count reads `ms` after the lock, and the total at the unlock. */
function lockedRun(name, said, history) {
  const to = { at: FROM.at + LOCKED_MS, steps: FROM.steps + history(LOCKED_MS) };
  const marks = marksOf(FROM, to);
  const totals = marks.map((mark) => {
    const read = history(mark - FROM.at);
    return read === null ? null : FROM.steps + read;
  });
  return { name, said, from: [FROM.at, FROM.steps], to: [to.at, to.steps], totals, readings: filled(FROM, to, marks, totals) };
}

const perSecond = 3;
const cases = [
  lockedRun("running all 25 minutes", "every step at its time, a reading every 5 s", (ms) => Math.floor((perSecond * ms) / 1000)),
  lockedRun(
    "10 minutes running, then 15 standing (round one, H2)",
    "the readings stop where the steps stopped: the stand is the app's to see",
    (ms) => Math.floor((perSecond * Math.min(ms, 600_000)) / 1000),
  ),
  lockedRun(
    "the iPhone's count coarser than the marks: 450 steps at once every 150 s",
    "no rise a person steps, so spread evenly: every step the run's, no stand made up",
    (ms) => perSecond * 150 * Math.floor(ms / 150_000),
  ),
  lockedRun("the iPhone answering for no mark", "spread evenly", (ms) => (ms === LOCKED_MS ? perSecond * 1500 : null)),
];

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "modules", "run-motion", "check", "locked-runs.json");
writeFileSync(out, `${JSON.stringify({ everyMs: EVERY_MS, cases })}\n`);
console.log(`${out}: ${cases.map((c) => `${c.name}: ${String(c.readings.length)} readings`).join("; ")}`);
