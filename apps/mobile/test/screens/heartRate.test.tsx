import { randomUUID } from "node:crypto";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Linking, Platform, type AppStateStatus } from "react-native";
import { heartSums, runSums, saveRunRequestSchema, type SaveRunRequest } from "@app/shared";
import { App } from "../../src/App";
import { HeartMonitorSheet } from "../../src/heart/HeartMonitor";
import { HeartPill } from "../../src/heart/HeartPill";
import { heartNative } from "../../src/heart/heartNative";
import { forgetHeartMax } from "../../src/heart/heartMax";
import { HEART_FRESH_MS, endTry, forgetMonitor, heartNow, heartQueue, holdHeart, loadMonitor, needsPairing, pairMonitor, pullHeart, resetHeart, saveMonitor, savedHeartNow, takeHeartReadings, tryMonitor } from "../../src/heart/monitor";
import { closedPauses, pauseRun, phoneRunFiles, resetRecorder, runNow, startRun, takeLocations } from "../../src/screens/running/recorder";
import type { Ask, AskInit } from "../../src/session/calls";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens, type Reply } from "../kit";

// Heart rate from a strap or a watch (ROADMAP Stage 5 item 37f-i), on the phone.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a heart rate that is not theirs shown as theirs
// mid-run (a stranger's strap at the gym, a strap that slipped off, a number frozen from a while ago), so
// they push harder than is safe. Those come first. The bytes are a real Polar H10's (polar-ble-sdk issue
// 265): flags 16, its beat rate, two beat times and a stray 0. Then the task in the person's own words: "I
// connect my chest strap once, and my runs show my heart rate."

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const PATH = "/v1/geo/runs";
const MINE = "F8:A6:6F:94:AA:27";
const STRANGER = "C0:FF:EE:12:34:56";
const polar = (bpm: number): number[] => [16, bpm, 25, 3, 15, 3, 0];

interface Strap {
  states: Record<string, string>;
  asked: number;
  radio: string;
  allowed: boolean;
  missing: boolean;
  near: { id: string; name: string; rssi: number; type?: string }[];
  bonded: string[];
  pairs: string[];
  pairAnswer: string;
  bond: (device: string, state: "bonded" | "bonding" | "none", silent?: boolean) => void;
  watched: string | null;
  watches: string[];
  locationOff: boolean;
  finding: boolean;
  asks: number;
  scans: number;
  canAsk: boolean;
  askAnswer: "granted" | "blocked";
  askCount: number;
  send: (id: string, bytes: number[], at?: number) => void;
  reset: () => void;
}
const strap = jest.requireMock<{ strap: Strap }>("../../src/heart/heartNative").strap;
const location = jest.requireMock<{ state: Record<string, unknown> }>("expo-location").state;

beforeEach(async () => {
  jest.spyOn(AppState, "addEventListener").mockImplementation(() => ({ remove: () => undefined }));
  Object.assign(location, { services: true, granted: true, canAskAgain: true, accuracy: "fine", asked: 0, started: [], running: false, acceptsTurnOn: true });
  for (const name of ["run-now.json", "run-now.next.json", "run-now-0.json", "run-now-heart-0.json", "run-settings.json", "run-map.json", `heart-monitor-${RAVI.id}.json`]) phoneRunFiles.remove(name);
  strap.reset();
  resetHeart(heartNative);
  resetRecorder();
  // The maximum read in the last test is not this one's.
  forgetHeartMax();
  await Promise.resolve();
});

/** `inside` as on an Android phone, whose own settings name what the person allows "Nearby devices". */
async function onAndroid(inside: () => Promise<void>): Promise<void> {
  const was = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  try {
    await inside();
  } finally {
    Object.defineProperty(Platform, "OS", { value: was, configurable: true });
  }
}

// 41e, on an iPhone. THE WORST THING THIS JOB COULD DO TO A REAL PERSON: somebody at the gym sees a heart rate that is not
// theirs (another member's strap) or an old reading shown as now. An iPhone names a monitor by a UUID of its own, never an
// address, written as Core Bluetooth writes it, in capitals. The iPhone's Swift keeps only the picked monitor's readings
// (modules/heart-rate/check/ios, run on GitHub's Mac); this is the app's own second check, should one ever be handed over.
const MY_IPHONE_STRAP = "8E2F1A3C-5B7D-4E19-A0C6-3F2B9D1E7A40";
const THEIR_IPHONE_STRAP = "1C9B6F02-77AE-4D3B-9E85-0A4C2E6B1F93";

describe("the worst thing on an iPhone (41e): a heart rate that is not the person's, or an old one, shown as theirs", () => {
  beforeEach(async () => {
    expect(Platform.OS).toBe("ios");
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MY_IPHONE_STRAP, name: "Polar H10 9EF6E824" });
  });

  it("another member's strap at the gym is never shown, kept or said: only the one picked, by the iPhone's name for it", () => {
    const release = holdHeart();
    expect(strap.watched).toBe(MY_IPHONE_STRAP);
    const now = Date.now();
    strap.send(THEIR_IPHONE_STRAP, polar(171), now - 300);
    strap.send(MY_IPHONE_STRAP, polar(92), now - 200);
    strap.send(THEIR_IPHONE_STRAP, polar(175), now - 100);
    pullHeart();
    expect(heartNow(now)).toBe(92);
    expect(savedHeartNow(now)).toBe(92);
    expect(takeHeartReadings().map((r) => r.bpm)).toEqual([92]);
    // Only theirs goes on: the person's heart rate is No signal once theirs is old, never the other member's.
    strap.send(THEIR_IPHONE_STRAP, polar(180), now + 1000);
    expect(savedHeartNow(now + HEART_FRESH_MS + 1)).toBeNull();
    expect(takeHeartReadings()).toEqual([]);
    release();
    expect(strap.watched).toBeNull();
  });

  it("readings kept while the screen was locked come with the time they came: never the heart rate now, but the run's at their own time", () => {
    holdHeart();
    const now = Date.now();
    strap.send(MY_IPHONE_STRAP, polar(97), now - 60_000);
    strap.send(MY_IPHONE_STRAP, polar(98), now - 59_000);
    pullHeart();
    expect(heartNow(now)).toBeNull();
    expect(savedHeartNow(now)).toBeNull();
    expect(takeHeartReadings()).toEqual([
      { at: now - 60_000, bpm: 97 },
      { at: now - 59_000, bpm: 98 },
    ]);
  });

  it("a monitor named as an iPhone names it is never sent to Android's pairing, whatever kind it says it is", () => {
    for (const type of ["public", "random", "unknown"] as const) {
      expect(needsPairing({ id: THEIR_IPHONE_STRAP, name: "Forerunner 265", rssi: -60, type })).toBe(false);
    }
  });
});

