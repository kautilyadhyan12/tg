import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { appRunRouteRequestSchema, encodePolyline, routeShape, type AppRunRouteRequest, type RunDetail } from "@app/shared";
import { App } from "../../src/App";
import { phoneRunFiles } from "../../src/screens/running/recorder";
import { dayKey } from "../../src/screens/running/RunCalendar";
import { LOOK_AGAIN_MS, appRunId } from "../../src/watch/watchSync";
import { RAVI, fakeServer, kept, lost, memoryStore, tokens, type Reply } from "../kit";

// A watch run's map, asked for on its page (ROADMAP Stage 5 item 40a-ii), through the whole app.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: somebody's route (the streets around their home) drawn on another
// person's run, or on a different run of their own. A run's page asks only for the run its own person brought in.
// Then the task in the person's own words: "My watch run came in with no map; I allow routes in Google Health Connect,
// come back, and the map is on my run's page", and every way they can leave on the way.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000", webUrl: "http://127.0.0.1:5174" };
const SAMSUNG = "com.sec.android.app.shealth";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
const ASKS = "Google Health Connect needs your permission to share this run's route.";
const ADDED = "Map added. Its distance and pace now come from the route.";
const READY = "Routes are allowed in Google Health Connect.";
const NO_ROUTE = "No route came back from Google Health Connect.";
/** The Route box's main button: a box from the bottom with what to tap in Health Connect's own page. */
const ALLOW = "Allow routes in Google Health Connect";
/** That box's button: Health Connect's own page, where every route is allowed. */
const OPEN = "Open Google Health Connect";
/** Its second choice: Android's box for this one run. */
const ONE_RUN = "Ask Google Health Connect for this run's route only";
const STEPS = ["In Google Health Connect, tap:", "1. KWAZO, in your apps", "2. Additional access", "3. Access exercise routes", "4. Always allow", "Then come back to this run, and its map is added."];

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
type Place = [number, number, number, number | null];
interface Health {
  missing: boolean;
  granted: string[];
  held: Held[];
  routes: Record<string, Place[]>;
  routeAllowed: boolean;
  routeHold: boolean;
  routeAsks: string[];
  /** Each of Health Connect's own pages opened ("settings"). */
  opened: string[];
  reset: () => void;
}
const health = jest.requireMock<{ health: Health }>("../../src/watch/healthNative").health;

/** Yesterday's 30 minutes from Samsung Health at 18:10, whose route Android asks about run by run. */
function watchSession(id: string): Held {
  const at = new Date(Date.now() - 86_400_000);
  at.setHours(18, 10, 0, 0);
  return { id, app: SAMSUNG, appName: "Samsung Health", type: 56, title: null, startMs: at.getTime(), endMs: at.getTime() + 30 * 60_000, route: "consent" };
}
/** Its route: 600 places three seconds apart, going north from Guwahati, `lat` where it starts. */
const routeOf = (s: Held, lat = 26.1445): Place[] => Array.from({ length: 600 }, (_, i): Place => [s.startMs + i * 3000, lat + i * 0.000075, 91.7362, 5]);

/** The run as the server keeps it once brought in: its app's 5 km, no map. */
function savedRun(id: string, s: Held): RunDetail {
  const at = new Date(s.startMs);
  return {
    id, startedAt: at.toISOString(), durationS: 1800, distanceM: 5000, routeName: null, kcalPoint: 320, source: "health_connect", name: "Evening Run",
    day: dayKey(at), elapsedS: 1800, climbM: null, shape: null, indoor: false, fromApp: "Samsung Health", polyline: null, distanceFrom: "app", steps: null,
    trackStarts: [0], splitsKm: [], splitsMi: [], effort: null, note: null, leftOutM: 0, leftOutS: 0, bests: { k1: null, mile: null, k5: null, k10: null },
    records: [], paceLine: [], paceLocked: false, hillLine: [], heartAvg: null, heartMax: null, heartLine: [], heartZones: null,
  };
}

