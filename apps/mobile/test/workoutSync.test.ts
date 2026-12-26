import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { isAppGymWorkout, saveAppWorkoutRequestSchema, type SaveAppWorkoutRequest } from "@app/shared";

// The phone's own hash, as the phone's: Node's here.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: (_algorithm: string, data: Uint8Array) => Promise.resolve(Uint8Array.from(createHash("sha256").update(data).digest()).buffer),
}));

// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d), the phone's side: which sessions are
// sent, what, as whom, and once.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: one workout shown twice, or a walk or a run brought in as a gym
// workout. The server keeps a workout once by its id and by its time; here, each session is sent under one id for the
// person, never twice once answered, and only the gym kinds go. That comes first. Then the guard every Health Connect job
// keeps (Kd, 2026-12-04: one phone, one person): nothing for somebody who has not set it up themselves.
import { createHealthLink } from "../src/watch/healthLink";
import type { HealthNative } from "../src/watch/healthNative";
import { appWorkoutId, createWatchWorkouts, workoutSender, type WorkoutSent } from "../src/watch/workoutSync";
type Session = Parameters<typeof workoutSender>[0];

const RAVI = "7b0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6a";
const ASHA = "3e9d1f20-8c4b-4a7e-b5d6-0f1e2d3c4b5a";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
const GARMIN = "com.garmin.android.apps.connectmobile";
const NOW = new Date(2026, 11, 4, 19, 0).getTime();
const MIN = 60_000;
const DAY = 86_400_000;

interface Held {
  id: string;
  type: number;
  title: string | null;
  startMs: number;
  lengthMs: number;
  app?: string;
  appName?: string | null;
  heart?: [number, number][];
  kcal?: [number, number, number][];
  segments?: [number, number, number][];
}

/** Ravi's watch's week: Garmin Connect's sessions, gym workouts among a run, a walk and a swim. */
const WEEK: Held[] = [
  { id: "g-strength", type: 70, title: null, startMs: NOW - 3 * DAY, lengthMs: 50 * MIN, kcal: [[NOW - 3 * DAY, NOW - 3 * DAY + 50 * MIN, 310]] },
  { id: "g-run", type: 56, title: "Morning Run", startMs: NOW - 3 * DAY + 3 * 60 * MIN, lengthMs: 30 * MIN },
  { id: "g-walk", type: 79, title: null, startMs: NOW - 2 * DAY, lengthMs: 40 * MIN },
  { id: "g-yoga", type: 83, title: "Evening flow", startMs: NOW - 2 * DAY + 5 * 60 * MIN, lengthMs: 45 * MIN },
  { id: "g-swim", type: 74, title: null, startMs: NOW - DAY, lengthMs: 30 * MIN },
  { id: "g-plain", type: 0, title: null, startMs: NOW - DAY + 4 * 60 * MIN, lengthMs: 35 * MIN },
  { id: "k-own", type: 70, title: null, startMs: NOW - 5 * 60 * MIN, lengthMs: 40 * MIN, app: "com.kwazo.app", appName: "KWAZO" },
];

const header = (h: Held) => ({ id: h.id, app: h.app ?? GARMIN, appName: h.appName === undefined ? "Garmin Connect" : h.appName, type: h.type, title: h.title, startMs: h.startMs, endMs: h.startMs + h.lengthMs, route: "none" });
const whole = (h: Held) => ({ ...header(h), points: [], segments: h.segments ?? [], heart: h.heart ?? [], distance: [], kcal: h.kcal ?? [] });

/** Health Connect on the phone as a test says: what is allowed, the sessions held, what was read, and each person's own set
 *  up on this phone. */
