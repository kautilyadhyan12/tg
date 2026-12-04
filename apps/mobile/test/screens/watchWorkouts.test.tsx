import { act, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { saveAppRunRequestSchema, saveAppWorkoutRequestSchema, type AppWorkout, type RunSummary } from "@app/shared";
import { App } from "../../src/App";
import { phoneRunFiles } from "../../src/screens/running/recorder";
import { LOOK_AGAIN_MS } from "../../src/watch/watchSync";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens, type Reply } from "../kit";

// Gym workouts from a watch through Google Health Connect (ROADMAP Stage 5 item 40d), on Today.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: one workout shown twice. The server hides a watch's copy once a
// workout recorded in KWAZO, or a run, over the same time reaches it; Today must read the watch's list again then, as it
// reads its workouts and runs again (round one, H2), or Recent Activity shows the workout twice beside a Total Sessions
// that counts it once.

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000", webUrl: "http://127.0.0.1:5174" };
const GARMIN = "com.garmin.android.apps.connectmobile";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";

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
const health = jest.requireMock<{ health: { missing: boolean; granted: string[]; held: Held[]; reset: () => void } }>("../../src/watch/healthNative").health;

let handlers: ((state: AppStateStatus) => void)[] = [];
let wasOS: typeof Platform.OS;
/** The phone's clock, moved on by a test: the syncs read it through `Date.now`. */
let ahead = 0;
const realNow = Date.now.bind(Date);

beforeEach(async () => {
  wasOS = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  handlers = [];
  ahead = 0;
  jest.spyOn(Date, "now").mockImplementation(() => realNow() + ahead);
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    handlers.push(handler);
    return { remove: () => undefined };
  });
  health.reset();
  health.missing = false;
  for (const kind of ["watch-runs", "watch-workouts", "steps", "health-connect", "weight"]) for (const name of [`${kind}-${RAVI.id}.json`, `${kind}-${RAVI.id}.unread.json`]) phoneRunFiles.remove(name);
  await Promise.resolve();
});

afterEach(() => {
  jest.restoreAllMocks();
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
});

const turn = async (state: AppStateStatus) => {
  await act(async () => {
    for (const handler of handlers) handler(state);
    await Promise.resolve();
  });
};

/** A session in Health Connect from Garmin Connect, yesterday at 7:30, `minutes` long. */
function session(id: string, type: number, minutes: number): Held {
  const at = new Date(realNow() - 86_400_000);
  at.setHours(7, 30, 0, 0);
  return { id, app: GARMIN, appName: "Garmin Connect", type, title: null, startMs: at.getTime(), endMs: at.getTime() + minutes * 60_000, route: "none" };
}

/** The server as the real one keeps them: a watch's gym workout listed until a run over the same time arrives, which
 *  takes its place (`shown`). */
function server() {
  const workouts: AppWorkout[] = [];
  const runs: RunSummary[] = [];
  const s = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me": () => ({ status: 200, body: profile(true, RAVI) }),
    "/v1/geo/runs": () => ({ status: 200, body: { items: runs, nextCursor: null, months: [], total: { runs: runs.length, distanceM: 0 } } }),
    // Recent Activity shows once all its lists are read.
    "/v1/workouts": () => ({ status: 200, body: { items: [], nextCursor: null, limitedToDays: 90, hasAnyWorkouts: false } }),
    "/v1/nutrition/meals": () => ({ status: 200, body: { items: [], nextCursor: null } }),
    "/v1/training/app-workouts": (body): Reply => {
      if (body === undefined) return { status: 200, body: { items: runs.length > 0 ? [] : workouts } };
      const w = saveAppWorkoutRequestSchema.parse(body);
      const kept: AppWorkout = {
        id: w.workoutId, kind: w.kind, kindName: "Strength training", name: w.name, startedAt: w.startedAt,
        endedAt: new Date(Date.parse(w.startedAt) + w.elapsedMs).toISOString(), movingS: w.elapsedMs / 1000, kcal: null, heartAvg: null, heartMax: null, fromApp: w.app.name,
      };
      workouts.push(kept);
      return { status: 201, body: { status: "added", workout: kept } };
    },
    "/v1/geo/runs/from-app": (body): Reply => {
      const run = saveAppRunRequestSchema.parse(body);
      const movingS = Math.round(run.elapsedMs / 1000);
      runs.unshift({
        id: run.runId, startedAt: run.startedAt, durationS: movingS, distanceM: run.distanceM ?? 0, routeName: null, kcalPoint: run.kcal, source: "health_connect",
        name: run.name, day: run.startedAt.slice(0, 10), elapsedS: movingS, climbM: null, shape: null, indoor: false, fromApp: run.app.name,
      });
      return { status: 201, body: { status: "created", run: { id: run.runId } } };
    },
  });
  return { ...s, workouts, runs };
}

describe("the worst thing: one workout shown twice on Today", () => {
  it("the watch's copy leaves Recent Activity once a run over the same time reaches the server", async () => {
    await phoneRunFiles.write(`health-connect-${RAVI.id}.json`, JSON.stringify({ version: 1, connected: true }));
    await phoneRunFiles.write(`watch-runs-${RAVI.id}.json`, JSON.stringify({ version: 1, done: [], notBrought: [], last: null }));
    health.granted = [READ_EXERCISE];
    // The watch's app saved the hour as a plain Workout; Strava, a run.
    health.held = [session("hc-gym", 0, 45)];
    const s = server();
    await render(<App extra={extra} store={memoryStore(kept(1, RAVI))} ask={s.ask} />);
    const recent = within(await screen.findByTestId("recent-activity"));
    expect(await recent.findByText("Workout")).toBeTruthy();
    expect(s.workouts).toHaveLength(1);

    // The run arrives in Health Connect; the app comes back to the front after a while and brings it in.
    health.held = [...health.held, { ...session("hc-run", 56, 45), app: "com.strava", appName: "Strava", title: "Morning Run" }];
    ahead = LOOK_AGAIN_MS + 1000;
    await turn("active");
    await waitFor(() => {
      expect(s.runs).toHaveLength(1);
    });
    expect(await recent.findByText("Morning Run")).toBeTruthy();
    await waitFor(() => {
      expect(recent.queryByText("Workout")).toBeNull();
    });
  });
});