/** The server: the person's one run, its page, and its route taken as the real one takes it (`online` false: no answer). */
function mapServer(run: RunDetail) {
  const held = { run, online: true };
  const sent: AppRunRouteRequest[] = [];
  const summary = () => {
    const r = held.run;
    return { id: r.id, startedAt: r.startedAt, durationS: r.durationS, distanceM: r.distanceM, routeName: null, kcalPoint: r.kcalPoint, source: r.source, name: r.name, day: r.day, elapsedS: r.elapsedS, climbM: null, shape: r.shape, indoor: false, fromApp: r.fromApp };
  };
  const server = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/geo/runs/records": () => ({ status: 503, body: { error: "unavailable" } }),
    // No workouts and no meals: the Dashboard's Recent Activity shows the run alone.
    "/v1/workouts": () => ({ status: 200, body: { items: [], nextCursor: null, limitedToDays: 90, hasAnyWorkouts: false } }),
    "/v1/nutrition/meals": () => ({ status: 200, body: { items: [], nextCursor: null } }),
    "/v1/geo/runs": () => ({ status: 200, body: { items: [summary()], nextCursor: null, months: [], total: { runs: 1, distanceM: held.run.distanceM } } }),
    [`/v1/geo/runs/${run.id}`]: () => ({ status: 200, body: { run: held.run } }),
    [`/v1/geo/runs/${run.id}/route`]: (body): Reply => {
      if (!held.online) return lost();
      const map = appRunRouteRequestSchema.parse(body);
      sent.push(map);
      const track = map.points.map(([, lat, lng]): [number, number] => [lat, lng]);
      held.run = { ...held.run, polyline: encodePolyline(track), shape: routeShape(track, [0]), distanceM: 4954, distanceFrom: "gps", splitsKm: [{ m: 1000, s: 363 }] };
      return { status: 200, body: { status: "added", run: held.run } };
    },
  });
  return { ...server, held, sent };
}

let wasOS: typeof Platform.OS;
let handlers: ((state: AppStateStatus) => void)[] = [];
/** The person leaves the app (for Health Connect's own page) and comes back. */
const comeBack = async () => {
  await act(async () => {
    for (const handler of handlers) handler("background");
    for (const handler of handlers) handler("active");
    await new Promise((resolve) => setTimeout(resolve, 20));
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
  for (const name of [`watch-runs-${RAVI.id}.json`, `watch-runs-${RAVI.id}.unread.json`]) phoneRunFiles.remove(name);
  await Promise.resolve();
});

afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
});

/** Ravi connected on this phone, the session already brought in, the last look just now. */
async function connected(s: Held) {
  health.granted = [READ_EXERCISE];
  await phoneRunFiles.write(`watch-runs-${RAVI.id}.json`, JSON.stringify({ version: 1, connected: true, done: [[s.id, s.startMs]], notBrought: [], last: { at: Date.now(), added: 0 } }));
}

