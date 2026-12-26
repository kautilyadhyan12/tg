// Apple's notification sender (ROADMAP Stage 5 item 41j-ii) against a stand-in for Apple on this machine, over HTTP/2 as
// Apple's own service is: what it sends, how it signs in, and how it reads each answer. Apple's answers are the words of
// Apple's own list ("Handling notification responses from APNs"); the real service is run by
// `tools/apple-push-check.mts` with the team's key.
import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http2 from "node:http2";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jwt from "jsonwebtoken";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { loadConfig } from "../src/config.js";
import { createApnsSender, readAppleKey, type AppleKey, type AppleSender } from "../src/modules/push/apns.adapter.js";
import { pushSendersFrom } from "../src/modules/push/start.js";
import { NO_KEY_SENDER, REST_AFTER, restingSender, type PushMessage, type PushResult } from "../src/modules/push/sender.js";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const key: AppleKey = { keyId: "ABC123DEFG", teamId: "TEAM456XYZ", privateKey };
const applePushPayloadSchema = z.object({ aps: z.object({ alert: z.object({ body: z.string() }) }) });
const IPHONE = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";
const message: PushMessage = {
  token: IPHONE,
  platform: "ios",
  userId: "11111111-1111-4111-8111-111111111111",
  title: "Lotus Yoga · 2 new messages",
  body: "Class moved to 7 pm.",
  tag: "22222222-2222-4222-8222-222222222222",
  channelId: "gym-messages",
  data: { kind: "gym_inbox", gymId: "22222222-2222-4222-8222-222222222222" },
};

interface Asked {
  service: "ios" | "ios-sandbox";
  headers: http2.IncomingHttpHeaders;
  body: string;
}
type Answer = { status: number; body?: unknown } | "hold" | "hang up";

/** Apple's two services, each a plain HTTP/2 server on this machine, answering in turn from `answers` (200 when none). */
async function fakeApple(answers: Answer[] = []) {
  const asked: Asked[] = [];
  const servers: http2.Http2Server[] = [];
  const listen = async (service: "ios" | "ios-sandbox"): Promise<string> => {
    const server = http2.createServer();
    server.on("stream", (stream, headers) => {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", () => {
        asked.push({ service, headers, body: Buffer.concat(chunks).toString("utf8") });
        const answer = answers.shift() ?? { status: 200 };
        if (answer === "hold") return;
        if (answer === "hang up") {
          stream.session?.destroy();
          return;
        }
        stream.respond({ ":status": answer.status, "apns-id": "11111111-2222-3333-4444-555555555555" });
        stream.end(answer.body === undefined ? undefined : JSON.stringify(answer.body));
      });
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    return `http://127.0.0.1:${String(address.port)}`;
  };
  const services = { ios: await listen("ios"), "ios-sandbox": await listen("ios-sandbox") };
  const close = () => {
    for (const server of servers) server.close();
  };
  return { asked, services, close };
}

const open: { sender: AppleSender; apple: { close: () => void } }[] = [];
afterEach(() => {
  for (const { sender, apple } of open.splice(0)) {
    sender.close();
    apple.close();
  }
});

