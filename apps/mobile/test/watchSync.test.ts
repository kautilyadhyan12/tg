import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { APP_RUN_REFUSED, APP_RUN_ROUTE_REFUSED, APP_SESSIONS_MOST, appRunRouteRequestSchema, saveAppRunRequestSchema, watchRunsFileSchema, type AppRunRouteRequest, type SaveAppRunRequest } from "@app/shared";

// The phone's own hash, as the phone's: Node's here.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: (_algorithm: string, data: Uint8Array) => Promise.resolve(Uint8Array.from(createHash("sha256").update(data).digest()).buffer),
}));

// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a), the phone's side: which runs are read, what is
// sent, as whom, and what each answer of the server becomes.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: one person's runs handed to another. Android lets the APP read
// Health Connect, not a person: somebody who signs in after them on the same phone must never be sent their runs.
// That comes first.
import { COULD_NOT_ADD_MAP, COULD_NOT_READ, LOOK_AGAIN_MS, READ_EXERCISE, appRunId, appRunSender, createWatchRuns, mapSender, type AppRunSent, type MapSent } from "../src/watch/watchSync";
import { createHealthLink } from "../src/watch/healthLink";
import type { HealthNative } from "../src/watch/healthNative";
type Session = Parameters<typeof appRunSender>[0];

const RAVI = "7b0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6a";
const ASHA = "3e9d1f20-8c4b-4a7e-b5d6-0f1e2d3c4b5a";
const OWN = "com.kwazo.app";
const GARMIN = "com.garmin.android.apps.connectmobile";
const SAMSUNG = "com.sec.android.app.shealth";
const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 3, 9, 0);

interface Held {
  id: string;
  app: string;
  appName: string | null;
  type: number;
  title: string | null;
  startMs: number;
  endMs: number;
  route: "data" | "consent" | "none";
}
const session = (id: string, daysAgo: number, more: Partial<Held> = {}): Held => {
  const startMs = NOW - daysAgo * DAY;
  return { id, app: GARMIN, appName: "Garmin Connect", type: 56, title: null, startMs, endMs: startMs + 30 * 60_000, route: "none", ...more };
};
type Place = [number, number, number, number | null];
/** One whole run, as the Android code hands it over: 5 km in its distance, in 30 minutes; its route where Android lets
 *  the app read it. */
const whole = (s: Held, points: Place[] = []) => ({ ...s, points, segments: [], heart: [], distance: [[s.startMs, s.endMs, 5000]], kcal: [[s.startMs, s.endMs, 320]] });

