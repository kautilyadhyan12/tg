import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { WEIGH_INS_SEND_MOST, weighInFromAppSchema, type WeighInFromApp } from "@app/shared";

// The phone's own hash, as the phone's: Node's here.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: (_algorithm: string, data: Uint8Array) => Promise.resolve(Uint8Array.from(createHash("sha256").update(data).digest()).buffer),
}));

// Weight from a smart scale through Google Health Connect (ROADMAP Stage 5 item 40c), the phone's side: whose weighings
// are read, which are sent, as whom, and once.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: somebody else's weight taken as theirs, which moves their day's
// calories. Android lets the APP read Health Connect, and a scale's weighings are whoever's account its app is: somebody
// who signs in after another must read and send nothing until they set it up themselves, and never under the other's
// ids. That comes first.
import { createHealthLink } from "../src/watch/healthLink";
import type { HealthNative } from "../src/watch/healthNative";
import { BODY_LOOK_AGAIN_MS, LOOK_AGAIN_MS, READ_WEIGHT, createWeighIns, toSend, weighInId, weighInsSender, type WeighInsSent } from "../src/watch/weightSync";
type Session = Parameters<typeof weighInsSender>[0];

const RAVI = "7b0c8a52-6f0e-4d59-9a3c-1f2e3d4c5b6a";
const ASHA = "3e9d1f20-8c4b-4a7e-b5d6-0f1e2d3c4b5a";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
const RENPHO = "com.qingniu.renpho";
const NOW = new Date(2026, 11, 4, 9, 0).getTime();
const MINUTE = 60_000;
const DAY = 86_400_000;

type Held = [string, number, number, string, string | null];
/** Ravi's scale: a weighing each morning for a week, by Renpho's app. */
const WEEK: Held[] = [0, 1, 2, 3, 4, 5, 6].map((d): Held => [`rp-${String(d)}`, NOW - d * DAY - 2 * 60 * MINUTE, 82 + d * 0.1, RENPHO, "Renpho"]);

/** Health Connect on the phone as a test says: what is allowed, what Set up's box and Weight's own box allow, the
 *  weighings held, and each person's own set up on this phone. */
