import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { ScrollView } from "react-native";
import { DIET_LABEL_CAUTION, FOOD_ALLERGY_CAUTION, IDEA_WHY_WORDS, type DietPlanResponse } from "@app/shared";
import { App } from "../../src/App";
import type { TextStore } from "../../src/screens/food/outbox";
import { planDayName, planDayOf } from "../../src/screens/food/planRules";
import { fakeServer, kept, memoryStore, refusal, setupAnswers, tokens, versionOf, type Reply, type Route } from "../kit";

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const NUMBERS = { kcal: 2300, bmr: 1600, tdee: 2300, proteinG: 120, carbsG: 280, fatG: 75, noCalorieCut: false };
const TARGETS = { targets: NUMBERS, missing: [], targetWrongSide: false, source: "app", appTargets: NUMBERS, own: null, ownHeld: null };
const IDEAS = { status: "ok", day: "2026-11-02", kcalLeft: 0, meals: [], caution: FOOD_ALLERGY_CAUTION, labelCaution: null };
const WITH_IDEA = {
  ...IDEAS, kcalLeft: 1500,
  meals: [{ kcalTarget: 600, ideas: [{
    kind: "plate", why: "share",
    items: [
      { canonical: "paneer", name: "Paneer", grams: 100, servings: 100, unit: "g", kcal: 320, proteinG: 25, carbsG: 4, fatG: 22 },
      { canonical: "rice_white", name: "Rice", grams: 200, servings: 1, unit: "cup", kcal: 260, proteinG: 5, carbsG: 56, fatG: 1 },
    ],
    totals: { kcal: 580, proteinG: 30, carbsG: 60, fatG: 23 },
  }] }],
};
const TODAY = planDayOf(new Date());
const OTHER = (TODAY % 7) + 1;

const item = (canonical: string, name: string, gramsPoint: number, kcal: number) => ({
  name, canonical, gramsPoint, gramsRange: [gramsPoint, gramsPoint] as [number, number], portionSource: "default", kcalPoint: kcal, kcalLow: kcal, kcalHigh: kcal,
  proteinG: 20, carbsG: 30, fatG: 5, nutritionSource: "usda",
});
const planned = (mealType: string, kcal: number, ...items: ReturnType<typeof item>[]) => ({
  mealType, items, outsideDiet: [] as string[],
  totals: { kcalPoint: kcal, kcalLow: kcal, kcalHigh: kcal, proteinG: 20, carbsG: 30, fatG: 5 },
});
const OATS = planned("breakfast", 410, item("oats", "Oatmeal", 250, 410));
const RICE = planned("lunch", 640, item("rice_white", "Rice", 212, 340), item("dal", "Dal", 150, 300));
const SALMON = planned("dinner", 700, item("salmon", "Salmon", 180, 700));
const TOFU = planned("lunch", 650, item("tofu", "Tofu", 220, 650));

type Meal = typeof OATS;
function week(todayMeals: Meal[], over: Partial<DietPlanResponse> = {}, otherMeals: Meal[] = []): DietPlanResponse {
  return {
    days: [1, 2, 3, 4, 5, 6, 7].map((day) => {
      const meals = day === TODAY ? todayMeals : day === OTHER ? otherMeals : [];
      return {
        day,
        meals,
        planned: { kcal: meals.reduce((n, m) => n + m.totals.kcalPoint, 0), proteinG: 0, carbsG: 0, fatG: 0 },
        target: { kcal: 2300, proteinG: 120, carbsG: 280, fatG: 75 },
        off: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
        under: null,
        version: versionOf(day, meals),
      };
    }),
    make: { status: "ok" },
    choice: todayMeals.length + otherMeals.length > 0 ? "mine" : "suggested",
    choiceGymId: null,
    caution: FOOD_ALLERGY_CAUTION,
    labelCaution: null,
    ...over,
  } as DietPlanResponse;
}

function files(): (userId: string) => TextStore {
  const held = new Map<string, string>();
  return (userId) => ({
    read: () => Promise.resolve(held.get(userId) ?? null),
    write: (text) => {
      held.set(userId, text);
      return Promise.resolve();
    },
  });
}

interface SentMeal { id: string; mealName: string; takenAt: string; mealType: string; items: { canonical: string; grams: number }[] }

function serverOf(plan: () => Reply | Promise<Reply>, more: Record<string, Route> = {}, saving: Route | null = null) {
  const meals: unknown[] = [];
  const s = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/nutrition/targets": () => ({ status: 200, body: TARGETS }),
    "/v1/nutrition/suggestions": () => ({ status: 200, body: IDEAS }),
    "/v1/nutrition/diet-plan": () => plan(),
    "/v1/workouts": () => ({ status: 200, body: { items: [], nextCursor: null, limitedToDays: 90, hasAnyWorkouts: false } }),
    "/v1/geo/runs": () => ({ status: 200, body: { items: [], nextCursor: null, months: [], total: { runs: 0, distanceM: 0 } } }),
    "/v1/nutrition/meals": async (body) => {
      if (body === undefined) return { status: 200, body: { items: meals, nextCursor: null } };
      if (saving !== null) return saving(body);
      const b = body as SentMeal;
      const meal = {
        id: b.id, takenAt: b.takenAt, mealType: b.mealType, mealName: b.mealName, confirmed: true, origin: "manual", portionSource: "default",
        nutritionSources: ["usda"], calcVersion: 1, itemsVersion: "v1",
        items: b.items.map((i) => item(i.canonical, i.canonical, i.grams, 340)),
        totals: { kcalPoint: 640, kcalLow: 640, kcalHigh: 640, proteinG: 20, carbsG: 30, fatG: 5 },
      };
      if (!meals.some((m) => (m as { id: string }).id === b.id)) meals.push(meal);
      return { status: 201, body: { meal } };
    },
    ...more,
  });
  return { s, meals };
}

async function open(world: ReturnType<typeof serverOf>, store = files(), tab: "Food" | "Dashboard" = "Food") {
  await render(<App extra={extra} ask={world.s.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={store} />);
  await fireEvent.press(await screen.findByRole("tab", { name: tab }));
  // The plan is on the Food tab's What to eat (32c-i).
  if (tab === "Food") await fireEvent.press(await screen.findByRole("tab", { name: "What to eat" }));
  return screen;
}
const posts = (world: ReturnType<typeof serverOf>, path: string) => world.s.asked.filter((a) => a.method === "POST" && a.path === path);
const ok = (body: unknown): Reply => ({ status: 200, body });

describe("the worst thing: one tap logs one meal, at what it showed; nobody is shown food outside their diet unsaid", () => {
  it("two quick taps log one meal, by the plan's own foods and grams, under its own meal", async () => {
    const world = serverOf(() => ok(week([RICE, SALMON])));
    const box = await open(world);
    const log = await box.findByRole("button", { name: "Log Rice + Dal" });
    const press = log.props.onClick as (event: object) => void;
    await act(async () => {
      press({});
      press({});
      await Promise.resolve();
    });
    await waitFor(() => { expect(world.meals).toHaveLength(1); });
    await act(async () => { await new Promise((done) => setTimeout(done, 200)); });
    const sent = posts(world, "/v1/nutrition/meals");
    expect(new Set(sent.map((a) => (a.body as SentMeal).id)).size).toBe(1);
    const body = sent[0]?.body as SentMeal;
    expect(body.mealType).toBe("lunch");
    expect(body.items).toEqual([{ canonical: "rice_white", grams: 212 }, { canonical: "dal", grams: 150 }]);
  });

  it("a meal logged is offered no more, and the next meal takes its place", async () => {
    const world = serverOf(() => ok(week([RICE, SALMON])));
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Log Rice + Dal" }));
    expect(await box.findByRole("button", { name: "Log Salmon" })).toBeTruthy();
    expect(box.queryByRole("button", { name: "Log Rice + Dal" })).toBeNull();
    expect(box.getByText("Logged to Lunch.")).toBeTruthy();
  });

  it("a meal already logged before the page opened is not offered again, and nothing can be logged until today's list is read", async () => {
    const world = serverOf(() => ok(week([RICE, SALMON])));
    const store = files();
    const box = await open(world, store);
    await fireEvent.press(await box.findByRole("button", { name: "Log Rice + Dal" }));
    await waitFor(() => { expect(world.meals).toHaveLength(1); });
    await screen.unmount();
    const again = await open(world, store);
    expect(await again.findByRole("button", { name: "Log Salmon" })).toBeTruthy();
    expect(again.queryByRole("button", { name: "Log Rice + Dal" })).toBeNull();
  });

  it("with no signal the meal is kept, reads as logged, and is not offered a second time", async () => {
    const world = serverOf(() => ok(week([RICE, SALMON])), {}, () => Promise.reject(new Error("no signal")));
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Log Rice + Dal" }));
    expect(await box.findByRole("button", { name: "Log Salmon" })).toBeTruthy();
    expect(box.queryByRole("button", { name: "Log Rice + Dal" })).toBeNull();
  });

  it("a meal the server refused can be logged again", async () => {
    const world = serverOf(() => ok(week([RICE])), {}, () => ({ status: 400, body: { error: "validation_failed", message: "Check this meal." } }));
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Log Rice + Dal" }));
    expect(await screen.findByText(/wasn’t saved/)).toBeTruthy();
    expect(await box.findByRole("button", { name: "Log Rice + Dal" })).toBeTruthy();
  });

  it("a meal outside the diet names the food, beside Swap, in the box and in the week", async () => {
    const world = serverOf(() => ok(week([{ ...SALMON, outsideDiet: ["Salmon"] }])));
    const box = await open(world);
    expect(await box.findByText("Not in your diet: Salmon.")).toBeTruthy();
    expect(box.getByRole("button", { name: "Swap Salmon" })).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "See the week" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByText("Not in your diet: Salmon.")).toBeTruthy();
  });

  it("the allergy line is beside every planned meal shown, and a vegetarian's label line", async () => {
    const world = serverOf(() => ok(week([RICE], { labelCaution: DIET_LABEL_CAUTION })));
    const box = await open(world);
    expect(await box.findByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    expect(box.getByText(DIET_LABEL_CAUTION)).toBeTruthy();
  });
});

describe("32c-ii-b's worst thing: the boxes drawn again log the meal each row shows, and every warning stays with its meal", () => {
  it("in Your meal plan each Log meal logs the meal on its own row; its foods read on one line; Not in your diet and the allergy line stay", async () => {
    const world = serverOf(() => ok(week([RICE, { ...SALMON, outsideDiet: ["Salmon"] }], { labelCaution: DIET_LABEL_CAUTION })));
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "See the week" }));
    const sheet = within(await screen.findByTestId("sheet"));
    // The raw words, never normalised: a plain space between 212 and g would let "g" fall to the next line.
    expect(sheet.getByText(/^Rice 212/, { normalizer: (s) => s }).props.children).toBe("Rice 212\u00A0g · Dal 150\u00A0g");
    expect(sheet.getByText("Not in your diet: Salmon.")).toBeTruthy();
    expect(sheet.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    expect(sheet.getByText(DIET_LABEL_CAUTION)).toBeTruthy();
    // The second row's button, never the first's.
    await fireEvent.press(sheet.getByRole("button", { name: "Log Salmon" }));
    await waitFor(() => { expect(posts(world, "/v1/nutrition/meals")).toHaveLength(1); });
    const sent = posts(world, "/v1/nutrition/meals")[0]?.body as SentMeal;
    expect(sent.mealType).toBe("dinner");
    expect(sent.items).toEqual([{ canonical: "salmon", grams: 180 }]);
    // Logged now reads in its pill on that row, and Rice + Dal is still offered.
    expect(await sheet.findByText("Logged")).toBeTruthy();
    expect(sheet.getByRole("button", { name: "Log Rice + Dal" })).toBeTruthy();
    expect(sheet.getByRole("button", { name: "Change Salmon" })).toBeTruthy();
    expect(sheet.getByRole("button", { name: "Remove Salmon" })).toBeTruthy();
  });
});

