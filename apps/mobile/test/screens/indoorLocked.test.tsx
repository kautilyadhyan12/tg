import { RUN_MAX_ELAPSED_MS } from "@app/shared";
import {
  RUN_NOTIFICATION,
  finishRun,
  forgetRun,
  loadRun,
  pauseRun,
  phoneRunFiles,
  resetRecorder,
  resumeRun,
  runNow,
  startRun,
  takeSteps,
  type LiveRun,
} from "../../src/screens/running/recorder";
import { endRunAtLeaving, handOverOthersRun } from "../../src/screens/running/runLeaving";
import { colours } from "../../src/look/colours";

// An indoor run goes on with the screen locked (ROADMAP Stage 5 item 37q-ii-b). With the screen off Android stops the app's
// timers, so the indoor run's look at the steps four times a second stopped with them, and the phone closed the app within
// minutes: an indoor run asks for no location, so it had no service of expo-location's to keep it. The app's own service
// (modules/run-service, its stand-in in setup.js) shows the run's notification, keeps the phone working, and hands the
// app a beat once a second; each beat is a look. Driven through the recorder, with the counter's and the service's
// stand-ins. The worst thing: the phone still recording, awake under a notification that never goes, after the run is over.

interface Service {
  on: boolean;
  tries: number;
  starts: number;
  stops: number;
  shown: { title: string; body: string; colour: string }[];
  listeners: (() => void)[];
  refuses: boolean;
  missing: boolean;
  fails: boolean;
  beat: () => void;
  reset: () => void;
}
interface Motion {
  stepTo: (at: number, total: number) => void;
  reset: () => void;
}
interface Voice {
  said: string[];
}
const service = jest.requireMock<{ service: Service }>("../../src/screens/running/runServiceNative").service;
const motion = jest.requireMock<{ motion: Motion }>("../../src/screens/running/runMotionNative").motion;
const voice = jest.requireMock<{ voice: Voice }>("../../src/screens/running/runVoiceNative").voice;
const location = jest.requireMock<{ state: Record<string, unknown> }>("expo-location").state;

const ME = "5f0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6b";
const OTHER = "0b7a6c1e-2d3f-4a5b-8c9d-0e1f2a3b4c5d";
const RUN_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const FILES = ["run-now.json", "run-now.next.json", "run-now-0.json", "run-now-heart-0.json", "run-now-motion-0.json", "run-now-steps-0.json", "run-now-steps-1.json", "run-settings.json"];
const BASIS = { heightCm: 175, factor: 1 };
/** A fixed morning, so a test's clock is its own (`Date.now` is set to it where a beat reads the time). */
const T0 = Date.UTC(2026, 10, 28, 7, 0, 0);

const realSetInterval = global.setInterval;
/** The run's four looks a second, caught and never run by themselves: the screen is off unless a test runs one. */
let looks: (() => void)[] = [];

beforeEach(() => {
  // With the screen off the app's timers stop (React Native's run only while the app is in front), so the four looks a
  // second never come; every other timer runs as it would.
  looks = [];
  jest.spyOn(global, "setInterval").mockImplementation((handler: () => void, ms?: number) => {
    if (ms !== 250) return realSetInterval(handler, ms);
    looks.push(handler);
    return 0 as unknown as ReturnType<typeof setInterval>;
  });
  for (const name of FILES) phoneRunFiles.remove(name);
  Object.assign(location, { services: true, granted: true, canAskAgain: true, accuracy: "fine", asked: 0, started: [], running: false, acceptsTurnOn: true, refusesStart: false });
  motion.reset();
  service.reset();
  resetRecorder();
  service.reset();
});
afterEach(() => {
  resetRecorder();
  jest.restoreAllMocks();
});

async function startIndoor(stepsOff = false, t0 = T0, who = ME): Promise<LiveRun> {
  const run = await startRun(who, RUN_ID, true, t0, null, { basis: BASIS, stepsOff });
  if (!stepsOff) {
    motion.stepTo(t0, 8016);
    await takeSteps(t0);
  }
  return run;
}

function going(): LiveRun {
  const run = runNow();
  if (run === null) throw new Error("no run");
  return run;
}