/** Health Connect on the phone as a test says: `status`, what the person allowed, what the box allows, the sessions. */
function phone(held: Held[] = []) {
  const state = {
    status: "available",
    granted: [] as string[],
    allows: [READ_EXERCISE, "android.permission.health.READ_DISTANCE"],
    held,
    listed: 0,
    read: [] as string[],
    asked: 0,
    disconnects: 0,
    unreadable: new Set<string>(),
    gone: new Set<string>(),
    /** Each session's route (40a-ii), and what Android's box for one answers: allowed, or not. */
    routes: new Map<string, Place[]>(),
    routeAllowed: true as boolean,
    routeAnswer: undefined as unknown,
    /** Android's box never answers: Android closed KWAZO while it was open. */
    routeHold: false as boolean,
    routeAsks: [] as string[],
    /** Each person's own set up on this phone (`health-connect-<id>.json`). */
    links: new Map<string, ReturnType<typeof memory>>(),
  };
  const native: HealthNative = {
    status: () => state.status,
    ownApp: () => OWN,
    granted: () => Promise.resolve(state.granted),
    ask: () => {
      state.asked += 1;
      state.granted = [...state.allows];
      return Promise.resolve(state.granted);
    },
    askAll: () => {
      state.asked += 1;
      state.granted = [...state.allows];
      return Promise.resolve(state.granted);
    },
    sessions: (fromMs, toMs) => {
      state.listed += 1;
      return Promise.resolve(state.held.filter((s) => s.startMs >= fromMs && s.startMs <= toMs));
    },
    session: (id) => {
      state.read.push(id);
      const s = state.held.find((h) => h.id === id);
      if (s === undefined || state.gone.has(id)) return Promise.resolve(null);
      return Promise.resolve(state.unreadable.has(id) ? { ...whole(s), points: "not a list" } : whole(s, s.route === "data" ? (state.routes.get(id) ?? []) : []));
    },
    askWeight: () => Promise.resolve([]),
    weighIns: () => Promise.resolve(null),
    askRoute: (id) => {
      state.routeAsks.push(id);
      if (state.routeHold) return new Promise<unknown>(() => undefined);
      if (state.routeAnswer !== undefined) return Promise.resolve(state.routeAnswer);
      return Promise.resolve(state.routeAllowed ? (state.routes.get(id) ?? null) : null);
    },
    disconnect: () => {
      state.disconnects += 1;
      state.granted = [];
      return Promise.resolve(true);
    },
    disconnectPending: () => false,
    openSettings: () => true,
    openStore: () => true,
    setPrivacyUrl: () => true,
    stepsStatus: () => state.status,
    askSteps: () => Promise.resolve([]),
    stepDays: () => Promise.resolve([]),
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

/** A server as the sender sees it: each run sent, and the answer `answer` gives (added by default). */
function server(answer: (run: SaveAppRunRequest) => AppRunSent = () => ({ kind: "added" })) {
  const sent: SaveAppRunRequest[] = [];
  return {
    sent,
    send: (run: SaveAppRunRequest): Promise<AppRunSent> => {
      sent.push(run);
      return Promise.resolve(answer(run));
    },
  };
}

/** A server as the map sender sees it (40a-ii): each map sent, and the answer `answer` gives (added by default). */
function mapServer(answer: (runId: string, body: AppRunRouteRequest) => MapSent = () => ({ kind: "added" })) {
  const sent: { runId: string; body: AppRunRouteRequest }[] = [];
  return {
    sent,
    send: (runId: string, body: AppRunRouteRequest): Promise<MapSent> => {
      sent.push({ runId, body });
      return Promise.resolve(answer(runId, body));
    },
  };
}

/** The person's set up (one for runs and steps), from their own file on this phone. */
function linkFor(userId: string, p: ReturnType<typeof phone>) {
  const kept = p.state.links.get(userId) ?? memory();
  p.state.links.set(userId, kept);
  return createHealthLink({ userId, native: p.native, store: kept.store });
}

function watchFor(userId: string, p: ReturnType<typeof phone>, m: ReturnType<typeof memory>, s: ReturnType<typeof server>, clock = { at: NOW }, maps = mapServer()) {
  return createWatchRuns({ userId, native: p.native, store: m.store, send: s.send, sendMap: maps.send, now: () => clock.at, nameByHour: () => "Morning Run", timeZone: () => "Asia/Kolkata", link: linkFor(userId, p) });
}

describe("the worst thing: one person's runs handed to another", () => {
  it("Asha signs in on the phone Ravi connected: Android still lets the app read, and nothing of Health Connect's is read or sent for her", async () => {
    const p = phone([session("hc-1", 2), session("hc-2", 1)]);
    const ravi = server();
    const raviWatch = watchFor(RAVI, p, memory(), ravi);
    await raviWatch.start();
    expect(await raviWatch.connect()).toBe("on");
    expect(ravi.sent).toHaveLength(2);
    raviWatch.stop();

    // Ravi signs out; Asha signs in. Android's permission is the app's, and still given.
    expect(p.state.granted).toContain(READ_EXERCISE);
    const asha = server();
    const ashaWatch = watchFor(ASHA, p, memory(), asha);
    await ashaWatch.start();
    expect(ashaWatch.view().phase).toBe("off");
    const listedBefore = p.state.listed;
    expect(await ashaWatch.bring(true)).toBeNull();
    expect(p.state.listed).toBe(listedBefore);
    expect(asha.sent).toEqual([]);
  });

  it("a run is sent only while its own person is signed in: Ravi's sender, asked while Asha is in, sends nothing", async () => {
    const asked: unknown[] = [];
    let who = RAVI;
    const fake = {
      state: () => ({ kind: "in", user: { id: who } }),
      signedIn: (request: unknown) => {
        asked.push(request);
        return Promise.resolve({ kind: "ok", data: { status: "created", run: {} } });
      },
    };
    // Only `state` and `signedIn` are used by the sender.
    const send = appRunSender(fake as unknown as Session, RAVI);
    const body = await bodyFor(RAVI, session("hc-1", 1));
    who = ASHA;
    expect(await send(body)).toEqual({ kind: "later" });
    expect(asked).toEqual([]);
    who = RAVI;
    expect((await send(body)).kind).toBe("added");
    expect(asked).toHaveLength(1);
  });

  it("the same Health Connect run is a different run for each person, and the same run on every phone and every look", async () => {
    const one = await appRunId(RAVI, "hc-1");
    expect(await appRunId(RAVI, "hc-1")).toBe(one);
    expect(await appRunId(ASHA, "hc-1")).not.toBe(one);
    expect(await appRunId(RAVI, "hc-2")).not.toBe(one);
    // A UUID the server takes as a run's id (its version 8, its variant RFC 9562's; the whole body is read through the
    // server's own shape in the next block).
    for (const id of [one, await appRunId(ASHA, "x"), await appRunId(RAVI, randomUUID())]) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });
});

/** What the sync would send for one session, through a sync of its own. */
async function bodyFor(userId: string, s: Held): Promise<SaveAppRunRequest> {
  const p = phone([s]);
  const out = server();
  const w = watchFor(userId, p, memory(), out);
  await w.start();
  await w.connect();
  const body = out.sent[0];
  if (body === undefined) throw new Error("nothing was sent");
  return body;
}

describe("connecting, and the runs that come in", () => {
  it("Connect asks Android, then the last 30 days of runs come in, each once, as the server takes them", async () => {
    const p = phone([session("hc-old", 31), session("hc-1", 29), session("hc-2", 3, { route: "data", appName: null, app: SAMSUNG, title: "Park loop" })]);
    const m = memory();
    const out = server();
    const w = watchFor(RAVI, p, m, out);
    await w.start();
    expect(w.view().phase).toBe("off");
    expect(await w.connect()).toBe("on");
    expect(p.state.asked).toBe(1);
    // The run with its route first, then the oldest: a run told by two apps keeps the one with the map.
    expect(out.sent.map((r) => r.name)).toEqual(["Park loop", "Morning Run"]);
    for (const body of out.sent) expect(saveAppRunRequestSchema.safeParse(body).success).toBe(true);
    expect(out.sent[0]?.app).toEqual({ id: SAMSUNG, name: "Samsung Health" });
    expect(out.sent[1]?.app).toEqual({ id: GARMIN, name: "Garmin Connect" });
    expect(out.sent[1]?.distanceM).toBe(5000);
    expect(out.sent[1]?.timeZone).toBe("Asia/Kolkata");
    expect(w.view()).toMatchObject({ phase: "on", bringing: false, last: { at: NOW, added: 2 }, added: 1, notBrought: [] });

    // Looked at again: nothing sent twice, from memory or from the file.
    await w.bring(true);
    expect(out.sent).toHaveLength(2);
    const again = server();
    const later = watchFor(RAVI, p, m, again);
    await later.start();
    expect(later.view().phase).toBe("on");
    await later.bring(true);
    expect(again.sent).toEqual([]);
  });

  it("KWAZO's own runs, walks, rides and a run under a minute are never sent", async () => {
    const p = phone([
      session("own", 1, { app: OWN }),
      session("walk", 1, { type: 79 }),
      session("ride", 1, { type: 8 }),
      session("short", 1, { endMs: NOW - DAY + 59_000 }),
      session("treadmill", 2, { type: 57 }),
    ]);
    const out = server();
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    expect(out.sent.map((r) => [r.name, r.treadmill])).toEqual([["Treadmill Run", true]]);
    expect(p.state.read).toEqual(["treadmill"]);
  });

  it("Android's box refused: nothing is read, and the person stays not connected", async () => {
    const p = phone([session("hc-1", 1)]);
    p.state.allows = [];
    const out = server();
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    expect(await w.connect()).toBe("refused");
    expect(w.view().phase).toBe("off");
    expect(p.state.listed).toBe(0);
    expect(out.sent).toEqual([]);
  });

  it("set up with Exercise left off in Android's box: set up, runs not allowed, and Allow asks for runs alone", async () => {
    const p = phone([session("hc-1", 1)]);
    p.state.allows = ["android.permission.health.READ_DISTANCE", "android.permission.health.READ_HEART_RATE"];
    const out = server();
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    expect(await w.connect()).toBe("blocked");
    expect(w.view().phase).toBe("blocked");
    expect(p.state.listed).toBe(0);
    p.state.allows = [READ_EXERCISE];
    expect(await w.allow()).toBe("on");
    expect(p.state.asked).toBe(2);
    expect(out.sent).toHaveLength(1);
  });

  it("taken back in Health Connect's settings: Not allowed, and nothing read until allowed again", async () => {
    const p = phone([session("hc-1", 1)]);
    const out = server();
    const w = watchFor(RAVI, p, memory(), out, { at: NOW });
    await w.start();
    await w.connect();
    p.state.granted = [];
    p.state.held.push(session("hc-2", 0.5));
    await w.recheck();
    expect(w.view().phase).toBe("blocked");
    expect(await w.bring(true)).toBeNull();
    expect(out.sent).toHaveLength(1);
    expect(await w.allow()).toBe("on");
    expect(out.sent).toHaveLength(2);
  });

  it("no Health Connect on the phone, or to be installed: nothing to connect", async () => {
    for (const [status, phase] of [["none", "none"], ["update", "update"]] as const) {
      const p = phone([session("hc-1", 1)]);
      p.state.status = status;
      const w = watchFor(RAVI, p, memory(), server());
      await w.start();
      expect(w.view().phase).toBe(phase);
      expect(await w.bring(true)).toBeNull();
      expect(p.state.listed).toBe(0);
    }
    const w = createWatchRuns({ userId: RAVI, native: null, store: memory().store, send: server().send, sendMap: mapServer().send, nameByHour: () => "Morning Run", timeZone: () => null, link: createHealthLink({ userId: RAVI, native: null, store: memory().store }) });
    await w.start();
    expect(w.view().phase).toBe("none");
    expect(await w.connect()).toBe("refused");
  });

  it("Disconnect takes back Android's permission and reads nothing more; the runs brought in stay on the server; the person is not set up", async () => {
    const p = phone([session("hc-1", 1)]);
    const m = memory();
    const out = server();
    const w = watchFor(RAVI, p, m, out);
    await w.start();
    await w.connect();
    await w.disconnect();
    expect(p.state.disconnects).toBe(1);
    expect(w.view().phase).toBe("off");
    p.state.granted = [READ_EXERCISE];
    p.state.held.push(session("hc-2", 0.5));
    expect(await w.bring(true)).toBeNull();
    expect(out.sent).toHaveLength(1);
    expect(JSON.parse(p.state.links.get(RAVI)?.file.text ?? "{}")).toEqual({ version: 1, connected: false });
  });
});

describe("what each answer of the server becomes", () => {
  it("kept, already had, deleted from Your runs or told by another app: answered, never sent again; only a kept one counts as added", async () => {
    const answers: AppRunSent[] = [{ kind: "added" }, { kind: "had" }, { kind: "had" }];
    const p = phone([session("a", 3), session("b", 2), session("c", 1)]);
    const out = server(() => answers.shift() ?? { kind: "added" });
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    expect(w.view().last?.added).toBe(1);
    await w.bring(true);
    expect(out.sent).toHaveLength(3);
  });

  it("a run the server will not keep is said in the box with the server's own words, once", async () => {
    const p = phone([session("a", 2, { title: "Lunch run" }), session("b", 1)]);
    const out = server((run) => (run.name === "Lunch run" ? { kind: "refused", message: APP_RUN_REFUSED.too_fast } : { kind: "added" }));
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    expect(w.view().notBrought).toEqual([{ id: "a", name: "Lunch run", startMs: NOW - 2 * DAY, app: "Garmin Connect", message: APP_RUN_REFUSED.too_fast, waits: false }]);
    await w.bring(true);
    expect(out.sent).toHaveLength(2);
    expect(w.view().notBrought).toHaveLength(1);
  });

  it("no connection, or the server busy: the look stops, says so, and the same runs go on the next look", async () => {
    const p = phone([session("a", 3), session("b", 2), session("c", 1)]);
    let down = true;
    const out = server(() => (down ? { kind: "later" } : { kind: "added" }));
    const clock = { at: NOW };
    const w = watchFor(RAVI, p, memory(), out, clock);
    await w.start();
    await w.connect();
    expect(out.sent).toHaveLength(1);
    expect(w.view()).toMatchObject({ stopped: true, last: { added: 0 } });
    down = false;
    clock.at += LOOK_AGAIN_MS;
    await w.bring(false);
    expect(out.sent.map((r) => r.runId)).toEqual([await appRunId(RAVI, "a"), await appRunId(RAVI, "a"), await appRunId(RAVI, "b"), await appRunId(RAVI, "c")]);
    expect(w.view()).toMatchObject({ stopped: false, last: { added: 3 } });
  });

  it("a run gone from Health Connect since it was listed is passed over; one handed over unreadable is said once and never read again", async () => {
    const p = phone([session("gone", 3), session("bad", 2), session("good", 1)]);
    p.state.gone.add("gone");
    p.state.unreadable.add("bad");
    const out = server();
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    expect(out.sent).toHaveLength(1);
    expect(w.view().notBrought.map((n) => [n.id, n.message])).toEqual([["bad", COULD_NOT_READ]]);
    p.state.read = [];
    await w.bring(true);
    expect(p.state.read).toEqual(["gone"]);
  });
});

// The two extra passes over watch data (40f).
describe("a run is never lost to what the phone remembers of it", () => {
  const DISTANCE = "android.permission.health.READ_DISTANCE";
  const EXERCISE_ONLY = [READ_EXERCISE];
  /** Health Connect hands over each run's distance only while Distance is allowed, as Android does. */
  const distanceAsAllowed = (p: ReturnType<typeof phone>, none = new Set<string>()) => {
    const handOver = p.native.session.bind(p.native);
    p.native.session = async (id) => {
      const run = await handOver(id);
      return typeof run === "object" && run !== null && (!p.state.granted.includes(DISTANCE) || none.has(id)) ? { ...run, distance: [] } : run;
    };
  };

  it("Distance left off in Android's box: no run is sent, each says to allow it; allowed since, every one comes in and its line goes (H3)", async () => {
    const p = phone([session("a", 3), session("b", 2)]);
    distanceAsAllowed(p);
    p.state.allows = EXERCISE_ONLY;
    const out = server();
    const m = memory();
    const w = watchFor(RAVI, p, m, out);
    await w.start();
    expect(await w.connect()).toBe("on");
    expect(out.sent).toEqual([]);
    expect(w.view().notBrought.map((n) => [n.id, n.message])).toEqual([["a", "Allow Distance in Google Health Connect to add this run."], ["b", "Allow Distance in Google Health Connect to add this run."]]);
    // Looked at again with nothing changed: still not sent, and each said once.
    await w.bring(true);
    expect(out.sent).toEqual([]);
    expect(w.view().notBrought).toHaveLength(2);
    p.state.granted = [READ_EXERCISE, DISTANCE];
    expect(await w.bring(true)).toBe(2);
    expect(out.sent.map((r) => r.distanceM)).toEqual([5000, 5000]);
    expect(w.view().notBrought).toEqual([]);
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "")).done).toHaveLength(2);
  });

  it("a watch's app that saves the run first and its distance later: the run comes in once the distance is there", async () => {
    const p = phone([session("a", 1)]);
    const none = new Set(["a"]);
    distanceAsAllowed(p, none);
    const out = server();
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    expect(out.sent).toEqual([]);
    expect(w.view().notBrought.map((n) => n.message)).toEqual([APP_RUN_REFUSED.no_distance]);
    none.clear();
    expect(await w.bring(true)).toBe(1);
  });

  it("a run an older copy of the app settled for having no distance is read again; one the server refused for good is not", async () => {
    const p = phone([session("a", 3), session("b", 2)]);
    const line = (id: string, daysAgo: number, message: string) => ({ id, name: "Morning Run", startMs: NOW - daysAgo * DAY, app: "Garmin Connect", message });
    const m = memory(JSON.stringify({ version: 1, done: [["a", NOW - 3 * DAY], ["b", NOW - 2 * DAY]], notBrought: [line("a", 3, APP_RUN_REFUSED.no_distance), line("b", 2, APP_RUN_REFUSED.too_fast)], last: null }));
    p.state.links.set(RAVI, memory(JSON.stringify({ version: 1, connected: true })));
    p.state.granted = [READ_EXERCISE, DISTANCE];
    const out = server();
    const w = watchFor(RAVI, p, m, out);
    await w.start();
    expect(await w.bring(true)).toBe(1);
    expect(p.state.read).toEqual(["a"]);
    expect(w.view().notBrought.map((n) => n.id)).toEqual(["b"]);
  });

  it("the phone's clock was once 300 days ahead: opened with it right, it looks again by itself (L4)", async () => {
    const p = phone([session("a", 1)]);
    const clock = { at: NOW + 300 * DAY };
    const w = watchFor(RAVI, p, memory(), server(), clock);
    await w.start();
    await w.connect();
    clock.at = NOW;
    expect(await w.bring(false)).toBe(1);
  });

  it("one run Health Connect will not hand over, and one the server fails on: the others come in, and those two go again next time (L5)", async () => {
    const p = phone([session("stuck", 5), session("a", 4), session("fails", 3), session("b", 2)]);
    const stuck = await appRunId(RAVI, "fails");
    const handOver = p.native.session.bind(p.native);
    let broken = true;
    p.native.session = (id) => (broken && id === "stuck" ? Promise.reject(new Error("not now")) : handOver(id));
    const out = server((run) => (broken && run.runId === stuck ? { kind: "failed" } : { kind: "added" }));
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    expect(w.view()).toMatchObject({ stopped: true, last: { added: 2 }, notBrought: [] });
    broken = false;
    expect(await w.bring(true)).toBe(2);
    expect(w.view().stopped).toBe(false);
  });

  it("a server failing on everything is asked three times a look, never for every run", async () => {
    const p = phone(Array.from({ length: 10 }, (_, i) => session(`r${String(i)}`, i + 1)));
    const out = server(() => ({ kind: "failed" }));
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    expect(out.sent).toHaveLength(3);
  });

  it("one walk with a title no phone can read holds up no run (L5)", async () => {
    const p = phone([session("walk", 3, { type: 79, title: "x".repeat(2500) }), session("a", 2)]);
    const w = watchFor(RAVI, p, memory(), server());
    await w.start();
    await w.connect();
    expect(w.view()).toMatchObject({ stopped: false, last: { added: 1 } });
  });

  it("Allow pressed while the app's own look, begun before runs were allowed, is still going: it looks again and says what came in (L7)", async () => {
    const p = phone([session("a", 2), session("b", 1)]);
    p.state.links.set(RAVI, memory(JSON.stringify({ version: 1, connected: true })));
    let letGo: () => void = () => undefined;
    const held = new Promise<void>((ok) => { letGo = ok; });
    const granted = p.native.granted.bind(p.native);
    const w = watchFor(RAVI, p, memory(), server());
    await w.start();
    let asks = 0;
    p.native.granted = async () => {
      asks += 1;
      if (asks > 1) return await granted();
      await held;
      return [];
    };
    const own = w.bring(false);
    await vi.waitFor(() => { expect(asks).toBe(1); });
    const pressed = w.allow();
    // Not before the press has got as far as asking for a look of its own.
    await new Promise((ok) => setTimeout(ok, 10));
    letGo();
    expect(await own).toBeNull();
    expect(await pressed).toBe("on");
    expect(w.view().last?.added).toBe(2);
  });

  it("a run the server had already, its reply lost the first time: the lists of runs are told to read again (L8)", async () => {
    const p = phone([session("a", 1)]);
    let lost = true;
    const w = watchFor(RAVI, p, memory(), server(() => (lost ? { kind: "later" } : { kind: "had" })));
    await w.start();
    await w.connect();
    const before = w.view().added;
    lost = false;
    expect(await w.bring(true)).toBe(0);
    expect(w.view().added).toBe(before + 1);
    // With nothing new, nothing is read again.
    await w.bring(true);
    expect(w.view().added).toBe(before + 1);
  });

  it("signed out in the middle of a send: the old look never writes over the file the next sign-in has written (L9)", async () => {
    const p = phone([session("a", 1)]);
    let answer: (sent: AppRunSent) => void = () => undefined;
    const m = memory();
    const slow = { sent: [], send: () => new Promise<AppRunSent>((ok) => { answer = ok; }) };
    const w = watchFor(RAVI, p, m, slow);
    await w.start();
    const connecting = w.connect();
    await vi.waitFor(() => { expect(p.state.read).toEqual(["a"]); });
    await new Promise((ok) => setTimeout(ok, 5));
    w.stop();
    const newer = JSON.stringify({ version: 1, done: [["a", NOW - DAY]], notBrought: [], last: { at: NOW, added: 1 } });
    m.file.text = newer;
    answer({ kind: "later" });
    await connecting;
    expect(m.file.text).toBe(newer);
  });
});

