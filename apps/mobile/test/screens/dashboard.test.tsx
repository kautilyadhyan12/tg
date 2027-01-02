import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState, Dimensions, StyleSheet, type AppStateStatus, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RUNS_A_DAY_MOST } from "@app/shared";
import { App } from "../../src/App";
import { DASHBOARD_READS } from "../../src/screens/Dashboard";
import { dayWords, weekOf } from "../../src/screens/dashboard/words";
import { SEND_AGAIN_MS } from "../../src/screens/food/MealOutbox";
import type { Ask } from "../../src/session/calls";
import { goal } from "../goalFixture";
import { RAVI, fakeServer, isClockWords, kept, memoryStore, never, profile, refusal, tokens, type Reply, type Route } from "../kit";

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const today = weekOf(new Date()).find((day) => day.today)?.key ?? "";
const MONDAY = weekOf(new Date())[0]?.key ?? "";

const ok = (body: unknown) => (): Reply => ({ status: 200, body });

const gamification = (more: object = {}) => ({
  streak: { current: 12, longest: 20, freezesAvailable: 3, thisWeek: true, freezeLastWeek: false },
  week: { weekStart: MONDAY, trainingDays: 1, days: [today], plannedDays: null, perfect: false },
  xp: { total: 1240, level: 7, xpInLevel: 240, xpForNext: 300, progressPct: 80, nextLevelAt: 1300 },
  achievements: [
    { code: "first_workout", earnedAt: "2026-10-01T10:00:00.000Z" },
    { code: "streak_7", earnedAt: "2026-10-20T10:00:00.000Z" },
  ],
  safeMode: false,
  ...more,
});
const challenge = (code: string, measure: string, target: number, current: number, more: object = {}) => ({
  code,
  measure,
  difficulty: "easy",
  target,
  current,
  done: current >= target,
  xp: 50,
  held: null,
  ...more,
});
const challenges = {
  weekStart: "2026-10-26",
  weekEnd: "2026-11-01",
  challenges: [
    challenge("train_days_3", "training_days", 3, 1),
    challenge("burn_kcal_1500", "kcal_burned", 1500, 1500),
    challenge("train_minutes_120", "training_minutes", 120, 30, { held: { code: "safe_mode" } }),
  ],
  xpThisWeek: 50,
};
const workoutRow = (id: string, startedAt: string) => ({
  id,
  startedAt,
  platform: "android",
  setsCount: 4,
  totalReps: 40,
  avgFormScore: 91,
  durationMs: 42 * 60_000,
  kcalPoint: 348,
  kcalCalcVersion: 1,
  qualityFlags: [],
});
const page = (items: unknown[], hasAnyWorkouts: boolean) => ({ items, nextCursor: null, limitedToDays: 90, hasAnyWorkouts });
const list = (items: unknown[]) => ({ items, nextCursor: null });
const runRow = (id: string, startedAt: string, name: string) => ({
  id,
  startedAt,
  durationS: 31 * 60,
  distanceM: 5230,
  routeName: null,
  kcalPoint: 310,
  source: "mobile",
  name,
  day: startedAt.slice(0, 10),
  elapsedS: 31 * 60,
  climbM: null,
  shape: null,
});
const runs = (items: unknown[]) => ({ items, nextCursor: null, months: [], total: { runs: items.length, distanceM: 5230 * items.length } });
const mealRow = (id: string, takenAt: string, mealName: string | null) => ({
  id,
  takenAt,
  mealType: "lunch",
  mealName,
  items: [],
  totals: { kcalPoint: 540, kcalLow: 480, kcalHigh: 600, proteinG: 30, carbsG: 60, fatG: 18 },
  confirmed: true,
  origin: "photo",
  portionSource: "default",
  nutritionSources: [],
  calcVersion: 1,
  itemsVersion: "v1",
});
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

/** Today's first row, once the week has come. */
const TRAINED = "1h trained";

/** A person with a few weeks of training. */
const trained: Record<string, Route> = {
  "/v1/gamification/me": ok(gamification()),
  "/v1/progress/trend": ok({ points: [{ date: today, kcal: 348, workouts: 2, durationMs: 3_600_000 }], runDays: [], limitedToDays: 90 }),
  "/v1/gamification/challenges": ok(challenges),
  "/v1/nutrition/suggestions": ok({ status: "needs_plan" }),
  "/v1/workouts": ok(page([workoutRow("1b6f0a3e-2c4d-4e5f-8a9b-0c1d2e3f4a5b", hoursAgo(1))], true)),
  "/v1/geo/runs": ok(runs([runRow("5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a", hoursAgo(30), "Evening run")])),
  "/v1/nutrition/meals": ok(list([mealRow("6e5d4c3b-2a1f-4e0d-9c8b-7a6f5e4d3c2b", hoursAgo(3), null)])),
  "/v1/goals": ok({ goals: [goal({ kind: "training_days", period: "week", target: 4, current: 2 })], max: 30 }),
};
const nothingElse = { "/v1/geo/runs": ok(runs([])), "/v1/nutrition/meals": ok(list([])) };

async function openApp(routes: Record<string, Route>, ask?: Ask) {
  const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), ...routes });
  await render(<App extra={extra} ask={ask ?? server.ask} store={memoryStore(kept(1))} wait={noWait} />);
  return server;
}

const label = (name: string) => screen.queryAllByLabelText(new RegExp(`^${name}`));

describe("the worst thing: a 30-week streak never reads 0 while it loads (31h)", () => {
  it("while the streak is coming no 0 and no dash is shown, a soft bar is; once it comes, 30", async () => {
    let answer: (() => void) | null = null;
    const slow: Route = () =>
      new Promise<Reply>((done) => {
        answer = () => {
          done({ status: 200, body: gamification({ streak: { current: 30, longest: 30, freezesAvailable: 2, thisWeek: true, freezeLastWeek: false } }) });
        };
      });
    await openApp({ ...trained, "/v1/gamification/me": slow });
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    const streak = screen.getByLabelText("week streak, loading");
    expect(within(streak).getByTestId("soft-bar")).toBeTruthy();
    expect(within(streak).queryByText("0")).toBeNull();
    expect(screen.queryByText("–")).toBeNull();
    expect(screen.queryByText(/^Level \d/)).toBeNull();
    await act(async () => {
      answer?.();
      await Promise.resolve();
    });
    expect(await screen.findByLabelText("30 week streak")).toBeTruthy();
    expect(screen.getByLabelText("2 freezes left")).toBeTruthy();
  });

  it("somebody who has done nothing yet reads 0, never a dash or a soft bar", async () => {
    const none = {
      "/v1/gamification/me": ok({ streak: { current: 0, longest: 0, freezesAvailable: 0, thisWeek: false, freezeLastWeek: false }, week: { weekStart: MONDAY, trainingDays: 0, days: [], plannedDays: null, perfect: false }, xp: { total: 0, level: 1, xpInLevel: 0, xpForNext: 100, progressPct: 0, nextLevelAt: 100 }, achievements: [], safeMode: false }),
      "/v1/progress/trend": ok({ points: [], runDays: [], limitedToDays: 90 }),
      "/v1/gamification/challenges": ok({ ...challenges, challenges: [challenge("train_days_3", "training_days", 3, 0)], xpThisWeek: 0 }),
      "/v1/workouts": ok(page([], false)),
      "/v1/goals": ok({ goals: [], max: 30 }),
      "/v1/orgs/mine": ok({ orgs: [], formerOrgs: [] }),
      ...nothingElse,
    };
    await openApp(none);
    expect(await screen.findByText("Level 1 · 0/100 XP to Level 2")).toBeTruthy();
    expect(screen.getByLabelText("0 this week")).toBeTruthy();
    expect(screen.getByLabelText("0 week streak")).toBeTruthy();
    expect(screen.getByLabelText("0 freezes left")).toBeTruthy();
    expect(screen.getByText("0 of 7 days active")).toBeTruthy();
    expect(screen.getByLabelText("0 kcal burned")).toBeTruthy();
    expect(screen.getByLabelText("0 min trained")).toBeTruthy();
    expect(await screen.findByLabelText("0 kcal eaten")).toBeTruthy();
    expect(screen.queryByText("–")).toBeNull();
    await waitFor(() => {
      expect(screen.queryAllByTestId("soft-bar")).toHaveLength(0);
    });
  });
});

