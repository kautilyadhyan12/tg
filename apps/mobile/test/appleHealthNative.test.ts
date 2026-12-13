import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { APPLE_EVENTS, APPLE_KINDS, type PhoneAppleWhole, type SaveAppRunRequest, type SaveAppWorkoutRequest } from "@app/shared";

// The phone's own hash, as the phone's: Node's here.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: (_algorithm: string, data: Uint8Array) => Promise.resolve(Uint8Array.from(createHash("sha256").update(data).digest()).buffer),
}));

import { appleHealthNative, type AppleNative } from "../src/watch/appleHealthNative";
import { createHealthLink } from "../src/watch/healthLink";
import { createWatchRuns, READ_EXERCISE, type AppRunSent } from "../src/watch/watchSync";
import { createWatchWorkouts, type WorkoutSent } from "../src/watch/workoutSync";

// Runs and gym workouts from Apple Health on an iPhone (ROADMAP Stage 5 41f-i), the phone's side, through the app's real
// code: Apple's answers (as the iPhone's own code hands them over) turned into Health Connect's sessions, read by the
// very sync Android's are read by.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: send somebody's health records to KWAZO without their yes. An iPhone
// app can never take Apple's permission back, and Apple keeps it for the app, not for one person: before a person presses
// Set up, after they press Disconnect, and for another account on the same iPhone, Apple still lets KWAZO read. Only the
// person's own Set up, kept on the phone, may let anything be read. That comes first.

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 13, 12);
const RAVI = "7c0d5b8e-4a1f-4b2c-9d3e-1f2a3b4c5d6e";
const ASHA = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const WATCH = "com.apple.health.81AE7B4D-1C5F-4D8E-9A2B-3F6C7D8E9A0B";

/** A workout as Apple Health holds it: an Apple Watch's run of 32 minutes, `daysAgo` days back, with its route. */
function held(id: string, daysAgo: number, more: Partial<PhoneAppleWhole> = {}): PhoneAppleWhole {
  const start = NOW - daysAgo * DAY;
  return {
    id,
    app: WATCH,
    appName: "Ravi's Apple Watch",
    device: "Watch7,3",
    kind: APPLE_KINDS.running,
    indoor: false,
    startMs: start,
    endMs: start + 32 * 60_000,
    route: true,
    points: Array.from({ length: 120 }, (_, i): [number, number, number, number | null] => [start + i * 15_000, 51.5 + i * 0.0001, -0.12, 5]),
    events: [],
    heart: [[start + 60_000, 142]],
    distance: [],
    kcal: [],
    distanceM: 5000,
    kcalTotal: 330,
    ...more,
  };
}

/** An iPhone: Apple Health holding `workouts`, Apple's box answered or not (`asked`), and every read counted. */
function iPhone(workouts: PhoneAppleWhole[]) {
  const state = { asked: false, asks: 0, lists: 0, reads: [] as string[], opened: 0, workouts, list: null as unknown, whole: new Map<string, unknown>() };
  const apple: AppleNative = {
    status: () => "available",
    ownApp: () => "com.kwazo.app",
    asked: () => Promise.resolve(state.asked),
    ask: () => {
      state.asks += 1;
      state.asked = true;
      return Promise.resolve(true);
    },
    workouts: (fromMs, toMs) => {
      state.lists += 1;
      if (state.list !== null) return Promise.resolve(state.list);
      return Promise.resolve(
        state.workouts.filter((w) => w.startMs >= fromMs && w.startMs <= toMs).map(({ id, app, appName, device, kind, indoor, startMs, endMs, route }) => ({ id, app, appName, device, kind, indoor, startMs, endMs, route })),
      );
    },
    workout: (id) => {
      state.reads.push(id);
      if (state.whole.has(id)) return Promise.resolve(state.whole.get(id));
      return Promise.resolve(state.workouts.find((w) => w.id === id) ?? null);
    },
    openHealth: () => {
      state.opened += 1;
      return true;
    },
  };
  const phone = { state, native: appleHealthNative(apple), files: new Map<string, { text: string | null }>() };
  /** KWAZO closed and opened again on this iPhone: its own code starts afresh over the same Apple Health. */
  const reopen = () => {
    phone.native = appleHealthNative(apple);
  };
  return Object.assign(phone, { reopen });
}