// Round one, L3: Health Connect's last page can reach past the most the phone reads, and the list was then thrown
// away whole and said as "No new runs.". The re-check's N1: cut before the runs already brought in were left out, every
// look read the same oldest, and the newest never came in.
describe("a list longer than the most", () => {
  it("the newest run past the most comes in on the next look, each look says it could not check every run, and a list that cannot be read is cut short too", async () => {
    const p = phone([session("a", 2), session("b", 1)]);
    const [oldest, newest] = p.state.held;
    const walks = Array.from({ length: APP_SESSIONS_MOST - 1 }, (_, i) => ({ ...session(`walk-${String(i)}`, 1), type: 79 }));
    // Oldest first, as Health Connect lists them: one run, the walks, and the newest run one past the most.
    p.native.sessions = () => Promise.resolve([{ ...oldest }, ...walks, { ...newest }]);
    const out = server();
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    expect(out.sent).toHaveLength(1);
    expect(w.view().stopped).toBe(true);
    await w.bring(true);
    expect(out.sent.map((r) => r.runId)).toEqual([await appRunId(RAVI, "a"), await appRunId(RAVI, "b")]);
    expect(w.view().stopped).toBe(true);
    p.native.sessions = () => Promise.resolve("not a list");
    expect(await w.bring(true)).toBe(0);
    expect(w.view().stopped).toBe(true);
  });
});