async function setUp(answers: Answer[] = [], clock: { at: number } = { at: Date.parse("2026-12-16T06:30:00Z") }, timeoutMs?: number) {
  const apple = await fakeApple(answers);
  const sender = createApnsSender({
    key,
    topic: "com.kwazo.app",
    now: () => new Date(clock.at),
    services: apple.services,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
  open.push({ sender, apple });
  return { apple, sender, clock };
}

const header = (asked: Asked | undefined, name: string): string => {
  const value = asked?.headers[name];
  return typeof value === "string" ? value : "";
};
const signInOf = (asked: Asked | undefined) => header(asked, "authorization").replace(/^bearer /, "");

describe("createApnsSender", () => {
  it("sends one notification Apple draws itself, to Apple's own service, signed in as the team with its key", async () => {
    const { apple, sender } = await setUp();
    expect(await sender.send(message)).toBe("sent");
    const asked = apple.asked[0];
    expect(asked?.service).toBe("ios");
    expect(header(asked, ":method")).toBe("POST");
    expect(header(asked, ":path")).toBe(`/3/device/${IPHONE}`);
    expect(header(asked, "apns-topic")).toBe("com.kwazo.app");
    expect(header(asked, "apns-push-type")).toBe("alert");
    expect(header(asked, "apns-priority")).toBe("10");
    // Kept by Apple for an iPhone that is off for 24 hours at most, the server's own window, never delivered days later.
    expect(header(asked, "apns-expiration")).toBe(String(Date.parse("2026-12-17T06:30:00Z") / 1000));
    // The next notification for the same gym replaces this one, as Android's tag does.
    expect(header(asked, "apns-collapse-id")).toBe(message.tag);
    const signIn = signInOf(asked);
    expect(jwt.decode(signIn, { complete: true })?.header).toMatchObject({ alg: "ES256", kid: "ABC123DEFG" });
    expect(jwt.verify(signIn, publicKey, { algorithms: ["ES256"], clockTimestamp: Date.parse("2026-12-16T06:31:00Z") / 1000 })).toEqual({
      iss: "TEAM456XYZ",
      iat: Date.parse("2026-12-16T06:30:00Z") / 1000,
    });
    expect(JSON.parse(asked?.body ?? "null")).toEqual({
      aps: { alert: { title: "Lotus Yoga · 2 new messages", body: "Class moved to 7 pm." }, sound: "default", "thread-id": "gym-messages" },
      // What the app reads as the notification's data on an iPhone: the tap's, and who it was sent to.
      body: { kind: "gym_inbox", gymId: message.data["gymId"], to: message.userId },
    });
  });

  it("a copy built for testing goes to Apple's test service, never to the App Store's", async () => {
    const { apple, sender } = await setUp();
    expect(await sender.send({ ...message, platform: "ios-sandbox" })).toBe("sent");
    expect(apple.asked.map((a) => a.service)).toEqual(["ios-sandbox"]);
  });

  it("signs in once for 40 minutes, then again", async () => {
    const { apple, sender, clock } = await setUp();
    expect(await sender.send(message)).toBe("sent");
    clock.at += 39 * 60_000;
    expect(await sender.send(message)).toBe("sent");
    expect(signInOf(apple.asked[1])).toBe(signInOf(apple.asked[0]));
    clock.at += 2 * 60_000;
    expect(await sender.send(message)).toBe("sent");
    expect(signInOf(apple.asked[2])).not.toBe(signInOf(apple.asked[1]));
  });

  it("refused by Apple, it signs in afresh only 20 minutes after the refused token was made, as Apple allows, never at every send", async () => {
    const refused = { status: 403, body: { reason: "InvalidProviderToken" } } as const;
    const { apple, sender, clock } = await setUp([refused, refused, refused, { status: 200 }]);
    expect(await sender.send(message)).toBe("failed");
    clock.at += 60_000;
    expect(await sender.send(message)).toBe("failed");
    clock.at += 18 * 60_000;
    expect(await sender.send(message)).toBe("failed");
    // Three sends over 19 minutes, one token: Apple is never asked to take a new one within 20 minutes.
    expect(new Set(apple.asked.map(signInOf)).size).toBe(1);
    clock.at += 60_000;
    expect(await sender.send(message)).toBe("sent");
    expect(signInOf(apple.asked[3])).not.toBe(signInOf(apple.asked[2]));
  });

  it.each<[string, Answer, string]>([
    ["410 Unregistered: the app was removed from that iPhone", { status: 410, body: { reason: "Unregistered", timestamp: 1765866600000 } }, "gone"],
    ["410 ExpiredToken", { status: 410, body: { reason: "ExpiredToken" } }, "gone"],
    ["400 BadDeviceToken: not an address of this service", { status: 400, body: { reason: "BadDeviceToken" } }, "gone"],
    ["400 DeviceTokenNotForTopic: another app's, the server's setting at fault, kept", { status: 400, body: { reason: "DeviceTokenNotForTopic" } }, "failed"],
    ["400 TopicDisallowed", { status: 400, body: { reason: "TopicDisallowed" } }, "failed"],
    ["400 BadCollapseId", { status: 400, body: { reason: "BadCollapseId" } }, "failed"],
    ["403 InvalidProviderToken", { status: 403, body: { reason: "InvalidProviderToken" } }, "failed"],
    ["413 PayloadTooLarge", { status: 413, body: { reason: "PayloadTooLarge" } }, "failed"],
    ["429 TooManyRequests: too many to one iPhone", { status: 429, body: { reason: "TooManyRequests" } }, "failed"],
    ["500 InternalServerError", { status: 500, body: { reason: "InternalServerError" } }, "failed"],
    ["503 ServiceUnavailable", { status: 503, body: { reason: "ServiceUnavailable" } }, "failed"],
    ["an answer that is not Apple's", { status: 400, body: "<html>proxy</html>" }, "failed"],
    ["a 400 with no reason", { status: 400 }, "failed"],
  ])("%s → %s", async (_case, answer, result) => {
    const { sender } = await setUp([answer]);
    expect(await sender.send(message)).toBe(result);
  });

  it("Apple not answering is a failure after the wait, never a throw; a connection Apple ends is opened again", async () => {
    const { apple, sender } = await setUp(["hold", "hang up", { status: 200 }], undefined, 300);
    expect(await sender.send(message)).toBe("failed");
    expect(await sender.send(message)).toBe("failed");
    expect(await sender.send(message)).toBe("sent");
    expect(apple.asked).toHaveLength(3);
  });

  // The two passes, H4: a network that drops a connection with no word leaves it open here. Through a relay that stops
  // passing anything on the connections it has, while a new one passes as ever.
  it("a connection to Apple that goes silent is let go at the first wait: the next send opens another and is taken", async () => {
    const apple = await fakeApple();
    const target = new URL(apple.services.ios);
    const pairs: [net.Socket, net.Socket][] = [];
    const relay = net.createServer((near) => {
      const far = net.connect(Number(target.port), target.hostname);
      near.pipe(far);
      far.pipe(near);
      near.on("error", () => far.destroy());
      far.on("error", () => near.destroy());
      pairs.push([near, far]);
    });
    await new Promise<void>((resolve) => relay.listen(0, "127.0.0.1", resolve));
    const at = relay.address();
    if (at === null || typeof at === "string") throw new Error("no port");
    const url = `http://127.0.0.1:${String(at.port)}`;
    const sender = createApnsSender({ key, topic: "com.kwazo.app", now: () => new Date("2026-12-26T06:30:00Z"), services: { ios: url, "ios-sandbox": url }, timeoutMs: 300 });
    open.push({ sender, apple });
    try {
      expect(await sender.send(message)).toBe("sent");
      for (const [near, far] of pairs) {
        near.unpipe(far);
        far.unpipe(near);
        near.pause();
      }
      expect(await Promise.all([sender.send(message), sender.send(message)])).toEqual(["failed", "failed"]);
      expect(await Promise.all([sender.send(message), sender.send(message)])).toEqual(["sent", "sent"]);
      expect(pairs).toHaveLength(2);
    } finally {
      for (const [near, far] of pairs) {
        near.destroy();
        far.destroy();
      }
      relay.close();
    }
  });

  it("Apple's service unreachable is a failure, and the next send tries again", async () => {
    const sender = createApnsSender({ key, topic: "com.kwazo.app", now: () => new Date(), services: { ios: "http://127.0.0.1:9", "ios-sandbox": "http://127.0.0.1:9" }, timeoutMs: 2000 });
    try {
      expect(await sender.send(message)).toBe("failed");
      expect(await sender.send(message)).toBe("failed");
    } finally {
      sender.close();
    }
  });

  it("only Apple's hex ever goes into the address Apple is asked at; an Android address is never sent to Apple", async () => {
    const { apple, sender } = await setUp();
    expect(await sender.send({ ...message, token: "../../3/device/x?y" })).toBe("gone");
    expect(await sender.send({ ...message, token: IPHONE.toUpperCase() })).toBe("gone");
    expect(await sender.send({ ...message, platform: "android" })).toBe("failed");
    expect(apple.asked).toHaveLength(0);
  });

  it("words past Apple's limit are shortened, never refused; a tag past Apple's 64 bytes replaces nothing", async () => {
    const { apple, sender } = await setUp();
    expect(await sender.send({ ...message, body: "Class moved to 7 pm. ".repeat(400), tag: `place:${"x".repeat(80)}` })).toBe("sent");
    const asked = apple.asked[0];
    expect(Buffer.byteLength(asked?.body ?? "")).toBeLessThanOrEqual(4096);
    const shown = applePushPayloadSchema.parse(JSON.parse(asked?.body ?? "null")).aps.alert.body;
    expect(shown).toMatch(/^Class moved to 7 pm\. .*…$/);
    expect(shown.length).toBeGreaterThan(3000);
    expect(asked?.headers["apns-collapse-id"]).toBeUndefined();
  });
});

describe("readAppleKey", () => {
  const folder = mkdtempSync(join(tmpdir(), "apple-key-"));
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  const write = (name: string, text: string) => {
    const path = join(folder, name);
    writeFileSync(path, text);
    return path;
  };
  const pem = (k: KeyObject) => k.export({ type: "pkcs8", format: "pem" }).toString();

  it("reads the P-256 key Apple downloads, its lines ended either way", () => {
    const text = pem(privateKey);
    for (const [name, written] of [["unix.p8", text], ["windows.p8", text.replace(/\n/g, "\r\n")]] as const) {
      const read = readAppleKey({ path: write(name, written), keyId: "ABC123DEFG", teamId: "TEAM456XYZ" });
      const signed = jwt.sign({ iss: "TEAM456XYZ" }, read.privateKey, { algorithm: "ES256", keyid: read.keyId });
      expect(jwt.verify(signed, publicKey, { algorithms: ["ES256"] })).toMatchObject({ iss: "TEAM456XYZ" });
    }
  });

  it("refuses anything else: another curve, an RSA key, a public key, not a key at all", () => {
    const p384 = generateKeyPairSync("ec", { namedCurve: "secp384r1" }).privateKey;
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    for (const [name, text] of [
      ["p384.p8", pem(p384)],
      ["rsa.p8", pem(rsa)],
      ["public.p8", publicKey.export({ type: "spki", format: "pem" }).toString()],
      ["words.p8", "not a key"],
    ] as const) {
      expect(() => readAppleKey({ path: write(name, text), keyId: "ABC123DEFG", teamId: "TEAM456XYZ" }), name).toThrow();
    }
  });
});

// The two passes, H3: one service not answering cost its run 10 seconds for every ten people.
describe("restingSender", () => {
  const stand = (answers: PushResult[]) => {
    const clock = { at: Date.parse("2026-12-26T06:30:00Z") };
    let asked = 0;
    const sender = restingSender({ send: () => Promise.resolve(answers[asked++] ?? "sent") }, () => new Date(clock.at), "iphone");
    return { clock, sender, asked: () => asked };
  };
  const many = async (sender: { send: (m: PushMessage) => Promise<PushResult> }, n: number) => {
    const got: PushResult[] = [];
    for (let i = 0; i < n; i += 1) got.push(await sender.send(message));
    return got;
  };

  it("after five sends running not taken, nobody is asked for a minute; then it is asked again", async () => {
    const { clock, sender, asked } = stand(Array<PushResult>(REST_AFTER).fill("failed"));
    expect(await many(sender, 100)).toEqual([...Array<PushResult>(5).fill("failed"), ...Array<PushResult>(95).fill("unasked")]);
    expect([asked(), sender.resting()]).toEqual([5, true]);
    clock.at += 60_000;
    expect(sender.resting()).toBe(false);
    expect(await many(sender, 2)).toEqual(["sent", "sent"]);
  });

  it("still not taking them, it rests two minutes, four, eight, and never longer; one taken starts again at a minute", async () => {
    const { clock, sender } = stand([...Array<PushResult>(30).fill("failed"), "sent", ...Array<PushResult>(5).fill("failed")]);
    const rests: number[] = [];
    const restNow = async () => {
      await many(sender, 5);
      let minutes = 0;
      while (sender.resting()) {
        clock.at += 60_000;
        minutes += 1;
      }
      rests.push(minutes);
    };
    for (let i = 0; i < 6; i += 1) await restNow();
    expect(rests).toEqual([1, 2, 4, 8, 8, 8]);
    expect(await sender.send(message)).toBe("sent");
    await restNow();
    expect(rests.at(-1)).toBe(1);
  });

  it.each<PushResult>(["sent", "gone"])("four not taken and one %s, again and again, never rest it", async (answer) => {
    const { sender, asked } = stand(Array.from({ length: 50 }, (_, i): PushResult => (i % 5 === 4 ? answer : "failed")));
    await many(sender, 50);
    expect([asked(), sender.resting()]).toEqual([50, false]);
  });

  it("an address of the other kind of phone is never handed over, and counts for nothing (the re-check, N1)", async () => {
    const { sender, asked } = stand([]);
    for (let i = 0; i < 6; i += 1) expect(await sender.send({ ...message, platform: "android" })).toBe("unasked");
    expect([asked(), sender.resting()]).toEqual([0, false]);
    expect([await sender.send(message), await sender.send({ ...message, platform: "ios-sandbox" }), asked()]).toEqual(["sent", "sent", 2]);
  });

  it("ten sent at once to a service that never answers are one wait and one rest, not ten", async () => {
    const { apple, sender } = await setUp(Array<Answer>(40).fill("hold"), undefined, 200);
    const clock = { at: Date.parse("2026-12-26T06:30:00Z") };
    const resting = restingSender(sender, () => new Date(clock.at), "iphone");
    const startedAt = Date.now();
    for (let i = 0; i < 10; i += 1) await Promise.all(Array.from({ length: 10 }, () => resting.send(message)));
    expect(apple.asked).toHaveLength(10);
    expect(Date.now() - startedAt).toBeLessThan(1_500);
    clock.at += 60_000;
    expect(resting.resting()).toBe(false);
  });

  it("a kind of phone with no key: nobody is asked, and it always rests", async () => {
    expect([await NO_KEY_SENDER.send(message), NO_KEY_SENDER.resting?.()]).toEqual(["unasked", true]);
  });
});

describe("Apple's settings, read once at boot", () => {
  const base = { NODE_ENV: "test", DATABASE_URL: "postgres://x:y@localhost:5432/z", WEB_ORIGIN: "http://localhost:5173", JWT_SECRET: "apns-test-secret-0123456789abcdefghij" }; // dummy test value, gitleaks:allow
  const apple = { APNS_KEY_FILE: "/run/kwazo-secrets/apns.p8", APNS_KEY_ID: "ABC123DEFG", APNS_TEAM_ID: "TEAM456XYZ" };

  it("all three or none; KWAZO from the App Store is the app Apple is asked to notify", () => {
    expect(loadConfig(base).APNS_KEY_FILE).toBeUndefined();
    expect(loadConfig({ ...base, ...apple })).toMatchObject({ ...apple, APNS_TOPIC: "com.kwazo.app" });
    expect(loadConfig({ ...base, ...apple, APNS_TOPIC: "com.aihomegym.dev.feature2" }).APNS_TOPIC).toBe("com.aihomegym.dev.feature2");
    for (const missing of ["APNS_KEY_FILE", "APNS_KEY_ID", "APNS_TEAM_ID"] as const) {
      const partial = Object.fromEntries(Object.entries({ ...base, ...apple }).filter(([name]) => name !== missing));
      expect(() => loadConfig(partial), missing).toThrow();
    }
  });

  it("refuses IDs Apple never writes, and a topic that is not an app's bundle ID", () => {
    for (const wrong of [{ APNS_KEY_ID: "abc123defg" }, { APNS_KEY_ID: "ABC123DEF" }, { APNS_TEAM_ID: "TEAM456XYZ1" }, { APNS_TOPIC: "kwazo" }, { APNS_TOPIC: "com.kwazo.app/x" }]) {
      expect(() => loadConfig({ ...base, ...apple, ...wrong }), JSON.stringify(wrong)).toThrow();
    }
  });
});

describe("the worker's sender, made from its settings", () => {
  const folder = mkdtempSync(join(tmpdir(), "push-start-"));
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  const appleFile = join(folder, "apns.p8");
  writeFileSync(appleFile, privateKey.export({ type: "pkcs8", format: "pem" }).toString());
  const firebaseFile = join(folder, "firebase.json");
  writeFileSync(
    firebaseFile,
    JSON.stringify({
      type: "service_account",
      project_id: "kwazo-test",
      client_email: "sender@kwazo-test.iam.gserviceaccount.com",
      private_key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    }),
  );
  const none = { FIREBASE_SERVICE_ACCOUNT_FILE: undefined, APNS_KEY_FILE: undefined, APNS_KEY_ID: undefined, APNS_TEAM_ID: undefined, APNS_TOPIC: "com.kwazo.app" };
  const appleSettings = { APNS_KEY_FILE: appleFile, APNS_KEY_ID: "ABC123DEFG", APNS_TEAM_ID: "TEAM456XYZ" };

  it("no key set: nothing is sent at all", () => {
    expect(pushSendersFrom(none, { now: () => new Date() }).senders).toEqual({ android: null, iphone: null });
  });

  it("Apple's three set: an iPhone's notification goes to Apple, as KWAZO, signed with that key and team", async () => {
    const fake = await fakeApple();
    const made = pushSendersFrom({ ...none, ...appleSettings }, { now: () => new Date(), appleServices: fake.services });
    open.push({ sender: { send: () => Promise.resolve("failed"), close: made.close }, apple: fake });
    expect(made.senders.android).toBeNull();
    expect(await made.senders.iphone?.send(message)).toBe("sent");
    const asked = fake.asked[0];
    expect(fake.asked).toHaveLength(1);
    expect(header(asked, "apns-topic")).toBe("com.kwazo.app");
    expect(jwt.verify(signInOf(asked), publicKey, { algorithms: ["ES256"] })).toMatchObject({ iss: "TEAM456XYZ" });
    expect(jwt.decode(signInOf(asked), { complete: true })?.header).toMatchObject({ kid: "ABC123DEFG" });
  });

  it("each kind of phone's own sender rests by itself: Apple silent, Android's is still asked", async () => {
    const fake = await fakeApple(Array<Answer>(20).fill("hold"));
    const made = pushSendersFrom({ ...none, ...appleSettings, FIREBASE_SERVICE_ACCOUNT_FILE: firebaseFile }, { now: () => new Date(), appleServices: fake.services, appleTimeoutMs: 100 });
    open.push({ sender: { send: () => Promise.resolve("failed"), close: made.close }, apple: fake });
    const iphone = made.senders.iphone;
    if (iphone === null) throw new Error("no sender");
    await Promise.all(Array.from({ length: 10 }, () => iphone.send(message)));
    expect([await iphone.send(message), iphone.resting?.(), made.senders.android?.resting?.()]).toEqual(["unasked", true, false]);
    expect(fake.asked).toHaveLength(10);
  });

  it("Firebase's alone: an iPhone's has none", () => {
    const made = pushSendersFrom({ ...none, FIREBASE_SERVICE_ACCOUNT_FILE: firebaseFile }, { now: () => new Date() });
    expect([made.senders.android === null, made.senders.iphone]).toEqual([false, null]);
  });

  it("a key file that is not Apple's stops the worker at boot", () => {
    expect(() => pushSendersFrom({ ...none, ...appleSettings, APNS_KEY_FILE: firebaseFile }, { now: () => new Date() })).toThrow();
  });
});
