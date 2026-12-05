import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState } from "react-native";
import { FOOD_ALLERGY_CAUTION, missingPlanInputSchema, type OnboardingAnswers } from "@app/shared";
import { App } from "../../src/App";
import { NOTE_CHECK_WAIT_MS } from "../../src/screens/BeforeYouStart";
import { LOOK_MS } from "../../src/screens/SetupGate";
import { planDayOf } from "../../src/screens/food/planRules";
import { RAVI, fakeServer, kept, lost, memoryStore, never, profile, tokens, versionOf, type Reply, type Route } from "../kit";

// 14d: a new sign-in looks at the tabs, then setup comes up over them and cannot be closed.

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const SHORT = 150;
/** The look before setup in the notifications test, ms: long enough that a slow machine never reaches its end before
 *  the test has looked. */
const LOOK_FOR_NOTIFICATIONS = 4000;

/** The app behind another app until `turn("active")`: the look counts only in front, so a test that times the look starts
 *  it once the Dashboard is drawn, never racing a slow machine's draw (GitHub, 2026-11-22 and 23). Put back after. */
async function behindUntilTurned<T>(test: () => Promise<T>): Promise<T> {
  const before = Object.getOwnPropertyDescriptor(AppState, "currentState");
  Object.defineProperty(AppState, "currentState", { value: "background", configurable: true, writable: true });
  try {
    return await test();
  } finally {
    if (before === undefined) Reflect.deleteProperty(AppState, "currentState");
    else Object.defineProperty(AppState, "currentState", before);
  }
}
const notSetUp = (): Reply => ({ status: 200, body: profile(true, RAVI, false) });
const setUp = (): Reply => ({ status: 200, body: profile(true, RAVI, true) });

const EMPTY: OnboardingAnswers = {
  displayName: "Ravi",
  weightGoal: null,
  fitnessGoals: [],
  age: null,
  under18: false,
  gender: null,
  heightCm: null,
  weightKg: null,
  targetWeightKg: null,
  pace: null,
  dayActivity: null,
  fitnessLevel: null,
  pushUpsMax: null,
  plankHoldSeconds: null,
  trainingDays: null,
  sessionMinutes: null,
  availableEquipment: [],
  trainingPlaces: [],
  diet: null,
  mealsPerDay: null,
  onboardingCompleted: false,
  updatedAt: null,
};
const nothingAnswered = (): Reply => ({ status: 200, body: { answers: EMPTY, plan: null, missing: missingPlanInputSchema.options } });

// What a new person's Dashboard and Food show: daily numbers, no meals, a meal idea; with `plan`, a meal plan for today.
const NUMBERS = { kcal: 2300, bmr: 1600, tdee: 2300, proteinG: 120, carbsG: 280, fatG: 75, noCalorieCut: false };
const TARGETS = { targets: NUMBERS, missing: [], targetWrongSide: false, source: "app", appTargets: NUMBERS, own: null, ownHeld: null };
const PANEER = { canonical: "paneer", name: "Paneer", grams: 100, servings: 100, unit: "g", kcal: 320, proteinG: 25, carbsG: 4, fatG: 22 };
const IDEAS = {
  status: "ok",
  day: "2026-11-08",
  kcalLeft: 1500,
  caution: FOOD_ALLERGY_CAUTION,
  labelCaution: null,
  meals: [{ kcalTarget: 600, ideas: [{ kind: "plate", why: "share", items: [PANEER], totals: { kcal: 320, proteinG: 25, carbsG: 4, fatG: 22 } }] }],
};
const OATMEAL = {
  mealType: "breakfast",
  items: [{ name: "Oatmeal", canonical: "oats", gramsPoint: 250, gramsRange: [250, 250], portionSource: "default", kcalPoint: 410, kcalLow: 410, kcalHigh: 410, proteinG: 20, carbsG: 30, fatG: 5, nutritionSource: "usda" }],
  outsideDiet: [],
  totals: { kcalPoint: 410, kcalLow: 410, kcalHigh: 410, proteinG: 20, carbsG: 30, fatG: 5 },
};
const ZERO = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
const WEEK = {
  days: [1, 2, 3, 4, 5, 6, 7].map((day) => {
    const meals = day === planDayOf(new Date()) ? [OATMEAL] : [];
    return { day, meals, planned: ZERO, target: { kcal: 2300, proteinG: 120, carbsG: 280, fatG: 75 }, off: ZERO, version: versionOf(day, meals), under: null };
  }),
  make: { status: "ok" },
  choice: "mine",
  choiceGymId: null,
  caution: FOOD_ALLERGY_CAUTION,
  labelCaution: null,
};
const fed = (plan: boolean): Record<string, Route> => ({
  "/v1/nutrition/targets": () => ({ status: 200, body: TARGETS }),
  "/v1/nutrition/meals": () => ({ status: 200, body: { items: [], nextCursor: null } }),
  "/v1/nutrition/suggestions": () => ({ status: 200, body: IDEAS }),
  ...(plan ? { "/v1/nutrition/diet-plan": () => ({ status: 200, body: WEEK }) } : {}),
});