describe("when it looks", () => {
  it("coming back to the app looks at most every 5 minutes; Check now looks whenever pressed", async () => {
    const p = phone([session("a", 1)]);
    const clock = { at: NOW };
    const w = watchFor(RAVI, p, memory(), server(), clock);
    await w.start();
    await w.connect();
    const listed = p.state.listed;
    clock.at += LOOK_AGAIN_MS - 1;
    expect(await w.bring(false)).toBeNull();
    expect(p.state.listed).toBe(listed);
    expect(await w.bring(true)).toBe(0);
    expect(p.state.listed).toBe(listed + 1);
  });

  it("two looks asked at once read Health Connect once", async () => {
    const p = phone([session("a", 1)]);
    const out = server();
    const w = watchFor(RAVI, p, memory(), out);
    await w.start();
    await w.connect();
    p.state.held.push(session("b", 0.5));
    const listed = p.state.listed;
    const [one, two] = await Promise.all([w.bring(true), w.bring(true)]);
    // The second waits for the first, and answers what it added (40f, L7: it said "No new runs." while one was coming in).
    expect([one, two]).toEqual([1, 1]);
    expect(p.state.listed).toBe(listed + 1);
    expect(out.sent).toHaveLength(2);
  });

  it("an answered run is forgotten 40 days after it began, past Health Connect's 30 days", async () => {
    const p = phone([session("a", 29)]);
    const m = memory();
    const clock = { at: NOW };
    const w = watchFor(RAVI, p, m, server(), clock);
    await w.start();
    await w.connect();
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "")).done).toHaveLength(1);
    clock.at += 12 * DAY;
    await w.bring(true);
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "")).done).toEqual([]);
  });

  it("a runs file that cannot be read: the person is still set up, and the runs are read again, each sent as the same run", async () => {
    const p = phone([session("a", 1)]);
    p.state.granted = [READ_EXERCISE];
    p.state.links.set(RAVI, memory(JSON.stringify({ version: 1, connected: true })));
    const ids = new Set<string>();
    for (const text of ["{not json", JSON.stringify({ version: 2, done: [] }), JSON.stringify({ version: 1, done: "yes", notBrought: [], last: null })]) {
      const out = server();
      const w = watchFor(RAVI, p, memory(text), out);
      await w.start();
      expect(w.view().phase).toBe("on");
      expect(await w.bring(true)).toBe(1);
      for (const run of out.sent) ids.add(run.runId);
    }
    expect(ids.size).toBe(1);
  });

  it("a person not set up reads nothing, whatever their runs file still says from before one Set up", async () => {
    const p = phone([session("a", 1)]);
    p.state.granted = [READ_EXERCISE];
    p.state.links.set(RAVI, memory(JSON.stringify({ version: 1, connected: false })));
    const out = server();
    const w = watchFor(RAVI, p, memory(JSON.stringify({ version: 1, connected: true, done: [], notBrought: [], last: null })), out);
    await w.start();
    expect(w.view().phase).toBe("off");
    expect(await w.bring(true)).toBeNull();
    expect(out.sent).toEqual([]);
  });
});

