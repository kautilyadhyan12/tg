import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";
import { stepDaysRequestSchema, type StepDaysRequest } from "@app/shared";
import { App } from "../../src/App";
import { phoneRunFiles } from "../../src/screens/running/recorder";
import { stepDayWords } from "../../src/watch/StepsBox";
import { phoneDay } from "../../src/watch/stepsSync";
import { RAVI, fakeServer, kept, memoryStore, profile, tokens, type Reply, type Route } from "../kit";

// Steps through Health Connect (ROADMAP Stage 5 item 40b), on the phone's Dashboard.
// THE WORST THING THIS JOB COULD DO TO A REAL PERSON: another person's steps shown as yours on a phone two people share.
// Android lets the APP read Health Connect, and the phone's steps are whoever carried it: somebody who signs in after
// another must see none of them until they set it up themselves. That comes first.
// Then the task in the person's own words: "I set up steps, and see today's steps and my week on the Dashboard."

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
  stepDays: [string, number][];
  stepsFail: boolean;
  stepAsks: number;
  reset: () => void;
}
const health = jest.requireMock<{ health: Health }>("../../src/watch/healthNative").health;

/** The phone's day `back` days ago. */
const dayAgo = (back: number): string => {
  const now = new Date();
  return phoneDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, 12));
};
const TODAY = dayAgo(0);
/** A week of steps as Health Connect totals it, today 6,240 (a number no other part of the Dashboard shows). */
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
  for (const who of [RAVI.id, ASHA.id]) for (const name of [`steps-${who}.json`, `steps-${who}.json.next`, `watch-runs-${who}.json`]) phoneRunFiles.remove(name);
});

afterEach(() => {
  Object.defineProperty(Platform, "OS", { value: wasOS, configurable: true });
});

const ok = (body: unknown) => (): Reply => ({ status: 200, body });
/** The Dashboard's own reads, for somebody who has done nothing yet; and the steps sent, each read through the server's shape. */
function stepsServer(user = RAVI) {
  const sent: StepDaysRequest[] = [];
  const routes: Record<string, Route> = {
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/users/me": ok(profile(true, user)),
    "/v1/progress/overview": ok({ totalWorkouts: 0, totalKcal: 0, totalDurationMs: 0, avgFormScore: null, currentStreak: 0, longestStreak: 0, consistencyPct: 0, totalRuns: 0, runDurationMs: 0, runKcal: 0, limitedToDays: 90 }),
    "/v1/gamification/me": ok({ streak: { current: 0, longest: 0, lastActivityDate: null, freezesAvailable: 0 }, xp: { total: 0, level: 1, xpInLevel: 0, xpForNext: 100, progressPct: 0, nextLevelAt: 100 }, achievements: [] }),
    "/v1/progress/trend": ok({ points: [], runDays: [], limitedToDays: 90 }),
    "/v1/workouts": ok({ items: [], nextCursor: null, limitedToDays: 90, hasAnyWorkouts: false }),
    "/v1/geo/runs": ok({ items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } }),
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
      return { status: 200, body: { kept: read.days.length, ignored: 0 } };
    },
  };
  return { ...fakeServer(routes), sent };
}

async function openDashboard(s: ReturnType<typeof stepsServer>, user = RAVI) {
  await render(<App extra={extra} store={memoryStore(kept(1, user))} ask={s.ask} />);
  expect(await screen.findByText("Steps")).toBeTruthy();
}

const setUpFile = (userId: string, more: Record<string, unknown> = {}) =>
  phoneRunFiles.write(`steps-${userId}.json`, JSON.stringify({ version: 1, connected: true, sent: [], sentAt: null, ...more }));
const runsFile = (userId: string) => phoneRunFiles.write(`watch-runs-${userId}.json`, JSON.stringify({ version: 1, connected: true, done: [], notBrought: [], last: null }));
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
    await openDashboard(s, ASHA);
    expect(await screen.findByText("Track your daily steps from your phone and watch.")).toBeTruthy();
    expect(screen.getByText(`Another account on this phone has connected ${HC}, so the steps in it may be theirs.`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Set up" })).toBeTruthy();
    await turn("active");
    await settle();
    expect(screen.queryByText("6,240")).toBeNull();
    expect(screen.queryAllByTestId(/^step-bar-/, { includeHiddenElements: true })).toHaveLength(0);
    expect(s.paths()).not.toContain("/v1/me/step-days");
    expect(health.stepAsks).toBe(0);
    // Nothing of hers is written until she sets it up.
    expect(await phoneRunFiles.read(`steps-${ASHA.id}.json`)).toBeNull();
  });

  it("Ravi alone on his phone, after his own Disconnect: no such line", async () => {
    await setUpFile(RAVI.id, { connected: false });
    health.granted = [READ_STEPS];
    const s = stepsServer();
    await openDashboard(s);
    expect(await screen.findByRole("button", { name: "Set up" })).toBeTruthy();
    expect(screen.queryByText(`Another account on this phone has connected ${HC}, so the steps in it may be theirs.`)).toBeNull();
  });
});

