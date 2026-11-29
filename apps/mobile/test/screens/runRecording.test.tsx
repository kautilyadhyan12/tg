import { randomUUID } from "node:crypto";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Location from "expo-location";
import { AppState } from "react-native";
import { c25kParts } from "@app/shared";
import { App } from "../../src/App";
import * as monitor from "../../src/heart/monitor";
import {
  forgetRun,
  loadRun,
  movingMsOf,
  pauseRun,
  phoneRunFiles,
  resetRecorder,
  resumeRun,
  runNow,
  runStepsOf,
  runTimeZone,
  startRun,
  takeLocations,
  takeSteps,
  type LiveRun,
  type RunFiles,
} from "../../src/screens/running/recorder";
import { guideOf } from "../../src/screens/running/runGuide";
import { closedPauses, indoorSumsAt, saveRequestOf, sentOf, sumsAt } from "../../src/screens/running/runLive";
import { phoneTimeZone } from "../../src/session/phoneTimeZone";
import type { Ask, AskInit } from "../../src/session/calls";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens } from "../kit";

// Recording a run (ROADMAP Stage 5 item 37t, the second running hunt of 2026-11-29: `reviews/run-feel-1-clock-brief.md`
// and `reviews/run-feel-2-kept-run-brief.md`), through the app's real recorder. The worst thing: somebody's run gone when
// they open the app, after the phone died while the run's files were being written.

interface Motion {
  send: (at: number, sd: number, n?: number) => void;
  stepTo: (at: number, total: number) => void;
  steps: { answer: string };
  reset: () => void;
}
const motion = jest.requireMock<{ motion: Motion }>("../../src/screens/running/runMotionNative").motion;
const location = jest.requireMock<{ state: Record<string, unknown> }>("expo-location").state;

/** The run's files kept in memory, so a test can cut one short as a phone that died in its write leaves it; `full`
 *  makes every write fail (a full phone), and `slow` holds every read until it is let go. */
function memFiles(): { store: Map<string, string>; files: RunFiles; full: { on: boolean }; slow: { held: Promise<void> | null } } {
  const store = new Map<string, string>();
  const full = { on: false };
  const slow: { held: Promise<void> | null } = { held: null };
  return {
    store,
    full,
    slow,
    files: {
      read: async (name) => {
        if (slow.held !== null) await slow.held;
        return store.get(name) ?? null;
      },
      write: (name, text) => {
        if (full.on) return Promise.reject(new Error("no space left on the phone"));
        store.set(name, text);
        return Promise.resolve();
      },
      remove: (name) => {
        store.delete(name);
      },
    },
  };
}

/** A kept file with one field taken out, in both copies of the run's small file (a file kept by an older copy). */
function without(store: Map<string, string>, field: string): void {
  for (const name of ["run-now.json", "run-now.next.json"]) {
    const kept = JSON.parse(store.get(name) ?? "{}") as Record<string, unknown>;
    store.set(name, JSON.stringify(Object.fromEntries(Object.entries(kept).filter(([key]) => key !== field))));
  }
}

/** The heart readings the monitor hands the run at its next look. */
let heartWaiting: monitor.Reading[] = [];

beforeEach(async () => {
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: () => undefined }));
  jest.spyOn(monitor, "takeHeartReadings").mockImplementation(() => heartWaiting.splice(0));
  Object.assign(location, { services: true, granted: true, canAskAgain: true, accuracy: "fine", asked: 0, started: [], running: false, acceptsTurnOn: true });
  heartWaiting = [];
  motion.reset();
  resetRecorder();
  await Promise.resolve();
});

afterEach(() => {
  resetRecorder();
  jest.restoreAllMocks();
});

const LAT = 26.1445;
const LNG = 91.7362;
const north = (m: number): number => LAT + m / 111_132;
const STILL_SD = 0.05;
const MOVING_SD = 4.5;

interface Second {
  /** Metres north of Go. */
  m: number;
  acc: number;
  /** The motion sensor's reading for the second; null for none (no sensor, or a feel never known). */
  sd: number | null;
  bpm?: number;
}

/** One point a second from `fromS`, each handed over alone 300 ms after the phone took it; its time on the GPS's clock
 *  `gpsAheadMs` ahead of the phone's; the motion second and a heart reading on the phone's clock. */
