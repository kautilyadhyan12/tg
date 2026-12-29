import { afterEach, describe, expect, it, vi } from "vitest";
import { SIGNED_IN_ELSEWHERE } from "@app/shared";
import { createSession, type SessionState } from "../src/session/session";
import { API, RAVI, fakeServer, kept, lost, memoryStore, never, refusal, tokens, type Reply, type Route } from "./kit";

const MEERA = { ...RAVI, id: "0e3d7a11-58a4-4f0b-8f1d-6c2b9a7e4d10", email: "meera@example.com", displayName: "Meera" };

function phone(routes: Record<string, Route>, held: string | null = null, clock = { now: 0 }) {
  const server = fakeServer(routes);
  const store = memoryStore(held);
  const seen: SessionState[] = [];
  const waits: number[] = [];
  const session = createSession({
    server: { apiUrl: API, ask: server.ask },
    store,
    onChange: (state) => seen.push(state),
    now: () => clock.now,
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  });
  return { session, store, server, seen, waits, clock };
}

const signedInAs = (user: typeof RAVI) => ({ kind: "in", user });

afterEach(() => {
  vi.useRealTimers();
});

describe("the worst thing: no internet never signs anybody out, and a signed-out phone keeps nobody", () => {
  // `answered`: the server itself replied, so its token was not spent and nothing is tried again.
  it.each<[string, Route, "answered" | "no answer"]>([
    ["no connection at all", lost, "no answer"],
    ["the server is down (500)", () => refusal(500, "internal_error", "Something went wrong"), "answered"],
    ["the server is busy (503)", () => refusal(503, "unavailable", "Try again"), "answered"],
    ["too many requests (429)", () => refusal(429, "rate_limited", "Too many attempts."), "answered"],
    ["a page that is not this server's, with 401 on it (a café's sign-in page)", () => ({ status: 401, body: "<html>" }), "no answer"],
    ["a 401 with no words of this server's", () => ({ status: 401, body: { detail: "unauthorized" } }), "no answer"],
    ["a 200 that is not a sign-in", () => ({ status: 200, body: { ok: true } }), "no answer"],
    ["a 200 with half a sign-in", () => ({ status: 200, body: { tokens: { accessToken: "a" } } }), "no answer"],
  ])("opened with %s: still signed in, the key store untouched", async (_name, route, was) => {
    const { session, store, server, waits } = phone({ "/v1/auth/refresh": route }, kept(1));
    await session.start();
    expect(session.state()).toEqual(signedInAs(RAVI));
    expect(store.value).toBe(kept(1));
    // With no answer it is tried again after 2, 5 and 10 seconds, the same token each time.
    expect(waits).toEqual(was === "answered" ? [] : [2000, 5000, 10000]);
    expect(server.asked.map((one) => one.body)).toEqual(Array(was === "answered" ? 1 : 4).fill({ refreshToken: "refresh-1" }));
  });

  it("opened while the server never answers: signed in at once, and still signed in when every try has run out", async () => {
    vi.useFakeTimers();
    const { session, store, seen } = phone({ "/v1/auth/refresh": never }, kept(1));
    const started = session.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([signedInAs(RAVI)]);
    await vi.advanceTimersByTimeAsync(60_000);
    await started;
    expect(session.state()).toEqual(signedInAs(RAVI));
    expect(store.value).toBe(kept(1));
  });

  it("Sign out with no internet: signed out at once, nothing of the person is left, and the sign-out is owed to the server", async () => {
    const server = fakeServer({ "/v1/auth/logout": lost });
    const store = memoryStore(kept(1));
    const owedStore = memoryStore(null);
    const seen: SessionState[] = [];
    const session = createSession({ server: { apiUrl: API, ask: server.ask }, store, owedStore, onChange: (s) => seen.push(s) });
    await session.start();
    await session.signOut();
    expect(seen.at(-1)).toEqual({ kind: "out", note: "You’re signed out." });
    expect(store.value).toBeNull();
    expect(session.accessToken()).toBeNull();
    // Only the sign-in to end is kept, under its own key: nothing of the person (18b-i round one, H1).
    expect(JSON.parse(owedStore.value ?? "null")).toEqual({ signOutOwed: ["refresh-1"] });
    // The next opening still has no internet: still owed.
    await createSession({ server: { apiUrl: API, ask: server.ask }, store, owedStore, onChange: () => undefined }).start();
    expect(JSON.parse(owedStore.value ?? "null")).toEqual({ signOutOwed: ["refresh-1"] });
    // The server's own failure settles nothing either.
    const failing = fakeServer({ "/v1/auth/logout": () => ({ status: 500, body: { error: "internal_error", message: "Something went wrong." } }) });
    await createSession({ server: { apiUrl: API, ask: failing.ask }, store, owedStore, onChange: () => undefined }).start();
    expect(JSON.parse(owedStore.value ?? "null")).toEqual({ signOutOwed: ["refresh-1"] });
    // Somebody signs in with the signal back: the owed sign-out is told first, so the person who signed
    // out is ended on the server before anybody else is in, and their notifications never reach the new one.
    const online = fakeServer({
      "/v1/auth/code/verify": () => ({ status: 200, body: { user: MEERA, isNewAccount: false, tokens: tokens(5) } }),
      "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(6) } }),
      "/v1/auth/logout": () => ({ status: 200, body: {} }),
    });
    const next = createSession({ server: { apiUrl: API, ask: online.ask }, store, owedStore, onChange: () => undefined });
    await next.verifyCode(MEERA.email, "123456");
    expect(online.asked.map((a) => a.path).slice(0, 2)).toEqual(["/v1/auth/logout", "/v1/auth/code/verify"]);
    expect(online.asked.filter((a) => a.path === "/v1/auth/logout").map((a) => a.body)).toEqual([{ refreshToken: "refresh-1" }]);
    expect(owedStore.value).toBeNull();
    expect(next.state()).toMatchObject({ kind: "in" });
    await next.tellOwedSignOut();
    expect(online.asked.filter((a) => a.path === "/v1/auth/logout")).toHaveLength(1);
  });

  it("Google sign-in tells an owed sign-out before it signs anybody in", async () => {
    const owedStore = memoryStore(JSON.stringify({ signOutOwed: ["refresh-1"] }));
    const online = fakeServer({
      "/v1/auth/google/phone/start": () => ({ status: 200, body: { nonce: "n".repeat(43), clientId: "client.apps.googleusercontent.com" } }),
      "/v1/auth/google/phone": () => ({ status: 200, body: { user: MEERA, isNewAccount: false, tokens: tokens(5) } }),
      "/v1/auth/logout": () => ({ status: 200, body: {} }),
    });
    const session = createSession({
      server: { apiUrl: API, ask: online.ask },
      store: memoryStore(null),
      owedStore,
      onChange: () => undefined,
      google: () => Promise.resolve({ kind: "token", idToken: "google-id-token" }),
    });
    await session.signInWithGoogle();
    expect(online.asked.map((one) => one.path)).toEqual(["/v1/auth/google/phone/start", "/v1/auth/logout", "/v1/auth/google/phone"]);
    expect(owedStore.value).toBeNull();
  });

  it("two people sign out with no internet, one after the other: both are owed, and both are told", async () => {
    const offline = fakeServer({
      "/v1/auth/code/verify": () => ({ status: 200, body: { user: MEERA, isNewAccount: false, tokens: tokens(5) } }),
      "/v1/auth/refresh": lost,
      "/v1/auth/logout": lost,
    });
    const store = memoryStore(kept(1));
    const owedStore = memoryStore(null);
    const first = createSession({ server: { apiUrl: API, ask: offline.ask }, store, owedStore, onChange: () => undefined, wait: () => Promise.resolve() });
    await first.start();
    await first.signOut();
    // Meera signs in while the sign-out still cannot be told (it is tried first, and stays owed).
    await first.verifyCode(MEERA.email, "123456");
    expect(JSON.parse(owedStore.value ?? "null")).toEqual({ signOutOwed: ["refresh-1"] });
    await first.signOut();
    expect(JSON.parse(owedStore.value ?? "null")).toEqual({ signOutOwed: ["refresh-1", "refresh-5"] });
    const online = fakeServer({ "/v1/auth/logout": () => ({ status: 200, body: {} }) });
    await createSession({ server: { apiUrl: API, ask: online.ask }, store, owedStore, onChange: () => undefined }).start();
    expect(online.asked.filter((a) => a.path === "/v1/auth/logout").map((a) => a.body)).toEqual([{ refreshToken: "refresh-1" }, { refreshToken: "refresh-5" }]);
    expect(owedStore.value).toBeNull();
  });

  it("an owed sign-out the server refuses as already ended is settled too, as an older copy of the app wrote it", async () => {
    const owedStore = memoryStore(JSON.stringify({ signOutOwed: "refresh-1" }));
    const server = fakeServer({ "/v1/auth/logout": () => ({ status: 401, body: { error: "unauthorized", message: "Signed out." } }) });
    await createSession({ server: { apiUrl: API, ask: server.ask }, store: memoryStore(null), owedStore, onChange: () => undefined }).start();
    expect(owedStore.value).toBeNull();
  });

  it("a key store that will not delete is overwritten, so the next opening is signed out", async () => {
    const { session, store, server } = phone({}, kept(1));
    await session.start();
    store.clear = () => Promise.reject(new Error("keystore busy"));
    await session.signOut();
    expect(store.value).toBe("");
    const again = createSession({ server: { apiUrl: API, ask: server.ask }, store, onChange: () => undefined });
    await again.start();
    expect(again.state()).toEqual({ kind: "out", note: null });
  });

  it("a refresh answered after Sign out signs nobody back in", async () => {
    let answer: (reply: Reply) => void = () => undefined;
    const { session, store } = phone(
      { "/v1/auth/refresh": () => new Promise<Reply>((resolve) => (answer = resolve)), "/v1/auth/logout": () => ({ status: 200, body: {} }) },
      kept(1),
    );
    const started = session.start();
    await vi.waitFor(() => {
      expect(session.state().kind).toBe("in");
    });
    await session.signOut();
    answer({ status: 200, body: { tokens: tokens(2) } });
    await started;
    expect(session.state()).toEqual({ kind: "out", note: "You’re signed out." });
    expect(store.value).toBeNull();
    expect(session.accessToken()).toBeNull();
  });

  it("a refresh of the last person's, answered after somebody else signed in, changes nothing of theirs", async () => {
    let answer: (reply: Reply) => void = () => undefined;
    const { session, store } = phone(
      {
        "/v1/auth/refresh": () => new Promise<Reply>((resolve) => (answer = resolve)),
        "/v1/auth/logout": () => ({ status: 200, body: {} }),
        "/v1/auth/code/verify": () => ({ status: 200, body: { user: MEERA, isNewAccount: false, tokens: tokens(7) } }),
      },
      kept(1),
    );
    const started = session.start();
    await vi.waitFor(() => {
      expect(session.state().kind).toBe("in");
    });
    await session.signOut();
    await session.verifyCode(MEERA.email, "123456");
    answer(refusal(401, SIGNED_IN_ELSEWHERE.error, SIGNED_IN_ELSEWHERE.message));
    await started;
    expect(session.state()).toEqual(signedInAs(MEERA));
    expect(store.value).toBe(kept(7, MEERA, null, false));
    expect(session.accessToken()).toBe("access-7");
  });
});

