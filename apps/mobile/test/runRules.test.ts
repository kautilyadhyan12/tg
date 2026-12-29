// A run's words and Auto-pause (ROADMAP Stage 5 item 37a). Auto-pause is a rule that thresholds, so
// every kind of moment is in the table below: a light, a stumble, a slow walk, a shuffle, a start
// again, one stride, a wandering signal, and Android's speed of 0 when it does not know one (Kd's
// walk of 2026-11-05 paused again and again on it). His walk itself, as the phone recorded it, is
// the last case.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runSums, type RunPause, type RunPoint } from "@app/shared";
import { AUTO_START, goMetres, nextAutoPause, type AutoPauseChange, type Fix } from "../src/screens/running/autoPause";
import { realRuns } from "./realRuns";
import { fitPath, heading, unitMarks } from "../src/screens/running/routeShape";
import { bestSplitOf, clock, distance, leftOutLine, pace, runName, runPicture, runWhen, splitLabel } from "../src/screens/running/runWords";

describe("a run's words", () => {
  it("are the clock, the distance and the pace in the person's own units", () => {
    expect([clock(0), clock(59), clock(767), clock(3725)]).toEqual(["0:00", "0:59", "12:47", "1:02:05"]);
    expect([distance(5120, "metric"), distance(5129, "metric"), distance(5120, "imperial")]).toEqual(["5.12", "5.12", "3.18"]);
    expect([pace(1720, 5120, "metric"), pace(1720, 5120, "imperial"), pace(0, 0, "metric"), pace(5000, 10, "metric")]).toEqual(["5:36", "9:01", "--:--", "--:--"]);
    expect([splitLabel(2, 1000, "metric"), splitLabel(5, 120, "metric"), splitLabel(0, 1609, "imperial")]).toEqual(["3", "0.12", "1"]);
    expect(leftOutLine(1840, "metric")).toBe("1.84 km isn't counted: it was faster than anyone has ever run.");
  });

  it("the best split is the fastest whole kilometre or mile, never a sprint over the last few metres (the second running hunt, E4)", () => {
    // 5.08 km: five kilometres, the third the fastest, and 80 m sprinted at the end.
    const km = [{ m: 1000, s: 330 }, { m: 1000, s: 320 }, { m: 1000, s: 300 }, { m: 1000, s: 310 }, { m: 1000, s: 315 }, { m: 80, s: 15 }];
    expect(bestSplitOf(km, "metric")).toBe(2);
    const mi = [{ m: 1609, s: 540 }, { m: 1609, s: 520 }, { m: 300, s: 60 }];
    expect(bestSplitOf(mi, "imperial")).toBe(1);
    // Under one whole kilometre: no best.
    expect(bestSplitOf([{ m: 640, s: 200 }], "metric")).toBe(-1);
    expect(bestSplitOf([], "metric")).toBe(-1);
  });

  it("name a run by the hour it began", () => {
    const at = (h: number) => new Date(2026, 10, 4, h, 12);
    expect([4, 5, 11, 12, 16, 17, 20, 21].map((h) => runName(at(h)))).toEqual([
      "Night Run", "Morning Run", "Morning Run", "Afternoon Run", "Afternoon Run", "Evening Run", "Evening Run", "Night Run",
    ]);
    // The worst thing (Kd, 2026-12-29: "this pic should only be shown when night evening ... not morning"): every hour of the day.
    const dark = Array.from({ length: 24 }, (_, h) => h).filter((h) => runPicture(at(h)) === "greeknight");
    expect(dark).toEqual([0, 1, 2, 3, 4, 17, 18, 19, 20, 21, 22, 23]);
    for (let h = 0; h < 24; h++) expect([h, runPicture(at(h))]).toEqual([h, /Evening|Night/.test(runName(at(h))) ? "greeknight" : "greekrun"]);
    expect([runPicture(new Date(2026, 10, 4, 4, 59, 59)), runPicture(new Date(2026, 10, 4, 16, 59, 59))]).toEqual(["greeknight", "greekrun"]);
    // Round one, H1: opened in another time zone the phone reads another hour; a run still named by its own hour keeps that hour's painting.
    expect([
      runPicture(at(20), "Morning Run"), runPicture(at(20), "Afternoon Run"), runPicture(at(7), "Evening Run"), runPicture(at(7), "Night Run"),
      runPicture(at(20), "Canal loop"), runPicture(at(7), "Canal loop"), runPicture(at(20), "My evening run"),
    ]).toEqual(["greekrun", "greekrun", "greeknight", "greeknight", "greeknight", "greekrun", "greeknight"]);
    expect(runWhen(at(7))).toBe("Wed 4 Nov · 7:12 am");
    expect(runWhen(at(0))).toBe("Wed 4 Nov · 12:12 am");
  });
});