/** The app's coming back to the front, and going behind, called by hand. */
function heldAppState() {
  const listeners: ((state: string) => void)[] = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
    listeners.push(handler as (state: string) => void);
    return { remove: () => undefined };
  });
  return async (state: "active" | "background") => {
    await act(async () => {
      for (const one of listeners) one(state);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
}

/** Signed in by code just now, the profile route as each test says. */
async function signIn(me: () => Reply, lookMs = SHORT, more: Record<string, Route> = {}) {
  const route = { me };
  const server = fakeServer({
    "/v1/auth/code/send": () => ({ status: 200, body: { message: "We emailed you a 6-digit code.", resendAfterSeconds: 60, expiresInSeconds: 600 } }),
    "/v1/auth/code/verify": () => ({ status: 200, body: { user: RAVI, isNewAccount: false, tokens: tokens(1) } }),
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me": () => route.me(),
    "/v1/users/me/onboarding": nothingAnswered,
    ...more,
  });
  await render(<App extra={extra} ask={server.ask} store={memoryStore(null)} wait={noWait} lookMs={lookMs} />);
  await fireEvent.changeText(await screen.findByLabelText("Email"), RAVI.email);
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  await fireEvent.changeText(await screen.findByLabelText("6-digit code"), "123456");
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  return { server, route };
}

const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const looking = async (ms: number) => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
};
const setupIsUp = async () => {
  expect(await screen.findByRole("header", { name: "Your goal" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  expect(screen.getAllByRole("button", { name: "Sign out" }).length).toBeGreaterThan(0);
};
/** What a person who has not finished setup must not start: a run, a meal, a plan. */
const started = (server: { asked: { method: string; path: string }[] }) =>
  server.asked.filter((one) => one.method !== "GET" && /\/(runs|meals|diet-plan|workouts)/.test(one.path));

const { notifications, reset } = jest.requireMock<{ notifications: { permission: unknown }; reset: () => void }>("expo-notifications");
const ASK_NOTIFICATIONS = { granted: false, canAskAgain: true, status: "undetermined" };

afterEach(() => {
  jest.restoreAllMocks();
  reset();
});

describe("the worst thing: nobody starts a workout, run, meal or plan before the health question and their age", () => {
  // Each place, and each button on it that starts a run, logs a meal or makes or changes a plan.
  it.each([
    ["Dashboard", "", "Log Paneer", false],
    ["Dashboard", "", "Log Oatmeal", true],
    ["Dashboard", "", "See meal plan", true],
    ["Food", "", "Scan food", false],
    ["Food", "", "Change your daily numbers", false],
    ["Food", "", "Add to Breakfast", false],
    ["Food", " → What to eat", "Log Paneer", false],
    ["Food", " → What to eat", "Make my plan", false],
    ["Food", " → What to eat", "Build my own", false],
    ["Food", " → What to eat", "Log Oatmeal", true],
    ["Food", " → What to eat", "Swap Oatmeal", true],
    ["Food", " → What to eat", "See the week", true],
    ["Workout", " → Running", "Start run", false],
  ])("on %s%s, %s opens setup at once, and nothing is started (a meal plan: %s)", async (tab, part, button, plan) => {
    const { server } = await signIn(notSetUp, 60_000, fed(plan));
    await fireEvent.press(await screen.findByRole("tab", { name: tab }));
    // Running is a button on Workout; What to eat a tab of Food's own (32c-i).
    if (part === " → What to eat") await fireEvent.press(await screen.findByRole("tab", { name: "What to eat" }));
    else if (part !== "") await press(part.replace(" → ", ""));
    const [shown] = await screen.findAllByRole("button", { name: button });
    if (shown === undefined) throw new Error(`no ${button}`);
    await fireEvent.press(shown);
    await setupIsUp();
    expect(started(server)).toEqual([]);
  });

  it("a gym's meal plan's Log meal opens setup at once too, and nothing is logged (food hunt F3)", async () => {
    const GYM = "6f1c2d3e-4a5b-4c6d-8e7f-001122334455";
    const gymDays = [1, 2, 3, 4, 5, 6, 7].map((day) => {
      const meals = day === planDayOf(new Date()) ? [OATMEAL] : [];
      return { day, meals, planned: ZERO, version: versionOf(day, meals), under: null };
    });
    const plan = { id: "6f1c2d3e-4a5b-4c6d-8e7f-0011223344aa", name: "Lean week", writtenBy: "Sam", updatedAt: "2026-11-01T10:00:00.000Z", givenAt: "2026-11-01T10:00:00.000Z", days: gymDays, caution: FOOD_ALLERGY_CAUTION, labelCaution: null };
    const empty = WEEK.days.map((d) => ({ ...d, meals: [], version: versionOf(d.day, []) }));
    const { server } = await signIn(notSetUp, 60_000, {
      ...fed(false),
      "/v1/nutrition/diet-plan": () => ({ status: 200, body: { ...WEEK, days: empty, choice: "gym", choiceGymId: GYM } }),
      "/v1/nutrition/gym-meal-plans": () => ({ status: 200, body: { gyms: [{ gymId: GYM, name: "Iron House", orgType: "gym", contact: { phone: null, email: null }, plan }] } }),
    });
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("tab", { name: "What to eat" }));
    await fireEvent.press(await within(await screen.findByTestId("gym-plan-box")).findByRole("button", { name: "Log Oatmeal" }));
    await setupIsUp();
    expect(started(server)).toEqual([]);
  });

  it("Food's Answer now, for daily numbers still missing, opens the setup that cannot be closed", async () => {
    const missing = { targets: null, missing: ["age"], targetWrongSide: false, source: "app", appTargets: null, own: null, ownHeld: null };
    await signIn(notSetUp, 60_000, { ...fed(false), "/v1/nutrition/targets": () => ({ status: 200, body: missing }) });
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    const [answerNow] = await screen.findAllByRole("button", { name: "Answer now" });
    if (answerNow === undefined) throw new Error("no Answer now");
    await fireEvent.press(answerNow);
    await setupIsUp();
  });

  it("Me's Your plan opens the setup that cannot be closed, not one with a close button", async () => {
    await signIn(notSetUp, 60_000);
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await press("Your plan");
    await setupIsUp();
  });

  it("looking around is free: tabs, Workout's parts and the pages open, and setup waits", async () => {
    await signIn(notSetUp, 60_000);
    for (const tab of ["Workout", "Food", "Me", "Dashboard"]) await fireEvent.press(await screen.findByRole("tab", { name: tab }));
    await fireEvent.press(await screen.findByRole("tab", { name: "Workout" }));
    await press("Running");
    expect(await screen.findByRole("button", { name: "Start run" })).toBeTruthy();
    await fireEvent.press(await screen.findByRole("tab", { name: "Dashboard" }));
    const [startTraining] = screen.getAllByRole("button", { name: "Start Training" });
    if (startTraining === undefined) throw new Error("no Start Training");
    await fireEvent.press(startTraining);
    expect(await screen.findByRole("button", { name: "Running" })).toBeTruthy();
    expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
  });
});

describe("the look", () => {
  it("is the Dashboard first, with no setup yet", async () => {
    await signIn(notSetUp, 60_000);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    await looking(SHORT * 2);
    expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
  });

  it("then setup comes up by itself, with no way to close it", async () => {
    await signIn(notSetUp);
    await setupIsUp();
  });

  it("lasts eight seconds", () => {
    expect(LOOK_MS).toBe(8_000);
  });

  it("counts only while the app is in front", async () => {
    const turn = heldAppState();
    // Behind another app from the start, so the test does not race the look on a slow machine.
    const before = Object.getOwnPropertyDescriptor(AppState, "currentState");
    Object.defineProperty(AppState, "currentState", { value: "background", configurable: true, writable: true });
    try {
      await signIn(notSetUp, SHORT);
      await screen.findByRole("tab", { name: "Dashboard" });
      await looking(SHORT * 4);
      expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
      await turn("active");
      await setupIsUp();
    } finally {
      if (before === undefined) Reflect.deleteProperty(AppState, "currentState");
      else Object.defineProperty(AppState, "currentState", before);
    }
  });

  it("keeps what is left of it while the app is behind: back in front, only the rest is waited", async () => {
    const turn = heldAppState();
    await behindUntilTurned(async () => {
      await signIn(notSetUp, 1200);
      await screen.findByRole("tab", { name: "Dashboard" });
      await turn("active");
      await looking(300);
      await turn("background");
      await looking(1500);
      expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
      await turn("active");
      // About 900 left of 1200: up after 1000, which a look started again from the beginning would not be.
      await looking(1000);
      expect(screen.queryByRole("header", { name: "Your goal" })).not.toBeNull();
    });
  });

  it("is never given to somebody set up: no setup, and Build my own goes ahead", async () => {
    await signIn(setUp);
    await looking(SHORT * 3);
    expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("tab", { name: "What to eat" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Build my own" }));
    await looking(SHORT);
    expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
  });

  it("is not given again on reopening: setup at once, and no tabs", async () => {
    const server = fakeServer({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }), "/v1/users/me": notSetUp, "/v1/users/me/onboarding": nothingAnswered });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1, RAVI, undefined, false))} wait={noWait} lookMs={60_000} />);
    await setupIsUp();
    expect(screen.queryByRole("tab", { name: "Dashboard" })).toBeNull();
  });

  it("the notifications box waits for setup: not over the look, nor over setup, and asked once it is finished", async () => {
    notifications.permission = ASK_NOTIFICATIONS;
    const turn = heldAppState();
    // The look counts from when the Dashboard is drawn (behind until then): a slow machine took so long to draw it that
    // setup was already up when the check below ran (GitHub, 2026-11-22 and 23).
    await behindUntilTurned(async () => {
      const { route } = await signIn(notSetUp, LOOK_FOR_NOTIFICATIONS);
      await screen.findByRole("tab", { name: "Dashboard" });
      await turn("active");
      // Time for the phone's answer on notifications to be read, which would open the box.
      await looking(600);
      expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
      expect(screen.queryByText("Turn on notifications?")).toBeNull();
      expect(await screen.findByRole("header", { name: "Your goal" }, { timeout: 2 * LOOK_FOR_NOTIFICATIONS })).toBeTruthy();
      await setupIsUp();
      expect(screen.queryByText("Turn on notifications?")).toBeNull();
      route.me = setUp;
      await turn("active");
      expect(await screen.findByText("Turn on notifications?")).toBeTruthy();
    });
  });

  it("finished elsewhere while setup is up over the tabs: they are let through, and Build my own goes ahead", async () => {
    const turn = heldAppState();
    const { route } = await signIn(notSetUp);
    await setupIsUp();
    route.me = setUp;
    await turn("active");
    await waitFor(() => {
      expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
    });
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("tab", { name: "What to eat" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Build my own" }));
    await looking(SHORT);
    expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
  });
});

describe("round one: the server has not answered", () => {
  // Opened again before setup was finished: the phone does not know, and the server is slow or out of reach.
  async function reopen(me: Route) {
    const server = fakeServer({ "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }), "/v1/users/me": me, "/v1/users/me/onboarding": nothingAnswered, ...fed(false) });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1, RAVI, undefined, false))} wait={noWait} lookMs={60_000} />);
    return server;
  }

  it.each([
    ["no answer in time", never],
    ["a failed answer", lost],
  ])("%s: the tabs open, and Scan food opens setup, never the meal", async (_case, me) => {
    const server = await reopen(me);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }, { timeout: NOTE_CHECK_WAIT_MS + 3000 }));
    await press("Scan food");
    await setupIsUp();
    expect(started(server)).toEqual([]);
  });

  it("a late answer that says finished lets them through, unguarded", async () => {
    const turn = heldAppState();
    const answer: { now: Route } = { now: never };
    await reopen((body) => answer.now(body));
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }, { timeout: NOTE_CHECK_WAIT_MS + 3000 }));
    await fireEvent.press(await screen.findByRole("tab", { name: "What to eat" }));
    answer.now = setUp;
    await turn("active");
    await press("Build my own");
    await looking(SHORT);
    expect(screen.queryByRole("header", { name: "Your goal" })).toBeNull();
  });
});
