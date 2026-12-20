import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { CHECK_FIRST_PICK, CURRENT_DISCLAIMER_VERSION, DISCLAIMER_WORDINGS, START_VERSION, deriveHealthFlags, missingPlanInputSchema, type OnboardingAnswers } from "@app/shared";
import { App } from "../../src/App";
import { SessionProvider, useSession } from "../../src/session/SessionProvider";
import { NAME_NEEDED, Setup, startReady } from "../../src/screens/setup/Setup";
import { ANSWER_FAILED } from "../../src/screens/setup/useHealthStep";
import { LOAD_FAILED, SAVE_FAILED } from "../../src/screens/setup/useSetupAnswers";
import { RAVI, fakeServer, kept, lost, memoryStore, profile, refusal, tokens, type Reply } from "../kit";

const extra = { copyName: "Feature 1", apiUrl: "http://localhost:3000" };
/** Before you start, given (14e-i): the mark the phone keeps once the server has said so. */
const NOTE_VERSION_SIGN_UP = START_VERSION;
const noWait = () => Promise.resolve();
const noGoogle = () => Promise.resolve({ kind: "failed" as const });
/** The distance between two ticks of a scale. */
const TICK = 12;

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

/** The api's golden person (users.onboarding.routes.test.ts), working and all. */
const PLAN = {
  restingBurnKcal: 1420,
  dailyBurnKcal: 1817,
  targetKcal: 1267,
  dailyChangeKcal: -550,
  dailyChangeKcalByPace: { gentle: -275, steady: -550, brisk: -617 },
  proteinG: 140,
  carbsG: 98,
  fatG: 35,
  plannedTargetKg: 65,
  daysToTarget: 70,
  finishDate: "2026-11-19",
  flags: [],
  workings: {
    resting: { formula: "female", weightKg: 70, heightCm: 165, age: 30, constant: -161, kcal: 1420 },
    day: { activity: "sitting", factor: 1.2, kcal: 1704 },
    training: { kcalPerKgHour: 5, weightKg: 70, trainingDays: 3, sessionMinutes: 45, kcal: 113 },
    change: { pace: "steady", kgPerWeek: 0.5, kcalPerKg: 7700, kcal: -550 },
    beforeFloorKcal: 1267,
    floorKcal: 1200,
    protein: { gPerKg: 2, weightKg: 70, referenceBmi: null, wantedG: 140, buildMuscle: false },
    fatShare: 0.25,
    carbsFloorG: 50,
    finish: { kgToMove: 5, kcalPerKg: 7700 },
  },
};

const ALL: Partial<OnboardingAnswers> = {
  weightGoal: "lose",
  age: 30,
  gender: "female",
  heightCm: 165,
  weightKg: 70,
  targetWeightKg: 65,
  pace: "steady",
  dayActivity: "sitting",
  fitnessLevel: "beginner",
  trainingDays: 3,
  sessionMinutes: 45,
  availableEquipment: ["dumbbells"],
  trainingPlaces: ["home"],
};

function missingOf(a: OnboardingAnswers): string[] {
  const moves = a.weightGoal === "lose" || a.weightGoal === "gain";
  const present: Record<string, boolean> = {
    goal: a.weightGoal !== null,
    age: a.age !== null,
    gender: a.gender !== null,
    heightCm: a.heightCm !== null,
    weightKg: a.weightKg !== null,
    targetWeightKg: !moves || a.targetWeightKg !== null,
    pace: !moves || a.pace !== null,
    dayActivity: a.dayActivity !== null,
    trainingDays: a.trainingDays !== null,
    sessionMinutes: a.sessionMinutes !== null,
  };
  return missingPlanInputSchema.options.filter((k) => present[k] !== true);
}

const SETUP = "/v1/users/me/onboarding";
const HEALTH = "/v1/users/me/health-screening";

type Stored = { hasCondition: boolean; checkFirst: "cleared" | "not_yet" | null } | null;
const screeningOf = (stored: Stored) =>
  stored === null
    ? { answered: false, hasCondition: null, checkFirst: null, safeMode: false, noCalorieCut: false, updatedAt: null }
    : { answered: true, ...stored, ...deriveHealthFlags(stored), updatedAt: "2026-10-28T09:00:00.000Z" };

// Setup starts in the phone's own units (pounds on a US phone), so each test says which phone it is.
const realOptions = new Intl.DateTimeFormat().resolvedOptions();
let phoneLanguage = "en-IN";
beforeEach(() => {
  phoneLanguage = "en-IN";
  jest.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(() => ({ ...realOptions, locale: phoneLanguage }));
});
afterEach(() => {
  jest.restoreAllMocks();
});

/** Signed in on this phone already, on Me, with setup opened from "Your plan"; or, `front`, as the
 *  app opens for somebody who has not finished setup. The stand-in keeps what each save sends;
 *  `failNext` refuses the next save. A finish is refused, as the server refuses it, while an answer
 *  setup needs is not stored, naming what is open; `invitations` are waiting. */