/** What the phone says of its speed: the true one, Android's 0 when it does not know, or nothing. */
type PhoneSpeed = "true" | "zero" | "none";

/** One point a second from `fromS`, going north at each of `speeds` metres a second. */
function points(fromS: number, speeds: readonly number[], phone: PhoneSpeed = "true", accuracyM = 5): Fix[] {
  let lat = 26.1445;
  return speeds.map((v, i) => {
    lat += v / 111_132;
    return { at: (fromS + i) * 1000, lat, lng: 91.7362, accuracyM, speed: phone === "true" ? v : phone === "zero" ? 0 : null };
  });
}

function changes(fixes: readonly Fix[], startPaused = false): AutoPauseChange[] {
  let state = { ...AUTO_START, paused: startPaused };
  const out: AutoPauseChange[] = [];
  for (const fix of fixes) {
    const next = nextAutoPause(state, fix);
    state = next.state;
    if (next.change !== null) out.push(next.change);
  }
  return out;
}

const at = (speed: number, n: number) => Array.from({ length: n }, () => speed);

describe("Auto-pause", () => {
  it.each<[string, Fix[], AutoPauseChange[]]>([
    ["stopping at a light pauses from the moment of stopping", points(0, [...at(3, 10), ...at(0, 12)]), [{ kind: "pause", at: 9000 }]],
    ["a stumble of three seconds does not pause", points(0, [...at(3, 10), ...at(0, 3), ...at(3, 10)]), []],
    ["a slow walk at 1 m a second never pauses", points(0, [...at(3, 10), ...at(1, 60)]), []],
    ["walking while Android says 0 for its speed never pauses", points(0, at(1.2, 120), "zero"), []],
    ["running while Android says 0 never pauses", points(0, at(3, 120), "zero"), []],
    ["a shuffle at 0.2 m a second is standing: it pauses", points(0, [...at(3, 10), ...at(0.2, 20)]), [{ kind: "pause", at: 9000 }]],
    // Moving again: three points 10 m or more from the stop; the clock starts from the last step within 3 m of it.
    ["running on starts the clock from the last step near the stop", points(0, [...at(3, 10), ...at(0, 10), ...at(2.8, 8)]), [{ kind: "pause", at: 9000 }, { kind: "resume", at: 20_000 }]],
    ["running on, Android saying 0, starts it all the same", points(0, [...at(3, 10), ...at(0, 10), ...at(2.8, 8)], "zero"), [{ kind: "pause", at: 9000 }, { kind: "resume", at: 20_000 }]],
    ["one stride and a stop stays paused", points(0, [...at(3, 10), ...at(0, 10), 3, ...at(0, 10)], "zero"), [{ kind: "pause", at: 9000 }]],
    // The first rule started the clock 5 m from the stop: this walk's first 4 m were never counted.
    ["a slow walk of 0.7 m a second away from a stop starts the clock, from its last step within 3 m", points(0, [...at(3, 10), ...at(0, 10), ...at(0.7, 30)]), [{ kind: "pause", at: 9000 }, { kind: "resume", at: 23_000 }]],
  ])("%s", (_, fixes, expected) => {
    expect(changes(fixes)).toEqual(expected);
  });

  // Testers on Google Play, 2026-11-17: "even after finishing a run the voice keep saying run resumed auto
  // pause". A phone lying still wanders a few metres and its speed reading jumps about.
  const stopped = points(0, [...at(3, 10), ...at(0, 12)]);
  const stopAt = stopped[stopped.length - 1];
  /** Points from `fromS`, each `off(i)` metres north and east of where the person stopped. */
  const around = (fromS: number, n: number, off: (i: number) => [number, number], accuracyM = 5, speed: (i: number) => number | null = () => 0): Fix[] =>
    Array.from({ length: n }, (_, i) => {
      const [north, east] = off(i);
      return { at: (fromS + i) * 1000, lat: (stopAt?.lat ?? 0) + north / 111_132, lng: (stopAt?.lng ?? 0) + east / 99_950, accuracyM, speed: speed(i) };
    });

  it("a phone lying still, wandering 6 m and its speed jumping to 1.5 m a second, never starts the clock", () => {
    // Six speed readings over 1 m/s in a row among them: the phone's speed alone never starts it (round one).
    const speed = (i: number) => (i >= 100 && i < 106 ? 1.4 : ([0, 0.4, 1.5, 0.2, 1.1][i % 5] ?? 0));
    const wander = around(22, 300, (i) => [6 * Math.sin(i * 0.9), 6 * Math.cos(i * 1.3)], 5, speed);
    expect(changes([...stopped, ...wander])).toEqual([{ kind: "pause", at: 9000 }]);
  });

  it("three single 15 m jumps of the signal, each followed by points 5 m off, never start the clock: far means in a row", () => {
    const off = (n: number) => Array.from({ length: n }, (): [number, number] => [5, 0]);
    const offsets: [number, number][] = [...off(5), [15, 0], ...off(5), [15, 0], ...off(5), [15, 0], ...off(5)];
    expect(changes([...stopped, ...around(22, offsets.length, (i) => offsets[i] ?? [0, 0])])).toEqual([{ kind: "pause", at: 9000 }]);
  });

  it("a phone drifting 5 m off for three minutes, then a walk away: the clock starts no more than 30 s before the first far point (round one, H1)", () => {
    // One jump 15 m off early in the drift starts a far run that the next point ends: it never holds the limit back.
    const drift = around(22, 180, (i) => (i === 10 ? [15, 0] : [5, 0]));
    // From 202 s at 1.2 m a second: the first point past 10 m is at 206 s.
    const walk = around(202, 20, (i) => [5 + 1.2 * (i + 1), 0]);
    expect(changes([...stopped, ...drift, ...walk])).toEqual([{ kind: "pause", at: 9000 }, { kind: "resume", at: 176_000 }]);
  });

  it("the signal thrown 30 m off for two points and back never starts the clock", () => {
    const jump = [...around(22, 10, () => [0, 0]), ...around(32, 2, () => [30, 0]), ...around(34, 20, () => [0, 0])];
    expect(changes([...stopped, ...jump])).toEqual([{ kind: "pause", at: 9000 }]);
  });

  it("a point must lie twice as far from the stop as the phone is unsure of it, 10 m at least and 20 m at most", () => {
    const go = (accuracyM: number | null) => goMetres({ at: 0, lat: 0, lng: 0, accuracyM, speed: null });
    expect([go(null), go(3), go(5), go(9), go(15), go(20)]).toEqual([10, 10, 10, 18, 20, 20]);
    const unsure = around(22, 10, () => [19, 0], 15);
    expect(changes([...stopped, ...unsure])).toEqual([{ kind: "pause", at: 9000 }]);
    const sure = around(32, 3, () => [19, 0], 5);
    expect(changes([...stopped, ...unsure, ...sure])).toEqual([{ kind: "pause", at: 9000 }, { kind: "resume", at: 21_000 }]);
  });

  it("a phone sure to 9 m, drifting slowly up to 12 m off for five minutes, never starts the clock (round one's re-check, H2)", () => {
    const drift = around(22, 300, (i) => [12 * Math.sin(i * 0.03), 4 * Math.cos(i * 0.05)], 9);
    expect(changes([...stopped, ...drift])).toEqual([{ kind: "pause", at: 9000 }]);
  });

  it("a signal wandering under trees, as fast as a walk, never starts the clock or stops it", () => {
    // Each point lands up to 25 m from the last, the phone sure only to 30 m.
    const wander: Fix[] = Array.from({ length: 30 }, (_, i) => ({ at: i * 1000, lat: 26.1445 + (i % 2 === 0 ? 0.0002 : -0.0002), lng: 91.7362, accuracyM: 30, speed: null }));
    expect(changes(wander, true)).toEqual([]);
    expect(changes(wander, false)).toEqual([]);
  });

  it("Kd's walk inside his house: the six still minutes stay paused, and Auto-paused is said once", () => {
    const walk = JSON.parse(readFileSync(new URL("./fixtures/indoor-walk.json", import.meta.url), "utf8")) as { points: [number, number, number, number][] };
    // The phone kept no speed: Android's 0, as it reported it on the walk.
    const seen = changes(walk.points.map(([t, lat, lng, acc]) => ({ at: t, lat, lng, accuracyM: acc, speed: 0 })));
    const last = seen[seen.length - 1];
    expect(last?.kind).toBe("pause");
    expect(last?.at ?? Infinity).toBeLessThan(4 * 60_000); // from before the still minutes began
    expect(seen[0]?.at ?? Infinity).toBeGreaterThan(8000); // never in the first eight seconds
    // The first rule said Auto-paused, Run resumed, Auto-paused, Run resumed, Auto-paused in two minutes,
    // in a house whose whole walk lay in a 10 x 12 m box (the shared maths counts it as standing too).
    expect(seen).toHaveLength(1);
  });

  it("a real run's two minutes standing at its start: Auto-paused once, Run resumed only when the runner sets off", () => {
    const run = (realRuns().get("iphone") ?? []).map(([at, lat, lng]): Fix => ({ at, lat, lng, accuracyM: null, speed: null }));
    // The GPX's own points leave the spot from 122 s, at a run: until then, nothing but Auto-paused.
    expect(changes(run.filter((f) => f.at < 122_000)).map((c) => c?.kind)).toEqual(["pause"]);
    expect(changes(run).slice(0, 2).map((c) => c?.kind)).toEqual(["pause", "resume"]);
  });

  it("a real 51-minute hike with its stops keeps 95% of its metres with Auto-pause on (the first rule kept 93.6%)", () => {
    const hike = (JSON.parse(readFileSync(new URL("./fixtures/real-hike.json", import.meta.url), "utf8")) as { points: [number, number, number][] }).points;
    const points = hike.map(([t, lat, lng]): RunPoint => [t, lat, lng, null]);
    let state = AUTO_START;
    const pauses: [number, number][] = [];
    let from: number | null = null;
    for (const [at, lat, lng] of hike) {
      const next = nextAutoPause(state, { at, lat, lng, accuracyM: null, speed: null });
      state = next.state;
      if (next.change?.kind === "pause") from = next.change.at;
      if (next.change?.kind === "resume" && from !== null) {
        pauses.push([from, next.change.at]);
        from = null;
      }
    }
    const end = points[points.length - 1]?.[0] ?? 0;
    const closed: RunPause[] = from === null ? pauses : [...pauses, [from, end]];
    const on = runSums(points, closed, end, 70).distanceM;
    const off = runSums(points, [], end, 70).distanceM;
    expect(off).toBeGreaterThan(2600);
    expect(on / off).toBeGreaterThanOrEqual(0.95);
  });
});