function phone(held: unknown = WEEK) {
  const state = {
    status: "available",
    granted: [] as string[],
    allAllows: [READ_EXERCISE, READ_WEIGHT],
    weightAllows: [READ_WEIGHT],
    held,
    reads: [] as [number, number][],
    allAsks: 0,
    weightAsks: 0,
    fail: false,
    links: new Map<string, ReturnType<typeof memory>>(),
  };
  const native: HealthNative = {
    status: () => state.status,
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
    askWeight: () => {
      state.weightAsks += 1;
      state.granted = [...new Set([...state.granted, ...state.weightAllows])];
      return Promise.resolve(state.weightAllows);
    },
    weighIns: (fromMs, toMs) => {
      state.reads.push([fromMs, toMs]);
      if (state.fail) return Promise.reject(new Error("Health Connect did not answer"));
      return Promise.resolve(state.granted.includes(READ_WEIGHT) ? state.held : null);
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

/** A server as the sender sees it: each send, every weighing read through the server's own shape, and what it answers. */
function server(answer: (list: WeighInFromApp[]) => WeighInsSent = (list) => ({ kind: "sent", added: list.length })) {
  const sent: WeighInFromApp[][] = [];
  return {
    sent,
    all: () => sent.flat(),
    send: (list: WeighInFromApp[]): Promise<WeighInsSent> => {
      sent.push(list.map((w) => weighInFromAppSchema.parse(w)));
      return Promise.resolve(answer(list));
    },
  };
}

/** A person's set up from their own file on this phone, and their weigh-ins from their own weight file. */
function personOn(p: ReturnType<typeof phone>, who: string, s: ReturnType<typeof server>, clock = { at: NOW }, file = memory()) {
  const kept = p.state.links.get(who) ?? memory();
  p.state.links.set(who, kept);
  const link = createHealthLink({ userId: who, native: p.native, store: kept.store });
  const weighIns = createWeighIns({ userId: who, native: p.native, store: file.store, send: s.send, now: () => clock.at, link });
  return { link, weighIns, file, linkFile: kept };
}

/** Ravi set up on this phone, asked about weight and allowed it. */
function setUp(p: ReturnType<typeof phone>, who = RAVI, link: Record<string, unknown> = { version: 1, connected: true, weightAsked: true, weightAllowed: true }) {
  p.state.links.set(who, memory(JSON.stringify(link)));
  p.state.granted = [READ_EXERCISE, READ_WEIGHT];
}

describe("the worst thing: somebody else's weighings sent as the person's", () => {
  it("Asha signs in on the phone where Ravi set up: Android still lets the app read, and nothing is read or sent for her", async () => {
    const p = phone();
    const raviServer = server();
    const ravi = personOn(p, RAVI, raviServer);
    await ravi.weighIns.start();
    expect(await ravi.weighIns.connect()).toBe("on");
    expect(raviServer.all()).toHaveLength(7);
    ravi.weighIns.stop();

    // Ravi signs out; Asha signs in. Android's permission is the app's, and still given.
    expect(p.state.granted).toContain(READ_WEIGHT);
    const reads = p.state.reads.length;
    const ashaServer = server();
    const asha = personOn(p, ASHA, ashaServer);
    await asha.weighIns.start();
    await asha.weighIns.read(true);
    expect(asha.weighIns.view().phase).toBe("off");
    expect(p.state.reads).toHaveLength(reads);
    expect(ashaServer.sent).toEqual([]);
  });

  it("the same weighing has another id for each person: the server can never file Ravi's under Asha's", async () => {
    const forRavi = await weighInId(RAVI, "rp-0");
    const forAsha = await weighInId(ASHA, "rp-0");
    expect(forRavi).not.toBe(forAsha);
    expect(await weighInId(RAVI, "rp-0")).toBe(forRavi);
    expect(weighInFromAppSchema.shape.id.safeParse(forRavi).success).toBe(true);
  });

  it("Asha set up herself after Ravi: she is sent the phone's weighings under her own ids, never his", async () => {
    const p = phone();
    const raviServer = server();
    const ravi = personOn(p, RAVI, raviServer);
    await ravi.weighIns.start();
    await ravi.weighIns.connect();
    ravi.weighIns.stop();
    const ashaServer = server();
    const asha = personOn(p, ASHA, ashaServer);
    await asha.weighIns.start();
    expect(await asha.weighIns.connect()).toBe("on");
    const hers = new Set(ashaServer.all().map((w) => w.id));
    expect(raviServer.all().some((w) => hers.has(w.id))).toBe(false);
  });

  it("weighings are sent only while their own person is signed in: Ravi's sender, asked while Asha is in, sends nothing", async () => {
    const asked: unknown[] = [];
    let who = RAVI;
    const fake = {
      state: () => ({ kind: "in", user: { id: who } }),
      signedIn: (request: unknown) => {
        asked.push(request);
        return Promise.resolve({ kind: "ok", data: { results: [{ id: "a0a0a0a0-0000-4000-8000-000000000000", status: "added" }] } });
      },
    };
    // Only `state` and `signedIn` are used by the sender.
    const send = weighInsSender(fake as unknown as Session, RAVI);
    const one: WeighInFromApp = { id: "a0a0a0a0-0000-4000-8000-000000000000", measuredAt: new Date(NOW).toISOString(), weightKg: 82, app: RENPHO, appName: "Renpho" };
    who = ASHA;
    expect(await send([one])).toEqual({ kind: "later" });
    expect(asked).toEqual([]);
    who = RAVI;
    expect(await send([one])).toEqual({ kind: "sent", added: 1 });
    expect(asked).toEqual([{ method: "POST", path: "/v1/nutrition/body-measurements/from-app", body: { weighIns: [one] }, waitMs: 30_000 }]);
  });

  // Found on Kd's phone (2026-12-04): Asha set up before weight was read, so she was never asked about it; Ravi then
  // allowed Weight, which Android gives the APP. Her account must not take the phone's weighings until she allows it.
  it("Asha set up before weight was read; Ravi then allowed Weight on this phone: nothing is read or sent for her until she presses Allow", async () => {
    const p = phone();
    p.state.links.set(ASHA, memory(JSON.stringify({ version: 1, connected: true })));
    const raviServer = server();
    const ravi = personOn(p, RAVI, raviServer);
    await ravi.weighIns.start();
    expect(await ravi.weighIns.connect()).toBe("on");
    ravi.weighIns.stop();
    expect(p.state.granted).toContain(READ_WEIGHT);

    const reads = p.state.reads.length;
    const ashaServer = server();
    const asha = personOn(p, ASHA, ashaServer);
    await asha.weighIns.start();
    await asha.weighIns.read(true);
    expect(asha.weighIns.view().phase).toBe("ask");
    expect(asha.link.view().weightAsked).toBe(false);
    expect(p.state.reads).toHaveLength(reads);
    expect(ashaServer.sent).toEqual([]);
    // Her own Allow: Android already allows the app, so no box shows; from then on, she has chosen it.
    expect(await asha.weighIns.allow()).toBe("on");
    expect(ashaServer.all()).toHaveLength(7);
  });

  // Round one, H1: Asha turned Weight off in Android's box at her own Set up; Ravi then allowed it, which Android gives the
  // APP. Her own answer stands: nothing of the phone's weighings is hers until she allows it herself.
  it("Asha turned Weight off at her own Set up; Ravi then allowed it on this phone: nothing is read or sent for her until she presses Allow", async () => {
    const p = phone();
    p.state.allAllows = [READ_EXERCISE];
    const ashaServer = server();
    const asha = personOn(p, ASHA, ashaServer);
    await asha.weighIns.start();
    expect(await asha.weighIns.connect()).toBe("blocked");
    asha.weighIns.stop();

    p.state.allAllows = [READ_EXERCISE, READ_WEIGHT];
    const raviServer = server();
    const ravi = personOn(p, RAVI, raviServer);
    await ravi.weighIns.start();
    expect(await ravi.weighIns.connect()).toBe("on");
    ravi.weighIns.stop();
    expect(p.state.granted).toContain(READ_WEIGHT);

    const reads = p.state.reads.length;
    const again = personOn(p, ASHA, ashaServer);
    await again.weighIns.start();
    await again.weighIns.read(true);
    expect(again.weighIns.view().phase).not.toBe("on");
    expect(p.state.reads).toHaveLength(reads);
    expect(ashaServer.sent).toEqual([]);
    // Her own Allow, from now on.
    expect(await again.weighIns.allow()).toBe("on");
    expect(ashaServer.all()).toHaveLength(7);
  });

  // The re-check, L7: Android taking Weight back (her switching it off in Health Connect, or anybody's Disconnect) is kept as
  // her no; another account's yes afterwards is never taken as hers.
  it("Asha allowed Weight, then switched it off in Health Connect; Ravi then allowed it: nothing comes in for her until she presses Allow again", async () => {
    const p = phone();
    const ashaServer = server();
    const clock = { at: NOW };
    const asha = personOn(p, ASHA, ashaServer, clock);
    await asha.weighIns.start();
    expect(await asha.weighIns.connect()).toBe("on");
    expect(ashaServer.all()).toHaveLength(7);
    p.state.granted = [READ_EXERCISE];
    await asha.weighIns.recheck();
    expect(asha.weighIns.view().phase).toBe("blocked");
    expect(asha.link.view().weightAllowed).toBe(false);
    asha.weighIns.stop();

    p.state.granted = [READ_EXERCISE, READ_WEIGHT];
    p.state.held = [...WEEK, ["rp-new", NOW - MINUTE, 81.9, RENPHO, "Renpho"]];
    const again = personOn(p, ASHA, ashaServer, clock, asha.file);
    await again.weighIns.start();
    expect(again.weighIns.view().phase).toBe("ask");
    expect(ashaServer.all()).toHaveLength(7);
    // Her own Allow again (Android shows no box: it already allows the app).
    expect(await again.weighIns.allow()).toBe("on");
    expect(ashaServer.all().map((w) => w.weightKg).at(-1)).toBe(81.9);
  });

  it("Health Connect not answering which permissions it gives keeps her yes: a fault never takes her answer away", async () => {
    const p = phone();
    setUp(p);
    const ravi = personOn(p, RAVI, server());
    await ravi.weighIns.start();
    expect(ravi.weighIns.view().phase).toBe("on");
    p.native.granted = () => Promise.reject(new Error("Health Connect did not answer"));
    await ravi.weighIns.recheck();
    expect(ravi.link.view().weightAllowed).toBe(true);
  });

  it("a read still on its way when Ravi signs out is never sent", async () => {
    const p = phone();
    setUp(p);
    let answer: (held: unknown) => void = () => undefined;
    p.native.weighIns = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    const s = server();
    const ravi = personOn(p, RAVI, s);
    const started = ravi.weighIns.start();
    await new Promise((resolve) => setTimeout(resolve, 0));
    ravi.weighIns.stop();
    answer(WEEK);
    await started;
    expect(s.sent).toEqual([]);
  });
});

describe("what is sent, and once", () => {
  it("the last 30 days are read, oldest first, each with its app's name and its weight in kilograms", async () => {
    const p = phone();
    setUp(p);
    const s = server();
    const ravi = personOn(p, RAVI, s);
    await ravi.weighIns.start();
    expect(p.state.reads).toEqual([[NOW - 30 * DAY, NOW]]);
    expect(s.all().map((w) => [w.weightKg, w.appName, w.app, w.measuredAt])).toEqual(
      [...WEEK].reverse().map(([, at, kg]) => [kg, "Renpho", RENPHO, new Date(at).toISOString()]),
    );
  });

  it("a weighing sent is never sent again, from this read or the next; one new on the scale goes alone", async () => {
    const p = phone();
    setUp(p);
    const s = server();
    const clock = { at: NOW };
    const ravi = personOn(p, RAVI, s, clock);
    await ravi.weighIns.start();
    expect(s.sent).toHaveLength(1);
    clock.at += LOOK_AGAIN_MS;
    p.state.held = [...WEEK, ["rp-new", clock.at - MINUTE, 81.9, RENPHO, "Renpho"]];
    await ravi.weighIns.read(false);
    expect(s.sent).toHaveLength(2);
    expect(s.sent[1]?.map((w) => w.weightKg)).toEqual([81.9]);
    // Read again: nothing new, nothing sent.
    clock.at += LOOK_AGAIN_MS;
    await ravi.weighIns.read(false);
    expect(s.sent).toHaveLength(2);
    // And after the app is opened again, from the person's own file.
    const again = personOn(p, RAVI, s, clock, ravi.file);
    await again.weighIns.start();
    expect(s.sent).toHaveLength(2);
  });

  it("a weight that cannot be the person's is never sent; an app with no name is said as Google Health Connect", async () => {
    const p = phone([
      ["bag", NOW - DAY, 4.2, RENPHO, "Renpho"],
      ["low", NOW - DAY + 1, 19.99, RENPHO, "Renpho"],
      ["fault", NOW - DAY + 2, 6553.5, RENPHO, "Renpho"],
      ["no-name", NOW - DAY + 3, 80, "com.example.scale", null],
      ["ok", NOW - DAY + 4, 400, RENPHO, "Renpho"],
    ]);
    setUp(p);
    const s = server();
    await personOn(p, RAVI, s).weighIns.start();
    expect(s.all().map((w) => [w.weightKg, w.appName])).toEqual([
      [80, "Google Health Connect"],
      [400, "Renpho"],
    ]);
  });

  it("more than a hundred go a hundred at a time; one that cannot go stops the rest, and they go on the next look", async () => {
    const many: Held[] = Array.from({ length: 250 }, (_, i): Held => [`w-${String(i)}`, NOW - 29 * DAY + i * 60 * MINUTE, 80, RENPHO, "Renpho"]);
    const p = phone(many);
    setUp(p);
    let answers = 0;
    const s = server((list) => (++answers === 2 ? { kind: "later" } : { kind: "sent", added: list.length }));
    const clock = { at: NOW };
    const ravi = personOn(p, RAVI, s, clock);
    await ravi.weighIns.start();
    expect(s.sent.map((l) => l.length)).toEqual([WEIGH_INS_SEND_MOST, WEIGH_INS_SEND_MOST]);
    clock.at += LOOK_AGAIN_MS;
    await ravi.weighIns.read(false);
    // The first hundred were answered: never sent again.
    expect(s.sent.slice(2).map((l) => l.length)).toEqual([100, 50]);
    expect(new Set(s.all().slice(100).map((w) => w.id)).size).toBe(250 - 100);
  });

  // Round one, L2: one weighing the server would refuse never goes in a send, so the others are never refused with it.
  it("a weighing the server would refuse (a package Android never writes, a year past 9999) is left out; the rest go, and it is not read again", async () => {
    const p = phone([
      ["bad-app", NOW - 3 * DAY, 82.4, "", "Renpho"],
      ["far-ahead", 253_402_300_800_000 + DAY, 82.3, RENPHO, "Renpho"],
      ["good", NOW - 2 * DAY, 82.2, RENPHO, "Renpho"],
    ]);
    setUp(p);
    const s = server();
    const clock = { at: NOW };
    const ravi = personOn(p, RAVI, s, clock);
    await ravi.weighIns.start();
    expect(s.sent).toHaveLength(1);
    expect(s.all().map((w) => w.weightKg)).toEqual([82.2]);
    clock.at += LOOK_AGAIN_MS;
    await ravi.weighIns.read(false);
    expect(s.sent).toHaveLength(1);
  });

  it("a server without the route answers 404: nothing is remembered as sent, and the next look sends them all", async () => {
    const p = phone();
    setUp(p);
    let first = true;
    const s = server(() => (first ? { kind: "later" } : { kind: "sent", added: 7 }));
    const clock = { at: NOW };
    const ravi = personOn(p, RAVI, s, clock);
    await ravi.weighIns.start();
    first = false;
    clock.at += LOOK_AGAIN_MS;
    await ravi.weighIns.read(false);
    expect(s.sent.map((l) => l.length)).toEqual([7, 7]);
  });

  it("what Health Connect hands over in a shape the app cannot read sends nothing", async () => {
    const p = phone([["x", "yesterday", 80, RENPHO, "Renpho"]]);
    setUp(p);
    const s = server();
    await personOn(p, RAVI, s).weighIns.start();
    expect(s.sent).toEqual([]);
  });

  it("Health Connect not answering sends nothing, and the next look tries again", async () => {
    const p = phone();
    setUp(p);
    p.state.fail = true;
    const s = server();
    const clock = { at: NOW };
    const ravi = personOn(p, RAVI, s, clock);
    await ravi.weighIns.start();
    expect(s.sent).toEqual([]);
    p.state.fail = false;
    clock.at += MINUTE;
    await ravi.weighIns.read(false, BODY_LOOK_AGAIN_MS);
    expect(s.all()).toHaveLength(7);
  });

  it("Body reads again when weigh-ins were added, and not when none was", async () => {
    const p = phone();
    setUp(p);
    const s = server(() => ({ kind: "sent", added: 0 }));
    const ravi = personOn(p, RAVI, s);
    await ravi.weighIns.start();
    expect(ravi.weighIns.view().added).toBe(0);
    const t = server();
    const again = personOn(p, RAVI, t, { at: NOW }, memory());
    await again.weighIns.start();
    expect(again.weighIns.view().added).toBe(1);
  });

  it("coming back to the app reads at most every five minutes; Progress opened, at most every minute", async () => {
    const p = phone();
    setUp(p);
    const clock = { at: NOW };
    const ravi = personOn(p, RAVI, server(), clock);
    await ravi.weighIns.start();
    expect(p.state.reads).toHaveLength(1);
    clock.at += MINUTE - 1;
    await ravi.weighIns.read(false, BODY_LOOK_AGAIN_MS);
    await ravi.weighIns.read(false);
    expect(p.state.reads).toHaveLength(1);
    clock.at += 1;
    await ravi.weighIns.read(false, BODY_LOOK_AGAIN_MS);
    expect(p.state.reads).toHaveLength(2);
    clock.at += LOOK_AGAIN_MS - 1;
    await ravi.weighIns.read(false);
    expect(p.state.reads).toHaveLength(2);
    clock.at += 1;
    await ravi.weighIns.read(false);
    expect(p.state.reads).toHaveLength(3);
  });

  it("what was sent already is left out, and the rest go oldest first", () => {
    expect(toSend(WEEK, new Set(["rp-0", "rp-3"])).map(([id]) => id)).toEqual(["rp-6", "rp-5", "rp-4", "rp-2", "rp-1"]);
  });
});

describe("Set up and Allow, from Body", () => {
  it("Set up opens Android's one box; with weight left off there, it is 'blocked', and nothing is read", async () => {
    const p = phone();
    p.state.allAllows = [READ_EXERCISE];
    const s = server();
    const ravi = personOn(p, RAVI, s);
    await ravi.weighIns.start();
    expect(ravi.weighIns.view().phase).toBe("off");
    expect(await ravi.weighIns.connect()).toBe("blocked");
    expect(p.state.allAsks).toBe(1);
    expect(ravi.weighIns.view().phase).toBe("blocked");
    expect(p.state.reads).toEqual([]);
    expect(s.sent).toEqual([]);
  });

  it("Allow asks for Weight alone; allowed, the weighings come in", async () => {
    const p = phone();
    p.state.allAllows = [READ_EXERCISE];
    const s = server();
    const ravi = personOn(p, RAVI, s);
    await ravi.weighIns.start();
    await ravi.weighIns.connect();
    expect(await ravi.weighIns.allow()).toBe("on");
    expect(p.state.weightAsks).toBe(1);
    expect(p.state.allAsks).toBe(1);
    expect(s.all()).toHaveLength(7);
  });

  it("set up before weight was read (40b's file): never asked, so Body asks; once asked, it stays asked, and steps stay as they were", async () => {
    const p = phone();
    setUp(p, RAVI, { version: 1, connected: true, stepsAsked: false });
    p.state.granted = [READ_EXERCISE];
    const ravi = personOn(p, RAVI, server());
    await ravi.weighIns.start();
    expect(ravi.weighIns.view().phase).toBe("ask");
    expect(ravi.link.view()).toEqual({ connected: true, stepsAsked: false, weightAsked: false, weightAllowed: false });
    expect(await ravi.weighIns.allow()).toBe("on");
    expect(ravi.link.view()).toEqual({ connected: true, stepsAsked: false, weightAsked: true, weightAllowed: true });
    expect(JSON.parse(ravi.linkFile.file.text ?? "")).toEqual({ version: 1, connected: true, stepsAsked: false, weightAsked: true, weightAllowed: true });
  });

  it("Allow refused by Android: 'refused', asked all the same, and nothing read", async () => {
    const p = phone();
    setUp(p, RAVI, { version: 1, connected: true });
    p.state.granted = [READ_EXERCISE];
    p.state.weightAllows = [];
    const ravi = personOn(p, RAVI, server());
    await ravi.weighIns.start();
    expect(await ravi.weighIns.allow()).toBe("refused");
    expect(ravi.link.view().weightAsked).toBe(true);
    expect(p.state.reads).toEqual([]);
  });

  it("Disconnect anywhere: weight is 'off' at once, and nothing more is read", async () => {
    const p = phone();
    setUp(p);
    const clock = { at: NOW };
    const ravi = personOn(p, RAVI, server(), clock);
    await ravi.weighIns.start();
    await ravi.link.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ravi.weighIns.view().phase).toBe("off");
    const reads = p.state.reads.length;
    clock.at += LOOK_AGAIN_MS;
    await ravi.weighIns.read(false);
    expect(p.state.reads).toHaveLength(reads);
  });

  it("an iPhone, or a phone without Health Connect: 'none'; one to update: 'update'; neither reads", async () => {
    const none = createWeighIns({ userId: RAVI, native: null, store: memory().store, send: server().send, link: createHealthLink({ userId: RAVI, native: null, store: memory().store }) });
    await none.start();
    expect(none.view().phase).toBe("none");
    const p = phone();
    p.state.status = "update";
    const ravi = personOn(p, RAVI, server());
    await ravi.weighIns.start();
    expect(ravi.weighIns.view().phase).toBe("update");
    expect(p.state.reads).toEqual([]);
  });
});

describe("the sender", () => {
  const one: WeighInFromApp = { id: "a0a0a0a0-0000-4000-8000-000000000000", measuredAt: new Date(NOW).toISOString(), weightKg: 82, app: RENPHO, appName: "Renpho" };
  const answering = (answer: unknown) => {
    const fake = { state: () => ({ kind: "in", user: { id: RAVI } }), signedIn: () => Promise.resolve(answer) };
    return weighInsSender(fake as unknown as Session, RAVI);
  };
  it.each<[string, unknown, WeighInsSent]>([
    ["kept", { kind: "ok", data: { results: [{ id: one.id, status: "added" }] } }, { kind: "sent", added: 1 }],
    ["the same weighing already there", { kind: "ok", data: { results: [{ id: one.id, status: "same" }] } }, { kind: "sent", added: 0 }],
    ["an answer the app cannot read", { kind: "ok", data: { kept: 1 } }, { kind: "later" }],
    ["no connection", { kind: "no_answer" }, { kind: "later" }],
    ["signed out meanwhile (401)", { kind: "refused", status: 401 }, { kind: "later" }],
    ["too many at once (429)", { kind: "refused", status: 429 }, { kind: "later" }],
    ["the server failing (503)", { kind: "refused", status: 503 }, { kind: "later" }],
    ["refused as the app's own fault (400): not sent at every look", { kind: "refused", status: 400 }, { kind: "sent", added: 0 }],
    // Round one, L2: a server without the route (not yet updated, or another folder's) loses nothing.
    ["a server without the route (404): sent again later", { kind: "refused", status: 404, message: "Route POST:/v1/nutrition/body-measurements/from-app not found" }, { kind: "later" }],
    // 40f, L6: an answer that says nothing of the weighings never settles them.
    ["not allowed now (403)", { kind: "refused", status: 403, message: "No" }, { kind: "later" }],
    ["too big for the server (413)", { kind: "refused", status: 413, message: "No" }, { kind: "later" }],
  ])("%s", async (_name, answer, expected) => {
    expect(await answering(answer)([one])).toEqual(expected);
  });
});
