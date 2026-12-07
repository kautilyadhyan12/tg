// THE SAME PHONE IS NOT A NEW ONE (ROADMAP Stage 5 item 12f). The phone keeps one key of its own, made once, through
// every sign-out, and sends it with each sign-in and refresh, so signing in here again sends no "New sign-in" email.
// The worst thing on the phone's side: the key lost or made again on the same phone (each sign-in emailed again), or
// another person's sign-in sent without it. What the server does with it: apps/api/test/signInAlerts.test.ts.
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deviceKeyFrom } from "../src/session/deviceKey";
import { createSession } from "../src/session/session";
import { API, RAVI, fakeServer, kept, memoryStore, tokens } from "./kit";

const HEX64 = /^[0-9a-f]{64}$/;
const random = (count: number) => Promise.resolve(Uint8Array.from(randomBytes(count)));
const MEERA = { ...RAVI, id: "0e3d7a11-58a4-4f0b-8f1d-6c2b9a7e4d10", email: "meera@example.com", displayName: "Meera" };

describe("the phone's own key", () => {
  it("is made once, kept, and the same when the app is opened again", async () => {
    const store = memoryStore(null);
    const first = await deviceKeyFrom(store, random)();
    expect(first).toMatch(HEX64);
    expect(store.value).toBe(first);
    // The app opened again: the key is read back, never made again.
    expect(await deviceKeyFrom(store, () => Promise.reject(new Error("made again")))()).toBe(first);
  });

  it("two asks at once make one key", async () => {
    const store = memoryStore(null);
    let made = 0;
    const key = deviceKeyFrom(store, (count) => {
      made += 1;
      return random(count);
    });
    const [a, b] = await Promise.all([key(), key()]);
    expect(a).toBe(b);
    expect(made).toBe(1);
  });

  it.each([
    ["nothing at all", ""],
    ["upper-case letters", "A".repeat(64)],
    ["too short", "a".repeat(63)],
    ["a sign-in, not a key", JSON.stringify({ refreshToken: "refresh-1" })],
  ])("something kept that is not a key (%s) is replaced by a key", async (_name, value) => {
    const store = memoryStore(value);
    const key = await deviceKeyFrom(store, random)();
    expect(key).toMatch(HEX64);
    expect(store.value).toBe(key);
  });

  it("a key store that cannot be read is never written over: no key this time, the kept one used once it can be read", async () => {
    const store = memoryStore("b".repeat(64));
    let broken = true;
    const flaky = { ...store, read: () => (broken ? Promise.reject(new Error("keystore")) : store.read()) };
    const key = deviceKeyFrom(flaky, random);
    expect(await key()).toBeNull();
    expect(store.value).toBe("b".repeat(64));
    broken = false;
    expect(await key()).toBe("b".repeat(64));
  });

  it("a key that cannot be kept is not sent, and is made again next time", async () => {
    const store = memoryStore(null);
    let full = true;
    const key = deviceKeyFrom({ ...store, write: (v) => (full ? Promise.reject(new Error("full")) : store.write(v)) }, random);
    expect(await key()).toBeNull();
    full = false;
    expect(await key()).toMatch(HEX64);
    expect(store.value).toMatch(HEX64);
  });

  it("random numbers that are not 32 bytes give no key", async () => {
    const store = memoryStore(null);
    expect(await deviceKeyFrom(store, () => Promise.resolve(new Uint8Array(16)))()).toBeNull();
    expect(store.value).toBeNull();
  });
});

describe("the key goes with each sign-in and refresh, never with a sign-out", () => {
  function phone(held: string | null) {
    const keyStore = memoryStore(null);
    const server = fakeServer({
      "/v1/auth/code/verify": (body) => ({ status: 200, body: { user: (body as { email: string }).email === MEERA.email ? MEERA : RAVI, isNewAccount: false, tokens: tokens(5) } }),
      "/v1/auth/google/phone/start": () => ({ status: 200, body: { nonce: "n".repeat(43), clientId: "client.apps.googleusercontent.com" } }),
      "/v1/auth/google/phone": () => ({ status: 200, body: { user: RAVI, isNewAccount: false, tokens: tokens(6) } }),
      "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(7) } }),
      "/v1/auth/logout": () => ({ status: 200, body: {} }),
    });
    const sessionStore = memoryStore(held);
    const open = () =>
      createSession({
        server: { apiUrl: API, ask: server.ask },
        store: sessionStore,
        onChange: () => undefined,
        google: () => Promise.resolve({ kind: "token", idToken: "google-id-token" }),
        deviceKey: deviceKeyFrom(keyStore, random),
        wait: () => Promise.resolve(),
      });
    return { server, keyStore, open };
  }
  const bodies = (server: ReturnType<typeof fakeServer>, path: string) => server.asked.filter((a) => a.path === path).map((a) => a.body);

  it("signed in, signed out, signed in again by code and by Google, the app opened again: one key every time", async () => {
    const { server, keyStore, open } = phone(null);
    const session = open();
    await session.start();
    await session.verifyCode(RAVI.email, "123456");
    await session.signOut();
    await session.signInWithGoogle();
    await session.signOut();
    // Somebody else signs in on the same phone: the same phone's key, never theirs to change.
    await session.verifyCode(MEERA.email, "654321");
    await open().start();

    const key = keyStore.value;
    expect(key).toMatch(HEX64);
    expect(bodies(server, "/v1/auth/code/verify")).toEqual([
      { email: RAVI.email, code: "123456", client: "phone", deviceKey: key },
      { email: MEERA.email, code: "654321", client: "phone", deviceKey: key },
    ]);
    expect(bodies(server, "/v1/auth/google/phone")).toEqual([{ idToken: "google-id-token", deviceKey: key }]);
    expect(bodies(server, "/v1/auth/refresh")).toEqual([{ refreshToken: "refresh-5", deviceKey: key }]);
    // A sign-out names only the sign-in it ends.
    expect(bodies(server, "/v1/auth/logout")).toEqual([{ refreshToken: "refresh-5" }, { refreshToken: "refresh-6" }]);
  });

  it("a phone signed in before it kept a key sends one with its first refresh", async () => {
    const { server, keyStore, open } = phone(kept(1));
    await open().start();
    expect(keyStore.value).toMatch(HEX64);
    expect(bodies(server, "/v1/auth/refresh")).toEqual([{ refreshToken: "refresh-1", deviceKey: keyStore.value }]);
  });
});