describe("the sender: what each reply of the server becomes", () => {
  const refusal = (status: number, message = "No.") => ({ kind: "refused", status, error: "x", message, retryAfterSeconds: null, robotCheckKey: null, body: null });
  it.each([
    ["kept", { kind: "ok", data: { status: "created", run: {} } }, { kind: "added" }],
    ["already had", { kind: "ok", data: { status: "duplicate", run: {} } }, { kind: "had" }],
    ["told by another app", { kind: "ok", data: { status: "overlaps", runId: "11111111-1111-4111-8111-111111111111" } }, { kind: "had" }],
    // A 2xx is answered only once the server has it, whatever its words.
    ["kept, in words this copy cannot read", { kind: "ok", data: { status: "something new" } }, { kind: "had" }],
    ["deleted from Your runs", refusal(410), { kind: "had" }],
    ["no distance", refusal(422, APP_RUN_REFUSED.no_distance), { kind: "refused", message: APP_RUN_REFUSED.no_distance }],
    ["faster than anyone has run", refusal(422, APP_RUN_REFUSED.too_fast), { kind: "refused", message: APP_RUN_REFUSED.too_fast }],
    // Words the app does not know are never shown as the person's fault.
    ["a 422 in words this copy cannot read", refusal(422, "Something else."), { kind: "refused", message: "This run couldn't be added." }],
    ["a shape the server would not read", refusal(400), { kind: "refused", message: "This run couldn't be added." }],
    ["another person's run id", refusal(404), { kind: "refused", message: "This run couldn't be added." }],
    ["no answer", { kind: "no_answer" }, { kind: "later" }],
    ["the gateway down", { kind: "no_answer", gateway: true }, { kind: "failed" }],
    ["a sign-in being renewed", refusal(401), { kind: "later" }],
    ["too many at once", refusal(429), { kind: "later" }],
    ["a fault of the server's", refusal(503), { kind: "failed" }],
    // 40f, L6: an answer that says nothing of the run never settles it.
    ["a server not updated yet", refusal(404, "Route POST:/v1/geo/runs/from-app not found"), { kind: "failed" }],
    ["not allowed now", refusal(403), { kind: "failed" }],
    ["something else in the way", refusal(409), { kind: "failed" }],
    ["too big for the server", refusal(413), { kind: "failed" }],
  ])("%s", async (_name, answer, expected) => {
    const asked: { method: string; path: string; key: string }[] = [];
    const fake = {
      state: () => ({ kind: "in", user: { id: RAVI } }),
      signedIn: (request: { method: string; path: string; key: string }) => {
        asked.push(request);
        return Promise.resolve(answer);
      },
    };
    // Only `state` and `signedIn` are used by the sender.
    const send = appRunSender(fake as unknown as Session, RAVI);
    const body = await bodyFor(RAVI, session("hc-1", 1));
    expect(await send(body)).toEqual(expected);
    expect(asked).toEqual([expect.objectContaining({ method: "POST", path: "/v1/geo/runs/from-app", key: body.runId })]);
  });
});

// ── A watch run's map, asked for on its page (ROADMAP Stage 5 item 40a-ii) ────────────────────────────────────
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: somebody's route (the streets around their home) drawn on another
// person's run, or on a different run of their own. Health Connect on a phone holds whatever its watch apps put in it;
// a run's page must only ever find, ask for and send the route of the run its own person brought in.

/** A route of `n` places three seconds apart inside the session, going north. */
const routeFor = (s: Held, n = 500): Place[] => Array.from({ length: n }, (_, i): Place => [s.startMs + i * 3000, 26.1445 + i * 0.00008, 91.7362, 5]);
/** A run from Samsung Health whose route Android asks about run by run, as most watch runs come in. */
const asked = (id: string, daysAgo: number, more: Partial<Held> = {}): Held => session(id, daysAgo, { route: "consent", app: SAMSUNG, appName: "Samsung Health", ...more });
/** The run's page as the server shows it: from a watch, with no map. */
const pageOf = async (userId: string, s: Held) => ({ id: await appRunId(userId, s.id), startedAt: new Date(s.startMs).toISOString(), fromApp: "Samsung Health", polyline: null, indoor: false });

/** The person connected on this phone, with these runs in its Health Connect and their routes; the runs brought in. */
async function connectedWith(userId: string, held: Held[], maps = mapServer(), m = memory()) {
  const p = phone(held);
  for (const s of held) p.state.routes.set(s.id, routeFor(s));
  const w = watchFor(userId, p, m, server(), { at: NOW }, maps);
  await w.start();
  expect(await w.connect()).toBe("on");
  return { p, w, maps, m };
}