describe("the worst thing: a heart rate that is not the person's, shown as theirs", () => {
  beforeEach(async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
  });

  // The phone's Bluetooth code only ever connects to the address picked, so on a phone no other strap's
  // reading arrives at all; this is the app's own second check, should one ever be handed over.
  it("a stranger's strap near by is never shown nor kept: only the one picked, by its address", () => {
    const release = holdHeart();
    expect(strap.watched).toBe(MINE);
    const now = Date.now();
    strap.send(STRANGER, polar(162), now - 500);
    strap.send(MINE, polar(88), now - 400);
    strap.send(STRANGER, polar(171), now - 100);
    pullHeart();
    expect(heartNow(now)).toBe(88);
    expect(takeHeartReadings().map((r) => r.bpm)).toEqual([88]);
    // Only the stranger's goes on: the person's heart rate is No signal once theirs is old, never the stranger's.
    strap.send(STRANGER, polar(175), now + 1000);
    pullHeart();
    expect(heartNow(now + HEART_FRESH_MS + 1)).toBeNull();
    release();
    expect(strap.watched).toBeNull();
  });

  it("a strap that feels no skin, or sends 0, is no heart rate: never shown, never kept", () => {
    holdHeart();
    const now = Date.now();
    strap.send(MINE, [0x04, 120], now - 300); // skin contact: supported, not felt
    strap.send(MINE, [22, 0], now - 200);
    strap.send(MINE, [0x16], now - 100);
    pullHeart();
    expect(heartNow(now)).toBeNull();
    expect(takeHeartReadings()).toEqual([]);
  });

  it("a reading older than HEART_FRESH_MS is never the heart rate now", () => {
    holdHeart();
    const now = Date.now();
    strap.send(MINE, polar(95), now - HEART_FRESH_MS - 1);
    pullHeart();
    expect(heartNow(now)).toBeNull();
    strap.send(MINE, polar(96), now - HEART_FRESH_MS + 1000);
    pullHeart();
    expect(heartNow(now)).toBe(96);
  });

  it("a monitor tried and not saved is let go however the box goes: the saved one is watched again (round one, L1)", async () => {
    holdHeart();
    const shown = await render(<HeartMonitorSheet open monitor={{ id: MINE, name: "Polar H10 9EF6E824" }} onClose={() => undefined} />);
    tryMonitor(STRANGER);
    expect(strap.watched).toBe(STRANGER);
    await shown.rerender(<HeartMonitorSheet open={false} monitor={{ id: MINE, name: "Polar H10 9EF6E824" }} onClose={() => undefined} />);
    expect(strap.watched).toBe(MINE);
    await shown.rerender(<HeartMonitorSheet open monitor={{ id: MINE, name: "Polar H10 9EF6E824" }} onClose={() => undefined} />);
    tryMonitor(STRANGER);
    await shown.unmount();
    expect(strap.watched).toBe(MINE);
  });

  it("a monitor tried in the box is shown while tried, and keeps nothing for a run", () => {
    holdHeart();
    tryMonitor(STRANGER);
    expect(strap.watched).toBe(STRANGER);
    const now = Date.now();
    strap.send(STRANGER, polar(140), now);
    strap.send(MINE, polar(90), now);
    pullHeart();
    expect(heartNow(now)).toBe(140);
    expect(takeHeartReadings()).toEqual([]);
    endTry();
    expect(strap.watched).toBe(MINE);
    expect(heartNow(now)).toBeNull();
  });
});

// The voice saying the heart rate (ROADMAP Stage 5 item 37f-ii-b).
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: a heart rate said out loud that is not theirs now (an
// old reading from a strap that went quiet, a stranger's strap, a monitor tried in the box), so they push
// harder than is safe. The mark is then said alone, never with that number.
// 37n, the bug hunt's C1 to C3: the monitor is connected again by the phone itself (Bluetooth back on, Nearby devices
// allowed again, a strap gone quiet). Whatever brings it back, what is watched is the person's own monitor.
describe("the worst thing (37n): a monitor connected again by itself is only ever the person's own", () => {
  beforeEach(async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
  });

  it("Nearby devices refused at Go, allowed mid-run: the saved monitor is watched again, never another, and a stranger's readings stay out", () => {
    let now = Date.now();
    const clock = jest.spyOn(Date, "now").mockImplementation(() => now);
    try {
      strap.allowed = false;
      const release = holdHeart();
      expect(strap.asks).toBe(1);
      expect(strap.watches).toEqual([]);
      // Asked again at most every 3 s, never on every reading, refused or not (round one, tests).
      pullHeart();
      pullHeart();
      expect(strap.asks).toBe(1);
      // Not allowed: Android is not asked at all.
      now += 5000;
      pullHeart();
      pullHeart();
      expect(strap.asks).toBe(1);
      expect(strap.watches).toEqual([]);
      strap.allowed = true;
      pullHeart();
      expect(strap.asks).toBe(1);
      now += 3000;
      pullHeart();
      pullHeart();
      expect(strap.asks).toBe(2);
      expect(strap.watches).toEqual([MINE]);
      strap.send(STRANGER, polar(150), now);
      pullHeart();
      expect(heartNow(now)).toBeNull();
      strap.send(MINE, polar(120), now);
      expect(takeHeartReadings().map((r) => r.bpm)).toEqual([120]);
      expect(heartNow(now)).toBe(120);
      // Watched now: never asked again.
      now += 10_000;
      pullHeart();
      expect(strap.asks).toBe(2);
      release();
    } finally {
      clock.mockRestore();
    }
  });

  it("a monitor tried in the box while refused, then let go: once allowed, the saved one is watched, never the one tried", () => {
    let now = Date.now();
    const clock = jest.spyOn(Date, "now").mockImplementation(() => now);
    try {
      strap.allowed = false;
      const release = holdHeart();
      tryMonitor(STRANGER);
      endTry();
      strap.allowed = true;
      now += 3000;
      pullHeart();
      expect(strap.watches).toEqual([MINE]);
      release();
      // Refused again, then let go while a retry waits: once allowed, nothing is asked, since nothing holds it (re-check, N3).
      strap.allowed = false;
      const before = strap.asks;
      const again = holdHeart();
      expect(strap.asks).toBe(before + 1);
      again();
      const asked = strap.asks;
      strap.allowed = true;
      now += 3000;
      pullHeart();
      now += 3000;
      pullHeart();
      expect(strap.asks).toBe(asked);
      expect(strap.watches).toEqual([MINE]);
    } finally {
      clock.mockRestore();
    }
  });
});

const voice = jest.requireMock<{ voice: { said: string[] } }>("../../src/screens/running/runVoiceNative").voice;
const marksSaid = () => voice.said.filter((line) => /^\d+ kilometres?\./.test(line));

/** Past the first kilometre at 3 m/s (333 s), not yet settled; `then` hands the strap's readings over;
 *  then far enough past the mark for it to be said. */
async function toFirstKilometre(then: () => void) {
  await feed(0, 340, null);
  expect(marksSaid()).toEqual([]);
  then();
  await feed(340, 20, null);
  expect(marksSaid()).toHaveLength(1);
  return marksSaid()[0] ?? "";
}

