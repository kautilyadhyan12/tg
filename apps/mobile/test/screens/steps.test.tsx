import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { stepDaysRequestSchema, type StepDaysRequest } from "@app/shared";
import { App } from "../../src/App";
import { phoneRunFiles } from "../../src/screens/running/recorder";
import { appleHealthNative, type AppleKind } from "../../src/watch/appleHealthNative";
import { stepDayWords } from "../../src/watch/StepsBox";
import { READ_AGAIN_MS, phoneDay } from "../../src/watch/stepsSync";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens, type Reply, type Route } from "../kit";

// Steps through Health Connect (ROADMAP Stage 5 item 40b), on the phone's Running page (Kd, 2026-12-04).
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: another person's steps shown as yours on a phone two people share.
// Android lets the APP read Health Connect, and the phone's steps are whoever carried it: somebody who signs in after
// another must see none of them until they set it up themselves. That comes first.
// Then the task in the person's own words: "I set up steps, and see today's steps and my week on the Running page."

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000", webUrl: "http://127.0.0.1:5174" };
const ASHA = { ...RAVI, id: "2c9e7d41-5a3b-4f6e-8d2c-1b0a9f8e7d6c", email: "asha@example.com", displayName: "Asha" };
const READ_STEPS = "android.permission.health.READ_STEPS";
const READ_EXERCISE = "android.permission.health.READ_EXERCISE";
const HC = "Google Health Connect";

interface Health {
  missing: boolean;
  granted: string[];
  disconnects: number;
  opened: string[];
  stepsStatus: string;
  stepsAllows: string[];
  weightAllows: string[];
  stepDays: [string, number][];
  stepsFail: boolean;
  stepAsks: number;
  allows: string[];
  allAsks: number;
  pending: boolean;
  apple: unknown;
  reset: () => void;
}
const health = jest.requireMock<{ health: Health }>("../../src/watch/healthNative").health;
/** Where the phone keeps the health files: an iPhone in a folder of their own (`watch/healthFiles.ts`). */
const healthAt = () => (Platform.OS === "ios" ? "health/" : "");

/** The phone's day `back` days ago. */
const dayAgo = (back: number): string => {
  const now = new Date();
  return phoneDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12));
};
const TODAY = dayAgo(0);
/** A week of steps as Health Connect totals it, today 6,240 (a number no other part of the app shows). */
const WEEK: [string, number][] = [[dayAgo(6), 7812], [dayAgo(5), 10420], [dayAgo(4), 4105], [dayAgo(3), 8930], [dayAgo(2), 6577], [dayAgo(1), 9214], [TODAY, 6240]];

let wasOS: typeof Platform.OS;
let handlers: ((state: AppStateStatus) => void)[] = [];
const turn = async (state: AppStateStatus) => {
  await act(async () => {
    for (const handler of handlers) handler(state);
    await Promise.resolve();
  });
};

beforeEach(() => {
  wasOS = Platform.OS;
  Object.defineProperty(Platform, "OS", { value: "android", configurable: true });
  handlers = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    handlers.push(handler);
    return { remove: () => undefined };
  });
  health.reset();
  health.missing = false;
  for (const who of [RAVI.id, ASHA.id]) for (const name of [`steps-${who}.json`, `steps-${who}.unread.json`, `watch-runs-${who}.json`, `health-connect-${who}.json`, `health-connect-${who}.unread.json`, `weight-${who}.json`, `weight-${who}.unread.json`]) phoneRunFiles.remove(name);
});

afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
});

const ok = (body: unknown) => (): Reply => ({ status: 200, body });
/** The Dashboard's and the Running page's own reads, for somebody who has done nothing yet; and the steps sent, each read
 *  through the server's shape. */
