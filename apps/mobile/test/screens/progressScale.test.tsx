import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { weighInsFromAppRequestSchema, type WeighInFromApp } from "@app/shared";
import { App } from "../../src/App";
import { appleHealthNative, type AppleKind } from "../../src/watch/appleHealthNative";
import { phoneRunFiles } from "../../src/screens/running/recorder";
import type { Ask, AskInit } from "../../src/session/calls";
import { weighInId } from "../../src/watch/weightSync";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens } from "../kit";

// Weight from a smart scale through Google Health Connect (ROADMAP Stage 5 item 40c), on the phone, through the whole app.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: somebody else's weight taken as theirs, which moves their day's
// calories. Android lets the APP read Health Connect: somebody who signs in after another on the same phone must never be
// sent the other's weighings. That comes first. Then the task in the person's own words: "I step on my smart scale, and
// my weight in KWAZO is that weighing."

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000", webUrl: "http://127.0.0.1:5174" };
const ASHA = { ...RAVI, id: "2c9e7d41-5a3b-4f6e-8d2c-1b0a9f8e7d6c", email: "asha@example.com", displayName: "Asha" };
const PATH = "/v1/nutrition/body-measurements";
const FROM_APP = `${PATH}/from-app`;
const RENPHO = "com.qingniu.renpho";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
const READ_WEIGHT = "android.permission.health.READ_WEIGHT";
const HOUR = 3_600_000;

interface Health {
  missing: boolean;
  status: string;
  granted: string[];
  allows: string[];
  weightAllows: string[];
  weighIns: [string, number, number, string, string | null][];
  allAsks: number;
  weightAsks: number;
  opened: string[];
  apple: unknown;
  reset: () => void;
}
const health = jest.requireMock<{ health: Health }>("../../src/watch/healthNative").health;
/** Where the phone keeps the health files: an iPhone in a folder of their own (`watch/healthFiles.ts`). */
const healthAt = () => (Platform.OS === "ios" ? "health/" : "");

interface Row { id: string; measuredAt: string; weightKg: number | null; metrics: Record<string, number>; source: string; fromApp?: string; createdAt: string }

/** The server: the person's body history, weighings from an app kept once for their id, a DELETE that removes. */
function scaleServer(user = RAVI) {
  const yesterday = new Date(Date.now() - 26 * HOUR).toISOString();
  const rows: Row[] = [{ id: "76f3008b-7b75-4846-af4e-9e8278028445", measuredAt: yesterday, weightKg: 83.4, metrics: {}, source: "manual", createdAt: yesterday }];
  const sent: WeighInFromApp[] = [];
  const server = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me": () => ({ status: 200, body: profile(true, user) }),
    [PATH]: () => ({ status: 200, body: { items: [...rows].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)), nextCursor: null } }),
    [FROM_APP]: (body) => {
      const list = weighInsFromAppRequestSchema.parse(body).weighIns;
      sent.push(...list);
      const results = list.map((w) => {
        if (rows.some((r) => r.id === w.id)) return { id: w.id, status: "had" };
        rows.push({ id: w.id, measuredAt: w.measuredAt, weightKg: w.weightKg, metrics: {}, source: "health_connect", fromApp: w.appName, createdAt: new Date().toISOString() });
        return { id: w.id, status: "added" };
      });
      return { status: 200, body: { results } };
    },
  });
  const ask: Ask = async (url: string, init: AskInit) => {
    const path = new URL(url).pathname;
    if (init.method === "DELETE" && path.startsWith(`${PATH}/`)) {
      const at = rows.findIndex((r) => r.id === path.slice(PATH.length + 1));
      if (at >= 0) rows.splice(at, 1);
      return { ok: true, status: 204, json: () => Promise.resolve(null) };
    }
    return server.ask(url, init);
  };
  return { ask, rows, sent, user };
}