/** A person's file on the phone, kept between opens of the app. */
function fileOf(p: ReturnType<typeof iPhone>, name: string) {
  const kept = p.files.get(name) ?? { text: null };
  p.files.set(name, kept);
  return {
    read: () => Promise.resolve(kept.text),
    write: (t: string) => {
      kept.text = t;
      return Promise.resolve();
    },
  };
}

/** KWAZO opened by `userId` on this iPhone: their set up, their runs and their gym workouts, and what reached the server. */
async function open(p: ReturnType<typeof iPhone>, userId: string) {
  const runs: SaveAppRunRequest[] = [];
  const workouts: SaveAppWorkoutRequest[] = [];
  const link = createHealthLink({ userId, native: p.native, store: fileOf(p, `health-connect-${userId}`) });
  const watch = createWatchRuns({
    userId,
    native: p.native,
    store: fileOf(p, `watch-runs-${userId}`),
    send: (run): Promise<AppRunSent> => {
      runs.push(run);
      return Promise.resolve({ kind: "added" });
    },
    sendMap: () => Promise.resolve({ kind: "added" }),
    now: () => NOW,
    nameByHour: () => "Morning Run",
    timeZone: () => "Europe/London",
    link,
    storeName: "Apple Health",
  });
  const gym = createWatchWorkouts({
    userId,
    native: p.native,
    store: fileOf(p, `watch-workouts-${userId}`),
    send: (w): Promise<WorkoutSent> => {
      workouts.push(w);
      return Promise.resolve({ kind: "added" });
    },
    now: () => NOW,
    timeZone: () => "Europe/London",
    link,
  });
  await link.start();
  await watch.start();
  /** Everything the app reads when it opens or comes back, as "Check now" does. */
  const look = async () => {
    await watch.bring(true);
    await gym.read(true);
  };
  return { link, watch, gym, runs, workouts, look };
}

describe("the worst thing: somebody's health records sent without their yes", () => {
  it("Apple already lets KWAZO read, and the person never pressed Set up: nothing is read from Apple Health, nothing sent", async () => {
    const p = iPhone([held("run-1", 2), held("lift-1", 1, { kind: APPLE_KINDS.traditionalStrengthTraining, app: "com.strava.stravaride", appName: "Strava", route: false, points: [] })]);
    p.state.asked = true;
    const ravi = await open(p, RAVI);
    await ravi.look();
    expect(ravi.watch.view().phase).toBe("off");
    expect([p.state.lists, p.state.reads.length, ravi.runs.length, ravi.workouts.length]).toEqual([0, 0, 0, 0]);
  });

  it("after Disconnect Apple keeps KWAZO's permission, and nothing more is read or sent, then or after the app is opened again", async () => {
    const p = iPhone([held("run-1", 2)]);
    const first = await open(p, RAVI);
    expect(await first.link.setUp()).toBe("on");
    await first.look();
    expect(first.runs.map((r) => r.name)).toEqual(["Morning Run"]);
    await first.link.disconnect();
    // Apple still lets the app read: an iPhone app cannot take it back.
    expect(p.state.asked).toBe(true);
    p.state.workouts.push(held("run-2", 0.5), held("lift-2", 0.4, { kind: APPLE_KINDS.highIntensityIntervalTraining, route: false, points: [] }));
    const listsBefore = p.state.lists;
    const readsBefore = p.state.reads.length;
    await first.look();
    expect(first.watch.view().phase).toBe("off");
    const again = await open(p, RAVI);
    await again.look();
    expect([p.state.lists - listsBefore, p.state.reads.length - readsBefore]).toEqual([0, 0]);
    expect([first.runs.length, first.workouts.length, again.runs.length, again.workouts.length]).toEqual([1, 0, 0, 0]);
  });

  it("another account on the same iPhone: Ravi's yes lets Apple answer, and nothing is read for Asha until she sets up herself", async () => {
    const p = iPhone([held("run-1", 2)]);
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    const lists = p.state.lists;
    const asha = await open(p, ASHA);
    await asha.look();
    expect(asha.watch.view().phase).toBe("off");
    expect([p.state.lists - lists, asha.runs.length, asha.workouts.length]).toEqual([0, 0, 0]);
    expect(await asha.link.setUp()).toBe("on");
    await asha.look();
    // Apple's box was answered once, by Ravi: her Set up is her own yes all the same.
    expect(p.state.asks).toBe(2);
    expect(asha.runs.length).toBe(1);
  });
});

