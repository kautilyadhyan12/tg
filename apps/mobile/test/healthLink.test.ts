import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { SaveAppRunRequest, StepDaysRequest } from "@app/shared";

// The phone's own hash, as the phone's: Node's here.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: (_algorithm: string, data: Uint8Array) => Promise.resolve(Uint8Array.from(createHash("sha256").update(data).digest()).buffer),
}));

// One Set up for Google Health Connect (ROADMAP Stage 5 item 40b; Kd, 2026-12-04, `rulings/2026-12-03-40b.md`): one Set up
// turns on runs and steps, wherever it is pressed; one Disconnect stops both, wherever it is pressed.
// THE WORST THING THIS COULD DO TO A REAL PERSON: one person's runs or steps handed to another on a phone they share.
// Android lets the APP read Health Connect, not a person, and one Set up now opens more at once: somebody who signs in
// after another must see and send nothing until they set it up themselves. That comes first.
import { createHealthLink, type HealthLink } from "../src/watch/healthLink";
import type { HealthNative } from "../src/watch/healthNative";
import { READ_STEPS, createSteps, type StepsSent } from "../src/watch/stepsSync";
import { READ_EXERCISE, createWatchRuns, type AppRunSent, type MapSent } from "../src/watch/watchSync";
import { READ_WEIGHT, createWeighIns } from "../src/watch/weightSync";

const RAVI = "7b0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6a";
const ASHA = "3e9d1f20-8c4b-4a7e-b5d6-0f1e2d3c4b5a";
const GARMIN = "com.garmin.android.apps.connectmobile";
const DAY = 86_400_000;
const NOW = new Date(2026, 11, 3, 9, 0).getTime();
const RUNS = [READ_EXERCISE, "android.permission.health.READ_DISTANCE", "android.permission.health.READ_HEART_RATE"];

/** Health Connect on the phone as a test says: what Set up's one box allows, what each kind's own box allows, the runs
 *  and the day totals in it, and what was asked. */
function phone() {
  const run = { id: "hc-1", app: GARMIN, appName: "Garmin Connect", type: 56, title: null, startMs: NOW - DAY, endMs: NOW - DAY + 30 * 60_000, route: "none" };
  const state = {
    granted: [] as string[],
    allAllows: [...RUNS, READ_STEPS],
    runsAllows: RUNS,
    stepsAllows: [READ_STEPS],
    weightAllows: [READ_WEIGHT],
    asked: [] as ("all" | "runs" | "steps" | "weight")[],
    listed: 0,
    stepReads: 0,
    disconnects: 0,
    /** A Disconnect Android has not finished: it takes the permissions back when KWAZO closes (Android 14 and later). */
    pending: false,
  };
  const allow = (kind: "all" | "runs" | "steps" | "weight", given: string[]) => {
    state.asked.push(kind);
    state.granted = [...new Set([...state.granted, ...given])];
    return Promise.resolve(given);
  };
  const native: HealthNative = {
    status: () => "available",
    ownApp: () => "com.kwazo.app",
    granted: () => Promise.resolve(state.granted),
    askAll: () => allow("all", state.allAllows),
    ask: () => allow("runs", state.runsAllows),
    askSteps: () => allow("steps", state.stepsAllows),
    askWeight: () => allow("weight", state.weightAllows),
    weighIns: () => Promise.resolve(state.granted.includes(READ_WEIGHT) ? [] : null),
    sessions: () => {
      state.listed += 1;
      return Promise.resolve(state.granted.includes(READ_EXERCISE) ? [run] : []);
    },
    session: () => Promise.resolve({ ...run, points: [], segments: [], heart: [], distance: [[run.startMs, run.endMs, 5000]], kcal: [] }),
    askRoute: () => Promise.resolve(null),
    disconnect: () => {
      state.disconnects += 1;
      state.granted = [];
      return Promise.resolve(true);
    },
    disconnectPending: () => state.pending,
    openSettings: () => true,
    openStore: () => true,
    setPrivacyUrl: () => true,
    stepsStatus: () => "available",
    stepDays: () => {
      state.stepReads += 1;
      return Promise.resolve(state.granted.includes(READ_STEPS) ? [["2026-12-03", 6240]] : null);
    },
  };
  return { state, native };
}