describe("the worst thing: a heart rate said out loud that is not the person's now", () => {
  beforeEach(async () => {
    voice.said = [];
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
  });

  it("a monitor tried in the box is never the saved one's heart rate now", () => {
    holdHeart();
    const now = Date.now();
    strap.send(MINE, polar(140), now);
    expect(savedHeartNow(now)).toBe(140);
    tryMonitor(STRANGER);
    strap.send(STRANGER, polar(166), now);
    expect(savedHeartNow(now)).toBeNull();
    endTry();
    strap.send(MINE, polar(141), now);
    expect(savedHeartNow(now)).toBe(141);
  });

  it("a strap gone quiet: the kilometre is said without a heart rate, never the last one heard", async () => {
    await openRunning(runServer(180));
    await startRunning();
    const line = await toFirstKilometre(() => {
      strap.send(MINE, polar(150), Date.now() - HEART_FRESH_MS - 1000);
    });
    expect(line).toMatch(/^1 kilometre\. Time 5 minutes 3\d seconds\./);
    expect(line).not.toContain("Heart rate");
    expect(line).not.toContain("150");
  });

  it("another person's maximum kept on this phone never gives a zone (round one, H2)", async () => {
    await phoneRunFiles.write("run-settings.json", JSON.stringify({ autoPause: true, voice: true, units: "metric", mapColours: "auto", heartMax: { who: "somebody-else", max: 200 } }));
    await openRunning(runServer("fail"));
    await startRunning();
    const line = await toFirstKilometre(() => {
      strap.send(MINE, polar(152));
    });
    expect(line).toMatch(/ Heart rate 152 beats a minute.$/);
    // The pill says the same as the voice: no zone.
    expect(screen.getByLabelText("Heart rate 152 beats a minute")).toBeTruthy();
    // And it is gone from the phone once this person is signed in.
    expect(JSON.parse((await phoneRunFiles.read("run-settings.json")) ?? "{}")).toMatchObject({ heartMax: null });
  });

  it("with no signal at Go, the person's own kept maximum gives the zone, on the pill and in the voice", async () => {
    await phoneRunFiles.write("run-settings.json", JSON.stringify({ autoPause: true, voice: true, units: "metric", mapColours: "auto", heartMax: { who: RAVI.id, max: 180 } }));
    await openRunning(runServer("fail"));
    await startRunning();
    const line = await toFirstKilometre(() => {
      strap.send(MINE, polar(152));
    });
    expect(line).toMatch(/ Heart rate 152 beats a minute, zone 4.$/);
    expect(await screen.findByLabelText("Heart rate 152 beats a minute, zone 4")).toBeTruthy();
  });

  it("a monitor tried in the box mid-run is never said as the person's, however fresh (round one, tests 1)", async () => {
    await openRunning(runServer(180));
    await startRunning();
    const line = await toFirstKilometre(() => {
      tryMonitor(STRANGER);
      strap.send(STRANGER, polar(166));
      strap.send(MINE, polar(140), Date.now() - HEART_FRESH_MS - 1000);
    });
    endTry();
    expect(line).not.toContain("Heart rate");
  });

  it("a stranger's strap near by is never said, however fresh", async () => {
    await openRunning(runServer(180));
    await startRunning();
    const line = await toFirstKilometre(() => {
      strap.send(STRANGER, polar(171));
    });
    expect(line).not.toContain("Heart rate");
  });

  it.each([
    ["with a maximum of 180, its zone", 180, "Heart rate 152 beats a minute, zone 4."],
    ["with no maximum heart rate, no zone", null, "Heart rate 152 beats a minute."],
  ] as const)("the person's own heart rate now is said after the kilometre: %s", async (_name, max, words) => {
    await openRunning(runServer(max));
    await startRunning();
    // The maximum read as the run opened, kept for the voice with the app closed.
    await waitFor(async () => {
      expect(JSON.parse((await phoneRunFiles.read("run-settings.json")) ?? "{}")).toMatchObject({ heartMax: { who: RAVI.id, max } });
    });
    const line = await toFirstKilometre(() => {
      strap.send(MINE, polar(152));
    });
    expect(line).toMatch(/^1 kilometre\. Time 5 minutes 3\d seconds\./);
    expect(line.endsWith(` ${words}`)).toBe(true);
  });
});

/** The server: a POST kept once for its id; the maximum heart rate the zones are worked from, none unless
 *  a test says ("fail": no answer, as with no signal at Go). */
function runServer(heartMax: number | null | "fail" = null) {
  const posts: unknown[] = [];
  const saved: SaveRunRequest[] = [];
  const server = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/geo/map": () => ({ status: 503, body: { error: "unavailable" } }),
    "/v1/geo/runs/records": () => ({ status: 503, body: { error: "unavailable" } }),
    "/v1/geo/runs/climb": () => ({ status: 200, body: { climb: { state: "none" } } }),
    "/v1/users/me": () => ({ status: 200, body: profile(true, RAVI) }),
    "/v1/geo/heart-max": () => (heartMax === "fail" ? { status: 503, body: { error: "unavailable" } } : { status: 200, body: { own: heartMax, fromAge: null, max: heartMax } }),
    [PATH]: (body): Reply => {
      if (body === undefined) return { status: 200, body: { items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } } };
      const run = saveRunRequestSchema.parse(body);
      saved.push(run);
      const sums = runSums(run.points, run.pauses, run.elapsedMs, 60);
      const heart = heartSums(run.heart ?? [], run.pauses, run.elapsedMs);
      return {
        status: 201,
        body: {
          status: "created",
          run: {
            id: run.runId, startedAt: run.startedAt, name: run.name, effort: run.effort, note: run.note, distanceM: sums.distanceM, movingS: sums.movingS,
            elapsedS: sums.elapsedS, leftOutM: sums.leftOutM, leftOutS: sums.leftOutS, kcal: sums.kcal, splitsKm: sums.splitsKm, splitsMi: sums.splitsMi,
            polyline: "", trackStarts: sums.trackStarts, climbM: null, heartAvg: heart?.avg ?? null, heartMax: heart?.max ?? null,
          },
        },
      };
    },
  });
  const ask: Ask = async (url: string, init: AskInit) => {
    if (new URL(url).pathname === PATH && init.method === "POST" && init.body !== undefined) posts.push(JSON.parse(init.body));
    return server.ask(url, init);
  };
  let file: string | null = null;
  const runStore = () => ({
    read: () => Promise.resolve(file),
    write: (t: string) => {
      file = t;
      return Promise.resolve();
    },
  });
  return { ask, posts, saved, runStore };
}

async function openRunning(s: ReturnType<typeof runServer>) {
  await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} runStore={s.runStore} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  expect(await screen.findByRole("button", { name: "Start run" })).toBeTruthy();
}

