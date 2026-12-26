import { AppState, Text, type AppStateStatus } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import { NavigationContext } from "@react-navigation/native";
import type { ComponentProps } from "react";
import { useRead } from "../../src/screens/dashboard/useRead";

// The reading step alone, with the page left open while the person changes: what the app's own
// unmount on sign-out covers elsewhere, these guards must cover by themselves.
type Person = { kind: "in"; user: { id: string } };
let mockNow: Person = { kind: "in", user: { id: "ravi" } };
let mockAway: ((answer: unknown) => void)[] = [];
const mockSession = {
  signedIn: jest.fn(
    () =>
      new Promise((resolve) => {
        mockAway.push(resolve);
      }),
  ),
  state: () => mockNow,
};

jest.mock("../../src/session/SessionProvider", () => ({
  useSession: () => ({ session: mockSession, state: mockNow }),
}));

/** A tab as the navigation package gives it to the pages in it: whether it is in front, and who hears it come and go. */
function tab(front: boolean) {
  const heard: Record<string, Set<() => void>> = { focus: new Set(), blur: new Set() };
  const it = {
    front,
    isFocused: () => it.front,
    addListener: (event: string, run: () => void) => {
      heard[event]?.add(run);
      return () => { heard[event]?.delete(run); };
    },
    tell: async (event: "focus" | "blur") => {
      it.front = event === "focus";
      await act(async () => {
        for (const run of [...(heard[event] ?? [])]) run();
        await Promise.resolve();
      });
    },
    listening: () => (heard["focus"]?.size ?? 0) + (heard["blur"]?.size ?? 0),
  };
  return it;
}
type Tab = ReturnType<typeof tab>;
/** The page as it lies in a tab; with none, as it lies over the workout's own screen. */
const inTab = (at: Tab) => (
  <NavigationContext.Provider value={at as unknown as ComponentProps<typeof NavigationContext.Provider>["value"]}>
    <Probe />
  </NavigationContext.Provider>
);
const asked = () => mockSession.signedIn.mock.calls.length;
/** The read that is away comes back, so the next may go. */
const answer = async () => {
  await act(async () => {
    mockAway.at(-1)?.({ kind: "ok", data: { n: asked() } });
    await Promise.resolve();
  });
};
/** What the phone tells the app as it goes away and comes back. */
const appSays: ((next: AppStateStatus) => void)[] = [];
beforeEach(() => {
  appSays.length = 0;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, run) => {
    appSays.push(run as (next: AppStateStatus) => void);
    return { remove: () => { appSays.splice(appSays.indexOf(run as (next: AppStateStatus) => void), 1); } } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
});
const appBack = async () => {
  await act(async () => {
    for (const run of [...appSays]) run("active");
    await Promise.resolve();
  });
};

const shape = {
  safeParse: (raw: unknown): { success: true; data: { n: number } } | { success: false } =>
    typeof raw === "object" && raw !== null && "n" in raw && typeof raw.n === "number" ? { success: true, data: { n: raw.n } } : { success: false },
};
let againOf: () => void = () => undefined;

function Probe() {
  const { read, again } = useRead("/v1/numbers", shape);
  againOf = again;
  return <Text>{read.kind === "ok" ? `n ${String(read.data.n)}` : read.kind}</Text>;
}

beforeEach(() => {
  mockNow = { kind: "in", user: { id: "ravi" } };
  mockAway = [];
  mockSession.signedIn.mockClear();
});

it("the person's own reply is drawn", async () => {
  await render(<Probe />);
  await act(async () => {
    mockAway[0]?.({ kind: "ok", data: { n: 7 } });
    await Promise.resolve();
  });
  expect(screen.getByText("n 7")).toBeTruthy();
});

it("a reply that comes back after somebody else is signed in is dropped, with the page still open", async () => {
  await render(<Probe />);
  expect(mockAway).toHaveLength(1);
  mockNow = { kind: "in", user: { id: "asha" } };
  await act(async () => {
    mockAway[0]?.({ kind: "ok", data: { n: 999 } });
    await Promise.resolve();
  });
  expect(screen.queryByText("n 999")).toBeNull();
  expect(screen.getByText("loading")).toBeTruthy();
});

it("a read asked for while one is away goes once that one is back", async () => {
  await render(<Probe />);
  await act(async () => {
    againOf();
    againOf();
    await Promise.resolve();
  });
  expect(mockSession.signedIn).toHaveBeenCalledTimes(1);
  await act(async () => {
    mockAway[0]?.({ kind: "ok", data: { n: 1 } });
    await Promise.resolve();
  });
  expect(mockSession.signedIn).toHaveBeenCalledTimes(2);
  await act(async () => {
    mockAway[1]?.({ kind: "ok", data: { n: 2 } });
    await Promise.resolve();
  });
  expect(screen.getByText("n 2")).toBeTruthy();
  expect(mockSession.signedIn).toHaveBeenCalledTimes(2);
});

describe("when a page reads", () => {
  it("in a tab in front: once as it opens, though the package may tell it of the same opening again; and once each time the tab is opened again", async () => {
    const at = tab(true);
    await render(inTab(at));
    expect(asked()).toBe(1);
    await at.tell("focus");
    expect(asked()).toBe(1);
    await answer();
    await at.tell("blur");
    expect(asked()).toBe(1);
    await at.tell("focus");
    expect(asked()).toBe(2);
    await answer();
    expect(screen.getByText("n 2")).toBeTruthy();
  });

  it("in a tab not in front: nothing until it is opened", async () => {
    const at = tab(false);
    await render(inTab(at));
    expect(asked()).toBe(0);
    await at.tell("focus");
    expect(asked()).toBe(1);
  });

  it("the app back in front reads the page in front, and never one in a tab left behind", async () => {
    const at = tab(true);
    await render(inTab(at));
    await answer();
    await appBack();
    expect(asked()).toBe(2);
    await answer();
    await at.tell("blur");
    await appBack();
    expect(asked()).toBe(2);
  });

  it("in no tab, over the workout's own screen: once as it opens, and again as the app comes back (65i-c: it had closed the app)", async () => {
    await render(<Probe />);
    expect(asked()).toBe(1);
    await answer();
    await appBack();
    expect(asked()).toBe(2);
  });

  it("gone, it listens to nothing", async () => {
    const at = tab(true);
    const page = await render(inTab(at));
    expect([at.listening(), appSays.length]).toEqual([2, 1]);
    await page.unmount();
    expect([at.listening(), appSays.length]).toEqual([0, 0]);
  });
});