function memory(text: string | null = null) {
  const file = { text };
  return {
    file,
    store: {
      read: () => Promise.resolve(file.text),
      write: (t: string) => {
        file.text = t;
        return Promise.resolve();
      },
    },
  };
}

/** One person signed in on the phone: their set up, their runs and their steps, each from files of their own, and what
 *  each sent to the server as them. */
function personOn(p: ReturnType<typeof phone>, userId: string, linkFile = memory(), before?: () => Promise<boolean>) {
  const link = createHealthLink({ userId, native: p.native, store: linkFile.store, ...(before === undefined ? {} : { before }) });
  const runsSent: SaveAppRunRequest[] = [];
  const stepsSent: StepDaysRequest[] = [];
  const watch = createWatchRuns({
    userId,
    native: p.native,
    store: memory().store,
    send: (run): Promise<AppRunSent> => {
      runsSent.push(run);
      return Promise.resolve({ kind: "added" });
    },
    sendMap: (): Promise<MapSent> => Promise.resolve({ kind: "added" }),
    now: () => NOW,
    nameByHour: () => "Morning Run",
    timeZone: () => "Asia/Kolkata",
    link,
  });
  const steps = createSteps({
    native: p.native,
    store: memory().store,
    send: (body): Promise<StepsSent> => {
      stepsSent.push(body);
      return Promise.resolve({ kind: "sent" });
    },
    now: () => NOW,
    timeZone: () => "Asia/Kolkata",
    link,
  });
  const start = async () => {
    await Promise.all([watch.start(), steps.start()]);
  };
  const stop = () => {
    watch.stop();
    steps.stop();
    link.stop();
  };
  return { link, linkFile, watch, steps, runsSent, stepsSent, start, stop };
}

/** Where runs and steps stand for this person. */
const phases = (one: ReturnType<typeof personOn>) => [one.watch.view().phase, one.steps.view().phase];

describe("the worst thing: one person's runs or steps handed to another on a phone they share", () => {
  it("Ravi sets up once; Asha signs in on the same phone: Android still lets the app read, and none of his runs or steps is read, shown or sent for her", async () => {
    const p = phone();
    const ravi = personOn(p, RAVI);
    await ravi.start();
    expect(await ravi.steps.connect()).toBe("on");
    await vi.waitFor(() => {
      expect(ravi.runsSent).toHaveLength(1);
    });
    expect(ravi.stepsSent).toHaveLength(1);
    ravi.stop();

    // Ravi signs out; Asha signs in. Android's permissions are the app's, and still given.
    expect(p.state.granted).toEqual(expect.arrayContaining([READ_EXERCISE, READ_STEPS]));
    const asha = personOn(p, ASHA);
    await asha.start();
    expect(phases(asha)).toEqual(["off", "off"]);
    expect(asha.steps.view().days).toBeNull();
    const before = { listed: p.state.listed, stepReads: p.state.stepReads };
    expect(await asha.watch.bring(true)).toBeNull();
    await asha.steps.read(true);
    expect({ listed: p.state.listed, stepReads: p.state.stepReads }).toEqual(before);
    expect(asha.runsSent).toEqual([]);
    expect(asha.stepsSent).toEqual([]);
    expect(asha.linkFile.file.text).toBeNull();
  });

  it("Ravi's Disconnect takes back Android's permissions for every account on the phone: Asha, set up herself, reads nothing and is asked to allow again", async () => {
    const p = phone();
    const asha = personOn(p, ASHA);
    await asha.start();
    await asha.watch.connect();
    asha.stop();
    const ravi = personOn(p, RAVI);
    await ravi.start();
    await ravi.watch.connect();
    await ravi.link.disconnect();
    ravi.stop();

    const ashaAgain = personOn(p, ASHA, asha.linkFile);
    await ashaAgain.start();
    expect(phases(ashaAgain)).toEqual(["blocked", "blocked"]);
    const before = { listed: p.state.listed, stepReads: p.state.stepReads };
    expect(await ashaAgain.watch.bring(true)).toBeNull();
    await ashaAgain.steps.read(true);
    expect({ listed: p.state.listed, stepReads: p.state.stepReads }).toEqual(before);
  });

  it("signed out while Android's box was up: nothing is kept for them, and nothing is read", async () => {
    const p = phone();
    let answer: (given: string[]) => void = () => undefined;
    p.native.askAll = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    const ravi = personOn(p, RAVI);
    await ravi.start();
    const pressed = ravi.steps.connect();
    await new Promise((resolve) => setTimeout(resolve, 0));
    ravi.stop();
    p.state.granted = [...RUNS, READ_STEPS];
    answer([...RUNS, READ_STEPS]);
    expect(await pressed).toBe("refused");
    expect(ravi.linkFile.file.text).toBeNull();
    expect(ravi.runsSent).toEqual([]);
    expect(ravi.stepsSent).toEqual([]);
  });
});