async function outdoors(run: LiveRun, fromS: number, seconds: readonly Second[], gpsAheadMs = 0): Promise<void> {
  for (const [i, sec] of seconds.entries()) {
    const phoneAt = run.startedAt + (fromS + i) * 1000;
    if (sec.sd !== null) motion.send(phoneAt, sec.sd);
    if (sec.bpm !== undefined) heartWaiting.push({ at: phoneAt, bpm: sec.bpm });
    const locations = [{ timestamp: phoneAt + gpsAheadMs, coords: { latitude: north(sec.m), longitude: LNG, accuracy: sec.acc, speed: null } }];
    await takeLocations({ locations }, phoneAt + 300);
  }
}

const going = (): LiveRun => {
  const run = runNow();
  if (run === null) throw new Error("no run going");
  return run;
};

/** Seconds the run held paused by `at` (ms into it). */
const pausedS = (run: LiveRun, at: number): number => closedPauses(run, at).reduce((t, [a, b]) => t + (b - a), 0) / 1000;

describe("the worst thing: a run gone when the app opens, after the phone died while its files were written", () => {
  /** A 15-minute outdoor run kept by the recorder, its points, heart rate and motion two files each. */
  async function fifteenMinutes(): Promise<{ store: Map<string, string>; files: RunFiles; before: LiveRun }> {
    const { store, files } = memFiles();
    resetRecorder(files);
    const run = await startRun(RAVI.id, randomUUID(), false, Date.now());
    await outdoors(run, 1, Array.from({ length: 900 }, (_, i) => ({ m: (i + 1) * 3, acc: 5, sd: MOVING_SD, bpm: 140 + (i % 20) })));
    await pauseRun(run.startedAt + 900_500);
    return { store, files, before: going() };
  }

  /** How many whole entries of a file's list lie in its first `length` characters. */
  function wholeIn(text: string, length: number): number {
    const list = JSON.parse(text) as unknown[];
    let k = 0;
    while (k < list.length && JSON.stringify(list.slice(0, k + 1)).length - 1 <= length) k++;
    return k;
  }

  it("every one of the run's files cut short, at every tenth of its length and at nothing: the run reads back, every other file whole and the cut one up to its last whole entry", async () => {
    const { store, files, before } = await fifteenMinutes();
    const names = [...store.keys()].filter((n) => n.startsWith("run-now")).sort();
    expect(names).toEqual([
      "run-now-0.json",
      "run-now-1.json",
      "run-now-heart-0.json",
      "run-now-heart-1.json",
      "run-now-motion-0.json",
      "run-now-motion-1.json",
      "run-now.json",
      "run-now.next.json",
    ]);
    expect(before.points).toHaveLength(900);
    expect(before.heart).toHaveLength(900);
    expect(before.motion).toHaveLength(900);
    const whole = new Map(store);
    const lists = { "run-now-": before.points, "run-now-heart-": before.heart, "run-now-motion-": before.motion } as const;
    for (const name of names) {
      const text = whole.get(name) ?? "";
      for (const tenth of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
        const length = Math.floor((text.length * tenth) / 10);
        store.clear();
        for (const [n, t] of whole) store.set(n, t);
        store.set(name, text.slice(0, length));
        resetRecorder(files);
        const back = await loadRun(before.startedAt + 901_000);
        const where = `${name} cut at ${String(tenth * 10)} %`;
        if (back === null) throw new Error(`no run: ${where}`);
        expect([where, back.runId, back.phase]).toEqual([where, before.runId, "paused"]);
        for (const [prefix, list] of Object.entries(lists)) {
          const got = prefix === "run-now-" ? back.points : prefix === "run-now-heart-" ? back.heart : back.motion;
          const file = new RegExp(`^${prefix}(\\d)\\.json$`).exec(name);
          if (file === null) {
            // A file of another list, or the small file (its copy reads): this list is whole.
            expect([where, prefix, got.length]).toEqual([where, prefix, list.length]);
            expect(got).toEqual(list);
            continue;
          }
          const part = Number(file[1]);
          const kept = wholeIn(text, length);
          // The entries before the cut file and after it are all there, in order; of the cut file, every whole entry
          // but at most the last.
          const from = part * 600;
          const partLength = Math.min(600, list.length - from);
          expect(got.slice(0, from)).toEqual(list.slice(0, from));
          const read = got.length - (list.length - from - partLength) - from;
          expect([where, read >= Math.max(0, kept - 1) && read <= kept]).toEqual([where, true]);
          expect(got.slice(from, from + read)).toEqual(list.slice(from, from + read));
          expect(got.slice(from + read)).toEqual(list.slice(from + partLength));
        }
      }
    }
  });

  it("the files read back from a cut one are whole again at the next write, and read back the same", async () => {
    const { store, files, before } = await fifteenMinutes();
    const first = store.get("run-now-0.json") ?? "";
    store.set("run-now-0.json", first.slice(0, Math.floor(first.length / 2)));
    resetRecorder(files);
    const back = await loadRun(before.startedAt + 901_000);
    expect(back?.points.length).toBeGreaterThan(590);
    await resumeRun(before.startedAt + 902_000);
    for (const [name, text] of store) if (name.startsWith("run-now")) expect(() => JSON.parse(text) as unknown).not.toThrow();
    const now = going();
    resetRecorder(files);
    const again = await loadRun(before.startedAt + 903_000);
    expect(again?.points).toEqual(now.points);
    expect(again?.heart).toEqual(now.heart);
    expect(again?.motion).toEqual(now.motion);
  });

  it("the small file and its copy both unreadable: no run, and the next batch of points stops the location going for nobody", async () => {
    const stop = jest.spyOn(Location, "stopLocationUpdatesAsync");
    const { store, files, before } = await fifteenMinutes();
    store.set("run-now.json", "");
    store.set("run-now.next.json", '{"runId":');
    resetRecorder(files);
    // Android restarted its location service with the app.
    location.running = true;
    await takeLocations({ locations: [{ timestamp: before.startedAt + 960_000, coords: { latitude: LAT, longitude: LNG, accuracy: 5, speed: null } }] }, before.startedAt + 960_300);
    expect(runNow()).toBeNull();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(location.running).toBe(false);
  });

  it("a batch that finds no run while the person presses Start never stops the new run's location", async () => {
    const stop = jest.spyOn(Location, "stopLocationUpdatesAsync");
    const { files, slow } = memFiles();
    resetRecorder(files);
    // Android hands a batch to an app with no run kept, and the files are slow to read.
    let letGo: () => void = () => undefined;
    slow.held = new Promise((resolve) => {
      letGo = resolve;
    });
    const at = Date.now();
    const batch = takeLocations({ locations: [{ timestamp: at, coords: { latitude: LAT, longitude: LNG, accuracy: 5, speed: null } }] }, at + 300);
    // Meanwhile the person presses Start.
    slow.held = null;
    const run = await startRun(RAVI.id, randomUUID(), true, at + 100);
    letGo();
    await batch;
    expect(runNow()?.runId).toBe(run.runId);
    expect(stop).not.toHaveBeenCalled();
    expect(location.running).toBe(true);
  });

  it("a late batch of a discarded run, after the next Start: the new run's location goes on", async () => {
    const stop = jest.spyOn(Location, "stopLocationUpdatesAsync");
    const { files } = memFiles();
    resetRecorder(files);
    const at = Date.now();
    await startRun(RAVI.id, randomUUID(), true, at);
    await forgetRun();
    expect(stop).toHaveBeenCalledTimes(1);
    const next = await startRun(RAVI.id, randomUUID(), true, at + 5000);
    await takeLocations({ locations: [{ timestamp: at + 2000, coords: { latitude: LAT, longitude: LNG, accuracy: 5, speed: null } }] }, at + 5300);
    expect(runNow()?.runId).toBe(next.runId);
    expect(runNow()?.points).toEqual([]);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(location.running).toBe(true);
  });

  it("a write that fails while the run is read back (a full phone): the run is still there, and its location goes on (round one, L1)", async () => {
    const stop = jest.spyOn(Location, "stopLocationUpdatesAsync");
    const { files, full } = memFiles();
    resetRecorder(files);
    // Couch to 5K: its warm-up walk ends at 5:00, so the app opened at 6:40 moves the plan on and writes the run.
    const run = await startRun(RAVI.id, randomUUID(), true, Date.now(), guideOf({ kind: "walk_run", week: 1, run: 1, parts: c25kParts(0) }, "Run 1 · 28½ min"));
    resetRecorder(files);
    full.on = true;
    location.running = true;
    // The run's own write after the point fails too on a full phone, as it always has.
    await takeLocations({ locations: [{ timestamp: run.startedAt + 400_000, coords: { latitude: LAT, longitude: LNG, accuracy: 5, speed: null } }] }, run.startedAt + 400_300).catch(() => undefined);
    expect(runNow()?.runId).toBe(run.runId);
    expect(runNow()?.guide?.at.index).toBe(2);
    expect(stop).not.toHaveBeenCalled();
    expect(location.running).toBe(true);
  });

  it("closed again before the next write after a short read: nothing more is lost, and the files are tidied at that write (round one, L2)", async () => {
    const { store, files, before } = await fifteenMinutes();
    // The first points file cut to 40 %: what is left of it and the second file's 300 are kept in memory as one file.
    const first = store.get("run-now-0.json") ?? "";
    store.set("run-now-0.json", first.slice(0, Math.floor(first.length * 0.4)));
    resetRecorder(files);
    const once = await loadRun(before.startedAt + 901_000);
    const points = once?.points ?? [];
    expect(points.length).toBeGreaterThan(500);
    expect(points.length).toBeLessThanOrEqual(600);
    expect(points.slice(-300)).toEqual(before.points.slice(600));
    // The phone closes the app again before anything was written: the second file is still read.
    expect(store.has("run-now-1.json")).toBe(true);
    resetRecorder(files);
    const twice = await loadRun(before.startedAt + 902_000);
    expect(twice?.points).toEqual(points);
    // Resume writes the points again from the first file: one file holds them, and the second goes.
    await resumeRun(before.startedAt + 903_000);
    expect(store.has("run-now-1.json")).toBe(false);
    resetRecorder(files);
    expect((await loadRun(before.startedAt + 904_000))?.points).toEqual(points);
  });

  it("a short read, then Discard before any write: every file of the run goes", async () => {
    const { store, files, before } = await fifteenMinutes();
    const first = store.get("run-now-0.json") ?? "";
    store.set("run-now-0.json", first.slice(0, Math.floor(first.length / 2)));
    const heart = store.get("run-now-heart-0.json") ?? "";
    store.set("run-now-heart-0.json", heart.slice(0, 10));
    resetRecorder(files);
    await loadRun(before.startedAt + 901_000);
    await forgetRun();
    expect([...store.keys()].filter((n) => n.startsWith("run-now"))).toEqual([]);
  });
});