function stepsServer(user = RAVI, keep = true) {
  const sent: StepDaysRequest[] = [];
  const routes: Record<string, Route> = {
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/users/me": ok(profile(true, user)),
    "/v1/progress/overview": ok({ totalWorkouts: 0, totalKcal: 0, totalDurationMs: 0, avgFormScore: null, currentStreak: 0, longestStreak: 0, consistencyPct: 0, totalRuns: 0, runDurationMs: 0, runKcal: 0, limitedToDays: 90 }),
    "/v1/gamification/me": ok({ streak: { current: 0, longest: 0, freezesAvailable: 0, thisWeek: false, freezeLastWeek: false }, week: { weekStart: "2026-12-28", trainingDays: 0, days: [], plannedDays: null, perfect: false }, xp: { total: 0, level: 1, xpInLevel: 0, xpForNext: 100, progressPct: 0, nextLevelAt: 100 }, achievements: [], safeMode: false }),
    "/v1/progress/trend": ok({ points: [], runDays: [], limitedToDays: 90 }),
    "/v1/workouts": ok({ items: [], nextCursor: null, limitedToDays: 90, hasAnyWorkouts: false }),
    "/v1/geo/runs": ok({ items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } }),
    "/v1/geo/runs/records": (): Reply => ({ status: 503, body: { error: "unavailable" } }),
    "/v1/nutrition/meals": ok({ items: [], nextCursor: null }),
    "/v1/goals": ok({ goals: [], max: 30 }),
    "/v1/gamification/challenges": ok({
      weekStart: "2026-11-30",
      weekEnd: "2026-12-06",
      challenges: [{ code: "train_days_3", measure: "training_days", difficulty: "easy", target: 3, current: 0, done: false, xp: 50, held: null }],
      xpThisWeek: 0,
    }),
    "/v1/me/step-days": (body): Reply => {
      const read = stepDaysRequestSchema.parse(body);
      sent.push(read);
      // `keep` false: the server kept none (a time zone it does not know, a phone clock far ahead).
      return { status: 200, body: keep ? { kept: read.days.length, ignored: 0 } : { kept: 0, ignored: read.days.length } };
    },
  };
  return { ...fakeServer(routes), sent };
}

/** The Running page, where the Steps box is (Kd, 2026-12-04): the Workout tab, then Running. */
async function openRunning(s: ReturnType<typeof stepsServer>, user = RAVI) {
  await render(<App extra={extra} store={memoryStore(kept(1, user))} ask={s.ask} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Running" }));
  expect(await screen.findByText("Steps")).toBeTruthy();
}

/** The person set up Google Health Connect on this phone (or, `connected` false, disconnected), with the steps sent. */
const setUpFile = async (userId: string, more: Record<string, unknown> = {}, connected = true) => {
  await phoneRunFiles.write(`${healthAt()}health-connect-${userId}.json`, JSON.stringify({ version: 1, connected }));
  await phoneRunFiles.write(`${healthAt()}steps-${userId}.json`, JSON.stringify({ version: 1, sent: [], sentAt: null, ...more }));
};
const linkFile = async (userId: string): Promise<unknown> => JSON.parse((await phoneRunFiles.read(`${healthAt()}health-connect-${userId}.json`)) ?? "null");
/** The Set up box, opened from the Steps box. */
const openSetUp = async () => {
  await fireEvent.press(await screen.findByRole("button", { name: "Set up steps" }));
  return within(await screen.findByTestId("health-connect-set-up"));
};
const settle = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
};

describe("the worst thing: another person's steps shown as yours on a shared phone", () => {
  it("Asha signs in on the phone where Ravi set up steps: Android still lets the app read, and none of the steps are shown or sent", async () => {
    await setUpFile(RAVI.id, { sent: [[TODAY, 6240]], sentAt: Date.now() });
    health.granted = [READ_STEPS];
    health.stepDays = WEEK;
    const s = stepsServer(ASHA);
    await openRunning(s, ASHA);
    expect(await screen.findByText("Track your daily steps from your phone and watch.")).toBeTruthy();
    await turn("active");
    await settle();
    expect(screen.queryByText("6,240")).toBeNull();
    expect(screen.queryAllByTestId(/^step-bar-/, { includeHiddenElements: true })).toHaveLength(0);
    expect(s.paths()).not.toContain("/v1/me/step-days");
    // Set up says, before she sets it up, that the phone's Health Connect may hold another account's; Not now asks nothing.
    const setUp = await openSetUp();
    expect(setUp.getByText(`Another account on this phone has connected ${HC}, so the runs, workouts, steps and weight in it may be theirs.`)).toBeTruthy();
    await fireEvent.press(setUp.getByRole("button", { name: "Not now" }));
    await settle();
    expect([health.allAsks, health.stepAsks]).toEqual([0, 0]);
    expect(screen.queryByText("6,240")).toBeNull();
    // Nothing of hers is written until she sets it up.
    expect(await phoneRunFiles.read(`${healthAt()}steps-${ASHA.id}.json`)).toBeNull();
    expect(await phoneRunFiles.read(`${healthAt()}health-connect-${ASHA.id}.json`)).toBeNull();
  });

  it("Ravi alone on his phone, after his own Disconnect: no such line", async () => {
    await setUpFile(RAVI.id, {}, false);
    health.granted = [READ_STEPS];
    const s = stepsServer();
    await openRunning(s);
    const setUp = await openSetUp();
    expect(setUp.getByRole("button", { name: "Set up" })).toBeTruthy();
    expect(screen.queryByText(/^Another account on this phone/)).toBeNull();
  });
});

