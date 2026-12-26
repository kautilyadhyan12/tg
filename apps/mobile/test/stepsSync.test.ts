import { describe, expect, it } from "vitest";
import { STEPS_DAY_MOST, stepDaysRequestSchema, stepsFileSchema, type StepDaysRequest } from "@app/shared";
import { createHealthLink } from "../src/watch/healthLink";
import type { HealthNative } from "../src/watch/healthNative";
import { READ_AGAIN_MS, READ_STEPS, SEND_AGAIN_MS, changedDays, createSteps, lastDays, phoneDay, stepsSender, stepsToday, type StepsSent, type StepsView } from "../src/watch/stepsSync";
type Session = Parameters<typeof stepsSender>[0];

// Steps through Health Connect (ROADMAP Stage 5 item 40b), the phone's side: whose steps are read, what is shown, what is
// sent and as whom.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: another person's steps shown as yours on a phone two people share,
// or a phone's and a watch's steps added together. Android lets the APP read Health Connect, and the phone's steps are
// whoever carried it: somebody who signs in after another must see and send nothing until they set it up themselves. And
// a day's number is Health Connect's own total, never one added up here. That comes first.

const RAVI = "7b0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6a";
const ASHA = "3e9d1f20-8c4b-4a7e-b5d6-0f1e2d3c4b5a";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
/** 9 in the morning on Thursday 3 December 2026, on the phone's own clock (in whatever zone the tests run). */
const NOW = new Date(2026, 11, 3, 9, 0).getTime();
const MINUTE = 60_000;

/** Health Connect on the phone as a test says: where steps stand, what is allowed, what Set up's box and Steps' own box
 *  allow, the totals, and each person's own set up on this phone (`health-connect-<id>.json`). */