describe("one Set up, wherever it is pressed", () => {
  it("Set up in the Steps box asks Android once, for runs and steps; the runs come in too, with no second Set up", async () => {
    const p = phone();
    const ravi = personOn(p, RAVI);
    await ravi.start();
    expect(phases(ravi)).toEqual(["off", "off"]);
    expect(await ravi.steps.connect()).toBe("on");
    expect(p.state.asked).toEqual(["all"]);
    await vi.waitFor(() => {
      expect(ravi.watch.view().phase).toBe("on");
      expect(ravi.runsSent).toHaveLength(1);
    });
    expect(ravi.steps.view().days).toEqual([["2026-12-03", 6240]]);
    expect(JSON.parse(ravi.linkFile.file.text ?? "")).toEqual({ version: 1, connected: true, weightAsked: true });
  });

  it("Set up in Runs from a watch turns steps on too", async () => {
    const p = phone();
    const ravi = personOn(p, RAVI);
    await ravi.start();
    expect(await ravi.watch.connect()).toBe("on");
    expect(p.state.asked).toEqual(["all"]);
    await vi.waitFor(() => {
      expect(ravi.steps.view().days).toEqual([["2026-12-03", 6240]]);
    });
    expect(phases(ravi)).toEqual(["on", "on"]);
    expect(ravi.runsSent).toHaveLength(1);
    expect(ravi.stepsSent).toHaveLength(1);
  });

  it("Set up in Settings turns both on", async () => {
    const p = phone();
    const ravi = personOn(p, RAVI);
    await ravi.start();
    expect(await ravi.link.setUp()).toBe("on");
    await vi.waitFor(() => {
      expect(phases(ravi)).toEqual(["on", "on"]);
      expect(ravi.runsSent).toHaveLength(1);
      expect(ravi.stepsSent).toHaveLength(1);
    });
    expect(p.state.asked).toEqual(["all"]);
  });

  it("Steps left off in Android's box: runs come in, steps say Allow, and Allow asks for Steps alone", async () => {
    const p = phone();
    p.state.allAllows = RUNS;
    const ravi = personOn(p, RAVI);
    await ravi.start();
    expect(await ravi.watch.connect()).toBe("on");
    await vi.waitFor(() => {
      expect(phases(ravi)).toEqual(["on", "blocked"]);
    });
    expect(ravi.runsSent).toHaveLength(1);
    expect(ravi.stepsSent).toEqual([]);
    expect(await ravi.steps.allow()).toBe("on");
    expect(p.state.asked).toEqual(["all", "steps"]);
    expect(phases(ravi)).toEqual(["on", "on"]);
    expect(ravi.stepsSent).toHaveLength(1);
  });

  it("Exercise left off in Android's box: steps come in, runs say Allow, and Allow asks for runs alone", async () => {
    const p = phone();
    p.state.allAllows = [READ_STEPS];
    const ravi = personOn(p, RAVI);
    await ravi.start();
    expect(await ravi.steps.connect()).toBe("on");
    await vi.waitFor(() => {
      expect(phases(ravi)).toEqual(["blocked", "on"]);
    });
    expect(ravi.runsSent).toEqual([]);
    expect(await ravi.watch.allow()).toBe("on");
    expect(p.state.asked).toEqual(["all", "runs"]);
    expect(ravi.runsSent).toHaveLength(1);
  });

  it("Set up pressed where the person is set up already (two places at once): the other kind reads again what Android now allows", async () => {
    const p = phone();
    const ravi = personOn(p, RAVI, memory(JSON.stringify({ version: 1, connected: true })));
    await ravi.start();
    expect(phases(ravi)).toEqual(["blocked", "blocked"]);
    expect(await ravi.steps.connect()).toBe("on");
    await vi.waitFor(() => {
      expect(phases(ravi)).toEqual(["on", "on"]);
      expect(ravi.runsSent).toHaveLength(1);
    });
  });

  it("nothing allowed: neither is set up, and nothing is kept", async () => {
    const p = phone();
    p.state.allAllows = [];
    const ravi = personOn(p, RAVI);
    await ravi.start();
    expect(await ravi.steps.connect()).toBe("refused");
    expect(await ravi.watch.connect()).toBe("refused");
    expect(phases(ravi)).toEqual(["off", "off"]);
    expect(ravi.linkFile.file.text).toBeNull();
  });
});

