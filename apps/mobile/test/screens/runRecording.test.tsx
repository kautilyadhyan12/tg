import { randomUUID } from "node:crypto";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Location from "expo-location";
import { AppState } from "react-native";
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
  startRun,
  takeLocations,
  takeSteps,
  type LiveRun,
  type RunFiles,
} from "../../src/screens/running/recorder";
import { closedPauses, indoorSumsAt, sumsAt } from "../../src/screens/running/runLive";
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

/** The run's files kept in memory, so a test can cut one short as a phone that died in its write leaves it. */
function memFiles(): { store: Map<string, string>; files: RunFiles } {
  const store = new Map<string, string>();
  return {
    store,
    files: {
      read: (name) => Promise.resolve(store.get(name) ?? null),
      write: (name, text) => {
        store.set(name, text);
        return Promise.resolve();
      },
      remove: (name) => {
        store.delete(name);
      },
    },
  };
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

  it("a batch of points during Start or after Discard stops nothing more", async () => {
    const stop = jest.spyOn(Location, "stopLocationUpdatesAsync");
    const { files } = memFiles();
    resetRecorder(files);
    const at = Date.now();
    const starting = startRun(RAVI.id, randomUUID(), true, at);
    await takeLocations({ locations: [{ timestamp: at + 1000, coords: { latitude: LAT, longitude: LNG, accuracy: 5, speed: null } }] }, at + 1300);
    await starting;
    expect(stop).not.toHaveBeenCalled();
    expect(location.running).toBe(true);
    await forgetRun();
    expect(stop).toHaveBeenCalledTimes(1);
    await takeLocations({ locations: [{ timestamp: at + 2000, coords: { latitude: LAT, longitude: LNG, accuracy: 5, speed: null } }] }, at + 2300);
    expect(stop).toHaveBeenCalledTimes(1);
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
  async function reopen(autoPause: boolean, walkS: number, awayS: number, walkedAway: number, stepsBefore: boolean): Promise<{ before: number; run: LiveRun; at: number; read: LiveRun | null }> {
    const { files } = memFiles();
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