function phone(days: unknown = []) {
  const state = {
    stepsStatus: "available",
    granted: [] as string[],
    stepsAllows: [READ_STEPS],
    allAllows: [READ_EXERCISE, READ_STEPS],
    days,
    reads: 0,
    asks: 0,
    allAsks: 0,
    disconnects: 0,
    fail: false,
    links: new Map<string, ReturnType<typeof memory>>(),
  };
  const native: HealthNative = {
    status: () => "available",
    ownApp: () => "com.kwazo.app",
    granted: () => Promise.resolve(state.granted),
    ask: () => Promise.resolve([]),
    askAll: () => {
      state.allAsks += 1;
      state.granted = [...new Set([...state.granted, ...state.allAllows])];
      return Promise.resolve(state.allAllows);
    },
    sessions: () => Promise.resolve([]),
    session: () => Promise.resolve(null),
    askRoute: () => Promise.resolve(null),
    disconnect: () => {
      state.disconnects += 1;
      state.granted = [];
      return Promise.resolve(true);
    },
    disconnectPending: () => false,
    openSettings: () => true,
    openStore: () => true,
    setPrivacyUrl: () => true,
    stepsStatus: () => state.stepsStatus,
    askWeight: () => Promise.resolve([]),
    weighIns: () => Promise.resolve(null),
    askSteps: () => {
      state.asks += 1;
      state.granted = [...new Set([...state.granted, ...state.stepsAllows])];
      return Promise.resolve(state.stepsAllows);
    },
    stepDays: () => {
      state.reads += 1;
      if (state.fail) return Promise.reject(new Error("Health Connect did not answer"));
      return Promise.resolve(state.granted.includes(READ_STEPS) ? state.days : null);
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

/** A server as the sender sees it: each body sent, every one read through the server's own shape. */
function server(answer: () => StepsSent = () => ({ kind: "sent" })) {
  const sent: StepDaysRequest[] = [];
  return {
    sent,
    send: (body: StepDaysRequest): Promise<StepsSent> => {
      sent.push(stepDaysRequestSchema.parse(body));
      return Promise.resolve(answer());
    },
  };
}

/** The person's set up (one for runs and steps), from their own file on this phone. */
function linkFor(userId: string, p: ReturnType<typeof phone>) {
  const kept = p.state.links.get(userId) ?? memory();
  p.state.links.set(userId, kept);
  return createHealthLink({ userId, native: p.native, store: kept.store });
}

function stepsFor(p: ReturnType<typeof phone>, m: ReturnType<typeof memory>, s: ReturnType<typeof server>, clock = { at: NOW }, more: { who?: string; othersHere?: () => boolean } = {}) {
  const { who = RAVI, ...rest } = more;
  return createSteps({ native: p.native, store: m.store, send: s.send, now: () => clock.at, timeZone: () => "Asia/Kolkata", link: linkFor(who, p), ...rest });
}

/** Ravi set up on this phone; his steps file, as kept (`more`: the days sent). */
function setUpOn(p: ReturnType<typeof phone>, more: Record<string, unknown> = {}) {
  p.state.links.set(RAVI, memory(JSON.stringify({ version: 1, connected: true })));
  return memory(JSON.stringify({ version: 1, sent: [], sentAt: null, ...more }));
}
const linkText = (p: ReturnType<typeof phone>, who: string) => p.state.links.get(who)?.file.text ?? null;

describe("the worst thing: another person's steps shown or sent as yours", () => {
  it("Asha signs in on the phone where Ravi set up steps: Android still lets the app read, and nothing is read, shown or sent for her", async () => {
    const p = phone([["2026-12-03", 6240]]);
    const ravi = server();
    const raviSteps = stepsFor(p, memory(), ravi);
    await raviSteps.start();
    expect(await raviSteps.connect()).toBe("on");
    expect(raviSteps.view().days).toEqual([["2026-12-03", 6240]]);
    expect(ravi.sent).toHaveLength(1);
    raviSteps.stop();

    // Ravi signs out; Asha signs in. Android's permission is the app's, and still given.
    expect(p.state.granted).toContain(READ_STEPS);
    const asha = server();
    const ashaSteps = stepsFor(p, memory(), asha, { at: NOW }, { who: ASHA });
    await ashaSteps.start();
    expect(ashaSteps.view().phase).toBe("off");
    expect(ashaSteps.view().days).toBeNull();
    const readsBefore = p.state.reads;
    await ashaSteps.read(true);
    expect(p.state.reads).toBe(readsBefore);
    expect(asha.sent).toEqual([]);
  });

  it("steps are sent only while their own person is signed in: Ravi's sender, asked while Asha is in, sends nothing", async () => {
    const asked: unknown[] = [];
    let who = RAVI;
    const fake = {
      state: () => ({ kind: "in", user: { id: who } }),
      signedIn: (request: unknown) => {
        asked.push(request);
        return Promise.resolve({ kind: "ok", data: { kept: 1, ignored: 0 } });
      },
    };
    // Only `state` and `signedIn` are used by the sender.
    const send = stepsSender(fake as unknown as Session, RAVI);
    const body: StepDaysRequest = { readAt: NOW, zone: "Asia/Kolkata", days: [{ day: "2026-12-03", steps: 6240 }] };
    who = ASHA;
    expect(await send(body)).toEqual({ kind: "later" });
    expect(asked).toEqual([]);
    who = RAVI;
    expect(await send(body)).toEqual({ kind: "sent" });
    expect(asked).toEqual([{ method: "PUT", path: "/v1/me/step-days", body, waitMs: 30_000 }]);
  });

  it("a read still on its way when Ravi signs out is never shown or sent", async () => {
    const p = phone([["2026-12-03", 6240]]);
    let answer: (days: unknown) => void = () => undefined;
    p.native.stepDays = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    const s = server();
    const steps = stepsFor(p, setUpOn(p), s);
    p.state.granted = [READ_STEPS];
    const started = steps.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    steps.stop();
    answer([["2026-12-03", 6240]]);
    await started;
    expect(steps.view().days).toBeNull();
    expect(s.sent).toEqual([]);
  });

  it("a day's number is Health Connect's own total, never added up here: a watch's steps over the phone's minutes give a total that went down, and it is shown and sent as it is", async () => {
    const p = phone([["2026-12-03", 4000]]);
    p.state.granted = [READ_STEPS];
    const s = server();
    const clock = { at: NOW };
    const steps = stepsFor(p, setUpOn(p), s, clock);
    await steps.start();
    expect(steps.view().days).toEqual([["2026-12-03", 4000]]);
    // The watch's app wrote its steps for the same walk: Health Connect counts each step once, and now gives 3,700.
    p.state.days = [["2026-12-03", 3700]];
    clock.at += SEND_AGAIN_MS;
    await steps.read(true);
    expect(steps.view().days).toEqual([["2026-12-03", 3700]]);
    expect(s.sent.map((b) => b.days)).toEqual([[{ day: "2026-12-03", steps: 4000 }], [{ day: "2026-12-03", steps: 3700 }]]);
  });

  it("two people set up on one phone: each one's own file says so, and Ravi's Disconnect leaves Asha's set up", async () => {
    const p = phone([["2026-12-03", 6240]]);
    const raviFile = memory();
    const ashaFile = memory();
    const raviSteps = stepsFor(p, raviFile, server(), { at: NOW }, { othersHere: () => false });
    await raviSteps.start();
    await raviSteps.connect();
    raviSteps.stop();
    const ashaSteps = stepsFor(p, ashaFile, server(), { at: NOW }, { who: ASHA, othersHere: () => true });
    await ashaSteps.start();
    expect(ashaSteps.view()).toMatchObject({ phase: "off", othersHere: true, days: null });
    await ashaSteps.connect();
    expect(ashaSteps.view().phase).toBe("on");
    ashaSteps.stop();
    const again = stepsFor(p, raviFile, server());
    await again.start();
    await again.disconnect();
    expect(JSON.parse(linkText(p, RAVI) ?? "")).toEqual({ version: 1, connected: false });
    expect(JSON.parse(linkText(p, ASHA) ?? "")).toEqual({ version: 1, connected: true, weightAsked: true });
  });
});

describe("the days shown and the days sent", () => {
  it("the last seven days, today last, a day with no steps as 0, across the end of a month", () => {
    const now = new Date(2026, 11, 2, 23, 59);
    expect(lastDays([["2026-11-30", 8930], ["2026-12-02", 9214], ["2026-11-20", 5]], now, 7)).toEqual([
      ["2026-11-26", 0],
      ["2026-11-27", 0],
      ["2026-11-28", 0],
      ["2026-11-29", 0],
      ["2026-11-30", 8930],
      ["2026-12-01", 0],
      ["2026-12-02", 9214],
    ]);
    expect(phoneDay(new Date(2026, 0, 1, 0, 0))).toBe("2026-01-01");
  });

  it("only the days that changed since the server took them; a day deleted in Health Connect is sent as 0; a day over the most never", () => {
    const now = new Date(NOW);
    const sent: [string, number][] = [["2026-12-01", 6577], ["2026-12-02", 9214], ["2026-11-30", 8930]];
    const read: [string, number][] = [["2026-12-01", 6577], ["2026-12-02", 9500], ["2026-12-03", STEPS_DAY_MOST + 1], ["2026-11-29", 4105]];
    expect(changedDays(read, sent, now)).toEqual([
      { day: "2026-11-29", steps: 4105 },
      { day: "2026-11-30", steps: 0 },
      { day: "2026-12-02", steps: 9500 },
    ]);
    // A day never sent and still without steps is not sent.
    expect(changedDays([], [], now)).toEqual([]);
  });

  // The two extra passes over watch data (40f, H4): Apple never says Steps was switched off, it answers with nothing at all.
  it.each<[string, [string, number][]]>([
    ["no days at all", []],
    ["days with no steps in any of them", [["2026-12-02", 0], ["2026-12-03", 0]]],
  ])("a reading with %s is Steps switched off: nothing the server has is written over", (_name, read) => {
    expect(changedDays(read, [["2026-12-01", 7000], ["2026-12-02", 9214]], new Date(NOW))).toEqual([]);
  });

  it("Steps switched off in Apple Health after five days were sent: nothing is sent; switched on again, only what changed goes", async () => {
    const days: [string, number][] = [["2026-11-29", 7000], ["2026-11-30", 7001], ["2026-12-01", 7002], ["2026-12-02", 7003], ["2026-12-03", 7004]];
    const p = phone(days);
    const m = setUpOn(p);
    p.state.granted = [READ_STEPS];
    const out = server();
    const clock = { at: NOW };
    const steps = stepsFor(p, m, out, clock);
    await steps.start();
    expect(out.sent).toHaveLength(1);
    p.state.days = [];
    clock.at += 10 * MINUTE;
    await steps.read(true);
    expect(out.sent).toHaveLength(1);
    p.state.days = [...days.slice(0, 4), ["2026-12-03", 7500]];
    clock.at += 10 * MINUTE;
    await steps.read(true);
    expect(out.sent[1]?.days).toEqual([{ day: "2026-12-03", steps: 7500 }]);
  });

  it("a day the server holds from a clock that ran ahead is sent again until it stands; the days that stand are not (L3)", async () => {
    const p = phone([["2026-12-02", 9214], ["2026-12-03", 9000]]);
    const m = setUpOn(p);
    p.state.granted = [READ_STEPS];
    const answers: StepsSent[] = [{ kind: "sent", taken: ["2026-12-02"] }, { kind: "sent" }];
    const out = server(() => answers.shift() ?? { kind: "sent" });
    const clock = { at: NOW };
    const steps = stepsFor(p, m, out, clock);
    await steps.start();
    expect(stepsFileSchema.parse(JSON.parse(m.file.text ?? "")).sent).toEqual([["2026-12-02", 9214]]);
    clock.at += SEND_AGAIN_MS;
    await steps.read(true);
    expect(out.sent.map((b) => b.days.map((d) => d.day))).toEqual([["2026-12-02", "2026-12-03"], ["2026-12-03"]]);
    clock.at += SEND_AGAIN_MS;
    await steps.read(true);
    expect(out.sent).toHaveLength(2);
  });

  it.each([
    ["every day stands", { kind: "ok", data: { kept: 2, ignored: 0 } }, { kind: "sent" }],
    ["one of them does not", { kind: "ok", data: { kept: 2, ignored: 0, taken: ["2026-12-02"] } }, { kind: "sent", taken: ["2026-12-02"] }],
    ["none was kept", { kind: "ok", data: { kept: 0, ignored: 2 } }, { kind: "later" }],
    ["the app's own fault", { kind: "refused", status: 400, message: "days: each day once" }, { kind: "sent" }],
    ["a server not updated yet", { kind: "refused", status: 404, message: "Route PUT:/v1/me/step-days not found" }, { kind: "later" }],
    ["not allowed now", { kind: "refused", status: 403, message: "No" }, { kind: "later" }],
    ["a fault of the server's", { kind: "refused", status: 500, message: "No" }, { kind: "later" }],
  ])("what the server says of the days: %s", async (_name, answer, expected) => {
    const fake = { state: () => ({ kind: "in", user: { id: RAVI } }), signedIn: () => Promise.resolve(answer) };
    // Only `state` and `signedIn` are used by the sender.
    expect(await stepsSender(fake as unknown as Session, RAVI)({ readAt: NOW, zone: "Asia/Kolkata", days: [{ day: "2026-12-03", steps: 1 }] })).toEqual(expected);
  });

  it("set up: Android's one box for runs and steps, then the days are read and sent, each day once", async () => {
    const p = phone([["2026-12-01", 6577], ["2026-12-02", 9214], ["2026-12-03", 6240]]);
    const s = server();
    const m = memory();
    const steps = stepsFor(p, m, s);
    await steps.start();
    expect(steps.view().phase).toBe("off");
    expect(p.state.reads).toBe(0);
    expect(await steps.connect()).toBe("on");
    expect([p.state.allAsks, p.state.asks]).toEqual([1, 0]);
    expect(steps.view()).toMatchObject({ phase: "on", failed: false, days: [["2026-12-01", 6577], ["2026-12-02", 9214], ["2026-12-03", 6240]] });
    expect(s.sent).toEqual([{ readAt: NOW, zone: "Asia/Kolkata", days: [{ day: "2026-12-01", steps: 6577 }, { day: "2026-12-02", steps: 9214 }, { day: "2026-12-03", steps: 6240 }] }]);
    expect(stepsFileSchema.parse(JSON.parse(m.file.text ?? ""))).toEqual({ version: 1, sent: [["2026-12-01", 6577], ["2026-12-02", 9214], ["2026-12-03", 6240]], sentAt: NOW });
    expect(JSON.parse(linkText(p, RAVI) ?? "")).toEqual({ version: 1, connected: true, weightAsked: true });
  });

  it("Android said no to everything: nothing is read, the box stays at Set up, and nothing is written", async () => {
    const p = phone([["2026-12-03", 6240]]);
    p.state.allAllows = [];
    const s = server();
    const m = memory();
    const steps = stepsFor(p, m, s);
    await steps.start();
    expect(await steps.connect()).toBe("refused");
    expect(steps.view().phase).toBe("off");
    expect(p.state.reads).toBe(0);
    expect(s.sent).toEqual([]);
    expect(m.file.text).toBeNull();
    expect(linkText(p, RAVI)).toBeNull();
  });

  it("runs allowed and Steps left off in Android's box: set up, steps not allowed, and Allow asks for Steps alone", async () => {
    const p = phone([["2026-12-03", 6240]]);
    p.state.allAllows = [READ_EXERCISE];
    const s = server();
    const steps = stepsFor(p, memory(), s);
    await steps.start();
    expect(await steps.connect()).toBe("blocked");
    expect(steps.view()).toMatchObject({ phase: "blocked", days: null });
    expect(p.state.reads).toBe(0);
    p.state.stepsAllows = [];
    expect(await steps.allow()).toBe("refused");
    expect(steps.view().phase).toBe("blocked");
    p.state.stepsAllows = [READ_STEPS];
    expect(await steps.allow()).toBe("on");
    expect([p.state.allAsks, p.state.asks]).toEqual([1, 2]);
    expect(steps.view().days).toEqual([["2026-12-03", 6240]]);
    expect(s.sent).toHaveLength(1);
  });

  it("today's total is sent again at most every five minutes; a past day that changed goes at once", async () => {
    const p = phone([["2026-12-03", 1000]]);
    p.state.granted = [READ_STEPS];
    const s = server();
    const clock = { at: NOW };
    const steps = stepsFor(p, setUpOn(p), s, clock);
    await steps.start();
    expect(s.sent).toHaveLength(1);
    p.state.days = [["2026-12-03", 1400]];
    clock.at += READ_AGAIN_MS;
    await steps.read(false);
    expect(steps.view().days).toEqual([["2026-12-03", 1400]]);
    expect(s.sent).toHaveLength(1);
    // The watch's steps for yesterday arrive: sent now, with today's.
    p.state.days = [["2026-12-02", 8000], ["2026-12-03", 1500]];
    clock.at += MINUTE;
    await steps.read(true);
    expect(s.sent).toHaveLength(2);
    expect(s.sent[1]?.days).toEqual([{ day: "2026-12-02", steps: 8000 }, { day: "2026-12-03", steps: 1500 }]);
    p.state.days = [["2026-12-02", 8000], ["2026-12-03", 1900]];
    clock.at += SEND_AGAIN_MS;
    await steps.read(true);
    expect(s.sent[2]?.days).toEqual([{ day: "2026-12-03", steps: 1900 }]);
  });

  it("read again at most every minute, unless asked", async () => {
    const p = phone([["2026-12-03", 1000]]);
    p.state.granted = [READ_STEPS];
    const clock = { at: NOW };
    const steps = stepsFor(p, setUpOn(p), server(), clock);
    await steps.start();
    expect(p.state.reads).toBe(1);
    clock.at += READ_AGAIN_MS - 1;
    await steps.read(false);
    expect(p.state.reads).toBe(1);
    clock.at += 1;
    await steps.read(false);
    expect(p.state.reads).toBe(2);
    await steps.read(true);
    expect(p.state.reads).toBe(3);
  });

  // 43h, the re-check's N1: read just before midnight, the app opened again just after waited out the minute on yesterday's.
  it("a reading of yesterday is read again at once, however new", async () => {
    const p = phone([["2026-12-03", 1000]]);
    p.state.granted = [READ_STEPS];
    const clock = { at: new Date(2026, 11, 3, 23, 59, 50).getTime() };
    const steps = stepsFor(p, setUpOn(p), server(), clock);
    await steps.start();
    p.state.days = [["2026-12-03", 1000], ["2026-12-04", 7]];
    clock.at += 30_000;
    expect(stepsToday(steps.view(), new Date(clock.at), false)).toEqual({ kind: "loading" });
    await steps.read(false);
    expect(stepsToday(steps.view(), new Date(clock.at), false)).toEqual({ kind: "count", steps: 7 });
  });

  it("nothing could go (no connection, the server busy): the days are sent again with the next read, never lost", async () => {
    const p = phone([["2026-12-03", 2500]]);
    p.state.granted = [READ_STEPS];
    let answer: StepsSent = { kind: "later" };
    const s = server(() => answer);
    const m = setUpOn(p);
    const clock = { at: NOW };
    const steps = stepsFor(p, m, s, clock);
    await steps.start();
    expect(stepsFileSchema.parse(JSON.parse(m.file.text ?? "")).sent).toEqual([]);
    answer = { kind: "sent" };
    clock.at += MINUTE;
    await steps.read(true);
    expect(s.sent.map((b) => b.days)).toEqual([[{ day: "2026-12-03", steps: 2500 }], [{ day: "2026-12-03", steps: 2500 }]]);
    expect(stepsFileSchema.parse(JSON.parse(m.file.text ?? "")).sent).toEqual([["2026-12-03", 2500]]);
  });

  it("an answer the phone cannot read (a day twice, a part step, a list of something else) is no answer: said once, nothing sent", async () => {
    for (const bad of [[["2026-12-03", 5], ["2026-12-03", 6]], [["2026-12-03", 12.5]], [["2026-12-03", -1]], "6240", [{ day: "2026-12-03", steps: 6240 }]]) {
      const p = phone(bad);
      p.state.granted = [READ_STEPS];
      const s = server();
      const steps = stepsFor(p, setUpOn(p), s);
      await steps.start();
      expect(steps.view()).toMatchObject({ phase: "on", failed: true, days: null });
      expect(s.sent).toEqual([]);
    }
  });
});

describe("today's steps on the Dashboard (43h): never a 0 for steps nobody read", () => {
  const now = new Date(NOW);
  const week: [string, number][] = [["2026-12-02", 9214], ["2026-12-03", 6240]];
  const yesterday: [string, number][] = [["2026-12-02", 9214]];
  const at = (phase: StepsView["phase"], days: StepsView["days"], failed = false, readOn: string | null = days === null ? null : "2026-12-03"): StepsView => ({ phase, days, readOn, failed, othersHere: false });
  it.each([
    ["still being read", at("loading", null), false, { kind: "loading" }],
    ["set up, the first read on its way", at("on", null), false, { kind: "loading" }],
    ["set up, and the read failed", at("on", null, true), false, { kind: "failed" }],
    ["today's number", at("on", week), false, { kind: "count", steps: 6240 }],
    ["today's number stays when a later read fails", at("on", week, true), false, { kind: "count", steps: 6240 }],
    ["read, and no steps today yet: a true 0", at("on", yesterday), false, { kind: "count", steps: 0 }],
    ["the app left open overnight: yesterday's reading, today not read yet", at("on", yesterday, false, "2026-12-02"), false, { kind: "loading" }],
    ["yesterday's reading, and today's read failed", at("on", yesterday, true, "2026-12-02"), false, { kind: "failed" }],
    ["read this morning with none yet, and a later read failed", at("on", yesterday, true), false, { kind: "count", steps: 0 }],
    ["Android's first day, nothing counted yet: a true 0", at("on", []), false, { kind: "count", steps: 0 }],
    ["an iPhone handing over none at all", at("on", []), true, { kind: "ask", why: "notFound" }],
    ["an iPhone's number", at("on", week), true, { kind: "count", steps: 6240 }],
    ["not set up", at("off", null), false, { kind: "ask", why: "off" }],
    ["set up, Steps not allowed, days held from before", at("blocked", week), false, { kind: "ask", why: "blocked" }],
    ["Health Connect to be updated", at("update", null), false, { kind: "ask", why: "update" }],
    ["a phone that cannot count steps", at("none", null), false, { kind: "none" }],
  ] as const)("%s", (_, view, iPhone, says) => {
    expect(stepsToday(view, now, iPhone)).toEqual(says);
  });
});

describe("where steps stand", () => {
  it("no Health Connect code on the phone, Android 13 or older, Health Connect to be updated", async () => {
    const none = createSteps({ native: null, store: memory().store, send: server().send, timeZone: () => "Asia/Kolkata", link: createHealthLink({ userId: RAVI, native: null, store: memory().store }) });
    await none.start();
    expect(none.view().phase).toBe("none");
    const old = phone();
    old.state.stepsStatus = "none";
    const oldSteps = stepsFor(old, setUpOn(old), server());
    await oldSteps.start();
    expect(oldSteps.view().phase).toBe("none");
    const update = phone();
    update.state.stepsStatus = "update";
    const updateSteps = stepsFor(update, memory(), server());
    await updateSteps.start();
    expect(updateSteps.view().phase).toBe("update");
  });

  it("a copy of the app built before steps: no steps calls, and steps cannot be set up", async () => {
    const p = phone();
    const older = { ...p.native, stepsStatus: undefined, askSteps: undefined, stepDays: undefined, askAll: undefined };
    // The Android code of an older copy has no steps calls: the bridge's type says they are there.
    const olderNative = older as unknown as HealthNative;
    const steps = createSteps({ native: olderNative, store: memory().store, send: server().send, timeZone: () => "Asia/Kolkata", link: createHealthLink({ userId: RAVI, native: olderNative, store: memory().store }) });
    await steps.start();
    expect(steps.view().phase).toBe("none");
    expect(await steps.connect()).toBe("refused");
  });

  it("set up, then Steps turned off in Health Connect: blocked, nothing read; allowed again, read again", async () => {
    const p = phone([["2026-12-03", 6240]]);
    const s = server();
    const steps = stepsFor(p, setUpOn(p), s);
    await steps.start();
    expect(steps.view().phase).toBe("blocked");
    expect(p.state.reads).toBe(0);
    expect(await steps.allow()).toBe("on");
    expect(steps.view().days).toEqual([["2026-12-03", 6240]]);
  });

  it("Disconnect: Android's permissions are taken back, KWAZO stops reading, the person is not set up; the days the server took stay noted", async () => {
    const p = phone([["2026-12-03", 6240]]);
    p.state.granted = [READ_STEPS, READ_EXERCISE];
    const m = setUpOn(p, { sent: [["2026-12-03", 6240]], sentAt: NOW });
    const steps = stepsFor(p, m, server());
    await steps.start();
    await steps.disconnect();
    expect(p.state.disconnects).toBe(1);
    expect(steps.view()).toMatchObject({ phase: "off", days: null });
    expect(JSON.parse(linkText(p, RAVI) ?? "")).toEqual({ version: 1, connected: false });
    expect(stepsFileSchema.parse(JSON.parse(m.file.text ?? ""))).toEqual({ version: 1, sent: [["2026-12-03", 6240]], sentAt: NOW });
    const reads = p.state.reads;
    await steps.read(true);
    expect(p.state.reads).toBe(reads);
  });
});