describe("the worst thing: somebody's route on another person's run, or on another run of theirs", () => {
  it("on a phone Ravi and Asha share, each run's page finds only the run its own person brought in, even at the same minute", async () => {
    const ravis = asked("hc-ravi", 2);
    const ashas = asked("hc-asha", 2);
    const { w: raviWatch } = await connectedWith(RAVI, [ravis, ashas]);
    const { w: ashaWatch } = await connectedWith(ASHA, [ravis, ashas]);
    // Asha's page for the run she brought in from hc-asha finds hc-asha, never hc-ravi at the same minute.
    expect(await ashaWatch.mapState(await pageOf(ASHA, ashas))).toEqual({ kind: "ask", healthId: "hc-asha", noRoute: false });
    expect(await raviWatch.mapState(await pageOf(RAVI, ravis))).toEqual({ kind: "ask", healthId: "hc-ravi", noRoute: false });
    // A run id that is Ravi's is nothing to Asha's phone: nothing to ask.
    expect(await ashaWatch.mapState(await pageOf(RAVI, ravis))).toEqual({ kind: "none" });
  });

  it("where Android lets KWAZO read every route, each run's page still finds only the run its own person brought in", async () => {
    const ravis = asked("hc-ravi", 2, { route: "data" });
    const ashas = asked("hc-asha", 2, { route: "data" });
    const { w: raviWatch } = await connectedWith(RAVI, [ravis, ashas]);
    const { w: ashaWatch } = await connectedWith(ASHA, [ravis, ashas]);
    expect(await ashaWatch.mapState(await pageOf(ASHA, ashas))).toEqual({ kind: "ready", healthId: "hc-asha", asked: false });
    expect(await raviWatch.mapState(await pageOf(RAVI, ravis))).toEqual({ kind: "ready", healthId: "hc-ravi", asked: false });
    expect(await ashaWatch.mapState(await pageOf(RAVI, ravis))).toEqual({ kind: "none" });
  });

  it("allowing routes from one run's page marks that run alone, for that person alone: another run of theirs, and the other person's on the phone they share, are never added by themselves", async () => {
    const ravis = asked("hc-ravi", 2, { route: "data" });
    const ravisOther = asked("hc-ravi-2", 1, { route: "data" });
    const ashas = asked("hc-asha", 2, { route: "data" });
    const m = memory();
    const { w: raviWatch } = await connectedWith(RAVI, [ravis, ravisOther, ashas], mapServer(), m);
    const { w: ashaWatch, p: ashaPhone } = await connectedWith(ASHA, [ravis, ravisOther, ashas], mapServer(), m);
    await raviWatch.allowFor((await pageOf(RAVI, ravis)).id);
    expect(await raviWatch.mapState(await pageOf(RAVI, ravis))).toEqual({ kind: "ready", healthId: "hc-ravi", asked: true });
    expect(await raviWatch.mapState(await pageOf(RAVI, ravisOther))).toEqual({ kind: "ready", healthId: "hc-ravi-2", asked: false });
    expect(await ashaWatch.mapState(await pageOf(ASHA, ashas))).toEqual({ kind: "ready", healthId: "hc-asha", asked: false });
    // Asha's own phone app, opened again from her file, has no note of Ravi's either.
    ashaWatch.stop();
    const ashaAgain = watchFor(ASHA, ashaPhone, m, server());
    await ashaAgain.start();
    expect(await ashaAgain.mapState(await pageOf(ASHA, ashas))).toEqual({ kind: "ready", healthId: "hc-asha", asked: false });
  });

  it("Show map with a Health Connect id that is not this run's: nothing is asked, kept or sent", async () => {
    const one = asked("hc-1", 2);
    const two = asked("hc-2", 1);
    const { p, w, maps, m } = await connectedWith(RAVI, [one, two]);
    expect(await w.showMap((await pageOf(RAVI, one)).id, "hc-2")).toEqual({ kind: "none" });
    // Nor another person's run, though Health Connect holds it.
    expect(await w.showMap((await pageOf(ASHA, two)).id, "hc-2")).toEqual({ kind: "none" });
    expect(p.state.routeAsks).toEqual([]);
    expect(maps.sent).toEqual([]);
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "{}")).maps).toEqual([]);
  });

  it("two runs the same day: each map goes under its own run, with its own times and its own route", async () => {
    const morning = asked("hc-am", 1);
    const evening = asked("hc-pm", 1, { startMs: NOW - DAY + 9 * 3_600_000, endMs: NOW - DAY + 9 * 3_600_000 + 40 * 60_000 });
    const { p, w, maps } = await connectedWith(RAVI, [morning, evening]);
    p.state.routes.set("hc-pm", routeFor(evening).map(([at, , lng, acc]): Place => [at, 12.97, lng, acc]));
    for (const s of [morning, evening]) {
      const state = await w.mapState(await pageOf(RAVI, s));
      if (state.kind !== "ask") throw new Error("expected Show map");
      expect(await w.showMap((await pageOf(RAVI, s)).id, state.healthId)).toEqual({ kind: "added" });
    }
    expect(maps.sent.map(({ runId, body }) => [runId, body.runId, body.startedAt, body.elapsedMs, body.points[0]?.[1]])).toEqual([
      [await appRunId(RAVI, "hc-am"), await appRunId(RAVI, "hc-am"), new Date(morning.startMs).toISOString(), 30 * 60_000, 26.1445],
      [await appRunId(RAVI, "hc-pm"), await appRunId(RAVI, "hc-pm"), new Date(evening.startMs).toISOString(), 40 * 60_000, 12.97],
    ]);
  });

  it("a map is sent only while its own person is signed in: Ravi's map sender, asked while Asha is in, sends nothing", async () => {
    const calls: unknown[] = [];
    let who = RAVI;
    const fake = {
      state: () => ({ kind: "in", user: { id: who } }),
      signedIn: (request: unknown) => {
        calls.push(request);
        return Promise.resolve({ kind: "ok", data: {} });
      },
    };
    // Only `state` and `signedIn` are used by the sender.
    const send = mapSender(fake as unknown as Session, RAVI);
    const body = appRunRouteRequestSchema.parse({ ...(await bodyFor(RAVI, session("hc-1", 1))), points: routeFor(session("hc-1", 1), 3).map(([at, lat, lng, acc]): Place => [at - (NOW - DAY), lat, lng, acc]) });
    who = ASHA;
    expect(await send(body.runId, body)).toEqual({ kind: "later" });
    expect(calls).toEqual([]);
    who = RAVI;
    expect(await send(body.runId, body)).toEqual({ kind: "added" });
    expect(calls).toEqual([expect.objectContaining({ method: "PUT", path: `/v1/geo/runs/${body.runId}/route`, body })]);
  });
});