async function openSetup(
  start: Partial<OnboardingAnswers> = {},
  {
    health = null,
    healthLoadFails = false,
    front = false,
    invitations = [],
    units = "metric",
    unitsChosen = false,
    mePatch,
  }: {
    health?: Stored;
    healthLoadFails?: boolean;
    front?: boolean;
    invitations?: object[];
    /** The account’s units, as Settings or a first setup left them. */
    units?: string;
    /** This phone has kept a choice of units: the person's, or a first setup's. */
    unitsChosen?: boolean;
    /** The account's answer to a units save, in place of the plain one. */
    mePatch?: (body: unknown) => Reply | Promise<Reply>;
  } = {},
) {
  const held = {
    answers: { ...EMPTY, ...start },
    failNext: false,
    health,
    failHealth: false,
    /** The next health save waits until `release` is called: true lands it, false refuses it. */
    holdHealth: false,
    release: (ok: boolean): void => {
      void ok;
    },
    failHealthLoad: healthLoadFails,
  };
  const reply = (): Reply => {
    const missing = missingOf(held.answers);
    return { status: 200, body: { answers: { ...held.answers }, plan: missing.length > 0 ? null : PLAN, missing } };
  };
  const server = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/users/me": (body) =>
      body !== undefined && mePatch !== undefined
        ? mePatch(body)
        : {
      status: 200,
      body: profile(true, { ...RAVI, units: (body as { units?: string } | undefined)?.units ?? units }, held.answers.onboardingCompleted),
          },
    "/v1/orgs/invitations": () => ({ status: 200, body: { address: RAVI.email, addressProved: true, invitations } }),
    [SETUP]: (body) => {
      if (body !== undefined && held.failNext) {
        held.failNext = false;
        return refusal(400, "validation_failed", "Not saved.");
      }
      if (typeof body === "object" && body !== null && "onboardingCompleted" in body) {
        const open = [...missingOf(held.answers), ...(held.health === null ? ["health"] : [])];
        if (open.length > 0) return refusal(409, "onboarding_incomplete", "Finish setup first.", { missing: open });
      }
      if (typeof body === "object" && body !== null) Object.assign(held.answers, body);
      return reply();
    },
    [HEALTH]: (body) => {
      if (body === undefined && held.failHealthLoad) {
        held.failHealthLoad = false;
        return refusal(503, "unavailable", "Not now.");
      }
      if (body !== undefined && held.holdHealth) {
        held.holdHealth = false;
        return new Promise<Reply>((resolve) => {
          held.release = (ok) => {
            if (ok) held.health = body as Stored;
            resolve(ok ? { status: 200, body: { healthScreening: screeningOf(held.health) } } : refusal(503, "unavailable", "Not saved."));
          };
        });
      }
      if (body !== undefined) {
        if (held.failHealth) {
          held.failHealth = false;
          return refusal(503, "unavailable", "Not saved.");
        }
        held.health = body as Stored;
        if (held.health !== null) held.health = { hasCondition: held.health.hasCondition, checkFirst: held.health.checkFirst ?? null };
      }
      return { status: 200, body: { healthScreening: screeningOf(held.health) } };
    },
  });
  const keptNow = JSON.parse(kept(1, { ...RAVI, units }, NOTE_VERSION_SIGN_UP, !front)) as object;
  const store = memoryStore(JSON.stringify(unitsChosen ? { ...keptNow, unitsChosen } : keptNow));
  await render(<App extra={extra} ask={server.ask} store={store} wait={noWait} />);
  if (!front) {
    await fireEvent.press(await screen.findByRole("tab", { name: "Me" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Your plan" }));
  }
  if (front) {
    // "You're invited" comes first for an invitation waiting; Not now goes on to setup.
    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: "Not now" }) ??
          screen.queryByLabelText(/^Step \d+ of \d+$/) ??
          screen.queryByRole("tab", { name: "Dashboard" }),
      ).toBeTruthy();
    });
    const later = screen.queryByRole("button", { name: "Not now" });
    if (later !== null) await fireEvent.press(later);
    await waitFor(() => {
      expect(screen.queryByLabelText(/^Step \d+ of \d+$/) ?? screen.queryByRole("tab", { name: "Dashboard" })).toBeTruthy();
    });
  } else if (healthLoadFails) await screen.findByText(LOAD_FAILED);
  else {
    // Setup's own steps, or "Your plan" for somebody who has finished it: that has no steps to count.
    await waitFor(() => {
      expect(screen.queryByLabelText(/^Step \d+ of \d+$/) ?? screen.queryByRole("header", { name: "Your plan" })).toBeTruthy();
    });
  }
  const saves = () => server.asked.filter((one) => one.path === SETUP && one.body !== undefined).map((one) => one.body);
  const healthSaves = () => server.asked.filter((one) => one.path === HEALTH && one.body !== undefined).map((one) => one.body);
  return { server, held, saves, healthSaves, store };
}

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole("button", { name }));
const selected = (name: string | RegExp): unknown => {
  const state: unknown = screen.getByRole("button", { name }).props.accessibilityState;
  return typeof state === "object" && state !== null && "selected" in state ? state.selected : undefined;
};
const disabled = (name: string | RegExp): unknown => {
  const state: unknown = screen.getByRole("button", { name }).props.accessibilityState;
  return typeof state === "object" && state !== null && "disabled" in state ? state.disabled : undefined;
};
/** The person's own slide on a scale, let go on `row`. */
const slide = async (scale: string, row: number) => {
  const list = screen.getByTestId(`${scale} scale`);
  await fireEvent(list, "scrollBeginDrag");
  await fireEvent(list, "scrollEndDrag", { nativeEvent: { contentOffset: { x: 0, y: 0 }, velocity: { x: 2, y: 0 } } });
  await fireEvent(list, "momentumScrollEnd", { nativeEvent: { contentOffset: { x: row * TICK, y: 0 } } });
};
/** A screen reader's one step along a scale. */
const step = (scale: string, actionName: "increment" | "decrement") =>
  fireEvent(screen.getByLabelText(scale), "accessibilityAction", { nativeEvent: { actionName } });
const stepOf = (): unknown => screen.getByLabelText(/^Step \d+ of \d+$/).props.accessibilityLabel;

describe("the worst thing: nobody's plan is built on an age, height or weight they never picked", () => {
  it("About you opens with every scale Not set, and opening it saves nothing", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain" });
    expect(await screen.findByRole("header", { name: "About you" })).toBeTruthy();
    // The age is the date of birth's (14e-i): no scale for it, and with none known no line either.
    expect(screen.getAllByText("Not set")).toHaveLength(2);
    expect(screen.queryByTestId("Age scale")).toBeNull();
    expect(saves()).toEqual([]);
  });

  it("About you asks no age at all: the date of birth was already given (43b)", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain", age: 17 });
    await screen.findByRole("header", { name: "About you" });
    expect(screen.queryByText("17 years")).toBeNull();
    expect(screen.queryByText("From your date of birth")).toBeNull();
    expect(screen.queryByTestId("Age scale")).toBeNull();
    expect(saves()).toEqual([]);
  });

  it("a scale moving itself to a row picks nothing: a settle with no slide of the person's before it", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    for (const scale of ["Height", "Weight"]) {
      await fireEvent(screen.getByTestId(`${scale} scale`), "momentumScrollEnd", {
        nativeEvent: { contentOffset: { x: 40 * TICK, y: 0 } },
      });
    }
    expect(saves()).toEqual([]);
    expect(screen.getAllByText("Not set")).toHaveLength(2);
  });

  it("a units switch moves the scales and saves nothing", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    await press("Pounds, feet and inches");
    await press("Kilograms and centimetres");
    expect(saves()).toEqual([]);
  });

  it("only the person's own slide saves, the row it was let go on", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    await slide("Height", 72);
    await waitFor(() => {
      expect(saves()).toEqual([{ heightCm: 172 }]);
    });
    expect(screen.getByText("172 cm")).toBeTruthy();
  });

  it("a scale let go slowly, with no flick after it, saves the row it stopped on", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    const list = screen.getByTestId("Height scale");
    await fireEvent(list, "scrollBeginDrag");
    await fireEvent(list, "scrollEndDrag", { nativeEvent: { contentOffset: { x: 72 * TICK, y: 0 }, velocity: { x: 0, y: 0 } } });
    await waitFor(() => {
      expect(saves()).toEqual([{ heightCm: 172 }]);
    });
  });

  it("the resting row is saved only when the person moves the scale", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    await step("Weight", "increment");
    await waitFor(() => {
      expect(saves()).toEqual([{ weightKg: 70.1 }]);
    });
    expect(screen.getByText("70.1 kg")).toBeTruthy();
  });
});

// Every answer but the food ones, which setup no longer asks (14f): with the health question open, setup opens on
// Health; with it answered, on You're all set.
const BEFORE_FOOD: Partial<OnboardingAnswers> = { ...ALL };
/** You're all set's title: the last screen of setup (43b). */
const ALL_SET = /^You’re all set/;
const NOT_YET = /^Not yet\./;
const CLEARED = /^A professional has cleared me\./;

