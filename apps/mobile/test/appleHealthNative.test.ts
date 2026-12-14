import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { APPLE_EVENTS, APPLE_KINDS, type PhoneAppleWeighIns, type PhoneAppleWhole, type PhoneStepDays, type SaveAppRunRequest, type SaveAppWorkoutRequest, type StepDaysRequest, type WeighInFromApp } from "@app/shared";

// The phone's own hash, as the phone's: Node's here.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: (_algorithm: string, data: Uint8Array) => Promise.resolve(Uint8Array.from(createHash("sha256").update(data).digest()).buffer),
}));

import { appleHealthNative, type AppleKind, type AppleNative } from "../src/watch/appleHealthNative";
import { createHealthLink, READ_WEIGHT } from "../src/watch/healthLink";
import { createSteps, phoneDay, READ_STEPS, type StepsSent } from "../src/watch/stepsSync";
import { createWatchRuns, READ_EXERCISE, type AppRunSent } from "../src/watch/watchSync";
import { createWeighIns, type WeighInsSent } from "../src/watch/weightSync";
import { createWatchWorkouts, type WorkoutSent } from "../src/watch/workoutSync";

// Runs and gym workouts (ROADMAP Stage 5 41f-i), steps and weight (41f-ii) from Apple Health on an iPhone, the phone's
// side, through the app's real code: Apple's answers (as the iPhone's own code hands them over) turned into Health
// Connect's shapes, read by the very sync Android's are read by.
// THE WORST THING THESE JOBS COULD DO TO A REAL PERSON: send somebody's health records (41f-ii: their steps or their
// weight) to KWAZO without their yes. An iPhone app can never take Apple's permission back, and Apple keeps it for the
// app, not for one person: before a person presses Set up, after they press Disconnect, and for another account on the
// same iPhone, Apple still lets KWAZO read. Only the person's own Set up, kept on the phone, may let anything be read.
// That comes first.

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 13, 12);
const RAVI = "7c0d5b8e-4a1f-4b2c-9d3e-1f2a3b4c5d6e";
const ASHA = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const WATCH = "com.apple.health.81AE7B4D-1C5F-4D8E-9A2B-3F6C7D8E9A0B";
const EVERY: readonly AppleKind[] = ["workouts", "steps", "weight"];
/** The iPhone's own days, as the app names them (`phoneDay`, the machine's own clock standing in for the iPhone's). */
const DAY_OF = (daysAgo: number): string => {
  const at = new Date(NOW);
  return phoneDay(new Date(at.getFullYear(), at.getMonth(), at.getDate() - daysAgo, 12));
};
/** Apple Health's step totals: today 4,210, yesterday 9,876. */
const STEPS: PhoneStepDays = [
  [DAY_OF(1), 9876],
  [DAY_OF(0), 4210],
];
/** Weighings as Apple Health keeps them: a smart scale's app's, 2 days back (saved in pounds, handed over in kilograms). */
const WITHINGS: PhoneAppleWeighIns[number] = ["5E1C0A2B-0D9E-4F7A-8B6C-1D2E3F4A5B6C", NOW - 2 * DAY, 80.01, "com.withings.wiScaleNG", "Health Mate", null];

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

/** An iPhone: Apple Health holding `workouts`, its step totals and its weighings; the kinds Apple's box was answered for
 *  (`asked`), what each ask was for, and every read counted. `cannotSay`: the kinds Apple fails to say its box was answered
 *  for. */