describe("Show map", () => {
  it("opens Android's box for that one run, then sends the run again with its route, as the server reads it", async () => {
    const run = asked("hc-1", 2);
    const { p, w, maps, m } = await connectedWith(RAVI, [run]);
    const page = await pageOf(RAVI, run);
    expect(await w.mapState(page)).toEqual({ kind: "ask", healthId: "hc-1", noRoute: false });
    expect(await w.showMap(page.id, "hc-1")).toEqual({ kind: "added" });
    expect(p.state.routeAsks).toEqual(["hc-1"]);
    expect(maps.sent).toHaveLength(1);
    const body = maps.sent[0]?.body;
    expect(appRunRouteRequestSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ runId: page.id, startedAt: page.startedAt, elapsedMs: 30 * 60_000, app: { id: SAMSUNG, name: "Samsung Health" }, treadmill: false, distanceM: 5000, kcal: 320 });
    expect(body?.points.length).toBe(500);
    expect(body?.points[0]).toEqual([0, 26.1445, 91.7362, 5]);
    expect(w.view().mapped).toBe(1);
    expect(w.view().maps).toEqual([]);
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "{}")).maps).toEqual([]);
  });

  it("Don't allow in Android's box: nothing kept or sent, and Show map stays", async () => {
    const run = asked("hc-1", 2);
    const { p, w, maps, m } = await connectedWith(RAVI, [run]);
    p.state.routeAllowed = false;
    const page = await pageOf(RAVI, run);
    expect(await w.showMap(page.id, "hc-1")).toEqual({ kind: "refused" });
    expect(maps.sent).toEqual([]);
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "{}")).maps).toEqual([]);
    // Opened again, its page says no route came back.
    expect(await w.mapState(page)).toEqual({ kind: "ask", healthId: "hc-1", noRoute: true });
  });

  it("Android closes KWAZO while its box is open: opened again, the run's page knows no route came back; allowed the next time, it no longer says so", async () => {
    const run = asked("hc-1", 2);
    const m = memory();
    const { p, w } = await connectedWith(RAVI, [run], mapServer(), m);
    p.state.routeHold = true;
    const page = await pageOf(RAVI, run);
    void w.showMap(page.id, "hc-1");
    for (let i = 0; i < 50 && p.state.routeAsks.length === 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 1));
    expect(p.state.routeAsks).toEqual(["hc-1"]);
    w.stop();
    // The app opened again, from the person's file.
    const again = watchFor(RAVI, p, m, server());
    await again.start();
    expect(await again.mapState(page)).toEqual({ kind: "ask", healthId: "hc-1", noRoute: true });
    // Another person's page for a run of theirs at the same minute knows nothing of it.
    const theirs = asked("hc-asha", 2);
    p.state.held.push(theirs);
    const ashas = watchFor(ASHA, p, memory(), server());
    await ashas.start();
    await ashas.connect();
    expect(await ashas.mapState(await pageOf(ASHA, theirs))).toEqual({ kind: "ask", healthId: "hc-asha", noRoute: false });
    p.state.routeHold = false;
    expect(await again.showMap(page.id, "hc-1")).toEqual({ kind: "added" });
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "{}")).noRoute).toBeNull();
    expect(await again.mapState(page)).toEqual({ kind: "ask", healthId: "hc-1", noRoute: false });
  });

  it("no connection: the map is kept in the person's file, never asked for again, and sent on the next look, after the app is closed too", async () => {
    const run = asked("hc-1", 2);
    let online = false;
    const maps = mapServer(() => (online ? { kind: "added" } : { kind: "later" }));
    const m = memory();
    const { p, w } = await connectedWith(RAVI, [run], maps, m);
    const page = await pageOf(RAVI, run);
    expect(await w.showMap(page.id, "hc-1")).toEqual({ kind: "later" });
    expect(w.view().maps).toEqual([page.id]);
    expect(await w.mapState(page)).toEqual({ kind: "waiting" });
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "{}")).maps.map((x) => x.runId)).toEqual([page.id]);
    // The app is closed and opened again, now online.
    w.stop();
    online = true;
    const again = watchFor(RAVI, p, m, server(), { at: NOW + 10 * 60_000 }, maps);
    await again.start();
    expect(again.view().maps).toEqual([page.id]);
    await again.bring(false);
    expect(maps.sent).toHaveLength(2);
    expect(maps.sent[1]?.body).toEqual(maps.sent[0]?.body);
    expect(p.state.routeAsks).toEqual(["hc-1"]);
    expect(again.view().mapped).toBe(1);
    expect(again.view().maps).toEqual([]);
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "{}")).maps).toEqual([]);
  });

  it("three maps waiting with no connection: a fourth opens no box and lets none go, and says so; back online, Show map sends the three, then asks for it", async () => {
    const first = asked("hc-1", 1);
    const second = asked("hc-2", 2);
    const third = asked("hc-3", 3);
    const fourth = asked("hc-4", 4);
    let online = false;
    const maps = mapServer(() => (online ? { kind: "added" } : { kind: "later" }));
    const { p, w, m } = await connectedWith(RAVI, [first, second, third, fourth], maps);
    const waiting: string[] = [];
    for (const s of [first, second, third]) {
      const page = await pageOf(RAVI, s);
      expect(await w.showMap(page.id, s.id)).toEqual({ kind: "later" });
      waiting.push(page.id);
    }
    const page = await pageOf(RAVI, fourth);
    expect(await w.showMap(page.id, "hc-4")).toEqual({ kind: "full" });
    expect(p.state.routeAsks).toEqual(["hc-1", "hc-2", "hc-3"]);
    expect(w.view().maps).toEqual(waiting);
    expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "{}")).maps.map((x) => x.runId)).toEqual(waiting);
    expect(await w.mapState(page)).toEqual({ kind: "ask", healthId: "hc-4", noRoute: false });
    online = true;
    expect(await w.showMap(page.id, "hc-4")).toEqual({ kind: "added" });
    expect(p.state.routeAsks).toEqual(["hc-1", "hc-2", "hc-3", "hc-4"]);
    expect(maps.sent.filter((one) => one.runId === page.id)).toHaveLength(1);
    expect(w.view().maps).toEqual([]);
    expect(w.view().mapped).toBe(4);
  });

  // The re-check of the two extra passes over watch data (40f, N2).
  it("a map the server fails on each time holds up no other: the next goes, and it stays kept, said as waiting", async () => {
    const [first, second] = [asked("hc-1", 3), asked("hc-2", 2)];
    let answer: (runId: string) => MapSent = () => ({ kind: "later" });
    const maps = mapServer((runId) => answer(runId));
    const { w } = await connectedWith(RAVI, [first, second], maps);
    const [one, two] = [(await pageOf(RAVI, first)).id, (await pageOf(RAVI, second)).id];
    expect(await w.showMap(one, "hc-1")).toEqual({ kind: "later" });
    expect(await w.showMap(two, "hc-2")).toEqual({ kind: "later" });
    answer = (runId) => (runId === one ? { kind: "failed" } : { kind: "added" });
    await w.bring(true);
    expect(w.view().maps).toEqual([one]);
    expect(w.view().mapped).toBe(1);
    expect(await w.sendMap(one)).toEqual({ kind: "later" });
    answer = () => ({ kind: "added" });
    expect(await w.sendMap(one)).toEqual({ kind: "added" });
  });

  it("Try again sends the waiting map now", async () => {
    const run = asked("hc-1", 2);
    let online = false;
    const { w, maps } = await connectedWith(RAVI, [run], mapServer(() => (online ? { kind: "added" } : { kind: "later" })));
    const page = await pageOf(RAVI, run);
    expect(await w.showMap(page.id, "hc-1")).toEqual({ kind: "later" });
    expect(await w.sendMap(page.id)).toEqual({ kind: "later" });
    online = true;
    expect(await w.sendMap(page.id)).toEqual({ kind: "added" });
    expect(maps.sent).toHaveLength(3);
    expect(await w.sendMap(page.id)).toBeNull();
  });

  it("where Android already lets KWAZO read every route: the map comes with no box", async () => {
    const run = asked("hc-1", 2, { route: "data" });
    const { p, w, maps } = await connectedWith(RAVI, [run]);
    // Its page says the route may be read, not that Android asks first.
    expect(await w.mapState(await pageOf(RAVI, run))).toEqual({ kind: "ready", healthId: "hc-1", asked: false });
    expect(await w.showMap((await pageOf(RAVI, run)).id, "hc-1")).toEqual({ kind: "added" });
    expect(p.state.routeAsks).toEqual([]);
    expect(maps.sent[0]?.body.points.length).toBe(500);
  });

  it("allowing routes from a run's page is kept in the person's file: after Android closes KWAZO, that run's page finds it asked for; asked for once, it is let go", async () => {
    const run = asked("hc-1", 2, { route: "data" });
    const { p, w, m, maps } = await connectedWith(RAVI, [run]);
    const page = await pageOf(RAVI, run);
    await w.allowFor(page.id);
    // Android closes KWAZO while Health Connect's page is up; opened again, from the person's file.
    w.stop();
    const again = watchFor(RAVI, p, m, server(), { at: NOW }, maps);
    await again.start();
    expect(await again.mapState(page)).toEqual({ kind: "ready", healthId: "hc-1", asked: true });
    expect(await again.showMap(page.id, "hc-1")).toEqual({ kind: "added" });
    expect(await again.mapState(page)).toEqual({ kind: "ready", healthId: "hc-1", asked: false });
    // Let go in the file too: opened yet again, nothing is asked for by itself.
    again.stop();
    const third = watchFor(RAVI, p, m, server(), { at: NOW }, maps);
    await third.start();
    expect(await third.mapState(page)).toEqual({ kind: "ready", healthId: "hc-1", asked: false });
    expect(maps.sent).toHaveLength(1);
    expect(p.state.routeAsks).toEqual([]);
  });

  it("nothing to ask: not connected here, a treadmill, an app that shared no route, a run with its map, a run recorded in KWAZO, a run not in this phone's Health Connect", async () => {
    const run = asked("hc-1", 2);
    const treadmill = asked("hc-t", 2, { type: 57, startMs: NOW - 2 * DAY + 3_600_000, endMs: NOW - 2 * DAY + 2 * 3_600_000 });
    const noRoute = asked("hc-n", 3, { route: "none" });
    const { w } = await connectedWith(RAVI, [run, treadmill, noRoute]);
    const page = await pageOf(RAVI, run);
    expect(await w.mapState(await pageOf(RAVI, treadmill))).toEqual({ kind: "none" });
    expect(await w.mapState(await pageOf(RAVI, noRoute))).toEqual({ kind: "none" });
    expect(await w.mapState({ ...page, polyline: "abc" })).toEqual({ kind: "none" });
    expect(await w.mapState({ ...page, fromApp: null })).toEqual({ kind: "none" });
    expect(await w.mapState({ ...page, id: randomUUID() })).toEqual({ kind: "none" });
    // Not connected on this phone.
    const p = phone([run]);
    const notHere = watchFor(RAVI, p, memory(), server());
    await notHere.start();
    expect(await notHere.mapState(page)).toEqual({ kind: "none" });
    expect(p.state.listed).toBe(0);
  });

  it("what the server says: turned away with its words, or the run deleted; the map is let go either way", async () => {
    const run = asked("hc-1", 2);
    for (const [answer, shown] of [
      [{ kind: "refused", message: APP_RUN_ROUTE_REFUSED.unreadable }, { kind: "notAdded", message: APP_RUN_ROUTE_REFUSED.unreadable }],
      [{ kind: "gone" }, { kind: "gone" }],
    ] as const) {
      const m = memory();
      const { w } = await connectedWith(RAVI, [run], mapServer(() => answer), m);
      expect(await w.showMap((await pageOf(RAVI, run)).id, "hc-1")).toEqual(shown);
      expect(w.view().maps).toEqual([]);
      expect(w.view().mapped).toBe(0);
      expect(watchRunsFileSchema.parse(JSON.parse(m.file.text ?? "{}")).maps).toEqual([]);
    }
  });

  it("an answer from Android's box that is not a route is never sent", async () => {
    const run = asked("hc-1", 2);
    const { p, w, maps } = await connectedWith(RAVI, [run]);
    p.state.routeAnswer = [["not", "a", "place"]];
    expect(await w.showMap((await pageOf(RAVI, run)).id, "hc-1")).toEqual({ kind: "notAdded", message: COULD_NOT_READ });
    p.state.routeAnswer = [[run.startMs, 26.1, 91.7, 5]];
    // One place alone is no route.
    expect(await w.showMap((await pageOf(RAVI, run)).id, "hc-1")).toEqual({ kind: "none" });
    expect(maps.sent).toEqual([]);
  });

  it("a person's file from before 40a-ii reads, with no maps waiting", () => {
    const old = { version: 1, connected: true, done: [["hc-1", NOW]], notBrought: [], last: null };
    expect(watchRunsFileSchema.parse(old).maps).toEqual([]);
  });
});