describe("what the server and Android allow", () => {
  it("the server keeps none of the days sent: none is noted as sent on the phone, so they go again", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS];
    health.stepDays = WEEK;
    const s = stepsServer(RAVI, false);
    await openRunning(s);
    expect(await screen.findByText("6,240")).toBeTruthy();
    await waitFor(() => {
      expect(s.sent).toHaveLength(1);
    });
    await settle();
    expect(JSON.parse((await phoneRunFiles.read(`${healthAt()}steps-${RAVI.id}.json`)) ?? "null")).toMatchObject({ sent: [], sentAt: null });
  });

  it("set up for runs before steps came (40a), never asked about Steps: the box asks with Allow, never a warning; Allow asks for Steps alone", async () => {
    await phoneRunFiles.write(`${healthAt()}watch-runs-${RAVI.id}.json`, JSON.stringify({ version: 1, connected: true, done: [], notBrought: [], last: null }));
    health.granted = [READ_EXERCISE];
    health.stepDays = WEEK;
    await openRunning(stepsServer());
    expect(await screen.findByRole("button", { name: "Allow steps" })).toBeTruthy();
    expect(screen.getByText("Track your daily steps from your phone and watch.")).toBeTruthy();
    expect(screen.queryByText(/isn't allowed to read your steps/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Allow steps" }));
    expect(await screen.findByText("6,240")).toBeTruthy();
    expect([health.allAsks, health.stepAsks]).toEqual([0, 1]);
  });

  it("somebody's Disconnect waits for KWAZO to close: Steps not allowed says to close KWAZO and open it again, with no Allow", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_EXERCISE];
    health.pending = true;
    await openRunning(stepsServer());
    expect(await screen.findByText("To allow steps, close KWAZO and open it again.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow steps" })).toBeNull();
    expect(health.stepAsks).toBe(0);
  });
});