/** Nothing of the run's service is left: not running, and nobody listening to its beat. */
function nothingLeft() {
  expect(service.on).toBe(false);
  expect(service.listeners).toHaveLength(0);
}

/** The phone's clock read by a beat (it reads `Date.now`, as Android hands it no time). */
function clockAt(ms: number) {
  jest.spyOn(Date, "now").mockReturnValue(ms);
}

/** One beat at `ms` on the phone's clock, and its look waited for (it runs on its own, as Android's beat does). */
async function beatAt(ms: number) {
  clockAt(ms);
  service.beat();
  await new Promise((done) => {
    setTimeout(done, 0);
  });
}

describe("the worst thing: the phone still recording after the run is over", () => {
  it("an indoor Go starts the run's service with the outdoor run's notification; an outdoor Go never does", async () => {
    await startRun(ME, RUN_ID, true, T0);
    expect(service.starts).toBe(0);
    expect(service.listeners).toHaveLength(0);
    await finishRun(T0 + 60_000);
    await forgetRun();
    await startIndoor();
    expect(service.on).toBe(true);
    expect(service.listeners).toHaveLength(1);
    expect(service.shown).toEqual([{ title: "Recording your run", body: "Tap to open your run.", colour: colours.orange }]);
    expect(RUN_NOTIFICATION).toEqual({ title: "Recording your run", body: "Tap to open your run." });
  });

  // Every way an indoor run ends, from every state it can be in: the service stops, its beat is let go, and a beat that
  // comes after (Android's last, on its way) changes nothing and says nothing.
  const ENDS: readonly (readonly [string, () => Promise<void>])[] = [
    ["Finish", async () => {
      await finishRun(T0 + 120_000);
    }],
    ["Finish, then Discard", async () => {
      await finishRun(T0 + 120_000);
      await forgetRun();
    }],
    ["Discard without Finish (the app's own throw-away)", async () => {
      await forgetRun();
    }],
    ["signed out by their own Sign out, or by the server", async () => {
      await endRunAtLeaving(ME, "out", () => Promise.resolve(true), T0 + 120_000);
    }],
    ["signed out with the run kept on the phone (the outbox full)", async () => {
      await endRunAtLeaving(ME, "out", () => Promise.resolve(false), T0 + 120_000);
    }],
    ["the account deleted", async () => {
      await endRunAtLeaving(ME, "deleted", null, T0 + 120_000);
    }],
    ["somebody else signed in on the phone", async () => {
      await handOverOthersRun(OTHER, () => () => Promise.resolve(true), T0 + 120_000);
    }],
    ["the day's limit reached, found at a beat with the screen off", async () => {
      await beatAt(T0 + RUN_MAX_ELAPSED_MS);
      expect(runNow()?.phase).toBe("finished");
    }],
  ];
  const STATES: readonly (readonly [string, () => Promise<void>])[] = [
    ["running", async () => {}],
    ["paused by the person", async () => {
      await pauseRun(T0 + 30_000);
    }],
    ["Auto-paused", async () => {
      motion.stepTo(T0 + 20_000, 8056);
      await takeSteps(T0 + 20_000);
      await takeSteps(T0 + 31_000);
      expect(going().phase).toBe("paused");
      expect(going().pausedByPerson).toBe(false);
    }],
    ["resumed after a pause", async () => {
      await pauseRun(T0 + 30_000);
      await resumeRun(T0 + 40_000);
    }],
  ];
  const rows = STATES.flatMap(([state, before]) => ENDS.map(([end, how]) => [`${state}, then ${end}`, before, how] as const));

  it.each(rows)("%s: the service stops and nothing listens to its beat", async (_name, before, how) => {
    await startIndoor();
    expect(service.on).toBe(true);
    // The beat as it was heard while the run went on: Android's last one may still be on its way after the end.
    const heard = service.listeners[0];
    if (heard === undefined) throw new Error("no beat heard");
    await before();
    await how();
    nothingLeft();
    expect(service.stops).toBeGreaterThan(0);
    const said = voice.said.length;
    const after = runNow();
    const kept = after === null ? null : JSON.stringify(after);
    // A late beat, and a step with it (round one, T2): it looks at nothing, keeps nothing and says nothing.
    motion.stepTo(T0 + 199_000, 9000);
    clockAt(T0 + 200_000);
    heard();
    await new Promise((done) => {
      setTimeout(done, 0);
    });
    expect(voice.said.length).toBe(said);
    expect(runNow()).toBe(after);
    expect(after === null ? null : JSON.stringify(after)).toBe(kept);
  });

  it("a run started without steps (Physical activity refused) has the service too, and Finish stops it", async () => {
    await startIndoor(true);
    expect(going().indoor?.stepsOff).toBe(true);
    expect(service.on).toBe(true);
    await finishRun(T0 + 60_000);
    nothingLeft();
  });

  it("the app opened again on an indoor run going on starts the service again; on a finished one, never", async () => {
    await startIndoor();
    // The app's code gone and back (Android closed it): the run kept on the phone is read again.
    resetRecorder();
    nothingLeft();
    service.reset();
    const kept = await loadRun();
    expect(kept?.indoor).toBeTruthy();
    expect(service.on).toBe(true);
    expect(service.listeners).toHaveLength(1);
    await finishRun(T0 + 60_000);
    resetRecorder();
    service.reset();
    const finished = await loadRun();
    expect(finished?.phase).toBe("finished");
    expect(service.starts).toBe(0);
    nothingLeft();
  });

  it("the app opened again on another person's indoor run hands it over, and the service it started is stopped", async () => {
    await startIndoor(false, T0, OTHER);
    resetRecorder();
    service.reset();
    await handOverOthersRun(ME, () => () => Promise.resolve(true), T0 + 60_000);
    nothingLeft();
    expect(runNow()).toBeNull();
  });

  it("an outdoor run's Finish touches no service of the indoor run's", async () => {
    await startRun(ME, RUN_ID, true, T0);
    await finishRun(T0 + 60_000);
    expect(service.starts).toBe(0);
    nothingLeft();
  });
});