describe("THE WORST THING (43b): a Yes on Health with no Check first never reaches Start", () => {
  it("Continue stays held on Health, the steps cannot be jumped, and Start is never pressed", async () => {
    const { saves, healthSaves } = await openSetup(BEFORE_FOOD, { front: true });
    expect(await screen.findByRole("header", { name: "Health" })).toBeTruthy();
    await press("Yes");
    expect(await screen.findByText(CHECK_FIRST_PICK)).toBeTruthy();
    expect(disabled("Continue")).toBe(true);
    await press("Continue");
    expect(screen.getByRole("header", { name: "Health" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    // Back and on again: still held, and nothing about the question was saved.
    await press("Back");
    await screen.findByRole("header", { name: "Your week" });
    await press("Continue");
    await screen.findByRole("header", { name: "Health" });
    await press("Yes");
    expect(disabled("Continue")).toBe(true);
    expect(healthSaves()).toEqual([]);
    expect(saves().filter((one) => typeof one === "object" && one !== null && "onboardingCompleted" in one)).toEqual([]);
    expect(screen.queryByRole("tab", { name: "Dashboard" })).toBeNull();
  });

  it("on You're all set with the question unanswered, Start waits and says to answer it", async () => {
    function OnceSignedIn() {
      const { state } = useSession();
      return state.kind === "in" ? <Setup open at="plan" onClose={() => undefined} /> : null;
    }
    const server = fakeServer({
      "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
      [SETUP]: () => ({ status: 200, body: { answers: { ...EMPTY, ...ALL }, plan: PLAN, missing: [] } }),
      [HEALTH]: () => ({ status: 200, body: { healthScreening: screeningOf(null) } }),
    });
    await render(
      <SafeAreaProvider>
        <SessionProvider server={{ apiUrl: extra.apiUrl, ask: server.ask }} store={memoryStore(kept(1))} google={noGoogle} wait={noWait}>
          <OnceSignedIn />
        </SessionProvider>
      </SafeAreaProvider>,
    );
    expect(await screen.findByText("Before you finish, answer the health question.")).toBeTruthy();
    expect(disabled("Start")).toBe(true);
    await press("Start");
    expect(server.asked.filter((one) => one.path === SETUP && one.body !== undefined)).toEqual([]);
    await press("Go to Health");
    expect(await screen.findByRole("header", { name: "Health" })).toBeTruthy();
  });
});

describe("the worst thing: a health answer is saved exactly as the person tapped it", () => {
  it("Yes saves nothing until Check first is picked; Not yet is saved as Safe mode and the daily number is read again", async () => {
    const { healthSaves, saves, held } = await openSetup(BEFORE_FOOD);
    expect(await screen.findByRole("header", { name: "Health" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: NOT_YET })).toBeNull();
    await press("Yes");
    expect(await screen.findByText(CHECK_FIRST_PICK)).toBeTruthy();
    expect(healthSaves()).toEqual([]);
    expect(disabled("Continue")).toBe(true);
    await press(NOT_YET);
    await waitFor(() => {
      expect(healthSaves()).toEqual([{ hasCondition: true, checkFirst: "not_yet" }]);
    });
    expect(held.health).toEqual({ hasCondition: true, checkFirst: "not_yet" });
    await waitFor(() => {
      expect(saves()).toEqual([{}]);
    });
    expect(selected(NOT_YET)).toBe(true);
    expect(selected("Yes")).toBe(true);
    expect(screen.queryByText(CHECK_FIRST_PICK)).toBeNull();
  });

  it("No is saved as a no with no Check first, and cleared as cleared", async () => {
    const { healthSaves } = await openSetup(BEFORE_FOOD);
    await screen.findByRole("header", { name: "Health" });
    await press("No");
    await waitFor(() => {
      expect(healthSaves()).toEqual([{ hasCondition: false }]);
    });
    await press("Yes");
    await press(CLEARED);
    await waitFor(() => {
      expect(healthSaves()).toEqual([{ hasCondition: false }, { hasCondition: true, checkFirst: "cleared" }]);
    });
    // The same answer again sends nothing.
    await press(CLEARED);
    await press("Yes");
    expect(healthSaves()).toHaveLength(2);
  });

  it("an answer the server did not take goes back to the stored one, and says so", async () => {
    const { held } = await openSetup(BEFORE_FOOD, { health: { hasCondition: false, checkFirst: null } });
    await screen.findByRole("header", { name: ALL_SET });
    await press("Back");
    await screen.findByRole("header", { name: "Health" });
    expect(selected("No")).toBe(true);
    held.failHealth = true;
    await press("Yes");
    await press(NOT_YET);
    expect(await screen.findByText(ANSWER_FAILED)).toBeTruthy();
    expect(selected("No")).toBe(true);
    expect(selected("Yes")).toBe(false);
    expect(held.health).toEqual({ hasCondition: false, checkFirst: null });
  });

  it("a stored Not yet opens as it was left, Safe mode picked", async () => {
    await openSetup(BEFORE_FOOD, { health: { hasCondition: true, checkFirst: "not_yet" } });
    await screen.findByRole("header", { name: ALL_SET });
    await press("Back");
    await screen.findByRole("header", { name: "Health" });
    expect(selected("Yes")).toBe(true);
    expect(selected(NOT_YET)).toBe(true);
    expect(selected(CLEARED)).toBe(false);
  });
});

describe("round one: nobody leaves Health on an answer the server does not hold", () => {
  const STORED_NO = { health: { hasCondition: false, checkFirst: null } } as const;
  const onHealth = async (opts: Parameters<typeof openSetup>[1]) => {
    const set = await openSetup(BEFORE_FOOD, opts);
    await screen.findByRole("header", { name: ALL_SET });
    await press("Back");
    await screen.findByRole("header", { name: "Health" });
    return set;
  };

  it("Continue is held while an answer saves; a refused one is said under Continue and the stored No stays", async () => {
    const { held } = await onHealth({ ...STORED_NO });
    expect(disabled("Continue")).toBe(false);
    held.holdHealth = true;
    await press("Yes");
    await press(NOT_YET);
    await waitFor(() => {
      expect(disabled("Continue")).toBe(true);
    });
    expect(disabled("No")).toBe(true);
    expect(disabled("Yes")).toBe(true);
    expect(disabled(CLEARED)).toBe(true);
    held.release(false);
    expect(await screen.findByText(ANSWER_FAILED)).toBeTruthy();
    expect(selected("No")).toBe(true);
    expect(held.health).toEqual({ hasCondition: false, checkFirst: null });
    expect(screen.getByRole("header", { name: "Health" })).toBeTruthy();
  });

  it("Yes tapped over a stored No holds Continue until Check first is picked, or No is tapped again", async () => {
    const { healthSaves } = await onHealth({ ...STORED_NO });
    await press("Yes");
    expect(selected("Yes")).toBe(true);
    expect(disabled("Continue")).toBe(true);
    await press("No");
    expect(disabled("Continue")).toBe(false);
    expect(healthSaves()).toEqual([]);
    await press("Yes");
    await press(CLEARED);
    await waitFor(() => {
      expect(disabled("Continue")).toBe(false);
    });
    expect(healthSaves()).toEqual([{ hasCondition: true, checkFirst: "cleared" }]);
  });

  it("there is no box to tick: a stored No lets the person on at once (43b)", async () => {
    await openSetup(BEFORE_FOOD, { health: { hasCondition: false, checkFirst: null } });
    await screen.findByRole("header", { name: ALL_SET });
    await press("Back");
    await screen.findByRole("header", { name: "Health" });
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByText("Tick this to continue.")).toBeNull();
    expect(disabled("Continue")).toBe(false);
  });

  it("a health answer that does not load shows no screen, and Try again loads it", async () => {
    await openSetup(BEFORE_FOOD, { healthLoadFails: true });
    expect(screen.queryByLabelText(/^Step \d+ of \d+$/)).toBeNull();
    await press("Try again");
    expect(await screen.findByRole("header", { name: "Health" })).toBeTruthy();
  });
});

describe("the health note, and Food from Your plan", () => {
  it("the note is plain words with no tick and no line about what is kept; No is enough to go on to You're all set", async () => {
    await openSetup(BEFORE_FOOD);
    await screen.findByRole("header", { name: "Health" });
    expect(screen.getByText(DISCLAIMER_WORDINGS.health_step[CURRENT_DISCLAIMER_VERSION.health_step] ?? "")).toBeTruthy();
    expect(screen.queryByText(/^We keep only your answer/)).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    await press("No");
    await waitFor(() => {
      expect(disabled("Continue")).toBe(false);
    });
    // Health is setup's last question (14f): You're all set comes next, never Food.
    await press("Continue");
    expect(await screen.findByRole("header", { name: ALL_SET })).toBeTruthy();
    expect(stepOf()).toBe("Step 4 of 4");
  });

  it("Food is opened from Your plan after setup: it saves the diet and the meals a day, and comes straight back", async () => {
    const { saves } = await openSetup({ ...BEFORE_FOOD, onboardingCompleted: true }, { health: { hasCondition: false, checkFirst: null } });
    await screen.findByRole("header", { name: "Your plan" });
    await press("Answer Food");
    await screen.findByRole("header", { name: "Food" });
    // No steps to count, and the way back is open with nothing answered: no page waits on this screen.
    expect(screen.queryByLabelText(/^Step \d+ of \d+$/)).toBeNull();
    expect(disabled("Back to your plan")).toBe(false);
    await press(/^Vegetarian, eats eggs\./);
    await press("4 meals a day");
    await waitFor(() => {
      expect(saves()).toEqual([{ diet: "vegetarian_eggs" }, { mealsPerDay: 4 }]);
    });
    await press("Back to your plan");
    expect(await screen.findByRole("header", { name: "Your plan" })).toBeTruthy();
    expect(screen.getByText("Vegetarian, eats eggs · 4 meals a day")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Adjust Food" })).toBeTruthy();
  });
});

describe("setup on the phone", () => {
  it("opened from Me, it is in the units chosen in Settings, not the phone’s country’s", async () => {
    phoneLanguage = "en-US";
    await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    expect(selected("Kilograms and centimetres")).toBe(true);
  });

  it("a switch of units in setup is the account’s, as Settings’ is", async () => {
    const { server, store } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    await press("Pounds, feet and inches");
    await waitFor(() => {
      expect(server.asked.filter((a) => a.path === "/v1/users/me" && a.method === "PATCH").map((a) => a.body)).toEqual([{ units: "imperial" }]);
    });
    await waitFor(() => {
      expect((JSON.parse(store.value ?? "{}") as { user: { units: string } }).user.units).toBe("imperial");
    });
  });

  it("a first setup on a US phone opens in pounds and tells the account", async () => {
    phoneLanguage = "en-US";
    const { server } = await openSetup({ weightGoal: "maintain", age: 30 }, { front: true });
    await waitFor(() => {
      expect(server.asked.filter((a) => a.path === "/v1/users/me" && a.method === "PATCH").map((a) => a.body)).toEqual([{ units: "imperial" }]);
    });
  });

  it("in front of the tabs, an account already in pounds stays in pounds on a phone that would say kilograms", async () => {
    const { server } = await openSetup({ weightGoal: "maintain" }, { front: true, units: "imperial" });
    await screen.findByRole("header", { name: "About you" });
    expect(selected("Pounds, feet and inches")).toBe(true);
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(server.asked.filter((a) => a.path === "/v1/users/me" && a.method === "PATCH")).toEqual([]);
  });

  it("in front of the tabs, kilograms this phone already chose stay, on a US phone", async () => {
    phoneLanguage = "en-US";
    const { server } = await openSetup({ weightGoal: "maintain" }, { front: true, unitsChosen: true });
    await screen.findByRole("header", { name: "About you" });
    expect(selected("Kilograms and centimetres")).toBe(true);
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(server.asked.filter((a) => a.path === "/v1/users/me" && a.method === "PATCH")).toEqual([]);
  });

  it("a first setup's own units are kept as chosen, so the next opening does not switch them again", async () => {
    phoneLanguage = "en-US";
    const { store } = await openSetup({ weightGoal: "maintain", age: 30 }, { front: true });
    await waitFor(() => {
      expect(JSON.parse(store.value ?? "{}")).toMatchObject({ unitsChosen: true, user: { units: "imperial" } });
    });
  });

  it("a units switch the account refuses goes back to the account's units", async () => {
    const { server } = await openSetup({ weightGoal: "maintain" }, { mePatch: () => refusal(429, "rate_limited", "Too many changes.") });
    await screen.findByRole("header", { name: "About you" });
    await press("Pounds, feet and inches");
    await waitFor(() => {
      expect(server.asked.some((a) => a.path === "/v1/users/me" && a.method === "PATCH")).toBe(true);
    });
    await waitFor(() => {
      expect(selected("Kilograms and centimetres")).toBe(true);
    });
  });

  it("two quick switches: the phone keeps the last one, whatever order the answers come in", async () => {
    const waiting: (() => void)[] = [];
    const { store } = await openSetup(
      { weightGoal: "maintain" },
      {
        mePatch: (body) =>
          new Promise<Reply>((resolve) => {
            waiting.push(() => {
              resolve({ status: 200, body: profile(true, { ...RAVI, units: (body as { units: string }).units }) });
            });
          }),
      },
    );
    await screen.findByRole("header", { name: "About you" });
    await press("Pounds, feet and inches");
    await press("Kilograms and centimetres");
    await waitFor(() => {
      expect(waiting).toHaveLength(2);
    });
    await act(() => {
      waiting[1]?.();
      return new Promise<void>((resolve) => setTimeout(resolve, 20));
    });
    await act(() => {
      waiting[0]?.();
      return new Promise<void>((resolve) => setTimeout(resolve, 20));
    });
    expect(selected("Kilograms and centimetres")).toBe(true);
    expect((JSON.parse(store.value ?? "{}") as { user: { units: string } }).user.units).toBe("metric");
  });

  it("a US phone opens in pounds, and saves the pounds picked as kilograms", async () => {
    phoneLanguage = "en-US";
    const { saves } = await openSetup({ weightGoal: "maintain" }, { units: "imperial" });
    await screen.findByRole("header", { name: "About you" });
    expect(selected("Pounds, feet and inches")).toBe(true);
    await step("Weight", "increment");
    await waitFor(() => {
      expect(saves()).toEqual([{ weightKg: 69.9 }]);
    });
    expect(screen.getByText("154.1 lb")).toBeTruthy();
  });

  it("opens on About you, with Your goal on it; Continue waits for every answer there, and Back goes back", async () => {
    const { saves } = await openSetup({ age: 30 });
    expect(await screen.findByRole("header", { name: "About you" })).toBeTruthy();
    // About you, Your week, Health, You're all set (43b), whatever the goal.
    expect(stepOf()).toBe("Step 1 of 4");
    expect(screen.getByText("Your goal")).toBeTruthy();
    expect(disabled("Continue")).toBe(true);
    await press("Keep my weight");
    await press("Build muscle");
    await press("Male");
    await step("Height", "increment");
    await step("Weight", "increment");
    await waitFor(() => {
      expect(disabled("Continue")).toBe(false);
    });
    expect(stepOf()).toBe("Step 1 of 4");
    await press("Continue");
    expect(await screen.findByRole("header", { name: "Your week" })).toBeTruthy();
    // Keep asks for no target: the screen starts at the days.
    expect(screen.queryByTestId("Target weight scale")).toBeNull();
    expect(saves()).toEqual([{ weightGoal: "maintain" }, { fitnessGoals: ["muscle_gain"] }, { gender: "male" }, { heightCm: 171 }, { weightKg: 70.1 }]);
    await press("Back");
    expect(await screen.findByRole("header", { name: "About you" })).toBeTruthy();
  });

  it("an empty name box, never touched, is asked for on Continue (round one, L1)", async () => {
    const front = RAVI.email.split("@")[0] ?? "";
    await openSetup({ ...ALL, displayName: front }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: ALL_SET });
    for (let i = 0; i < 3; i += 1) await press("Back");
    await screen.findByRole("header", { name: "About you" });
    await press("Continue");
    expect(await screen.findByText(NAME_NEEDED)).toBeTruthy();
    expect(screen.getByRole("header", { name: "About you" })).toBeTruthy();
  });

  it("a name typed that is the front of the email is kept, and greets on You're all set (round one, L2)", async () => {
    const front = RAVI.email.split("@")[0] ?? "";
    const { saves } = await openSetup({ ...ALL, displayName: front }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: ALL_SET });
    for (let i = 0; i < 3; i += 1) await press("Back");
    await screen.findByRole("header", { name: "About you" });
    await fireEvent.changeText(screen.getByLabelText("Your name"), front);
    await press("Continue");
    expect(await screen.findByRole("header", { name: "Your week" })).toBeTruthy();
    await press("Continue");
    await press("Continue");
    expect(await screen.findByRole("header", { name: `You’re all set, ${front}` })).toBeTruthy();
    expect(saves()).toEqual([{ displayName: front }]);
  });

  it("Start waits for every answer, nothing open, no Yes waiting for Check first and nothing away (round one)", () => {
    const ready = { allAnswered: true, open: 0, pendingYes: false, saving: false, busy: false };
    expect(startReady(ready)).toBe(true);
    const held = [
      ["a Yes waiting for Check first", { pendingYes: true }],
      ["a screen not answered", { allAnswered: false }],
      ["an answer the server names as open", { open: 1 }],
      ["a health answer saving", { saving: true }],
      ["a save or a finish away", { busy: true }],
    ] as const;
    expect(held.filter(([, change]) => startReady({ ...ready, ...change })).map(([what]) => what)).toEqual([]);
    // And setup hands it the health step's own Yes waiting (re-check, Low): Continue holds that Yes earlier, so a screen
    // walk cannot reach it.
    const source = readFileSync(join(__dirname, "..", "..", "src", "screens", "setup", "Setup.tsx"), "utf8");
    expect(source).toMatch(/const canFinish = startReady\(\{[^}]*pendingYes: health\.pendingYes[^}]*\}\)/);
  });

  it("the name box starts empty while the name is still the front of the email (Kd, 2026-12-20)", async () => {
    await openSetup({ displayName: RAVI.email.split("@")[0] ?? "" });
    await screen.findByRole("header", { name: "About you" });
    expect(screen.getByLabelText("Your name").props.value).toBe("");
    await screen.unmount();
    await openSetup({ displayName: "Ravi" });
    await screen.findByRole("header", { name: "About you" });
    expect(screen.getByLabelText("Your name").props.value).toBe("Ravi");
  });

  it("a person who left halfway comes back to the first question still open", async () => {
    await openSetup({ ...ALL, sessionMinutes: null, dayActivity: null });
    expect(await screen.findByRole("header", { name: "Your week" })).toBeTruthy();
    expect(stepOf()).toBe("Step 2 of 4");
  });

  it("Your week asks the days, the length and the normal day, and Continue waits for all three", async () => {
    // The week answered before 14f, when the day had a screen of its own: the day is still open, here.
    const { saves } = await openSetup({ ...ALL, dayActivity: null });
    await screen.findByRole("header", { name: "Your week" });
    expect(screen.queryByRole("header", { name: "Your day" })).toBeNull();
    expect(selected("3 days a week")).toBe(true);
    expect(selected("45 minutes")).toBe(true);
    expect(screen.getByText("A normal day, not counting workouts")).toBeTruthy();
    expect(disabled("Continue")).toBe(true);
    // The examples show only under the one picked (43b).
    expect(screen.queryByText("Nursing, waiting tables, a trade.")).toBeNull();
    await press("On my feet most of the day");
    await waitFor(() => {
      expect(disabled("Continue")).toBe(false);
    });
    expect(saves()).toEqual([{ dayActivity: "active" }]);
    expect(screen.getByText("Nursing, waiting tables, a trade.")).toBeTruthy();
    expect(screen.queryByText("Desk work, driving, studying.")).toBeNull();
    // No daily number before You're all set, and no "How it's worked out" anywhere.
    expect(screen.queryByText("1,267")).toBeNull();
    expect(screen.queryByText(/How it’s worked out/)).toBeNull();
    await press("Continue");
    expect(await screen.findByRole("header", { name: "Health" })).toBeTruthy();
  });

  it("setup never asks the level, the equipment or the food: after Your week comes Health, then the plan", async () => {
    // Nothing answered that setup does not ask, and the health question still open.
    await openSetup({ ...ALL, fitnessLevel: null, availableEquipment: [], trainingPlaces: [] });
    expect(await screen.findByRole("header", { name: "Health" })).toBeTruthy();
    expect(stepOf()).toBe("Step 3 of 4");
    await press("Back");
    expect(await screen.findByRole("header", { name: "Your week" })).toBeTruthy();
    // Your target is on Your week for Lose (43b).
    expect(screen.getByTestId("Target weight scale")).toBeTruthy();
    await press("Back");
    expect(await screen.findByRole("header", { name: "About you" })).toBeTruthy();
  });

  it("You're all set shows the server's plan: the day on the plate, the week and the target, with no figure (Kd, 2026-12-21)", async () => {
    await openSetup({ ...ALL, gender: "male" }, { health: ANSWERED_NO });
    expect(await screen.findByRole("header", { name: "You’re all set, Ravi" })).toBeTruthy();
    expect(screen.getByLabelText("1,267 kcal a day")).toBeTruthy();
    expect(screen.getByText("140 g")).toBeTruthy();
    expect(screen.getByText("98 g")).toBeTruthy();
    expect(screen.getByText("35 g")).toBeTruthy();
    expect(screen.getByText("3 days a week")).toBeTruthy();
    expect(screen.getByText("45 minutes per workout")).toBeTruthy();
    expect(screen.getByText("About 0.5 kg a week")).toBeTruthy();
    expect(screen.getByText(/^70\.0/)).toBeTruthy();
    expect(screen.getByText("65.0 kg")).toBeTruthy();
    expect(screen.queryByTestId("all-set-figure")).toBeNull();
    expect(screen.getByText(DISCLAIMER_WORDINGS.plan_screen[CURRENT_DISCLAIMER_VERSION.plan_screen] ?? "")).toBeTruthy();
    // GONE (43b): the tick, the answers with Adjust, How it's worked out.
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /^Adjust / })).toBeNull();
    expect(screen.queryByText(/How it’s worked out/)).toBeNull();
    expect(disabled("Start")).toBe(false);
  });

  it("You're all set: no target for Keep; Lose shows it", async () => {
    await openSetup({ ...ALL, gender: "prefer_not_to_say", weightGoal: "maintain", targetWeightKg: null, pace: null }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: ALL_SET });
    expect(screen.queryByTestId("all-set-figure")).toBeNull();
    expect(screen.queryByText("Your target")).toBeNull();
    expect(screen.getByText("Your week")).toBeTruthy();
    await screen.unmount();
    await openSetup({ ...ALL, gender: "other" }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: ALL_SET });
    expect(screen.queryByTestId("all-set-figure")).toBeNull();
    expect(screen.getByText("Your target")).toBeTruthy();
  });

  it("Equipment, opened from Your plan after setup, asks where before what, and comes straight back", async () => {
    const { saves } = await openSetup(
      { ...ALL, availableEquipment: [], trainingPlaces: [], onboardingCompleted: true },
      { health: ANSWERED_NO },
    );
    await screen.findByRole("header", { name: "Your plan" });
    await press("Answer Equipment");
    await screen.findByRole("header", { name: "Equipment" });
    expect(screen.queryByRole("button", { name: "A gym" })).toBeNull();
    await press("Gym");
    await press("Yoga studio");
    await press("No equipment");
    await waitFor(() => {
      expect(saves()).toEqual([{ trainingPlaces: ["gym"] }, { trainingPlaces: ["gym", "yoga_studio"] }, { availableEquipment: ["none"] }]);
    });
    await press("Back to your plan");
    expect(await screen.findByRole("header", { name: "Your plan" })).toBeTruthy();
    expect(screen.getByText("Gym · Yoga studio · No equipment")).toBeTruthy();
  });

  it("Full gym ticks every piece in one press, reads as Full gym on Your plan, and pressed again clears them", async () => {
    const { saves } = await openSetup({ ...ALL, availableEquipment: [], trainingPlaces: ["gym"], onboardingCompleted: true }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: "Your plan" });
    // The place is given, so the line reads Adjust.
    await press("Adjust Equipment");
    await screen.findByRole("header", { name: "Equipment" });
    await press("Full gym: every piece below");
    await waitFor(() => {
      expect(selected("Full gym: every piece below")).toBe(true);
    });
    expect(["Dumbbells", "Barbell", "Bench", "Cable machine", "Weight machines", "Cardio machines"].map(selected)).toEqual([true, true, true, true, true, true]);
    expect(selected("No equipment")).toBe(false);
    expect(saves().at(-1)).toEqual({
      availableEquipment: ["dumbbells", "barbell", "kettlebells", "bench", "pull_up_bar", "resistance_bands", "cable_machine", "machine", "smith_machine", "jump_rope", "mat", "cardio_machines"],
    });
    await press("Back to your plan");
    expect(await screen.findByText("Gym · Full gym")).toBeTruthy();
    await press("Adjust Equipment");
    await press("Full gym: every piece below");
    await waitFor(() => {
      expect(saves().at(-1)).toEqual({ availableEquipment: [] });
    });
  });

  it("No equipment and a piece of equipment never go together", async () => {
    const { saves } = await openSetup({ ...ALL, availableEquipment: [], onboardingCompleted: true }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: "Your plan" });
    await press("Adjust Equipment");
    await screen.findByRole("header", { name: "Equipment" });
    await press("Dumbbells");
    await press("No equipment");
    await waitFor(() => {
      expect(selected("No equipment")).toBe(true);
    });
    expect(selected("Dumbbells")).toBe(false);
    expect(saves().at(-1)).toEqual({ availableEquipment: ["none"] });
  });

  it("a target under the lowest healthy weight is said as it is picked, and can still be picked", async () => {
    const { saves } = await openSetup({ ...ALL, targetWeightKg: null, pace: null, heightCm: 170, weightKg: 60 });
    await screen.findByRole("header", { name: "Your week" });
    // The scale runs from 30.0 kg, a tick a tenth: 50.0 kg is the 200th row.
    await slide("Target weight", 200);
    await waitFor(() => {
      expect(saves()).toEqual([{ targetWeightKg: 50 }]);
    });
    expect(
      await screen.findByText(
        "Your target is below the lowest healthy weight for your height, 53.5 kg. Your plan will not take you below it.",
      ),
    ).toBeTruthy();
  });

  it("a Lose weight scale ends a tenth under the current weight", async () => {
    const { saves } = await openSetup({ ...ALL, targetWeightKg: null, pace: null });
    await screen.findByRole("header", { name: "Your week" });
    await slide("Target weight", 100_000);
    await waitFor(() => {
      expect(saves()).toEqual([{ targetWeightKg: 69.9 }]);
    });
  });

  it("an answer the server did not take goes back, and says so", async () => {
    const { held } = await openSetup();
    await screen.findByRole("header", { name: "About you" });
    held.failNext = true;
    await press("Lose weight");
    expect(await screen.findByText(SAVE_FAILED)).toBeTruthy();
    await waitFor(() => {
      expect(selected("Lose weight")).toBe(false);
    });
    expect(disabled("Continue")).toBe(true);
  });

  it("a new name typed on About you is the name on Me, and kept with the sign-in", async () => {
    const { store } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    await fireEvent.changeText(screen.getByLabelText("Your name"), "  Ravi Kumar ");
    await press("Close");
    await waitFor(() => {
      expect(screen.getByText("Ravi Kumar")).toBeTruthy();
    });
    expect(store.value).toContain("Ravi Kumar");
  });

  it("Android's back leaves as the close button does: the name typed is saved, a blank one is not", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    await fireEvent.changeText(screen.getByLabelText("Your name"), "   ");
    await fireEvent(screen.getByTestId("setup"), "requestClose");
    expect(await screen.findByText("Type the name we should call you.")).toBeTruthy();
    expect(saves()).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText("Your name"), "Ravi K");
    await fireEvent(screen.getByTestId("setup"), "requestClose");
    await waitFor(() => {
      expect(saves()).toEqual([{ displayName: "Ravi K" }]);
    });
    await waitFor(() => {
      expect(screen.getByText("Ravi K")).toBeTruthy();
    });
  });

  it("a blank name is not saved, and setup says what to do", async () => {
    const { saves } = await openSetup({ weightGoal: "maintain" });
    await screen.findByRole("header", { name: "About you" });
    await fireEvent.changeText(screen.getByLabelText("Your name"), "   ");
    await press("Close");
    expect(await screen.findByText("Type the name we should call you.")).toBeTruthy();
    expect(saves()).toEqual([]);
  });
});