describe("until today's meals are read (round one, H1)", () => {
  it.each(["Food", "Dashboard"] as const)("on %s no meal is named and nothing can be logged or swapped while they load", async (tab) => {
    const never = () => new Promise<Reply>(() => undefined);
    const world = serverOf(() => ok(week([RICE, SALMON])), { "/v1/nutrition/meals": (body) => (body === undefined ? never() : ok({})) });
    const box = await open(world, files(), tab);
    await act(async () => { await new Promise((done) => setTimeout(done, 300)); });
    expect(box.getAllByTestId("soft-bar").length).toBeGreaterThan(0);
    expect(box.queryByText(/Lunch · 640 kcal/)).toBeNull();
    expect(box.queryByRole("button", { name: /^Log Rice/ })).toBeNull();
    expect(box.queryByRole("button", { name: /^Swap Rice/ })).toBeNull();
  });

  it.each(["Food", "Dashboard"] as const)("on %s a failed read says so, with Try again, and names no meal", async (tab) => {
    const world = serverOf(() => ok(week([RICE, SALMON])), { "/v1/nutrition/meals": () => ({ status: 500, body: { error: "server_error", message: "No." } }) });
    const box = await open(world, files(), tab);
    expect((await box.findAllByText("Your meals couldn’t load.")).length).toBeGreaterThan(0);
    expect(box.queryByText(/Lunch · 640 kcal/)).toBeNull();
  });

  it("on the Dashboard a plan that can't load says so, never the ideas as if there were none", async () => {
    const world = serverOf(() => ({ status: 500, body: { error: "server_error", message: "No." } }));
    const box = await open(world, files(), "Dashboard");
    const card = within(await box.findByTestId("recommended-box"));
    expect(await card.findByText("Your meal plan couldn’t load.")).toBeTruthy();
  });
});

