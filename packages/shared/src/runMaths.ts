// A run's numbers from its GPS points (ROADMAP Stage 5 item 37a). One copy of the maths: the phone
// shows it live and the server works the saved numbers out again with it, so the two never differ.
// Pure: no clock, no randomness; the same points always give the same numbers.

/** Raised whenever a rule below changes, and kept with each saved run. 2 (37c-iii): standing is judged on the
 *  smoothed path over 40 s, so a phone's wander and drift while standing no longer hide the stop. 3: standing,
 *  the route holds still, so the wander adds no metres and draws no line (testers on Google Play, 2026-11-17).
 *  4 (37k): the stretches the phone felt still are standing too; with none, every number is 3's. 5 (37r): such a
 *  stretch is standing wherever its points stay within `travelMetresAt` of its first (40 m, or four times how sure the
 *  point is: up to 120 m), however fast they got there (a GPS just found indoors went 36 m in 5 s while the phone lay
 *  still); with none, every number is 4's. 6 (the two extra passes over running): the fastest anybody keeps up goes on
 *  falling past the marathon (`RECORDS`); every number a person can run is 5's. */
export const RUN_CALC_VERSION = 6;

/** A point: milliseconds since the run started, latitude, longitude, and how sure the phone was of
 *  it in metres (Android's horizontal accuracy; null when the phone did not say). */
export type RunPoint = readonly [atMs: number, lat: number, lng: number, accuracyM: number | null];
/** A pause, by the person or by Auto-pause: from and to, in milliseconds since the run started. */
export type RunPause = readonly [fromMs: number, toMs: number];

/** Twelve hours of one point a second; and a day at most. */
export const RUN_MAX_POINTS = 43_200;
export const RUN_MAX_PAUSES = 2_000;
export const RUN_MAX_ELAPSED_MS = 24 * 3_600_000;

/** A point the phone itself was less sure of than this is left out. */
export const GPS_WORST_ACCURACY_M = 30;
/** Used for a point that came without its accuracy. */
const GPS_UNKNOWN_ACCURACY_M = 10;
/** Distance is added only once the smoothed position has moved this far, so the wander of a
 *  standing phone adds nothing. On a straight or gently curving path it loses nothing. */
const MIN_STEP_M = 3;
/** How fast a runner may change speed, in metres a second: how far the smoothing lets a position
 *  move between points before it trusts the new one. */
const SMOOTHING_M_PER_S = 4;
/** Standing: STILL_MS or more with the smoothed path all but still (`standingSpans`). Moving time leaves such
 *  a stretch out, as Strava's server does for a run with no pauses. The phone's Auto-pause tests the points
 *  as they come against STILL_M (`apps/mobile/src/screens/running/autoPause.ts`). */
export const STILL_MS = 8000;
export const STILL_M = 3;
/** How far a phone that FEELS still must be from a place before it is believed to have travelled: four times
 *  how sure the point is, and never under TRAVEL_LEAST_M (37j: Kd's phone lying on a table slid 11.5 m in 20 s;
 *  three times was passed by one standing phone in 1,000 sure to 30 m). Auto-pause's "on wheels" uses it, and
 *  the maths honours a still stretch only while the run's points stay this close to its first (37k). */
export const TRAVEL_LEAST_M = 40;
export const TRAVEL_TIMES = 4;
export const travelMetresAt = (accuracyM: number | null): number => Math.max(TRAVEL_LEAST_M, TRAVEL_TIMES * (accuracyM ?? 0));

// ── The Earth's shape: WGS84, the ellipsoid GPS itself uses ───────────────────────────────────
const WGS84_A = 6_378_137;
const WGS84_F = 1 / 298.257223563;
const WGS84_B = WGS84_A * (1 - WGS84_F);
const WGS84_E2 = WGS84_F * (2 - WGS84_F);
const RAD = Math.PI / 180;

/** The distance in metres between two points on the WGS84 ellipsoid (Vincenty's inverse formula,
 *  1975), true to well under a millimetre at a run's distances. */