async function startRunning() {
  await fireEvent.press(screen.getByRole("button", { name: "Start run" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Start now" }));
  await waitFor(() => {
    expect(runNow()?.phase).toBe("running");
  });
}

/** One point a second going north at 3 m/s, and the strap's reading of that second, as Android hands
 *  them over together. */
async function feed(fromS: number, seconds: number, bpm: ((s: number) => number) | null) {
  const run = runNow();
  if (run === null) throw new Error("no run going");
  for (let i = 0; i < seconds; i++) if (bpm !== null) strap.send(MINE, polar(bpm(fromS + i)), run.startedAt + (fromS + i) * 1000);
  const locations = Array.from({ length: seconds }, (_, i) => ({
    timestamp: run.startedAt + (fromS + i) * 1000,
    coords: { latitude: 26.1445 + ((fromS + i) * 3) / 111_132, longitude: 91.7362, accuracy: 5, speed: 3 },
  }));
  await act(() => takeLocations({ locations }));
}

describe("the worst thing (37v): a monitor called by a page nobody is looking at", () => {
  it("the Running page lets go of the monitor while the app is in the background and watches it again on return; a run keeps its own (round one, H1)", async () => {
    const heard: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      heard.push(handler);
      return {
        remove: () => {
          const at = heard.indexOf(handler);
          if (at >= 0) heard.splice(at, 1);
        },
      };
    });
    const turn = (state: AppStateStatus) =>
      act(() => {
        for (const handler of [...heard]) handler(state);
      });
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
    await openRunning(runServer());
    await waitFor(() => {
      expect(strap.watched).toBe(MINE);
    });
    // Home, or the screen locked, on the Running page: nothing is called while nobody looks.
    await turn("background");
    await waitFor(() => {
      expect(strap.watched).toBeNull();
    });
    await turn("active");
    await waitFor(() => {
      expect(strap.watched).toBe(MINE);
    });
    // A run is recorded with the screen off, its heart rate with it.
    await startRunning();
    await turn("background");
    expect(strap.watched).toBe(MINE);
    await turn("active");
    expect(strap.watched).toBe(MINE);
  });
});

describe("I connect my chest strap once, and my runs show my heart rate", () => {
  it("Connect on the Running page: the monitors near by, nearest first; mine tried, its heart rate seen, saved", async () => {
    strap.near = [
      { id: STRANGER, name: "Polar H10 1A2B3C4D", rssi: -84 },
      { id: MINE, name: "Polar H10 9EF6E824", rssi: -48 },
    ];
    const s = runServer();
    await openRunning(s);
    expect(screen.getByText("Chest strap or watch")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
    const mine = await screen.findByRole("button", { name: "Connect Polar H10 9EF6E824" });
    const rows = screen.getAllByRole("button", { name: /^Connect Polar/ });
    expect(rows.map((r) => r.props.accessibilityLabel as string)).toEqual(["Connect Polar H10 9EF6E824", "Connect Polar H10 1A2B3C4D"]);
    await fireEvent.press(mine);
    expect(strap.watched).toBe(MINE);
    expect(await screen.findByText("Connecting…")).toBeTruthy();
    // Save waits for the person's own heart rate on the screen.
    expect(screen.getByRole("button", { name: "Save" }).props.accessibilityState).toMatchObject({ disabled: true });
    strap.send(STRANGER, polar(150));
    strap.send(MINE, polar(72));
    expect(await screen.findByText("72 bpm", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText("Is this your heart rate?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved. It connects when you start a run or a workout.")).toBeTruthy();
    expect(await phoneRunFiles.read(`heart-monitor-${RAVI.id}.json`)).toBe(JSON.stringify({ id: MINE, name: "Polar H10 9EF6E824" }));
    // The Running page's row says it, as Settings does: one monitor.
    expect(await screen.findByText(/^Polar H10 9EF6E824 · /)).toBeTruthy();
  });

  it("Not this one goes back to the list, and the stranger's strap tried is never saved", async () => {
    strap.near = [{ id: STRANGER, name: "Polar H10 1A2B3C4D", rssi: -50 }];
    const s = runServer();
    await openRunning(s);
    await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Connect Polar H10 1A2B3C4D" }));
    strap.send(STRANGER, polar(150));
    expect(await screen.findByText("150 bpm", {}, { timeout: 3000 })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Not this one" }));
    expect(await screen.findByRole("button", { name: "Connect Polar H10 1A2B3C4D" })).toBeTruthy();
    expect(strap.watched).not.toBe(STRANGER);
    expect(await phoneRunFiles.read(`heart-monitor-${RAVI.id}.json`)).toBeNull();
  });

  it("says what stands in the way on Android: Bluetooth off, Nearby devices not allowed", async () => {
    await onAndroid(async () => {
      const s = runServer();
      await openRunning(s);
      strap.radio = "off";
      await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
      expect(await screen.findByText("Bluetooth is off.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Turn on Bluetooth" })).toBeTruthy();
      expect(strap.scans).toBe(0);
      strap.radio = "on";
      strap.allowed = false;
      expect(await screen.findByText("Allow Nearby devices to find your monitor.", {}, { timeout: 3000 })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Allow" })).toBeTruthy();
      strap.allowed = true;
      expect(await screen.findByText("Wear your strap, or turn on your watch's heart rate broadcast.", {}, { timeout: 3000 })).toBeTruthy();
      expect(strap.scans).toBe(1);
    });
  });

  // 41e: an iPhone connects a monitor as Android does, so a phone with no Bluetooth for it says so on both, never Coming soon.
  it("a phone with no Bluetooth for it says it can't connect, an iPhone as an Android phone", async () => {
    strap.radio = "none";
    await openRunning(runServer());
    await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
    const box = within(await screen.findByTestId("sheet"));
    expect(box.getByText("This phone can't connect to a heart rate monitor.")).toBeTruthy();
    expect(box.queryByText("Coming soon.")).toBeNull();
    expect(strap.scans).toBe(0);
    await screen.unmount();
    await onAndroid(async () => {
      await openRunning(runServer());
      await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
      const androidBox = within(await screen.findByTestId("sheet"));
      expect(androidBox.getByText("This phone can't connect to a heart rate monitor.")).toBeTruthy();
    });
  });

  it("on an iPhone, Connect shows Apple's Bluetooth question at once; allowed, mine is found, tried and saved, with no pairing (41e)", async () => {
    strap.allowed = false;
    strap.canAsk = true;
    strap.near = [
      { id: THEIR_IPHONE_STRAP, name: "Polar H10 1A2B3C4D", rssi: -84 },
      { id: MY_IPHONE_STRAP, name: "Polar H10 9EF6E824", rssi: -48 },
    ];
    await openRunning(runServer());
    await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
    const mine = await screen.findByRole("button", { name: "Connect Polar H10 9EF6E824" }, { timeout: 3000 });
    expect(strap.askCount).toBe(1);
    await fireEvent.press(mine);
    expect(strap.watched).toBe(MY_IPHONE_STRAP);
    strap.send(THEIR_IPHONE_STRAP, polar(150));
    strap.send(MY_IPHONE_STRAP, polar(74));
    expect(await screen.findByText("74 bpm", {}, { timeout: 3000 })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved. It connects when you start a run or a workout.")).toBeTruthy();
    expect(strap.pairs).toEqual([]);
    expect(await phoneRunFiles.read(`heart-monitor-${RAVI.id}.json`)).toBe(JSON.stringify({ id: MY_IPHONE_STRAP, name: "Polar H10 9EF6E824" }));
    expect(strap.askCount).toBe(1);
  });

  it("on an iPhone, Don't Allow in Apple's box leaves Open settings at once, never an Allow that can no longer ask (41e)", async () => {
    strap.allowed = false;
    strap.canAsk = true;
    strap.askAnswer = "blocked";
    const opened = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
    await openRunning(runServer());
    await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
    expect(await screen.findByText("Allow Bluetooth to find your monitor.", {}, { timeout: 3000 })).toBeTruthy();
    const settings = await screen.findByRole("button", { name: "Open settings" }, { timeout: 3000 });
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
    expect(strap.askCount).toBe(1);
    await fireEvent.press(settings);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(strap.scans).toBe(0);
    // Allowed in Settings and back in the app: the box looks for monitors by itself.
    strap.allowed = true;
    expect(await screen.findByText("Wear your strap, or turn on your watch's heart rate broadcast.", {}, { timeout: 3000 })).toBeTruthy();
    expect(strap.scans).toBe(1);
    expect(strap.askCount).toBe(1);
  });

  it("on an iPhone, Bluetooth off: the box says so, and its button asks the iPhone to turn it on (41e)", async () => {
    strap.radio = "off";
    await openRunning(runServer());
    await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
    expect(await screen.findByText("Bluetooth is off.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on Bluetooth" })).toBeTruthy();
    expect(strap.scans).toBe(0);
    strap.radio = "on";
    expect(await screen.findByText("Wear your strap, or turn on your watch's heart rate broadcast.", {}, { timeout: 3000 })).toBeTruthy();
    expect(strap.scans).toBe(1);
  });

  it("a run shows the heart rate live, No signal (never 0) with none, and its average and highest after; Save sends the readings", async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
    const s = runServer();
    await openRunning(s);
    await startRunning();
    expect(strap.watched).toBe(MINE);
    // Nothing from the strap yet: No signal, never a 0.
    expect(await screen.findByText("No signal")).toBeTruthy();
    expect(screen.queryByText("0 bpm")).toBeNull();
    // Five minutes at 140 and five at 160, as the points come.
    await feed(0, 300, () => 140);
    await feed(300, 300, () => 160);
    // The heart rate now, on the map's top row.
    strap.send(MINE, polar(158));
    expect(await screen.findByText("158 bpm", {}, { timeout: 3000 })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Numbers" }));
    expect(await screen.findByText("Heart rate")).toBeTruthy();
    // Paused at the end of the ten minutes fed (Pause pressed now would pause before them).
    const going = runNow();
    if (going === null) throw new Error("no run");
    await act(() => pauseRun(going.startedAt + 600_500));
    await fireEvent.press(await screen.findByRole("button", { name: "Finish" }));
    const run = runNow();
    if (run === null) throw new Error("no run");
    const expected = heartSums(run.heart, closedPauses(run, run.finishedMs ?? 0), run.finishedMs ?? 0);
    expect(expected).not.toBeNull();
    expect(await screen.findByText("Avg heart rate")).toBeTruthy();
    expect(screen.getByText(`${String(expected?.avg)} bpm`)).toBeTruthy();
    expect(screen.getByText(`${String(expected?.max)} bpm`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save run" }));
    await waitFor(() => {
      expect(s.saved).toHaveLength(1);
    });
    const sent = s.saved[0]?.heart ?? [];
    expect(sent.length).toBeGreaterThanOrEqual(590);
    expect(sent.every(([, bpm]) => bpm === 140 || bpm === 160)).toBe(true);
    // The Running page shows the monitor's heart rate while it is open; another tab lets it go.
    expect(strap.watched).toBe(MINE);
    await fireEvent.press(screen.getByRole("tab", { name: "Food" }));
    await waitFor(() => {
      expect(strap.watched).toBeNull();
    });
  });

  it("a run with no monitor shows no heart rate, live or after, and sends none", async () => {
    const s = runServer();
    await openRunning(s);
    await startRunning();
    await feed(0, 120, null);
    expect(screen.queryByText("No signal")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Pause" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Finish" }));
    expect(await screen.findByText("Moving time")).toBeTruthy();
    expect(screen.queryByText("Avg heart rate")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Save run" }));
    await waitFor(() => {
      expect(s.saved).toHaveLength(1);
    });
    expect(s.saved[0]?.heart).toBeUndefined();
  });

  it("Settings shows the same monitor, and Remove asks first", async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
    const s = runServer();
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} runStore={s.runStore} />);
    const me = (await screen.findAllByRole("tab"))[4];
    if (me === undefined) throw new Error("no fifth tab");
    await fireEvent.press(me);
    await fireEvent.press(await screen.findByLabelText("Settings"));
    // Under its own heading the row does not say "Heart rate monitor" again.
    expect(await screen.findByText("Polar H10 9EF6E824")).toBeTruthy();
    expect(screen.getAllByText("Heart rate monitor")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Change heart rate monitor" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Remove" }));
    // Asked first, with who it is about; Keep it leaves it.
    expect(await screen.findByText("Polar H10 9EF6E824 won't connect to your runs or workouts.")).toBeTruthy();
    expect(await phoneRunFiles.read(`heart-monitor-${RAVI.id}.json`)).not.toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Remove" }));
    await waitFor(async () => {
      expect(await phoneRunFiles.read(`heart-monitor-${RAVI.id}.json`)).toBeNull();
    });
    expect(screen.getByText("Removed. Polar H10 9EF6E824 won't connect to your runs or workouts.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open Bluetooth settings to unpair it" })).toBeNull();
  });
});