function iPhone(workouts: PhoneAppleWhole[]) {
  const state = {
    asked: new Set<AppleKind>(),
    askedFor: [] as string[],
    cannotSay: new Set<AppleKind>(),
    asks: 0,
    lists: 0,
    reads: [] as string[],
    opened: 0,
    workouts,
    list: null as unknown,
    whole: new Map<string, unknown>(),
    steps: STEPS as unknown,
    stepReads: 0,
    weighings: [WITHINGS] as PhoneAppleWeighIns,
    weighList: null as unknown,
    weighReads: 0,
  };
  const apple: AppleNative = {
    status: () => "available",
    ownApp: () => "com.kwazo.app",
    asked: (what) => (state.cannotSay.has(what) ? Promise.reject(new Error("Apple Health could not say now")) : Promise.resolve(state.asked.has(what))),
    ask: (what) => {
      state.asks += 1;
      state.askedFor.push(what);
      for (const kind of what === "all" ? EVERY : [what]) state.asked.add(kind);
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
    stepDays: () => {
      state.stepReads += 1;
      return Promise.resolve(state.steps);
    },
    weighIns: (fromMs, toMs) => {
      state.weighReads += 1;
      if (state.weighList !== null) return Promise.resolve(state.weighList);
      return Promise.resolve(state.weighings.filter(([, atMs]) => atMs >= fromMs && atMs <= toMs));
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

/** KWAZO opened by `userId` on this iPhone: their set up, their runs, gym workouts, steps and weighings, and what reached
 *  the server. */
async function open(p: ReturnType<typeof iPhone>, userId: string) {
  const runs: SaveAppRunRequest[] = [];
  const workouts: SaveAppWorkoutRequest[] = [];
  const stepsSent: StepDaysRequest[] = [];
  const weighInsSent: WeighInFromApp[] = [];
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
  const steps = createSteps({
    native: p.native,
    store: fileOf(p, `steps-${userId}`),
    send: (body): Promise<StepsSent> => {
      stepsSent.push(body);
      return Promise.resolve({ kind: "sent" });
    },
    now: () => NOW,
    timeZone: () => "Europe/London",
    link,
  });
  const weight = createWeighIns({
    userId,
    native: p.native,
    store: fileOf(p, `weight-${userId}`),
    send: (list): Promise<WeighInsSent> => {
      weighInsSent.push(...list);
      return Promise.resolve({ kind: "sent", added: list.length });
    },
    now: () => NOW,
    link,
  });
  await link.start();
  await watch.start();
  await steps.start();
  await weight.start();
  /** Everything the app reads when it opens or comes back, as "Check now" does. */
  const look = async () => {
    await watch.bring(true);
    await gym.read(true);
    await steps.read(true);
    await weight.read(true);
  };
  return { link, watch, gym, steps, weight, runs, workouts, stepsSent, weighInsSent, look };
}

/** Apple's box answered for everything KWAZO reads, by whoever answered it on this iPhone. */
const answerAll = (p: ReturnType<typeof iPhone>) => {
  for (const kind of EVERY) p.state.asked.add(kind);
};

describe("the worst thing: somebody's health records sent without their yes", () => {
  it("Apple already lets KWAZO read, and the person never pressed Set up: nothing is read from Apple Health, nothing sent", async () => {
    const p = iPhone([held("run-1", 2), held("lift-1", 1, { kind: APPLE_KINDS.traditionalStrengthTraining, app: "com.strava.stravaride", appName: "Strava", route: false, points: [] })]);
    answerAll(p);
    const ravi = await open(p, RAVI);
    await ravi.look();
    expect([ravi.watch.view().phase, ravi.steps.view().phase, ravi.weight.view().phase]).toEqual(["off", "off", "off"]);
    expect([p.state.lists, p.state.reads.length, ravi.runs.length, ravi.workouts.length]).toEqual([0, 0, 0, 0]);
    // 41f-ii: neither his steps nor his weighings are read, shown or sent.
    expect([p.state.stepReads, p.state.weighReads, ravi.stepsSent.length, ravi.weighInsSent.length]).toEqual([0, 0, 0, 0]);
    expect(ravi.steps.view().days).toBeNull();
  });

  it("after Disconnect Apple keeps KWAZO's permission, and nothing more is read or sent, then or after the app is opened again", async () => {
    const p = iPhone([held("run-1", 2)]);
    const first = await open(p, RAVI);
    expect(await first.link.setUp()).toBe("on");
    await first.look();
    expect(first.runs.map((r) => r.name)).toEqual(["Morning Run"]);
    // Set up, his steps and his weighing came in.
    expect([first.stepsSent.length, first.weighInsSent.length]).toEqual([1, 1]);
    await first.link.disconnect();
    // Apple still lets the app read: an iPhone app cannot take it back.
    expect([...p.state.asked].sort()).toEqual(["steps", "weight", "workouts"]);
    p.state.workouts.push(held("run-2", 0.5), held("lift-2", 0.4, { kind: APPLE_KINDS.highIntensityIntervalTraining, route: false, points: [] }));
    p.state.steps = [...STEPS.slice(0, 1), [DAY_OF(0), 6000]];
    p.state.weighings = [WITHINGS, ["0B1C2D3E-4F5A-4B6C-8D7E-9F0A1B2C3D4E", NOW - DAY / 2, 79.6, "com.withings.wiScaleNG", "Health Mate", null]];
    const listsBefore = p.state.lists;
    const readsBefore = p.state.reads.length;
    const stepReadsBefore = p.state.stepReads;
    const weighReadsBefore = p.state.weighReads;
    await first.look();
    expect([first.watch.view().phase, first.steps.view().phase, first.weight.view().phase]).toEqual(["off", "off", "off"]);
    expect(first.steps.view().days).toBeNull();
    const again = await open(p, RAVI);
    await again.look();
    expect([p.state.lists - listsBefore, p.state.reads.length - readsBefore]).toEqual([0, 0]);
    expect([p.state.stepReads - stepReadsBefore, p.state.weighReads - weighReadsBefore]).toEqual([0, 0]);
    expect([first.runs.length, first.workouts.length, again.runs.length, again.workouts.length]).toEqual([1, 0, 0, 0]);
    expect([first.stepsSent.length, first.weighInsSent.length, again.stepsSent.length, again.weighInsSent.length]).toEqual([1, 1, 0, 0]);
  });

  it("another account on the same iPhone: Ravi's yes lets Apple answer, and nothing is read for Asha until she sets up herself", async () => {
    const p = iPhone([held("run-1", 2)]);
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    const lists = p.state.lists;
    const stepReads = p.state.stepReads;
    const weighReads = p.state.weighReads;
    const asha = await open(p, ASHA);
    await asha.look();
    expect([asha.watch.view().phase, asha.steps.view().phase, asha.weight.view().phase]).toEqual(["off", "off", "off"]);
    expect([p.state.lists - lists, asha.runs.length, asha.workouts.length]).toEqual([0, 0, 0]);
    // 41f-ii: the iPhone's steps and the scale's weighing may be Ravi's: nothing of them read or sent for Asha.
    expect([p.state.stepReads - stepReads, p.state.weighReads - weighReads, asha.stepsSent.length, asha.weighInsSent.length]).toEqual([0, 0, 0, 0]);
    expect(asha.steps.view().days).toBeNull();
    expect(await asha.link.setUp()).toBe("on");
    await asha.look();
    // Apple's box was answered once, by Ravi: her Set up is her own yes all the same.
    expect(p.state.asks).toBe(2);
    expect(asha.runs.length).toBe(1);
    expect([asha.steps.view().phase, asha.weight.view().phase, asha.stepsSent.length, asha.weighInsSent.length]).toEqual(["on", "on", 1, 1]);
  });
});

// 41f-ii: Apple never says what its box was answered for when it cannot (a moment's fault): the person's own yes to
// Weight must outlast it. Before 41f-ii the iPhone took "could not say" as "not asked", and weightSync then kept the
// person's yes as a no, for good (`own.weightAllowed` cleared): their scale never came in again until they found Allow.
describe("Apple could not say what its box was answered for", () => {
  it("nothing is read meanwhile, and once Apple answers again the person's own yes stands: steps and weighings come in", async () => {
    const p = iPhone([]);
    const first = await open(p, RAVI);
    expect(await first.link.setUp()).toBe("on");
    await first.look();
    expect([first.stepsSent.length, first.weighInsSent.length]).toEqual([1, 1]);
    for (const kind of EVERY) p.state.cannotSay.add(kind);
    p.reopen();
    const ravi = await open(p, RAVI);
    const stepReads = p.state.stepReads;
    const weighReads = p.state.weighReads;
    p.state.weighings = [WITHINGS, ["0B1C2D3E-4F5A-4B6C-8D7E-9F0A1B2C3D4E", NOW - DAY / 2, 79.6, "com.withings.wiScaleNG", "Health Mate", null]];
    await ravi.look();
    expect([p.state.stepReads - stepReads, p.state.weighReads - weighReads, ravi.weighInsSent.length]).toEqual([0, 0, 0]);
    expect(ravi.link.view().weightAllowed).toBe(true);
    p.state.cannotSay.clear();
    await ravi.weight.recheck();
    await ravi.steps.recheck();
    await ravi.look();
    expect([ravi.steps.view().phase, ravi.weight.view().phase]).toEqual(["on", "on"]);
    expect(ravi.weighInsSent.map((w) => w.weightKg)).toEqual([79.6]);
  });

  // Round one, H1: Apple failing to say about workouts while the person pressed Allow on Body: Apple's box for Weight was
  // shown and answered, and the person's yes was kept as a no.
  it("Allow pressed while Apple cannot say about another kind keeps the person's yes; their weighing comes in once Apple can", async () => {
    const p = iPhone([]);
    // Set up before weight came to the iPhone: Apple's box answered for workouts alone.
    p.state.asked.add("workouts");
    p.files.set(`health-connect-${RAVI}`, { text: JSON.stringify({ version: 1, connected: true, weightAsked: true }) });
    p.state.cannotSay.add("workouts");
    const ravi = await open(p, RAVI);
    await ravi.look();
    expect([p.state.weighReads, ravi.weighInsSent.length]).toEqual([0, 0]);
    await ravi.weight.allow();
    expect(p.state.askedFor).toEqual(["weight"]);
    expect(ravi.link.view().weightAllowed).toBe(true);
    p.state.cannotSay.clear();
    await ravi.weight.recheck();
    await ravi.look();
    expect(ravi.weight.view().phase).toBe("on");
    expect(ravi.weighInsSent.map((w) => w.weightKg)).toEqual([80.01]);
  });

  it("Allow on the Steps box while Apple cannot say about workouts: steps come in once Apple can, nothing kept as a no", async () => {
    const p = iPhone([]);
    p.state.asked.add("workouts");
    p.files.set(`health-connect-${RAVI}`, { text: JSON.stringify({ version: 1, connected: true, weightAsked: true }) });
    p.state.cannotSay.add("workouts");
    const ravi = await open(p, RAVI);
    expect(await p.native?.askSteps()).toEqual([READ_STEPS]);
    p.state.cannotSay.clear();
    await ravi.steps.recheck();
    await ravi.look();
    expect([ravi.steps.view().phase, ravi.stepsSent.length]).toEqual(["on", 1]);
  });
});

describe("steps and weight from Apple Health, through the app's own sync (41f-ii)", () => {
  it("each day's steps come in as Apple Health added them up, shown and sent as Apple gave them", async () => {
    const p = iPhone([]);
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    expect(ravi.steps.view().days).toEqual(STEPS);
    expect(ravi.stepsSent[0]?.days).toEqual([
      { day: DAY_OF(1), steps: 9876 },
      { day: DAY_OF(0), steps: 4210 },
    ]);
    expect(ravi.stepsSent[0]?.zone).toBe("Europe/London");
  });

  it("a list of days that cannot be read is steps that couldn't load, never sent", async () => {
    const p = iPhone([]);
    p.state.steps = [[DAY_OF(0), 4210.5]];
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    expect([ravi.steps.view().phase, ravi.steps.view().failed, ravi.stepsSent.length]).toEqual(["on", true, 0]);
  });

  it("a scale's weighing comes in under its app's own name; one typed in the Health app as Apple Health; Apple's own device never by its id or its name; a weight no person is never sent", async () => {
    const p = iPhone([]);
    p.state.weighings = [
      WITHINGS,
      ["6A7B8C9D-0E1F-4A2B-9C3D-4E5F6A7B8C9D", NOW - DAY, 80.4, "com.apple.Health", "Health", "iPhone17,1"],
      ["7B8C9D0E-1F2A-4B3C-8D4E-5F6A7B8C9D0E", NOW - DAY / 2, 80.2, "com.apple.health.81AE7B4D-1C5F-4D8E-9A2B-3F6C7D8E9A0B", "Ravi's iPhone", "iPhone17,1"],
      // A pet or a bag on the scale.
      ["8C9D0E1F-2A3B-4C4D-9E5F-6A7B8C9D0E1F", NOW - DAY / 4, 12.3, "com.withings.wiScaleNG", "Health Mate", null],
    ];
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    expect(ravi.weighInsSent.map((w) => [w.app, w.appName, w.weightKg])).toEqual([
      ["com.withings.wiScaleNG", "Health Mate", 80.01],
      ["com.apple.health", "Apple Health", 80.4],
      ["com.apple.health", "iPhone", 80.2],
    ]);
    expect(JSON.stringify(ravi.weighInsSent)).not.toMatch(/81AE7B4D|Ravi's/);
    // Sent again from this iPhone or another, each is the same weigh-in: its id is made from Ravi and Apple's own id.
    const again = await open({ ...p, files: new Map() }, RAVI);
    await again.link.setUp();
    await again.look();
    expect(again.weighInsSent.map((w) => w.id)).toEqual(ravi.weighInsSent.map((w) => w.id));
  });

  it("a list of weighings that cannot be read sends nothing, and is read again on the next look", async () => {
    const p = iPhone([]);
    p.state.weighList = [["5E1C0A2B", "yesterday", 80]];
    const ravi = await open(p, RAVI);
    await ravi.link.setUp();
    await ravi.look();
    expect(ravi.weighInsSent).toEqual([]);
    p.state.weighList = null;
    await ravi.look();
    expect(ravi.weighInsSent.map((w) => w.weightKg)).toEqual([80.01]);
  });

  // Round one, L1: neither was ever asked about, so neither is said to be not allowed: each is asked about with Allow, as
  // Android asks somebody set up before steps or weight came (the link's `stepsAsked`, the weight's "ask").
  it("set up before steps and weight came to the iPhone: each is asked about in its own place, Apple's box for it alone", async () => {
    const p = iPhone([]);
    // 41f-i's Set up: Apple's box answered for workouts alone, and the person's file as it wrote it then.
    p.state.asked.add("workouts");
    p.files.set(`health-connect-${RAVI}`, { text: JSON.stringify({ version: 1, connected: true, weightAsked: true }) });
    const ravi = await open(p, RAVI);
    await ravi.look();
    expect([ravi.watch.view().phase, ravi.steps.view().phase, ravi.weight.view().phase]).toEqual(["on", "blocked", "ask"]);
    expect([ravi.link.view().stepsAsked, ravi.link.view().weightAsked]).toEqual([false, false]);
    expect([p.state.stepReads, p.state.weighReads]).toEqual([0, 0]);
    expect(await ravi.steps.allow()).toBe("on");
    expect(await ravi.weight.allow()).toBe("on");
    expect(p.state.askedFor).toEqual(["steps", "weight"]);
    expect([ravi.stepsSent.length, ravi.weighInsSent.length]).toEqual([1, 1]);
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
    p.state.asked.clear();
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
      stepDays: () => Promise.resolve(STEPS),
      weighIns: () => Promise.resolve([WITHINGS]),
      openHealth: () => true,
    };
    const slow = { ...p, native: appleHealthNative(apple) };
    const ravi = await open(slow, RAVI);
    expect(await ravi.link.setUp()).toBe("on");
    await ravi.look();
    expect([ravi.watch.view().phase, ravi.steps.view().phase, ravi.weight.view().phase]).toEqual(["on", "on", "on"]);
    expect([ravi.runs.length, ravi.stepsSent.length, ravi.weighInsSent.length]).toEqual([1, 1, 1]);
  });

  it("a box Apple could not show (its answer false) is still asked about, never taken as answered", async () => {
    const native = appleHealthNative({
      status: () => "available",
      ownApp: () => "com.kwazo.app",
      asked: () => Promise.resolve(false),
      ask: () => Promise.resolve(false),
      workouts: () => Promise.resolve([]),
      workout: () => Promise.resolve(null),
      stepDays: () => Promise.resolve([]),
      weighIns: () => Promise.resolve([]),
      openHealth: () => true,
    });
    expect(await native?.askAll()).toEqual([]);
    expect(await native?.askSteps()).toEqual([]);
    expect(await native?.askWeight()).toEqual([]);
    expect(await native?.granted()).toEqual([]);
  });
});

describe("Apple Health as the app's one HealthNative", () => {
  it("says what Apple's box was answered for, kind by kind, never more; counts steps; asks no route run by run", async () => {
    const p = iPhone([]);
    const native = p.native;
    if (native === null) throw new Error("no Apple Health");
    expect(await native.granted()).toEqual([]);
    expect(await native.askWeight()).toEqual([READ_WEIGHT]);
    expect(await native.askSteps()).toEqual([READ_STEPS, READ_WEIGHT]);
    expect(await native.ask()).toEqual([READ_EXERCISE, READ_STEPS, READ_WEIGHT]);
    // Each Allow asks Apple's box about its own kind alone.
    expect(p.state.askedFor).toEqual(["weight", "steps", "workouts"]);
    expect(await native.askAll()).toEqual([READ_EXERCISE, READ_STEPS, READ_WEIGHT]);
    expect(p.state.askedFor.at(-1)).toBe("all");
    expect(native.stepsStatus()).toBe("available");
    expect(await native.askRoute("run-1")).toBeNull();
    expect(native.disconnectPending()).toBe(false);
  });

  it("Disconnect asks Apple for nothing (it cannot take its permission back); Open Apple Health opens Apple's Health app", async () => {
    const p = iPhone([]);
    answerAll(p);
    expect(await p.native?.disconnect()).toBe(true);
    expect(p.state.asked.size).toBe(3);
    expect(p.native?.openSettings()).toBe(true);
    expect(p.state.opened).toBe(1);
  });

  it("a copy of the app with no Apple Health code is a phone with nothing to connect", () => {
    expect(appleHealthNative(null)).toBeNull();
  });
});