describe("an indoor run's step files cut short (the worst thing, indoors)", () => {
  it("each step file cut at every tenth of its length and at nothing: the run reads back, with every count before the cut", async () => {
    const { store, files } = memFiles();
    resetRecorder(files);
    const start = Date.now();
    let raw = 20_000;
    motion.stepTo(start, raw);
    await startRun(RAVI.id, randomUUID(), false, start, null, { basis: { heightCm: 170, factor: 1 }, stepsOff: false });
    for (let i = 1; i <= 900; i++) {
      raw += 2;
      motion.stepTo(start + i * 1000, raw);
      await takeSteps(start + i * 1000 + 100);
    }
    await pauseRun(start + 900_500);
    const counts = going().indoor?.counts ?? [];
    expect(counts.length).toBeGreaterThan(600);
    const whole = new Map(store);
    for (const name of ["run-now-steps-0.json", "run-now-steps-1.json"]) {
      const text = whole.get(name) ?? "";
      const part = Number(name.slice(-6, -5));
      for (const tenth of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
        store.clear();
        for (const [n, t] of whole) store.set(n, t);
        store.set(name, text.slice(0, Math.floor((text.length * tenth) / 10)));
        resetRecorder(files);
        const back = await loadRun(start + 901_000);
        const where = `${name} cut at ${String(tenth * 10)} %`;
        const got = back?.indoor?.counts;
        if (got === undefined) throw new Error(`no indoor run: ${where}`);
        const from = part * 600;
        const partLength = Math.min(600, counts.length - from);
        const read = got.length - (counts.length - from - partLength) - from;
        expect([where, read >= 0 && read <= partLength]).toEqual([where, true]);
        expect(got.slice(0, from + read)).toEqual(counts.slice(0, from + read));
        expect(got.slice(from + read)).toEqual(counts.slice(from + partLength));
        // Cut at a tenth or more, all but the last whole count or two of it are there.
        if (tenth > 0) expect(read).toBeGreaterThan(0);
      }
    }
  });
});