// ── 14c: the place step, the plan, Finish, and setup in front of the tabs ───────────────────────

const EVERYTHING: Partial<OnboardingAnswers> = { ...ALL, diet: "non_vegetarian", mealsPerDay: 3 };
const ANSWERED_NO: Stored = { hasCondition: false, checkFirst: null };
const finishes = (saves: () => unknown[]) =>
  saves().filter((one) => typeof one === "object" && one !== null && "onboardingCompleted" in one);
const LOTUS = { id: "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a", name: "Lotus Yoga", city: null, orgType: "yoga_studio" };
const IRON = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House", city: "Pune", orgType: "gym" };
const invitationFrom = (gym: { id: string; name: string; city: string | null; orgType: string }, id: string) => ({
  id,
  state: "pending",
  gym,
  canTakeMembers: true,
  notMe: false,
  yourPlan: null,
  waiver: null,
});

describe("the worst thing: nobody reaches the tabs without the health answer", () => {
  it("a person who has not finished setup opens the app on setup, never the tabs, with no way to close it", async () => {
    await openSetup({}, { front: true });
    expect(await screen.findByRole("header", { name: "About you" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Dashboard" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("a health answer the server no longer holds stops Finish there, says so, and opens the question", async () => {
    const { held, saves } = await openSetup(EVERYTHING, { front: true, health: ANSWERED_NO });
    await screen.findByRole("header", { name: ALL_SET });
    // Reset on another device after this phone read it.
    held.health = null;
    await press("Start");
    expect(await screen.findByText("Before you finish, answer the health question.")).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Dashboard" })).toBeNull();
    expect(finishes(saves)).toHaveLength(1);
    expect(held.answers.onboardingCompleted).toBe(false);
    await press("Go to Health");
    expect(await screen.findByRole("header", { name: "Health" })).toBeTruthy();
    expect(selected("No")).toBe(false);
    expect(selected("Yes")).toBe(false);
  });

  it("setup finishes on what it asks alone: no level, no equipment and no food answer holds Finish, and none is listed", async () => {
    const { held, saves } = await openSetup(
      { ...ALL, fitnessLevel: null, availableEquipment: [], trainingPlaces: [] },
      { front: true, health: ANSWERED_NO },
    );
    await screen.findByRole("header", { name: ALL_SET });
    expect(stepOf()).toBe("Step 4 of 4");
    expect(screen.queryByText(/^Before you finish/)).toBeNull();
    expect(disabled("Start")).toBe(false);
    await press("Start");
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(finishes(saves)).toEqual([{ availableEquipment: [], onboardingCompleted: true }]);
    expect(held.answers).toMatchObject({ onboardingCompleted: true, diet: null, mealsPerDay: null, fitnessLevel: null });
  });

  it("with every answer, Start finishes setup and opens the tabs, with no page after it; the phone remembers it", async () => {
    const { held, saves, store } = await openSetup(EVERYTHING, { front: true, health: ANSWERED_NO });
    await screen.findByRole("header", { name: ALL_SET });
    await press("Start");
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(finishes(saves)).toEqual([{ availableEquipment: ["dumbbells"], onboardingCompleted: true }]);
    expect(held.answers.onboardingCompleted).toBe(true);
    expect(JSON.parse(store.value ?? "")).toMatchObject({ setupDone: true });
  });
});

describe("the plan screen", () => {
  it("shows the week asked for and every answer, and Adjust goes to that answer and straight back", async () => {
    await openSetup({ ...EVERYTHING, onboardingCompleted: true }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: "Your plan" });
    expect(screen.getByText("3 workouts a week, 45 minutes each")).toBeTruthy();
    expect(screen.getByText("Beginner · Home · Dumbbells")).toBeTruthy();
    expect(screen.getByText("3 days a week · 45 minutes · Mostly sitting")).toBeTruthy();
    await press("Adjust Your week");
    expect(await screen.findByRole("header", { name: "Your week" })).toBeTruthy();
    await press("Back to your plan");
    expect(await screen.findByRole("header", { name: "Your plan" })).toBeTruthy();
  });

  it("going back to change Keep to Lose weight asks the target on Your week before Start", async () => {
    await openSetup({ ...EVERYTHING, weightGoal: "maintain", targetWeightKg: null, pace: null }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: ALL_SET });
    await press("Back");
    await screen.findByRole("header", { name: "Health" });
    await press("Back");
    await screen.findByRole("header", { name: "Your week" });
    await press("Back");
    await screen.findByRole("header", { name: "About you" });
    await press(/^Lose weight/);
    await waitFor(() => {
      expect(disabled("Continue")).toBe(false);
    });
    await press("Continue");
    expect(await screen.findByRole("header", { name: "Your week" })).toBeTruthy();
    expect(screen.getByTestId("Target weight scale")).toBeTruthy();
    expect(disabled("Continue")).toBe(true);
  });

  it("in Safe mode You're all set names no workouts and says why, in place of Your week", async () => {
    await openSetup(EVERYTHING, { health: { hasCondition: true, checkFirst: "not_yet" } });
    await screen.findByRole("header", { name: ALL_SET });
    expect(screen.queryByText("3 days a week")).toBeNull();
    expect(screen.getByText(/^Safe mode: no workout or run plans/)).toBeTruthy();
  });

  it("for somebody who finished long ago it is their plan, with Done, never Finish again", async () => {
    const { saves } = await openSetup({ ...EVERYTHING, onboardingCompleted: true }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: "Your plan" });
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    expect(screen.queryByText(/How it’s worked out/)).toBeNull();
    expect(screen.queryByLabelText(/^Step \d+ of \d+$/)).toBeNull();
    await press("Done");
    await waitFor(() => {
      expect(screen.queryByRole("header", { name: "Your plan" })).toBeNull();
    });
    expect(finishes(saves)).toEqual([]);
  });

  it("after setup it lists every answer, the ones setup never asked with Answer, and each opens its screen and comes straight back", async () => {
    const { saves } = await openSetup(
      { ...ALL, fitnessLevel: null, availableEquipment: [], trainingPlaces: [], onboardingCompleted: true },
      { health: ANSWERED_NO },
    );
    await screen.findByRole("header", { name: "Your plan" });
    for (const asked of ["Your goal", "About you", "Your target", "Your week", "Health"]) {
      expect(screen.getByRole("button", { name: `Adjust ${asked}` })).toBeTruthy();
    }
    expect(screen.getAllByText("Not answered")).toHaveLength(3);
    for (const [later, question] of [["Your training", "How fit do you feel?"], ["Equipment", "Where do you train?"], ["Food", "How do you eat?"]] as const) {
      await press(`Answer ${later}`);
      expect(await screen.findByRole("header", { name: later })).toBeTruthy();
      expect(screen.getByText(question)).toBeTruthy();
      // Left with nothing answered: the way back is open, by the button and by the arrow.
      expect(disabled("Back to your plan")).toBe(false);
      await press(later === "Equipment" ? "Back" : "Back to your plan");
      expect(await screen.findByRole("header", { name: "Your plan" })).toBeTruthy();
    }
    expect(saves()).toEqual([]);
    // An answer given there is on the list at once, and its line turns to Adjust.
    await press("Answer Your training");
    await press(/^Intermediate\./);
    await press("Back to your plan");
    expect(await screen.findByRole("button", { name: "Adjust Your training" })).toBeTruthy();
    // On its own line, and under Your workouts, which names the level once there is one.
    expect(screen.getAllByText("Intermediate")).toHaveLength(2);
    expect(saves()).toEqual([{ fitnessLevel: "intermediate" }]);
  });

  it("each screen opens at its own top: the list's scroll is never carried into the screen it opens", async () => {
    await openSetup({ ...EVERYTHING, onboardingCompleted: true }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: "Your plan" });
    const list = screen.getByTestId("setup-plan");
    await fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y: 900 }, contentSize: { height: 2400, width: 400 }, layoutMeasurement: { height: 800, width: 400 } } });
    await press("Adjust Equipment");
    await screen.findByRole("header", { name: "Equipment" });
    // A new scroll, not the list's own moved on to other words.
    expect(screen.getByTestId("setup-equipment") === list).toBe(false);
    await press("Back to your plan");
    await screen.findByRole("header", { name: "Your plan" });
    expect(screen.getByTestId("setup-plan") === list).toBe(false);
  });

  it("after setup an answer setup asks still waits to be answered before it is left by the button", async () => {
    await openSetup({ ...EVERYTHING, onboardingCompleted: true }, { health: ANSWERED_NO });
    await screen.findByRole("header", { name: "Your plan" });
    await press("Adjust Health");
    await screen.findByRole("header", { name: "Health" });
    await press("Yes");
    expect(disabled("Back to your plan")).toBe(true);
    await press("No");
    expect(disabled("Back to your plan")).toBe(false);
  });
});