// 43h, THE WORST THING THIS JOB COULD DO TO A REAL PERSON: show them less than they ate as what they ate today. A meal with no
// numbers yet, a meal this app version cannot read, or yesterday's meals taken for today's. That comes first.
describe("the worst thing (43h): never less than was eaten, and never yesterday's, as today's calories", () => {
  /** An hour of the phone's own day, `back` days ago. */
  const atHour = (back: number, hour: number, minute = 0) => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - back, hour, minute).toISOString();
  };
  const ate = (id: string, takenAt: string, kcalPoint: number) => ({ ...mealRow(id, takenAt, null), totals: { kcalPoint, kcalLow: kcalPoint, kcalHigh: kcalPoint, proteinG: 30, carbsG: 60, fatG: 18 } });
  const ONE = ate("6e5d4c3b-2a1f-4e0d-9c8b-7a6f5e4d3c2b", atHour(0, 0, 1), 540);
  const TWO = ate("7f6e5d4c-3b2a-4f1e-8d9c-8b7a6f5e4d3c", atHour(0, 0, 0), 700);
  const LAST_NIGHT = ate("8a7f6e5d-4c3b-4a2f-9e0d-9c8b7a6f5e4d", atHour(1, 23, 59), 900);
  const targets = { kcal: 2100, bmr: 1600, tdee: 2100, proteinG: 120, carbsG: 250, fatG: 70, noCalorieCut: false };
  const daily = ok({ targets, missing: [], targetWrongSide: false, source: "app", appTargets: targets, own: null, ownHeld: null });
  /** How many of the plate's three parts have food drawn on them. */
  const foodOnPlate = (): number => {
    let on = 0;
    const walk = (node: unknown, inside: boolean): void => {
      if (Array.isArray(node)) { for (const one of node) walk(one, inside); return; }
      if (node === null || typeof node !== "object") return;
      const { type, props, children } = node as { type: string; props: { testID?: string }; children: unknown };
      const here = inside || props.testID === "today-numbers";
      if (here && type === "RNSVGImage") on += 1;
      walk(children, here);
    };
    walk(screen.toJSON(), false);
    return on;
  };
  const fed = (items: unknown[], more: Record<string, Route> = {}) => openApp({ ...trained, "/v1/nutrition/targets": daily, "/v1/nutrition/meals": ok(list(items)), ...more });

  it("today's meals added up, against the day's number; a meal of a minute before midnight is yesterday's", async () => {
    await fed([ONE, TWO, LAST_NIGHT]);
    expect(await screen.findByLabelText("1,240 kcal eaten of 2,100")).toBeTruthy();
    expect(screen.getByText("1,240")).toBeTruthy();
    // The plate itself fills with it: chicken, quinoa and avocado (round one, T1).
    expect(foodOnPlate()).toBe(3);
    expect(screen.queryByText("2,140")).toBeNull();
  });

  it("only yesterday's meals: nothing eaten today, a true 0", async () => {
    await fed([LAST_NIGHT]);
    expect(await screen.findByLabelText("0 kcal eaten of 2,100")).toBeTruthy();
  });

  it("a meal logged with no signal, whose numbers have not come: –, never the other meal's calories alone", async () => {
    const id = "9b8a7f6e-5d4c-4b3a-8f1e-0d9c8b7a6f5e";
    let onPhone = JSON.stringify({
      version: 1,
      entries: [{ kind: "save", meal: { id, body: { id, mealName: "Oats, rolled", takenAt: atHour(0, 0, 2), items: [{ canonical: "oats_rolled", grams: 80 }] }, items: null, totals: null, tried: false } }],
    });
    const mealStore = () => ({
      read: () => Promise.resolve(onPhone),
      write: (text: string) => {
        onPhone = text;
        return Promise.resolve();
      },
    });
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      ...trained,
      "/v1/nutrition/targets": daily,
      "/v1/nutrition/meals": (body) => (body === undefined ? { status: 200, body: list([ONE]) } : refusal(503, "unavailable", "Down")),
    });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={mealStore} />);
    expect(await screen.findByLabelText("Calories eaten, not known. A meal isn’t sent yet")).toBeTruthy();
    const numbers = within(screen.getByTestId("today-numbers"));
    expect(numbers.getByText("–")).toBeTruthy();
    expect(numbers.queryByText("540")).toBeNull();
    // Said in words too, beside what else waits, and never drawn on the plate.
    expect(numbers.getByText("A meal isn’t sent yet")).toBeTruthy();
    expect(screen.getByText("1 waiting to send")).toBeTruthy();
    expect(foodOnPlate()).toBe(0);
  });

  it("a meal of today this app version cannot read: –, never the rest alone", async () => {
    await fed([ONE, { ...TWO, mealType: "brunch" }]);
    expect(await screen.findByLabelText("Calories eaten, not known. A meal can’t be shown")).toBeTruthy();
    expect(within(screen.getByTestId("today-numbers")).queryByText("540")).toBeNull();
  });

  it("the meals couldn’t be read: it says so, never 0, and Try again brings the number", async () => {
    let up = false;
    await fed([ONE], { "/v1/nutrition/meals": () => (up ? { status: 200, body: list([ONE]) } : refusal(503, "unavailable", "Down")) });
    expect(await screen.findByLabelText("Calories eaten, couldn’t load")).toBeTruthy();
    expect(screen.queryByLabelText(/^0 kcal eaten/)).toBeNull();
    up = true;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("540 kcal eaten of 2,100")).toBeTruthy();
    expect(screen.queryByText("Some of your numbers couldn’t load.")).toBeNull();
  });

  it("the meals still coming: loading, never 0", async () => {
    await fed([ONE], { "/v1/nutrition/meals": never });
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    expect(screen.getByLabelText("Calories eaten, loading")).toBeTruthy();
    expect(screen.queryByLabelText(/kcal eaten/)).toBeNull();
  });

  it("no daily number yet, or one that couldn’t be read: what was eaten, and no “of”", async () => {
    await fed([ONE], { "/v1/nutrition/targets": () => refusal(503, "unavailable", "Down") });
    expect(await screen.findByLabelText("540 kcal eaten")).toBeTruthy();
    expect(screen.queryByText(/kcal eaten of/)).toBeNull();
  });

  // Round one, H1: Food and the Dashboard each read the day. The meal just sent was let go once Food's read had it, whatever
  // the Dashboard's did, so a lost or slow read of the Dashboard's own left the older, smaller number with nothing said.
  describe("a meal sent from the phone, and Food's own read of the day has it", () => {
    const NEW = "9b8a7f6e-5d4c-4b3a-8f1e-0d9c8b7a6f5e";
    const phoneHolds = () => {
      let text = JSON.stringify({
        version: 1,
        entries: [{ kind: "save", meal: { id: NEW, body: { id: NEW, mealName: "Oats, rolled", takenAt: atHour(0, 0, 2), items: [{ canonical: "oats_rolled", grams: 80 }] }, items: null, totals: null, tried: false } }],
      });
      return () => ({
        read: () => Promise.resolve(text),
        write: (next: string) => {
          text = next;
          return Promise.resolve();
        },
      });
    };
    /** The server: the meal is taken once `take` is set. Every read of the whole day begun after that is answered by `later`,
     *  told how many came before it. */
    const sends = async (later: (nth: number) => Reply | Promise<Reply>) => {
      const saved = ate(NEW, atHour(0, 0, 2), 307);
      const state = { take: false, taken: false, reads: 0 };
      const server = fakeServer({
        "/v1/auth/refresh": ok({ tokens: tokens(2) }),
        ...trained,
        "/v1/nutrition/targets": daily,
        "/v1/nutrition/meals": (body, search) => {
          if (body !== undefined) {
            if (!state.take) return refusal(503, "unavailable", "Down");
            state.taken = true;
            return { status: 201, body: { meal: saved } };
          }
          if (!state.taken || search === "?limit=3") return { status: 200, body: list(state.taken ? [saved, ONE] : [ONE]) };
          state.reads += 1;
          return later(state.reads);
        },
      });
      // Sent by the app's own round of what waits, every 15 seconds, and nothing else: the app coming back would read the day
      // again by itself and hide a page that does not read after a send (T3).
      const rounds = jest.spyOn(global, "setInterval");
      await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={phoneHolds()} />);
      expect(await screen.findByLabelText(/^Calories eaten, not known/)).toBeTruthy();
      // Food opened once, so it reads the day too; then back on the Dashboard.
      await fireEvent.press(screen.getByRole("tab", { name: "Food" }));
      expect(await screen.findByText("Fuel Your Training")).toBeTruthy();
      await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
      await screen.findByLabelText(/^Calories eaten, not known/);
      state.take = true;
      await act(async () => {
        for (const [round, every] of [...rounds.mock.calls]) if (every === SEND_AGAIN_MS) round();
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(state.taken).toBe(true);
      });
      /** The reads of the whole day asked for once the server had taken the meal. */
      const after = () => {
        const at = server.asked.map((one) => one.method === "POST" && one.path === "/v1/nutrition/meals").lastIndexOf(true);
        return server.asked.slice(at + 1).filter((one) => one.path === "/v1/nutrition/meals" && one.search === "?limit=100").length;
      };
      return { state, after };
    };
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it("both reads answered: the meal is in", async () => {
      const whole = { status: 200, body: list([ate(NEW, atHour(0, 0, 2), 307), ONE]) };
      const { after } = await sends(() => whole);
      expect(await screen.findByLabelText("847 kcal eaten of 2,100")).toBeTruthy();
      // Food and the Dashboard each read the day again, by themselves (T3).
      await waitFor(() => {
        expect(after()).toBe(2);
      });
    });

    it.each([
      ["lost", (): Reply => refusal(503, "unavailable", "Down")],
      ["slow", () => new Promise<Reply>(() => undefined)],
    ] as const)("one page's read answers and the other's is %s: the Dashboard never goes back to the smaller number", async (_, other) => {
      const whole = { status: 200, body: list([ate(NEW, atHour(0, 0, 2), 307), ONE]) };
      for (const answered of [0, 1]) {
        const { state } = await sends((nth) => (nth % 2 === answered ? whole : other()));
        await waitFor(() => {
          expect(state.reads).toBeGreaterThanOrEqual(2);
        });
        await act(async () => {
          await new Promise((done) => setTimeout(done, 50));
        });
        expect(screen.queryByLabelText("540 kcal eaten of 2,100")).toBeNull();
        expect(await screen.findByLabelText("847 kcal eaten of 2,100")).toBeTruthy();
        await screen.unmount();
      }
    });
  });

  it("somebody without KWAZO Pro sees the number Food shows them", async () => {
    await fed([ONE], { "/v1/entitlements/me": ok({ entitlements: { pro_features: false }, source: "free" }) });
    expect(await screen.findByTestId("pro-teaser-eat")).toBeTruthy();
    expect(await screen.findByLabelText("540 kcal eaten of 2,100")).toBeTruthy();
  });

  // Round one, L3: the plate opens the place where its meals are, today's, whatever day Food was left on.
  it("pressing the plate opens today's meals on Food", async () => {
    await fed([ONE]);
    await screen.findByLabelText("540 kcal eaten of 2,100");
    await fireEvent.press(screen.getByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Previous day" }));
    expect(screen.queryByText("Today’s Macros")).toBeNull();
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    await fireEvent.press(await screen.findByRole("button", { name: "540 kcal eaten of 2,100" }));
    expect(screen.getByRole("tab", { name: "Food" }).props.accessibilityState).toEqual({ selected: true });
    expect(await screen.findByText("Today’s Macros")).toBeTruthy();
  });

  // The re-check's N3: only a refusal of today's holds today's number back; one kept with no time of its own still does.
  it.each([
    ["last week's meal", atHour(7, 12), "540 kcal eaten of 2,100"],
    ["a meal of today", atHour(0, 0, 1), "Calories eaten, not known. Something wasn’t saved"],
    ["a meal whose day was not kept", null, "Calories eaten, not known. Something wasn’t saved"],
  ])("a refused change to %s", async (_, takenAt, says) => {
    const text = JSON.stringify({ version: 1, entries: [], refused: [{ id: "9b8a7f6e-5d4c-4b3a-8f1e-0d9c8b7a6f5e", name: "Your change to Oats", message: "Open the meal and make the change again.", ...(takenAt === null ? {} : { takenAt }) }] });
    const mealStore = () => ({ read: () => Promise.resolve(text), write: () => Promise.resolve() });
    const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), ...trained, "/v1/nutrition/targets": daily, "/v1/nutrition/meals": ok(list([ONE])) });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={mealStore} />);
    expect(await screen.findByLabelText(says)).toBeTruthy();
  });

  // Round one, L2: a meal the server would not save left the number, which then read as all that was eaten.
  it("a meal the server would not save: no number and the words, until the person has read so on Food", async () => {
    const id = "9b8a7f6e-5d4c-4b3a-8f1e-0d9c8b7a6f5e";
    let text = JSON.stringify({ version: 1, entries: [{ kind: "save", meal: { id, body: { id, mealName: "Oats, rolled", takenAt: atHour(0, 0, 2), items: [{ canonical: "oats_rolled", grams: 80 }] }, items: null, totals: null, tried: false } }] });
    const mealStore = () => ({ read: () => Promise.resolve(text), write: (next: string) => { text = next; return Promise.resolve(); } });
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      ...trained,
      "/v1/nutrition/targets": daily,
      "/v1/nutrition/meals": (body) => (body === undefined ? { status: 200, body: list([ONE]) } : refusal(422, "validation_error", "No.")),
    });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={mealStore} />);
    const plate = await screen.findByRole("button", { name: "Calories eaten, not known. Something wasn’t saved" });
    expect(within(screen.getByTestId("today-numbers")).queryByText("540")).toBeNull();
    await fireEvent.press(plate);
    expect(await screen.findByText(/^Oats, rolled wasn’t saved\./)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "OK" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    expect(await screen.findByLabelText("540 kcal eaten of 2,100")).toBeTruthy();
  });
});