describe("a walk under a weak signal after a stop, the phone's feel never known (the second running hunt, A3)", () => {
  it("the clock starts again and the walk's metres are counted, through the recorder", async () => {
    const { files } = memFiles();
    resetRecorder(files);
    const run = await startRun(RAVI.id, randomUUID(), true, Date.now());
    // Two minutes jogging, 30 s standing, then five minutes walking at 1.4 m/s, sure only to 25 m, no motion heard.
    const jog = Array.from({ length: 120 }, (_, i): Second => ({ m: (i + 1) * 3, acc: 5, sd: MOVING_SD }));
    const stand = Array.from({ length: 30 }, (): Second => ({ m: 360, acc: 5, sd: STILL_SD }));
    const walk = Array.from({ length: 300 }, (_, i): Second => ({ m: 360 + (i + 1) * 1.4, acc: 25, sd: null }));
    await outdoors(run, 1, [...jog, ...stand, ...walk]);
    const now = going();
    const end = 450_300;
    expect(now.phase).toBe("running");
    // Before: paused for the whole walk, about half of it counted.
    expect(pausedS(now, end)).toBeLessThanOrEqual(45);
    expect(sumsAt(now, end, 70).distanceM).toBeGreaterThanOrEqual(0.95 * (360 + 420));
  });
});