/** The Running page, then the run's own page from its last run. */
async function openRun(server: ReturnType<typeof mapServer>) {
  await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={server.ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  await fireEvent.press(await screen.findByRole("button", { name: /^Evening Run, / }));
  expect(await screen.findByText("From Samsung Health")).toBeTruthy();
}

describe("the worst thing: somebody's route on another person's run, or on another run of theirs", () => {
  it("this phone's Health Connect holds another run at the same minute, not this person's: no Show map, and nothing is asked or sent, even where every route may be read", async () => {
    for (const route of ["consent", "data"] as const) {
      health.reset();
      health.missing = false;
      const theirs = { ...watchSession("hc-someone-else"), route };
      health.held = [theirs];
      health.routes[theirs.id] = routeOf(theirs, 12.97);
      await connected(theirs);
      // Ravi's run came from a session this phone does not hold (another phone's Health Connect).
      const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-on-his-other-phone"), theirs));
      await openRun(s);
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(screen.queryByText(ASKS)).toBeNull();
      expect(screen.queryByText(READY)).toBeNull();
      expect(screen.queryByRole("button", { name: ONE_RUN })).toBeNull();
      expect(screen.queryByRole("button", { name: ALLOW })).toBeNull();
      expect(screen.queryByRole("button", { name: "Show this run's map" })).toBeNull();
      expect(health.routeAsks).toEqual([]);
      expect(s.sent).toEqual([]);
      await screen.unmount();
    }
  });
});

describe("my watch run came in with no map; I allow routes in Google Health Connect, and the map is on my run's page", () => {
  it("Ask for this run only opens Android's box for this run; allowed, the map is drawn and the page says what changed", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await openRun(s);
    expect(await screen.findByText("Route")).toBeTruthy();
    expect(screen.getByText(ASKS)).toBeTruthy();
    expect(screen.queryByTestId("run-map")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: ONE_RUN }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    expect(screen.getByText(ADDED)).toBeTruthy();
    expect(screen.queryByText(ASKS)).toBeNull();
    expect(health.routeAsks).toEqual(["hc-1"]);
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]).toMatchObject({ runId: s.held.run.id, startedAt: new Date(session.startMs).toISOString(), elapsedMs: 30 * 60_000, app: { id: SAMSUNG, name: "Samsung Health" } });
    // The big distance is the route's now, on the run's page.
    expect(within(screen.getAllByTestId("cover-body").at(-1) ?? screen.getByTestId("cover-body")).getByText(/^4\.95/)).toBeTruthy();
  });

  it("no route comes back from the one-run box: pressed again and allowed, the map comes", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    health.routeAllowed = false;
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await openRun(s);
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    expect(await screen.findByText(NO_ROUTE)).toBeTruthy();
    expect(screen.getByRole("button", { name: ONE_RUN })).toBeTruthy();
    expect(s.sent).toEqual([]);
    // Allowed the second time: the map comes.
    health.routeAllowed = true;
    await fireEvent.press(screen.getByRole("button", { name: ONE_RUN }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
  });

  it("the box leads with Health Connect's own page; its button shows what to tap there on the way; back with routes allowed, this run's map is added with no second press", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await openRun(s);
    expect(await screen.findByText(ASKS)).toBeTruthy();
    // The taps are not in the Route box: they come up with its button, before Health Connect opens.
    expect(screen.queryByTestId("watch-run-map-steps")).toBeNull();
    const pageCloses = screen.getAllByRole("button", { name: "Close" });
    await fireEvent.press(screen.getByRole("button", { name: ALLOW }));
    const steps = within(await screen.findByTestId("watch-run-map-steps"));
    for (const step of STEPS) expect(steps.getByText(step)).toBeTruthy();
    expect(health.opened).toEqual([]);
    // Closed without going on: nothing is opened or kept, and the Route box still says what is left, with its button.
    // The box's own ✕, never the run page's under it.
    const boxClose = screen.getAllByRole("button", { name: "Close" }).find((one) => !pageCloses.includes(one));
    expect(boxClose).toBeDefined();
    if (boxClose !== undefined) await fireEvent.press(boxClose);
    await waitFor(() => {
      expect(screen.queryByTestId("watch-run-map-steps")).toBeNull();
    });
    expect(health.opened).toEqual([]);
    const kept = JSON.parse((await phoneRunFiles.read(`watch-runs-${RAVI.id}.json`)) ?? "{}") as Record<string, unknown>;
    expect(kept["allowing"] ?? null).toBeNull();
    expect(screen.getByText(ASKS)).toBeTruthy();
    // Not now, for somebody who wants only the watch's numbers: the same, nothing opened or kept.
    await fireEvent.press(screen.getByRole("button", { name: ALLOW }));
    await fireEvent.press(await screen.findByRole("button", { name: "Not now" }));
    await waitFor(() => {
      expect(screen.queryByTestId("watch-run-map-steps")).toBeNull();
    });
    expect(health.opened).toEqual([]);
    const keptAgain = JSON.parse((await phoneRunFiles.read(`watch-runs-${RAVI.id}.json`)) ?? "{}") as Record<string, unknown>;
    expect(keptAgain["allowing"] ?? null).toBeNull();
    expect(screen.getByRole("button", { name: ALLOW })).toBeTruthy();
    expect(s.sent).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: ALLOW }));
    await fireEvent.press(await screen.findByRole("button", { name: OPEN }));
    await waitFor(() => {
      expect(health.opened).toEqual(["settings"]);
    });
    expect(screen.queryByTestId("watch-run-map-steps")).toBeNull();
    // Back without changing anything: what is left to do is still said, with its button.
    await comeBack();
    expect(screen.getByText(ASKS)).toBeTruthy();
    expect(screen.getByRole("button", { name: ALLOW })).toBeTruthy();
    expect(s.sent).toEqual([]);
    // Back again after choosing Always allow there: Health Connect hands KWAZO the route, and the map comes by itself.
    await fireEvent.press(screen.getByRole("button", { name: ALLOW }));
    await fireEvent.press(await screen.findByRole("button", { name: OPEN }));
    health.held = [{ ...session, route: "data" }];
    await comeBack();
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    expect(screen.getByText(ADDED)).toBeTruthy();
    expect(screen.queryByText(ASKS)).toBeNull();
    expect(screen.queryByTestId("watch-run-map-steps")).toBeNull();
    // Android's box for one run was never opened, and the route went once.
    expect(health.routeAsks).toEqual([]);
    expect(s.sent).toHaveLength(1);
    expect(s.sent[0]).toMatchObject({ runId: s.held.run.id, startedAt: new Date(session.startMs).toISOString(), elapsedMs: 30 * 60_000 });
  });

  it("Android closes KWAZO while Health Connect's page is open (Kd's phone does): opened again on that run, its map is added by itself", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await openRun(s);
    await fireEvent.press(await screen.findByRole("button", { name: ALLOW }));
    await fireEvent.press(await screen.findByRole("button", { name: OPEN }));
    await waitFor(() => {
      expect(health.opened).toEqual(["settings"]);
    });
    await screen.unmount();
    // Always allow chosen there; KWAZO opened again, and the run's page with it.
    health.held = [{ ...session, route: "data" }];
    await openRun(s);
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    expect(screen.getByText(ADDED)).toBeTruthy();
    expect(health.routeAsks).toEqual([]);
    expect(s.sent).toHaveLength(1);
  });

  it("no route comes back from the one-run box (Don't allow, or a dark screen and Back): said in the box, Health Connect's page and the one-run box are both still offered, nothing is sent", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    health.routeAllowed = false;
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await openRun(s);
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    expect(await screen.findByText(NO_ROUTE)).toBeTruthy();
    expect(screen.getByRole("button", { name: ALLOW })).toBeTruthy();
    expect(screen.getByRole("button", { name: ONE_RUN })).toBeTruthy();
    expect(s.sent).toEqual([]);
  });

  it("Android closes KWAZO while Health Connect's one-run screen is open: opened again, the run's box says no route came back and offers Health Connect's page", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    health.routeHold = true;
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await openRun(s);
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    await waitFor(() => {
      expect(health.routeAsks).toEqual(["hc-1"]);
    });
    await screen.unmount();
    // KWAZO opened again, and the run's page with it.
    health.routeHold = false;
    await openRun(s);
    expect(await screen.findByText(NO_ROUTE)).toBeTruthy();
    expect(screen.queryByText(ASKS)).toBeNull();
    expect(screen.getByRole("button", { name: ALLOW })).toBeTruthy();
    // The one-run box again, allowed this time: the map comes.
    await fireEvent.press(screen.getByRole("button", { name: ONE_RUN }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    expect(s.sent).toHaveLength(1);
  });

  it("routes already allowed in Health Connect: the box says so and nothing is read or sent until Show map is pressed on this run's page; then the map comes with no question", async () => {
    const session = { ...watchSession("hc-1"), route: "data" as const };
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await openRun(s);
    expect(await screen.findByText(READY)).toBeTruthy();
    expect(screen.queryByText(ASKS)).toBeNull();
    expect(screen.queryByRole("button", { name: ALLOW })).toBeNull();
    // Opened, and left there, and come back to: no route goes without its own press.
    await comeBack();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(s.sent).toEqual([]);
    expect(screen.queryByTestId("run-map")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Show this run's map" }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    expect(health.routeAsks).toEqual([]);
    expect(s.sent).toHaveLength(1);
  });

  it("a map changes the run's distance: closed, the Running page's row says the route's distance, not the watch's", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await openRun(s);
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    await fireEvent.press(screen.getAllByRole("button", { name: "Close" }).at(-1) ?? screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("button", { name: /^Evening Run, .*4\.95 kilometres/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Evening Run, .*5\.00 kilometres/ })).toBeNull();
  });

  it("a map changes the run's distance: opened from Your runs and closed, its row says the route's distance, not the watch's", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
    await fireEvent.press(await screen.findByRole("button", { name: "See all your runs" }));
    expect(await screen.findByRole("button", { name: "Pick a day" }, { timeout: 4000 })).toBeTruthy();
    // Your runs' own row, on the page on top (the Running page's row is under it).
    const yourRuns = () => within(screen.getAllByTestId("cover-body").at(-1) ?? screen.getByTestId("cover-body"));
    const row = () => yourRuns().getByRole("button", { name: /^Evening Run, / });
    await waitFor(() => {
      expect(String(row().props.accessibilityLabel)).toMatch(/5\.00 kilometres/);
    });
    const closes = screen.getAllByRole("button", { name: "Close" });
    await fireEvent.press(row());
    expect(await screen.findByText("From Samsung Health")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    // The run page's own ✕, never Your runs' under it.
    const runClose = screen.getAllByRole("button", { name: "Close" }).find((one) => !closes.includes(one));
    expect(runClose).toBeDefined();
    if (runClose !== undefined) await fireEvent.press(runClose);
    expect(screen.queryByTestId("run-map")).toBeNull();
    await waitFor(() => {
      expect(String(row().props.accessibilityLabel)).toMatch(/4\.95 kilometres/);
    });
  });

  it("a map changes the run's distance: opened from the Dashboard's Recent Activity and closed, the row says the route's distance, not the watch's", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
    // The Dashboard stays under the run's page the whole time: only the map's own news can make it read again.
    const recent = () => within(screen.getByTestId("recent-activity"));
    await waitFor(() => {
      expect(recent().getByText("5.0 km")).toBeTruthy();
    });
    await fireEvent.press(recent().getByText("Evening Run"));
    expect(await screen.findByText("From Samsung Health")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    await fireEvent.press(screen.getAllByRole("button", { name: "Close" }).at(-1) ?? screen.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(recent().getByText("4.9 km")).toBeTruthy();
    });
    expect(recent().queryByText("5.0 km")).toBeNull();
  });

  it("a map changes the run's distance: the Dashboard's Running box reads the run plan again", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
    await fireEvent.press(await screen.findByRole("radio", { name: "Running" }));
    const planReads = () => s.asked.filter((one) => one.path === "/v1/geo/run-plan").length;
    await waitFor(() => {
      expect(planReads()).toBeGreaterThan(0);
    });
    const recent = () => within(screen.getByTestId("recent-activity"));
    await waitFor(() => {
      expect(recent().getByText("5.0 km")).toBeTruthy();
    });
    const before = planReads();
    await fireEvent.press(recent().getByText("Evening Run"));
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    await waitFor(() => {
      expect(planReads()).toBeGreaterThan(before);
    });
  });

  it("no connection: said; left and opened again, the page says the map is still to come, and Try again adds it; what was typed stays", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    s.held.online = false;
    await openRun(s);
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    expect(await screen.findByText("No connection. The map is added when you're back online.")).toBeTruthy();
    // The person leaves the run's page, and opens it again: what is left to do is still said, with its button.
    await fireEvent.press(screen.getAllByRole("button", { name: "Close" }).at(-1) ?? screen.getByRole("button", { name: "Close" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Evening Run, / }));
    expect(await screen.findByText("Map not added yet.")).toBeTruthy();
    // They write a note meanwhile.
    await fireEvent.changeText(screen.getByPlaceholderText(/note/i), "Felt strong");
    s.held.online = true;
    await fireEvent.press(screen.getByRole("button", { name: "Add this run's map again" }));
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    expect(screen.getByText(ADDED)).toBeTruthy();
    expect(screen.getByDisplayValue("Felt strong")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeTruthy();
    // Android was asked once.
    expect(health.routeAsks).toEqual(["hc-1"]);
  });

  it("no connection, and the app is closed: opened again later, online, the map goes by itself and is on the run's page", async () => {
    const session = watchSession("hc-1");
    health.held = [session];
    health.routes[session.id] = routeOf(session);
    await connected(session);
    const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
    s.held.online = false;
    await openRun(s);
    await fireEvent.press(await screen.findByRole("button", { name: ONE_RUN }));
    expect(await screen.findByText("No connection. The map is added when you're back online.")).toBeTruthy();
    // The app is closed; it is opened again later (its last look long ago), online.
    await screen.unmount();
    const file = JSON.parse((await phoneRunFiles.read(`watch-runs-${RAVI.id}.json`)) ?? "{}") as Record<string, unknown>;
    expect(file["maps"]).toEqual([expect.objectContaining({ runId: s.held.run.id })]);
    await phoneRunFiles.write(`watch-runs-${RAVI.id}.json`, JSON.stringify({ ...file, last: { at: Date.now() - LOOK_AGAIN_MS - 1000, added: 0 } }));
    s.held.online = true;
    await openRun(s);
    await waitFor(() => {
      expect(s.sent).toHaveLength(1);
    });
    expect(await screen.findByTestId("run-map")).toBeTruthy();
    expect(health.routeAsks).toEqual(["hc-1"]);
  });

  it("a run whose app shared no route, or a treadmill run: no Show map", async () => {
    for (const more of [{ route: "none" as const }, { type: 57 }]) {
      health.reset();
      health.missing = false;
      const session = { ...watchSession("hc-1"), ...more };
      health.held = [session];
      await connected(session);
      const s = mapServer(savedRun(await appRunId(RAVI.id, "hc-1"), session));
      const view = await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
      await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
      await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
      await fireEvent.press(await screen.findByRole("button", { name: /^Evening Run, / }));
      expect(await screen.findByText("From Samsung Health")).toBeTruthy();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(screen.queryByText(ASKS)).toBeNull();
      expect(screen.queryByRole("button", { name: ALLOW })).toBeNull();
      await view.unmount();
    }
  });
});