describe("the map sender: what each reply of the server becomes", () => {
  const refusal = (status: number, message = "No.") => ({ kind: "refused", status, error: "x", message, retryAfterSeconds: null, robotCheckKey: null, body: null });
  it.each([
    ["added", { kind: "ok", data: { status: "added", run: {} } }, { kind: "added" }],
    ["it had one already", { kind: "ok", data: { status: "had", run: {} } }, { kind: "added" }],
    ["deleted from Your runs", refusal(404), { kind: "gone" }],
    ["a route that is not this run's", refusal(422, APP_RUN_ROUTE_REFUSED.not_this_run), { kind: "refused", message: APP_RUN_ROUTE_REFUSED.not_this_run }],
    ["a route that counted nothing", refusal(422, APP_RUN_ROUTE_REFUSED.unreadable), { kind: "refused", message: APP_RUN_ROUTE_REFUSED.unreadable }],
    // Words the app does not know are never shown as the person's fault.
    ["a 422 in words this copy cannot read", refusal(422, "Something else."), { kind: "refused", message: COULD_NOT_ADD_MAP }],
    ["a shape the server would not read", refusal(400), { kind: "refused", message: COULD_NOT_ADD_MAP }],
    ["no answer", { kind: "no_answer" }, { kind: "later" }],
    ["a sign-in being renewed", refusal(401), { kind: "later" }],
    ["too many at once", refusal(429), { kind: "later" }],
    ["a fault of the server's", refusal(503), { kind: "failed" }],
    // 40f, L6: Android hands a route over once, so only an answer about this map lets it go.
    ["a server not updated yet", refusal(404, "Route PUT:/v1/geo/runs/x/route not found"), { kind: "failed" }],
    ["not allowed now", refusal(403), { kind: "failed" }],
    ["too big for the server", refusal(413), { kind: "failed" }],
  ])("%s", async (_name, answer, expected) => {
    const fake = { state: () => ({ kind: "in", user: { id: RAVI } }), signedIn: () => Promise.resolve(answer) };
    // Only `state` and `signedIn` are used by the sender.
    const send = mapSender(fake as unknown as Session, RAVI);
    const body = appRunRouteRequestSchema.parse({ ...(await bodyFor(RAVI, session("hc-1", 1))), points: [[0, 26.1, 91.7, 5], [1000, 26.10001, 91.7, 5]] });
    expect(await send(body.runId, body)).toEqual(expected);
  });
});