describe("opening the app", () => {
  it.each([
    ["nothing", null],
    ["something that is not a sign-in", "{not json"],
    ["a sign-in with no person", JSON.stringify({ refreshToken: "refresh-1" })],
    ["an emptied one", ""],
  ])("a key store holding %s opens signed out, and asks the server nothing", async (_name, held) => {
    const { session, server } = phone({}, held);
    await session.start();
    expect(session.state()).toEqual({ kind: "out", note: null });
    expect(server.asked).toEqual([]);
  });

  it("a key store that fails once is asked once more, to read and to write", async () => {
    const { session, store, server } = phone({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }) }, kept(1));
    const read = store.read;
    const write = store.write;
    let reads = 0;
    let writes = 0;
    store.read = () => (++reads === 1 ? Promise.reject(new Error("keystore busy")) : read());
    store.write = (value) => (++writes === 1 ? Promise.reject(new Error("keystore busy")) : write(value));
    await session.start();
    expect(session.state()).toEqual(signedInAs(RAVI));
    expect([reads, writes]).toEqual([2, 2]);
    expect(store.value).toBe(kept(2));
    expect(server.asked).toHaveLength(1);
  });

  it("a key store that cannot be read at all opens signed out, and asks the server nothing", async () => {
    const { session, store, server } = phone({}, kept(1));
    store.read = () => Promise.reject(new Error("keystore gone"));
    await session.start();
    expect(session.state()).toEqual({ kind: "out", note: null });
    expect(server.asked).toEqual([]);
  });

  it("a kept sign-in opens signed in, takes a new token and keeps it", async () => {
    const { session, store, server } = phone({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }) }, kept(1));
    await session.start();
    expect(session.state()).toEqual(signedInAs(RAVI));
    expect(server.asked).toEqual([
      { method: "POST", path: "/v1/auth/refresh", body: { refreshToken: "refresh-1" }, headers: { "content-type": "application/json" } },
    ]);
    expect(store.value).toBe(kept(2));
    expect(session.accessToken()).toBe("access-2");
  });

  it("signed in on another phone: signed out, told why, and nothing of the person kept", async () => {
    const { session, store, server } = phone(
      { "/v1/auth/refresh": () => refusal(401, SIGNED_IN_ELSEWHERE.error, SIGNED_IN_ELSEWHERE.message) },
      kept(1),
    );
    await session.start();
    expect(session.state()).toEqual({
      kind: "out",
      note: "You were signed out because your account was signed in on another phone.",
    });
    expect(store.value).toBeNull();
    expect(session.accessToken()).toBeNull();
    expect(server.asked).toHaveLength(1);
  });

  it("a sign-in the server has ended for another reason: signed out, asked to sign in again", async () => {
    const { session, store } = phone({ "/v1/auth/refresh": () => refusal(401, "invalid_refresh", "Invalid refresh token") }, kept(1));
    await session.start();
    expect(session.state()).toEqual({ kind: "out", note: "Your session ended. Sign in again." });
    expect(store.value).toBeNull();
  });
});