describe("Your Rank's read", () => {
  it("a board that could not be read stops being said once the person has no gym", async () => {
    const gym = { id: "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f", name: "Iron House", city: null, orgType: "gym", clockFormat: "12h", slug: "iron-house", timezone: "Asia/Kolkata", locale: "en", currencyDisplay: "INR", status: "active", staffRole: null, isMember: true, joinedAt: "2026-10-01T00:00:00.000Z" };
    let member = true;
    await openApp({
      ...trained,
      "/v1/orgs/mine": () => ({ status: 200, body: { orgs: member ? [gym] : [], formerOrgs: [] } }),
      [`/v1/orgs/${gym.id}/leaderboard`]: () => {
        throw new TypeError("Network request failed");
      },
    });
    expect(await screen.findByText("Some of your numbers couldn’t load.")).toBeTruthy();
    member = false;
    const [first, , second] = await screen.findAllByRole("tab");
    if (first === undefined || second === undefined) throw new Error("no tabs");
    await fireEvent.press(second);
    await fireEvent.press(first);
    await waitFor(() => {
      expect(screen.queryByText("Some of your numbers couldn’t load.")).toBeNull();
    });
    // No gym, and the worldwide board waits: no Your Rank box at all.
    expect(screen.queryByText("Your Rank")).toBeNull();
    expect(screen.queryByText("Coming soon")).toBeNull();
  });
});