describe("one Disconnect, wherever it is pressed", () => {
  for (const [place, press] of [
    ["the Steps box", (one: ReturnType<typeof personOn>) => one.steps.disconnect()],
    ["Runs from a watch", (one: ReturnType<typeof personOn>) => one.watch.disconnect()],
    ["Settings", (one: ReturnType<typeof personOn>) => one.link.disconnect()],
  ] as const) {
    it(`Disconnect in ${place} stops runs and steps; Android takes back its permissions once`, async () => {
      const p = phone();
      const ravi = personOn(p, RAVI);
      await ravi.start();
      await ravi.link.setUp();
      await vi.waitFor(() => {
        expect(phases(ravi)).toEqual(["on", "on"]);
      });
      await press(ravi);
      await vi.waitFor(() => {
        expect(phases(ravi)).toEqual(["off", "off"]);
      });
      expect(p.state.disconnects).toBe(1);
      expect(ravi.steps.view().days).toBeNull();
      expect(JSON.parse(ravi.linkFile.file.text ?? "")).toEqual({ version: 1, connected: false });
      // Android lets the app read again before its process ends (ONE_TIME): the person's own file still says no.
      p.state.granted = [...RUNS, READ_STEPS];
      const before = { listed: p.state.listed, stepReads: p.state.stepReads };
      expect(await ravi.watch.bring(true)).toBeNull();
      await ravi.steps.read(true);
      expect({ listed: p.state.listed, stepReads: p.state.stepReads }).toEqual(before);
    });
  }

  it("Set up again before KWAZO closes, from any place: Android would take it back when KWAZO closes, so nothing is asked or kept until it is opened again, whoever is signed in", async () => {
    const p = phone();
    // Android 14 and later: Disconnect waits for KWAZO to close, and Android says everything is still allowed until then.
    p.native.disconnect = () => {
      p.state.disconnects += 1;
      p.state.pending = true;
      return Promise.resolve(true);
    };
    const ravi = personOn(p, RAVI);
    await ravi.start();
    await ravi.link.setUp();
    await vi.waitFor(() => {
      expect(phases(ravi)).toEqual(["on", "on"]);
    });
    expect(ravi.link.needsRestart()).toBe(false);
    await ravi.link.disconnect();
    await vi.waitFor(() => {
      expect(phases(ravi)).toEqual(["off", "off"]);
    });
    expect(ravi.link.needsRestart()).toBe(true);
    const asked = p.state.asked.length;
    expect(await ravi.steps.connect()).toBe("refused");
    expect(await ravi.watch.connect()).toBe("refused");
    expect(await ravi.link.setUp()).toBe("refused");
    expect(p.state.asked).toHaveLength(asked);
    expect(phases(ravi)).toEqual(["off", "off"]);
    expect(JSON.parse(ravi.linkFile.file.text ?? "")).toEqual({ version: 1, connected: false });

    // Asha signs in before KWAZO closes: the same wait, and nothing kept for her.
    ravi.stop();
    const asha = personOn(p, ASHA);
    await asha.start();
    expect(asha.link.needsRestart()).toBe(true);
    expect(await asha.link.setUp()).toBe("refused");
    expect(p.state.asked).toHaveLength(asked);
    expect(asha.linkFile.file.text).toBeNull();
    asha.stop();
  });

  it("Allow before KWAZO closes, after somebody's Disconnect, asks nothing: Android would take it back when KWAZO closes", async () => {
    const p = phone();
    p.native.disconnect = () => {
      p.state.disconnects += 1;
      p.state.pending = true;
      return Promise.resolve(true);
    };
    // Asha set up with Steps left off; Ravi signs in on her phone and presses Disconnect.
    p.state.allAllows = [...RUNS];
    const asha = personOn(p, ASHA);
    await asha.start();
    await asha.link.setUp();
    await vi.waitFor(() => {
      expect(phases(asha)).toEqual(["on", "blocked"]);
    });
    asha.stop();
    const ravi = personOn(p, RAVI);
    await ravi.start();
    await ravi.link.disconnect();
    ravi.stop();
    // Asha back before KWAZO closed: she is set up, Steps still off, and Allow waits for KWAZO to open again.
    const back = personOn(p, ASHA, asha.linkFile);
    await back.start();
    const asked = p.state.asked.length;
    expect(back.link.needsRestart()).toBe(true);
    expect(await back.steps.allow()).toBe("refused");
    expect(await back.watch.allow()).toBe("refused");
    expect(p.state.asked).toHaveLength(asked);
    back.stop();
  });
});