describe("the phone's feel looked up on the phone's clock (the second running hunt, A1)", () => {
  /** A phone lying still, its GPS wandering 8 m either side and sure only to 25 m, the GPS's clock `gpsAheadMs` ahead. */
  async function lying(gpsAheadMs: number): Promise<LiveRun> {
    const { files } = memFiles();
    resetRecorder(files);
    const run = await startRun(RAVI.id, randomUUID(), true, Date.now());
    await outdoors(run, 1, Array.from({ length: 60 }, (_, i): Second => ({ m: i % 2 === 0 ? 8 : -8, acc: 25, sd: STILL_SD })), gpsAheadMs);
    return going();
  }

  it.each([
    ["4 s ahead of the phone's", 4000],
    ["4 s behind the phone's", -4000],
    ["the same as the phone's", 0],
    ["6 s ahead of the phone's (a gap the clock rule takes off at the second batch)", 6000],
  ])("the GPS's clock %s: paused within the first seconds, nothing counted", async (_, ahead) => {
    const run = await lying(ahead);
    expect(run.phase).toBe("paused");
    const first = run.datedBack[0]?.[0] ?? run.pauses[0]?.[0] ?? Infinity;
    expect(first).toBeLessThanOrEqual(8000);
    expect(sumsAt(run, 61_000, 70).distanceM).toBe(0);
  });
});