describe("with the screen off, each beat is a look", () => {
  /** Walking two steps a second for `walkS` seconds, then standing `standS`, then walking `againS`: the counter hands a
   *  reading over each second; looked at by `look` once a second. */
  async function goThrough(look: (at: number) => Promise<void>, walkS: number, standS: number, againS: number): Promise<void> {
    let total = 8016;
    let s = 0;
    const second = async (walking: boolean) => {
      s += 1;
      const at = T0 + s * 1000;
      if (walking) {
        total += 2;
        motion.stepTo(at, total);
      }
      await look(at);
    };
    for (let i = 0; i < walkS; i++) await second(true);
    for (let i = 0; i < standS; i++) await second(false);
    for (let i = 0; i < againS; i++) await second(true);
  }

  async function runOf(look: (at: number) => Promise<void>): Promise<{ run: LiveRun; said: string[] }> {
    voice.said.length = 0;
    await startIndoor();
    voice.said.length = 0;
    // 700 s walking (1,400 steps, past a kilometre at 0.43 of 1.75 m a step), 15 s standing, 10 s walking.
    await goThrough(look, 700, 15, 10);
    return { run: going(), said: [...voice.said] };
  }

  it("the steps, Auto-pause and its words, the clock starting again and a kilometre's words, as the screen-on looks give", async () => {
    const lookedAt = await runOf((at) => takeSteps(at));
    resetRecorder();
    for (const name of FILES) phoneRunFiles.remove(name);
    motion.reset();
    service.reset();

    const beaten = await runOf(beatAt);
    expect(beaten.run.indoor?.steps).toBe(1420);
    expect(beaten.run.indoor?.counts).toEqual(lookedAt.run.indoor?.counts);
    expect(beaten.run.pauses).toEqual(lookedAt.run.pauses);
    // Ten seconds after the last step, the clock stopped; the first step after the stand started it again.
    expect(beaten.run.pauses).toEqual([[710_000, 716_000]]);
    expect(beaten.run.phase).toBe("running");
    expect(beaten.said).toEqual(lookedAt.said);
    expect(beaten.said).toContain("Auto-paused.");
    expect(beaten.said.some((line) => line.startsWith("1 kilometre."))).toBe(true);
  }, 60_000);

  it("a beat and the look in front at the same moment (the screen coming on) give what one look gives (round one)", async () => {
    const lookedAt = await runOf((at) => takeSteps(at));
    resetRecorder();
    for (const name of FILES) phoneRunFiles.remove(name);
    motion.reset();
    service.reset();
    looks = [];
    const both = await runOf(async (at) => {
      clockAt(at);
      const look = looks[0];
      if (look === undefined) throw new Error("no look");
      // Neither waited for: the beat, then the look in front, then the look again.
      service.beat();
      look();
      look();
      await new Promise((done) => {
        setTimeout(done, 0);
      });
    });
    expect(both.run.indoor?.counts).toEqual(lookedAt.run.indoor?.counts);
    expect(both.run.pauses).toEqual(lookedAt.run.pauses);
    expect(both.said).toEqual(lookedAt.said);
  }, 60_000);

  it("with neither a beat nor a timer (the app before this job, screen off), the run sees no step until a beat", async () => {
    await startIndoor();
    for (let s = 1; s <= 60; s++) motion.stepTo(T0 + s * 1000, 8016 + 2 * s);
    await new Promise((done) => {
      setTimeout(done, 0);
    });
    expect(going().indoor?.steps).toBe(0);
    // One beat takes all of them in, each at its own time.
    await beatAt(T0 + 61_000);
    expect(going().indoor?.steps).toBe(120);
    expect(going().indoor?.counts.at(-1)?.[0]).toBe(60_000);
  });
});