describe("the worst thing: nobody else's numbers on this person's Dashboard", () => {
  it("a reply to the person who signed out never lands on the next person's Dashboard", async () => {
    const ASHA = { ...RAVI, id: "2c9e7d41-5a3b-4f6e-8d2c-1b0a9f8e7d6c", email: "asha@example.com", displayName: "Asha" };
    // Ravi's reads hang until the test lets them go, with Ravi's own numbers; Asha's answer at once.
    const held: (() => void)[] = [];
    const server = fakeServer({
      "/v1/auth/refresh": ok({ tokens: tokens(2) }),
      "/v1/auth/logout": ok({}),
      "/v1/auth/code/send": ok({ message: "Sent.", resendAfterSeconds: 60, expiresInSeconds: 600 }),
      "/v1/auth/code/verify": ok({ user: ASHA, isNewAccount: false, tokens: tokens(7) }),
      "/v1/users/me": ok(profile(true, ASHA)),
    });
    const ravis: Record<string, unknown> = {
      "/v1/progress/trend": { points: [{ date: today, kcal: 98765, workouts: 999, durationMs: 60_000 }], runDays: [], limitedToDays: 90 },
      "/v1/gamification/me": gamification({ xp: { total: 55555, level: 42, xpInLevel: 1, xpForNext: 2, progressPct: 50, nextLevelAt: 3 } }),
      "/v1/workouts": page([workoutRow("9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", "2026-01-05T10:00:00.000Z")], true),
      "/v1/geo/runs": runs([runRow("8b7a6f5e-4d3c-4b2a-9f0e-1d2c3b4a5f6e", "2026-01-06T07:00:00.000Z", "Ravi's canal loop")]),
      "/v1/nutrition/meals": list([mealRow("9c8b7a6f-5e4d-4c3b-8a2f-1e0d9c8b7a6f", "2026-01-06T13:00:00.000Z", "Ravi's thali"), { ...mealRow("0d9c8b7a-6f5e-4d4c-8b3a-2f1e0d9c8b7a", new Date().toISOString(), "Ravi's dosa"), totals: { kcalPoint: 777, kcalLow: 777, kcalHigh: 777, proteinG: 1, carbsG: 1, fatG: 1 } }]),
    };
    const ashas: Record<string, unknown> = {
      "/v1/gamification/me": gamification({ achievements: [] }),
      "/v1/progress/trend": { points: [{ date: today, kcal: 410, workouts: 3, durationMs: 90 * 60_000 }], runDays: [], limitedToDays: 90 },
      "/v1/gamification/challenges": challenges,
      "/v1/workouts": page([], false),
      "/v1/geo/runs": runs([]),
      "/v1/nutrition/meals": list([]),
    };
    const ask: Ask = async (url, init) => {
      const path = new URL(url).pathname;
      const as = init.headers?.authorization;
      if (as === "Bearer access-2" && path in ravis) {
        await new Promise<void>((resolve) => held.push(resolve));
        return { ok: true, status: 200, json: () => Promise.resolve(ravis[path]) };
      }
      if (as === "Bearer access-7" && path in ashas) return { ok: true, status: 200, json: () => Promise.resolve(ashas[path]) };
      return server.ask(url, init);
    };
    await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={noWait} />);
    expect(await screen.findByRole("header", { name: "Ravi" })).toBeTruthy();
    await waitFor(() => {
      expect(held).toHaveLength(6);
    });

    // Ravi signs out with his reads still away, and Asha signs in on the same phone.
    await fireEvent.press(screen.getByRole("tab", { name: "Me" }));
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    const buttons = screen.getAllByRole("button", { name: "Sign out" });
    const inTheBox = buttons[1];
    if (inTheBox === undefined) throw new Error("the box's Sign out was expected");
    await fireEvent.press(inTheBox);
    await fireEvent.changeText(await screen.findByLabelText("Email"), "asha@example.com");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    await fireEvent.changeText(await screen.findByLabelText("6-digit code"), "123456");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("header", { name: "Asha" })).toBeTruthy();
    expect(await screen.findByText("410")).toBeTruthy();

    // Ravi's replies arrive now.
    await act(async () => {
      for (const go of held) go();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByText("410")).toBeTruthy();
    });
    for (const his of ["999", "98,765", "Level 42", "Ravi", "Mon 5 Jan", "Tue 6 Jan", "42 min · 91 form", "348 kcal", "canal loop", "thali", "dosa", "777", "5.2 km", "540 kcal"]) {
      expect([his, screen.queryAllByText(new RegExp(his)).length]).toEqual([his, 0]);
    }
    expect(screen.getAllByText(/^Level 7 /)).toHaveLength(1);
    expect(screen.getByLabelText("0 kcal eaten")).toBeTruthy();
    expect(screen.getByText("No activity yet.")).toBeTruthy();
  });
});

