// The iPhone check's pose trial (ROADMAP Stage 5 41a), judged: Google's pose library read test/fixtures/pose-trial/
// clip.mp4 in Apple's simulator (modules/phone-test/ios/PoseTrial.swift), and its points must agree with the laptop's
// reading of the same clip (laptop.json, made by packages/movement/scripts/points.py with the same settings). The two
// limits were set before the iPhone read anything; 41h's proof over Kd's videos sets its own.

/** The library the iPhone must have used: Android's own version (tasks-vision 1.0.0). */
export const IPHONE_LIBRARY = "MediaPipeTasksVision 1.0.0";
/** The mean distance of all points from the laptop's, as a share of the picture. */
export const MEAN_LIMIT = 0.01;
/** The farthest any one point may be from the laptop's. */
export const WORST_LIMIT = 0.05;
/** A frame's time may differ from the laptop's by rounding alone. */
const TIME_LIMIT_MS = 0.5;
const POINTS = 33;

export interface LaptopReading {
  frames: { t: number; points: [number, number][] | null }[];
}

export interface Verdict {
  ok: boolean;
  /** Why it failed, each in one line; empty when it passed. */
  faults: string[];
  frames: number;
  mean: number;
  worst: number;
  /** Milliseconds a frame took on the iPhone, at the middle. */
  medianMs: number | null;
}

type Point = [number, number];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** One person's 33 points, x and y, or the reason they are not. Every point carries x, y, z, visibility, presence. */
function personPoints(person: unknown): Point[] | string {
  if (!Array.isArray(person)) return "a person is not a list of points";
  if (person.length !== POINTS) return `a person has ${String(person.length)} points, not ${String(POINTS)}`;
  const points: Point[] = [];
  for (const point of person) {
    if (!Array.isArray(point) || point.length !== 5 || !point.every(finite)) return "a point is not five numbers";
    const [x, y] = point;
    if (!finite(x) || !finite(y)) return "a point is not five numbers";
    points.push([x, y]);
  }
  return points;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

/** The iPhone's file against the laptop's reading. Anything the iPhone's file does not say plainly is a fault. */
export function judgeTrial(laptop: LaptopReading, iphone: unknown): Verdict {
  const faults: string[] = [];
  const failed = (why: string): Verdict => ({ ok: false, faults: [why], frames: 0, mean: Number.NaN, worst: Number.NaN, medianMs: null });
  if (!isRecord(iphone)) return failed("The iPhone's file is not an object.");
  if (typeof iphone["error"] === "string") return failed(`The iPhone could not read the clip: ${iphone["error"]}`);
  if (iphone["library"] !== IPHONE_LIBRARY) return failed(`The iPhone used ${JSON.stringify(iphone["library"])}, not ${IPHONE_LIBRARY}.`);
  const frames = iphone["frames"];
  if (!Array.isArray(frames)) return failed("The iPhone's file has no frames.");
  if (frames.length !== laptop.frames.length) {
    return failed(`The iPhone read ${String(frames.length)} frames; the laptop read ${String(laptop.frames.length)}.`);
  }

  let sum = 0;
  let count = 0;
  let worst = 0;
  const took: number[] = [];
  laptop.frames.forEach((expected, k) => {
    const frame: unknown = frames[k];
    const name = `Frame ${String(k + 1)}`;
    if (!isRecord(frame) || !finite(frame["t"]) || !Array.isArray(frame["people"])) {
      faults.push(`${name} is not a time and a list of people.`);
      return;
    }
    if (finite(frame["ms"])) took.push(frame["ms"]);
    if (Math.abs(frame["t"] - expected.t) > TIME_LIMIT_MS) {
      faults.push(`${name} is at ${String(frame["t"])} ms on the iPhone and ${String(expected.t)} ms on the laptop.`);
    }
    const people = frame["people"];
    if (expected.points === null) {
      if (people.length !== 0) faults.push(`${name}: the iPhone found a person where the laptop found none.`);
      return;
    }
    if (people.length !== 1) {
      faults.push(`${name}: the iPhone found ${String(people.length)} people where the laptop found one.`);
      return;
    }
    const points = personPoints(people[0]);
    if (typeof points === "string") {
      faults.push(`${name}: ${points}.`);
      return;
    }
    expected.points.forEach(([x, y], n) => {
      const got = points[n];
      if (got === undefined) return;
      const d = Math.hypot(got[0] - x, got[1] - y);
      sum += d;
      count += 1;
      worst = Math.max(worst, d);
    });
  });

  const mean = count === 0 ? Number.NaN : sum / count;
  if (count === 0) faults.push("No point could be compared.");
  if (mean > MEAN_LIMIT) faults.push(`The points are ${mean.toFixed(4)} of the picture from the laptop's on average; the limit is ${String(MEAN_LIMIT)}.`);
  if (worst > WORST_LIMIT) faults.push(`A point is ${worst.toFixed(4)} of the picture from the laptop's; the limit is ${String(WORST_LIMIT)}.`);
  return { ok: faults.length === 0, faults, frames: frames.length, mean, worst, medianMs: median(took) };
}