describe("one refresh at a time, and the answer to the last try", () => {
  it("two more asks while one is away send no second request", async () => {
    let answer: (reply: Reply) => void = () => undefined;
    const { session, server } = phone(
      { "/v1/auth/refresh": () => new Promise<Reply>((resolve) => (answer = resolve)) },
      kept(1),
    );
    const started = session.start();
    // The first refresh is away, held open, and the person is signed in.
    await vi.waitFor(() => {
      expect(server.paths()).toEqual(["/v1/auth/refresh"]);
    });
    expect(session.state().kind).toBe("in");
    const more = [session.refresh(), session.refresh()];
    answer({ status: 200, body: { tokens: tokens(2) } });
    await Promise.all([started, ...more]);
    expect(server.paths()).toEqual(["/v1/auth/refresh"]);
    expect(session.accessToken()).toBe("access-2");
  });

  it("the last person's refresh, still away, is not the next person's: theirs is sent with their own token", async () => {
    const answers: ((reply: Reply) => void)[] = [];
    const { session, server, store } = phone(
      {
        "/v1/auth/refresh": () => new Promise<Reply>((resolve) => answers.push(resolve)),
        "/v1/auth/logout": () => ({ status: 200, body: {} }),
        "/v1/auth/code/verify": () => ({ status: 200, body: { user: MEERA, isNewAccount: false, tokens: tokens(7) } }),
      },
      kept(1),
    );
    const started = session.start();
    await vi.waitFor(() => {
      expect(answers).toHaveLength(1);
    });
    await session.signOut();
    await session.verifyCode(MEERA.email, "123456");
    const hers = session.refresh();
    await vi.waitFor(() => {
      expect(answers).toHaveLength(2);
    });
    expect(server.asked.filter((one) => one.path === "/v1/auth/refresh").map((one) => one.body)).toEqual([
      { refreshToken: "refresh-1" },
      { refreshToken: "refresh-7" },
    ]);
    answers[1]?.({ status: 200, body: { tokens: tokens(8) } });
    await hers;
    // The last person's answer comes last, and changes nothing of hers.
    answers[0]?.({ status: 200, body: { tokens: tokens(2) } });
    await started;
    expect(store.value).toBe(kept(8, MEERA, null, false));
    expect(session.accessToken()).toBe("access-8");
    // Her one-at-a-time rule still holds after his run has ended.
    const again = [session.refresh(), session.refresh()];
    await vi.waitFor(() => {
      expect(answers).toHaveLength(3);
    });
    answers[2]?.({ status: 200, body: { tokens: tokens(9) } });
    await Promise.all(again);
    expect(answers).toHaveLength(3);
  });

  it("a reply that comes too late is dropped: the same token is sent again and the LAST try's answer is kept", async () => {
    vi.useFakeTimers();
    let tries = 0;
    const late: ((reply: Reply) => void)[] = [];
    const { session, store, server } = phone(
      {
        "/v1/auth/refresh": () => {
          tries += 1;
          // The first try's reply is held back past the phone's wait; the second answers at once.
          if (tries === 1) return new Promise<Reply>((resolve) => late.push(resolve));
          return { status: 200, body: { tokens: tokens(3) } };
        },
      },
      kept(1),
    );
    const started = session.start();
    await vi.advanceTimersByTimeAsync(8_000);
    await started;
    late[0]?.({ status: 200, body: { tokens: tokens(2) } });
    await vi.advanceTimersByTimeAsync(0);
    expect(server.asked.map((one) => one.body)).toEqual([{ refreshToken: "refresh-1" }, { refreshToken: "refresh-1" }]);
    expect(store.value).toBe(kept(3));
    expect(session.accessToken()).toBe("access-3");
  });

  it("back in the app within ten minutes asks nothing; after ten, a new token", async () => {
    let n = 1;
    const { session, server, clock } = phone({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(++n) } }) }, kept(1));
    await session.start();
    clock.now = 9 * 60 * 1000;
    await session.refreshIfDue();
    expect(server.asked).toHaveLength(1);
    clock.now = 10 * 60 * 1000;
    await session.refreshIfDue();
    expect(server.asked.map((one) => one.body)).toEqual([{ refreshToken: "refresh-1" }, { refreshToken: "refresh-2" }]);
  });

  it("a refresh that got no answer when the app opened is asked again on coming back", async () => {
    let up = false;
    const { session, server, store } = phone(
      { "/v1/auth/refresh": () => (up ? { status: 200, body: { tokens: tokens(2) } } : lost()) },
      kept(1),
    );
    await session.start();
    up = true;
    await session.refreshIfDue();
    expect(server.asked).toHaveLength(5);
    expect(store.value).toBe(kept(2));
  });
});