describe("I set up steps, and see today's steps and my week on the Dashboard", () => {
  it("Set up: Android asks for Steps alone; today's steps and seven bars, today last; the server has each day", async () => {
    health.stepDays = WEEK;
    const s = stepsServer();
    await openDashboard(s);
    expect(await screen.findByText("Track your daily steps from your phone and watch.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Set up" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
    expect(health.stepAsks).toBe(1);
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
    await openDashboard(s);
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

  it("Disconnect asks first; Keep connected goes back; Disconnect stops reading, and the box offers Set up again", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openDashboard(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Steps. 6,240 steps today." }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect steps" }));
    expect(await screen.findByText(`KWAZO will stop reading your steps from ${HC}. Steps already saved stay in your account.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep connected" }));
    expect(await screen.findByLabelText("Today, 6,240 steps")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Disconnect steps" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected. Steps already saved stay in your account.")).toBeTruthy();
    expect(health.disconnects).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("button", { name: "Set up" })).toBeTruthy();
    expect(screen.queryByText("6,240")).toBeNull();
  });

  it("Ravi brings in runs from his watch too: Disconnect stops steps alone and leaves Android's permissions for his runs", async () => {
    await setUpFile(RAVI.id);
    await runsFile(RAVI.id);
    await runsFile(ASHA.id);
    health.granted = [READ_STEPS, READ_EXERCISE];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openDashboard(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Steps. 6,240 steps today." }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect steps" }));
    expect(await screen.findByText("KWAZO will stop reading your steps. Steps already saved stay in your account.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByText("Disconnected. Steps already saved stay in your account.")).toBeTruthy();
    expect(health.disconnects).toBe(0);
    expect(health.granted).toContain(READ_EXERCISE);
  });

  it("Ravi disconnects where Asha set up too, with no runs of his own: the box says it stops for every account on this phone", async () => {
    await setUpFile(RAVI.id);
    await setUpFile(ASHA.id);
    health.granted = [READ_STEPS];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openDashboard(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Steps. 6,240 steps today." }));
    await fireEvent.press(await screen.findByRole("button", { name: "Disconnect steps" }));
    expect(await screen.findByText(`KWAZO will stop reading ${HC} for every account on this phone. Steps already saved stay in your account.`)).toBeTruthy();
  });

  it("the first day: no steps yet in Health Connect, so 0 today and a line that counting starts now; no bars", async () => {
    health.stepDays = [];
    const s = stepsServer();
    await openDashboard(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up" }));
    expect(await screen.findByRole("button", { name: "Steps. 0 steps today." })).toBeTruthy();
    expect(screen.getByText("Your steps are counted from now. Keep your phone with you.")).toBeTruthy();
    expect(screen.queryAllByTestId(/^step-bar-/, { includeHiddenElements: true })).toHaveLength(0);
    await settle();
    expect(s.sent).toEqual([]);
  });

  it("Android said no: the box says what to allow, Try again, and opens Health Connect", async () => {
    health.stepsAllows = [];
    health.stepDays = WEEK;
    const s = stepsServer();
    await openDashboard(s);
    await fireEvent.press(await screen.findByRole("button", { name: "Set up" }));
    expect(await screen.findByText(`To see your steps, allow Steps in ${HC}.`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: `Open ${HC}` }));
    expect(health.opened).toContain("settings");
    expect(screen.queryByText("6,240")).toBeNull();
    // Back from Health Connect with Steps allowed there: pressed again, the steps come in.
    health.stepsAllows = [READ_STEPS];
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
  });

  it("Steps turned off in Health Connect after Set up: the box says so, with Allow; allowed, the steps come back", async () => {
    await setUpFile(RAVI.id);
    health.stepDays = WEEK;
    const s = stepsServer();
    await openDashboard(s);
    expect(await screen.findByText(`KWAZO isn't allowed to read your steps in ${HC}.`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Disconnect steps" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Allow" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
  });

  it("Health Connect would not answer: said once, with Try again", async () => {
    await setUpFile(RAVI.id);
    health.granted = [READ_STEPS];
    health.stepsFail = true;
    health.stepDays = WEEK;
    const s = stepsServer();
    await openDashboard(s);
    expect(await screen.findByText("Your steps couldn't load.")).toBeTruthy();
    health.stepsFail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Steps. 6,240 steps today." })).toBeTruthy();
  });

  it("a phone on Android 13 or older says it needs Android 14; Health Connect to be updated says so, with Update", async () => {
    health.stepsStatus = "none";
    const s = stepsServer();
    await openDashboard(s);
    expect(await screen.findByText("Step counting needs Android 14 or later.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Set up" })).toBeNull();
  });

  it("Health Connect to be updated: the box says so, and Update opens Google Play", async () => {
    health.stepsStatus = "update";
    const s = stepsServer();
    await openDashboard(s);
    expect(await screen.findByText(`To count your steps, update ${HC}.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Update" }));
    expect(health.opened).toContain("store");
  });
});
