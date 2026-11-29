// A run's elevation gain on its summary (ROADMAP 37b-ii): what it says, and how it asks again while a
// piece of the map is still coming or there is no signal (every 30 s, for 15 minutes at most).
import { renderHook, act } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import type { RunClimb, RunClimbRequest } from "@app/shared";
import { CLIMB_ASK_AGAIN_MS, CLIMB_ASK_FOR_MS, climbWords, useRunClimb } from "../../src/screens/running/runClimb";
import type { Session } from "../../src/session/session";
import type { Answer } from "../../src/session/calls";

const ASK = { elapsedMs: 60_000, points: [[0, 26.1, 91.7, 5]] as [number, number, number, number | null][], pauses: [] };

/** A session whose answers to the climb are `replies`, one an ask, the last kept after. */
function sessionAnswering(replies: Answer<{ climb: RunClimb }>[]): { session: Session; asks: () => number } {
  let asks = 0;
  const signedIn = () => {
    const reply = replies[Math.min(asks, replies.length - 1)];
    asks++;
    return Promise.resolve(reply);
  };
  // Only signedIn is called by the hook.
  const session = { signedIn } as unknown as Session;
  return { session, asks: () => asks };
}
const ok = (climb: RunClimb): Answer<{ climb: RunClimb }> => ({ kind: "ok", data: { climb } });
const refused = (status: number): Answer<{ climb: RunClimb }> => ({ kind: "refused", status, error: "x", message: "x", retryAfterSeconds: null, robotCheckKey: null, body: null });

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});
const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe("the words", () => {
  it.each([
    [{ kind: "done", m: 28, hills: [] } as const, "metric", "28 m"],
    [{ kind: "done", m: 28, hills: [] } as const, "imperial", "92 ft"],
    [{ kind: "done", m: 0, hills: [] } as const, "imperial", "0 ft"],
    [{ kind: "done", m: 1000, hills: [] } as const, "imperial", "3281 ft"],
    [{ kind: "asking" } as const, "metric", "Working out…"],
    [{ kind: "none" } as const, "imperial", "--"],
    [{ kind: "later" } as const, "metric", "--"],
  ])("%j in %s is %s", (climb, units, words) => {
    expect(climbWords(climb, units === "imperial" ? "imperial" : "metric")).toBe(words);
  });
});

describe("asking the server", () => {
  it("a piece of the map still coming: asked again in 30 s, and the number shown when it comes", async () => {
    const { session, asks } = sessionAnswering([ok({ state: "waiting" }), ok({ state: "done", m: 41, hills: [] })]);
    const { result } = await renderHook(() => useRunClimb(session, ASK));
    await settle();
    expect(result.current).toEqual({ kind: "asking" });
    expect(asks()).toBe(1);
    await act(async () => {
      jest.advanceTimersByTime(CLIMB_ASK_AGAIN_MS - 1);
      await Promise.resolve();
    });
    expect(asks()).toBe(1);
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
    });
    await settle();
    expect(asks()).toBe(2);
    expect(result.current).toEqual({ kind: "done", m: 41, hills: [] });
  });

  it.each([
    ["no signal", { kind: "no_answer" } as const],
    ["too many at once", refused(429)],
    ["a fault of the server's", refused(503)],
  ])("%s: asked again, and never past 15 minutes", async (_why, answer) => {
    const { session, asks } = sessionAnswering([answer]);
    const { result } = await renderHook(() => useRunClimb(session, ASK));
    await settle();
    for (let i = 0; i < 40; i++) {
      await act(async () => {
        jest.advanceTimersByTime(CLIMB_ASK_AGAIN_MS);
        await Promise.resolve();
      });
      await settle();
    }
    // The first ask, then one every 30 s up to the fifteenth minute, and none after it; then no longer "Working out…".
    expect(asks()).toBe(1 + CLIMB_ASK_FOR_MS / CLIMB_ASK_AGAIN_MS);
    expect(result.current).toEqual({ kind: "later" });
  });

  it("given up on, it is asked once more when the app comes back to the front, and the number shown (the second running hunt, F3)", async () => {
    let toFront: ((state: AppStateStatus) => void) | null = null;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      toFront = handler;
      return { remove: () => undefined };
    });
    const { session, asks } = sessionAnswering([{ kind: "no_answer" }]);
    const { result } = await renderHook(() => useRunClimb(session, ASK));
    await settle();
    for (let i = 0; i < 31; i++) {
      await act(async () => {
        jest.advanceTimersByTime(CLIMB_ASK_AGAIN_MS);
        await Promise.resolve();
      });
      await settle();
    }
    expect(result.current).toEqual({ kind: "later" });
    const given = asks();
    const answering = sessionAnswering([ok({ state: "done", m: 12, hills: [] })]);
    session.signedIn = answering.session.signedIn;
    await act(() => {
      toFront?.("active");
    });
    await settle();
    expect(asks()).toBe(given);
    expect(answering.asks()).toBe(1);
    expect(result.current).toEqual({ kind: "done", m: 12, hills: [] });
    // Once known, coming back to the front asks nothing more.
    await act(() => {
      toFront?.("active");
    });
    await settle();
    expect(answering.asks()).toBe(1);
  });

  it("points that come after Finish change the run: it is asked again with them, never kept from the first ask (the second running hunt, F2)", async () => {
    const bodies: unknown[] = [];
    const climbs = [ok({ state: "done", m: 5, hills: [] }), ok({ state: "done", m: 9, hills: [1, 2] })];
    const signedIn = (call: { body?: unknown }) => {
      bodies.push(call.body);
      return Promise.resolve(climbs[Math.min(bodies.length - 1, 1)]);
    };
    const session = { signedIn } as unknown as Session;
    const later = { ...ASK, elapsedMs: 61_000, points: [...ASK.points, [60_500, 26.1001, 91.7, 5]] as [number, number, number, number | null][] };
    const { result, rerender } = await renderHook(({ ask }: { ask: RunClimbRequest }) => useRunClimb(session, ask), { initialProps: { ask: ASK } });
    await settle();
    expect(result.current).toEqual({ kind: "done", m: 5, hills: [] });
    await rerender({ ask: later });
    await settle();
    expect(bodies).toEqual([ASK, later]);
    expect(result.current).toEqual({ kind: "done", m: 9, hills: [1, 2] });
    // The same run handed in again: not asked again.
    await rerender({ ask: { ...later } });
    await settle();
    expect(bodies).toHaveLength(2);
  });

  it("a refusal it will give again (400): no number, and not asked again", async () => {
    const { session, asks } = sessionAnswering([refused(400)]);
    const { result } = await renderHook(() => useRunClimb(session, ASK));
    await settle();
    expect(result.current).toEqual({ kind: "none" });
    await act(async () => {
      jest.advanceTimersByTime(CLIMB_ASK_FOR_MS);
      await Promise.resolve();
    });
    expect(asks()).toBe(1);
  });

  it("the summary closed: not asked again", async () => {
    const { session, asks } = sessionAnswering([ok({ state: "waiting" })]);
    const { unmount } = await renderHook(() => useRunClimb(session, ASK));
    await settle();
    await act(async () => {
      await unmount();
    });
    await act(async () => {
      jest.advanceTimersByTime(CLIMB_ASK_AGAIN_MS * 3);
      await Promise.resolve();
    });
    expect(asks()).toBe(1);
  });
});