describe("signing in with a code", () => {
  it("asks for the code, then signs in as a phone and keeps the sign-in in the key store", async () => {
    const { session, store, server } = phone({
      "/v1/auth/code/send": () => ({ status: 200, body: { message: "We emailed you a 6-digit code.", resendAfterSeconds: 60, expiresInSeconds: 600 } }),
      "/v1/auth/code/verify": () => ({ status: 200, body: { user: RAVI, isNewAccount: true, tokens: tokens(1) } }),
    });
    await session.start();
    expect(await session.sendCode(RAVI.email)).toMatchObject({ kind: "ok", data: { resendAfterSeconds: 60 } });
    expect((await session.verifyCode(RAVI.email, "123456")).kind).toBe("ok");
    expect(server.asked).toEqual([
      { method: "POST", path: "/v1/auth/code/send", body: { email: RAVI.email }, headers: { "content-type": "application/json" } },
      {
        method: "POST",
        path: "/v1/auth/code/verify",
        body: { email: RAVI.email, code: "123456", client: "phone" },
        headers: { "content-type": "application/json" },
      },
    ]);
    expect(session.state()).toEqual({ kind: "in", user: RAVI });
    expect(store.value).toBe(kept(1, RAVI, null, false));
    expect(session.accessToken()).toBe("access-1");
  });

  it.each<[string, Route]>([
    ["a wrong code", () => refusal(400, "invalid_code", "That code is wrong or has expired. Ask for a new one.")],
    ["no connection", lost],
    ["a browser's reply, with no tokens in it", () => ({ status: 200, body: { user: RAVI, isNewAccount: false } })],
  ])("%s signs nobody in and keeps nothing", async (_name, route) => {
    const { session, store } = phone({ "/v1/auth/code/verify": route });
    await session.start();
    expect((await session.verifyCode(RAVI.email, "123456")).kind).not.toBe("ok");
    expect(session.state()).toEqual({ kind: "out", note: null });
    expect(store.value).toBeNull();
    expect(session.accessToken()).toBeNull();
  });

  it("Sign out tells the server which sign-in to end", async () => {
    const { session, server } = phone(
      { "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }), "/v1/auth/logout": () => ({ status: 200, body: {} }) },
      kept(1),
    );
    await session.start();
    await session.signOut();
    expect(server.asked.at(-1)).toMatchObject({ path: "/v1/auth/logout", body: { refreshToken: "refresh-2" } });
  });
});

/** A route that waits until it is let go, so a test can act while a request is away. */
function held(answer: Reply) {
  let open: () => void = () => undefined;
  const shut = new Promise<void>((resolve) => {
    open = resolve;
  });
  return {
    route: async () => shut.then(() => answer),
    open: () => {
      open();
    },
  };
}

const anyReply = { safeParse: (raw: unknown) => ({ success: true as const, data: raw }) };

describe("a signed-in request is only ever sent as the person who made it", () => {
  it.each([
    ["Sign out", "its first send"],
    ["another person signs in", "its first send"],
    ["Sign out", "the refresh after its 401"],
    ["another person signs in", "the refresh after its 401"],
  ])("%s during %s: no answer, and nothing is sent with anybody else's token", async (what, when) => {
    const firstSend = held(refusal(401, "unauthorized", "Sign in again."));
    const secondRefresh = held({ status: 200, body: { tokens: tokens(3) } });
    let refreshes = 0;
    let sends = 0;
    const { session, server } = phone(
      {
        "/v1/auth/refresh": () => {
          refreshes += 1;
          if (refreshes === 2 && when === "the refresh after its 401") return secondRefresh.route();
          return { status: 200, body: { tokens: tokens(refreshes + 1) } };
        },
        "/v1/users/me/consents": () => {
          sends += 1;
          if (sends === 1) return when === "its first send" ? firstSend.route() : refusal(401, "unauthorized", "Sign in again.");
          return { status: 201, body: { recorded: true } };
        },
        "/v1/auth/code/verify": () => ({ status: 200, body: { user: MEERA, isNewAccount: false, tokens: tokens(7) } }),
        "/v1/auth/logout": () => ({ status: 200, body: {} }),
      },
      kept(1, RAVI, null),
    );
    await session.start();
    const asked = session.signedIn({ method: "POST", path: "/v1/users/me/consents", body: {} }, anyReply);
    await vi.waitFor(() => {
      expect(server.paths()).toContain(when === "its first send" ? "/v1/users/me/consents" : "/v1/auth/refresh");
      if (when !== "its first send") expect(refreshes).toBe(2);
    });
    if (what === "Sign out") await session.signOut();
    else await session.verifyCode(MEERA.email, "123456");
    firstSend.open();
    secondRefresh.open();
    expect(await asked).toEqual({ kind: "no_answer" });
    const sentWith = server.asked.filter((one) => one.path === "/v1/users/me/consents").map((one) => one.headers.authorization);
    expect(sentWith).toEqual(["Bearer access-2"]);
  });
});

describe("a DELETE carries a body only where one is given", () => {
  it("deleting the account sends its code; another DELETE sends none", async () => {
    const { session, server } = phone(
      {
        "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
        "/v1/users/me": () => ({ status: 200, body: { message: "Account scheduled for deletion.", emailSent: true } }),
        "/v1/users/me/onboarding": () => ({ status: 200, body: {} }),
      },
      kept(1),
    );
    await session.start();
    await session.signedIn({ method: "DELETE", path: "/v1/users/me", body: { code: "123456" } }, anyReply);
    await session.signedIn({ method: "DELETE", path: "/v1/users/me/onboarding" }, anyReply);
    expect(server.asked.filter((one) => one.method === "DELETE")).toEqual([
      { method: "DELETE", path: "/v1/users/me", body: { code: "123456" }, headers: { "content-type": "application/json", authorization: "Bearer access-2" } },
      { method: "DELETE", path: "/v1/users/me/onboarding", body: undefined, headers: { authorization: "Bearer access-2" } },
    ]);
  });
});

describe("an account deleted from this phone", () => {
  it("is signed out with its note, keeps nothing, and owes no Sign out", async () => {
    const { session, store, server } = phone({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }) }, kept(1));
    await session.start();
    await session.accountDeleted("Your account will be deleted on 18 November.");
    expect(session.state()).toEqual({ kind: "out", note: "Your account will be deleted on 18 November." });
    expect(store.value).toBeNull();
    expect(session.accessToken()).toBeNull();
    await session.tellOwedSignOut();
    expect(server.paths()).not.toContain("/v1/auth/logout");
  });
});