describe("swapping", () => {
  const SWAP = `/v1/nutrition/diet-plan/days/${String(TODAY)}/swap`;

  it("shows the server's new meal at once, by the meal's place in the day", async () => {
    const world = serverOf(() => ok(week([OATS, RICE])), { [SWAP]: () => ok(week([TOFU, RICE])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Oatmeal" }));
    expect(await box.findByText(/Tofu/)).toBeTruthy();
    expect(box.getByText("Meal swapped.")).toBeTruthy();
    expect((posts(world, SWAP)[0]?.body as { meal: number }).meal).toBe(0);
  });

  it("trying again after a lost answer sends the same change, so it is made once", async () => {
    let lost = true;
    const world = serverOf(() => ok(week([RICE])), {
      [SWAP]: () => {
        if (lost) {
          lost = false;
          return Promise.reject(new Error("no signal"));
        }
        return ok(week([TOFU]));
      },
    });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Rice + Dal" }));
    expect(await box.findByText("No connection. Try again.")).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "Swap Rice + Dal" }));
    expect(await box.findByText(/Tofu/)).toBeTruthy();
    const ids = posts(world, SWAP).map((a) => (a.body as { changeId: string }).changeId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it("sends the day as it showed it, and a plan changed elsewhere is read again with the server's words", async () => {
    let plan = week([RICE]);
    const world = serverOf(() => ok(plan), {
      [SWAP]: () => {
        plan = week([TOFU]);
        return { status: 409, body: { error: "plan_changed", message: "Your plan has changed. Open it again to swap this meal." } };
      },
    });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Rice + Dal" }));
    expect(await box.findByText("Your plan has changed. Open it again to swap this meal.")).toBeTruthy();
    expect((posts(world, SWAP)[0]?.body as { version: string }).version).toBe(versionOf(TODAY, [RICE]));
    expect(await box.findByRole("button", { name: "Log Tofu" })).toBeTruthy();
  });

  it("a refusal that isn't about the connection says the server's words (round one, L1)", async () => {
    const world = serverOf(() => ok(week([RICE])), { [SWAP]: () => ({ status: 404, body: { error: "not_found", message: "Meal not found." } }) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Rice + Dal" }));
    expect(await box.findByText("Meal not found.")).toBeTruthy();
    expect(box.queryByText("No connection. Try again.")).toBeNull();
  });

  it("says the server's reason when no other meal fits", async () => {
    const world = serverOf(() => ok(week([RICE])), {
      [SWAP]: () => ({ status: 409, body: { error: "no_other_meal", message: "No other meal of this size fits your diet." } }),
    });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Rice + Dal" }));
    expect(await box.findByText("No other meal of this size fits your diet.")).toBeTruthy();
    expect(box.getByText(/Rice/)).toBeTruthy();
  });
});

describe("one box, one answer", () => {
  it("with a plan the Food page has no second box of ideas; Other ideas opens them", async () => {
    const world = serverOf(() => ok(week([RICE])));
    const box = await open(world);
    expect(await box.findByRole("button", { name: "Log Rice + Dal" })).toBeTruthy();
    expect(box.queryByTestId("meal-ideas-box")).toBeNull();
    expect(box.getAllByTestId("meal-plan-box")).toHaveLength(1);
    // The What to eat tab is the box's title (drawing 5b): no title of its own under it.
    expect(box.queryByText("What to eat next")).toBeNull();
    await fireEvent.press(box.getByRole("button", { name: "Other ideas" }));
    expect(await screen.findByText("No more meals to suggest today.")).toBeTruthy();
  });

  it("without a plan the ideas' box is the one box, with Make my plan under it", async () => {
    const world = serverOf(() => ok(week([])));
    const box = await open(world);
    expect(await box.findByRole("button", { name: "Make my plan" })).toBeTruthy();
    expect(box.queryByTestId("meal-plan-box")).toBeNull();
    expect(box.getAllByTestId("meal-ideas-box")).toHaveLength(1);
    expect(box.queryByText("What to eat next")).toBeNull();
  });

  it("the Dashboard offers the plan's next meal; its Log meal opens Food's box and logs nothing; Food logs it, as one meal of the plan (Kd, 2026-11-02)", async () => {
    const world = serverOf(() => ok(week([RICE, SALMON])));
    const box = await open(world, files(), "Dashboard");
    const card = within(await box.findByTestId("recommended-box"));
    expect(card.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    // Whose meal it is: the lit choice says it, once.
    expect(await card.findByRole("radio", { name: "My plan", selected: true })).toBeTruthy();
    expect(card.queryByText("MY PLAN")).toBeNull();
    expect(card.queryByText("Picked for you")).toBeNull();
    await fireEvent.press(await card.findByRole("button", { name: "Log Rice + Dal" }));
    const food = within(await screen.findByTestId("meal-plan-box"));
    expect(screen.getByRole("tab", { name: "Food", selected: true })).toBeTruthy();
    await act(async () => { await new Promise((done) => setTimeout(done, 200)); });
    expect(world.meals).toHaveLength(0);
    await fireEvent.press(await food.findByRole("button", { name: "Log Rice + Dal" }));
    await waitFor(() => { expect(world.meals).toHaveLength(1); });
    const sent = posts(world, "/v1/nutrition/meals")[0]?.body as SentMeal & { planned: unknown };
    expect(sent.mealType).toBe("lunch");
    expect(sent.planned).toEqual({ day: TODAY, meal: 0 });
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    expect(await within(await screen.findByTestId("recommended-box")).findByRole("button", { name: "Log Salmon" })).toBeTruthy();
  });

  it("a plan with nothing today shows the app's ideas, each with its reason, and logs one (Kd, 31d-i's click-through)", async () => {
    const world = serverOf(() => ok(week([], {}, [OATS])), { "/v1/nutrition/suggestions": () => ok(WITH_IDEA) });
    const box = within(await (await open(world)).findByTestId("meal-plan-box"));
    expect(await box.findByText("No meals in your plan today.")).toBeTruthy();
    // Whose meal it is: the app's, never read as the plan's.
    expect(box.getByText("Picked for you")).toBeTruthy();
    expect(box.queryByText("MY PLAN")).toBeNull();
    expect(box.getByText(IDEA_WHY_WORDS.share)).toBeTruthy();
    expect(box.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    expect(box.queryByRole("button", { name: "Other ideas" })).toBeNull();
    expect(screen.queryByTestId("meal-ideas-box")).toBeNull();
    await fireEvent.press(box.getByRole("button", { name: "Log Paneer + Rice" }));
    await waitFor(() => { expect(world.meals).toHaveLength(1); });
    expect((posts(world, "/v1/nutrition/meals")[0]?.body as { planned?: unknown }).planned).toBeUndefined();
    // Add a meal opens the week on today, already asking which meal.
    await fireEvent.press(box.getByRole("button", { name: "Add a meal" }));
    expect(await screen.findByText(`Which meal on ${planDayName(TODAY)}?`)).toBeTruthy();
  });

  // 43h's round one, L5: its plate and its Recommended box each read the same page of a hundred meals.
  it("the Dashboard reads the day's meals once, for its plate and its plan together", async () => {
    const world = serverOf(() => ok(week([RICE, SALMON])));
    await render(<App extra={extra} ask={world.s.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files()} />);
    expect(await screen.findByRole("button", { name: "Log Rice + Dal" })).toBeTruthy();
    expect(await screen.findByLabelText(/kcal eaten of/)).toBeTruthy();
    expect(world.s.asked.filter((a) => a.path === "/v1/nutrition/meals" && a.search === "?limit=100")).toHaveLength(1);
  });

  it("on the Dashboard a plan with nothing today shows the app's idea, and More ideas opens Food's box", async () => {
    const world = serverOf(() => ok(week([], {}, [OATS])), { "/v1/nutrition/suggestions": () => ok(WITH_IDEA) });
    const card = within(await (await open(world, files(), "Dashboard")).findByTestId("recommended-box"));
    expect(await card.findByText("No meals in your plan today.")).toBeTruthy();
    expect(card.getByText("Picked for you")).toBeTruthy();
    expect(card.getByRole("button", { name: "See meal plan" })).toBeTruthy();
    expect(card.getByText(IDEA_WHY_WORDS.share)).toBeTruthy();
    expect(card.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    await fireEvent.press(card.getByRole("button", { name: "More ideas" }));
    expect(await within(await screen.findByTestId("meal-plan-box")).findByRole("button", { name: "Log Paneer + Rice" })).toBeTruthy();
  });

  // 43h, the re-check's N2: Log meal keeps its box in view until the person drags the page, and the plate's press after it was
  // scrolled down again as the boxes were laid out.
  it("the Dashboard's plate opens Food at its top, even after its Log meal", async () => {
    const world = serverOf(() => ok(week([RICE, SALMON])));
    const box = await open(world, files(), "Dashboard");
    const scrolled = jest.spyOn(ScrollView.prototype, "scrollTo");
    const laidOut = async () => {
      // The page's top: every piece round its title that is laid out hears it, the page's own among them.
      for (let at: ReturnType<typeof screen.getByText> | null = screen.getByText("Fuel Your Training"); at !== null; at = at.parent)
        if (at.props["onLayout"] !== undefined) await fireEvent(at, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 432, height: 300 } } });
      await fireEvent(screen.getByRole("tab", { name: "Meals" }), "layout", { nativeEvent: { layout: { y: 700 } } });
    };
    await fireEvent.press(await within(await box.findByTestId("recommended-box")).findByRole("button", { name: "Log Rice + Dal" }));
    expect(await screen.findByTestId("meal-plan-box")).toBeTruthy();
    scrolled.mockClear();
    await laidOut();
    expect(scrolled.mock.calls.length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    scrolled.mockClear();
    await fireEvent.press(await screen.findByRole("button", { name: /kcal eaten of/ }));
    await laidOut();
    expect(scrolled.mock.calls.map(([to]) => (typeof to === "object" ? to.y : to))).toEqual([0]);
    expect(screen.getByRole("tab", { name: "Meals", selected: true })).toBeTruthy();
  });

  it("the Dashboard's See meal plan opens the week itself (round one, L4)", async () => {
    const world = serverOf(() => ok(week([RICE])));
    const box = await open(world, files(), "Dashboard");
    await fireEvent.press(await within(await box.findByTestId("recommended-box")).findByRole("button", { name: "See meal plan" }));
    expect(await screen.findByText(/^Today · /)).toBeTruthy();
    // Closed, then back to today from another day: it stays closed (re-check, N1).
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    await fireEvent.press(screen.getByRole("button", { name: "Previous day" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Next day" }));
    await act(async () => { await new Promise((done) => setTimeout(done, 100)); });
    expect(screen.queryByText(/^Today · /)).toBeNull();
  });

  it("a second swap with no answer takes away the first swap's Undo (re-check, N2)", async () => {
    let first = true;
    const SWAP = `/v1/nutrition/diet-plan/days/${String(TODAY)}/swap`;
    const world = serverOf(() => ok(week([OATS, RICE])), {
      [SWAP]: () => {
        if (first) {
          first = false;
          return ok(week([TOFU, RICE]));
        }
        return Promise.reject(new Error("no signal"));
      },
    });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Oatmeal" }));
    expect(await box.findByRole("button", { name: "Undo the swap" })).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "Swap Tofu" }));
    expect(await box.findByText("No connection. Try again.")).toBeTruthy();
    expect(box.queryByText("Meal swapped.")).toBeNull();
    expect(box.queryByRole("button", { name: "Undo the swap" })).toBeNull();
  });
});

describe("Undo of a swap", () => {
  const SWAP = `/v1/nutrition/diet-plan/days/${String(TODAY)}/swap`;
  const DAY = `/v1/nutrition/diet-plan/days/${String(TODAY)}`;

  it("sends the day back whole as it stood, shows it, and is gone once used", async () => {
    const world = serverOf(() => ok(week([OATS, RICE])), { [SWAP]: () => ok(week([OATS, TOFU])), [DAY]: () => ok(week([OATS, RICE])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Oatmeal" }));
    expect(await box.findByRole("button", { name: "Undo the swap" })).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "Undo the swap" }));
    expect(await box.findByText("Meal put back.")).toBeTruthy();
    expect(box.queryByRole("button", { name: "Undo the swap" })).toBeNull();
    const sent = world.s.asked.find((a) => a.method === "PUT" && a.path === DAY)?.body as { meals: unknown };
    expect(sent.meals).toEqual([
      { mealType: "breakfast", items: [{ canonical: "oats", grams: 250 }] },
      { mealType: "lunch", items: [{ canonical: "rice_white", grams: 212 }, { canonical: "dal", grams: 150 }] },
    ]);
  });

  it("Undo tried again after a lost answer sends the same change, with the day it showed", async () => {
    let lost = true;
    const world = serverOf(() => ok(week([OATS, RICE])), {
      [SWAP]: () => ok(week([OATS, TOFU])),
      [DAY]: () => {
        if (lost) {
          lost = false;
          return Promise.reject(new Error("no signal"));
        }
        return ok(week([OATS, RICE]));
      },
    });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Oatmeal" }));
    await fireEvent.press(await box.findByRole("button", { name: "Undo the swap" }));
    expect(await box.findByText("No connection. Try again.")).toBeTruthy();
    // Undo is still offered, and tried again it is the same change.
    await fireEvent.press(box.getByRole("button", { name: "Undo the swap" }));
    expect(await box.findByText("Meal put back.")).toBeTruthy();
    const puts = world.s.asked.filter((a) => a.method === "PUT" && a.path === DAY).map((a) => a.body as { changeId: string; version: string });
    expect(puts).toHaveLength(2);
    // From the day the swap made: a change since is refused, never laid over.
    expect(puts[0]?.version).toBe(versionOf(TODAY, [OATS, TOFU]));
    expect(puts[1]?.changeId).toBe(puts[0]?.changeId);
  });

  it("a meal logged after the swap takes Undo away, so a logged meal's plan isn't changed under it", async () => {
    const world = serverOf(() => ok(week([RICE, SALMON])), { [SWAP]: () => ok(week([TOFU, SALMON])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Rice + Dal" }));
    await fireEvent.press(await box.findByRole("button", { name: "Log Tofu" }));
    expect(await box.findByText("Logged to Lunch.")).toBeTruthy();
    expect(box.queryByRole("button", { name: "Undo the swap" })).toBeNull();
  });
});

describe("making the plan", () => {
  const MAKE = "/v1/nutrition/diet-plan/make";

  it("trying again after a lost answer sends the same change, so the week is made once", async () => {
    let lost = true;
    const world = serverOf(() => ok(week([])), {
      [MAKE]: () => {
        if (lost) {
          lost = false;
          return Promise.reject(new Error("no signal"));
        }
        return ok(week([OATS]));
      },
    });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Make my plan" }));
    expect(await box.findByText("No connection. Try again.")).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "Make my plan" }));
    expect(await box.findByRole("button", { name: "Log Oatmeal" })).toBeTruthy();
    const ids = posts(world, MAKE).map((a) => (a.body as { changeId: string }).changeId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it("no plan: Make my plan makes the week, and today's first meal shows", async () => {
    const world = serverOf(() => ok(week([])), { [MAKE]: () => ok(week([OATS, RICE])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Make my plan" }));
    expect(await box.findByRole("button", { name: "Log Oatmeal" })).toBeTruthy();
    expect(box.getByText("Your week is ready.")).toBeTruthy();
  });

  it("a plan already there is replaced only after the box asks, and Keep my plan sends nothing", async () => {
    const world = serverOf(() => ok(week([RICE])), { [MAKE]: () => ok(week([TOFU])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "See the week" }));
    const sheet = within(await screen.findByTestId("sheet"));
    // At the top of the week, above the day's meals: never under them.
    const order = JSON.stringify(screen.toJSON());
    expect(order.indexOf("Make a new plan")).toBeLessThan(order.indexOf("kcal planned"));
    await fireEvent.press(sheet.getByRole("button", { name: "Make a new plan" }));
    expect(sheet.getByText("This replaces your whole week, and any changes you made to it.")).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Keep my plan" }));
    expect(posts(world, MAKE)).toHaveLength(0);
    await fireEvent.press(sheet.getByRole("button", { name: "Make a new plan" }));
    await fireEvent.press(sheet.getByRole("button", { name: "Make new plan" }));
    expect(await sheet.findByText(/Tofu/)).toBeTruthy();
    expect(posts(world, MAKE)).toHaveLength(1);
  });

  it("answers missing: no Make my plan; the ideas' own question is the one question asked", async () => {
    const world = serverOf(() => ok(week([], { make: { status: "needs_answers", missing: ["diet"] } })));
    const box = await open(world);
    expect(await box.findByTestId("meal-ideas-box")).toBeTruthy();
    await act(async () => { await new Promise((done) => setTimeout(done, 50)); });
    expect(box.queryByRole("button", { name: "Make my plan" })).toBeNull();
  });
});

// Setup no longer asks how a person eats (14f). The app never picks a meal on a guessed diet, so a press
// that would have it pick one asks the two food answers first, in their own box, and then does what was pressed.
describe("the food answers, asked where the app would pick a meal", () => {
  const SETUP = "/v1/users/me/onboarding";
  const MAKE = "/v1/nutrition/diet-plan/make";
  const NEEDS: DietPlanResponse["make"] = { status: "needs_answers", missing: ["diet", "mealsPerDay"] };
  /** The plan route as the server gives it: it cannot make a plan until both answers are stored. */
  const planOf = (held: ReturnType<typeof setupAnswers>, meals: Meal[], over: Partial<DietPlanResponse> = {}) => () =>
    ok(week(meals, { ...over, make: held.answers["diet"] === null || held.answers["mealsPerDay"] === null ? NEEDS : { status: "ok" } }));
  /** Inside the box: the page under it may hold a button of the same name. */
  const isOff = (name: string): unknown => {
    const state: unknown = within(screen.getByTestId("sheet")).getByRole("button", { name }).props.accessibilityState;
    return typeof state === "object" && state !== null && "disabled" in state ? state.disabled : undefined;
  };
  /** Presses `button`, then answers both questions in the box it opens. */
  const answerBothFrom = async (button: Parameters<typeof fireEvent.press>[0], done: string) => {
    await fireEvent.press(button);
    await answerBoth(done);
  };
  const answerBoth = async (done: string) => {
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByRole("header", { name: "How do you eat?" })).toBeTruthy();
    await waitFor(() => {
      expect(isOff("2 meals a day")).toBe(false);
    });
    expect(isOff(done)).toBe(true);
    await fireEvent.press(sheet.getByRole("button", { name: /^Vegetarian, no eggs\./ }));
    await fireEvent.press(sheet.getByRole("button", { name: "4 meals a day" }));
    await waitFor(() => {
      expect(isOff(done)).toBe(false);
    });
    await fireEvent.press(sheet.getByRole("button", { name: done }));
  };

  it("My plan with no plan yet: Make my plan asks them first, then makes the week with nothing more to press", async () => {
    const held = setupAnswers();
    const world = serverOf(planOf(held, [], { choice: "mine" }), { [SETUP]: held.route, [MAKE]: () => ok(week([OATS, RICE])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Make my plan" }));
    // Nothing is made on a guess.
    expect(posts(world, MAKE)).toHaveLength(0);
    await answerBoth("Make my plan");
    expect(await box.findByRole("button", { name: "Log Oatmeal" })).toBeTruthy();
    expect(box.getByText("Your week is ready.")).toBeTruthy();
    expect(posts(world, MAKE)).toHaveLength(1);
    expect(held.answers).toMatchObject({ diet: "vegetarian", mealsPerDay: 4 });
  });

  it("the box closed without both answers makes nothing, and Make my plan asks again", async () => {
    const held = setupAnswers();
    const world = serverOf(planOf(held, [], { choice: "mine" }), { [SETUP]: held.route, [MAKE]: () => ok(week([OATS])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Make my plan" }));
    const sheet = within(await screen.findByTestId("sheet"));
    await waitFor(() => {
      expect(isOff("2 meals a day")).toBe(false);
    });
    await fireEvent.press(sheet.getByRole("button", { name: /^Vegan\./ }));
    await fireEvent.press(sheet.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTestId("sheet")).toBeNull();
    });
    expect(posts(world, MAKE)).toHaveLength(0);
    await fireEvent.press(await box.findByRole("button", { name: "Make my plan" }));
    expect(await screen.findByRole("header", { name: "How do you eat?" })).toBeTruthy();
  });

  it("Swap on a plan of the person's own asks them first, then swaps that meal", async () => {
    const held = setupAnswers();
    const SWAP = `/v1/nutrition/diet-plan/days/${String(TODAY)}/swap`;
    const world = serverOf(planOf(held, [RICE]), { [SETUP]: held.route, [SWAP]: () => ok(week([TOFU])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Rice + Dal" }));
    expect(posts(world, SWAP)).toHaveLength(0);
    await answerBoth("Swap meal");
    expect(await box.findByText("Meal swapped.")).toBeTruthy();
    expect(posts(world, SWAP)).toHaveLength(1);
    expect((posts(world, SWAP)[0]?.body as { meal: number }).meal).toBe(0);
  });

  it("with both answers stored nothing is asked: Make my plan makes the week at once", async () => {
    const held = setupAnswers({ diet: "vegan", mealsPerDay: 3 });
    const world = serverOf(planOf(held, [], { choice: "mine" }), { [SETUP]: held.route, [MAKE]: () => ok(week([OATS])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Make my plan" }));
    expect(await box.findByRole("button", { name: "Log Oatmeal" })).toBeTruthy();
    expect(screen.queryByRole("header", { name: "How do you eat?" })).toBeNull();
    // Nothing saved, nothing asked: the answers are only read.
    expect(world.s.asked.filter((a) => a.path === SETUP && a.body !== undefined)).toEqual([]);
  });

  // Kd's click-through: after Start setup again cleared how he eats, the plan made before still logged with no question.
  it("Log meal on a plan made before asks first, and logs only once both answers are saved", async () => {
    const held = setupAnswers();
    const world = serverOf(planOf(held, [RICE, SALMON]), { [SETUP]: held.route });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Log Rice + Dal" }));
    expect(await screen.findByRole("header", { name: "How do you eat?" })).toBeTruthy();
    expect(posts(world, "/v1/nutrition/meals")).toHaveLength(0);
    await answerBoth("Log meal");
    await waitFor(() => {
      expect(posts(world, "/v1/nutrition/meals")).toHaveLength(1);
    });
    expect(held.answers).toMatchObject({ diet: "vegetarian", mealsPerDay: 4 });
  });

  // Review H2: a plan made before Start setup again, or a gym's, cannot say what is outside a diet nobody gave.
  it("with no diet, a plan's next meal and its week say how you eat is not known, and Answer opens the box", async () => {
    const held = setupAnswers();
    const world = serverOf(planOf(held, [RICE, SALMON]), { [SETUP]: held.route });
    const box = await open(world);
    expect(await box.findByText("Say how you eat to see which foods aren’t in your diet.")).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "See the week" }));
    const week = within(await screen.findByTestId("sheet"));
    expect(week.getByText("Say how you eat to see which foods aren’t in your diet.")).toBeTruthy();
    // From the week: the week steps aside for the box (review L1), one box on screen, and comes back after.
    await fireEvent.press(week.getByRole("button", { name: "Say how you eat" }));
    expect(await screen.findByRole("header", { name: "How do you eat?" })).toBeTruthy();
    expect(screen.getAllByTestId("sheet")).toHaveLength(1);
    await answerBoth("Done");
    await waitFor(() => {
      expect(screen.queryByRole("header", { name: "How do you eat?" })).toBeNull();
    });
    // Answered, the line goes everywhere.
    await waitFor(() => {
      expect(screen.queryByText("Say how you eat to see which foods aren’t in your diet.")).toBeNull();
    });
  });

  // Re-check N1: the diet alone decides the notes; with it given, the line would say something false.
  it("with the diet given and the meals a day still open, the line is gone and the server's own notes stand", async () => {
    const held = setupAnswers({ diet: "vegetarian" });
    const noted = { ...SALMON, outsideDiet: ["Salmon"] };
    const world = serverOf(() => ok(week([noted], { make: { status: "needs_answers", missing: ["mealsPerDay"] } })), { [SETUP]: held.route });
    const box = await open(world);
    expect(await box.findByText("Not in your diet: Salmon.")).toBeTruthy();
    expect(box.queryByText("Say how you eat to see which foods aren’t in your diet.")).toBeNull();
  });

  it("Log meal in the open week asks over it alone: the week steps aside and nothing is logged until both are saved", async () => {
    const held = setupAnswers();
    const world = serverOf(planOf(held, [RICE]), { [SETUP]: held.route });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "See the week" }));
    const week = within(await screen.findByTestId("sheet"));
    await fireEvent.press(week.getByRole("button", { name: "Log Rice + Dal" }));
    expect(await screen.findByRole("header", { name: "How do you eat?" })).toBeTruthy();
    expect(screen.getAllByTestId("sheet")).toHaveLength(1);
    expect(posts(world, "/v1/nutrition/meals")).toHaveLength(0);
    await answerBoth("Log meal");
    await waitFor(() => {
      expect(posts(world, "/v1/nutrition/meals")).toHaveLength(1);
    });
  });

  it("Build my own and Add a meal ask first too; ✕ adds nothing", async () => {
    const held = setupAnswers();
    const world = serverOf(planOf(held, [], { choice: "mine" }), { [SETUP]: held.route });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Build my own" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByRole("header", { name: "How do you eat?" })).toBeTruthy();
    expect(sheet.getByRole("button", { name: "Build my own" })).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTestId("sheet")).toBeNull();
    });
    await answerBothFrom(await box.findByRole("button", { name: "Build my own" }), "Build my own");
    // Answered, the week opens, and Add a meal asks nothing more.
    await fireEvent.press(await screen.findByRole("button", { name: "Add a meal" }));
    expect(screen.queryByRole("header", { name: "How do you eat?" })).toBeNull();
  });

  it("no calorie number yet: no Make my plan, as before", async () => {
    const world = serverOf(() => ok(week([], { choice: "mine", make: { status: "needs_plan", reason: "setup" } })));
    const box = await open(world);
    expect(await box.findByRole("button", { name: "Build my own" })).toBeTruthy();
    expect(box.queryByRole("button", { name: "Make my plan" })).toBeNull();
  });
});

describe("the week", () => {
  it("another day reads its meals with Swap and no Log; today's logged meal says so", async () => {
    const world = serverOf(() => ok(week([RICE], {}, [SALMON])));
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Log Rice + Dal" }));
    await waitFor(() => { expect(box.getByText("All of today’s meals are logged.")).toBeTruthy(); });
    await fireEvent.press(box.getByRole("button", { name: "See the week" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByText("Logged")).toBeTruthy();
    expect(sheet.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    expect(sheet.queryByRole("button", { name: "Swap Rice + Dal" })).toBeNull();
    expect(sheet.getByText("640 kcal planned · target 2,300 kcal")).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Next day" }));
    expect(sheet.getByRole("button", { name: "Swap Salmon" })).toBeTruthy();
    expect(sheet.queryByRole("button", { name: "Log Salmon" })).toBeNull();
  });

  it("the plan that cannot load says so, with Try again", async () => {
    const world = serverOf(() => ({ status: 500, body: { error: "server_error", message: "No." } }));
    const box = await open(world);
    expect(await box.findByText("Your meal plan couldn’t load.")).toBeTruthy();
    expect(box.getByRole("button", { name: "Try your meal plan again" })).toBeTruthy();
  });
});

describe("building your own plan (34e-ii-b)", () => {
  const DAY = `/v1/nutrition/diet-plan/days/${String(TODAY)}`;
  const MEASURES = (at: number) => `${DAY}/meals/${String(at)}/measures`;
  const GRAMS = { id: "g", name: "g", grams: 1 };
  const SEARCHED = {
    canonical: "oats_rolled", name: "Oats, rolled", kcal: 379, proteinG: 13.2, carbsG: 67.7, fatG: 6.5, fiberG: 10.1, serving: 40, unit: "g",
    source: "usda", measures: [GRAMS, { id: "usda-1", name: "cup", grams: 81 }], startsAt: { measure: "usda-1", amount: 1 }, startsKcal: 307,
  };
  const CUP_PRICED = () => ok({ items: [item("oats_rolled", "Oats, rolled", 81, 307)], totals: { kcalPoint: 307, kcalLow: 307, kcalHigh: 307, proteinG: 20, carbsG: 30, fatG: 5 } });
  const OAT_CUP = planned("lunch", 307, item("oats_rolled", "Oats, rolled", 81, 307));
  const puts = (world: ReturnType<typeof serverOf>) =>
    world.s.asked.filter((a) => a.method === "PUT" && a.path === DAY).map((a) => a.body as { changeId: string; version: string; meals: unknown[] });
  const seeWeek = async (box: Awaited<ReturnType<typeof open>>) => {
    await fireEvent.press(await box.findByRole("button", { name: "See the week" }));
    return within(await screen.findByTestId("sheet"));
  };
  const addOatsFromSearch = async () => {
    await fireEvent.changeText(await screen.findByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Save to your plan" }));
  };

  it("the worst thing: a meal changed sends every other meal as it showed, the changed food at its new amount, and the day it was changed from", async () => {
    const DAL_ONLY = planned("lunch", 320, item("dal", "Dal", 160, 320));
    const world = serverOf(() => ok(week([OATS, RICE])), {
      [MEASURES(1)]: () => ok({ measures: [[GRAMS], [GRAMS]] }),
      "/v1/nutrition/meals/preview": () => ok({ items: [item("dal", "Dal", 160, 320)], totals: { kcalPoint: 320, kcalLow: 320, kcalHigh: 320, proteinG: 20, carbsG: 30, fatG: 5 } }),
      [DAY]: () => ok(week([OATS, DAL_ONLY])),
    });
    const sheet = await seeWeek(await open(world));
    await fireEvent.press(sheet.getByRole("button", { name: "Change Rice + Dal" }));
    expect(await screen.findByText(`Lunch · ${planDayName(TODAY)}`)).toBeTruthy();
    // Rice off; Dal 10 g more.
    await fireEvent.press(screen.getByRole("button", { name: "Take Rice off" }));
    await fireEvent.press(screen.getByRole("button", { name: "Change Dal, 150 g" }));
    await fireEvent.press(await screen.findByRole("button", { name: "More" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Update Dal · 320 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Save to your plan" }));
    expect(await screen.findByText("Lunch saved.")).toBeTruthy();
    const [sent, ...more] = puts(world);
    expect(more).toEqual([]);
    expect(sent?.version).toBe(versionOf(TODAY, [OATS, RICE]));
    expect(sent?.meals).toEqual([
      { mealType: "breakfast", items: [{ canonical: "oats", grams: 250 }] },
      { mealType: "lunch", items: [{ canonical: "dal", measure: "g", amount: 160 }] },
    ]);
  });

  it("a food with the person's own numbers logs from the plan by those numbers, never as a food of the lists", async () => {
    const own = { ...item("own_mums_dal", "Mum's dal", 250, 247), nutritionSource: "own", proteinG: 12.3, carbsG: 30.1, fatG: 7.7, per100g: { kcal: 98.84, proteinG: 4.92, carbsG: 12.04, fatG: 3.08 } };
    const meal = { ...planned("dinner", 247), items: [own] };
    const world = serverOf(() => ok(week([meal])));
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Log Mum's dal" }));
    await waitFor(() => { expect(posts(world, "/v1/nutrition/meals")).toHaveLength(1); });
    const body = posts(world, "/v1/nutrition/meals")[0]?.body as { items: unknown[] };
    expect(body.items).toEqual([{ name: "Mum's dal", grams: 250, own: { proteinG: 12.3, carbsG: 30.1, fatG: 7.7 } }]);
  });

  it("from no plan: Build my own opens an empty week; a meal is added from the search to the day shown", async () => {
    const world = serverOf(() => ok(week([])), {
      "/v1/nutrition/foods": () => ok({ items: [SEARCHED] }),
      "/v1/nutrition/meals/preview": CUP_PRICED,
      [DAY]: () => ok(week([OAT_CUP])),
    });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Build my own" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByText("Nothing planned for this day.")).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Add a meal" }));
    expect(await screen.findByText(`Which meal on ${planDayName(TODAY)}?`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Lunch" }));
    await addOatsFromSearch();
    expect(await screen.findByText(`Lunch added to ${planDayName(TODAY)}.`)).toBeTruthy();
    expect(puts(world)[0]?.meals).toEqual([{ mealType: "lunch", items: [{ canonical: "oats_rolled", measure: "usda-1", amount: 1 }] }]);
    expect(puts(world)[0]?.version).toBe(versionOf(TODAY, []));
  });

  it("answers missing: no Make my plan, and Build my own is still offered", async () => {
    const world = serverOf(() => ok(week([], { make: { status: "needs_answers", missing: ["diet"] } })));
    const box = await open(world);
    expect(await box.findByRole("button", { name: "Build my own" })).toBeTruthy();
    expect(box.queryByRole("button", { name: "Make my plan" })).toBeNull();
  });

  it("a new meal goes in its place in the day: a breakfast before lunch", async () => {
    const world = serverOf(() => ok(week([RICE])), {
      "/v1/nutrition/foods": () => ok({ items: [SEARCHED] }),
      "/v1/nutrition/meals/preview": CUP_PRICED,
      [DAY]: () => ok(week([OATS, RICE])),
    });
    const sheet = await seeWeek(await open(world));
    await fireEvent.press(sheet.getByRole("button", { name: "Add a meal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Breakfast" }));
    await addOatsFromSearch();
    await screen.findByText(`Breakfast added to ${planDayName(TODAY)}.`);
    expect((puts(world)[0]?.meals as { mealType: string }[]).map((m) => m.mealType)).toEqual(["breakfast", "lunch"]);
  });

  it("Remove asks first; Keep it sends nothing; Remove meal sends the day without it", async () => {
    const world = serverOf(() => ok(week([OATS, RICE])), { [DAY]: () => ok(week([OATS])) });
    const sheet = await seeWeek(await open(world));
    await fireEvent.press(sheet.getByRole("button", { name: "Remove Rice + Dal" }));
    expect(await screen.findByText(`Lunch · Rice + Dal comes off ${planDayName(TODAY)} in your plan.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep it" }));
    expect(puts(world)).toEqual([]);
    await fireEvent.press(screen.getByRole("button", { name: "Remove Rice + Dal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Remove meal" }));
    expect(await screen.findByText(`Lunch removed from ${planDayName(TODAY)}.`)).toBeTruthy();
    expect(puts(world)[0]?.meals).toEqual([{ mealType: "breakfast", items: [{ canonical: "oats", grams: 250 }] }]);
    expect(puts(world)[0]?.version).toBe(versionOf(TODAY, [OATS, RICE]));
  });

  it("round one H2: a day changed on another phone is refused; the box closes, so nothing can be saved over the day as it is now; the week says why", async () => {
    let plan = week([OATS, RICE]);
    const world = serverOf(() => ok(plan), {
      [MEASURES(1)]: () => ok({ measures: [[GRAMS], [GRAMS]] }),
      [DAY]: () => refusal(409, "plan_changed", "Your plan has changed. Open it again to make this change."),
    });
    const sheet = await seeWeek(await open(world));
    const reads = () => world.s.asked.filter((a) => a.path === "/v1/nutrition/diet-plan").length;
    const before = reads();
    await fireEvent.press(sheet.getByRole("button", { name: "Change Rice + Dal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Take Rice off" }));
    // Meanwhile another phone took breakfast out and put dinner in.
    plan = week([RICE, SALMON]);
    await fireEvent.press(screen.getByRole("button", { name: "Save to your plan" }));
    expect(await screen.findByText("Your plan has changed. Open it again to make this change.")).toBeTruthy();
    await waitFor(() => { expect(reads()).toBeGreaterThan(before); });
    // The box is gone: there is no second Save to lay lunch over the new day's dinner.
    expect(screen.queryByRole("button", { name: "Save to your plan" })).toBeNull();
    expect(await screen.findByText("Your meal plan")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Change Salmon" })).toBeTruthy();
    // What was sent was the day as the box opened on it, with that day's version.
    const [sent, ...more] = puts(world);
    expect(more).toEqual([]);
    expect(sent?.version).toBe(versionOf(TODAY, [OATS, RICE]));
    expect((sent?.meals as { mealType: string }[]).map((m) => m.mealType)).toEqual(["breakfast", "lunch"]);
  });

  it("round one H3: Undo of a swap away from the person's own food sends it back by its own numbers", async () => {
    const own = { ...item("own_mums_dal", "Mum's dal", 250, 247), nutritionSource: "own", proteinG: 12.3, carbsG: 30.1, fatG: 7.7, per100g: { kcal: 98.84, proteinG: 4.92, carbsG: 12.04, fatG: 3.08 } };
    const mine = { ...planned("dinner", 247), items: [own] };
    const SWAP = `${DAY}/swap`;
    const world = serverOf(() => ok(week([mine])), { [SWAP]: () => ok(week([SALMON])), [DAY]: () => ok(week([mine])) });
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Swap Mum's dal" }));
    await fireEvent.press(await box.findByRole("button", { name: "Undo the swap" }));
    expect(await box.findByText("Meal put back.")).toBeTruthy();
    expect(puts(world)[0]?.meals).toEqual([{ mealType: "dinner", items: [{ name: "Mum's dal", grams: 250, own: { proteinG: 12.3, carbsG: 30.1, fatG: 7.7 } }] }]);
    expect(puts(world)[0]?.version).toBe(versionOf(TODAY, [SALMON]));
  });

  it("leaving a changed meal asks first; leaving one unchanged closes at once", async () => {
    const world = serverOf(() => ok(week([OATS, RICE])), { [MEASURES(1)]: () => ok({ measures: [[GRAMS], [GRAMS]] }) });
    const sheet = await seeWeek(await open(world));
    await fireEvent.press(sheet.getByRole("button", { name: "Change Rice + Dal" }));
    await screen.findByText(`Lunch · ${planDayName(TODAY)}`);
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByText("Your meal plan")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Change Rice + Dal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Take Rice off" }));
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(await screen.findByText(`Your changes to Lunch · ${planDayName(TODAY)} aren’t saved to your plan yet.`)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Leave without saving" }));
    expect(puts(world)).toEqual([]);
  });
});

describe("Suggested or My plan (31f)", () => {
  const CHOICE = "/v1/nutrition/diet-plan/choice";
  /** A server that keeps the pick, as the real one does, for a person whose week is `meals`. */
  function keeping(meals: Meal[], answerPick: (body: unknown) => Reply | null = () => null) {
    let picked: string | null = null;
    const plan = () => ok(week(meals, picked === null ? {} : { choice: picked as DietPlanResponse["choice"] }));
    return serverOf(plan, {
      "/v1/nutrition/suggestions": () => ok(WITH_IDEA),
      [CHOICE]: (body) => {
        const refused = answerPick(body);
        if (refused !== null) return refused;
        picked = (body as { choice: string }).choice;
        return plan();
      },
    });
  }
  const picks = (world: ReturnType<typeof serverOf>) => world.s.asked.filter((a) => a.method === "PUT" && a.path === CHOICE).map((a) => a.body);

  it("the worst thing: with a plan, My plan is picked; Suggested shows the app's ideas, is kept on the server, and the Dashboard shows the same", async () => {
    const world = keeping([RICE]);
    const box = await open(world);
    expect(await box.findByRole("radio", { name: "My plan", selected: true })).toBeTruthy();
    expect(box.getByRole("button", { name: "Log Rice + Dal" })).toBeTruthy();
    await fireEvent.press(box.getByRole("radio", { name: "Suggested" }));
    expect(await box.findByRole("button", { name: "Log Paneer + Rice" })).toBeTruthy();
    expect(box.getByRole("radio", { name: "Suggested", selected: true })).toBeTruthy();
    expect(box.queryByRole("button", { name: "Log Rice + Dal" })).toBeNull();
    expect(box.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    expect(picks(world)).toEqual([{ choice: "suggested" }]);
    // The Dashboard reads the same pick from the server.
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const card = within(await screen.findByTestId("recommended-box"));
    expect(await card.findByRole("radio", { name: "Suggested", selected: true })).toBeTruthy();
    expect(await card.findByRole("button", { name: "Log Paneer + Rice" })).toBeTruthy();
    // Back to My plan from the Dashboard: Food shows the plan again.
    await fireEvent.press(card.getByRole("radio", { name: "My plan" }));
    // The box is drawn again for the plan: it is looked for again.
    expect(await within(await screen.findByTestId("recommended-box")).findByRole("button", { name: "Log Rice + Dal" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("tab", { name: "What to eat" }));
    expect(await screen.findByRole("radio", { name: "My plan", selected: true })).toBeTruthy();
    expect(picks(world)).toEqual([{ choice: "suggested" }, { choice: "mine" }]);
  });

  it("no plan: Suggested is picked; My plan says there is none yet, and Build my own opens the week", async () => {
    const world = keeping([]);
    const box = await open(world);
    expect(await box.findByRole("radio", { name: "Suggested", selected: true })).toBeTruthy();
    await fireEvent.press(box.getByRole("radio", { name: "My plan" }));
    expect(await box.findByText("You don’t have a meal plan yet.")).toBeTruthy();
    expect(box.queryByRole("button", { name: "Log Paneer + Rice" })).toBeNull();
    await fireEvent.press(box.getByRole("button", { name: "Build my own" }));
    expect(within(await screen.findByTestId("sheet")).getByText("Nothing planned for this day.")).toBeTruthy();
  });

  it("on the Dashboard, My plan with none yet offers Build my own, which opens Food's week", async () => {
    const world = keeping([]);
    const card = within(await (await open(world, files(), "Dashboard")).findByTestId("recommended-box"));
    await fireEvent.press(await card.findByRole("radio", { name: "My plan" }));
    const after = within(await screen.findByTestId("recommended-box"));
    expect(await after.findByText("You don’t have a meal plan yet.")).toBeTruthy();
    await fireEvent.press(after.getByRole("button", { name: "Build my own" }));
    expect(await screen.findByText(/^Today · /)).toBeTruthy();
  });

  it("a pick with no answer goes back to what the server holds, and says so", async () => {
    const world = keeping([RICE], () => ({ status: 503, body: {} }));
    const box = await open(world);
    await fireEvent.press(await box.findByRole("radio", { name: "Suggested" }));
    expect(await box.findByText("No connection. Try again.")).toBeTruthy();
    expect(box.getByRole("radio", { name: "My plan", selected: true })).toBeTruthy();
    expect(box.getByRole("button", { name: "Log Rice + Dal" })).toBeTruthy();
  });
});

describe("Suggested or My plan: an older read landing after the pick (31f round one, B)", () => {
  it("on the Dashboard the picked chip stays lit when a read sent before the pick answers with the old choice", async () => {
    const CHOICE = "/v1/nutrition/diet-plan/choice";
    let picked: "suggested" | "mine" = "mine";
    let holdReads = false;
    const heldReads: (() => void)[] = [];
    let releasePick: (() => void) | null = null;
    const world = serverOf(
      async () => {
        // The answer is what the server holds when the read arrives; it may come back later.
        const body = week([RICE], { choice: picked });
        if (holdReads) await new Promise<void>((done) => { heldReads.push(done); });
        return ok(body);
      },
      {
        "/v1/nutrition/suggestions": () => ok(WITH_IDEA),
        [CHOICE]: async (body) => {
          await new Promise<void>((done) => { releasePick = done; });
          picked = (body as { choice: "suggested" | "mine" }).choice;
          return ok(week([RICE], { choice: picked }));
        },
      },
    );
    await open(world, files(), "Dashboard");
    const card = () => within(screen.getByTestId("recommended-box"));
    expect(await within(await screen.findByTestId("recommended-box")).findByRole("radio", { name: "My plan", selected: true })).toBeTruthy();
    await fireEvent.press(card().getByRole("radio", { name: "Suggested" }));
    // While the pick is on its way, the Dashboard is opened again: a read goes, and is held.
    holdReads = true;
    await fireEvent.press(screen.getByRole("tab", { name: "Food" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    await waitFor(() => { expect(heldReads.length).toBeGreaterThan(0); });
    const older = heldReads.splice(0);
    const lit = () => {
      expect(card().getByRole("radio", { name: "Suggested", selected: true })).toBeTruthy();
      expect(card().queryByRole("radio", { name: "My plan", selected: true })).toBeNull();
    };
    // The pick is answered: Suggested stays lit while the older read is still away.
    await act(async () => { releasePick?.(); await new Promise((done) => setTimeout(done, 20)); });
    lit();
    // The older read lands with My plan: Suggested stays lit; the read asked after the pick is still held.
    await act(async () => { for (const done of older) done(); await new Promise((done) => setTimeout(done, 20)); });
    lit();
    holdReads = false;
    await act(async () => { for (const done of heldReads.splice(0)) done(); await new Promise((done) => setTimeout(done, 20)); });
    lit();
  });
});

describe("the gym's meal plan (31g)", () => {
  const CHOICE = "/v1/nutrition/diet-plan/choice";
  const GYMS = "/v1/nutrition/gym-meal-plans";
  const IRON = "6f1c2d3e-4a5b-4c6d-8e7f-001122334455";
  const OAK = "6f1c2d3e-4a5b-4c6d-8e7f-001122334466";
  const gymMeal = (meal: Meal, outsideDiet: string[] = []) => ({ mealType: meal.mealType, items: meal.items, totals: meal.totals, outsideDiet });
  const under = { kcal: 1200, why: "floor" as const };
  function gymPlan(todayMeals: Meal[], todayUnder: typeof under | null = null, notInDiet: string[] = [], labelCaution: string | null = null) {
    return {
      id: "6f1c2d3e-4a5b-4c6d-8e7f-0011223344aa",
      name: "Lean week",
      writtenBy: "Sam",
      updatedAt: "2026-11-01T10:00:00.000Z",
      givenAt: "2026-11-01T10:00:00.000Z",
      days: [1, 2, 3, 4, 5, 6, 7].map((day) => {
        const meals = day === TODAY ? todayMeals.map((m) => gymMeal(m, notInDiet)) : [];
        return {
          day,
          meals,
          planned: { kcal: meals.reduce((n, m) => n + m.totals.kcalPoint, 0), proteinG: 0, carbsG: 0, fatG: 0 },
          version: versionOf(day, meals),
          under: day === TODAY ? todayUnder : null,
        };
      }),
      caution: FOOD_ALLERGY_CAUTION,
      labelCaution,
    };
  }
  const gym = (gymId: string, name: string, plan: ReturnType<typeof gymPlan> | null) => ({
    gymId, name, orgType: "gym", contact: { phone: null, email: "desk@ironhouse.com" }, plan,
  });
  /** A member of the gyms given, with their own week `mine`, starting where the server says it starts. */
  function member(gyms: ReturnType<typeof gym>[], mine: Meal[] = [], start: { choice: DietPlanResponse["choice"]; gymId: string | null } = { choice: "gym", gymId: IRON }) {
    let picked = start;
    const plan = () => ok(week(mine, { choice: picked.choice, choiceGymId: picked.gymId }));
    return serverOf(plan, {
      "/v1/nutrition/suggestions": () => ok(WITH_IDEA),
      [GYMS]: () => ok({ gyms }),
      [CHOICE]: (body) => {
        const b = body as { choice: DietPlanResponse["choice"]; gymId?: string };
        picked = { choice: b.choice, gymId: b.gymId ?? null };
        return plan();
      },
    });
  }
  const picks = (world: ReturnType<typeof serverOf>) => world.s.asked.filter((a) => a.method === "PUT" && a.path === CHOICE).map((a) => a.body);

  it("the worst thing: the gym's plan shows as the gym wrote it, by who wrote it, only from the gym the server names; Log meal logs it once, as a meal of no plan of the person's", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([OATS, RICE]))], [SALMON]);
    const box = await open(world);
    expect(await box.findByRole("radio", { name: "Iron House", selected: true })).toBeTruthy();
    expect(box.getByRole("radio", { name: "Suggested" })).toBeTruthy();
    expect(box.getByRole("radio", { name: "My plan" })).toBeTruthy();
    expect(box.queryByRole("radio", { name: "Oak Gym" })).toBeNull();
    expect(box.getByText("Lean week")).toBeTruthy();
    expect(box.getByText("By Sam · Iron House")).toBeTruthy();
    // The gym's next meal, never the person's own Salmon.
    expect(box.queryByRole("button", { name: "Log Salmon" })).toBeNull();
    expect(box.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    // Nothing on it can be changed from the phone.
    expect(box.queryByRole("button", { name: /^Swap/ })).toBeNull();
    const logOats = await box.findByRole("button", { name: "Log Oatmeal" });
    const press = logOats.props.onClick as (event: object) => void;
    await act(async () => {
      press({});
      press({});
      await Promise.resolve();
    });
    await waitFor(() => { expect(posts(world, "/v1/nutrition/meals")).toHaveLength(1); });
    const sent = posts(world, "/v1/nutrition/meals")[0]?.body as SentMeal & { planned?: unknown };
    expect(sent.items).toEqual([{ canonical: "oats", grams: 250 }]);
    expect(sent.mealType).toBe("breakfast");
    // Not a meal of the person's own plan: the server prices it as any meal logged by hand.
    expect(sent.planned).toBeUndefined();
    expect(await box.findByText("Logged to Breakfast.")).toBeTruthy();
    // The Dashboard shows the same choice and the gym's next meal.
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const card = within(await screen.findByTestId("recommended-box"));
    expect(await card.findByRole("radio", { name: "Iron House", selected: true })).toBeTruthy();
    expect(await card.findByText("By Sam · Iron House")).toBeTruthy();
  });

  it("32c-ii-b's worst thing: in the gym's week each Log meal logs the meal on its own row, with the warning beside it and the allergy line", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([OATS, SALMON], null, ["Salmon"]))]);
    const box = await open(world);
    const card = within(await box.findByTestId("gym-plan-box"));
    expect(await card.findByText("Lean week")).toBeTruthy();
    expect(card.getAllByText("Not in your diet: Salmon.")).toHaveLength(1);
    expect(card.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    await fireEvent.press(card.getByRole("button", { name: "See the week" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByText("Oatmeal 250\u00A0g")).toBeTruthy();
    expect(sheet.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Log Salmon" }));
    await waitFor(() => { expect(posts(world, "/v1/nutrition/meals")).toHaveLength(1); });
    const sent = posts(world, "/v1/nutrition/meals")[0]?.body as SentMeal;
    expect(sent.mealType).toBe("dinner");
    expect(sent.items).toEqual([{ canonical: "salmon", grams: 180 }]);
    expect(await sheet.findByText("Logged")).toBeTruthy();
    expect(sheet.getByRole("button", { name: "Log Oatmeal" })).toBeTruthy();
  });

  it("a member of two gyms picks from a box, so the switch stays one line; picking one sends that gym, and My plan shows their own again", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([OATS])), gym(OAK, "Oak Gym", null)], [SALMON]);
    const box = await open(world);
    await fireEvent.press(await box.findByRole("button", { name: "Iron House. Choose a place", selected: true }));
    const list = within(await screen.findByTestId("sheet"));
    expect(list.getByRole("button", { name: "Iron House", selected: true })).toBeTruthy();
    await fireEvent.press(list.getByRole("button", { name: "Oak Gym" }));
    expect(await box.findByText("Oak Gym hasn’t given you a meal plan.")).toBeTruthy();
    expect(box.getByRole("button", { name: "Oak Gym. Choose a place", selected: true })).toBeTruthy();
    // Suggested, the places, My plan: three parts, however many gyms there are.
    expect(box.queryByRole("radio", { name: "Iron House" })).toBeNull();
    await fireEvent.press(box.getByRole("radio", { name: "My plan" }));
    expect(await box.findByRole("button", { name: "Log Salmon" })).toBeTruthy();
    expect(picks(world)).toEqual([{ choice: "gym", gymId: OAK }, { choice: "mine" }]);
  });

  it.each([
    [4, ["Food 1", "Food 2", "Food 3", "Food 4"], null],
    [5, ["Food 1", "Food 2", "Food 3"], 2],
    [12, ["Food 1", "Food 2", "Food 3"], 9],
  ])("the Dashboard's box is no taller for a gym's meal of %i foods: four lines at most, and the rest one press away (43a)", async (many, shown, more) => {
    const names = Array.from({ length: many }, (_, i) => `Food ${String(i + 1)}`);
    const long = planned("breakfast", 900, ...names.map((name, i) => item(`food_${String(i)}`, name, 100, 75)));
    const world = member([gym(IRON, "Iron House", gymPlan([long], null, names))]);
    await open(world);
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const card = within(await screen.findByTestId("recommended-box"));
    expect(await card.findByText("Food 1")).toBeTruthy();
    expect(card.queryAllByText(/^Food \d+$/).map((one) => String(one.props.children))).toEqual(shown);
    // The note under it names a few and counts the rest, never silent about them.
    expect(card.getByText(more === null ? `Not in your diet: ${names.join(", ")}.` : `Not in your diet: Food 1, Food 2, Food 3 and ${String(more)} more.`)).toBeTruthy();
    if (more === null) {
      expect(card.queryByText(/^and \d+ more$/)).toBeNull();
      return;
    }
    await fireEvent.press(card.getByRole("button", { name: `See ${String(more)} more foods` }));
    expect(await screen.findByText("Iron House’s meal plan")).toBeTruthy();
    expect(within(await screen.findByTestId("sheet")).getByText(new RegExp(`Food ${String(many)} 100`))).toBeTruthy();
  });

  it("a gym that gave none says so, with Contact the gym opening an email already about the meal plan", async () => {
    const world = member([gym(IRON, "Iron House", null)]);
    const box = await open(world);
    expect(await box.findByText("Iron House hasn’t given you a meal plan.")).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "Contact the gym" }));
    expect(within(await screen.findByTestId("sheet")).getByRole("button", { name: "Email desk@ironhouse.com" })).toBeTruthy();
    // On the Dashboard too.
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    expect(await within(await screen.findByTestId("recommended-box")).findByText("Iron House hasn’t given you a meal plan.")).toBeTruthy();
  });

  it("a day under what the person may eat says so beside it, in the box, in the week and on the Dashboard", async () => {
    const LINE = "This day is under 1,200 kcal. Eating less than 1,200 kcal a day isn’t recommended.";
    const world = member([gym(IRON, "Iron House", gymPlan([OATS], under))]);
    const box = await open(world);
    expect(await box.findByText(LINE)).toBeTruthy();
    await fireEvent.press(box.getByRole("button", { name: "See the week" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByText(LINE)).toBeTruthy();
    expect(sheet.getByText("Lean week · By Sam")).toBeTruthy();
    expect(sheet.queryByRole("button", { name: /^Change|^Remove|^Swap/ })).toBeNull();
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    expect(await within(await screen.findByTestId("recommended-box")).findByText(LINE)).toBeTruthy();
  });

  it("the Dashboard's See meal plan opens the gym's week when the gym was just picked there, never the person's own", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([OATS]))], [SALMON], { choice: "mine", gymId: null });
    const box = await open(world);
    expect(await box.findByRole("button", { name: "Log Salmon" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const card = within(await screen.findByTestId("recommended-box"));
    await fireEvent.press(await card.findByRole("radio", { name: "Iron House" }));
    const picked = within(await screen.findByTestId("recommended-box"));
    expect(await picked.findByText("By Sam · Iron House")).toBeTruthy();
    await fireEvent.press(picked.getByRole("button", { name: "See meal plan" }));
    expect(await screen.findByText("Iron House’s meal plan")).toBeTruthy();
    expect(screen.queryByText("Your meal plan")).toBeNull();
  });

  it("for a vegetarian, a gym meal with meat says so, with the label line, and the meal is shown as the gym wrote it", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([OATS], null, ["Oatmeal"], DIET_LABEL_CAUTION))]);
    const box = await open(world);
    expect(await box.findByText("Not in your diet: Oatmeal.")).toBeTruthy();
    expect(box.getByText(DIET_LABEL_CAUTION)).toBeTruthy();
    expect(box.getByRole("button", { name: "Log Oatmeal" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const card = within(await screen.findByTestId("recommended-box"));
    expect(await card.findByText("Not in your diet: Oatmeal.")).toBeTruthy();
    expect(card.getByText(DIET_LABEL_CAUTION)).toBeTruthy();
  });

  it("43a: on the Dashboard a vegetarian's long gym meal names three foods the app cannot check and counts the rest; its plan and writer keep to two lines", async () => {
    const names = Array.from({ length: 7 }, (_, i) => `Food ${String(i + 1)}`);
    const long = planned("breakfast", 900, ...names.map((name, i) => ({ ...item(`usda_${String(i)}`, name, 100, 75), nutritionSource: "usda" as const })));
    await open(member([gym(IRON, "Iron House", gymPlan([long], null, [], DIET_LABEL_CAUTION))]));
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const card = within(await screen.findByTestId("recommended-box"));
    expect(await card.findByText("Diet info isn’t available for Food 1, Food 2, Food 3 and 4 more. Ask Iron House if it suits your diet.")).toBeTruthy();
    expect(card.getByText(DIET_LABEL_CAUTION)).toBeTruthy();
    expect(card.getByText("Lean week").props.numberOfLines).toBe(2);
    expect(card.getByText("By Sam · Iron House").props.numberOfLines).toBe(2);
  });

  // The food hunt's F1: only a food of the app's own list carries a diet. A real USDA name, read from this
  // folder's own USDA table.
  const USDA_CHICKEN = "Chicken, broilers or fryers, breast, meat and skin, cooked, roasted";
  const CHICKEN_RICE = planned("lunch", 600, item("usda_171477", USDA_CHICKEN, 150, 330), { ...item("rice_white", "Rice", 200, 270), nutritionSource: "curated" });
  const NOT_CHECKED = `Diet info isn’t available for ${USDA_CHICKEN}. Ask Iron House if it suits your diet.`;

  it("the worst thing (food hunt F1): a vegetarian is told a gym meal's foods the app cannot check, in the box, in the week and on the Dashboard", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([CHICKEN_RICE], null, [], DIET_LABEL_CAUTION))]);
    const box = await open(world);
    const card = within(await box.findByTestId("gym-plan-box"));
    expect(await card.findByText(NOT_CHECKED)).toBeTruthy();
    // The food of the app's own list is checked by the server, so it is never named.
    expect(card.queryByText(/Diet info isn’t available for .*Rice/)).toBeNull();
    expect(card.getByRole("button", { name: `Log ${USDA_CHICKEN} + Rice` })).toBeTruthy();
    await fireEvent.press(card.getByRole("button", { name: "See the week" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByText(NOT_CHECKED)).toBeTruthy();
    // The week has the label line too (food hunt F4), as the person's own week does.
    expect(sheet.getByText(DIET_LABEL_CAUTION)).toBeTruthy();
    expect(sheet.getByText(FOOD_ALLERGY_CAUTION)).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Close" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const dash = within(await screen.findByTestId("recommended-box"));
    expect(await dash.findByText(NOT_CHECKED)).toBeTruthy();
  });

  it("the week says which foods are not in the diet beside each meal, as the box does", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([OATS, SALMON], null, ["Salmon"], DIET_LABEL_CAUTION))]);
    const box = await open(world);
    await fireEvent.press(within(await box.findByTestId("gym-plan-box")).getByRole("button", { name: "See the week" }));
    const sheet = within(await screen.findByTestId("sheet"));
    // Salmon is said as not in the diet, never again as not checked; Oatmeal, a USDA food, as not checked.
    expect(sheet.getAllByText("Not in your diet: Salmon.").length).toBeGreaterThanOrEqual(1);
    expect(sheet.queryByText(/Diet info isn’t available for .*Salmon/)).toBeNull();
    expect(sheet.getAllByText("Diet info isn’t available for Oatmeal. Ask Iron House if it suits your diet.").length).toBeGreaterThanOrEqual(1);
  });

  it("somebody who eats everything is never told a food was not checked", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([CHICKEN_RICE]))]);
    const box = await open(world);
    expect(await box.findByRole("button", { name: `Log ${USDA_CHICKEN} + Rice` })).toBeTruthy();
    expect(box.queryByText(/Diet info isn’t available/)).toBeNull();
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const dash = within(await screen.findByTestId("recommended-box"));
    expect(await dash.findByText("By Sam · Iron House")).toBeTruthy();
    expect(dash.queryByText(/Diet info isn’t available/)).toBeNull();
  });

  it("a gym's day with no meals reads the same on Food and the Dashboard (food hunt F2): whose plan, the line, the app's ideas and the week", async () => {
    const world = member([gym(IRON, "Iron House", gymPlan([]))]);
    const box = await open(world);
    const card = within(await box.findByTestId("gym-plan-box"));
    expect(await card.findByText("No meals in this plan today.")).toBeTruthy();
    expect(card.getByText("By Sam · Iron House")).toBeTruthy();
    expect(await card.findByRole("button", { name: "Log Paneer + Rice" })).toBeTruthy();
    expect(card.queryByText("Your plan")).toBeNull();
    // The allergy line once, never the gym's and the ideas' both (round one, L1).
    expect(card.getAllByText(FOOD_ALLERGY_CAUTION)).toHaveLength(1);
    await fireEvent.press(card.getByRole("button", { name: "See the week" }));
    expect(await screen.findByText("Iron House’s meal plan")).toBeTruthy();
    await fireEvent.press(within(screen.getByTestId("sheet")).getByRole("button", { name: "Close" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    const dash = within(await screen.findByTestId("recommended-box"));
    expect(await dash.findByText("No meals in this plan today.")).toBeTruthy();
    expect(dash.getByText("By Sam · Iron House")).toBeTruthy();
    expect(dash.queryByText("Your plan")).toBeNull();
    expect(dash.queryByText("No meals in your plan today.")).toBeNull();
    expect(await dash.findByText("Paneer")).toBeTruthy();
  });

  it("a gym named by the choice that the gyms read doesn't hold is read again once, then the box shows what the server would start", async () => {
    let gymReads = 0;
    const world = serverOf(() => ok(week([], { choice: "gym", choiceGymId: OAK })), {
      "/v1/nutrition/suggestions": () => ok(WITH_IDEA),
      [GYMS]: () => {
        gymReads += 1;
        return ok({ gyms: [gym(IRON, "Iron House", gymPlan([OATS]))] });
      },
    });
    const box = await open(world);
    // Not stuck on loading: the app's ideas, as the server starts a choice with no meals of one's own.
    expect(await box.findByRole("button", { name: "Log Paneer + Rice" })).toBeTruthy();
    expect(gymReads).toBeGreaterThanOrEqual(2);
    // The choice drawn is the one lit.
    expect(box.getByRole("radio", { name: "Suggested", selected: true })).toBeTruthy();
    expect(box.queryByText("Lean week")).toBeNull();
  });

  it("the person's own plan's day under what they may eat says so too, never changed", async () => {
    // One line true for each reason a person holds no cut: under 18, pregnancy, a health yes.
    const LINE = "This day is under 2,150 kcal, the amount that keeps your weight. Your plan has no calorie cut, so eat at least that.";
    const own = week([OATS], { choice: "mine" });
    const days = own.days.map((d) => (d.day === TODAY ? { ...d, under: { kcal: 2150, why: "keeps_weight" as const } } : d));
    const world = serverOf(() => ok({ ...own, days }), { "/v1/nutrition/suggestions": () => ok(WITH_IDEA) });
    const box = await open(world);
    expect(await box.findByText(LINE)).toBeTruthy();
    expect(box.getByRole("button", { name: "Log Oatmeal" })).toBeTruthy();
  });
});