async function openBody(s: ReturnType<typeof scaleServer>) {
  await render(<App extra={extra} store={memoryStore(kept(1, s.user))} ask={s.ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Progress" }));
  await fireEvent.press(await screen.findByRole("tab", { name: "Body" }));
  expect(await screen.findByText("Recent entries")).toBeTruthy();
}

/** This morning's weighing on Ravi's scale, and yesterday's. */
const MORNING = (): Health["weighIns"] => [
  ["rp-yesterday", Date.now() - 25 * HOUR, 83.1, RENPHO, "Renpho"],
  ["rp-today", Date.now() - HOUR, 82.6, RENPHO, "Renpho"],
];
const setUpFile = (userId: string, more: Record<string, unknown> = { weightAsked: true, weightAllowed: true }) =>
  phoneRunFiles.write(`${healthAt()}health-connect-${userId}.json`, JSON.stringify({ version: 1, connected: true, ...more }));

let handlers: ((state: AppStateStatus) => void)[] = [];
let wasOS: typeof Platform.OS;
const turn = async (state: AppStateStatus) => {
  await act(async () => {
    for (const handler of handlers) handler(state);
    await Promise.resolve();
  });
};

beforeEach(async () => {
  wasOS = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  handlers = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    handlers.push(handler);
    return { remove: () => undefined };
  });
  health.reset();
  health.missing = false;
  for (const who of [RAVI.id, ASHA.id]) {
    for (const kind of ["watch-runs", "steps", "health-connect", "weight"]) for (const name of [`${kind}-${who}.json`, `${kind}-${who}.unread.json`]) phoneRunFiles.remove(name);
  }
  await Promise.resolve();
});

afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
  jest.restoreAllMocks();
});

describe("the worst thing: somebody else's weight taken as yours", () => {
  it("Asha signs in on the phone where Ravi set up his scale: nothing of his is sent or shown; Body offers her own Set up, saying the weight may be his", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer(ASHA);
    await openBody(s);
    expect(await screen.findByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    await turn("active");
    expect(s.sent).toEqual([]);
    expect(screen.queryByText(/From Renpho/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Set up weigh-ins from a smart scale" }));
    expect(await screen.findByText("Another account on this phone has connected Google Health Connect, so the runs, workouts, steps and weight in it may be theirs.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Not now" }));
    expect(health.allAsks).toBe(0);
    expect(s.sent).toEqual([]);
    expect(await phoneRunFiles.read(`${healthAt()}weight-${ASHA.id}.json`)).toBeNull();
  });

  it("Asha set up before weight was read, and Ravi has since allowed Weight on this phone: Body says the weight may be his, and nothing comes in until she allows it", async () => {
    await setUpFile(RAVI.id);
    await setUpFile(ASHA.id, {});
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer(ASHA);
    await openBody(s);
    expect(await screen.findByText("Another account on this phone has connected Google Health Connect, so the weight in it may be theirs.")).toBeTruthy();
    expect(screen.getByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    await turn("active");
    expect(s.sent).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Allow weigh-ins from a smart scale" }));
    expect(await screen.findByText("Weigh-ins from your smart scale now come in each time you open KWAZO.")).toBeTruthy();
    expect(s.sent.map((w) => w.id)).toEqual([await weighInId(ASHA.id, "rp-yesterday"), await weighInId(ASHA.id, "rp-today")]);
  });

  // Round one, H1: Asha turned Weight off at her own Set up; Ravi then allowed it, which Android gives the app.
  it("Asha turned Weight off at her own Set up, and Ravi has since allowed it on this phone: Body asks her again, saying the weight may be his, and nothing comes in", async () => {
    await setUpFile(RAVI.id);
    await setUpFile(ASHA.id, { weightAsked: true });
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer(ASHA);
    await openBody(s);
    expect(await screen.findByText("Another account on this phone has connected Google Health Connect, so the weight in it may be theirs.")).toBeTruthy();
    expect(screen.getByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    expect(screen.queryByText(/isn't allowed/)).toBeNull();
    await turn("active");
    expect(s.sent).toEqual([]);
  });

  it("Ravi's weighings go under his own ids, never ones Asha's would have", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    await waitFor(() => {
      expect(s.sent).toHaveLength(2);
    });
    expect(s.sent.map((w) => w.id)).toEqual([await weighInId(RAVI.id, "rp-yesterday"), await weighInId(RAVI.id, "rp-today")]);
    expect(s.sent.map((w) => w.id)).not.toContain(await weighInId(ASHA.id, "rp-today"));
  });
});

describe("I step on my smart scale, and my weight in KWAZO is that weighing", () => {
  it("Set up from Body: one box, Android's one box; this morning's weighing is the weight, from Renpho; the line says it is done", async () => {
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByLabelText(/^Weight 83\.4 kg, /)).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Set up weigh-ins from a smart scale" }));
    const setUp = within(await screen.findByTestId("health-connect-set-up"));
    expect(setUp.getByText("Add your runs, workouts, daily steps and weight to KWAZO from Google Health Connect, starting with the last 30 days. Using a watch or a smart scale? First turn on sharing in its app.")).toBeTruthy();
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(health.allAsks).toBe(1);
    expect(await screen.findByText("Weigh-ins from your smart scale now come in each time you open KWAZO.")).toBeTruthy();
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    expect(screen.getByText(/^Logged .*, from Renpho$/)).toBeTruthy();
    expect(screen.getAllByLabelText(/, From Renpho, 8[23]\.[16] kg$/)).toHaveLength(2);
    expect(s.sent.map((w) => [w.weightKg, w.appName, w.app])).toEqual([
      [83.1, "Renpho", RENPHO],
      [82.6, "Renpho", RENPHO],
    ]);
  });

  it("a weighing made since: coming back to the app brings it in, and it is the weight", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    health.weighIns = [...MORNING(), ["rp-now", Date.now() - 60_000, 82.4, RENPHO, "Renpho"]];
    // Coming back reads at most every five minutes: the next day's open is the one that brings it.
    jest.spyOn(Date, "now").mockReturnValue(Date.now() + 6 * 60_000);
    await turn("active");
    await waitFor(() => {
      expect(s.sent).toHaveLength(3);
    });
    expect(await screen.findByLabelText(/^Weight 82\.4 kg, /)).toBeTruthy();
  });

  it("set up before weight was read: Body asks with Allow, Weight alone, and says when it is done", async () => {
    await setUpFile(RAVI.id, {});
    health.granted = [READ_EXERCISE];
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    expect(screen.queryByText(/isn't allowed/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Allow weigh-ins from a smart scale" }));
    expect(health.weightAsks).toBe(1);
    expect(health.allAsks).toBe(0);
    expect(await screen.findByText("Weigh-ins from your smart scale now come in each time you open KWAZO.")).toBeTruthy();
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    expect(JSON.parse((await phoneRunFiles.read(`${healthAt()}health-connect-${RAVI.id}.json`)) ?? "null")).toEqual({ version: 1, connected: true, weightAsked: true, weightAllowed: true });
  });

  it("Weight left off in Android's box: the line says so with Allow; refused again, it offers Google Health Connect", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE];
    health.weightAllows = [];
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByText("KWAZO isn't allowed to read your weight in Google Health Connect.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Allow weigh-ins from a smart scale" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Open Google Health Connect" }));
    expect(health.opened).toEqual(["settings"]);
    expect(s.sent).toEqual([]);
  });

  it("a weighing removed from Body says first that it won't come back from its app", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    const today = await weighInId(RAVI.id, "rp-today");
    // The newest entry is first: this morning's weighing.
    const [newest] = screen.getAllByRole("button", { name: /^Remove the entry of / });
    if (newest === undefined) throw new Error("Body lists no entry");
    await fireEvent.press(newest);
    const box = within(await screen.findByTestId("sheet"));
    expect(box.getByText("It won't come back from Renpho.")).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(s.rows.map((r) => r.id)).not.toContain(today);
    });
  });

  it("once in, the line is gone: each weigh-in says where it came from, and nothing more is asked", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE, READ_WEIGHT];
    health.weighIns = MORNING();
    await openBody(scaleServer());
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    expect(screen.queryByTestId("scale-line")).toBeNull();
  });

  it("a phone without Google Health Connect says nothing of a scale; one to update says so, with Update", async () => {
    health.missing = true;
    await openBody(scaleServer());
    expect(screen.queryByTestId("scale-line")).toBeNull();
    await screen.unmount();
    health.missing = false;
    health.status = "update";
    await openBody(scaleServer());
    expect(await screen.findByText("To add weigh-ins from a smart scale, update Google Health Connect.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Update Google Health Connect" }));
    expect(health.opened).toEqual(["store"]);
  });
});