describe("a late write never undoes a sign-out", () => {
  /** A key store whose writes, while `slow`, finish only when the test says. */
  function slowStore(value: string) {
    const store = memoryStore(value);
    const write = store.write;
    const away: (() => void)[] = [];
    const control = {
      slow: false,
      finish: () => {
        for (const done of away.splice(0)) done();
      },
    };
    store.write = (next: string) =>
      control.slow
        ? new Promise<void>((resolve) => {
            away.push(() => {
              void write(next).then(resolve);
            });
          })
        : write(next);
    return { store, control };
  }

  it.each([
    ["Sign out", null],
    ["another person signs in", kept(7, MEERA, null, false)],
  ])("the tick's write, finished after %s, leaves the key store as the phone holds it now", async (what, after) => {
    const { store, control } = slowStore(kept(1, RAVI, null));
    const server = fakeServer({
      "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
      "/v1/auth/code/verify": () => ({ status: 200, body: { user: MEERA, isNewAccount: false, tokens: tokens(7) } }),
      "/v1/auth/logout": () => ({ status: 200, body: {} }),
    });
    const session = createSession({
      server: { apiUrl: API, ask: server.ask },
      store,
      onChange: () => undefined,
      wait: () => Promise.resolve(),
    });
    await session.start();
    control.slow = true;
    const keeping = session.keepSignUpNote("v4");
    control.slow = false;
    if (what === "Sign out") await session.signOut();
    else await session.verifyCode(MEERA.email, "123456");
    expect(store.value).toBe(after);
    // The tick's write lands only now, after the phone has moved on.
    control.finish();
    await keeping;
    expect(store.value).toBe(after);
  });
});