describe("the Dashboard, with the person's own numbers", () => {
  it("shows each box from its own read, as drawn", async () => {
    const server = await openApp(trained);
    // Today (43h): the plate and its number, then the rows beside it. No Sessions and no Level there.
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    expect(screen.getByText("Today")).toBeTruthy();
    expect(screen.getByLabelText("348 kcal burned")).toBeTruthy();
    expect(screen.queryByText(/^(all time|last \d+ days)$/)).toBeNull();
    const numbers = within(screen.getByTestId("today-numbers"));
    expect(numbers.queryAllByText(/^[^\d]*(Session|Level|XP)/)).toHaveLength(0);
    // Experience points: the level and the next one, two workouts this week, the streak and its freezes, each
    // number beside its own word.
    expect(await screen.findAllByText("Level 7 · 240/300 XP to Level 8")).toHaveLength(1);
    expect(label("2 this week")).toHaveLength(1);
    expect(label("12 week streak")).toHaveLength(1);
    expect(label("3 freezes left")).toHaveLength(1);
    // This week: today ticked, one day of seven.
    expect(label("[A-Z][a-z]{2} \\d+, trained, today")).toHaveLength(1);
    expect(label("[A-Z][a-z]{2} \\d+, trained")).toHaveLength(1);
    expect(screen.getByText("1 of 7 days active")).toBeTruthy();
    // The week's challenges, each in words, a done one and one Safe mode holds.
    expect(screen.getByText("Train on 3 days")).toBeTruthy();
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(screen.getByText("Burn 1,500 kcal")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
    expect(screen.getByText("Paused in Safe mode")).toBeTruthy();
    expect(screen.queryByText("30 of 120")).toBeNull();
    // Badges, newest first; the rank is not on the phone yet and says so.
    const badges = within(screen.getByLabelText("Latest Badges, View all"));
    expect(badges.getAllByText(/^(Week Streak|Workouts|Silver|Bronze)$/).map((one) => String(one.props.children))).toEqual(["Week Streak", "Silver", "Workouts", "Bronze"]);
    expect(screen.getByText("Week 12 of your streak. This week counts.")).toBeTruthy();
    // Somebody with no gym: no Your Rank box while the worldwide board waits.
    expect(screen.queryByText("Your Rank")).toBeNull();
    expect(screen.queryByText("Coming soon")).toBeNull();
    // Recent Activity: the workout, the meal and the run, newest first, each named by its day.
    expect(screen.getByText("Recent Activity")).toBeTruthy();
    const names = ["Workout", "Lunch", "Evening run"];
    const recentBox = within(screen.getByTestId("recent-activity"));
    const order = recentBox.queryAllByText(/^(Workout|Lunch|Evening run)$/).map((one) => String(one.props.children));
    expect(order).toEqual(names);
    expect(screen.getByText(/· 42 min · 91 form$/)).toBeTruthy();
    expect(screen.getByText(/· Meal scan$/)).toBeTruthy();
    expect(screen.getByText(/· 31 min$/)).toBeTruthy();
    expect(screen.getAllByText(new RegExp(`^${dayWords(hoursAgo(1)) ?? ""}`)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("348 kcal")).toBeTruthy();
    expect(screen.getByText("540 kcal")).toBeTruthy();
    expect(screen.getByText("5.2 km")).toBeTruthy();
    expect(screen.queryByText(/couldn’t load/)).toBeNull();
    // Recommended For You, with its first option, Food (ROADMAP 34d-iii).
    expect(screen.getByText("Recommended For You")).toBeTruthy();
    // Each read once, as the person signed in, and only these (the Gym tab's places are read at opening too, setup's
    // answers once, for the questions Food and Workout ask first, 14f, and whether the person has KWAZO Pro, 21e-iii).
    expect(server.asked.filter((one) => one.path === "/v1/users/me/onboarding").map((one) => one.headers.authorization)).toEqual(["Bearer access-2"]);
    expect(server.asked.filter((one) => one.path === "/v1/entitlements/me").map((one) => one.headers.authorization)).toEqual(["Bearer access-2"]);
    const reads = server.asked.filter(
      (one) =>
        !one.path.startsWith("/v1/auth/") && !one.path.startsWith("/v1/orgs/") && one.path !== "/v1/users/me" && one.path !== "/v1/users/me/onboarding" && one.path !== "/v1/entitlements/me",
    );
    expect(reads.map((one) => one.path).sort()).toEqual(Object.values(DASHBOARD_READS).map((p) => p.split("?")[0]).sort());
    expect(new Set(reads.map((one) => one.headers.authorization))).toEqual(new Set(["Bearer access-2"]));
  });

  // 64a-v: a workout in Recent Activity says the name the person gave it, as History does, and opens set by set.
  it("a workout in Recent Activity says its name and opens its own page, set by set", async () => {
    const id = "1b6f0a3e-2c4d-4e5f-8a9b-0c1d2e3f4a5b";
    const at = hoursAgo(1);
    const server = await openApp({
      ...trained,
      "/v1/workouts": ok(page([{ ...workoutRow(id, at), name: "Push day" }], true)),
      [`/v1/training/workouts/${id}`]: ok({
        workoutId: id, name: "Push day", startedAt: at, endedAt: null, timeZone: null, startedFrom: "none", effort: null, heartAvg: 128, heartMax: 161,
        durationMs: 42 * 60_000, kcalPoint: 348, kcalCalcVersion: 4, kcalWeightKg: null, platform: "android", formScore: null,
        sets: [{ position: 0, exercise: "squat", exerciseName: "Squat", measuredIn: "reps", target: 12, done: 12, weightGrams: 60_000, restSeconds: 60, durationMs: 40_000, counted: "hand", formScore: null, formCheck: null }],
        newRecords: [],
      }),
    });
    const recentBox = within(await screen.findByTestId("recent-activity"));
    await fireEvent.press(await recentBox.findByRole("button", { name: /^Push day/ }));
    expect(await screen.findByLabelText("Time, 42:00")).toBeTruthy();
    expect(screen.getByText("About 348 kcal, at 70 kg")).toBeTruthy();
    expect(screen.getByText("Heart rate 128 average · 161 highest")).toBeTruthy();
    expect(screen.getByLabelText("Set 1, 12 reps  60 kg")).toBeTruthy();
    expect(server.asked.filter((one) => one.path === `/v1/training/workouts/${id}`)).toHaveLength(1);
  });

  // 40d: a gym workout from a watch is in Recent Activity with the app it came from, opens its own page, and Delete takes
  // it off Today (the streak and the list read again).
  it("a watch's gym workout in Recent Activity says its app, opens its own page, and Delete takes it off Today", async () => {
    const id = "3c2b1a0f-9e8d-4c7b-8a6f-5e4d3c2b1a0f";
    const at = hoursAgo(0.5);
    const fromWatch = { id, kind: 81, kindName: "Weightlifting", name: "Weightlifting", startedAt: at, endedAt: at, movingS: 45 * 60, kcal: 290, heartAvg: null, heartMax: null, fromApp: "Samsung Health" };
    // The page's route answers by the method of the last call: the kit's fake reads only the path.
    const holder: { asked: { method: string; path: string }[] } = { asked: [] };
    const server = await openApp({
      ...trained,
      "/v1/training/app-workouts": ok({ items: [fromWatch] }),
      [`/v1/training/app-workouts/${id}`]: () => {
        if (holder.asked.at(-1)?.method === "DELETE") return { status: 204, body: null };
        return { status: 200, body: fromWatch };
      },
    });
    holder.asked = server.asked;
    const recentBox = within(await screen.findByTestId("recent-activity"));
    expect(await recentBox.findByText("Weightlifting")).toBeTruthy();
    expect(recentBox.getByText(`${dayWords(at) ?? ""} · 45 min · From Samsung Health`)).toBeTruthy();
    expect(recentBox.getByText("290 kcal")).toBeTruthy();
    await fireEvent.press(recentBox.getByRole("button", { name: /^Weightlifting/ }));
    expect(await screen.findByLabelText("Time, 45:00")).toBeTruthy();
    expect(screen.getByText("From Samsung Health")).toBeTruthy();
    // No heart rate from the watch: no line saying one.
    expect(screen.queryByText(/^Heart rate/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Delete workout" }));
    const before = server.asked.filter((one) => one.path === "/v1/training/app-workouts").length;
    const meBefore = server.asked.filter((one) => one.path === "/v1/gamification/me").length;
    await fireEvent.press(within(screen.getAllByTestId("sheet").at(-1) as never).getByRole("button", { name: "Delete workout" }));
    await waitFor(() => { expect(server.asked.some((one) => one.method === "DELETE" && one.path === `/v1/training/app-workouts/${id}`)).toBe(true); });
    await waitFor(() => { expect(server.asked.filter((one) => one.path === "/v1/training/app-workouts").length).toBeGreaterThan(before); });
    expect(server.asked.filter((one) => one.path === "/v1/gamification/me").length).toBeGreaterThan(meBefore);
    await waitFor(() => { expect(screen.queryByText("From Samsung Health")).toBeNull(); });
    // What Delete did, said in Recent Activity, as for a run.
    expect(within(screen.getByTestId("recent-activity")).getByText("Weightlifting was deleted.")).toBeTruthy();
  });

  it("today's boxes and the week count runs with the workouts; another day's run is only the week's", async () => {
    const otherDay = weekOf(new Date()).find((day) => !day.today)?.key ?? "";
    const run = runRow("5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a", hoursAgo(1), "Evening run");
    await openApp({
      ...trained,
      "/v1/gamification/me": ok(gamification({ week: { weekStart: MONDAY, trainingDays: 2, days: [today, otherDay].sort(), plannedDays: 3, perfect: false } })),
      "/v1/progress/trend": ok({
        points: [{ date: today, kcal: 348, workouts: 2, durationMs: 3_600_000 }],
        runDays: [
          { date: today, runs: 1 },
          { date: otherDay, runs: 1 },
        ],
        limitedToDays: 90,
      }),
      "/v1/geo/runs": ok(runs([{ ...run, day: today }, { ...run, id: "8b7a6f5e-4d3c-4b2a-9f0e-1d2c3b4a5f6e", day: otherDay }])),
    });
    expect(await screen.findByLabelText("1h 31m trained")).toBeTruthy();
    expect(screen.getByLabelText("658 kcal burned")).toBeTruthy();
    expect(label("4 this week")).toHaveLength(1);
    expect(screen.getByText("2 of your 3 days")).toBeTruthy();
    expect(label("[A-Z][a-z]{2} \\d+, trained")).toHaveLength(2);
  });

  it("the worst thing (43a): yesterday's training, the newest there is, is never shown as today's", async () => {
    const now = new Date();
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yesterday = `${String(y.getFullYear())}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
    await openApp({
      ...trained,
      "/v1/progress/trend": ok({ points: [{ date: yesterday, kcal: 348, workouts: 2, durationMs: 3_600_000 }], runDays: [{ date: yesterday, runs: 1 }], limitedToDays: 90 }),
      // Begun minutes ago by the clock, and yesterday's by the person's own day as the server keeps it.
      "/v1/geo/runs": ok(runs([{ ...runRow("5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a", hoursAgo(0.1), "Evening run"), day: yesterday }])),
    });
    expect(await screen.findByLabelText("0 min trained")).toBeTruthy();
    expect(screen.getByLabelText("0 kcal burned")).toBeTruthy();
  });

  it("a run today whose list could not be read: its time and calories say they couldn’t load", async () => {
    await openApp({
      ...trained,
      "/v1/progress/trend": ok({ points: [], runDays: [{ date: today, runs: 1 }], limitedToDays: 90 }),
      "/v1/geo/runs": () => refusal(503, "unavailable", "Down"),
    });
    expect(await screen.findByLabelText("Time trained, couldn’t load")).toBeTruthy();
    expect(screen.getByLabelText("Calories burned, couldn’t load")).toBeTruthy();
  });

  it("Recommended For You stands under This Week, and Your Goals under the challenges (43a)", async () => {
    await openApp(trained);
    await screen.findByLabelText(TRAINED);
    const order = screen.getAllByText(/^(Experience Points|This Week|Recommended For You|Browse Exercises|Weekly Challenges|Your Goals|Recent Activity|Ready to start\?)$/).map((one) => String(one.props.children));
    expect(order).toEqual(["Experience Points", "This Week", "Recommended For You", "Browse Exercises", "Weekly Challenges", "Your Goals", "Recent Activity", "Ready to start?"]);
  });

  it("the greeting never shows the front of the email; a name the person typed shows", async () => {
    const server = fakeServer({ "/v1/auth/refresh": ok({ tokens: tokens(2) }), ...trained, "/v1/users/me": ok(profile(true, { ...RAVI, displayName: "ravi" })) });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1, { ...RAVI, displayName: "ravi" }))} wait={noWait} />);
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    expect(screen.getByText(/^Good (morning|afternoon|evening)$/)).toBeTruthy();
    expect(screen.queryByText(/^ravi$/i)).toBeNull();
  });

  it("a new person: true zeros, and words for what is not there yet", async () => {
    await openApp({
      "/v1/gamification/me": ok(gamification({ achievements: [], streak: { current: 0, longest: 0, freezesAvailable: 1, thisWeek: false, freezeLastWeek: false }, week: { weekStart: MONDAY, trainingDays: 0, days: [], plannedDays: null, perfect: false }, xp: { total: 0, level: 1, xpInLevel: 0, xpForNext: 100, progressPct: 0, nextLevelAt: 100 } })),
      "/v1/progress/trend": ok({ points: [], runDays: [], limitedToDays: 90 }),
      "/v1/gamification/challenges": ok(challenges),
      "/v1/workouts": ok(page([], false)),
      ...nothingElse,
    });
    expect(await screen.findByText("No activity yet.")).toBeTruthy();
    expect(await screen.findByText("No badges yet.")).toBeTruthy();
    expect(screen.getByText("0 of 7 days active")).toBeTruthy();
    expect(screen.getByText("0 min")).toBeTruthy();
    expect(label("1 freeze left")).toHaveLength(1);
    expect(label("0 this week")).toHaveLength(1);
    expect(label("[A-Z][a-z]{2} \\d+, trained")).toHaveLength(0);
  });

  it("somebody whose workouts are older than the plan's window is not told they have none", async () => {
    await openApp({ ...trained, ...nothingElse, "/v1/workouts": ok(page([], true)) });
    expect(await screen.findByText("No activity in the last 90 days.")).toBeTruthy();
    expect(screen.queryByText("No activity yet.")).toBeNull();
  });
});

describe("the person's own time zone", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const inZone = (zone: string) => {
    const real = new Intl.DateTimeFormat().resolvedOptions();
    jest.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...real, timeZone: zone });
  };

  it("a phone in India with no zone on the server saves its own, and the week is read again in it", async () => {
    inZone("Asia/Kolkata");
    const saved: unknown[] = [];
    const server = await openApp({
      ...trained,
      "/v1/users/me": (body) => {
        if (body !== undefined) saved.push(body);
        return { status: 200, body: { user: { ...profile(true).user, timezone: saved.length > 0 ? "Asia/Kolkata" : null } } };
      },
    });
    await waitFor(() => {
      expect(saved).toEqual([{ timezone: "Asia/Kolkata" }]);
    });
    const changes = server.asked.filter((one) => one.path === "/v1/users/me" && one.method === "PATCH");
    expect(changes.map((one) => one.headers.authorization)).toEqual(["Bearer access-2"]);
    // The week, the streak and the totals are read once more, after the zone is saved.
    await waitFor(() => {
      expect(server.paths().filter((path) => path === "/v1/progress/trend")).toHaveLength(2);
    });
    expect(server.paths().filter((path) => path === "/v1/gamification/me")).toHaveLength(2);
    // Today's runs are keyed by the same day.
    expect(server.paths().filter((path) => path === "/v1/geo/runs")).toHaveLength(2);
  });

  it("a zone the server already has is not saved again", async () => {
    inZone("Asia/Kolkata");
    const server = await openApp({
      ...trained,
      "/v1/users/me": () => ({ status: 200, body: { user: { ...profile(true).user, timezone: "Asia/Kolkata" } } }),
    });
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    await waitFor(() => {
      expect(server.paths().filter((path) => path === "/v1/users/me").length).toBeGreaterThanOrEqual(1);
    });
    expect(server.asked.filter((one) => one.method === "PATCH")).toEqual([]);
    expect(server.paths().filter((path) => path === "/v1/progress/trend")).toHaveLength(1);
  });
});

describe("a read that fails or is slow never shows a number it does not know", () => {
  it("every read fails: no number, one line, and Try again reads them again", async () => {
    let up = false;
    const failing = (route: Route): Route => (body) => (up ? route(body) : refusal(503, "unavailable", "Down"));
    await openApp(Object.fromEntries(Object.entries(trained).map(([path, route]) => [path, failing(route)])));
    expect(await screen.findByText("Some of your numbers couldn’t load.")).toBeTruthy();
    expect(screen.getByText("trained")).toBeTruthy();
    // A read that failed is not on its way: still bars read as Couldn’t load, none breathing as Loading.
    expect(screen.getByLabelText("Time trained, couldn’t load")).toBeTruthy();
    expect(await screen.findByLabelText("Calories eaten, couldn’t load")).toBeTruthy();
    expect(screen.getByLabelText("week streak, couldn’t load")).toBeTruthy();
    expect(screen.getAllByTestId("failed-bar").length).toBeGreaterThanOrEqual(8);
    await waitFor(() => {
      expect(screen.queryAllByTestId("soft-bar")).toHaveLength(0);
    });
    // No figure anywhere but the calendar's own dates and the clock's time, and the Android that counts steps.
    const figures = screen.queryAllByText(/\d/).map((one) => String(one.props.children));
    const dates = weekOf(new Date()).map((day) => String(day.date));
    expect(figures.filter((words) => !dates.includes(words) && !isClockWords(words) && !words.startsWith("Step counting needs"))).toEqual([]);
    expect(label("[A-Z][a-z]{2} \\d+, trained")).toHaveLength(0);

    up = true;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    expect(await screen.findByText("1 of 7 days active")).toBeTruthy();
    expect(screen.queryByText("Some of your numbers couldn’t load.")).toBeNull();
  });

  // 45b: the ticks came from workouts and runs while the streak also counts a day at the gym and leaves a very short
  // workout out, so the box could tick one day beside "2 of your 3 days".
  it("This Week ticks the days that keep the streak, never every day with a workout", async () => {
    const [mon, tue] = weekOf(new Date()).map((day) => day.key);
    await openApp({
      ...trained,
      "/v1/gamification/me": ok(gamification({ week: { weekStart: MONDAY, trainingDays: 1, days: [tue], plannedDays: 2, perfect: false }, streak: { current: 3, longest: 3, freezesAvailable: 0, thisWeek: true, freezeLastWeek: false } })),
      "/v1/progress/trend": ok({ points: [{ date: mon, kcal: 5, workouts: 1, durationMs: 39_000 }], runDays: [], limitedToDays: 90 }),
    });
    expect(await screen.findByText("1 of your 2 days")).toBeTruthy();
    expect(label("Tue \\d+, trained")).toHaveLength(1);
    expect(label("[A-Z][a-z]{2} \\d+, trained")).toHaveLength(1);
    expect(screen.getByText("Week 3 of your streak. This week counts.")).toBeTruthy();
    // The box beside it counts workouts, and says so.
    expect(label("1 this week")).toHaveLength(1);
  });

  it("an answer from before Monday came ticks nothing and says nothing of this week until the next one", async () => {
    await openApp({ ...trained, "/v1/gamification/me": ok(gamification({ week: { weekStart: "2020-01-06", trainingDays: 1, days: ["2020-01-06"], plannedDays: 3, perfect: false } })) });
    expect(await screen.findByText("0 of your 3 days")).toBeTruthy();
    expect(screen.queryByTestId("week-line")).toBeNull();
  });

  // Round one, H2: a last week with no training has no day to tell it by, and its person is the one the line is for.
  it.each([
    ["last week's answer, with no training in it, asks nobody to keep a streak that ended on Sunday", "2020-01-06", null],
    ["this week's says how to keep it", MONDAY, "Train once this week to keep your 3-week streak."],
  ])("%s", async (_name, weekStart, words) => {
    await openApp({
      ...trained,
      "/v1/gamification/me": ok(gamification({ week: { weekStart, trainingDays: 0, days: [], plannedDays: 3, perfect: false }, streak: { current: 3, longest: 3, freezesAvailable: 0, thisWeek: false, freezeLastWeek: false } })),
    });
    expect(await screen.findByText("0 of your 3 days")).toBeTruthy();
    if (words === null) expect(screen.queryByTestId("week-line")).toBeNull();
    else expect(screen.getByText(words)).toBeTruthy();
  });

  it("one read that never answers leaves its own box unknown and the others drawn, with no failure line", async () => {
    await openApp({ ...trained, "/v1/gamification/me": never });
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    // The week's ticks, its count and its line wait with the streak: they are its own days (45b).
    expect(screen.queryByText(/days active|of your \d days/)).toBeNull();
    expect(screen.queryByTestId("week-line")).toBeNull();
    expect(label("[A-Z][a-z]{2} \\d+, trained")).toHaveLength(0);
    expect(screen.queryByText(/^Level \d/)).toBeNull();
    // The streak box shows no 12; a calendar date of the 12th, in a week that has one, is not the streak.
    const twelfths = weekOf(new Date()).filter((day) => String(day.date) === "12").length;
    expect(screen.queryAllByText("12")).toHaveLength(twelfths);
    expect(screen.getAllByTestId("soft-bar").length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText("–")).toBeNull();
    expect(screen.queryByText("No badges yet.")).toBeNull();
    expect(screen.queryByText("Some of your numbers couldn’t load.")).toBeNull();
  });

  it("one of Recent Activity's three lists failing shows no list at all, never one missing the newest", async () => {
    await openApp({ ...trained, "/v1/nutrition/meals": () => refusal(503, "unavailable", "Down") });
    expect(await screen.findByText("Some of your numbers couldn’t load.")).toBeTruthy();
    expect(screen.getByLabelText(TRAINED)).toBeTruthy();
    expect(screen.queryByText("Workout · 42 min · 91 form")).toBeNull();
    expect(screen.queryByText("Evening run · 31 min")).toBeNull();
    expect(screen.queryByText(/^No activity/)).toBeNull();
  });

  it("a reply in the wrong shape is a failed read, not a blank or a zero", async () => {
    await openApp({ ...trained, "/v1/progress/trend": ok({ points: "lots", runDays: [], limitedToDays: 90 }) });
    expect(await screen.findByText("Some of your numbers couldn’t load.")).toBeTruthy();
    expect(screen.queryByText("lots")).toBeNull();
    expect(screen.getByText("Level 7 · 240/300 XP to Level 8")).toBeTruthy();
  });
});

describe("its buttons open where each thing lives", () => {
  // Start Training is on the page twice: under the greeting, and in Ready to start.
  it.each([
    ["Start Training", 0, "Workout"],
    ["Start Training", 1, "Workout"],
    ["Browse Exercises", 0, "Workout"],
    ["View Progress", 0, "Me"],
  ] as const)("%s (%i) opens %s", async (button, which, tab) => {
    await openApp(trained);
    await screen.findByLabelText(TRAINED);
    const pressed = screen.getAllByRole("button", { name: button })[which];
    if (pressed === undefined) throw new Error(`${button} ${String(which)} was expected`);
    expect(screen.getAllByRole("button", { name: button })).toHaveLength(button === "Start Training" ? 2 : 1);
    await fireEvent.press(pressed);
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: tab }).props.accessibilityState).toEqual({ selected: true });
    });
  });

  it("coming back to the Dashboard reads it again", async () => {
    const server = await openApp(trained);
    await screen.findByLabelText(TRAINED);
    const weeks = () => server.paths().filter((path) => path === "/v1/progress/trend").length;
    expect(weeks()).toBe(1);
    await fireEvent.press(screen.getByRole("tab", { name: "Me" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    await waitFor(() => {
      expect(weeks()).toBe(2);
    });
  });
});

// 43a round one: Today when the reads behind them do not tell the same day.
describe("Today never shows a number that is not today's", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
  const down = () => refusal(503, "unavailable", "Down");
  const RUN = { ...runRow("5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a", hoursAgo(0.1), "Evening run"), day: today };
  const trend = (runsToday: number) => ({ points: [], runDays: runsToday === 0 ? [] : [{ date: today, runs: runsToday }], limitedToDays: 90 });
  const away = async () => {
    await fireEvent.press(screen.getByRole("tab", { name: "Me" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
  };

  it.each([
    // What the two reads say first, then after: null is a read that fails.
    ["a new run; the week's read fails, the list's works", 0, [], null, [RUN]],
    ["a run deleted; the week's works, the list's fails", 1, [RUN], 0, null],
    ["a new run; the week's works, the list's fails", 0, [], 1, null],
  ] as const)("%s: no number, and Try again reads both again (H1)", async (_name, weekBefore, listBefore, weekAfter, listAfter) => {
    let week: number | null = weekBefore;
    let listed: readonly object[] | null = listBefore;
    await openApp({
      ...trained,
      "/v1/progress/trend": () => (week === null ? down() : { status: 200, body: trend(week) }),
      "/v1/geo/runs": () => (listed === null ? down() : { status: 200, body: runs([...listed]) }),
    });
    expect(await screen.findByLabelText(weekBefore === 0 ? "0 min trained" : "31 min trained")).toBeTruthy();
    week = weekAfter;
    listed = listAfter;
    await away();
    expect(await screen.findByLabelText("Time trained, couldn’t load")).toBeTruthy();
    expect(screen.getByLabelText("Calories burned, couldn’t load")).toBeTruthy();
    const now = weekAfter ?? 1;
    week = now;
    listed = now === 1 ? [RUN] : [];
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText(now === 1 ? "31 min trained" : "0 min trained")).toBeTruthy();
    expect(screen.queryByText("Some of your numbers couldn’t load.")).toBeNull();
  });

  it("the two reads crossing on their way: both are read once more and the numbers come, with nothing to press (H1)", async () => {
    let asked = 0;
    const server = await openApp({
      ...trained,
      "/v1/progress/trend": () => {
        asked += 1;
        return { status: 200, body: trend(asked === 1 ? 0 : 1) };
      },
      "/v1/geo/runs": ok(runs([RUN])),
    });
    expect(await screen.findByLabelText("31 min trained")).toBeTruthy();
    expect(server.paths().filter((path) => path === "/v1/progress/trend")).toHaveLength(2);
  });

  /** The phone's zone, as a flight changes it, and the app coming back to the front. */
  const travel = (first: string) => {
    const handlers: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      handlers.push(handler);
      return { remove: () => undefined };
    });
    const real = new Intl.DateTimeFormat().resolvedOptions();
    const spy = jest.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ ...real, timeZone: first });
    return {
      landIn: async (zone: string) => {
        spy.mockReturnValue({ ...real, timeZone: zone });
        await act(async () => {
          for (const tell of [...handlers]) tell("active");
          await Promise.resolve();
        });
      },
    };
  };

  it("the worst thing, after a flight: the new zone is told when the app comes back, and no number of the old zone's days is shown (H2)", async () => {
    const plane = travel("Asia/Kolkata");
    let zone = "Asia/Kolkata";
    let land: (() => void) | null = null;
    const server = await openApp({
      ...trained,
      ...nothingElse,
      "/v1/users/me": (body) => {
        const account = () => ({ status: 200, body: { user: { ...profile(true).user, timezone: zone } } });
        if (body === undefined) return account();
        return new Promise<Reply>((done) => {
          land = () => {
            zone = (body as { timezone: string }).timezone;
            done(account());
          };
        });
      },
      // Keyed by India, yesterday evening's workout is "today's"; keyed by Los Angeles it is not.
      "/v1/progress/trend": () => ({ status: 200, body: zone === "Asia/Kolkata" ? { points: [{ date: today, kcal: 348, workouts: 2, durationMs: 3_600_000 }], runDays: [], limitedToDays: 90 } : trend(0) }),
    });
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    await plane.landIn("America/Los_Angeles");
    await waitFor(() => {
      expect(land).not.toBeNull();
    });
    // While the server is being told, the week it keyed by India is no one's "today".
    expect(screen.getByLabelText("Time trained, loading")).toBeTruthy();
    await act(async () => {
      land?.();
      await Promise.resolve();
    });
    expect(await screen.findByLabelText("0 min trained")).toBeTruthy();
    expect(server.asked.filter((one) => one.method === "PATCH" && one.path === "/v1/users/me")).toHaveLength(1);
    // Back to the front again in the same zone: nothing is asked or told.
    const before = server.paths().filter((path) => path === "/v1/users/me").length;
    await plane.landIn("America/Los_Angeles");
    expect(server.paths().filter((path) => path === "/v1/users/me")).toHaveLength(before);
  });

  it("a zone that could not be saved: the boxes couldn't load; one the server does not know: they show (H2)", async () => {
    const plane = travel("Asia/Kolkata");
    let up = false;
    const account = () => ({ status: 200, body: { user: { ...profile(true).user, timezone: null } } });
    const server = await openApp({
      ...trained,
      // A zone the server does not know is answered 200 with the account as it was (users/service.ts).
      "/v1/users/me": (body) => (body === undefined || up ? account() : down()),
    });
    expect(await screen.findByLabelText("Time trained, couldn’t load")).toBeTruthy();
    up = true;
    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
    // Told once and not again at each return, and no second read for a zone that never moved.
    const told = server.asked.filter((one) => one.method === "PATCH").length;
    await plane.landIn("Asia/Kolkata");
    expect(server.asked.filter((one) => one.method === "PATCH")).toHaveLength(told);
  });

  it("at midnight with the Dashboard left open, yesterday's numbers go and the new day is read (H3)", async () => {
    // The app in front, as on a phone: the test's own AppState says nothing.
    const was = AppState.currentState;
    AppState.currentState = "active";
    // Only the date is faked: a fake clock over the whole app can hang on GitHub (17c-i). The page's own timer to midnight is
    // found by its delay and fired by hand.
    jest.useFakeTimers({ now: new Date(2026, 11, 20, 23, 59, 30), doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "nextTick", "queueMicrotask"] });
    const set = jest.spyOn(global, "setTimeout");
    // Eaten a moment after midnight and logged elsewhere: only a read of the new day has it (43h, round one T2).
    const supper = { ...mealRow("7f6e5d4c-3b2a-4f1e-8d9c-8b7a6f5e4d3c", new Date(2026, 11, 21, 0, 0, 0).toISOString(), null), totals: { kcalPoint: 123, kcalLow: 123, kcalHigh: 123, proteinG: 1, carbsG: 1, fatG: 1 } };
    try {
      const server = await openApp({ ...trained, ...nothingElse, "/v1/nutrition/meals": () => ({ status: 200, body: list([...(new Date().getDate() === 21 ? [supper] : []), mealRow("6e5d4c3b-2a1f-4e0d-9c8b-7a6f5e4d3c2b", new Date(2026, 11, 20, 20).toISOString(), null)]) }), "/v1/progress/trend": ok({ points: [{ date: "2026-12-20", kcal: 348, workouts: 2, durationMs: 3_600_000 }], runDays: [], limitedToDays: 90 }) });
      expect(await screen.findByLabelText(TRAINED)).toBeTruthy();
      expect(await screen.findByLabelText("540 kcal eaten")).toBeTruthy();
      const midnight = set.mock.calls.find(([, delay]) => typeof delay === "number" && delay > 25_000 && delay <= 30_000);
      if (midnight === undefined) throw new Error("no timer to midnight");
      const reads = () => server.paths().filter((path) => path === "/v1/progress/trend" || path === "/v1/geo/runs").length;
      const before = reads();
      jest.setSystemTime(new Date(2026, 11, 21, 0, 0, 1));
      await act(async () => {
        midnight[0]();
        await Promise.resolve();
      });
      expect(await screen.findByLabelText("0 min trained")).toBeTruthy();
      // Yesterday's dinner is not today's either (43h).
      expect(await screen.findByLabelText("123 kcal eaten")).toBeTruthy();
      expect(screen.queryByLabelText(TRAINED)).toBeNull();
      await waitFor(() => {
        expect(reads()).toBe(before + 2);
      });
    } finally {
      AppState.currentState = was;
    }
  });

  it("a watch's workout with no calories reads – and is said as not measured, never 0 (H5)", async () => {
    await openApp({ ...trained, ...nothingElse, "/v1/progress/trend": ok({ points: [{ date: today, kcal: 0, workouts: 1, durationMs: 40 * 60_000 }], runDays: [], limitedToDays: 90 }) });
    expect(await screen.findByLabelText("40 min trained")).toBeTruthy();
    expect(screen.getByLabelText("Calories burned, not measured")).toBeTruthy();
    expect(screen.getByText("–")).toBeTruthy();
    expect(screen.queryByLabelText("0 kcal burned")).toBeNull();
  });

  it("the run list is asked for as many runs as a day can hold (L1)", () => {
    expect(Number(new URL(DASHBOARD_READS.runs, "http://localhost").searchParams.get("limit"))).toBe(RUNS_A_DAY_MOST);
  });
});

describe("the Dashboard's picture", () => {
  const was = Dimensions.get("window");
  const insets = jest.mocked(useSafeAreaInsets);
  const usual = insets.getMockImplementation();
  afterEach(async () => {
    await screen.unmount();
    if (usual !== undefined) insets.mockImplementation(usual);
    await act(() => {
      Dimensions.set({ window: was });
    });
  });

  it.each([
    // [phone, width, height, its strip, where the picture starts, the whole top's height]
    ["Kd's moto g35", 432, 960, 43, 35, 323],
    ["an opened folding phone", 690, 829, 43, 35, 415],
  ])("%s: it starts under the clock and the battery, whole, in half the screen at most", async (_name, width, height, strip, down, tall) => {
    insets.mockImplementation(() => ({ top: strip, bottom: 0, left: 0, right: 0 }));
    await act(() => {
      Dimensions.set({ window: { ...was, width, height } });
    });
    await openApp(trained);
    const own = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style as ViewStyle);
    await screen.findByLabelText(TRAINED);
    expect(own("whole-top-picture").top).toBe(down);
    expect(own("whole-top").height).toBe(tall);
    expect(Number(own("whole-top-picture").height)).toBe(tall - down);
    expect(tall).toBeLessThanOrEqual(Math.ceil(height / 2));
  });
});

// 21h-iii-a (round one's test gap): on a phone the Dashboard is as it was, Experience above This Week; only a tablet puts the
// two side by side. Today (43h) is the plate with its rows beside it, or under it where a phone is too narrow for both.
describe("the Dashboard on a phone and on a tablet", () => {
  const nothingYet = {
    "/v1/gamification/me": ok({ streak: { current: 0, longest: 0, freezesAvailable: 0, thisWeek: false, freezeLastWeek: false }, week: { weekStart: MONDAY, trainingDays: 0, days: [], plannedDays: null, perfect: false }, xp: { total: 0, level: 1, xpInLevel: 0, xpForNext: 100, progressPct: 0, nextLevelAt: 100 }, achievements: [], safeMode: false }),
    "/v1/progress/trend": ok({ points: [], runDays: [], limitedToDays: 90 }),
    "/v1/gamification/challenges": ok({ ...challenges, challenges: [challenge("train_days_3", "training_days", 3, 0)], xpThisWeek: 0 }),
    "/v1/workouts": ok(page([], false)),
    "/v1/goals": ok({ goals: [], max: 30 }),
    "/v1/orgs/mine": ok({ orgs: [], formerOrgs: [] }),
    ...nothingElse,
  };
  type Drawn = ReturnType<typeof screen.getByText>;
  /** A drawn thing's own style, empty where it has none (flatten gives nothing for no style, whatever its type says). */
  const own = (node: Drawn): ViewStyle => (StyleSheet.flatten(node.props.style) as ViewStyle | undefined) ?? {};
  const was = Dimensions.get("window");
  afterEach(async () => {
    await act(() => {
      Dimensions.set({ window: was });
    });
  });

  it.each([
    ["Kd's moto g35", 432, 960, true, false],
    ["the opened iPhone Duo inside its sides", 382, 678, true, false],
    ["a phone too narrow for both", 320, 640, false, false],
    ["Android's Pixel Tablet on its side", 1280, 800, true, true],
  ])("%s (%s by %s): Today's rows beside its plate: %s; Experience beside This Week: %s", async (_, width, height, rows, beside) => {
    await act(() => {
      Dimensions.set({ window: { ...was, width, height } });
    });
    await openApp(nothingYet);
    expect(await screen.findByText("Level 1 · 0/100 XP to Level 2")).toBeTruthy();
    expect(own(screen.getByTestId("today-numbers")).flexDirection === "row").toBe(rows);
    const week = screen.getByText("0 of 7 days active");
    let row: Drawn | null = null;
    for (let at: Drawn | null = week; at !== null && row === null; at = at.parent) {
      if (own(at).flexDirection === "row" && within(at).queryByLabelText("0 this week") !== null) row = at;
    }
    expect(row !== null).toBe(beside);
  });
});