// The two extra passes over watch data (40f, L10): an iPhone keeps KWAZO's permission, so what the phone keeps is all there is.
describe("Disconnect on a phone with no room left", () => {
  /** A phone that cannot write until something is taken away (`frees`), or not at all. */
  const fullPhone = (text: string, frees: boolean) => {
    const file: { text: string | null } = { text };
    let room = false;
    return {
      file,
      store: {
        read: () => Promise.resolve(file.text),
        write: (t: string) => {
          if (t === "") {
            file.text = null;
            room = frees;
            return Promise.resolve();
          }
          if (!room) return Promise.reject(new Error("no space left on device"));
          file.text = t;
          return Promise.resolve();
        },
      },
    };
  };
  const connected = JSON.stringify({ version: 1, connected: true, weightAsked: true });
  const iPhone = () => {
    const p = phone();
    p.native.unasked = () => Promise.resolve([]);
    p.native.disconnect = () => Promise.resolve(true);
    p.state.granted = [...RUNS, READ_STEPS];
    return p;
  };

  it.each([[true], [false]])("their file taken away makes room (%s): disconnected, and still so when KWAZO is opened again", async (frees) => {
    const p = iPhone();
    const file = fullPhone(connected, frees);
    const ravi = personOn(p, RAVI, file);
    await ravi.link.start();
    expect(await ravi.link.disconnect()).toBe(true);
    expect(ravi.link.view().connected).toBe(false);
    const again = personOn(p, RAVI, file);
    await again.link.start();
    expect(again.link.view().connected).toBe(false);
  });

  it("nothing can be kept or taken away: it says so, and they are connected still, as they would be when it is opened again", async () => {
    const p = iPhone();
    const file = { file: { text: connected as string | null }, store: { read: () => Promise.resolve(connected), write: () => Promise.reject(new Error("no space left on device")) } };
    const ravi = personOn(p, RAVI, file);
    await ravi.link.start();
    expect(await ravi.link.disconnect()).toBe(false);
    expect(ravi.link.view().connected).toBe(true);
  });

  it("on Android the permission itself is taken back: disconnected, whatever could be kept", async () => {
    const p = phone();
    const file = { file: { text: connected as string | null }, store: { read: () => Promise.resolve(connected), write: () => Promise.reject(new Error("no space left on device")) } };
    const ravi = personOn(p, RAVI, file);
    await ravi.link.start();
    expect(await ravi.link.disconnect()).toBe(true);
    expect(p.state.disconnects).toBe(1);
  });
});