// The keys for passes with no signal (ROADMAP Stage 5 item 15c) are this sign-in's alone.
describe("the keys for passes with no signal", () => {
  const KEYS = [
    { day: 20_486, key: "6kk2P5Zj8znws7IlJEBdalqwCFQdAxL2lgYYZUO3B6Q" }, // dummy test value, gitleaks:allow
    { day: 20_487, key: "7kk2P5Zj8znws7IlJEBdalqwCFQdAxL2lgYYZUO3B6Q" }, // dummy test value, gitleaks:allow
  ];
  const OTHER = [{ day: 20_487, key: "8kk2P5Zj8znws7IlJEBdalqwCFQdAxL2lgYYZUO3B6Q" }]; // dummy test value, gitleaks:allow
  const refreshed = { "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }) };

  it("are kept in the key store with the sign-in, and stay through a refresh", async () => {
    const { session, store } = phone(refreshed, kept(1));
    await session.start();
    expect(session.passKeys()).toEqual([]);
    await session.keepPassKeys(KEYS, session.signInNumber());
    expect(session.passKeys()).toEqual(KEYS);
    expect(JSON.parse(store.value ?? "{}")).toMatchObject({ refreshToken: "refresh-2", passKeys: KEYS });
    await session.refresh();
    expect(session.passKeys()).toEqual(KEYS);
    expect(JSON.parse(store.value ?? "{}")).toMatchObject({ passKeys: KEYS });
  });

  it("THE WORST THING: signing out takes them away, and a new sign-in starts with none", async () => {
    const { session, store } = phone(
      {
        ...refreshed,
        "/v1/auth/logout": () => ({ status: 200, body: {} }),
        "/v1/auth/code/verify": () => ({ status: 200, body: { user: MEERA, isNewAccount: false, tokens: tokens(7) } }),
      },
      kept(1),
    );
    await session.start();
    await session.keepPassKeys(KEYS, session.signInNumber());
    await session.keepBelongs(true);
    await session.signOut();
    expect(session.passKeys()).toEqual([]);
    expect(session.belongs()).toBeNull();
    expect(store.value ?? "").not.toContain(KEYS[0]?.key ?? "?");
    await session.verifyCode(MEERA.email, "123456");
    expect(session.passKeys()).toEqual([]);
    expect(store.value ?? "").not.toContain(KEYS[0]?.key ?? "?");
  });

  it("THE WORST THING: keys that come back after a sign-out and a new sign-in are not kept with the new one", async () => {
    const { session, store } = phone(
      {
        ...refreshed,
        "/v1/auth/logout": () => ({ status: 200, body: {} }),
        "/v1/auth/code/verify": () => ({ status: 200, body: { user: RAVI, isNewAccount: false, tokens: tokens(7) } }),
      },
      kept(1),
    );
    await session.start();
    const asked = session.signInNumber();
    await session.signOut();
    await session.verifyCode(RAVI.email, "123456");
    await session.keepPassKeys(KEYS, asked);
    expect(session.passKeys()).toEqual([]);
    expect(store.value ?? "").not.toContain(KEYS[0]?.key ?? "?");
    // The new sign-in's own keys are kept, and newer ones replace them.
    await session.keepPassKeys(KEYS, session.signInNumber());
    await session.keepPassKeys(OTHER, session.signInNumber());
    expect(session.passKeys()).toEqual(OTHER);
  });

  it("whether the person belongs anywhere is kept with the sign-in, unknown until the places are read", async () => {
    const { session, store } = phone(refreshed, kept(1));
    await session.start();
    expect(session.belongs()).toBeNull();
    await session.keepBelongs(false);
    expect(session.belongs()).toBe(false);
    expect(JSON.parse(store.value ?? "{}")).toMatchObject({ belongs: false });
  });

  // 21o's review, L3: the Dashboard's read began, the person joined a business on Places, and the Dashboard's older answer came last.
  it("a slow read of the places that began before the last one kept changes nothing; one begun after it does", async () => {
    const { session, store } = phone(refreshed, kept(1));
    await session.start();
    const dashboard = session.readNumber();
    const places = session.readNumber();
    await session.keepBelongs(true, places);
    await session.keepBelongs(false, dashboard);
    expect(session.belongs()).toBe(true);
    expect(JSON.parse(store.value ?? "{}")).toMatchObject({ belongs: true });
    await session.keepBelongs(false, session.readNumber());
    expect(session.belongs()).toBe(false);
  });

  it("a key store written before this job, with no keys, still opens signed in", async () => {
    const { session } = phone(refreshed, kept(1));
    await session.start();
    expect(session.state()).toEqual(signedInAs(RAVI));
    expect(session.passKeys()).toEqual([]);
  });
});

describe("told before anybody leaves, while they are still the one signed in (37o: a run going on is finished and kept)", () => {
  /** A listener that writes down who left, why, and whether they were still signed in as it ran. */
  function listen(session: ReturnType<typeof phone>["session"]) {
    const told: [string, string, string][] = [];
    session.beforeLeaving((who, why) => {
      told.push([who, why, session.state().kind]);
      return Promise.resolve();
    });
    return told;
  }

  it.each<[string, Route]>([
    ["signed in on another phone", () => refusal(401, SIGNED_IN_ELSEWHERE.error, SIGNED_IN_ELSEWHERE.message)],
    ["a sign-in the server ended", () => refusal(401, "invalid_refresh", "Invalid refresh token")],
  ])("%s: told 'out' first, then signed out", async (_name, route) => {
    const { session } = phone({ "/v1/auth/refresh": route }, kept(1));
    const told = listen(session);
    await session.start();
    expect(told).toEqual([[RAVI.id, "out", "in"]]);
    expect(session.state().kind).toBe("out");
  });

  it("their own Sign out: told 'out' first; a listener that fails never stops it", async () => {
    const { session } = phone({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }), "/v1/auth/logout": () => ({ status: 200, body: {} }) }, kept(1));
    session.beforeLeaving(() => Promise.reject(new Error("broken")));
    const told = listen(session);
    await session.start();
    await session.signOut();
    expect(told).toEqual([[RAVI.id, "out", "in"]]);
    expect(session.state()).toEqual({ kind: "out", note: "You’re signed out." });
  });

  it("an account deleted: told 'deleted'; an undone listener is told nothing; nobody signed in, nobody told", async () => {
    const { session } = phone({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }) }, kept(1));
    const gone: string[] = [];
    const undo = session.beforeLeaving((who) => {
      gone.push(who);
      return Promise.resolve();
    });
    undo();
    const told = listen(session);
    await session.start();
    await session.accountDeleted("Your account will be deleted on 18 November.");
    expect(told).toEqual([[RAVI.id, "deleted", "in"]]);
    expect(gone).toEqual([]);
    await session.signOut();
    expect(told).toHaveLength(1);
  });
});