describe("the place step", () => {
  it("is asked only while an invitation is waiting (Not now on You’re invited), named for the place that sent it", async () => {
    await openSetup(EVERYTHING, {
      front: true,
      health: ANSWERED_NO,
      invitations: [invitationFrom(LOTUS, "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e")],
    });
    await screen.findByRole("header", { name: ALL_SET });
    expect(stepOf()).toBe("Step 5 of 5");
    await press("Back");
    expect(await screen.findByRole("header", { name: "Your yoga studio" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View invitation from Lotus Yoga" })).toBeTruthy();
    expect(disabled("Continue")).toBe(false);
  });

  it("two kinds of place are where you train", async () => {
    await openSetup(EVERYTHING, {
      front: true,
      health: ANSWERED_NO,
      invitations: [invitationFrom(LOTUS, "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e"), invitationFrom(IRON, "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d")],
    });
    await screen.findByRole("header", { name: ALL_SET });
    await press("Back");
    expect(await screen.findByRole("header", { name: "Where you train" })).toBeTruthy();
  });
});

describe("setup in front of the tabs", () => {
  it("Sign out asks first, and Cancel keeps the person where they were", async () => {
    const { store } = await openSetup({}, { front: true });
    await screen.findByRole("header", { name: "About you" });
    await press("Sign out");
    expect(screen.getByText("Sign out?")).toBeTruthy();
    await press("Cancel");
    expect(screen.queryByText("Sign out?")).toBeNull();
    expect(store.value).not.toBeNull();
  });

  it("a person who finished in the browser goes straight to the tabs, and the phone remembers it", async () => {
    const { store } = await openSetup({ ...EVERYTHING, onboardingCompleted: true }, { front: true });
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(JSON.parse(store.value ?? "")).toMatchObject({ setupDone: true });
  });
});

describe("round one's gaps", () => {
  it("in front of the tabs, Android's back on the first screen leaves nobody on the tabs", async () => {
    await openSetup({}, { front: true });
    await screen.findByRole("header", { name: "About you" });
    await fireEvent(screen.getByTestId("setup"), "requestClose");
    expect(screen.getByRole("header", { name: "About you" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Dashboard" })).toBeNull();
  });
});

describe("the setup gate's answers", () => {
  /** The app opened for a person not known to be set up, the profile route as each test says; the
   *  app's coming back to the front is called by hand. */
  async function openGate(profileRoute: () => Reply | Promise<Reply>) {
    const listeners: ((state: string) => void)[] = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      listeners.push(handler as (state: string) => void);
      return { remove: () => undefined };
    });
    const route = { now: profileRoute };
    const server = fakeServer({
      "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
      "/v1/users/me": () => route.now(),
      [SETUP]: () => ({ status: 200, body: { answers: EMPTY, plan: null, missing: missingOf(EMPTY) } }),
    });
    const store = memoryStore(kept(1, RAVI, NOTE_VERSION_SIGN_UP, false));
    await render(<App extra={extra} ask={server.ask} store={store} wait={noWait} />);
    return {
      route,
      store,
      front: async () => {
        await act(async () => {
          for (const one of listeners) one("active");
          await new Promise((resolve) => setTimeout(resolve, 20));
        });
      },
    };
  }
  const notSetUp = () => ({ status: 200, body: profile(true, RAVI, false) });
  const setUp = () => ({ status: 200, body: profile(true, RAVI, true) });

  it("with no answer the tabs open, and coming back to the front with 'not finished' puts setup in front", async () => {
    const gate = await openGate(lost);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    gate.route.now = notSetUp;
    await gate.front();
    expect(await screen.findByRole("header", { name: "About you" })).toBeTruthy();
  });

  it("finished in the browser while setup is open: coming back to the front lets them through, and the phone keeps it", async () => {
    const gate = await openGate(notSetUp);
    expect(await screen.findByRole("header", { name: "About you" })).toBeTruthy();
    gate.route.now = setUp;
    await gate.front();
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    expect(JSON.parse(gate.store.value ?? "")).toMatchObject({ setupDone: true });
  });

  it("a person the phone knows is set up is not asked again", async () => {
    // The profile says not set up; asked, the gate would put setup in front.
    const server = fakeServer({
      "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
      "/v1/users/me": notSetUp,
    });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} />);
    expect(await screen.findByRole("tab", { name: "Dashboard" })).toBeTruthy();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByRole("header", { name: "About you" })).toBeNull();
  });
});