describe("what comes in from Apple Health, through the app's own sync", () => {
  it("an Apple Watch run and a gym workout come in; a walk, a swim and an outdoor ride are never read whole nor sent", async () => {
    const p = iPhone([
      held("run-1", 3),
      held("lift-1", 2, { kind: APPLE_KINDS.functionalStrengthTraining, app: "com.strava.stravaride", appName: "Strava", device: "iPhone17,1", route: false, points: [], distanceM: null }),
      held("walk-1", 2.5, { kind: APPLE_KINDS.walking }),
      held("swim-1", 1.5, { kind: APPLE_KINDS.swimming, route: false, points: [] }),
      held("ride-1", 1, { kind: APPLE_KINDS.cycling, indoor: false }),
    ]);
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    expect(p.state.reads.sort()).toEqual(["lift-1", "run-1"]);
    expect(ravi.runs).toHaveLength(1);
    const run = ravi.runs[0];
    // Apple's own watch is sent as Apple's: never the watch's own id, nor the name Ravi gave it.
    expect(run?.app).toEqual({ id: "com.apple.health", name: "Apple Watch" });
    expect(JSON.stringify(run)).not.toMatch(/81AE7B4D|Ravi's/);
    expect(run?.points.length).toBeGreaterThan(100);
    expect(run?.distanceM).toBe(5000);
    expect(ravi.workouts.map((w) => [w.kind, w.name, w.app.id, w.app.name])).toEqual([[70, "Functional strength training", "com.strava.stravaride", "Strava"]]);
  });

  it("a run's pauses come in as the run's pauses", async () => {
    const start = NOW - 2 * DAY;
    const p = iPhone([held("run-1", 2, { events: [[APPLE_EVENTS.motionPaused, start + 5 * 60_000, start + 5 * 60_000], [APPLE_EVENTS.motionResumed, start + 7 * 60_000, start + 7 * 60_000]] })]);
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    expect(ravi.runs[0]?.pauses).toEqual([[5 * 60_000, 7 * 60_000]]);
  });

  it("Apple's box not yet answered for a person who is set up: runs are not allowed, and Allow shows Apple's box", async () => {
    const p = iPhone([held("run-1", 2)]);
    const first = await open(p, RAVI);
    await first.link.setUp();
    // As if Apple forgot its answer (a new iPhone from a backup, KWAZO's files with it): asked again before anything is read.
    p.state.asked = false;
    p.reopen();
    const ravi = await open(p, RAVI);
    await ravi.watch.recheck();
    expect(ravi.watch.view().phase).toBe("blocked");
    expect(await ravi.watch.allow()).toBe("on");
    expect(p.state.asks).toBe(2);
  });

  it("a list Apple Health hands over that cannot be read is a look cut short, never 'No new runs.'", async () => {
    const p = iPhone([held("run-1", 2)]);
    p.state.list = [{ id: "run-1", kind: "running" }];
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    expect(ravi.watch.view().stopped).toBe(true);
    expect(ravi.runs).toEqual([]);
  });

  it("a workout that cannot be read is said once, naming Apple Health, and never sent", async () => {
    const p = iPhone([held("run-1", 2)]);
    p.state.whole.set("run-1", { id: "run-1", kind: 37 });
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    expect(ravi.watch.view().notBrought.map((n) => [n.id, n.message])).toEqual([["run-1", "This run couldn't be read from Apple Health."]]);
    expect(ravi.runs).toEqual([]);
  });
});

// The large pretend iPhone's walk, 2026-12-13 (run 49122053692): Apple's box answered with every switch on, and KWAZO then
// said "To set up, allow Workouts in Apple Health." Apple had not yet recorded the answer when the app asked it at once
// whether its box had been answered: a slow iPhone tells a person who said yes that they said no.
describe("Apple's box answered on a slow iPhone", () => {
  it("Set up is on as soon as Apple's box is answered, though Apple says so a moment late; runs come in", async () => {
    const p = iPhone([held("run-1", 2)]);
    let recorded = false;
    const apple = {
      status: () => "available",
      ownApp: () => "com.kwazo.app",
      // Apple's record of the answer lands only after the box's own answer has come back.
      asked: () => Promise.resolve(recorded),
      ask: () => {
        setTimeout(() => {
          recorded = true;
        }, 50);
        return Promise.resolve(true);
      },
      workouts: () => Promise.resolve(p.state.workouts.map(({ id, app, appName, device, kind, indoor, startMs, endMs, route }) => ({ id, app, appName, device, kind, indoor, startMs, endMs, route }))),
      workout: (id: string) => Promise.resolve(p.state.workouts.find((w) => w.id === id) ?? null),
      openHealth: () => true,
    };
    const slow = { ...p, native: appleHealthNative(apple) };
    const ravi = await open(slow, RAVI);
    expect(await ravi.link.setUp()).toBe("on");
    await ravi.look();
    expect(ravi.watch.view().phase).toBe("on");
    expect(ravi.runs).toHaveLength(1);
  });

  it("a box Apple could not show (its answer false) is still asked about, never taken as answered", async () => {
    const native = appleHealthNative({
      status: () => "available",
      ownApp: () => "com.kwazo.app",
      asked: () => Promise.resolve(false),
      ask: () => Promise.resolve(false),
      workouts: () => Promise.resolve([]),
      workout: () => Promise.resolve(null),
      openHealth: () => true,
    });
    expect(await native?.askAll()).toEqual([]);
    expect(await native?.granted()).toEqual([]);
  });
});

describe("Apple Health as the app's one HealthNative", () => {
  it("says what Apple's box was answered for, never more; reads no steps or weight until 41f-ii; asks no route run by run", async () => {
    const p = iPhone([]);
    const native = p.native;
    if (native === null) throw new Error("no Apple Health");
    expect(await native.granted()).toEqual([]);
    expect(await native.askAll()).toEqual([READ_EXERCISE]);
    expect(await native.granted()).toEqual([READ_EXERCISE]);
    expect([native.stepsStatus(), native.weightStatus?.()]).toEqual(["none", "none"]);
    expect([await native.stepDays(7), await native.weighIns(0, NOW), await native.askRoute("run-1")]).toEqual([null, null, null]);
    expect(native.disconnectPending()).toBe(false);
  });

  it("Disconnect asks Apple for nothing (it cannot take its permission back); Open Apple Health opens Apple's Health app", async () => {
    const p = iPhone([]);
    p.state.asked = true;
    expect(await p.native?.disconnect()).toBe(true);
    expect(p.state.asked).toBe(true);
    expect(p.native?.openSettings()).toBe(true);
    expect(p.state.opened).toBe(1);
  });

  it("a copy of the app with no Apple Health code is a phone with nothing to connect", () => {
    expect(appleHealthNative(null)).toBeNull();
  });
});