describe("an indoor run opened again after the phone closed the app (the second running hunt, B1 and B2)", () => {
  const BASIS = { heightCm: 170, factor: 1 };

  /** `walkS` seconds looked at each second (two steps a second when `stepsBefore`); the app then closed; opened again
   *  `awayS` later with the counter `walkedAway` steps on, its reading in before the app's first look. */
  async function reopen(autoPause: boolean, walkS: number, awayS: number, walkedAway: number, stepsBefore: boolean, older = false): Promise<{ before: number; run: LiveRun; at: number; read: LiveRun | null }> {
    const { store, files } = memFiles();
    resetRecorder(files);
    const start = Date.now();
    let raw = 50_000;
    motion.stepTo(start, raw);
    await startRun(RAVI.id, randomUUID(), autoPause, start, null, { basis: BASIS, stepsOff: false });
    for (let i = 1; i <= walkS; i++) {
      if (stepsBefore) {
        raw += 2;
        motion.stepTo(start + i * 1000, raw);
      }
      await takeSteps(start + i * 1000 + 100);
    }
    const before = movingMsOf(going(), start + walkS * 1000 + 100);
    // The phone closes the app: nothing in memory is left, the files stay.
    resetRecorder(files);
    if (older) without(store, "seenMs");
    const back = start + (walkS + awayS) * 1000;
    raw += walkedAway;
    motion.stepTo(back, raw);
    const read = await loadRun(back);
    await takeSteps(back + 250);
    return { before, run: going(), at: back + 250, read };
  }

  it.each([
    ["Auto-pause off, steps counted, two hours away", false, 7200, 0, true],
    ["Auto-pause on, the phone lying on the treadmill (no step counted), two hours away", true, 7200, 0, false],
    ["Auto-pause off, steps counted, 20 minutes away and 2,400 steps walked meanwhile", false, 1200, 2400, true],
  ] as const)("%s: paused at the time it had, never counting the time it was closed", async (_, autoPause, awayS, walkedAway, steps) => {
    const { before, run, at, read } = await reopen(autoPause, 300, awayS, walkedAway, steps);
    expect(read?.phase).toBe("paused");
    expect(run.phase).toBe("paused");
    expect(run.pausedByPerson).toBe(true);
    // Before: 2:05:00 and running on.
    expect(Math.round(movingMsOf(run, at) / 1000)).toBe(Math.round(before / 1000));
    expect(Math.round(before / 1000)).toBe(300);
  });

  it("Auto-pause on with steps, 20 minutes away and 2,400 steps walked meanwhile: paused, the run's 600 steps, no kilometre faster than a walk", async () => {
    const { run, at } = await reopen(true, 300, 1200, 2400, true);
    expect(run.phase).toBe("paused");
    const indoor = run.indoor;
    if (indoor == null) throw new Error("not indoors");
    // Before: 1,601 steps kept of 3,000, "301 m in 3 s".
    expect(runStepsOf(indoor)).toBe(600);
    const sums = indoorSumsAt(run, at - run.startedAt, 70, null);
    expect(sums.steps).toBe(600);
    expect(sums.distanceM).toBeGreaterThan(400);
    expect(sums.distanceM).toBeLessThan(480);
    for (const split of sums.splitsKm) expect(split.m / split.s).toBeLessThan(2.5);
  });

  it("opened again 8 s after the last write: it carries on running", async () => {
    const { run } = await reopen(false, 300, 8, 16, true);
    expect(run.phase).toBe("running");
    expect(run.pauses).toEqual([]);
  });

  it("a run kept by an older copy (no time it was last seen), two hours away: it carries on as before, never paused at 0", async () => {
    const { run } = await reopen(false, 300, 7200, 0, true, true);
    expect(run.phase).toBe("running");
    expect(run.pauses).toEqual([]);
  });

  it("37u, G2: the phone's zone at Go is kept with the run, read back when the app opens again, and sent with Save; an older copy's run sends none", async () => {
    const { run } = await reopen(false, 300, 8, 16, true);
    expect(run.timeZone).toBe(runTimeZone(phoneTimeZone()));
    expect(run.timeZone).not.toBeNull();
    expect(saveRequestOf(run, sentOf(run), "Run", null, null).timeZone).toBe(run.timeZone);
    const { store, files } = memFiles();
    resetRecorder(files);
    const start = Date.now();
    await startRun(RAVI.id, randomUUID(), false, start, null, { basis: BASIS, stepsOff: false });
    await takeSteps(start + 100);
    resetRecorder(files);
    without(store, "timeZone");
    const older = await loadRun(start + 5000);
    if (older === null) throw new Error("the older copy's run is gone");
    expect(older.timeZone).toBeNull();
    expect("timeZone" in saveRequestOf(older, sentOf(older), "Run", null, null)).toBe(false);
  });

  it("37u, G2: a zone name the server would refuse is never kept with a run", () => {
    expect(runTimeZone("Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(runTimeZone(" Europe/London ")).toBe("Europe/London");
    expect(runTimeZone("")).toBeNull();
    expect(runTimeZone(null)).toBeNull();
    expect(runTimeZone("A".repeat(65))).toBeNull();
  });

  it("a write that fails as the run is paused there (a full phone): the run is still read back, paused (round one, L1)", async () => {
    const { store, files, full } = memFiles();
    resetRecorder(files);
    const start = Date.now();
    motion.stepTo(start, 1000);
    await startRun(RAVI.id, randomUUID(), false, start, null, { basis: BASIS, stepsOff: false });
    for (let i = 1; i <= 60; i++) {
      motion.stepTo(start + i * 1000, 1000 + 2 * i);
      await takeSteps(start + i * 1000 + 100);
    }
    resetRecorder(files);
    full.on = true;
    const read = await loadRun(start + 7_200_000);
    expect(read?.phase).toBe("paused");
    expect(runNow()?.phase).toBe("paused");
    expect(store.has("run-now.json")).toBe(true);
  });
});

describe("the heart rate of a stop Auto-pause ended late indoors (the second running hunt, D3)", () => {
  it("the readings from where the clock starts again are the run's, as outdoors", async () => {
    const { files } = memFiles();
    resetRecorder(files);
    const start = Date.now();
    let raw = 1000;
    motion.stepTo(start, raw);
    await startRun(RAVI.id, randomUUID(), true, start, null, { basis: { heightCm: 170, factor: 1 }, stepsOff: false });
    const look = async (s: number, steps: boolean) => {
      if (steps) {
        raw += 2;
        motion.stepTo(start + s * 1000, raw);
      }
      heartWaiting.push({ at: start + s * 1000, bpm: 120 });
      await takeSteps(start + s * 1000 + 100);
    };
    for (let s = 1; s <= 100; s++) await look(s, true);
    // Standing from 100 s: Auto-paused ten seconds after the last step.
    for (let s = 101; s <= 129; s++) await look(s, false);
    expect(going().phase).toBe("paused");
    // Walking again from 130 s, but the counter's readings reach the app only at 160 s (Android hands them over late),
    // while the app looks each second with the heart rate.
    const held: [number, number][] = [];
    for (let s = 130; s < 160; s++) {
      raw += 2;
      held.push([start + s * 1000, raw]);
      heartWaiting.push({ at: start + s * 1000, bpm: 150 });
      await takeSteps(start + s * 1000 + 100);
    }
    expect(going().phase).toBe("paused");
    for (const [at, total] of held) motion.stepTo(at, total);
    await takeSteps(start + 160_100);
    const run = going();
    expect(run.phase).toBe("running");
    const resumedAt = run.pauses[run.pauses.length - 1]?.[1] ?? Infinity;
    expect(resumedAt).toBeLessThanOrEqual(131_000);
    // Before: nothing between the clock starting again and the late look.
    expect(run.heart.filter(([ms]) => ms >= 130_000 && ms < 160_000)).toEqual(Array.from({ length: 30 }, (_, i) => [130_000 + i * 1000, 150]));
  });
});

describe("Physical activity switched off part-way through an indoor run (the second running hunt, B3)", () => {
  const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };

  function runServer() {
    const server = fakeServer({
      "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
      "/v1/geo/map": () => ({ status: 503, body: { error: "unavailable" } }),
      "/v1/geo/runs/records": () => ({ status: 503, body: { error: "unavailable" } }),
      "/v1/geo/runs/climb": () => ({ status: 200, body: { climb: { state: "none" } } }),
      "/v1/geo/runs/step-length": () => ({ status: 200, body: { stepLength: { heightCm: 175, heightKnown: true, factor: 1, learnedFrom: 0 } } }),
      "/v1/users/me": () => ({ status: 200, body: profile(true, RAVI) }),
      "/v1/geo/heart-max": () => ({ status: 200, body: { own: null, fromAge: null, max: null } }),
      "/v1/geo/runs": () => ({ status: 200, body: { items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } } }),
    });
    const ask: Ask = (url: string, init: AskInit) => server.ask(url, init);
    return { ask };
  }

  it("the steps counted stay: Steps reads 600, Auto-pause never stops a run nothing can wake, and the summary says the distance is from the steps", async () => {
    for (const name of ["run-now.json", "run-now.next.json", "run-now-steps-0.json", "run-settings.json"]) phoneRunFiles.remove(name);
    const s = runServer();
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "Indoor" }));
    await fireEvent.press(screen.getByRole("button", { name: "Start run" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Start now" }));
    await waitFor(() => {
      expect(runNow()?.indoor).toBeTruthy();
    });
    const start = going().startedAt;
    motion.stepTo(start, 8000);
    await act(() => takeSteps(start));
    for (let i = 1; i <= 300; i++) {
      motion.stepTo(start + i * 1000, 8000 + i * 2);
      if (i % 5 === 0) await act(() => takeSteps(start + i * 1000));
    }
    expect(going().indoor?.steps).toBe(600);
    // The app closed; opened again with Physical activity switched off in Settings.
    motion.steps.answer = "denied";
    await act(async () => {
      resetRecorder();
      await loadRun(start + 301_000);
    });
    const back = going();
    expect(back.indoor?.stepsOff).toBe(true);
    expect(back.indoor?.armed).toBe(false);
    // A minute with no step: before, Auto-paused for good.
    await act(() => takeSteps(start + 361_000));
    expect(going().phase).toBe("running");
    expect(await screen.findByText("600")).toBeTruthy();
    expect(screen.queryByText("Off")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Finish" }));
    expect(await screen.findByText("Indoor · from your steps")).toBeTruthy();
    expect(screen.queryByText("Indoor · no steps counted")).toBeNull();
  });
});