function phone(held: Held[] = WEEK) {
  const state = {
    granted: [] as string[],
    held,
    listed: 0,
    read: [] as string[],
    broken: new Set<string>(),
    links: new Map<string, ReturnType<typeof memory>>(),
  };
  const native: HealthNative = {
    status: () => "available",
    ownApp: () => "com.kwazo.app",
    granted: () => Promise.resolve(state.granted),
    ask: () => Promise.resolve([]),
    askAll: () => {
      state.granted = [READ_EXERCISE];
      return Promise.resolve([READ_EXERCISE]);
    },
    sessions: () => {
      state.listed += 1;
      return Promise.resolve(state.granted.includes(READ_EXERCISE) ? state.held.map(header) : []);
    },
    session: (id: string) => {
      state.read.push(id);
      const h = state.held.find((one) => one.id === id);
      if (h === undefined) return Promise.resolve(null);
      return Promise.resolve(state.broken.has(id) ? { ...whole(h), heart: "not a list" } : whole(h));
    },
    askRoute: () => Promise.resolve(null),
    disconnect: () => {
      state.granted = [];
      return Promise.resolve(true);
    },
    disconnectPending: () => false,
    openSettings: () => true,
    openStore: () => true,
    setPrivacyUrl: () => true,
    stepsStatus: () => "available",
    askSteps: () => Promise.resolve([]),
    stepDays: () => Promise.resolve(null),
    askWeight: () => Promise.resolve([]),
    weighIns: () => Promise.resolve(null),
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

/** A server as the sender sees it: each workout read through the server's own shape, and what it answers. */
function server(answer: (w: SaveAppWorkoutRequest) => WorkoutSent = () => ({ kind: "added" })) {
  const sent: SaveAppWorkoutRequest[] = [];
  return {
    sent,
    send: (w: SaveAppWorkoutRequest): Promise<WorkoutSent> => {
      sent.push(saveAppWorkoutRequestSchema.parse(w));
      return Promise.resolve(answer(w));
    },
  };
}

function personOn(p: ReturnType<typeof phone>, who: string, s: ReturnType<typeof server>, file = memory()) {
  const kept = p.state.links.get(who) ?? memory();
  p.state.links.set(who, kept);
  const link = createHealthLink({ userId: who, native: p.native, store: kept.store });
  const workouts = createWatchWorkouts({ userId: who, native: p.native, store: file.store, send: s.send, now: () => NOW, timeZone: () => "Asia/Kolkata", link });
  return { link, workouts, file };
}

/** Somebody set up on this phone, with Exercise allowed. */
function setUp(p: ReturnType<typeof phone>, who = RAVI) {
  p.state.links.set(who, memory(JSON.stringify({ version: 1, connected: true })));
  p.state.granted = [READ_EXERCISE];
}

describe("the worst thing: one workout shown twice, or a walk or a run brought in as a gym workout", () => {
  it("the strength session, the yoga and the plain Workout are sent; the run, the walk, the swim and KWAZO's own never", async () => {
    const p = phone();
    setUp(p);
    const s = server();
    const ravi = personOn(p, RAVI, s);
    await ravi.workouts.start();
    expect(s.sent.map((w) => [w.kind, w.name])).toEqual([
      [70, "Strength training"],
      [83, "Evening flow"],
      [0, "Workout"],
    ]);
    // Only the gym workouts are read whole: a run's or a walk's heart rate never leaves Health Connect for this.
    expect(p.state.read).toEqual(["g-strength", "g-yoga", "g-plain"]);
  });

  it("each is sent once: the next look sends nothing; with the person's file lost, each goes again under the same id", async () => {
    const p = phone();
    setUp(p);
    const s = server();
    const file = memory();
    const ravi = personOn(p, RAVI, s, file);
    await ravi.workouts.start();
    const first = s.sent.map((w) => w.workoutId);
    await ravi.workouts.read(true);
    expect(s.sent.length).toBe(3);
    ravi.workouts.stop();
    const again = personOn(p, RAVI, s, memory());
    await again.workouts.start();
    expect(s.sent.slice(3).map((w) => w.workoutId)).toEqual(first);
  });

  it("the same session has one id for each person and another for anybody else: never another person's workout", async () => {
    const forRavi = await appWorkoutId(RAVI, "g-strength");
    expect(await appWorkoutId(RAVI, "g-strength")).toBe(forRavi);
    expect(await appWorkoutId(ASHA, "g-strength")).not.toBe(forRavi);
    // Never a run's id for the same session (40a's ids are made with their own words).
    expect(saveAppWorkoutRequestSchema.shape.workoutId.safeParse(forRavi).success).toBe(true);
  });

  it("what is sent: its kind, its name, its app, its time, its pauses and heart rate inside it, its app's calories, the phone's zone", async () => {
    const start = NOW - DAY;
    const p = phone([
      {
        id: "g-hiit",
        type: 36,
        title: null,
        startMs: start,
        lengthMs: 30 * MIN,
        heart: [[start + MIN, 140], [start + 20 * MIN, 165]],
        segments: [[start + 10 * MIN, start + 12 * MIN, 39]],
        kcal: [[start, start + 30 * MIN, 280]],
      },
    ]);
    setUp(p);
    const s = server();
    await personOn(p, RAVI, s).workouts.start();
    expect(s.sent).toEqual([
      {
        workoutId: await appWorkoutId(RAVI, "g-hiit"),
        kind: 36,
        name: "HIIT",
        app: { id: GARMIN, name: "Garmin Connect" },
        startedAt: new Date(start).toISOString(),
        elapsedMs: 30 * MIN,
        pauses: [[10 * MIN, 12 * MIN]],
        heart: [[MIN, 140], [20 * MIN, 165]],
        kcal: 280,
        timeZone: "Asia/Kolkata",
      },
    ]);
  });
});

describe("one phone, one person: the guard kept", () => {
  it("Asha signs in where Ravi set up, Android still letting the app read: nothing is read or sent for her", async () => {
    const p = phone();
    setUp(p, RAVI);
    const ashaServer = server();
    const asha = personOn(p, ASHA, ashaServer);
    await asha.workouts.start();
    await asha.workouts.read(true);
    expect(p.state.listed).toBe(0);
    expect(ashaServer.sent).toEqual([]);
  });

  it("set up, with Exercise left off in Android's box: nothing is read", async () => {
    const p = phone();
    setUp(p);
    p.state.granted = [];
    const s = server();
    await personOn(p, RAVI, s).workouts.start();
    expect(p.state.listed).toBe(0);
    expect(s.sent).toEqual([]);
  });

  it("the sender sends only while its own person is signed in, with the workout's id as its key", async () => {
    const asked: unknown[] = [];
    let who = RAVI;
    const fake = {
      state: () => ({ kind: "in", user: { id: who } }),
      signedIn: (request: unknown) => {
        asked.push(request);
        return Promise.resolve({ kind: "ok", data: { status: "added", workout: null } });
      },
    };
    const send = workoutSender(fake as unknown as Session, RAVI);
    const one = saveAppWorkoutRequestSchema.parse({
      workoutId: await appWorkoutId(RAVI, "g-1"),
      kind: 70,
      name: "Strength training",
      app: { id: GARMIN, name: "Garmin Connect" },
      startedAt: new Date(NOW - DAY).toISOString(),
      elapsedMs: 40 * MIN,
      pauses: [],
      heart: [],
      kcal: null,
    });
    who = ASHA;
    expect(await send(one)).toEqual({ kind: "later" });
    expect(asked).toEqual([]);
    who = RAVI;
    expect(await send(one)).toEqual({ kind: "added" });
    expect(asked).toEqual([{ method: "POST", path: "/v1/training/app-workouts", body: one, key: one.workoutId, waitMs: 30_000 }]);
  });

  it.each([
    [{ kind: "ok", data: { status: "added", workout: null } }, "added"],
    [{ kind: "ok", data: { status: "same", workout: null } }, "settled"],
    [{ kind: "ok", data: { status: "removed", workout: null } }, "settled"],
    [{ kind: "refused", status: 400, message: "validation_error" }, "settled"],
    [{ kind: "refused", status: 422, message: "This workout begins more than a day from now." }, "settled"],
    [{ kind: "refused", status: 404, message: "Route POST:/v1/training/app-workouts not found" }, "failed"],
    [{ kind: "refused", status: 404, message: "workout not found" }, "settled"],
    // 40f, L6: an answer that says nothing of the workout never settles it.
    [{ kind: "refused", status: 403, message: "No" }, "failed"],
    [{ kind: "refused", status: 409, message: "No" }, "failed"],
    [{ kind: "refused", status: 413, message: "Too big" }, "failed"],
    [{ kind: "ok", data: { status: "had", workout: null } }, "had"],
    [{ kind: "refused", status: 429, message: "Too many" }, "later"],
    [{ kind: "refused", status: 503, message: "Busy" }, "failed"],
    [{ kind: "no_answer" }, "later"],
  ])("the server's %j is %s", async (answer, kind) => {
    const fake = { state: () => ({ kind: "in", user: { id: RAVI } }), signedIn: () => Promise.resolve(answer) };
    const one = saveAppWorkoutRequestSchema.parse({ workoutId: await appWorkoutId(RAVI, "g-1"), kind: 70, name: "Strength training", app: { id: GARMIN, name: "Garmin Connect" }, startedAt: new Date(NOW - DAY).toISOString(), elapsedMs: 40 * MIN, pauses: [], heart: [], kcal: null });
    expect((await workoutSender(fake as unknown as Session, RAVI)(one)).kind).toBe(kind);
  });
});

describe("a look that cannot finish", () => {
  it("the server cannot take one now: it and the newer ones wait for the next look, and go then, in order", async () => {
    const p = phone();
    setUp(p);
    let open = false;
    const s = server(() => (open ? { kind: "added" } : { kind: "later" }));
    const ravi = personOn(p, RAVI, s);
    await ravi.workouts.start();
    expect(s.sent.map((w) => w.kind)).toEqual([70]);
    open = true;
    await ravi.workouts.read(true);
    expect(s.sent.map((w) => w.kind)).toEqual([70, 70, 83, 0]);
    expect(ravi.workouts.view().changed).toBe(1);
  });

  it("one the app cannot read whole is let go and never read again; the rest go", async () => {
    const p = phone();
    setUp(p);
    p.state.broken.add("g-yoga");
    const s = server();
    const ravi = personOn(p, RAVI, s);
    await ravi.workouts.start();
    expect(s.sent.map((w) => w.kind)).toEqual([70, 0]);
    p.state.read.length = 0;
    await ravi.workouts.read(true);
    expect(p.state.read).toEqual([]);
  });

  it("deleted on its page: Today and the Calendar are told to read again", async () => {
    const p = phone([]);
    setUp(p);
    const ravi = personOn(p, RAVI, server());
    await ravi.workouts.start();
    let told = 0;
    ravi.workouts.subscribe(() => {
      told += 1;
    });
    ravi.workouts.changed();
    expect([told, ravi.workouts.view().changed]).toEqual([1, 1]);
  });
});

// The two extra passes over watch data (40f, L5 and L8).
describe("one workout never holds up the others, and none is kept without being shown", () => {
  it("one Health Connect will not hand over, and one the server fails on: the others are sent, and those two go again next time", async () => {
    const p = phone();
    setUp(p);
    const ids = p.state.held.map(header).filter((h) => isAppGymWorkout(h, "com.kwazo.app")).sort((a, b) => a.startMs - b.startMs).map((h) => h.id);
    expect(ids.length).toBeGreaterThan(2);
    const failing = await appWorkoutId(RAVI, ids[1] ?? "");
    const handOver = p.native.session.bind(p.native);
    let broken = true;
    p.native.session = (id) => (broken && id === ids[0] ? Promise.reject(new Error("not now")) : handOver(id));
    const s = server((w) => (broken && w.workoutId === failing ? { kind: "failed" } : { kind: "added" }));
    const ravi = personOn(p, RAVI, s);
    await ravi.workouts.start();
    expect(s.sent).toHaveLength(ids.length - 1);
    broken = false;
    s.sent.length = 0;
    await ravi.workouts.read(true);
    expect(s.sent.map((w) => w.workoutId).sort()).toEqual([await appWorkoutId(RAVI, ids[0] ?? ""), failing].sort());
  });

  it("one the server had already, its reply lost the first time: Today and the Calendar read again", async () => {
    const p = phone();
    setUp(p);
    const ravi = personOn(p, RAVI, server(() => ({ kind: "had" })));
    await ravi.workouts.start();
    expect(ravi.workouts.view().changed).toBe(1);
  });
});