describe("Sign in with Apple on an iPhone (41k-i)", () => {
  const appleServer = (answer: Route = () => ({ status: 200, body: { user: MEERA, isNewAccount: true, tokens: tokens(7) } })) =>
    fakeServer({
      "/v1/auth/apple/phone/start": () => ({ status: 200, body: { nonce: "w".repeat(108) } }),
      "/v1/auth/apple/phone": answer,
      "/v1/auth/logout": () => ({ status: 200, body: {} }),
    });

  it("asks Apple with the server's word, sends Apple's answer and the name Apple's box gave, and keeps the sign-in", async () => {
    const online = appleServer();
    const asked: string[] = [];
    const store = memoryStore(null);
    const session = createSession({
      server: { apiUrl: API, ask: online.ask },
      store,
      onChange: () => undefined,
      apple: (nonce) => {
        asked.push(nonce);
        return Promise.resolve({ kind: "token", identityToken: "apple-id-token", authorizationCode: "c.0.code", givenName: "Meera", familyName: "Iyer" });
      },
    });
    expect((await session.signInWithApple()).kind).toBe("ok");
    expect(asked).toEqual(["w".repeat(108)]);
    expect(online.asked.at(-1)).toMatchObject({
      path: "/v1/auth/apple/phone",
      body: { identityToken: "apple-id-token", authorizationCode: "c.0.code", givenName: "Meera", familyName: "Iyer" },
    });
    expect(session.state()).toEqual(signedInAs(MEERA));
    expect(JSON.parse(store.value ?? "null")).toMatchObject({ refreshToken: "refresh-7", user: MEERA });
  });

  it("sends no name Apple did not hand over, as after the first time", async () => {
    const online = appleServer();
    const session = createSession({
      server: { apiUrl: API, ask: online.ask },
      store: memoryStore(null),
      onChange: () => undefined,
      apple: () => Promise.resolve({ kind: "token", identityToken: "apple-id-token", authorizationCode: null, givenName: null, familyName: null }),
    });
    await session.signInWithApple();
    expect(online.asked.at(-1)?.body).toEqual({ identityToken: "apple-id-token" });
  });

  it.each([
    ["closed by the person", { kind: "closed" } as const],
    ["broken", { kind: "failed" } as const],
  ])("Apple's box %s: nothing is sent and nobody is signed in", async (_name, answer) => {
    const online = appleServer();
    const store = memoryStore(null);
    const session = createSession({ server: { apiUrl: API, ask: online.ask }, store, onChange: () => undefined, apple: () => Promise.resolve(answer) });
    expect(await session.signInWithApple()).toEqual(answer);
    expect(online.asked.map((one) => one.path)).toEqual(["/v1/auth/apple/phone/start"]);
    expect(store.value).toBeNull();
  });

  it("a refusal of the server's keeps nobody, and its words reach the screen", async () => {
    const online = appleServer(() => refusal(401, "apple_failed", "Sign in with Apple didn’t work. Try again, or sign in with your email."));
    const store = memoryStore(null);
    const session = createSession({
      server: { apiUrl: API, ask: online.ask },
      store,
      onChange: () => undefined,
      apple: () => Promise.resolve({ kind: "token", identityToken: "t", authorizationCode: null, givenName: null, familyName: null }),
    });
    expect(await session.signInWithApple()).toMatchObject({ kind: "refused", status: 401, message: "Sign in with Apple didn’t work. Try again, or sign in with your email." });
    expect(store.value).toBeNull();
  });

  it("tells an owed sign-out before it signs anybody in", async () => {
    const online = appleServer();
    const owedStore = memoryStore(JSON.stringify({ signOutOwed: ["refresh-1"] }));
    const session = createSession({
      server: { apiUrl: API, ask: online.ask },
      store: memoryStore(null),
      owedStore,
      onChange: () => undefined,
      apple: () => Promise.resolve({ kind: "token", identityToken: "t", authorizationCode: null, givenName: null, familyName: null }),
    });
    await session.signInWithApple();
    expect(online.asked.map((one) => one.path)).toEqual(["/v1/auth/apple/phone/start", "/v1/auth/logout", "/v1/auth/apple/phone"]);
    expect(owedStore.value).toBeNull();
  });
});