// 40f's walk: the Dashboard asked for steps as the app opened, and for a moment said "Set up" to somebody set up long ago.
describe("before the phone has read whether the person is set up", () => {
  it("a page that asks early is told nothing yet, never that they are not set up", async () => {
    const p = phone();
    p.state.granted = [...RUNS, READ_STEPS, READ_WEIGHT];
    let read: (text: string) => void = () => undefined;
    const slow = { file: { text: null as string | null }, store: { read: () => new Promise<string | null>((ok) => { read = ok; }), write: () => Promise.resolve() } };
    const link = createHealthLink({ userId: RAVI, native: p.native, store: slow.store });
    const watch = createWatchRuns({ userId: RAVI, native: p.native, store: memory().store, send: () => Promise.resolve({ kind: "added" }), sendMap: () => Promise.resolve({ kind: "added" }), now: () => NOW, nameByHour: () => "Morning Run", timeZone: () => "Asia/Kolkata", link });
    const steps = createSteps({ native: p.native, store: memory().store, send: () => Promise.resolve({ kind: "sent" }), now: () => NOW, timeZone: () => "Asia/Kolkata", link });
    const weight = createWeighIns({ userId: RAVI, native: p.native, store: memory().store, send: () => Promise.resolve({ kind: "sent", added: 0 }), now: () => NOW, link });
    const starting = [watch.start(), steps.start(), weight.start()];
    await Promise.all([watch.bring(false), steps.read(false), weight.read(false)]);
    await Promise.all([watch.recheck(), steps.recheck(), weight.recheck()]);
    expect([watch.view().phase, steps.view().phase, weight.view().phase]).toEqual(["loading", "loading", "loading"]);
    read(JSON.stringify({ version: 1, connected: true, weightAsked: true, weightAllowed: true }));
    await Promise.all(starting);
    expect([watch.view().phase, steps.view().phase, weight.view().phase]).toEqual(["on", "on", "on"]);
  });
});

describe("the person's own file", () => {
  it("set up for runs before one Set up (40a's runs file says connected): set up for both, with no second press", async () => {
    const p = phone();
    p.state.granted = [...RUNS, READ_STEPS];
    const ravi = personOn(p, RAVI, memory(), () => Promise.resolve(true));
    await ravi.start();
    expect(phases(ravi)).toEqual(["on", "on"]);
    // Android never asked them about Steps (40a asked for runs alone): kept so, so their Steps box asks, never warns.
    expect(JSON.parse(ravi.linkFile.file.text ?? "")).toEqual({ version: 1, connected: true, stepsAsked: false });
    expect(ravi.link.view().stepsAsked).toBe(false);
    expect(p.state.asked).toEqual([]);
  });

  it("set up for runs in 40a, never asked about Steps: Allow asks for Steps alone, and from then on they have been asked", async () => {
    const p = phone();
    p.state.granted = [...RUNS];
    const ravi = personOn(p, RAVI, memory(), () => Promise.resolve(true));
    await ravi.start();
    expect(phases(ravi)).toEqual(["on", "blocked"]);
    expect(ravi.link.view().stepsAsked).toBe(false);
    expect(await ravi.steps.allow()).toBe("on");
    expect(p.state.asked).toEqual(["steps"]);
    expect(ravi.link.view().stepsAsked).toBe(true);
    expect(JSON.parse(ravi.linkFile.file.text ?? "")).toEqual({ version: 1, connected: true });
    // Read again on another day: still asked.
    const again = createHealthLink({ userId: RAVI, native: p.native, store: ravi.linkFile.store });
    await again.start();
    // Never asked about Weight either (40c): Body asks them.
    expect(again.view()).toEqual({ connected: true, stepsAsked: true, weightAsked: false, weightAllowed: false });
    again.stop();
    ravi.stop();
  });

  it("their own file wins over the old runs file: disconnected stays disconnected", async () => {
    let asked = 0;
    const link = createHealthLink({
      userId: RAVI,
      native: phone().native,
      store: memory(JSON.stringify({ version: 1, connected: false })).store,
      before: () => {
        asked += 1;
        return Promise.resolve(true);
      },
    });
    await link.start();
    expect(link.view().connected).toBe(false);
    expect(asked).toBe(0);
  });

  it("a file that cannot be read, or of another shape, is a person not set up", async () => {
    for (const text of ["{not json", JSON.stringify({ version: 2, connected: true }), JSON.stringify({ version: 1, connected: "yes" })]) {
      const link = createHealthLink({ userId: RAVI, native: phone().native, store: memory(text).store, before: () => Promise.resolve(true) });
      await link.start();
      expect(link.view().connected).toBe(false);
    }
  });

  it("one read, however many wait for it", async () => {
    let reads = 0;
    const kept = memory(JSON.stringify({ version: 1, connected: true }));
    const link: HealthLink = createHealthLink({
      userId: RAVI,
      native: phone().native,
      store: {
        read: () => {
          reads += 1;
          return kept.store.read();
        },
        write: kept.store.write,
      },
    });
    expect(link.view().connected).toBeNull();
    await Promise.all([link.start(), link.start(), link.start()]);
    expect(reads).toBe(1);
    expect(link.view().connected).toBe(true);
  });
});