describe("a phone that cannot run the service records the run as before", () => {
  it("Android refused the start (the app opened for a notification): asked again from the look in front, at most once a second", async () => {
    service.refuses = true;
    clockAt(T0);
    await startIndoor();
    expect(service.on).toBe(false);
    expect(service.starts).toBe(1);
    expect(service.listeners).toHaveLength(1);
    const look = looks[0];
    if (look === undefined) throw new Error("no look");
    // Still refused (round one, L2): the look four times a second asks at most once a second, never at each look.
    for (const ms of [250, 500, 750]) {
      clockAt(T0 + ms);
      look();
    }
    expect(service.starts).toBe(1);
    clockAt(T0 + 1_000);
    look();
    expect(service.starts).toBe(2);
    for (const ms of [1_250, 1_500, 1_750]) {
      clockAt(T0 + ms);
      look();
    }
    expect(service.starts).toBe(2);
    // The app in front: Android takes it.
    service.refuses = false;
    clockAt(T0 + 2_000);
    look();
    expect(service.on).toBe(true);
    expect(service.starts).toBe(3);
    // Started once: the next looks do not start it again.
    clockAt(T0 + 5_000);
    look();
    expect(service.starts).toBe(3);
    expect(service.listeners).toHaveLength(1);
    await finishRun(T0 + 60_000);
    nothingLeft();
  });

  it("no such code on the phone (an iPhone, a copy built before it): the run records its steps while the app is in front", async () => {
    service.missing = true;
    await startIndoor();
    motion.stepTo(T0 + 1_000, 8018);
    await takeSteps(T0 + 1_000);
    expect(going().indoor?.steps).toBe(2);
    await finishRun(T0 + 60_000);
    expect(going().phase).toBe("finished");
  });

  it("the phone's code throws: the run records, and the service is not asked again", async () => {
    service.fails = true;
    clockAt(T0);
    await startIndoor();
    expect(service.tries).toBe(1);
    const look = looks[0];
    if (look === undefined) throw new Error("no look");
    // The look in front, seconds apart (round one, T1): never asked again for this run.
    for (let s = 1; s <= 5; s++) {
      clockAt(T0 + s * 1000);
      look();
    }
    expect(service.tries).toBe(1);
    motion.stepTo(T0 + 6_000, 8018);
    await takeSteps(T0 + 6_000);
    expect(going().indoor?.steps).toBe(2);
    await finishRun(T0 + 60_000);
    expect(going().phase).toBe("finished");
    expect(service.starts).toBe(0);
  });
});