export function geodesicMetres(lat1: number, lng1: number, lat2: number, lng2: number): number {
  if (lat1 === lat2 && lng1 === lng2) return 0;
  const L = (lng2 - lng1) * RAD;
  const U1 = Math.atan((1 - WGS84_F) * Math.tan(lat1 * RAD));
  const U2 = Math.atan((1 - WGS84_F) * Math.tan(lat2 * RAD));
  const sinU1 = Math.sin(U1);
  const cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2);
  const cosU2 = Math.cos(U2);
  let lambda = L;
  let sinSigma = 0;
  let cosSigma = 0;
  let sigma = 0;
  let cos2Alpha = 0;
  let cos2SigmaM = 0;
  for (let i = 0; i < 200; i++) {
    const sinLambda = Math.sin(lambda);
    const cosLambda = Math.cos(lambda);
    sinSigma = Math.hypot(cosU2 * sinLambda, cosU1 * sinU2 - sinU1 * cosU2 * cosLambda);
    if (sinSigma === 0) return 0;
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
    sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
    cos2Alpha = 1 - sinAlpha * sinAlpha;
    cos2SigmaM = cos2Alpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cos2Alpha;
    const C = (WGS84_F / 16) * cos2Alpha * (4 + WGS84_F * (4 - 3 * cos2Alpha));
    const previous = lambda;
    lambda =
      L +
      (1 - C) *
        WGS84_F *
        sinAlpha *
        (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
    if (Math.abs(lambda - previous) < 1e-12) {
      const u2 = (cos2Alpha * (WGS84_A * WGS84_A - WGS84_B * WGS84_B)) / (WGS84_B * WGS84_B);
      const A = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
      const B = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
      const deltaSigma =
        B *
        sinSigma *
        (cos2SigmaM +
          (B / 4) *
            (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
              (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
      return WGS84_B * A * (sigma - deltaSigma);
    }
  }
  // Only two points on nearly opposite sides of the Earth fail to settle: never one run's two points.
  return WGS84_A * sigma;
}

// ── How fast a person can go: the world records (World Athletics, men's outdoor) ───────────────
// Seconds and metres a second: 100 m 9.58 (Bolt 2009), 400 m 43.03 (van Niekerk 2016), 800 m
// 1:40.91 (Rudisha 2012), 1500 m 3:26.00 (El Guerrouj 1998), 5000 m 12:35.36 (Cheptegei 2020),
// 10,000 m 26:11.00 (Cheptegei 2020), marathon 1:59:30 (Sawe 2026). Past the marathon, the ultra records: 100 km
// on the road 6:05:35 (Sorokin, Vilnius, 14 May 2023, ratified by World Athletics, its press release of 4 January
// 2024) and 319.614 km in 24 hours (Sorokin, Verona, 17-18 September 2022, the International Association of
// Ultrarunners' world record). Without them a treadmill's 500 km typed for a day was taken (security L4).
const RECORDS: readonly (readonly [seconds: number, metresPerSecond: number])[] = [
  [9.58, 100 / 9.58],
  [43.03, 400 / 43.03],
  [100.91, 800 / 100.91],
  [206.0, 1500 / 206.0],
  [755.36, 5000 / 755.36],
  [1571.0, 10_000 / 1571.0],
  [7170, 42_195 / 7170],
  [21_935, 100_000 / 21_935],
  [86_400, 319_614 / 86_400],
];

/** The fastest anybody has ever kept up for this many seconds, in metres a second: between two
 *  records, read along the logarithm of the time; before the first and past the last, theirs. */
export function recordSpeed(seconds: number): number {
  const first = RECORDS[0];
  const last = RECORDS[RECORDS.length - 1];
  if (first === undefined || last === undefined) return 0;
  if (seconds <= first[0]) return first[1];
  if (seconds >= last[0]) return last[1];
  for (let i = 1; i < RECORDS.length; i++) {
    const a = RECORDS[i - 1];
    const b = RECORDS[i];
    if (a === undefined || b === undefined) continue;
    if (seconds <= b[0]) {
      const share = (Math.log(seconds) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
      return a[1] + share * (b[1] - a[1]);
    }
  }
  return last[1];
}

/** `recordSpeed` read off a table by the whole second (rounded down, so never stricter), made once:
 *  the check below asks it hundreds of thousands of times on a long run. */
let RECORD_TABLE: Float64Array | null = null;
function recordSpeedAt(seconds: number): number {
  const whole = Math.max(0, Math.min(Math.floor(seconds), RUN_MAX_ELAPSED_MS / 1000));
  if (RECORD_TABLE === null) {
    const table = new Float64Array(RUN_MAX_ELAPSED_MS / 1000 + 1);
    for (let i = 0; i < table.length; i++) table[i] = recordSpeed(i);
    RECORD_TABLE = table;
  }
  return RECORD_TABLE[whole] ?? recordSpeed(whole);
}

/** The windows a stretch is tried over, in seconds. */
const STRETCH_WINDOWS_S = [10, 20, 40, 60, 120, 300, 600, 1200, 1800, 3600, 7200];

// ── Calories: the 2024 Adult Compendium of Physical Activities ────────────────────────────────
// Herrmann SD and colleagues, Journal of Sport and Health Science 2024;13(1):6-12; pacompendium.com,
// Walking and Running. Each row's speed in miles an hour (a range at its middle) and its MET:
// walking on a level, firm surface 17151 (under 2.0 mph, read at 1.5), 17152, 17170, 17190, 17200;
// running 12028, 12029, 12030, 12045, 12050, 12060, 12070, 12080, 12090, 12100, 12110, 12115, 12120,
// 12130, 12132, 12134, 12135. Row 12026 ("Jogging 2.6 to 3.7 mph", 3.3) is left out: it is below the
// walking rows at the same speeds. Between rows the MET is read on the straight line between them.
const MET_BY_MPH: readonly (readonly [mph: number, met: number])[] = [
  [1.5, 2.3],
  [2.2, 2.8],
  [2.5, 3.0],
  [3.1, 3.8],
  [3.7, 4.8],
  [4.1, 6.5],
  [4.55, 7.8],
  [5.1, 8.5],
  [5.65, 9.0],
  [6.15, 9.3],
  [6.7, 10.5],
  [7.0, 11.0],
  [7.5, 11.8],
  [8.0, 12.0],
  [8.6, 12.5],
  [9.0, 13.0],
  [9.45, 14.8],
  [10.0, 14.8],
  [11.0, 16.8],
  [12.0, 18.5],
  [13.0, 19.8],
  [14.0, 23.0],
];
const MPS_PER_MPH = 0.44704;

/** The MET of going at this speed (metres a second), on the Compendium's walking and running rows. */
export function metAtSpeed(metresPerSecond: number): number {
  const mph = metresPerSecond / MPS_PER_MPH;
  const first = MET_BY_MPH[0];
  const last = MET_BY_MPH[MET_BY_MPH.length - 1];
  if (first === undefined || last === undefined) return 0;
  if (mph <= first[0]) return first[1];
  if (mph >= last[0]) return last[1];
  for (let i = 1; i < MET_BY_MPH.length; i++) {
    const a = MET_BY_MPH[i - 1];
    const b = MET_BY_MPH[i];
    if (a === undefined || b === undefined) continue;
    if (mph <= b[0]) return a[1] + ((mph - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  }
  return last[1];
}

/** kcal = MET × kg × hours, as the app's workouts already count (`workouts/calories.ts`). */
const kcalFor = (metresPerSecond: number, kg: number, seconds: number): number =>
  (metAtSpeed(metresPerSecond) * kg * seconds) / 3600;

/** A run's calories: each kilometre at its own speed, and any moving time no step covers (before the first point, a
 *  gap in the signal) at the run's average speed. `stepS`: the seconds the steps cover; `kg` the person's weight, 70
 *  where there is none. Outdoors and indoors (`indoorRun.ts`) alike. */
export function kcalOfRun(splitsKm: readonly RunSplit[], movingS: number, distanceM: number, stepS: number, kg: number): number {
  const average = movingS > 0 ? distanceM / movingS : 0;
  const weight = kg > 0 ? kg : 70;
  return (
    splitsKm.reduce((sum, split) => sum + (split.s > 0 ? kcalFor(split.m / split.s, weight, split.s) : 0), 0) +
    (movingS > stepS ? kcalFor(average, weight, movingS - stepS) : 0)
  );
}

// ── The run ───────────────────────────────────────────────────────────────────────────────────

export interface RunSplit {
  /** Metres in this split: a whole kilometre or mile, or what is left at the end. */
  m: number;
  /** Seconds it took. */
  s: number;
}

export interface RunSums {
  /** Metres counted. */
  distanceM: number;
  /** From Start to Finish, pauses and all. */
  elapsedS: number;
  /** Elapsed time less the pauses, any stretch left out, and any time standing. */
  movingS: number;
  /** Time standing with no pause pressed: within STILL_M for STILL_MS or more. */
  stillS: number;
  /** A stretch faster than anybody has ever run (a car, a bus, a train): not counted. */
  leftOutM: number;
  leftOutS: number;
  kcal: number;
  splitsKm: RunSplit[];
  splitsMi: RunSplit[];
  /** The path counted, for the route's line: latitude, longitude. */
  track: [number, number][];
  /** Where in `track` each stretch begins: after a pause, or a stretch left out, the line starts
   *  again there and is never drawn across the gap. The first is 0. */
  trackStarts: number[];
  /** The run's best efforts (37c-ii): the fastest stretch of each distance, whole seconds. */
  bests: RunBests;
  /** The pace chart (37c-iii): the speed in centimetres a second at evenly spaced places from the
   *  start to the finish (`paceLine`); empty under PACE_LINE_FROM_M. */
  paceLine: number[];
  /** The stretch of the run's clock each place of the pace line stands for (37f-ii-a), milliseconds
   *  since the start: from halfway back to the place before to halfway on to the next. The heart rate
   *  chart reads the heart rate over these, so its line falls under the pace line's. */
  paceSpans: [number, number][];
}

/** A run's fastest 1 km, mile, 5 km and 10 km in whole seconds; null where it did not cover it. */
export interface RunBests {
  k1: number | null;
  mile: number | null;
  k5: number | null;
  k10: number | null;
}

/** The distances a record is kept for, in metres (ROADMAP 37c-ii). */
export const RECORD_DISTANCES_M: Readonly<Record<keyof RunBests, number>> = { k1: 1000, mile: 1609.344, k5: 5000, k10: 10_000 };

/** A place along the counted track: metres from the start, and the clock in milliseconds. */
export interface RunMark {
  d: number;
  t: number;
}

/** The fastest stretch of `metres` inside the stretches given, in seconds, as Strava's Best Efforts:
 *  anywhere in the run, timed on the clock like a race (pauses and stops count, so a record is never
 *  made by pausing between sprints), never across a stretch left out as too fast (each list in
 *  `segments` ends there). Between two marks the runner is taken at an even speed, so the fastest
 *  stretch starts or ends on a mark: both are tried. A stretch faster than the world record for its
 *  time is never one. null when no stretch is that long. */
export function fastestStretch(segments: readonly (readonly RunMark[])[], metres: number): number | null {
  let best = Infinity;
  const keep = (ms: number) => {
    const seconds = ms / 1000;
    // The record check only for a stretch that would be the best so far: it is the costly part.
    if (seconds > 0 && seconds < best && metres / seconds <= recordSpeed(seconds)) best = seconds;
  };
  for (const seg of segments) {
    const n = seg.length;
    const first = seg[0];
    const last = seg[n - 1];
    if (first === undefined || last === undefined || last.d - first.d < metres) continue;
    // Ending on each mark: the latest moment the stretch could start.
    let k = 0;
    for (let j = 1; j < n; j++) {
      const end = seg[j];
      if (end === undefined) continue;
      const target = end.d - metres;
      if (target < first.d) continue;
      while (k + 1 < j && (seg[k + 1]?.d ?? Infinity) <= target) k++;
      const a = seg[k];
      const b = seg[k + 1];
      if (a === undefined || b === undefined) continue;
      const startT = b.d > a.d ? a.t + ((b.t - a.t) * (target - a.d)) / (b.d - a.d) : b.t;
      keep(end.t - startT);
    }
    // Starting on each mark: the earliest moment it could end.
    let e = 1;
    for (let i = 0; i < n - 1; i++) {
      const start = seg[i];
      if (start === undefined) continue;
      const target = start.d + metres;
      if (target > last.d) break;
      if (e <= i) e = i + 1;
      while (e < n && (seg[e]?.d ?? Infinity) < target) e++;
      const a = seg[e - 1];
      const b = seg[e];
      if (a === undefined || b === undefined) continue;
      const endT = b.d > a.d ? a.t + ((b.t - a.t) * (target - a.d)) / (b.d - a.d) : a.t;
      keep(endT - start.t);
    }
  }
  return best === Infinity ? null : Math.round(best);
}

interface Fix {
  at: number;
  lat: number;
  lng: number;
  acc: number;
}

/** A quick distance for the speed checks: flat over the ellipsoid's own radii at the first point,
 *  within a few parts in ten thousand of `geodesicMetres` over a few kilometres, which a speed
 *  compared with a world record does not notice. The distance counted is always `geodesicMetres`. */
function quickMetres(a: Fix, b: Fix): number {
  const s = Math.sin(a.lat * RAD);
  const w = Math.sqrt(1 - WGS84_E2 * s * s);
  const north = (b.lat - a.lat) * RAD * ((WGS84_A * (1 - WGS84_E2)) / (w * w * w));
  let dLng = b.lng - a.lng;
  if (dLng > 180) dLng -= 360;
  else if (dLng < -180) dLng += 360;
  const east = dLng * RAD * (WGS84_A / w) * Math.cos(a.lat * RAD);
  return Math.hypot(north, east);
}

const speed = (a: Fix, b: Fix): number => {
  const seconds = (b.at - a.at) / 1000;
  return seconds <= 0 ? Infinity : quickMetres(a, b) / seconds;
};

/** The pauses inside the run, in order, with any overlap joined. */
export function cleanPauses(pauses: readonly RunPause[], elapsedMs: number): [number, number][] {
  const inside = pauses
    .map(([from, to]): [number, number] => [Math.max(0, from), Math.min(elapsedMs, to)])
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const p of inside) {
    const prev = joined[joined.length - 1];
    if (prev !== undefined && p[0] <= prev[1]) prev[1] = Math.max(prev[1], p[1]);
    else joined.push([p[0], p[1]]);
  }
  return joined;
}

/** The points of each stretch between pauses, good ones only, in time order, with the stretch's own start and
 *  end: the end of the pause before it (or Go) and the start of the pause after it (or the run's end). */
interface Piece {
  fixes: Fix[];
  from: number;
  to: number;
}
function* piecesBetweenPauses(points: readonly RunPoint[], pauses: [number, number][], elapsedMs: number): Generator<void, Piece[]> {
  const sorted: Fix[] = [];
  for (let i = 0; i < points.length; i++) {
    if (i % SLICE === SLICE - 1) yield;
    const point = points[i];
    if (point === undefined) continue;
    const [at, lat, lng, acc] = point;
    if (
      Number.isFinite(at) && at >= 0 && at <= elapsedMs &&
      Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180 &&
      (acc === null || (Number.isFinite(acc) && acc >= 0 && acc <= GPS_WORST_ACCURACY_M))
    ) {
      sorted.push({ at, lat, lng, acc: acc === null || acc === 0 ? GPS_UNKNOWN_ACCURACY_M : acc });
    }
  }
  // A phone's points come in order: sorted only when they are not (the sort is stable, so the order is the same
  // either way), as a sort of a day's points took a fifth of a phone's time for the live numbers (37o, A11).
  if (!inOrder(sorted)) sorted.sort((a, b) => a.at - b.at);
  const pieces: Piece[] = [];
  let piece: Fix[] = [];
  let pauseIndex = 0; // the pauses over before this point
  let pieceIndex = 0;
  let lastAt = -1;
  const close = (): void => {
    if (piece.length > 0) pieces.push({ fixes: piece, from: pauses[pieceIndex - 1]?.[1] ?? 0, to: pauses[pieceIndex]?.[0] ?? elapsedMs });
  };
  yield;
  for (const fix of sorted) {
    if (fix.at <= lastAt) continue; // two points at one moment: the first is kept
    while ((pauses[pauseIndex]?.[1] ?? Infinity) <= fix.at) pauseIndex++;
    if (fix.at >= (pauses[pauseIndex]?.[0] ?? Infinity)) continue; // inside a pause
    if (pauseIndex !== pieceIndex) {
      close();
      piece = [];
      pieceIndex = pauseIndex;
    }
    piece.push(fix);
    lastAt = fix.at;
  }
  close();
  return pieces;
}

/** Whether each fix is at or after the one before. */
function inOrder(fixes: readonly Fix[]): boolean {
  for (let i = 1; i < fixes.length; i++) if ((fixes[i]?.at ?? 0) < (fixes[i - 1]?.at ?? 0)) return false;
  return true;
}

/** A point that jumps away and back, faster than anybody runs, is the phone's mistake: left out. */
function withoutSpikes(piece: Fix[]): Fix[] {
  const ceiling = recordSpeed(0);
  const kept: Fix[] = [];
  for (let i = 0; i < piece.length; i++) {
    const fix = piece[i];
    if (fix === undefined) continue;
    const prev = kept[kept.length - 1];
    const next = piece[i + 1];
    if (prev !== undefined && next !== undefined && speed(prev, fix) > ceiling && speed(fix, next) > ceiling && speed(prev, next) <= ceiling) {
      continue;
    }
    kept.push(fix);
  }
  return kept;
}

/** Seconds either side of a step over which its own speed is measured, start to end, so the
 *  signal's wander does not make a jog look like a car. */
const LOCAL_SPEED_HALF_S = 5;

/** Which steps of a piece are left out: those inside a stretch faster than the world record for
 *  its length of time (measured from where it started to where it ended), and themselves going
 *  faster than that record. Step i is from point i to point i + 1. */
function* tooFastSteps(piece: Fix[]): Generator<void, boolean[]> {
  const n = piece.length;
  const first = piece[0];
  if (first === undefined) return [];
  // Each point once in metres east and north of the first, on the ellipsoid's radii there: over a
  // run's few kilometres between two points of a window, near enough for a speed check.
  const s = Math.sin(first.lat * RAD);
  const w = Math.sqrt(1 - WGS84_E2 * s * s);
  const northPerDeg = ((WGS84_A * (1 - WGS84_E2)) / (w * w * w)) * RAD;
  const eastPerDeg = (WGS84_A / w) * Math.cos(first.lat * RAD) * RAD;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  const ts = new Float64Array(n);
  piece.forEach((fix, i) => {
    let dLng = fix.lng - first.lng;
    if (dLng > 180) dLng -= 360;
    else if (dLng < -180) dLng += 360;
    xs[i] = dLng * eastPerDeg;
    ys[i] = (fix.lat - first.lat) * northPerDeg;
    ts[i] = fix.at;
  });
  const apart = (a: number, b: number): number => Math.hypot((xs[b] ?? 0) - (xs[a] ?? 0), (ys[b] ?? 0) - (ys[a] ?? 0));
  // The path walked from the first point to each: no stretch is farther from end to end than the path between its
  // ends, so a stretch whose path is short of the record by more than rounding can be passed without measuring it
  // (37o, A11: the check of every window from every point took a third of a phone's time for the live numbers).
  // The margin covers the rounding of the sums and of each measure: what is passed is never a stretch the measure
  // itself would find too fast.
  const path = new Float64Array(n);
  for (let i = 1; i < n; i++) path[i] = (path[i - 1] ?? 0) + apart(i - 1, i);
  const shortOf = (a: number, b: number, metres: number): boolean => ((path[b] ?? 0) - (path[a] ?? 0)) * (1 + 1e-9) + 1e-3 < metres;
  // The lowest record speed of any too-fast stretch each step lies in.
  const ceiling = new Float64Array(n).fill(Infinity);
  const cover = new Int32Array(n + 1);
  for (const window of STRETCH_WINDOWS_S) {
    yield;
    const limit = recordSpeed(window);
    cover.fill(0);
    let j = 0;
    for (let i = 0; i < n; i++) {
      if (i % SLICE === SLICE - 1) yield;
      const at = ts[i] ?? 0;
      if (j < i) j = i;
      while (j < n && (ts[j] ?? Infinity) - at < window * 1000) j++;
      if (j >= n) break;
      const seconds = ((ts[j] ?? 0) - at) / 1000;
      const most = recordSpeedAt(seconds) * seconds;
      if (!shortOf(i, j, most) && apart(i, j) > most) {
        cover[i] = (cover[i] ?? 0) + 1;
        cover[j] = (cover[j] ?? 0) - 1;
      }
    }
    let running = 0;
    for (let k = 0; k < n; k++) {
      running += cover[k] ?? 0;
      if (running > 0 && limit < (ceiling[k] ?? Infinity)) ceiling[k] = limit;
    }
  }
  yield;
  const flagged = piece.map(() => false);
  let lo = 0;
  let hi = 0;
  for (let k = 0; k + 1 < n; k++) {
    if ((ceiling[k] ?? Infinity) === Infinity) continue;
    const fromAt = ts[k] ?? 0;
    const toAt = ts[k + 1] ?? 0;
    while ((ts[lo] ?? Infinity) < fromAt - LOCAL_SPEED_HALF_S * 1000) lo++;
    if (hi < k + 1) hi = k + 1;
    while (hi + 1 < n && (ts[hi + 1] ?? Infinity) <= toAt + LOCAL_SPEED_HALF_S * 1000) hi++;
    const seconds = ((ts[hi] ?? 0) - (ts[lo] ?? 0)) / 1000;
    if (seconds <= 0) continue;
    flagged[k] = apart(lo, hi) / seconds > (ceiling[k] ?? Infinity);
  }
  return flagged;
}

/** Each fix moved toward where the phone was sure it was, so the wander of the signal is smoothed
 *  out: a Kalman filter forward, taking each point as far as its own accuracy deserves, then the
 *  Rauch–Tung–Striebel pass back, so no point lags behind where the person really was. */
function* smoothed(piece: Fix[]): Generator<void, Fix[]> {
  const first = piece[0];
  if (first === undefined) return [];
  // Metres east and north of the piece's first point, on the ellipsoid's radii there.
  const s = Math.sin(first.lat * RAD);
  const w = Math.sqrt(1 - WGS84_E2 * s * s);
  const northPerDeg = ((WGS84_A * (1 - WGS84_E2)) / (w * w * w)) * RAD;
  const eastPerDeg = (WGS84_A / w) * Math.cos(first.lat * RAD) * RAD;
  const n = piece.length;
  const xs = new Array<number>(n).fill(0);
  const ys = new Array<number>(n).fill(0);
  const after = new Array<number>(n).fill(0); // the variance once point i is taken in
  const before = new Array<number>(n).fill(0); // the variance just before point i
  after[0] = first.acc * first.acc;
  before[0] = after[0];
  for (let i = 1; i < n; i++) {
    if (i % SLICE === 0) yield;
    const fix = piece[i];
    const prev = piece[i - 1];
    if (fix === undefined || prev === undefined) continue;
    const prior = (after[i - 1] ?? 0) + ((fix.at - prev.at) / 1000) * SMOOTHING_M_PER_S * SMOOTHING_M_PER_S;
    const gain = prior / (prior + fix.acc * fix.acc);
    const px = xs[i - 1] ?? 0;
    const py = ys[i - 1] ?? 0;
    xs[i] = px + gain * ((fix.lng - first.lng) * eastPerDeg - px);
    ys[i] = py + gain * ((fix.lat - first.lat) * northPerDeg - py);
    before[i] = prior;
    after[i] = prior * (1 - gain);
  }
  for (let i = n - 2; i >= 0; i--) {
    if (i % SLICE === 0) yield;
    const share = (after[i] ?? 0) / (before[i + 1] ?? 1);
    xs[i] = (xs[i] ?? 0) + share * ((xs[i + 1] ?? 0) - (xs[i] ?? 0));
    ys[i] = (ys[i] ?? 0) + share * ((ys[i + 1] ?? 0) - (ys[i] ?? 0));
  }
  // The ends have nothing beyond them to be weighed against, so smoothing would pull each a few
  // metres in toward the middle and the stretch would come out short: they are kept as the phone
  // gave them.
  return piece.map((fix, i) => i === 0 || i === n - 1 ? fix : ({
    at: fix.at,
    lat: first.lat + (ys[i] ?? 0) / northPerDeg,
    lng: first.lng + (eastPerDeg === 0 ? 0 : (xs[i] ?? 0) / eastPerDeg),
    acc: fix.acc,
  }));
}

interface Step {
  m: number;
  s: number;
}

// ── The pace chart (ROADMAP 37c-iii) ─────────────────────────────────────────────────────────────
/** A run shorter than this has no pace chart: there is too little of it to show a change. */
export const PACE_LINE_FROM_M = 400;
/** The chart has at most this many places, one every PACE_LINE_EVERY_M at least. */
export const PACE_LINE_MOST = 150;
const PACE_LINE_EVERY_M = 10;
/** The speed at each place is the distance over the moving time of the stretch around it, this long
 *  (a twentieth of the run, between the two): long enough that a phone's wander of a few metres is
 *  not a sprint or a crawl, short enough that a walk break of a minute shows. */
const PACE_WINDOW_LEAST_M = 100;
const PACE_WINDOW_MOST_M = 400;

/** The speed along the run, in whole centimetres a second, at `n` evenly spaced places from 0 to the
 *  run's distance (n = the distance over PACE_LINE_EVERY_M, PACE_LINE_MOST at most), over the same
 *  steps as the distance, the moving time and the splits: a pause, a stretch left out as too fast and
 *  time standing are in none of them, so none drags the line to a crawl or makes a sprint. */
export function paceLineOf(steps: readonly Step[]): number[] {
  const at: number[] = [0];
  const clock: number[] = [0];
  for (const step of steps) {
    at.push((at[at.length - 1] ?? 0) + step.m);
    clock.push((clock[clock.length - 1] ?? 0) + Math.max(0, step.s));
  }
  const total = at[at.length - 1] ?? 0;
  if (total < PACE_LINE_FROM_M) return [];
  // The moving clock at a distance, between the two steps either side of it.
  let k = 0;
  const clockAt = (d: number): number => {
    while (k > 0 && (at[k] ?? 0) > d) k--;
    while (k < at.length - 2 && (at[k + 1] ?? 0) < d) k++;
    const d0 = at[k] ?? 0;
    const d1 = at[k + 1] ?? d0;
    const t0 = clock[k] ?? 0;
    const t1 = clock[k + 1] ?? t0;
    return d1 > d0 ? t0 + ((t1 - t0) * (d - d0)) / (d1 - d0) : t1;
  };
  const n = Math.min(PACE_LINE_MOST, Math.floor(total / PACE_LINE_EVERY_M) + 1);
  const half = Math.min(PACE_WINDOW_MOST_M, Math.max(PACE_WINDOW_LEAST_M, total / 20)) / 2;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const d = (total * i) / (n - 1);
    // Near the start and the finish the stretch keeps its length, moved inside the run.
    const from = Math.max(0, Math.min(d - half, total - 2 * half));
    const to = Math.min(total, from + 2 * half);
    const seconds = clockAt(to) - clockAt(from);
    const metres = to - from;
    // Never faster than anybody has run that far in that time (the stretches left out already are).
    const mps = seconds > 0 ? Math.min(metres / seconds, recordSpeed(seconds)) : 0;
    out.push(Math.round(mps * 100));
  }
  // A stretch with no moving time at all (every second of it standing) takes the speed beside it.
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== 0) continue;
    const before = out.slice(0, i).reverse().find((v) => v > 0);
    const after = out.slice(i + 1).find((v) => v > 0);
    out[i] = before ?? after ?? 0;
  }
  return out;
}

/** The run cut into whole `every` metres and what is left at the end, each with its moving seconds, over its steps
 *  (metres and moving seconds each). */
export function splitsOf(steps: readonly Step[], every: number): RunSplit[] {
  const out: RunSplit[] = [];
  let m = 0;
  let s = 0;
  for (const step of steps) {
    let left = step.m;
    let leftS = step.s;
    while (m + left >= every && left > 0) {
      const share = (every - m) / left;
      out.push({ m: every, s: s + leftS * share });
      left -= every - m;
      leftS -= leftS * share;
      m = 0;
      s = 0;
    }
    m += left;
    s += leftS;
  }
  if (m > 0.5) out.push({ m, s });
  return out;
}

/** Where each whole `every` metres falls along a run's track (RunSums' `track` and `trackStarts`), as
 *  [lat, lng] (ROADMAP 37b-i, Kd: "need to be accurate"): over the same steps as the run's distance and
 *  its splits, never across the gap between two stretches, at the exact metre between the two points
 *  either side of it rather than at the next point the phone kept. */
export function unitMarkPoints(track: readonly (readonly [number, number])[], trackStarts: readonly number[], every: number): [number, number][] {
  const out: [number, number][] = [];
  if (!(every > 0)) return out;
  const begins = new Set(trackStarts);
  let walked = 0;
  for (let i = 1; i < track.length; i++) {
    if (begins.has(i)) continue;
    const a = track[i - 1];
    const b = track[i];
    if (a === undefined || b === undefined) continue;
    const m = geodesicMetres(a[0], a[1], b[0], b[1]);
    while (m > 0 && walked + m >= every * (out.length + 1)) {
      // A step is metres long: along it, a straight share of the degrees is the share of the metres.
      const share = (every * (out.length + 1) - walked) / m;
      out.push([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]);
    }
    walked += m;
  }
  return out;
}

/** Standing is judged over a window of twice STAND_HALF_MS on the smoothed path: the person stands while the
 *  path's two ends lie less than STAND_MOST_M apart and the path goes less than STAND_TRAVEL_M between them,
 *  every point of the window STAND_SURE_M sure or better. A phone standing still drifts a few metres over tens
 *  of seconds; a slow walk keeps moving across the window; laps of a small loop go a long way round (round
 *  one of 37c-iii, H3, and its three re-checks). Measured on 40 s windows: standing still at 5 to 10 m sure,
 *  the smoothed path went 15 to 38 m; laps of 40 to 200 m at 2 to 3 m/s, 46 m or more. Less sure than that,
 *  the two overlap (standing 9 to 50 m, laps from 13 m), so a stop is not looked for and its time counts as
 *  moving: a stop may show as a dip on the pace chart, and a run is never counted as standing. A loop smaller
 *  than the phone can tell apart, walked slowly (40 m round at 1 m/s or slower), reads as standing in part. */
const STAND_HALF_MS = 20_000;
const STAND_MOST_M = 10;
const STAND_TRAVEL_M = 42;
const STAND_SURE_M = 10;
/** The spans of a smoothed piece spent standing, each STILL_MS or longer: the points whose window is still,
 *  grown at each end while the path stays within STILL_M of the span's first or last point. */
function* standingSpans(path: Fix[]): Generator<void, [number, number][]> {
  const n = path.length;
  const still = new Array<boolean>(n).fill(false);
  // How far the smoothed path has gone by each point: a runner going round a small loop comes back to the
  // same place every lap, but goes a long way between (the second re-check).
  const walked: number[] = [0];
  // How many points up to each are less sure than STAND_SURE_M: a window holding any is not judged.
  const unsure: number[] = [(path[0]?.acc ?? 0) > STAND_SURE_M ? 1 : 0];
  for (let k = 1; k < n; k++) {
    if (k % SLICE === 0) yield;
    const p = path[k - 1];
    const q = path[k];
    walked.push((walked[k - 1] ?? 0) + (p !== undefined && q !== undefined ? quickMetres(p, q) : 0));
    unsure.push((unsure[k - 1] ?? 0) + ((q?.acc ?? 0) > STAND_SURE_M ? 1 : 0));
  }
  let a = 0;
  let b = 0;
  for (let k = 0; k < n; k++) {
    if (k % SLICE === SLICE - 1) yield;
    const at = path[k]?.at ?? 0;
    while (a < k && (path[a]?.at ?? 0) < at - STAND_HALF_MS) a++;
    while (b + 1 < n && (path[b + 1]?.at ?? 0) <= at + STAND_HALF_MS) b++;
    const pa = path[a];
    const pb = path[b];
    const sure = (unsure[b] ?? 0) - (a > 0 ? (unsure[a - 1] ?? 0) : 0) === 0;
    if (pa !== undefined && pb !== undefined && sure && pb.at - pa.at >= STAND_HALF_MS) {
      still[k] = quickMetres(pa, pb) < STAND_MOST_M && (walked[b] ?? 0) - (walked[a] ?? 0) < STAND_TRAVEL_M;
    }
  }
  const spans: [number, number][] = [];
  let i = 0;
  while (i < n) {
    if (!still[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < n && still[j + 1]) j++;
    let from = i;
    let to = j;
    const first = path[i];
    const last = path[j];
    while (first !== undefined && from > 0 && quickMetres(path[from - 1] ?? first, first) < STILL_M) from--;
    while (last !== undefined && to < n - 1 && quickMetres(path[to + 1] ?? last, last) < STILL_M) to++;
    const pf = path[from];
    const pt = path[to];
    if (pf !== undefined && pt !== undefined && pt.at - pf.at >= STILL_MS) spans.push([pf.at, pt.at]);
    i = j + 1;
  }
  return spans;
}

/** The standing spans of a run (in time order), read by steps that go forward in time: the spans ended before a
 *  step's start are passed once and never read again, so a run of many stops costs no more than its points (37k:
 *  a request may hold 2,000 still stretches). */
interface Spans {
  list: [number, number][];
  /** The first span that may still end after a step's start. */
  k: number;
}

/** Spans ended before `from` touch no step from `from` on. */
function skipEnded(spans: Spans, from: number): void {
  while (spans.k < spans.list.length && (spans.list[spans.k]?.[1] ?? Infinity) < from) spans.k++;
}

/** Whether `from`..`to` lies wholly inside one standing span. */
function standingThrough(spans: Spans, from: number, to: number): boolean {
  skipEnded(spans, from);
  for (let i = spans.k; i < spans.list.length; i++) {
    const span = spans.list[i];
    if (span === undefined || span[0] > from) return false;
    if (to <= span[1]) return true;
  }
  return false;
}

/** How much of `from`..`to` lies inside the standing spans. */
function standingWithin(spans: Spans, from: number, to: number): number {
  skipEnded(spans, from);
  let total = 0;
  for (let i = spans.k; i < spans.list.length; i++) {
    const span = spans.list[i];
    if (span === undefined || span[0] >= to) break;
    total += Math.max(0, Math.min(span[1], to) - Math.max(span[0], from));
  }
  return total;
}

/** The still stretches (37k) the run's points let stand, each from its first point to its last: the one at its end
 *  left out where the person moved off (Auto-pause dates moving again to the first point that moved), kept where the
 *  run's end or a pause ended it; two points at least, and every one within `travelMetresAt` of the first (40 m, or
 *  four times how sure the point is: up to 120 m), as far as the phone's own rule lets a phone that feels still go
 *  before it is believed to travel. How fast the points got
 *  there is not asked (37r): a GPS just found indoors went 36 m in 5 s on a phone lying still. The phone ends a
 *  stretch where a pram sets off (Auto-pause's `goByTravel`), and a stretch made up over a walk takes its metres with
 *  its time, as a made-up pause does, so it can do no more than one.
 *  Seconds with no point in them are never taken for standing (round one, H2). */
function stillHeld(piece: readonly Fix[], held: readonly [number, number][], from: number, to: number): [number, number][] {
  const kept: [number, number][] = [];
  // The stretches are in order and apart (cleanPauses), as are the piece's points: the first stretch ending after
  // the piece begins, and each stretch's first point, are found by halving.
  let h = firstAfter(held.length, (i) => (held[i]?.[1] ?? Infinity) > from);
  for (; h < held.length; h++) {
    const stretch = held[h];
    if (stretch === undefined || stretch[0] >= to) break;
    const start = Math.max(stretch[0], from);
    const end = Math.min(stretch[1], to);
    if (end <= start) continue;
    const movedOff = stretch[1] < to;
    const i0 = firstAfter(piece.length, (k) => (piece[k]?.at ?? Infinity) >= start);
    const first = piece[i0];
    if (first === undefined) continue;
    let i1 = i0;
    let near = true;
    for (let i = i0 + 1; i < piece.length; i++) {
      const fix = piece[i];
      if (fix === undefined || fix.at > end || (movedOff && fix.at === end)) break;
      if (quickMetres(first, fix) > travelMetresAt(Math.max(first.acc, fix.acc))) {
        near = false;
        break;
      }
      i1 = i;
    }
    const last = piece[i1];
    if (!near || last === undefined || i1 === i0) continue;
    kept.push([first.at, last.at]);
  }
  return kept;
}

/** A piece cut where it stands (37k): the walk to each stand ends at its first point, the walk from it begins at its
 *  last, and the points between are none of the route's. To the distance and the line a stand is a pause, with the
 *  walk on each side kept as at a pause (round one, H1: a stand's drift is never counted, never as a sprint, and a
 *  stretch made up over a walk takes its metres with its time, as a made-up pause does); to the clock it is
 *  standing, so Moving time leaves it out and the clock runs on. */
function heldApart(piece: readonly Fix[], kept: readonly [number, number][]): Fix[][] {
  if (kept.length === 0) return [[...piece]];
  const out: Fix[][] = [];
  let current: Fix[] = [];
  let k = 0;
  for (const fix of piece) {
    const stand = kept[k];
    if (stand !== undefined && fix.at > stand[0]) {
      if (fix.at < stand[1]) continue;
      out.push(current);
      current = [];
      k++;
    }
    current.push(fix);
  }
  out.push(current);
  return out;
}

/** The first of `n` places in order at which `after` holds, found by halving (`n` if none). */
function firstAfter(n: number, after: (i: number) => boolean): number {
  let low = 0;
  let high = n;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (after(mid)) high = mid;
    else low = mid + 1;
  }
  return low;
}

/** Everything a run's summary shows, from its points and pauses. `kg` is the person's weight. `still`: the
 *  stretches the phone felt the person standing with no pause (37k: `felt`), counted as standing. */
export function runSums(points: readonly RunPoint[], pauses: readonly RunPause[], elapsedMs: number, kg: number, felt: readonly RunPause[] = []): RunSums {
  const work = runSumsInSlices(points, pauses, elapsedMs, kg, felt);
  for (;;) {
    const step = work.next();
    if (step.done === true) return step.value;
  }
}

/** Every point between two places the work may stop: at most about 40 ms of a phone's time (37o, A11). */
const SLICE = 8_192;

/** `runSums`, worked out a slice at a time: each `next()` does a part and the last gives the sums. The run's screen
 *  works a long run out so, between the seconds of its clock, so the phone never stops answering for it (37o, A11:
 *  a day's run took the phone 1.4 s in one go); the answer is the same, number for number. The lists handed in are
 *  read as the work goes, so they must not change until it is done. */
export function* runSumsInSlices(points: readonly RunPoint[], pauses: readonly RunPause[], elapsedMs: number, kg: number, felt: readonly RunPause[] = []): Generator<void, RunSums> {
  const elapsed = Math.max(0, Math.min(elapsedMs, RUN_MAX_ELAPSED_MS));
  const cleaned = cleanPauses(pauses, elapsed);
  const held = cleanPauses(felt, elapsed);
  const pausedMs = cleaned.reduce((sum, [from, to]) => sum + (to - from), 0);
  const steps: Step[] = [];
  const track: [number, number][] = [];
  const trackStarts: number[] = [];
  let leftOutM = 0;
  let leftOutMs = 0;
  let stillMs = 0;
  const still: Spans = { list: [], k: 0 };
  // The marks for the best efforts: a pause does not cut a stretch (the clock runs on), a stretch
  // left out does.
  const segments: RunMark[][] = [];
  let segment: RunMark[] = [];
  let walked = 0;
  // Every place the distance was counted to, with its clock, in order: the pace line's places in time.
  const marks: RunMark[] = [];
  for (const { fixes: raw, from, to } of yield* piecesBetweenPauses(points, cleaned, elapsed)) {
    const whole = withoutSpikes(raw);
    yield;
    // Where the phone felt the person stand (37k): a pause to the route, standing to the clock.
    const kept = stillHeld(whole, held, from, to);
    for (const [k, piece] of heldApart(whole, kept).entries()) {
      const stand = kept[k - 1];
      if (stand !== undefined) {
        stillMs += stand[1] - stand[0];
        still.list.push(stand);
      }
      // On the smoothed path: the raw points of a phone standing still wander past STILL_M, and the stop
      // was counted as moving and drawn as a crawl on the pace chart (round one of 37c-iii, H3).
      const smooth = yield* smoothed(piece);
      for (const span of yield* standingSpans(smooth)) {
        stillMs += span[1] - span[0];
        still.list.push(span);
      }
      const flagged = yield* tooFastSteps(piece);
      // The piece is cut where a too-fast stretch is left out; each part is smoothed on its own.
      let part: Fix[] = [];
      const parts: Fix[][] = [];
      for (let i = 0; i < piece.length; i++) {
        const fix = piece[i];
        if (fix === undefined) continue;
        part.push(fix);
        const next = piece[i + 1];
        if (flagged[i] === true && next !== undefined) {
          leftOutM += geodesicMetres(fix.lat, fix.lng, next.lat, next.lng);
          leftOutMs += next.at - fix.at;
          parts.push(part);
          part = [];
        }
      }
      parts.push(part);
      for (const [index, p] of parts.entries()) {
        if (index > 0 && segment.length > 0) {
          segments.push(segment);
          segment = [];
        }
        if (p.length < 2) continue; // a lone point between two left-out steps covers no ground
        // With no step left out the part is the piece, already smoothed for standing (37o, A11: smoothed twice).
        const path = parts.length === 1 ? smooth : yield* smoothed(p);
        let last = path[0];
        if (last === undefined) continue;
        trackStarts.push(track.length);
        track.push([last.lat, last.lng]);
        segment.push({ d: walked, t: last.at });
        marks.push({ d: walked, t: last.at });
        for (let i = 1; i < path.length; i++) {
          if (i % SLICE === 0) yield;
          const fix = path[i];
          if (fix === undefined) continue;
          // Standing, the route holds still: the phone's wander adds no metres and draws no line, and the
          // step out of the stop is measured from where the person stood.
          if (standingThrough(still, last.at, fix.at)) continue;
          const m = geodesicMetres(last.lat, last.lng, fix.lat, fix.lng);
          if (m < MIN_STEP_M && i < path.length - 1) continue;
          steps.push({ m, s: (fix.at - last.at - standingWithin(still, last.at, fix.at)) / 1000 });
          track.push([fix.lat, fix.lng]);
          walked += m;
          segment.push({ d: walked, t: fix.at });
          marks.push({ d: walked, t: fix.at });
          last = fix;
        }
      }
    }
  }
  if (segment.length > 0) segments.push(segment);
  yield;
  const distanceM = steps.reduce((sum, step) => sum + step.m, 0);
  const movingS = Math.max(0, (elapsed - pausedMs - leftOutMs - stillMs) / 1000);
  const splitsKm = splitsOf(steps, 1000);
  const paceLine = paceLineOf(steps);
  yield;
  const kcal = kcalOfRun(splitsKm, movingS, distanceM, steps.reduce((sum, step) => sum + step.s, 0), kg);
  const splitsMi = splitsOf(steps, 1609.344);
  yield;
  const k1 = fastestStretch(segments, RECORD_DISTANCES_M.k1);
  const mile = fastestStretch(segments, RECORD_DISTANCES_M.mile);
  yield;
  const k5 = fastestStretch(segments, RECORD_DISTANCES_M.k5);
  const k10 = fastestStretch(segments, RECORD_DISTANCES_M.k10);
  yield;
  const paceSpans = placeSpansOf(marks, paceLine.length);
  return {
    distanceM: Math.round(distanceM),
    elapsedS: Math.round(elapsed / 1000),
    movingS: Math.round(movingS),
    stillS: Math.round(stillMs / 1000),
    leftOutM: Math.round(leftOutM),
    leftOutS: Math.round(leftOutMs / 1000),
    kcal: Math.round(kcal),
    splitsKm: splitsKm.map((x) => ({ m: Math.round(x.m), s: Math.round(x.s) })),
    splitsMi: splitsMi.map((x) => ({ m: Math.round(x.m), s: Math.round(x.s) })),
    track,
    trackStarts,
    bests: { k1, mile, k5, k10 },
    paceLine,
    paceSpans,
  };
}

/** The clock at a distance along the run, between the two marks either side of it. Where a pause
 *  holds the distance still, the first mark at it is taken: the clock stops where the running did.
 *  `from` is the mark to start looking at: distances asked in order never look behind it again. */
function clockAtDistance(marks: readonly RunMark[], d: number, from: { k: number }): number {
  const first = marks[0];
  if (first === undefined) return 0;
  if (d <= first.d) return first.t;
  for (let k = Math.max(1, from.k); k < marks.length; k++) {
    from.k = k;
    const b = marks[k];
    const a = marks[k - 1];
    if (a === undefined || b === undefined || b.d < d) continue;
    return b.d > a.d ? a.t + ((b.t - a.t) * (d - a.d)) / (b.d - a.d) : a.t;
  }
  return marks[marks.length - 1]?.t ?? 0;
}

/** `n` evenly spaced places from the start to the finish (as `paceLineOf` places them), each as the
 *  stretch of the clock from halfway back to the place before to halfway on to the next. */
export function placeSpansOf(marks: readonly RunMark[], n: number): [number, number][] {
  const total = marks[marks.length - 1]?.d ?? 0;
  if (n < 2 || total <= 0) return [];
  const half = total / (n - 1) / 2;
  const out: [number, number][] = [];
  // Every span's start and end go forward along the run, so the marks are walked once.
  const starts = { k: 1 };
  const ends = { k: 1 };
  for (let i = 0; i < n; i++) {
    const d = (total * i) / (n - 1);
    out.push([Math.round(clockAtDistance(marks, Math.max(0, d - half), starts)), Math.round(clockAtDistance(marks, Math.min(total, d + half), ends))]);
  }
  return out;
}

/** A path as Google's encoded polyline, at five decimal places (about a metre). */
export function encodePolyline(path: readonly (readonly [number, number])[]): string {
  let out = "";
  let prevLat = 0;
  let prevLng = 0;
  const put = (value: number): void => {
    let v = value < 0 ? ~(value << 1) : value << 1;
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const [lat, lng] of path) {
    const la = Math.round(lat * 1e5);
    const ln = Math.round(lng * 1e5);
    put(la - prevLat);
    put(ln - prevLng);
    prevLat = la;
    prevLng = ln;
  }
  return out;
}

/** The other way: an encoded polyline back to its points. */
export function decodePolyline(text: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const take = (): number | null => {
    let shift = 0;
    let result = 0;
    for (;;) {
      if (i >= text.length) return null;
      const b = text.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
      if (b < 0x20) break;
    }
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  for (;;) {
    const dLat = take();
    const dLng = take();
    if (dLat === null || dLng === null) break;
    lat += dLat;
    lng += dLng;
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}