// A watch whose Bluetooth address changes, kept connected by pairing it (37f-ii-b).
// THE WORST THING: after pairing, the phone follows a device that is not the one picked, and its heart rate
// is shown and said as the person's. So the monitor is kept at the address Android pairs THE ONE PICKED at,
// and with any doubt (another device paired at the same moment, Cancel, no answer) at the address picked,
// as before. The task: "I connect my watch once, and it stays connected when its address changes."
const WATCH = "5A:3C:91:0E:77:12"; // the private address a watch shows for a few minutes
const LASTING = "C8:2B:96:41:0A:E3"; // the same watch's own lasting address, once paired
const EARBUDS = "F4:7B:09:22:6D:01";

/** Connect, pick the watch, see its heart rate, and press Save: Android is asked to pair it. */
async function saveTheWatch(type = "random") {
  strap.near = [{ id: WATCH, name: "Forerunner 265", rssi: -55, type }];
  const s = runServer();
  await openRunning(s);
  await fireEvent.press(screen.getByRole("button", { name: "Connect a heart rate monitor" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Connect Forerunner 265" }));
  strap.send(WATCH, polar(77));
  expect(await screen.findByText("77 bpm", {}, { timeout: 3000 })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Save" }));
}
const keptMonitor = async () => JSON.parse((await phoneRunFiles.read(`heart-monitor-${RAVI.id}.json`)) ?? "null") as { id: string } | null;

describe("the worst thing: a device that is not the one picked, followed after pairing", () => {
  it("another device paired at the same moment is never kept: the watch stays at the address picked", async () => {
    strap.bonded = [];
    await saveTheWatch();
    expect(await screen.findByText("Pairing…")).toBeTruthy();
    // Only the earbuds joined the list: one new address, and it is a device Android said was pairing on its own.
    await act(() => {
      strap.bond(WATCH, "bonding");
      strap.bond(EARBUDS, "bonding");
      strap.bonded = [EARBUDS];
      strap.bond(EARBUDS, "bonded");
      strap.bond(WATCH, "bonded");
    });
    expect(await screen.findByText("Saved, not paired. If it says No signal later, press Change monitor.")).toBeTruthy();
    expect((await keptMonitor())?.id).toBe(WATCH);
    expect(strap.watched).toBe(WATCH);
  });

  it("the earbuds paired while the watch is still pairing are not the watch", async () => {
    strap.bonded = [];
    await saveTheWatch();
    await act(() => {
      strap.bond(WATCH, "bonding");
      strap.bonded = [EARBUDS];
      strap.bond(EARBUDS, "bonded");
    });
    expect(screen.getByText("Pairing…")).toBeTruthy();
    expect(await keptMonitor()).toBeNull();
  });

  it("Cancel where Android's messages never reach the app: seen at once, kept unpaired (round one, H1)", async () => {
    await saveTheWatch();
    expect(await screen.findByText("Pairing…")).toBeTruthy();
    strap.bond(WATCH, "bonding", true);
    // Until the app has asked once since it began pairing (round one's re-check, L4).
    const asked = strap.asked;
    await waitFor(
      () => {
        expect(strap.asked).toBeGreaterThan(asked);
      },
      { timeout: 3000 },
    );
    strap.bond(WATCH, "none", true);
    expect(await screen.findByText("Saved, not paired. If it says No signal later, press Change monitor.", {}, { timeout: 3000 })).toBeTruthy();
    expect((await keptMonitor())?.id).toBe(WATCH);
  });

  it("no answer to Android's box: not paired once the wait is over (round one, tests 4)", async () => {
    await expect(pairMonitor({ id: WATCH, name: "Forerunner 265", rssi: -55, type: "random" }, 100)).resolves.toEqual({ kind: "notPaired" });
    expect(strap.pairs).toEqual([WATCH]);
  });

  it("Cancel on Android's box: kept unpaired at the address picked", async () => {
    await saveTheWatch();
    await act(() => {
      strap.bond(WATCH, "bonding");
      strap.bond(WATCH, "none");
    });
    expect(await screen.findByText("Saved, not paired. If it says No signal later, press Change monitor.")).toBeTruthy();
    expect((await keptMonitor())?.id).toBe(WATCH);
  });
});

describe("I connect my watch once, and it stays connected when its address changes", () => {
  it("Save pairs it, and it is kept and watched at its lasting address", async () => {
    strap.bonded = [EARBUDS];
    await saveTheWatch();
    expect(strap.pairs).toEqual([WATCH]);
    expect(await screen.findByText("Tap Pair when your phone asks.")).toBeTruthy();
    await act(() => {
      strap.bond(WATCH, "bonding");
      strap.bonded = [EARBUDS, LASTING];
      strap.bond(WATCH, "bonded");
    });
    expect(await screen.findByText("Paired and saved. It connects when you start a run or a workout.")).toBeTruthy();
    expect(await keptMonitor()).toEqual({ id: LASTING, name: "Forerunner 265" });
    await waitFor(() => {
      expect(strap.watched).toBe(LASTING);
    });
    // Its heart rate from the lasting address is the person's; the old private address is nobody's now.
    strap.send(WATCH, polar(80));
    strap.send(LASTING, polar(81));
    expect(await screen.findByText("81 bpm", {}, { timeout: 3000 })).toBeTruthy();
  });

  it("as on the phone: Android lists it at the address picked and says nothing the app sees, and it is paired", async () => {
    strap.bonded = [EARBUDS];
    await saveTheWatch();
    expect(await screen.findByText("Pairing…")).toBeTruthy();
    strap.bonded = [EARBUDS, WATCH];
    expect(await screen.findByText("Paired and saved. It connects when you start a run or a workout.", {}, { timeout: 3000 })).toBeTruthy();
    expect((await keptMonitor())?.id).toBe(WATCH);
  });

  it("Save without pairing keeps it at the address picked, and a late answer changes nothing", async () => {
    await saveTheWatch();
    await fireEvent.press(await screen.findByRole("button", { name: "Save without pairing" }));
    expect(await screen.findByText("Saved, not paired. If it says No signal later, press Change monitor.")).toBeTruthy();
    await act(() => {
      strap.bonded = [LASTING];
      strap.bond(WATCH, "bonded");
    });
    expect((await keptMonitor())?.id).toBe(WATCH);
  });

  it("a strap whose address never changes is not asked to pair", async () => {
    await saveTheWatch("public");
    expect(await screen.findByText("Saved. It connects when you start a run or a workout.")).toBeTruthy();
    expect(strap.pairs).toEqual([]);
    expect((await keptMonitor())?.id).toBe(WATCH);
  });

  it("Android says paired a moment before its paired list has it: paired once the list catches up (round one's re-check, L5)", async () => {
    strap.bonded = [EARBUDS];
    await saveTheWatch();
    strap.bond(WATCH, "bonding", true);
    strap.bond(WATCH, "bonded", true);
    const asked = strap.asked;
    await waitFor(
      () => {
        expect(strap.asked).toBeGreaterThan(asked);
      },
      { timeout: 3000 },
    );
    expect(screen.getByText("Pairing…")).toBeTruthy();
    strap.bonded = [EARBUDS, WATCH];
    expect(await screen.findByText("Paired and saved. It connects when you start a run or a workout.", {}, { timeout: 3000 })).toBeTruthy();
    expect((await keptMonitor())?.id).toBe(WATCH);
  });

  it("Android saying it is paired already: paired, at the address picked (round one, L1)", async () => {
    strap.pairAnswer = "already";
    await saveTheWatch();
    expect(await screen.findByText("Paired and saved. It connects when you start a run or a workout.")).toBeTruthy();
    expect((await keptMonitor())?.id).toBe(WATCH);
  });

  it("Android refusing to start pairing: kept unpaired, said so", async () => {
    strap.pairAnswer = "failed";
    await saveTheWatch();
    expect(await screen.findByText("Saved, not paired. If it says No signal later, press Change monitor.")).toBeTruthy();
    expect((await keptMonitor())?.id).toBe(WATCH);
  });

  it("Remove says it is still paired, with the way to Bluetooth settings", async () => {
    strap.bonded = [LASTING];
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: LASTING, name: "Forerunner 265" });
    const s = runServer();
    await openRunning(s);
    await fireEvent.press(screen.getByRole("button", { name: "Change heart rate monitor" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Remove" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Removed. Forerunner 265 is still paired with this phone.")).toBeTruthy();
    const sendIntent = jest.spyOn(Linking, "sendIntent").mockResolvedValue(undefined);
    await fireEvent.press(screen.getByRole("button", { name: "Open Bluetooth settings to unpair it" }));
    expect(sendIntent).toHaveBeenCalledWith("android.settings.BLUETOOTH_SETTINGS");
    await fireEvent.press(screen.getByRole("button", { name: "Connect another" }));
    expect(await screen.findByText("Wear your strap, or turn on your watch's heart rate broadcast.")).toBeTruthy();
  });
});

describe("a workout's own queue of readings (64a-vi): only the person's saved monitor, and never the run's leftovers", () => {
  beforeEach(async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
  });

  it("the worst thing: a stranger's strap, a monitor being tried, and a reading with no heart behind it never reach it", () => {
    const release = holdHeart();
    const workout = heartQueue();
    const now = Date.now();
    strap.send(STRANGER, polar(171), now - 900);
    strap.send(MINE, [16, 0], now - 800);
    strap.send(MINE, polar(120), now - 700);
    expect(workout.take().map((r) => r.bpm)).toEqual([120]);
    // A monitor tried in the box is watched in place of the saved one: nothing it sends is the workout's.
    tryMonitor(STRANGER);
    strap.send(STRANGER, polar(165), now - 300);
    expect(workout.take()).toEqual([]);
    endTry();
    // Round one, T3: the saved monitor itself, tried again in the box, sends nothing the workout keeps while it is tried.
    tryMonitor(MINE);
    strap.send(MINE, polar(126), now - 200);
    expect(workout.take()).toEqual([]);
    endTry();
    strap.send(MINE, polar(124), now - 100);
    expect(workout.take().map((r) => r.bpm)).toEqual([124]);
    workout.close();
    release();
  });

  it("a run and a workout on at once each get every reading", () => {
    const release = holdHeart();
    const workout = heartQueue();
    const now = Date.now();
    strap.send(MINE, polar(130), now - 500);
    strap.send(MINE, polar(131), now - 400);
    expect(takeHeartReadings().map((r) => r.bpm)).toEqual([130, 131]);
    expect(workout.take().map((r) => r.bpm)).toEqual([130, 131]);
    workout.close();
    release();
  });

  it("a closed queue gets nothing more, and Remove empties an open one", () => {
    const release = holdHeart();
    const closed = heartQueue();
    const open = heartQueue();
    closed.close();
    const now = Date.now();
    strap.send(MINE, polar(140), now - 200);
    pullHeart();
    expect(closed.take()).toEqual([]);
    forgetMonitor();
    expect(open.take()).toEqual([]);
    open.close();
    release();
  });
});

// A pause Auto-pause undoes (a phone on wheels, 37j) gives its time back to the run: its heart readings too
// (round one's review, L2: they were dropped while paused, leaving a gap in the run's heart line).
describe("a pause that is undone keeps its heart readings", () => {
  beforeEach(async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
  });

  it("a pram whose phone felt still: every second's heart reading is the run's, the pause undone", async () => {
    const motion = jest.requireMock<{ motion: { send: (at: number, sd: number) => void; reset: () => void } }>("../../src/screens/running/runMotionNative").motion;
    motion.reset();
    const run = await startRun(RAVI.id, randomUUID(), true, Date.now());
    // Five seconds at a time, as Android hands points over: the pause is made in one batch, undone in a later one.
    for (let from = 1; from <= 26; from += 5) {
      for (let i = 0; i < 5; i++) motion.send(run.startedAt + (from + i) * 1000, 0.05);
      await feed(from, 5, () => 120);
    }
    expect(runNow()?.phase).toBe("running");
    expect(runNow()?.pauses).toEqual([]);
    expect(runNow()?.heart.map(([ms]) => ms)).toEqual(Array.from({ length: 30 }, (_, i) => (i + 1) * 1000));
  });
});

// 37n, the bug hunt's C1, C2 and C5: "No signal" with no reason, and nothing to press.
describe("I see why my monitor has no signal, and fix it from that screen", () => {
  const monitor = { id: MINE, name: "Polar H10 9EF6E824" };
  beforeEach(async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor(monitor);
  });

  it("Nearby devices taken back: the box says so with Allow, and once allowed the monitor connects again by itself", async () => {
    await onAndroid(async () => {
      strap.allowed = false;
      await render(<HeartMonitorSheet open monitor={monitor} onClose={() => undefined} />);
      expect(await screen.findByText("Allow Nearby devices to connect your monitor.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Allow" })).toBeTruthy();
      expect(strap.watched).toBeNull();
      strap.allowed = true;
      await waitFor(
        () => {
          expect(strap.watched).toBe(MINE);
          expect(screen.queryByText("Allow Nearby devices to connect your monitor.")).toBeNull();
        },
        { timeout: 6000 },
      );
      strap.send(MINE, polar(118));
      expect(await screen.findByText("118 bpm", {}, { timeout: 3000 })).toBeTruthy();
    });
  }, 15_000);

  // On an iPhone (41e): Bluetooth for KWAZO switched off in its Settings mid-run. The iPhone closes the app when a permission
  // is taken back; opened again, the run goes on (41d) and this is what it shows. Apple's box is not shown twice, so the box
  // opens Settings.
  it("mid-run, Bluetooth taken back: the pill and the big figure say so, and the pill opens the box with Open settings", async () => {
    const s = runServer();
    await openRunning(s);
    await startRunning();
    strap.allowed = false;
    expect(await screen.findByRole("button", { name: "Heart rate: allow bluetooth. Open heart rate monitor" }, { timeout: 3000 })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Numbers" }));
    // The pill and the big Heart rate figure: one answer.
    expect(await screen.findAllByText("Allow Bluetooth", {}, { timeout: 3000 })).toHaveLength(2);
    await fireEvent.press(screen.getByRole("button", { name: "Heart rate: allow bluetooth. Open heart rate monitor" }));
    expect(await screen.findByText("Allow Bluetooth to connect your monitor.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open settings" })).toBeTruthy();
    expect(strap.askCount).toBe(0);
    // During a run the monitor is not changed or removed from here.
    expect(screen.queryByRole("button", { name: "Change monitor" })).toBeNull();
    strap.allowed = true;
    strap.send(MINE, polar(141));
    // With a heart rate the pill is the number again, not a button.
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^Heart rate: / })).toBeNull();
    }, { timeout: 3000 });
  });

  // Round one's L2: an iPhone's name for a monitor is that iPhone's alone, and the file naming it comes to a new iPhone in a
  // backup. That iPhone listens for it and never finds it: the box says so, and what to do, never only Wear it.
  it("on an iPhone that has never connected to the saved monitor: the box says to find it again (41e)", async () => {
    strap.finding = true;
    await render(<HeartMonitorSheet open monitor={monitor} onClose={() => undefined} />);
    expect(await screen.findByText("This iPhone hasn't connected to it before. Press Change monitor and find it again.")).toBeTruthy();
    expect(screen.queryByText("Wear it to connect. Still no signal? Change monitor and find it again.")).toBeNull();
    expect(screen.getByRole("button", { name: "Change monitor" })).toBeTruthy();
    // A heart rate coming in is the monitor working: no such line.
    strap.finding = false;
    strap.send(MINE, polar(101));
    expect(await screen.findByText("101 bpm", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByText(/This iPhone hasn't connected to it before/)).toBeNull();
    await screen.unmount();
    // Android listens for a monitor too (37n), and never says so.
    await onAndroid(async () => {
      strap.finding = true;
      await render(<HeartMonitorSheet open monitor={monitor} onClose={() => undefined} />);
      expect(await screen.findByText("Wear it to connect. Still no signal? Change monitor and find it again.", {}, { timeout: 3000 })).toBeTruthy();
      expect(screen.queryByText(/This iPhone/)).toBeNull();
    });
  });

  it("the run's pill says why there is no heart rate: Bluetooth off, Allow Nearby devices (Allow Bluetooth on an iPhone), Location off; otherwise No signal", async () => {
    const shown = await render(<HeartPill bpm={null} max={null} bluetooth="off" />);
    expect(screen.getByText("Bluetooth off")).toBeTruthy();
    expect(screen.getByLabelText("Heart rate: bluetooth off")).toBeTruthy();
    await shown.rerender(<HeartPill bpm={null} max={null} bluetooth="denied" />);
    expect(screen.getByText("Allow Bluetooth")).toBeTruthy();
    await onAndroid(async () => {
      await shown.rerender(<HeartPill bpm={null} max={null} bluetooth="denied" />);
      expect(screen.getByText("Allow Nearby devices")).toBeTruthy();
    });
    await shown.rerender(<HeartPill bpm={null} max={null} bluetooth="location" />);
    expect(screen.getByText("Location off")).toBeTruthy();
    await shown.rerender(<HeartPill bpm={null} max={null} bluetooth="on" />);
    expect(screen.getByText("No signal")).toBeTruthy();
    await shown.rerender(<HeartPill bpm={131} max={null} bluetooth="off" />);
    expect(screen.getByText("131 bpm")).toBeTruthy();
  });

  it("Android 11 or older with Location off: Location is the reason only while the phone listens for the monitor, never under a heart rate (round one, H1)", async () => {
    strap.locationOff = true;
    await render(<HeartMonitorSheet open monitor={monitor} onClose={() => undefined} />);
    // A monitor Android already knows connects with Location off: no Location line, no Location reason.
    expect(await screen.findByText("No signal")).toBeTruthy();
    expect(screen.queryByText("Turn on Location to connect your monitor.")).toBeNull();
    strap.send(MINE, polar(118));
    expect(await screen.findByText("118 bpm", {}, { timeout: 3000 })).toBeTruthy();
    expect(screen.queryByText("Turn on Location to connect your monitor.")).toBeNull();
    // A monitor the phone must listen for first, with no heart rate: Location is the reason, with its button.
    strap.finding = true;
    expect(await screen.findByText("Location off", {}, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByText("Turn on Location to connect your monitor.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Turn on Location" })).toBeTruthy();
  }, 15_000);

  it("Android 11 or older with Location off: Look for monitors says Turn on Location, opens its setting, and looks once it is on", async () => {
    forgetMonitor();
    strap.locationOff = true;
    const sendIntent = jest.spyOn(Linking, "sendIntent").mockResolvedValue(undefined);
    await render(<HeartMonitorSheet open monitor={null} onClose={() => undefined} />);
    expect(await screen.findByText("Turn on Location to find your monitor.")).toBeTruthy();
    expect(strap.scans).toBe(0);
    await fireEvent.press(screen.getByRole("button", { name: "Turn on Location" }));
    expect(sendIntent).toHaveBeenCalledWith("android.settings.LOCATION_SOURCE_SETTINGS");
    strap.locationOff = false;
    expect(await screen.findByText("Wear your strap, or turn on your watch's heart rate broadcast.", {}, { timeout: 3000 })).toBeTruthy();
    expect(strap.scans).toBe(1);
  });
});

// 37n, the bug hunt's C6 and C9.
describe("a pause keeps what came before it, and says nothing planned after it", () => {
  beforeEach(async () => {
    await loadMonitor(RAVI.id);
    await saveMonitor({ id: MINE, name: "Polar H10 9EF6E824" });
  });

  /** Thirty seconds standing where the last point of `feed(1, 60)` was, in one batch, as Android hands them over. */
  async function standAfterMinute(startedAt: number) {
    const stillAt = 26.1445 + (60 * 3) / 111_132;
    await act(() =>
      takeLocations({ locations: Array.from({ length: 30 }, (_, i) => ({ timestamp: startedAt + (61 + i) * 1000, coords: { latitude: stillAt, longitude: 91.7362, accuracy: 5, speed: 0 } })) }),
    );
  }

  it("the batch that Auto-pauses the run: every heart reading from before the pause is the run's", async () => {
    const run = await startRun(RAVI.id, randomUUID(), true, Date.now());
    await feed(1, 60, () => 140);
    // The readings come in the same batch as the points that pause it.
    for (let s = 61; s <= 90; s++) strap.send(MINE, polar(130), run.startedAt + s * 1000);
    await standAfterMinute(run.startedAt);
    const now = runNow();
    expect(now?.phase).toBe("paused");
    const pausedFrom = now?.pauses[0]?.[0] ?? 0;
    // The pause began inside the batch, after some of its readings.
    expect(pausedFrom).toBeGreaterThan(61_000);
    const before = Array.from({ length: 90 }, (_, i) => (i + 1) * 1000).filter((ms) => ms < pausedFrom);
    expect(now?.heart.map(([ms]) => ms)).toEqual(before);
  });

  it("Pause and Auto-pause each ask the phone's voice to stop a planned line just begun, before the pause is said", async () => {
    const hushed = jest.requireMock<{ voice: { hushed: number[] } }>("../../src/screens/running/runVoiceNative").voice.hushed;
    hushed.length = 0;
    voice.said.length = 0;
    const run = await startRun(RAVI.id, randomUUID(), true, Date.now());
    await feed(1, 60, null);
    await standAfterMinute(run.startedAt);
    expect(runNow()?.phase).toBe("paused");
    expect(hushed).toHaveLength(1);
    expect(voice.said.slice(hushed[0])).toContain("Auto-paused.");
    await feed(91, 10, null);
    expect(runNow()?.phase).toBe("running");
    await act(() => pauseRun());
    expect(hushed).toHaveLength(2);
    expect(voice.said.slice(hushed[1])).toEqual(["Run paused."]);
  });
});
