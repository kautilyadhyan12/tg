import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { APP_RUN_REFUSED, saveAppRunRequestSchema, type RunSummary, type SaveAppRunRequest } from "@app/shared";
import { App } from "../../src/App";
import { phoneRunFiles } from "../../src/screens/running/recorder";
import { appleHealthNative } from "../../src/watch/appleHealthNative";
import { phoneDay } from "../../src/watch/stepsSync";
import { LOOK_AGAIN_MS, appRunId } from "../../src/watch/watchSync";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens, type Reply } from "../kit";

// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a), on the phone.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: one person's runs handed to another. Android lets the APP read
// Health Connect: somebody who signs in after them on the same phone must never be sent their runs. That comes first.
// Then the task in the person's own words: "I run with only my watch, and the run is in my KWAZO runs."

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000", webUrl: "http://127.0.0.1:5174" };
const ASHA = { ...RAVI, id: "2c9e7d41-5a3b-4f6e-8d2c-1b0a9f8e7d6c", email: "asha@example.com", displayName: "Asha" };
const GARMIN = "com.garmin.android.apps.connectmobile";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
const READ_DISTANCE = "android.permission.health.READ_DISTANCE";
const DAY = 86_400_000;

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
interface Health {
  missing: boolean;
  apple: ReturnType<typeof appleHealthNative>;
  status: string;
  granted: string[];
  allows: string[];
  held: Held[];
  asked: number;
  allAsks: number;
  stepsStatus: string;
  stepsAllows: string[];
  weightAllows: string[];
  opened: string[];
  disconnects: number;
  privacyUrl: string | null;
  whole: (s: Held) => unknown;
  reset: () => void;
}
const health = jest.requireMock<{ health: Health }>("../../src/watch/healthNative").health;
const wholeRun = health.whole;
/** Where the phone keeps the health files: an iPhone in a folder of their own (`watch/healthFiles.ts`). */
const healthAt = () => (Platform.OS === "ios" ? "health/" : "");

/** A run in Health Connect from Garmin Connect, `daysAgo` days back at 6:30 in the morning, 30 minutes. */
function garminRun(id: string, daysAgo: number, more: Partial<Held> = {}): Held {
  const at = new Date(Date.now() - daysAgo * DAY);
  at.setHours(6, 30, 0, 0);
  return { id, app: GARMIN, appName: "Garmin Connect", type: 56, title: null, startMs: at.getTime(), endMs: at.getTime() + 30 * 60_000, route: "none", ...more };
}

let handlers: ((state: AppStateStatus) => void)[] = [];
// Health Connect is Android's: the test phone is an Android phone, but where a test says otherwise.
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
  health.whole = wholeRun;
  health.missing = false;
  for (const who of [RAVI.id, ASHA.id]) {
    for (const kind of ["watch-runs", "steps", "health-connect", "weight"]) for (const name of [`${kind}-${who}.json`, `${kind}-${who}.unread.json`]) phoneRunFiles.remove(name);
  }
  await Promise.resolve();
});

afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
});

/** The server: a run from another app kept as the real one keeps it, and listed in Your runs; `refuse` answers a run
 *  by its name with the server's own refusal. */
function watchServer(user = RAVI, refuse: Record<string, keyof typeof APP_RUN_REFUSED> = {}) {
  const sent: SaveAppRunRequest[] = [];
  const kept: RunSummary[] = [];
  const server = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me": () => ({ status: 200, body: profile(true, user) }),
    "/v1/geo/runs/records": () => ({ status: 503, body: { error: "unavailable" } }),
    "/v1/geo/runs": () => ({ status: 200, body: { items: kept, nextCursor: null, months: [], total: { runs: kept.length, distanceM: kept.reduce((m, r) => m + r.distanceM, 0) } } }),
    "/v1/geo/runs/from-app": (body): Reply => {
      const run = saveAppRunRequestSchema.parse(body);
      sent.push(run);
      const reason = refuse[run.name];
      if (reason !== undefined) return { status: 422, body: { error: "not_a_run", reason, message: APP_RUN_REFUSED[reason] } };
      const movingS = Math.round(run.elapsedMs / 1000);
      kept.unshift({
        id: run.runId, startedAt: run.startedAt, durationS: movingS, distanceM: run.distanceM ?? 0, routeName: null, kcalPoint: run.kcal, source: "health_connect",
        name: run.name, day: run.startedAt.slice(0, 10), elapsedS: movingS, climbM: null, shape: null, indoor: false, fromApp: run.app.name,
      });
      return { status: 201, body: { status: "created", run: { id: run.runId } } };
    },
  });
  return { ...server, sent, kept };
}