describe("a route laid flat", () => {
  const box = 300;

  it("a route longer than one call is handed at once still fits its box (the second running hunt, F6)", () => {
    // 200,000 places: past what Node hands one Math.min at once (about 125,000); a phone's limit may be lower.
    const long: [number, number][] = Array.from({ length: 200_000 }, (_, i) => [26 + (i % 1000) / 1e5, 91 + Math.floor(i / 1000) / 1e5]);
    const laid = fitPath(long, box, box, 10);
    expect(laid).toHaveLength(200_000);
    for (const point of [laid[0], laid.at(-1)]) {
      const [x, y] = point ?? [Number.NaN, Number.NaN];
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(box);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(box);
    }
  });
  const spanOf = (pts: [number, number][]) => Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));

  it("is true to its size: a 10 m wander is drawn small, a 2 km line fills the box", () => {
    const ten: [number, number][] = [[0, 0], [0, 10 / 111_320]];
    const two: [number, number][] = [[0, 0], [0, 2000 / 111_320]];
    expect(spanOf(fitPath(ten, box, box, 10))).toBeLessThan(20);
    expect(spanOf(fitPath(two, box, box, 10))).toBeCloseTo(280, 0);
  });

  it("puts a stone at each whole kilometre, never counting the gap across a pause", () => {
    // A degree of latitude at the equator is 110,574 m on the WGS84 ellipsoid.
    const north = (m: number): [number, number] => [m / 110_574, 0];
    // 1.5 km, a pause during which the person moved 3 km, then 0.6 km more: the second kilometre
    // ends 500 m into the stretch after the pause, where no point was kept.
    const track = [north(0), north(500), north(1000), north(1500), north(4500), north(5100)];
    const marks = unitMarks(track, [0, 4], "metric");
    expect(marks).toHaveLength(2);
    expect((marks[0]?.[0] ?? 0) * 110_574).toBeCloseTo(1000, 1);
    expect((marks[1]?.[0] ?? 0) * 110_574).toBeCloseTo(5000, 1);
  });
});

describe("the beam at the front of a run going on", () => {
  it("points the way the person is heading, and nowhere until they have moved", () => {
    // Screen points: x to the right (east), y down (south).
    expect(heading([[0, 0], [10, 0]], [0])).toBeCloseTo(0, 6); // east
    expect(heading([[0, 10], [0, 0]], [0])).toBeCloseTo(-Math.PI / 2, 6); // north, up the screen
    expect(heading([[0, 0], [2, 0]], [0])).toBeNull(); // two pixels: no way yet
    // After a pause the beam reads the new stretch alone, never the line across the gap.
    expect(heading([[0, 0], [50, 0], [50, 30], [50, 20]], [0, 2])).toBeCloseTo(-Math.PI / 2, 6);
  });
});