describe("I set up steps, and see today's steps and my week on the Running page", () => {
  it("before Set up the box is its title, one line and Set up; Set up opens one box, Android asks once for runs and steps; today's steps and seven bars, today last; the server has each day", async () => {
    health.stepDays = WEEK;
    const s = stepsServer();
    await openRunning(s);
    expect(await screen.findByText("Track your daily steps from your phone and watch.")).toBeTruthy();
    expect(screen.queryByText(/Google Health Connect/)).toBeNull();
    const setUp = await openSetUp();
    expect(setUp.getByText(`Add your runs, workouts, daily steps and weight to KWAZO from ${HC}, starting with the last 30 days. Using a watch or a smart scale? First turn on sharing in its app.`)).toBeTruthy();
    expect(setUp.queryByText(/^Another account on this phone/)).toBeNull();
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
    expect(screen.queryByTestId("health-connect-set-up")).toBeNull();
    expect([health.allAsks, health.stepAsks]).toEqual([1, 0]);
    expect(await linkFile(RAVI.id)).toEqual({ version: 1, connected: true, weightAsked: true, weightAllowed: true });
    expect(screen.getByText("6,240")).toBeTruthy();
    expect(screen.getByText("steps today")).toBeTruthy();
    expect(screen.queryAllByTestId(/^step-bar-/, { includeHiddenElements: true }).map((bar): unknown => bar.props.testID)).toEqual(WEEK.map(([day]) => `step-bar-${day}`));
    // One letter under each bar, on one line (three letters broke onto two lines on the phone), ending with today's.
    const letters = screen.queryAllByTestId(/^step-bar-/, { includeHiddenElements: true }).map((bar) => within(bar).getByText(/^[SMTWF]$/, { includeHiddenElements: true }));
    const after = new Date().getDay() + 1;
    expect(letters.map((letter): unknown => letter.props.children)).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => "SMTWTFS"[(after + i) % 7]));
    expect(letters.map((letter): unknown => letter.props.numberOfLines)).toEqual(Array<number>(7).fill(1));
    await waitFor(() => {
      expect(s.sent).toHaveLength(1);
    });
    expect(s.sent[0]?.days).toEqual(WEEK.map(([day, steps]) => ({ day, steps })));
    // Sent as Ravi, signed in.
    expect(s.asked.find((a) => a.path === "/v1/me/step-days")?.method).toBe("PUT");
  });

  it("press the box: each of the seven days, newest first; Close, and the box is as it was", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Steps. 6,240 steps today." }));
    const rows = await screen.findAllByLabelText(/, [\d,]+ steps?$/);
    const row = (i: number) => {
      const found = rows[i];
      if (found === undefined) throw new Error(`no row ${String(i)}`);
      return within(found);
    };
    expect(rows.map((one): unknown => one.props.accessibilityLabel)).toHaveLength(7);
    expect(rows[0]?.props.accessibilityLabel).toBe("Today, 6,240 steps");
    expect(row(0).getByText("Today")).toBeTruthy();
    expect(row(1).getByText(stepDayWords(dayAgo(1), TODAY))).toBeTruthy();
    expect(row(1).getByText("9,214")).toBeTruthy();
    expect(row(6).getByText("7,812")).toBeTruthy();
    expect(screen.getByText(`Using a watch? Turn on sharing with ${HC} in your watch's app to include its steps.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: `Open ${HC} settings` }));
    expect(health.opened).toContain("settings");
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
  });

  it("Disconnect asks first and says it stops runs and steps; Keep connected goes back; Disconnect stops both, and the box offers Set up again", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS, READ_EXERCISE];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Steps. 6,240 steps today." }));
    await fireEvent.press(await screen.findByRole("button", { name: `Disconnect ${HC}` }));
    expect(await screen.findByText(`KWAZO will stop reading your runs, workouts, steps and weight from ${HC}. Runs, workouts, steps and weight already saved stay in your account.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep connected" }));
    expect(await screen.findByLabelText("Today, 6,240 steps")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: `Disconnect ${HC}` }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected. Runs, workouts, steps and weight already saved stay in your account.")).toBeTruthy();
    expect(health.disconnects).toBe(1);
    expect(health.granted).toEqual([]);
    expect(await linkFile(RAVI.id)).toEqual({ version: 1, connected: false });
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("button", { name: "Set up steps" })).toBeTruthy();
    expect(screen.queryByText("6,240")).toBeNull();
  });

  it("Ravi disconnects where Asha set up too: the box says it stops for every account on this phone", async () => {
    await setUpFile(RAVI.id);
    await setUpFile(ASHA.id);
    health.granted = [READ_STEPS];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openRunning(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Steps. 6,240 steps today." }));
    await fireEvent.press(await screen.findByRole("button", { name: `Disconnect ${HC}` }));
    expect(await screen.findByText(`KWAZO will stop reading ${HC} for every account on this phone. Runs, workouts, steps and weight already saved stay in your account.`)).toBeTruthy();
  });

  it("the first day: no steps yet in Health Connect, so 0 today and a line that counting starts now; no bars", async () => {
    health.stepDays = [];
    const s = stepsServer();
    await openRunning(s);
    await fireEvent.press((await openSetUp()).getByRole("button", { name: "Set up" }));
    expect(await screen.findByRole("button", { name: "Steps. 0 steps today." })).toBeTruthy();
    expect(screen.getByText("Your steps are counted from now. Keep your phone with you.")).toBeTruthy();
    expect(screen.queryAllByTestId(/^step-bar-/, { includeHiddenElements: true })).toHaveLength(0);
    await settle();
    expect(s.sent).toEqual([]);
  });

  it("Android said no to everything: the Set up box says what to allow, Try again, and opens Health Connect", async () => {
    health.allows = [];
    health.stepsAllows = [];
    health.weightAllows = [];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openRunning(s);
    const setUp = await openSetUp();
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(await setUp.findByText(`To set up, allow Exercise, Steps or Weight in ${HC}.`)).toBeTruthy();
    await fireEvent.press(setUp.getByRole("button", { name: `Open ${HC}` }));
    expect(health.opened).toContain("settings");
    expect(screen.queryByText("6,240")).toBeNull();
    expect(await phoneRunFiles.read(`${healthAt()}health-connect-${RAVI.id}.json`)).toBeNull();
    // Back from Health Connect with Steps allowed there: pressed again, the steps come in.
    health.stepsAllows = [READ_STEPS];
    await fireEvent.press(setUp.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
  });

  it("Steps left off in Android's box: the box says so with Allow, and Allow asks for Steps alone", async () => {
    health.stepsAllows = [];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openRunning(s);
    await fireEvent.press((await openSetUp()).getByRole("button", { name: "Set up" }));
    expect(await screen.findByText(`KWAZO isn't allowed to read your steps in ${HC}.`)).toBeTruthy();
    expect(screen.queryByTestId("health-connect-set-up")).toBeNull();
    expect(health.granted).toContain(READ_EXERCISE);
    health.stepsAllows = [READ_STEPS];
    await fireEvent.press(screen.getByRole("button", { name: "Allow steps" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
    expect([health.allAsks, health.stepAsks]).toEqual([1, 1]);
  });

  it("Steps turned off in Health Connect after Set up: the box says so, with Allow; allowed, the steps come back", async () => {
    await setUpFile(RAVI.id);
    health.stepDays = WEEK;
    const s = stepsServer();
    await openRunning(s);
    expect(await screen.findByText(`KWAZO isn't allowed to read your steps in ${HC}.`)).toBeTruthy();
    expect(screen.getByRole("button", { name: `Disconnect ${HC}` })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Allow steps" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
  });

  it("Health Connect would not answer: said once, with Try again", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS];
    health.stepsFail = true;
    health.stepDays = WEEK;
    const s = stepsServer();
    await openRunning(s);
    expect(await screen.findByText("Your steps couldn't load.")).toBeTruthy();
    health.stepsFail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
  });

  it("a phone on Android 13 or older says it needs Android 14; Health Connect to be updated says so, with Update", async () => {
    health.stepsStatus = "none";
    const s = stepsServer();
    await openRunning(s);
    expect(await screen.findByText("Step counting needs Android 14 or later.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Set up steps" })).toBeNull();
  });

  it("Health Connect to be updated: the box says so, and Update opens Google Play", async () => {
    health.stepsStatus = "update";
    const s = stepsServer();
    await openRunning(s);
    expect(await screen.findByText(`To count your steps, update ${HC}.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Update" }));
    expect(health.opened).toContain("store");
  });
});

// 43h: today's steps in the Dashboard's Today, by the same reading as the Steps box on the Running page. Never a 0 for steps
// nobody read, and never the steps of somebody else who set up on the same phone.
describe("I open the app and see today's steps on the Dashboard, or what to press to have them", () => {
  const openDashboard = async (s: ReturnType<typeof stepsServer>, user = RAVI) => {
    await render(<App extra={extra} store={memoryStore(kept(1, user))} ask={s.ask} />);
    return within(await screen.findByTestId("today-numbers"));
  };

  it("not set up: Set up, no number; pressed, the same Set up box; then today's steps", async () => {
    health.stepDays = WEEK;
    const today = await openDashboard(stepsServer());
    await fireEvent.press(await today.findByRole("button", { name: "Set up steps" }));
    const box = within(await screen.findByTestId("health-connect-set-up"));
    expect(today.queryByLabelText(/^\d.* steps$/)).toBeNull();
    await fireEvent.press(box.getByRole("button", { name: "Set up" }));
    expect(await today.findByLabelText("6,240 steps")).toBeTruthy();
    expect(screen.queryByTestId("health-connect-set-up")).toBeNull();
  });

  it("Asha on the phone where Ravi set up steps: she is asked to set up, and none of his steps are shown", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS];
    health.stepDays = WEEK;
    const today = await openDashboard(stepsServer(ASHA), ASHA);
    expect(await today.findByRole("button", { name: "Set up steps" })).toBeTruthy();
    await settle();
    expect(today.queryByText("6,240")).toBeNull();
  });

  it("set up, with Steps not allowed: Allow opens the box that says so; allowed there, it closes and the steps show", async () => {
    await setUpFile(RAVI.id);
    health.stepDays = WEEK;
    const today = await openDashboard(stepsServer());
    await fireEvent.press(await today.findByRole("button", { name: "Allow steps" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByText(`KWAZO isn't allowed to read your steps in ${HC}.`)).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Allow steps" }));
    expect(await today.findByLabelText("6,240 steps")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByText(`KWAZO isn't allowed to read your steps in ${HC}.`)).toBeNull();
    });
  });

  it("Health Connect to be updated: Update opens the box that says so, and its button Google Play", async () => {
    health.stepsStatus = "update";
    const today = await openDashboard(stepsServer());
    await fireEvent.press(await today.findByRole("button", { name: "Update to count steps" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByText(`To count your steps, update ${HC}.`)).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Update" }));
    expect(health.opened).toContain("store");
  });

  // Round one, T5: the read at the app's start hid that coming back to the Dashboard must read them again.
  it("coming back to the Dashboard a while later reads the steps again", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS];
    health.stepDays = WEEK;
    // The app in front, as on a phone: the test's own AppState says nothing.
    const was = AppState.currentState;
    AppState.currentState = "active";
    const real = Date.now;
    const clock = jest.spyOn(Date, "now");
    try {
      const today = await openDashboard(stepsServer());
      expect(await today.findByLabelText("6,240 steps")).toBeTruthy();
      await fireEvent.press(screen.getByRole("tab", { name: "Me" }));
      health.stepDays = [...WEEK.slice(0, -1), [TODAY, 6911]];
      clock.mockImplementation(() => real() + READ_AGAIN_MS + 1000);
      await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
      expect(await screen.findByLabelText("6,911 steps")).toBeTruthy();
    } finally {
      clock.mockRestore();
      AppState.currentState = was;
    }
  });

  // Round one, T6 and L1: left open past midnight, the new day's steps are read; until then never a 0.
  // The Running page too (the re-check's N1).
  it.each(["Dashboard", "Running"] as const)("at midnight with the %s page open, the new day's own steps are read", async (page) => {
    const was = AppState.currentState;
    AppState.currentState = "active";
    // Only the date is faked, as the Dashboard's own midnight test does; its timer is fired by hand.
    jest.useFakeTimers({ now: new Date(2026, 11, 20, 23, 59, 31, 500), doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "nextTick", "queueMicrotask"] });
    const set = jest.spyOn(global, "setTimeout");
    try {
      await setUpFile(RAVI.id);
      health.granted = [READ_STEPS];
      health.stepDays = [["2026-12-20", 6240]];
      const said = (steps: string) => (page === "Dashboard" ? `${steps} steps` : `Steps. ${steps} steps today.`);
      if (page === "Dashboard") await openDashboard(stepsServer());
      else await openRunning(stepsServer());
      expect(await screen.findByLabelText(said("6,240"))).toBeTruthy();
      // The page in front set the last one; a page behind it waits for nothing.
      const midnight = set.mock.calls.filter(([, delay]) => delay === 28_500).at(-1);
      if (midnight === undefined) throw new Error("no timer to midnight");
      health.stepDays = [["2026-12-20", 6240], ["2026-12-21", 12]];
      jest.setSystemTime(new Date(2026, 11, 21, 0, 0, 1));
      await act(async () => {
        midnight[0]();
        await Promise.resolve();
      });
      expect(await screen.findByLabelText(said("12"))).toBeTruthy();
    } finally {
      set.mockRestore();
      jest.useRealTimers();
      AppState.currentState = was;
    }
  });

  it("a phone that cannot count steps says so, with nothing to press", async () => {
    health.stepsStatus = "none";
    const today = await openDashboard(stepsServer());
    expect(await today.findByText("Step counting needs Android 14 or later.")).toBeTruthy();
    // The plate alone is a button there.
    expect(today.queryAllByRole("button", { name: /steps/i })).toHaveLength(0);
  });

  it("Health Connect would not answer: the steps couldn’t load, never 0; the page's Try again brings them", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS];
    health.stepsFail = true;
    health.stepDays = WEEK;
    const today = await openDashboard(stepsServer());
    expect(await today.findByLabelText("Steps, couldn’t load")).toBeTruthy();
    health.stepsFail = false;
    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
    expect(await today.findByLabelText("6,240 steps")).toBeTruthy();
  });
});

