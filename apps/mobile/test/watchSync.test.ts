import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { APP_RUN_REFUSED, APP_SESSIONS_MOST, saveAppRunRequestSchema, watchRunsFileSchema, type SaveAppRunRequest } from "@app/shared";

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
import { COULD_NOT_READ, LOOK_AGAIN_MS, READ_EXERCISE, appRunId, appRunSender, createWatchRuns, type AppRunSent } from "../src/watch/watchSync";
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
/** One whole run, as the Android code hands it over: 5 km in its distance, in 30 minutes. */
const whole = (s: Held) => ({ ...s, points: [], segments: [], heart: [], distance: [[s.startMs, s.endMs, 5000]], kcal: [[s.startMs, s.endMs, 320]] });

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
    sessions: (fromMs, toMs) => {
      state.listed += 1;
      return Promise.resolve(state.held.filter((s) => s.startMs >= fromMs && s.startMs <= toMs));
    },
    session: (id) => {
      state.read.push(id);
      const s = state.held.find((h) => h.id === id);
      if (s === undefined || state.gone.has(id)) return Promise.resolve(null);
      return Promise.resolve(state.unreadable.has(id) ? { ...whole(s), points: "not a list" } : whole(s));
    },
    disconnect: () => {
      state.disconnects += 1;
      state.granted = [];
      return Promise.resolve(true);
    },
    openSettings: () => true,
    openStore: () => true,
    setPrivacyUrl: () => true,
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

function watchFor(userId: string, p: ReturnType<typeof phone>, m: ReturnType<typeof memory>, s: ReturnType<typeof server>, clock = { at: NOW }) {
  return createWatchRuns({ userId, native: p.native, store: m.store, send: s.send, now: () => clock.at, nameByHour: () => "Morning Run", timeZone: () => "Asia/Kolkata" });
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

  it("allowed everything but Exercise: not connected, as nothing could come in", async () => {
    const p = phone([session("hc-1", 1)]);
    p.state.allows = ["android.permission.health.READ_DISTANCE", "android.permission.health.READ_HEART_RATE"];
    const w = watchFor(RAVI, p, memory(), server());
    await w.start();
    expect(await w.connect()).toBe("refused");
    expect(w.view().phase).toBe("off");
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
    expect(await w.connect()).toBe("on");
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
    const w = createWatchRuns({ userId: RAVI, native: null, store: memory().store, send: server().send, nameByHour: () => "Morning Run", timeZone: () => null });
    await w.start();
    expect(w.view().phase).toBe("none");
    expect(await w.connect()).toBe("refused");
  });

  it("Disconnect takes back Android's permission and reads nothing more; the runs brought in stay on the server", async () => {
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
    expect(JSON.parse(m.file.text ?? "{}")).toMatchObject({ connected: false });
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
    expect(w.view().notBrought).toEqual([{ id: "a", name: "Lunch run", startMs: NOW - 2 * DAY, app: "Garmin Connect", message: APP_RUN_REFUSED.too_fast }]);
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
    expect([one, two].filter((n) => n === null)).toHaveLength(1);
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

  it("a file that cannot be read is a person not connected: they press Connect again", async () => {
    const p = phone([session("a", 1)]);
    p.state.granted = [READ_EXERCISE];
    for (const text of ["{not json", JSON.stringify({ version: 2, connected: true }), JSON.stringify({ version: 1, connected: "yes", done: [], notBrought: [], last: null })]) {
      const out = server();
      const w = watchFor(RAVI, p, memory(text), out);
      await w.start();
      expect(w.view().phase).toBe("off");
      expect(await w.bring(true)).toBeNull();
      expect(out.sent).toEqual([]);
    }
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
    ["a 422 in words this copy cannot read", refusal(422, "Something else."), { kind: "refused", message: "This run couldn't be brought in." }],
    ["a shape the server would not read", refusal(400), { kind: "refused", message: "This run couldn't be brought in." }],
    ["another person's run id", refusal(404), { kind: "refused", message: "This run couldn't be brought in." }],
    ["no answer", { kind: "no_answer" }, { kind: "later" }],
    ["the gateway down", { kind: "no_answer", gateway: true }, { kind: "later" }],
    ["a sign-in being renewed", refusal(401), { kind: "later" }],
    ["too many at once", refusal(429), { kind: "later" }],
    ["a fault of the server's", refusal(503), { kind: "later" }],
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