// THE WORST THING ON AN IPHONE (41k-i): Apple keeps the key store after the app is deleted. Meera deletes KWAZO and
// hands the iPhone on; whoever installs it again must not open as Meera, see her things, or get her notifications.
describe("the first open of a new install on an iPhone", () => {
  /** This install's mark, as the phone's folder keeps it: `works` false while the folder takes none. */
  const install = (marked = false) => {
    const folder = { marked, works: true };
    return {
      folder,
      isNew: () => Promise.resolve(!folder.marked),
      mark: () => {
        if (folder.works) folder.marked = true;
        return Promise.resolve();
      },
    };
  };
  const answers = { "/v1/auth/logout": () => ({ status: 200, body: {} }), "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(9) } }) };
  const signsRaviIn = { "/v1/auth/code/verify": () => ({ status: 200, body: { user: RAVI, isNewAccount: false, tokens: tokens(5) } }) };

  it("signs out the sign-in an earlier install left: never shown, owed to the server, which ends it", async () => {
    const server = fakeServer({ "/v1/auth/logout": () => ({ status: 200, body: {} }), "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(9) } }) });
    const store = memoryStore(kept(1, MEERA));
    const owedStore = memoryStore(null);
    const seen: SessionState[] = [];
    const session = createSession({ server: { apiUrl: API, ask: server.ask }, store, owedStore, onChange: (s) => seen.push(s), install: install() });
    await session.start();
    expect(seen).toEqual([{ kind: "out", note: null }]);
    expect(store.value).toBeNull();
    expect(session.accessToken()).toBeNull();
    expect(server.asked.map((one) => [one.path, one.body])).toEqual([["/v1/auth/logout", { refreshToken: "refresh-1" }]]);
    expect(owedStore.value).toBeNull();
  });

  it("with no internet, the old sign-in is still never shown, and stays owed until the server hears it", async () => {
    const server = fakeServer({ "/v1/auth/logout": lost });
    const store = memoryStore(kept(1, MEERA));
    const owedStore = memoryStore(null);
    const session = createSession({ server: { apiUrl: API, ask: server.ask }, store, owedStore, onChange: () => undefined, install: install() });
    await session.start();
    expect(session.state()).toEqual({ kind: "out", note: null });
    expect(store.value).toBeNull();
    expect(JSON.parse(owedStore.value ?? "null")).toEqual({ signOutOwed: ["refresh-1"] });
  });

  // The two passes (integrity L1, security L2): the mark was made before Meera's sign-in was gone, so anything that
  // stopped it in between showed her account at the second open.
  it.each<[string, (store: ReturnType<typeof memoryStore>, owedStore: ReturnType<typeof memoryStore>) => () => void]>([
    [
      "the key store could not be read",
      (store) => {
        const read = store.read;
        store.read = () => Promise.reject(new Error("locked"));
        return () => {
          store.read = read;
        };
      },
    ],
    [
      "the key store could not be emptied",
      (store) => {
        const { clear, write } = store;
        store.clear = () => Promise.reject(new Error("refused"));
        store.write = () => Promise.reject(new Error("refused"));
        return () => {
          store.clear = clear;
          store.write = write;
        };
      },
    ],
    [
      "the Sign out could not be kept as owed",
      (_store, owedStore) => {
        const write = owedStore.write;
        owedStore.write = () => Promise.reject(new Error("refused"));
        return () => {
          owedStore.write = write;
        };
      },
    ],
  ])("the first open while %s: Meera is not shown, then or at the next open, which ends her sign-in", async (_what, breaks) => {
    const server = fakeServer(answers);
    const [store, owedStore, phoneInstall] = [memoryStore(kept(1, MEERA)), memoryStore(null), install()];
    const mend = breaks(store, owedStore);
    const open = async () => {
      const seen: SessionState[] = [];
      await createSession({ server: { apiUrl: API, ask: server.ask }, store, owedStore, onChange: (s) => seen.push(s), install: phoneInstall }).start();
      return seen;
    };
    expect(await open()).toEqual([{ kind: "out", note: null }]);
    expect(phoneInstall.folder.marked).toBe(false);
    mend();
    expect(await open()).toEqual([{ kind: "out", note: null }]);
    expect(store.value).toBeNull();
    expect(phoneInstall.folder.marked).toBe(true);
    expect(server.asked.map((one) => [one.path, one.body])).toContainEqual(["/v1/auth/logout", { refreshToken: "refresh-1" }]);
  });

  it("closed before the key store was emptied: the next open still does not show Meera", async () => {
    const [store, phoneInstall] = [memoryStore(kept(1, MEERA)), install()];
    const clear = store.clear;
    store.clear = () => new Promise(() => undefined);
    void createSession({ server: { apiUrl: API, ask: fakeServer(answers).ask }, store, owedStore: memoryStore(null), onChange: () => undefined, install: phoneInstall }).start();
    await new Promise((done) => setTimeout(done, 20));
    store.clear = clear;
    const seen: SessionState[] = [];
    await createSession({ server: { apiUrl: API, ask: fakeServer(answers).ask }, store, owedStore: memoryStore(null), onChange: (s) => seen.push(s), install: phoneInstall }).start();
    expect(seen).toEqual([{ kind: "out", note: null }]);
    expect(store.value).toBeNull();
  });

  it("a mark that could not be made at the first open is made at Ravi's sign-in, who then stays signed in", async () => {
    const server = fakeServer({ ...answers, ...signsRaviIn });
    const [store, phoneInstall] = [memoryStore(null), install()];
    phoneInstall.folder.works = false;
    const first = createSession({ server: { apiUrl: API, ask: server.ask }, store, onChange: () => undefined, install: phoneInstall });
    await first.start();
    expect(phoneInstall.folder.marked).toBe(false);
    phoneInstall.folder.works = true;
    await first.verifyCode("ravi@example.com", "123456");
    expect(phoneInstall.folder.marked).toBe(true);
    const next = createSession({ server: { apiUrl: API, ask: server.ask }, store, onChange: () => undefined, install: phoneInstall });
    await next.start();
    expect(next.state()).toEqual(signedInAs(RAVI));
  });

  it("a sign-in the key store did not take leaves the install new: what it still holds is Meera's", async () => {
    const server = fakeServer({ ...answers, ...signsRaviIn });
    const [store, phoneInstall] = [memoryStore(kept(1, MEERA)), install()];
    store.clear = () => Promise.reject(new Error("refused"));
    store.write = () => Promise.reject(new Error("refused"));
    const session = createSession({ server: { apiUrl: API, ask: server.ask }, store, owedStore: memoryStore(null), onChange: () => undefined, install: phoneInstall });
    await session.start();
    await session.verifyCode("ravi@example.com", "123456");
    expect(session.state()).toEqual(signedInAs(RAVI));
    expect(phoneInstall.folder.marked).toBe(false);
  });

  it("any later open of the same install opens signed in as ever", async () => {
    const { session, store } = phone({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }) }, kept(1));
    await session.start();
    expect(session.state()).toEqual(signedInAs(RAVI));
    expect(store.value).not.toBeNull();
  });
});