// 41f-ii: on an iPhone the steps come from Apple Health, said by its name, never Android's. Apple never says whether KWAZO
// may read Steps, and an iPhone has counted its steps all along: a box with no steps at all says where to check.
describe("I set up steps on my iPhone, and see today's steps from Apple Health on the Running page", () => {
  /** An iPhone's Apple Health holding `days`, read by the app's own `appleHealthNative`. */
  function iPhone(days: [string, number][]) {
    const apple = { asked: new Set<AppleKind>(), askedFor: [] as string[], opened: 0 };
    health.apple = appleHealthNative({
      status: () => "available",
      ownApp: () => "com.kwazo.feature2",
      asked: (what) => Promise.resolve(apple.asked.has(what)),
      ask: (what) => {
        apple.askedFor.push(what);
        for (const kind of what === "all" ? (["workouts", "steps", "weight"] as const) : [what]) apple.asked.add(kind);
        return Promise.resolve(true);
      },
      workouts: () => Promise.resolve([]),
      workout: () => Promise.resolve(null),
      stepDays: () => Promise.resolve(days),
      weighIns: () => Promise.resolve([]),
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

  it("Set up opens Apple's one box; today's steps show and the days are sent; Apple Health is named, never Health Connect", async () => {
    const apple = iPhone(WEEK);
    const s = stepsServer();
    await openRunning(s);
    expect(screen.getByText("Track your daily steps from your phone and watch.")).toBeTruthy();
    const setUp = await openSetUp();
    expect(setUp.getByText("Add your runs, workouts, daily steps and weight to KWAZO from Apple Health, starting with the last 30 days. Using a watch or a smart scale? First turn on sharing in its app.")).toBeTruthy();
    await fireEvent.press(setUp.getByRole("button", { name: "Set up" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
    expect(apple.askedFor).toEqual(["all"]);
    await waitFor(() => {
      expect(s.sent).toHaveLength(1);
    });
    expect(s.sent[0]?.days.find((d) => d.day === TODAY)?.steps).toBe(6240);
    expect(screen.queryAllByText(/Health Connect/)).toEqual([]);
  });

  it("set up, and Apple Health hands over no steps at all: the box says where to check, and Open Apple Health opens it", async () => {
    const apple = iPhone([]);
    const s = stepsServer();
    await openRunning(s);
    await fireEvent.press((await openSetUp()).getByRole("button", { name: "Set up" }));
    expect(await screen.findByText("No steps found. Check that KWAZO is allowed to read Steps in Apple Health.")).toBeTruthy();
    expect(screen.queryByText("Your steps are counted from now. Keep your phone with you.")).toBeNull();
    // Round one, L2: the line and its button are the box's own words, never inside a button a screen reader reads as one.
    expect(screen.queryByRole("button", { name: /^Steps\. / })).toBeNull();
    expect(screen.getByRole("button", { name: "Disconnect Apple Health" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open Apple Health" }));
    expect(apple.opened).toBe(1);
    expect(s.sent).toEqual([]);
    // The Dashboard's Today (43h) says the same, never 0 steps, and its button opens the same words.
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Check steps, none found" }));
    expect(within(await screen.findByTestId("sheet")).getByText("No steps found. Check that KWAZO is allowed to read Steps in Apple Health.")).toBeTruthy();
  });

  // Round one, L1: set up before steps came to the iPhone, Apple's box never asked about Steps: the box asks, with Allow,
  // and never says KWAZO isn't allowed.
  it("set up before steps came to the iPhone: the box asks with Allow, and Apple's box asks about Steps alone", async () => {
    const apple = iPhone(WEEK);
    apple.asked.add("workouts");
    await phoneRunFiles.write(`${healthAt()}health-connect-${RAVI.id}.json`, JSON.stringify({ version: 1, connected: true, weightAsked: true }));
    const s = stepsServer();
    await openRunning(s);
    expect(await screen.findByText("Track your daily steps from your phone and watch.")).toBeTruthy();
    expect(screen.queryByText(/isn't allowed/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Allow steps" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
    expect(apple.askedFor).toEqual(["steps"]);
  });
});