// 41f-ii: on an iPhone the weighings come from Apple Health, said by its name, never Android's. Apple never says whether
// KWAZO may read Weight, so Body's line, once set up there, says where to check, with Open Apple Health.
describe("I step on my smart scale with an iPhone, and my weight in KWAZO is that weighing", () => {
  /** An iPhone's Apple Health holding a scale's two weighings (handed over in kilograms, with the app and no device). */
  function iPhone() {
    const apple = { asked: new Set<AppleKind>(), askedFor: [] as string[], opened: 0, cannotSay: false };
    health.apple = appleHealthNative({
      status: () => "available",
      ownApp: () => "com.kwazo.feature2",
      asked: (what) => (apple.cannotSay ? Promise.reject(new Error("Apple Health could not say now")) : Promise.resolve(apple.asked.has(what))),
      ask: (what) => {
        apple.askedFor.push(what);
        for (const kind of what === "all" ? (["workouts", "steps", "weight"] as const) : [what]) apple.asked.add(kind);
        return Promise.resolve(true);
      },
      workouts: () => Promise.resolve([]),
      workout: () => Promise.resolve(null),
      stepDays: () => Promise.resolve([]),
      weighIns: () =>
        Promise.resolve([
          ["5E1C0A2B-0D9E-4F7A-8B6C-1D2E3F4A5B6C", Date.now() - 25 * HOUR, 83.1, "com.withings.wiScaleNG", "Health Mate", null],
          ["6A7B8C9D-0E1F-4A2B-9C3D-4E5F6A7B8C9D", Date.now() - HOUR, 82.6, "com.withings.wiScaleNG", "Health Mate", null],
        ]),
      openHealth: () => {
        apple.opened += 1;
        return true;
      },
    });
    return apple;
  }
  beforeEach(() => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
  });

  it("Set up from Body opens Apple's one box; this morning's weighing is the weight, from Health Mate; the line says where to check", async () => {
    const apple = iPhone();
    const s = scaleServer();
    await openBody(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up weigh-ins from a smart scale" }));
    const setUp = within(await screen.findByTestId("health-connect-set-up"));
    expect(setUp.getByText("Add your runs, workouts, daily steps and weight to KWAZO from Apple Health, starting with the last 30 days. Using a watch or a smart scale? First turn on sharing in its app.")).toBeTruthy();
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(apple.askedFor).toEqual(["all"]);
    expect(await screen.findByText("Weigh-ins from your smart scale now come in each time you open KWAZO.")).toBeTruthy();
    expect(screen.getByText("None coming in? Check that KWAZO is allowed to read Weight in Apple Health.")).toBeTruthy();
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    expect(s.sent.map((w) => [w.weightKg, w.appName, w.app])).toEqual([
      [83.1, "Health Mate", "com.withings.wiScaleNG"],
      [82.6, "Health Mate", "com.withings.wiScaleNG"],
    ]);
    await fireEvent.press(screen.getByRole("button", { name: "Open Apple Health" }));
    expect(apple.opened).toBe(1);
    expect(screen.queryAllByText(/Health Connect/)).toEqual([]);
  });

  // Round one, L1: set up before weight came to the iPhone, Apple's box never asked about Weight: Body asks, with Allow, and
  // never says KWAZO isn't allowed.
  it("set up before weight came to the iPhone: Body asks with Allow, and Apple's box asks about Weight alone", async () => {
    const apple = iPhone();
    apple.asked.add("workouts");
    await setUpFile(RAVI.id, { weightAsked: true });
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByText("Add weigh-ins from your smart scale.")).toBeTruthy();
    expect(screen.queryByText(/isn't allowed/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Allow weigh-ins from a smart scale" }));
    expect(await screen.findByText("Weigh-ins from your smart scale now come in each time you open KWAZO.")).toBeTruthy();
    expect(apple.askedFor).toEqual(["weight"]);
    expect(s.sent.map((w) => w.weightKg)).toEqual([83.1, 82.6]);
  });

  // 41f-ii's re-check: Apple not saying what its box was answered for is never said as weight not allowed.
  it("Apple cannot say what KWAZO may read: Body says the weigh-ins couldn't be checked, and Try again brings them in once it can", async () => {
    const apple = iPhone();
    for (const kind of ["workouts", "steps", "weight"] as const) apple.asked.add(kind);
    apple.cannotSay = true;
    await setUpFile(RAVI.id);
    const s = scaleServer();
    await openBody(s);
    expect(await screen.findByText("Weigh-ins from your smart scale couldn't be checked.")).toBeTruthy();
    expect(screen.queryByText(/isn't allowed/)).toBeNull();
    expect(s.sent).toEqual([]);
    apple.cannotSay = false;
    await fireEvent.press(screen.getByRole("button", { name: "Check weigh-ins from a smart scale again" }));
    expect(await screen.findByLabelText(/^Weight 82\.6 kg, /)).toBeTruthy();
    expect(screen.queryByText("Weigh-ins from your smart scale couldn't be checked.")).toBeNull();
    expect(s.sent.map((w) => w.weightKg)).toEqual([83.1, 82.6]);
  });

  it("somebody else signed in on the same iPhone: nothing is read or sent for them until they set it up themselves", async () => {
    const apple = iPhone();
    // Ravi set up on this iPhone: Apple's box answered, and Apple lets the app read for everybody.
    for (const kind of ["workouts", "steps", "weight"] as const) apple.asked.add(kind);
    await setUpFile(RAVI.id);
    const s = scaleServer(ASHA);
    await openBody(s);
    expect(await screen.findByRole("button", { name: "Set up weigh-ins from a smart scale" })).toBeTruthy();
    expect(screen.queryByLabelText(/^Weight 82\.6 kg, /)).toBeNull();
    expect(s.sent).toEqual([]);
  });
});