async function openRunning(s: ReturnType<typeof watchServer>, user = RAVI) {
  await render(<App extra={extra} store={memoryStore(kept(1, user))} ask={s.ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  expect(await screen.findByRole("button", { name: "Start run" })).toBeTruthy();
}

/** The person set up Google Health Connect on this phone (or, `connected` false, disconnected); their runs file, as kept. */
const connectedFile = async (userId: string, more: Record<string, unknown> = {}, connected = true) => {
  await phoneRunFiles.write(`${healthAt()}health-connect-${userId}.json`, JSON.stringify({ version: 1, connected }));
  await phoneRunFiles.write(`${healthAt()}watch-runs-${userId}.json`, JSON.stringify({ version: 1, done: [], notBrought: [], last: null, ...more }));
};

describe("the worst thing: one person's runs handed to another", () => {
  it("Asha signs in on the phone where Ravi connected: Android still lets the app read, and nothing is sent; her row says Connect", async () => {
    await connectedFile(RAVI.id);
    health.granted = [READ_EXERCISE];
    health.held = [garminRun("hc-ravi-1", 1), garminRun("hc-ravi-2", 3)];
    const s = watchServer(ASHA);
    await openRunning(s, ASHA);
    expect(await screen.findByText("Not set up")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set up runs from a watch" })).toBeTruthy();
    await turn("active");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(s.paths()).not.toContain("/v1/geo/runs/from-app");
    expect(s.sent).toEqual([]);
    // Ravi's own file is left as it was, and nothing of his is written to hers.
    expect(await phoneRunFiles.read(`${healthAt()}watch-runs-${ASHA.id}.json`)).toBeNull();
    expect(await phoneRunFiles.read(`${healthAt()}health-connect-${ASHA.id}.json`)).toBeNull();
  });
});

// Round one, H3: Android's permission is the app's, so Asha's one press of Set up was answered at once, with no box,
// and brought in Ravi's runs. The box now says so before she presses, and nothing is read until she does.
describe("the worst thing, on a phone two people share", () => {
  it("Asha opens the box on the phone where Ravi connected: before Set up it says the runs may be his, and nothing is read", async () => {
    await connectedFile(RAVI.id);
    health.granted = [READ_EXERCISE];
    health.held = [garminRun("hc-ravi-1", 1)];
    const s = watchServer(ASHA);
    await openRunning(s, ASHA);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up runs from a watch" }));
    expect(await screen.findByText("Another account on this phone has connected Google Health Connect, so the runs, workouts, steps and weight in it may be theirs.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set up" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Not now" }));
    expect(await screen.findByText("Not set up")).toBeTruthy();
    expect([health.asked, health.allAsks]).toEqual([0, 0]);
    expect(s.sent).toEqual([]);
  });

  it("Ravi alone on his phone: no such line, even with Android's permission still there after his own Disconnect", async () => {
    await connectedFile(RAVI.id, {}, false);
    health.granted = [READ_EXERCISE];
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up runs from a watch" }));
    expect(await screen.findByRole("button", { name: "Set up" })).toBeTruthy();
    expect(screen.queryByText(/^Another account on this phone/)).toBeNull();
  });

  it("Ravi disconnects where Asha connected too: the box says it stops for every account on this phone", async () => {
    await connectedFile(RAVI.id);
    await connectedFile(ASHA.id);
    health.granted = [READ_EXERCISE];
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Manage runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("KWAZO will stop reading Google Health Connect for every account on this phone. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
  });
});

describe("I run with only my watch, and the run is in my KWAZO runs", () => {
  it("Connect on the Running page: one Set up, Android asks once for runs and steps, the run comes in, and it is the last run, from Garmin Connect", async () => {
    health.held = [garminRun("hc-1", 1)];
    const s = watchServer();
    await openRunning(s);
    expect(await screen.findByText("Runs from a watch")).toBeTruthy();
    expect(screen.getByText("Not set up")).toBeTruthy();
    // Kd, 2026-12-03: no watch's brand is named, on the row or in the box.
    expect(screen.queryByText(/Garmin|Samsung|Fitbit/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Set up runs from a watch" }));
    expect(await screen.findByText("Add your runs, workouts, daily steps and weight to KWAZO from Google Health Connect, starting with the last 30 days. Using a watch or a smart scale? First turn on sharing in its app.")).toBeTruthy();
    expect(screen.queryByText(/Garmin|Samsung|Fitbit/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Set up" }));
    expect(await screen.findByText("Connected. 1 run added.")).toBeTruthy();
    expect([health.allAsks, health.asked]).toEqual([1, 0]);
    expect(health.granted).toContain("android.permission.health.READ_STEPS");
    expect(JSON.parse((await phoneRunFiles.read(`${healthAt()}health-connect-${RAVI.id}.json`)) ?? "null")).toEqual({ version: 1, connected: true, weightAsked: true, weightAllowed: true });
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]).toMatchObject({ runId: await appRunId(RAVI.id, "hc-1"), name: "Morning Run", app: { id: GARMIN, name: "Garmin Connect" }, distanceM: 5000, treadmill: false });
    // Sent as Ravi, with its own key: a repeat is the same run.
    const post = s.asked.find((a) => a.path === "/v1/geo/runs/from-app");
    expect(post?.headers).toMatchObject({ "idempotency-key": await appRunId(RAVI.id, "hc-1") });
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    // The page under the box read again: the run is the last run, and says where it came from.
    expect(await screen.findByText(/ · Garmin Connect$/)).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manage runs from a watch" })).toBeTruthy();
    // Health Connect's "Read privacy policy" opens this copy's Privacy Policy.
    expect(health.privacyUrl).toBe("http://127.0.0.1:5174/privacy");
  });

  it("a new run comes in by itself when the person comes back to the app, and Check now looks whenever pressed", async () => {
    await connectedFile(RAVI.id, { last: { at: Date.now() - LOOK_AGAIN_MS - 1000, added: 0 } });
    health.granted = [READ_EXERCISE];
    const s = watchServer();
    await openRunning(s);
    await waitFor(() => {
      expect(s.paths()).toContain("/v1/geo/runs");
    });
    expect(s.sent).toEqual([]);
    // Back from a run with only the watch: Garmin Connect has put it into Health Connect.
    health.held = [garminRun("hc-2", 0.5)];
    await fireEvent.press(screen.getByRole("button", { name: "Manage runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Check now" }));
    expect(await screen.findByText("1 run added.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Check now" }));
    expect(await screen.findByText("No new runs.")).toBeTruthy();
    expect(s.sent).toHaveLength(1);
  });

  it("a run the server will not keep is listed in the box with its reason; the rest come in", async () => {
    health.held = [garminRun("hc-1", 2, { title: "Track session" }), garminRun("hc-2", 1)];
    const s = watchServer(RAVI, { "Track session": "too_fast" });
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set up" }));
    expect(await screen.findByText("Connected. 1 run added.")).toBeTruthy();
    expect(screen.getByText("1 run wasn't added")).toBeTruthy();
    expect(screen.getByText("Track session")).toBeTruthy();
    expect(screen.getByText(APP_RUN_REFUSED.too_fast)).toBeTruthy();
  });
});

describe("what stands in the way, with the button that clears it", () => {
  it("Android's box refused: said in the box, Try again and Health Connect's own page offered; closed, the row still says Connect", async () => {
    health.allows = [];
    health.stepsAllows = [];
    health.weightAllows = [];
    health.held = [garminRun("hc-1", 1)];
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set up" }));
    expect(await screen.findByText("To set up, allow Exercise, Steps or Weight in Google Health Connect.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open Google Health Connect" }));
    expect(health.opened).toEqual(["settings"]);
    // Allowed in Health Connect's page, then Try again: it comes in.
    health.allows = [READ_EXERCISE];
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Connected. 1 run added.")).toBeTruthy();
  });

  it("Exercise left off in Android's box, Steps allowed: the box says runs aren't allowed, and Allow asks for runs alone", async () => {
    health.allows = [];
    health.held = [garminRun("hc-1", 1)];
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set up" }));
    expect(await screen.findByText("KWAZO isn't allowed to read your runs in Google Health Connect.")).toBeTruthy();
    expect(s.sent).toEqual([]);
    health.allows = [READ_EXERCISE];
    await fireEvent.press(screen.getByRole("button", { name: "Allow runs" }));
    expect(await screen.findByText("1 run added.")).toBeTruthy();
    expect([health.allAsks, health.asked]).toEqual([1, 1]);
  });

  // 40f: with Distance off no run without a map can be added. The person puts it right from this box.
  it("Distance left off in Android's box: the runs are listed with why, never as no new runs; Allow Distance asks Android, and they come in", async () => {
    health.allows = [READ_EXERCISE];
    health.held = [garminRun("hc-1", 1), garminRun("hc-2", 2)];
    health.whole = (s) => ({ ...(wholeRun(s) as object), ...(health.granted.includes(READ_DISTANCE) ? {} : { distance: [] }) });
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set up" }));
    expect(await screen.findByText("Connected. No runs added.")).toBeTruthy();
    expect(screen.getByText("2 runs weren't added")).toBeTruthy();
    expect(screen.getAllByText("Allow Distance in Google Health Connect to add this run.")).toHaveLength(2);
    expect(s.sent).toEqual([]);
    // Said no in Android's box: still off, and where to turn it on.
    await fireEvent.press(screen.getByRole("button", { name: "Allow Distance" }));
    expect(await screen.findByText("Distance is still off. Turn it on for KWAZO in Google Health Connect settings.")).toBeTruthy();
    health.allows = [READ_EXERCISE, READ_DISTANCE];
    await fireEvent.press(screen.getByRole("button", { name: "Allow Distance" }));
    expect(await screen.findByText("2 runs added.")).toBeTruthy();
    expect(screen.queryByText("2 runs weren't added")).toBeNull();
    expect(screen.queryByRole("button", { name: "Allow Distance" })).toBeNull();
    expect(screen.queryByText(/still off/)).toBeNull();
  });

  it("a phone that cannot count steps: Set up says runs alone, as before steps", async () => {
    health.stepsStatus = "none";
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up runs from a watch" }));
    expect(await screen.findByText("Add the runs and workouts from your watch and the weight from your smart scale to KWAZO, starting with the last 30 days. First, turn on sharing with Google Health Connect in their apps.")).toBeTruthy();
  });

  it("set up for runs before one Set up: still connected, with no second press", async () => {
    await phoneRunFiles.write(`${healthAt()}watch-runs-${RAVI.id}.json`, JSON.stringify({ version: 1, connected: true, done: [], notBrought: [], last: { at: Date.now(), added: 0 } }));
    health.granted = [READ_EXERCISE];
    const s = watchServer();
    await openRunning(s);
    expect(await screen.findByText("Connected")).toBeTruthy();
    expect([health.allAsks, health.asked]).toEqual([0, 0]);
    await waitFor(async () => {
      expect(JSON.parse((await phoneRunFiles.read(`${healthAt()}health-connect-${RAVI.id}.json`)) ?? "null")).toEqual({ version: 1, connected: true, stepsAsked: false });
    });
  });

  it("refused and closed: the page it lands on still offers Connect, and nothing was sent", async () => {
    health.allows = [];
    health.stepsAllows = [];
    health.weightAllows = [];
    health.held = [garminRun("hc-1", 1)];
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Set up" }));
    expect(await screen.findByText("To set up, allow Exercise, Steps or Weight in Google Health Connect.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByText("Not set up")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set up runs from a watch" })).toBeTruthy();
    expect(s.sent).toEqual([]);
  });

  it("Health Connect to install: Get Health Connect opens Google Play, and coming back offers Connect", async () => {
    health.status = "update";
    const s = watchServer();
    await openRunning(s);
    expect(await screen.findByText("Needs Google Health Connect")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Set up runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Get Google Health Connect" }));
    expect(health.opened).toEqual(["store"]);
    health.status = "available";
    await turn("active");
    expect(await screen.findByRole("button", { name: "Set up" })).toBeTruthy();
  });

  it("taken back in Health Connect: the row says so in red words, and Allow asks again", async () => {
    await connectedFile(RAVI.id);
    health.granted = [];
    health.held = [garminRun("hc-1", 1)];
    const s = watchServer();
    await openRunning(s);
    expect(await screen.findByText("Not allowed in Google Health Connect")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Manage runs from a watch" }));
    expect(await screen.findByText("KWAZO isn't allowed to read your runs in Google Health Connect.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Allow runs" }));
    expect(await screen.findByText("1 run added.")).toBeTruthy();
  });

  it("a phone without Health Connect: the row says so, with no button to press", async () => {
    health.status = "none";
    const s = watchServer();
    await openRunning(s);
    expect(await screen.findByText("Not on this phone")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Set up runs from a watch" })).toBeNull();
  });

  it("an iPhone with no Apple Health code: the row says so, with no button to press", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    health.missing = true;
    const s = watchServer();
    await openRunning(s);
    expect(await screen.findByText("Not on this device")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Set up runs from a watch" })).toBeNull();
  });
});

/** An iPhone's Apple Health (41f-i) holding `workouts` as Apple's own code hands them over, with Apple's box answered or not,
 *  read by the app's own `appleHealthNative`. */
function iPhoneHealth(workouts: Record<string, unknown>[]) {
  const apple = { asked: false, asks: 0, opened: 0, lists: 0 };
  const whole = (w: Record<string, unknown>) => ({ ...w, points: [], events: [], heart: [], distance: [], kcal: [], distanceM: 5000, kcalTotal: 330 });
  health.missing = false;
  health.apple = appleHealthNative({
    status: () => "available",
    ownApp: () => "com.kwazo.feature2",
    asked: () => Promise.resolve(apple.asked),
    ask: () => {
      apple.asks += 1;
      apple.asked = true;
      return Promise.resolve(true);
    },
    workouts: () => {
      apple.lists += 1;
      return Promise.resolve(workouts);
    },
    workout: (id) => Promise.resolve(((w) => (w === undefined ? null : whole(w)))(workouts.find((w) => w["id"] === id))),
    // An iPhone counts its own steps (41f-ii): the Steps box under this box shows them.
    stepDays: () => Promise.resolve([[phoneDay(new Date()), 5210]]),
    weighIns: () => Promise.resolve([]),
    openHealth: () => {
      apple.opened += 1;
      return true;
    },
  });
  return apple;
}

/** An Apple Watch's run of 30 minutes, `daysAgo` days back at 6:30 in the morning, as Apple Health lists it. */
function watchRun(id: string, daysAgo: number): Record<string, unknown> {
  const at = new Date(Date.now() - daysAgo * DAY);
  at.setHours(6, 30, 0, 0);
  return { id, app: "com.apple.health.81AE7B4D-1C5F-4D8E-9A2B-3F6C7D8E9A0B", appName: "Ravi's Apple Watch", device: "Watch7,3", kind: 37, indoor: false, startMs: at.getTime(), endMs: at.getTime() + 30 * 60_000, route: false };
}

// 41f-i: on an iPhone the runs come from Apple Health, said by its name, never Android's; Apple never says what KWAZO may
// read, and an app cannot take Apple's permission back, so the box says where both are done.
describe("on an iPhone, from Apple Health", () => {
  beforeEach(() => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
  });

  it("Set up opens Apple's box once, the watch's run comes in from Apple Watch, and the box says where to check a run that does not", async () => {
    const apple = iPhoneHealth([watchRun("A1", 1)]);
    const s = watchServer();
    await openRunning(s);
    expect(await screen.findByText("Not set up")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Set up runs from a watch" }));
    // 41f-ii: an iPhone reads steps and weight too, in the one Set up.
    expect(await screen.findByText("Add your runs, workouts, daily steps and weight to KWAZO from Apple Health, starting with the last 30 days. Using a watch or a smart scale? First turn on sharing in its app.")).toBeTruthy();
    // Kd, 2026-12-03: no watch's brand in the box, an iPhone's included.
    expect(screen.queryByText(/Apple Watch|Garmin|Samsung|Fitbit/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Set up" }));
    expect(await screen.findByText("Connected. 1 run added.")).toBeTruthy();
    expect(apple.asks).toBe(1);
    expect(s.sent.map((r) => r.app)).toEqual([{ id: "com.apple.health", name: "Apple Watch" }]);
    expect(screen.getByText("Missing a run? Check that KWAZO is allowed to read Workouts in Apple Health.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open Apple Health" }));
    expect(apple.opened).toBe(1);
    expect(screen.queryAllByText(/Health Connect|Google Play/)).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByText(/ · Apple Watch$/)).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
  });

  it("Disconnect stops it for this person and says Apple Health still allows KWAZO until it is turned off there, with the button", async () => {
    const apple = iPhoneHealth([watchRun("A1", 1)]);
    apple.asked = true;
    await connectedFile(RAVI.id, { last: { at: Date.now(), added: 0 } });
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Manage runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("KWAZO will stop reading your runs, workouts, steps and weight from Apple Health. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
    expect(screen.getByText("KWAZO stays allowed in Apple Health until you turn it off there.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open Apple Health" }));
    expect(apple.opened).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    // Apple still allows it, and nothing more is read for him: his own Set up is off.
    const lists = apple.lists;
    await turn("background");
    await turn("active");
    expect(await screen.findByText("Not set up")).toBeTruthy();
    expect(apple.lists).toBe(lists);
    expect(JSON.parse((await phoneRunFiles.read(`${healthAt()}health-connect-${RAVI.id}.json`)) ?? "null")).toEqual({ version: 1, connected: false });
  });
});

// 40f, L10: an iPhone keeps KWAZO's permission, so a Disconnect the phone could not keep would be undone at the next open.
describe("Disconnect on an iPhone with no room left", () => {
  it("says it couldn't, and what to do; with room again, the same button disconnects", async () => {
    Object.defineProperty(Platform, "OS", { value: "ios", configurable: true });
    const apple = iPhoneHealth([watchRun("A1", 1)]);
    apple.asked = true;
    await connectedFile(RAVI.id, { last: { at: Date.now(), added: 0 } });
    await openRunning(watchServer());
    await fireEvent.press(await screen.findByRole("button", { name: "Manage runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect" }));
    const { File } = jest.requireMock<{ File: { prototype: { create: () => void; delete: () => void } } }>("expo-file-system");
    const full = [jest.spyOn(File.prototype, "create"), jest.spyOn(File.prototype, "delete")];
    for (const one of full) one.mockImplementation(() => { throw new Error("no space left on device"); });
    await fireEvent.press(screen.getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Couldn't disconnect. Check that your phone has free space, then try again.")).toBeTruthy();
    expect(screen.queryByText(/^Disconnected\./)).toBeNull();
    for (const one of full) one.mockRestore();
    await fireEvent.press(screen.getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
  });
});

describe("Disconnect", () => {
  it("asks first, saying it stops runs and steps and what stays; Keep connected leaves it; Disconnect takes back Android's permission", async () => {
    await connectedFile(RAVI.id, { last: { at: Date.now(), added: 0 } });
    health.granted = [READ_EXERCISE];
    const s = watchServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Manage runs from a watch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("KWAZO will stop reading your runs, workouts, steps and weight from Google Health Connect. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep connected" }));
    expect(await screen.findByRole("button", { name: "Check now" })).toBeTruthy();
    expect(health.disconnects).toBe(0);
    await fireEvent.press(screen.getByRole("button", { name: "Disconnect" }));
    const box = await screen.findByText("KWAZO will stop reading your runs, workouts, steps and weight from Google Health Connect. Runs, workouts, steps and weight already saved stay in your account.");
    expect(box).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
    expect(health.disconnects).toBe(1);
    expect(JSON.parse((await phoneRunFiles.read(`${healthAt()}health-connect-${RAVI.id}.json`)) ?? "null")).toEqual({ version: 1, connected: false });
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("Not set up")).toBeTruthy();
    expect(screen.queryByText("Connected")).toBeNull();
  });
});
