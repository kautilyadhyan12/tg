import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { STANDARD_DISHES, type Dishware, type Meal, type NutritionTargetsResponse, type RecentFood } from "@app/shared";
import { App } from "../../src/App";
import type { TextStore } from "../../src/screens/food/outbox";
import type { Ask, AskInit } from "../../src/session/calls";
import { fakeServer, foodWeekReply, kept, lost, memoryStore, refusal, tokens, type Reply } from "../kit";

// ROADMAP 32b-ii-b: the rings' own numbers, and saved dishes, on the Food tab.
//
// The worst thing (the plan's line): own calories the safety rules forbid shown as if they were in
// use; or one person's dish seen or changed by another (the server's test, nutrition.dishOnce).

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();

const PLAN = { kcal: 2300, bmr: 1600, tdee: 2300, proteinG: 120, carbsG: 280, fatG: 75, noCalorieCut: false };
const OWN = { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 };
const targets = (over: Partial<NutritionTargetsResponse> = {}): NutritionTargetsResponse => ({
  targets: PLAN,
  missing: [],
  targetWrongSide: false,
  source: "app",
  appTargets: PLAN,
  own: null,
  ownHeld: null,
  ...over,
});

const OATS = {
  canonical: "oats_rolled",
  name: "Oats, rolled",
  kcal: 379,
  proteinG: 13.2,
  carbsG: 67.7,
  fatG: 6.5,
  fiberG: 10.1,
  serving: 40,
  unit: "g",
  source: "usda",
  measures: [
    { id: "g", name: "g", grams: 1 },
    { id: "usda-1", name: "cup", grams: 81 },
  ],
  startsAt: { measure: "usda-1", amount: 1 },
  startsKcal: 307,
};
const item = (grams: number, kcal: number, measure: { id: string; name: string; amount: number }) => ({
  name: "Oats, rolled",
  canonical: "oats_rolled",
  gramsPoint: grams,
  gramsRange: [grams, grams],
  portionSource: measure.id === "dish" ? "user_dishware" : "default",
  nutritionSource: "usda",
  kcalPoint: kcal,
  kcalLow: kcal,
  kcalHigh: kcal,
  proteinG: 10,
  carbsG: 50,
  fatG: 5,
  measure,
});
const totals = (kcal: number) => ({ kcalPoint: kcal, kcalLow: kcal, kcalHigh: kcal, proteinG: 10, carbsG: 50, fatG: 5 });
const dish = (id: string, label: string, containerClass = "cereal_bowl", volumeMl = 375): Dishware => ({
  id,
  label,
  containerClass,
  volumeMl,
  foodHint: null,
  createdAt: "2026-10-29T08:00:00.000Z",
});
const BOWL = dish("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "My blue bowl");
const STANDARD_BOWL_ID = "00000000-0000-4000-8000-00000000d153";

interface State {
  recent?: RecentFood[];
  targets: NutritionTargetsResponse;
  /** How a save of the daily numbers answers; by default as the server does with no rule against it. */
  put?: (body: Record<string, unknown>) => Reply;
  dishes: Dishware[];
  /** A dish's save has no signal. */
  dishLost?: boolean;
  /** A dish's save is made, and its answer lost on the way back. */
  dishMadeLost?: boolean;
  meals: Meal[];
  mealLost?: boolean;
}

type Sent = { method: string; path: string; body: Record<string, unknown> | undefined };

function server(state: State) {
  const base = fakeServer({
    "/v1/auth/refresh": () => ({ status: 200, body: { tokens: tokens(2) } }),
    "/v1/nutrition/foods": () => ({ status: 200, body: { items: [OATS] } }),
    "/v1/nutrition/foods/recent": () => ({ status: 200, body: { items: state.recent ?? [] } }),
    "/v1/nutrition/food-week": (_body, search) => ({ status: 200, body: foodWeekReply(search === "?days=30" ? 30 : 7) }),
  });
  const sent: Sent[] = [];
  const answer = (reply: Reply) => ({ ok: reply.status < 300, status: reply.status, json: () => Promise.resolve(reply.body) });
  const priced = (body: { items: Record<string, unknown>[] }) => {
    const items = body.items.map((i) => {
      if (typeof i.dishwareId === "string") {
        const d = [...STANDARD_DISHES, ...state.dishes].find((x) => x.id === i.dishwareId);
        if (d === undefined) return null;
        const grams = Math.round(d.volumeMl * Number(i.fillLevel) * 0.4);
        return item(grams, Math.round(grams * 3.79), { id: "dish", name: d.label, amount: Number(i.fillLevel) });
      }
      if (i.from !== undefined && i.canonical === undefined) return state.meals[0]?.items[Number(i.from)] ?? null;
      return item(81, 307, { id: "usda-1", name: "cup", amount: 1 });
    });
    return items.includes(null)
      ? refusal(400, "unknown_dishware", "Dishware not found.")
      : { status: 200, body: { items, totals: totals(items.reduce((n, i) => n + (i?.kcalPoint ?? 0), 0)) } };
  };
  const ask: Ask = async (url: string, init: AskInit) => {
    const path = new URL(url).pathname;
    const method = init.method ?? "GET";
    const body = init.body === undefined ? undefined : (JSON.parse(init.body) as Record<string, unknown>);
    const dishId = /^\/v1\/nutrition\/dishware\/([0-9a-f-]{36})$/.exec(path)?.[1];
    const mealId = /^\/v1\/nutrition\/meals\/([0-9a-f-]{36})(\/measures|\/preview)?$/.exec(path);
    const mine = path === "/v1/nutrition/targets" || path === "/v1/nutrition/dishware" || dishId !== undefined || path.startsWith("/v1/nutrition/meals");
    if (!mine) return base.ask(url, init);
    sent.push({ method, path, body });
    if (path === "/v1/nutrition/targets") {
      if (method === "GET") return answer({ status: 200, body: state.targets });
      if (body === undefined) return answer(refusal(400, "validation_error", "body"));
      const put = state.put?.(body);
      if (put !== undefined) return answer(put);
      const own = body.source === "own" ? { kcal: Number(body.kcal), proteinG: Number(body.proteinG), carbsG: Number(body.carbsG), fatG: Number(body.fatG) } : state.targets.own;
      state.targets =
        body.source === "own" && own !== null
          ? targets({ source: "own", own, targets: { ...PLAN, ...own } })
          : targets({ own });
      return answer({ status: 200, body: state.targets });
    }
    if (path === "/v1/nutrition/dishware") {
      if (method === "GET") return answer({ status: 200, body: { items: state.dishes, nextCursor: null } });
      if (state.dishLost === true) return lost() as never;
      const id = String(body?.id);
      const known = state.dishes.find((d) => d.id === id);
      if (known !== undefined) return answer({ status: 200, body: { dishware: known } });
      const made = dish(id, String(body?.label), String(body?.containerClass), Number(body?.volumeMl));
      state.dishes = [made, ...state.dishes];
      if (state.dishMadeLost === true) return lost() as never;
      return answer({ status: 201, body: { dishware: made } });
    }
    if (dishId !== undefined) {
      const everybody = STANDARD_DISHES.find((d) => d.id === dishId);
      if (method === "PATCH" && everybody !== undefined && !state.dishes.some((d) => d.id === dishId)) state.dishes = [...state.dishes, dish(everybody.id, everybody.label, everybody.containerClass, everybody.volumeMl)];
      const at = state.dishes.findIndex((d) => d.id === dishId);
      const had = state.dishes[at];
      if (had === undefined) return answer(refusal(404, "not_found", "Not found"));
      if (method === "DELETE") {
        state.dishes = state.dishes.filter((d) => d.id !== dishId);
        return answer({ status: 204, body: undefined });
      }
      const renamed = {
        ...had,
        label: typeof body?.label === "string" ? body.label : had.label,
        ...(body?.volumeMl === undefined ? {} : { volumeMl: Number(body.volumeMl) }),
        ...(typeof body?.containerClass === "string" ? { containerClass: body.containerClass } : {}),
      };
      state.dishes = state.dishes.map((d) => (d.id === dishId ? renamed : d));
      return answer({ status: 200, body: { dishware: renamed } });
    }
    if (path === "/v1/nutrition/meals/preview") return answer(priced(body as { items: Record<string, unknown>[] }));
    if (mealId !== null && mealId[2] === "/measures") return answer({ status: 200, body: { measures: (state.meals[0]?.items ?? []).map(() => OATS.measures) } });
    if (mealId !== null && mealId[2] === "/preview") return answer(priced(body as { items: Record<string, unknown>[] }));
    if (method === "POST" && path === "/v1/nutrition/meals") {
      if (state.mealLost === true) return lost() as never;
      const p = priced(body as { items: Record<string, unknown>[] });
      if (p.status !== 200) return answer(p);
      const b = body as { id: string; mealName: string; takenAt: string; mealType: Meal["mealType"] };
      const out = p.body as { items: Meal["items"]; totals: Meal["totals"] };
      const meal: Meal = { id: b.id, takenAt: b.takenAt, mealType: b.mealType, mealName: b.mealName, items: out.items, totals: out.totals, confirmed: true, origin: "manual", portionSource: "default", nutritionSources: ["usda"], calcVersion: 1, itemsVersion: "v1" };
      state.meals = [meal, ...state.meals];
      return answer({ status: 201, body: { meal } });
    }
    if (method === "PATCH" && mealId !== null) {
      const p = priced(body as { items: Record<string, unknown>[] });
      if (p.status !== 200) return answer(p);
      const out = p.body as { items: Meal["items"]; totals: Meal["totals"] };
      const meal = state.meals[0];
      if (meal === undefined) return answer(refusal(404, "not_found", "Not found"));
      const now = { ...meal, items: out.items, totals: out.totals, itemsVersion: "v2" };
      state.meals = [now];
      return answer({ status: 200, body: { meal: now } });
    }
    return answer({ status: 200, body: { items: state.meals, nextCursor: null } });
  };
  return { ask, sent, asked: base.asked };
}

function files(): () => TextStore {
  let kept: string | null = null;
  return () => ({
    read: () => Promise.resolve(kept),
    write: (text) => {
      kept = text;
      return Promise.resolve();
    },
  });
}

async function openFood(state: State) {
  const s = server(state);
  await render(<App extra={extra} ask={s.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files()} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
  return s;
}

const puts = (s: ReturnType<typeof server>) => s.sent.filter((a) => a.method === "PUT");
const dishPosts = (s: ReturnType<typeof server>) => s.sent.filter((a) => a.method === "POST" && a.path === "/v1/nutrition/dishware");

async function changeNumbers() {
  await fireEvent.press(await screen.findByRole("button", { name: "Change your daily numbers" }));
}

/** Search for oats in Breakfast's add box and pick it. */
async function pickOats() {
  await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
  await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
  // Five seconds for the search result: twice on GitHub (runs 43631717949 and 43680633858, a 70-second file on a busy
  // machine) the default second ran out before it was drawn; on the laptop it passes even with the search slowed to 3 s.
  await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup, USDA" }, { timeout: 5000 }));
}

describe("32c-ii-a's worst thing: a meal is saved with the amount the bowl showed", () => {
  it("each of the four bowls prices and saves its own fill, and Your meal's cards and the logged meal show what the button said", async () => {
    const state: State = { targets: targets(), dishes: [BOWL], meals: [] };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("radio", { name: "My blue bowl · 375 ml" }));
    // The fake server weighs a bowl as 375 ml × fill × 0.4 g, at 3.79 kcal a gram: every tile its own.
    for (const [words, fill, grams, kcal] of [
      ["quarter full", 0.25, 38, 144],
      ["three quarters full", 0.75, 113, 428],
      ["full", 1, 150, 569],
      ["half full", 0.5, 75, 284],
    ] as const) {
      await fireEvent.press(screen.getByRole("radio", { name: `My blue bowl, ${words}` }));
      expect(screen.getByRole("radio", { name: `My blue bowl, ${words}` }).props.accessibilityState).toMatchObject({ selected: true });
      expect(await screen.findByRole("button", { name: `Add Oats, rolled · ${String(kcal)} kcal` }, { timeout: 5000 })).toBeTruthy();
      expect(screen.getByText(`= ${String(grams)} g`)).toBeTruthy();
      expect(s.sent.filter((a) => a.path === "/v1/nutrition/meals/preview").at(-1)?.body).toEqual({ items: [{ canonical: "oats_rolled", dishwareId: BOWL.id, fillLevel: fill }] });
    }
    await fireEvent.press(screen.getByRole("button", { name: "Add Oats, rolled · 284 kcal" }));
    // Your meal: the row and the four cards are the half bowl's numbers, never another tile's.
    expect(await screen.findByLabelText("284 kcal, 10 g protein, 50 g carbs, 5 g fat")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change Oats, rolled, My blue bowl, half full · 75 g" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Save meal to / }));
    await waitFor(() => {
      expect(state.meals).toHaveLength(1);
    });
    const posted = s.sent.find((a) => a.method === "POST" && a.path === "/v1/nutrition/meals");
    expect(posted?.body).toMatchObject({ items: [{ canonical: "oats_rolled", dishwareId: BOWL.id, fillLevel: 0.5 }] });
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 284 kcal" }));
    expect(await screen.findByRole("button", { name: "Change Oats, rolled, My blue bowl, half full · 75 g" })).toBeTruthy();
  });
});

describe("the worst thing: own calories the safety rules forbid are never shown as in use", () => {
  it("numbers the server refuses are said in the box, and the rings stay on the app's plan", async () => {
    const state: State = {
      targets: targets(),
      dishes: [],
      meals: [],
      put: (body) => (body.source === "own" ? refusal(400, "own_targets_below_floor", "Daily calories cannot go below 1,200 kcal.") : { status: 500, body: {} }),
    };
    const s = await openFood(state);
    expect(await screen.findByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
    await changeNumbers();
    await fireEvent.press(screen.getByRole("button", { name: "My own. Set your own numbers" }));
    // "My own" starts from the app's numbers.
    expect(screen.getByLabelText("Calories (kcal)").props.value).toBe("2300");
    await fireEvent.changeText(screen.getByLabelText("Calories (kcal)"), "900");
    await fireEvent.press(screen.getByRole("button", { name: "Use my numbers" }));
    expect(await screen.findByText("Daily calories cannot go below 1,200 kcal.")).toBeTruthy();
    expect(puts(s)).toHaveLength(1);
    expect(puts(s)[0]?.body).toEqual({ source: "own", kcal: 900, proteinG: 120, carbsG: 280, fatG: 75 });
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
    expect(screen.queryByLabelText(/Calories, 0 of 900 kcal/)).toBeNull();
    expect(screen.queryByText("These are your own daily numbers.")).toBeNull();
    expect(screen.queryByText("Now using your own numbers.")).toBeNull();
  });

  it("after a save, draws the next read of the numbers whatever it says: a health answer changed since holds them back (review, H2)", async () => {
    const held = targets({ own: OWN, ownHeld: { code: "no_cut_below_maintenance", maintenanceKcal: 2300, reasons: ["health_answer"] } });
    // The server takes the save, and by the next read the health answer changed on the web.
    const state: State = { targets: held, dishes: [], meals: [], put: () => ({ status: 200, body: targets({ source: "own", own: OWN, targets: { ...PLAN, ...OWN } }) }) };
    await openFood(state);
    await changeNumbers();
    await fireEvent.press(screen.getByRole("button", { name: "My own. 2,000 kcal · Protein 150 g · Carbs 200 g · Fat 60 g" }));
    await fireEvent.press(screen.getByRole("button", { name: "Use my numbers" }));
    expect(await screen.findByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
    expect(screen.getByText("Your plan holds no calorie cut now, so your own calories can’t be used below 2,300 kcal a day, what keeps your weight.")).toBeTruthy();
    expect(screen.queryByLabelText(/of 2,000 kcal/)).toBeNull();
    expect(screen.queryByText("Now using your own numbers.")).toBeNull();
  });

  it("own numbers the server holds back are kept, and the rings show the plan's with the reason", async () => {
    const held = { ...PLAN, noCalorieCut: true };
    await openFood({
      targets: targets({ targets: held, appTargets: held, own: { kcal: 1500, proteinG: 100, carbsG: 150, fatG: 50 }, ownHeld: { code: "no_cut_below_maintenance", maintenanceKcal: 2300, reasons: ["under_18"] } }),
      dishes: [],
      meals: [],
    });
    expect(await screen.findByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
    expect(screen.getByText("Your plan holds no calorie cut now, so your own calories can’t be used below 2,300 kcal a day, what keeps your weight.")).toBeTruthy();
    expect(screen.queryByText("These are your own daily numbers.")).toBeNull();
    expect(screen.queryByLabelText(/of 1,500 kcal/)).toBeNull();
  });
});

describe("the daily numbers", () => {
  it("uses the person's own numbers once the server has them, and says so on the card", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [] };
    const s = await openFood(state);
    await changeNumbers();
    await fireEvent.press(screen.getByRole("button", { name: "My own. Set your own numbers" }));
    await fireEvent.changeText(screen.getByLabelText("Calories (kcal)"), "2000");
    await fireEvent.changeText(screen.getByLabelText("Protein (g)"), "150");
    await fireEvent.changeText(screen.getByLabelText("Carbs (g)"), "200");
    await fireEvent.changeText(screen.getByLabelText("Fat (g)"), "60");
    expect(screen.getByText("Your protein, carbs and fat come to 1,940 kcal. They don’t have to match your calories.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Use my numbers" }));
    expect(await screen.findByText("Now using your own numbers.")).toBeTruthy();
    expect(puts(s)[0]?.body).toEqual({ source: "own", ...OWN });
    expect(screen.getByLabelText("Calories, 0 of 2,000 kcal")).toBeTruthy();
    // Said once: the card's own line waits until the word of the save has gone.
    expect(screen.queryByText("These are your own daily numbers.")).toBeNull();
  });

  it("a save of the daily numbers reads the week in food again, so its line moves to them (34f-ii)", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [] };
    const s = await openFood(state);
    const weekReads = () => s.asked.filter((a) => a.path === "/v1/nutrition/food-week").length;
    // The week is read once for the page: its plates of the days and its Week tab (32c-i).
    await waitFor(() => { expect(weekReads()).toBeGreaterThan(0); });
    const before = weekReads();
    await changeNumbers();
    await fireEvent.press(screen.getByRole("button", { name: "My own. Set your own numbers" }));
    await fireEvent.changeText(screen.getByLabelText("Calories (kcal)"), "2000");
    await fireEvent.changeText(screen.getByLabelText("Protein (g)"), "150");
    await fireEvent.changeText(screen.getByLabelText("Carbs (g)"), "200");
    await fireEvent.changeText(screen.getByLabelText("Fat (g)"), "60");
    await fireEvent.press(screen.getByRole("button", { name: "Use my numbers" }));
    expect(await screen.findByText("Now using your own numbers.")).toBeTruthy();
    await waitFor(() => { expect(weekReads()).toBeGreaterThan(before); });
  });

  it("switches back to the app's plan and keeps the person's own numbers", async () => {
    const state: State = { targets: targets({ source: "own", own: OWN, targets: { ...PLAN, ...OWN } }), dishes: [], meals: [] };
    const s = await openFood(state);
    expect(await screen.findByLabelText("Calories, 0 of 2,000 kcal")).toBeTruthy();
    await changeNumbers();
    await fireEvent.press(screen.getByRole("button", { name: "App’s plan. 2,300\u00a0kcal · Protein\u00a0120\u00a0g · Carbs\u00a0280\u00a0g · Fat\u00a075\u00a0g" }));
    await fireEvent.press(screen.getByRole("button", { name: "Use the app’s plan" }));
    expect(await screen.findByText("Now using the app’s plan.")).toBeTruthy();
    expect(puts(s)[0]?.body).toEqual({ source: "app" });
    expect(screen.getByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
    await changeNumbers();
    expect(screen.getByRole("button", { name: "My own. 2,000\u00a0kcal · Protein\u00a0150\u00a0g · Carbs\u00a0200\u00a0g · Fat\u00a060\u00a0g" })).toBeTruthy();
  });

  it("says the most it takes, not \"whole numbers\", for a number past it (review, L2)", async () => {
    const s = await openFood({ targets: targets(), dishes: [], meals: [] });
    await changeNumbers();
    await fireEvent.press(screen.getByRole("button", { name: "My own. Set your own numbers" }));
    await fireEvent.changeText(screen.getByLabelText("Calories (kcal)"), "25000");
    expect(screen.getByText("Calories go up to 20,000 kcal a day; protein, carbs and fat up to 2,000 g.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Use my numbers" }));
    expect(puts(s)).toHaveLength(0);
    await fireEvent.changeText(screen.getByLabelText("Calories (kcal)"), "2000");
    await fireEvent.changeText(screen.getByLabelText("Protein (g)"), "3000");
    expect(screen.getByText("Calories go up to 20,000 kcal a day; protein, carbs and fat up to 2,000 g.")).toBeTruthy();
  });

  it("with no signal says so and changes nothing", async () => {
    const s = await openFood({ targets: targets(), dishes: [], meals: [], put: () => lost() });
    await changeNumbers();
    await fireEvent.press(screen.getByRole("button", { name: "My own. Set your own numbers" }));
    await fireEvent.press(screen.getByRole("button", { name: "Use my numbers" }));
    expect(await screen.findByText("No connection. Try again.")).toBeTruthy();
    expect(puts(s)).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
  });
});

describe("saved dishes", () => {
  it("a dish saved with no answer is sent again under the same id, saved once, and picked", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [], dishLost: true };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("radio", { name: "New dish" }));
    await fireEvent.changeText(screen.getByLabelText("Name your dish"), "Soup bowl");
    await fireEvent.press(screen.getByRole("radio", { name: "Bowl · 375 ml" }));
    // The food's own Add waits while the dish is being saved.
    expect(screen.queryByRole("button", { name: /^Add Oats, rolled/ })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Save dish" }));
    expect(await screen.findByText("No connection. Try again.")).toBeTruthy();
    delete state.dishLost;
    await fireEvent.press(screen.getByRole("button", { name: "Save dish" }));
    expect(await screen.findByRole("radio", { name: "Soup bowl · 375 ml", selected: true })).toBeTruthy();
    const sent = dishPosts(s).map((p) => p.body);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toEqual({ label: "Soup bowl", containerClass: "cereal_bowl", volumeMl: 375, id: sent[0]?.id });
    expect(sent[1]?.id).toBe(sent[0]?.id);
    expect(state.dishes).toHaveLength(1);
  });

  it("keeps the size typed now when a dish saved without an answer is sent again changed (review, L1)", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [], dishMadeLost: true };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("radio", { name: "New dish" }));
    await fireEvent.changeText(screen.getByLabelText("Name your dish"), "Soup bowl");
    await fireEvent.press(screen.getByRole("radio", { name: "Bowl · 375 ml" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save dish" }));
    expect(await screen.findByText("No connection. Try again.")).toBeTruthy();
    // The server has the bowl; the person changes it to a mug and saves again.
    delete state.dishMadeLost;
    await fireEvent.press(screen.getByRole("radio", { name: "Mug · 325 ml" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save dish" }));
    expect(await screen.findByRole("radio", { name: "Soup bowl · 325 ml", selected: true })).toBeTruthy();
    expect(state.dishes).toHaveLength(1);
    expect(state.dishes[0]).toMatchObject({ label: "Soup bowl", volumeMl: 325, containerClass: "mug" });
    expect(s.sent.filter((a) => a.method === "PATCH").map((a) => a.body)).toEqual([{ label: "Soup bowl", containerClass: "mug", volumeMl: 325 }]);
  });

  it("weighs a food with a saved dish once how full it was is picked, and logs it with the dish", async () => {
    const state: State = { targets: targets(), dishes: [BOWL], meals: [] };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("radio", { name: "My blue bowl · 375 ml" }));
    expect(screen.getByText("Pick how full it was.")).toBeTruthy();
    expect(screen.queryByLabelText("Amount")).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "My blue bowl, half full" }));
    const add = await screen.findByRole("button", { name: "Add Oats, rolled · 284 kcal" });
    const previews = s.sent.filter((a) => a.path === "/v1/nutrition/meals/preview");
    expect(previews.at(-1)?.body).toEqual({ items: [{ canonical: "oats_rolled", dishwareId: BOWL.id, fillLevel: 0.5 }] });
    await fireEvent.press(add);
    await fireEvent.press(await screen.findByRole("button", { name: /^Save meal to / }));
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    await waitFor(() => {
      expect(state.meals).toHaveLength(1);
    });
    const posted = s.sent.find((a) => a.method === "POST" && a.path === "/v1/nutrition/meals");
    expect(posted?.body).toMatchObject({ items: [{ canonical: "oats_rolled", dishwareId: BOWL.id, fillLevel: 0.5 }] });
    expect(await screen.findByRole("button", { name: "Oats, rolled, 284 kcal" })).toBeTruthy();
  });

  it("changes a logged food's amount to a saved dish", async () => {
    const meal: Meal = {
      id: "33333333-3333-4333-8333-333333333333",
      takenAt: new Date().toISOString(),
      mealType: "breakfast",
      mealName: "Oats, rolled",
      items: [item(81, 307, { id: "usda-1", name: "cup", amount: 1 })] as Meal["items"],
      totals: totals(307),
      confirmed: true,
      origin: "manual",
      portionSource: "default",
      nutritionSources: ["usda"],
      calcVersion: 1,
      itemsVersion: "v1",
    };
    const state: State = { targets: targets(), dishes: [BOWL], meals: [meal] };
    const s = await openFood(state);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Change Oats, rolled, 1 × cup · 81 g" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "My blue bowl · 375 ml" }));
    await fireEvent.press(screen.getByRole("radio", { name: "My blue bowl, three quarters full" }));
    expect(await screen.findByText("= 113 g")).toBeTruthy();
    expect(screen.getByText(/^428 kcal · Meal total/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(s.sent.some((a) => a.method === "PATCH")).toBe(true);
    });
    expect(s.sent.find((a) => a.method === "PATCH")?.body).toMatchObject({ items: [{ from: 0, canonical: "oats_rolled", dishwareId: BOWL.id, fillLevel: 0.75 }] });
  });

  it("a dish's size changed prices the amount again, in Add to a meal (round one, H1)", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [] };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("radio", { name: "Bowl · 375 ml" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "Bowl, half full" }));
    const previews = () => s.sent.filter((a) => a.path === "/v1/nutrition/meals/preview").length;
    await waitFor(() => {
      expect(previews()).toBeGreaterThan(0);
    });
    const before = previews();
    await fireEvent.press(screen.getByRole("button", { name: "Edit your dishes" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit Bowl" }));
    await fireEvent.changeText(screen.getByLabelText("Its size in ml"), "500");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved Bowl, 500 ml.");
    await waitFor(() => {
      expect(previews()).toBeGreaterThan(before);
    });
  });

  it("renames a dish, and removes one only after asking", async () => {
    const SMALL = dish("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "Travel mug", "mug", 400);
    const state: State = { targets: targets(), dishes: [BOWL, SMALL], meals: [] };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("button", { name: "Edit your dishes" }));
    await fireEvent.press(screen.getByRole("button", { name: "Edit My blue bowl" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Soup bowl");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved Soup bowl, 375 ml.")).toBeTruthy();
    expect(s.sent.find((a) => a.method === "PATCH")?.body).toEqual({ label: "Soup bowl" });

    // Its size, alone (Kd's click-through, 2026-10-30): a size that is no size holds Save.
    await fireEvent.press(await screen.findByRole("button", { name: "Edit Soup bowl" }));
    await fireEvent.changeText(screen.getByLabelText("Its size in ml"), "0");
    expect(screen.getByText("Type its size in ml, from 1 to 10,000.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(s.sent.filter((a) => a.method === "PATCH")).toHaveLength(1);
    await fireEvent.changeText(screen.getByLabelText("Its size in ml"), "450");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved Soup bowl, 450 ml.")).toBeTruthy();
    expect(s.sent.filter((a) => a.method === "PATCH")[1]?.body).toEqual({ volumeMl: 450 });

    await fireEvent.press(await screen.findByRole("button", { name: "Remove Travel mug" }));
    expect(screen.getByText("Travel mug comes off your dishes. Meals you logged with it keep their amounts.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep it" }));
    expect(s.sent.filter((a) => a.method === "DELETE")).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Remove Travel mug" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove dish" }));
    expect(await screen.findByText("Travel mug removed.")).toBeTruthy();
    expect(s.sent.filter((a) => a.method === "DELETE").map((a) => a.path)).toEqual([`/v1/nutrition/dishware/${SMALL.id}`]);
    expect(state.dishes.map((d) => d.label)).toEqual(["Soup bowl"]);
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("radio", { name: "Soup bowl · 450 ml" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Travel mug · 400 ml" })).toBeNull();
  });

  it("keeps a dish that a meal waiting to be sent was weighed with", async () => {
    const state: State = { targets: targets(), dishes: [BOWL], meals: [], mealLost: true };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("radio", { name: "My blue bowl · 375 ml" }));
    await fireEvent.press(screen.getByRole("radio", { name: "My blue bowl, full" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Add Oats, rolled · / }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Save meal to / }));
    expect(await screen.findByText("Waiting to send")).toBeTruthy();
    await pickOats();
    await fireEvent.press(await screen.findByRole("button", { name: "Edit your dishes" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove My blue bowl" }));
    expect(screen.getByText("A meal waiting to be sent uses My blue bowl. Go online to send it, then remove the dish.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove dish" })).toBeNull();
    expect(s.sent.filter((a) => a.method === "DELETE")).toHaveLength(0);
  });
});

/** The phone's back button, on the box that is open. */
async function pressBack() {
  const top = screen.getAllByTestId("sheet").at(-1);
  if (top === undefined) throw new Error("no box is open");
  await fireEvent(top, "requestClose");
}

describe("the dishes everybody has (Kd, 32b-ii-b: keep them, and a way to make your own)", () => {
  it("says what is missing when Save dish is pressed with a name and no size, and saves once a size is picked", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [] };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("radio", { name: "New dish" }));
    await fireEvent.changeText(screen.getByLabelText("Name your dish"), "Steel bowl");
    expect(screen.getByText("Pick how big it is: Cup, Mug, Bowl or Another size.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save dish" }));
    expect(dishPosts(s)).toHaveLength(0);
    expect(screen.getByText("Pick how big it is: Cup, Mug, Bowl or Another size.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Another size" }));
    expect(screen.getByText("Type its size in ml, from 1 to 10,000.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Its size in ml"), "450");
    expect(screen.queryByText(/^Type its size in ml/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Save dish" }));
    expect(await screen.findByRole("radio", { name: "Steel bowl · 450 ml", selected: true })).toBeTruthy();
    expect(dishPosts(s).map((p) => p.body)).toEqual([expect.objectContaining({ label: "Steel bowl", containerClass: "custom", volumeMl: 450 })]);
  });

  it("offers a mug and a bowl with no dish saved, weighs a food with one, and lets the person change one for themselves (Kd's click-through, 2026-10-30)", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [] };
    const s = await openFood(state);
    await pickOats();
    for (const name of ["Mug · 325 ml", "Bowl · 375 ml", "New dish"]) expect(await screen.findByRole("radio", { name })).toBeTruthy();
    // Oats have a cup of their own: the cup everybody has is not offered a second time.
    expect(screen.getByRole("radio", { name: "cup · 81 g" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Cup · 240 ml" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Edit your dishes" }));
    expect(screen.queryByRole("button", { name: "Remove Bowl" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reset Bowl" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Edit Bowl" }));
    await fireEvent.changeText(screen.getByLabelText("Its size in ml"), "500");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved Bowl, 500 ml.")).toBeTruthy();
    expect(s.sent.find((a) => a.method === "PATCH")?.path).toBe(`/v1/nutrition/dishware/${STANDARD_BOWL_ID}`);
    await fireEvent.press(screen.getByRole("button", { name: "Reset Bowl" }));
    expect(await screen.findByText("Bowl is back to 375 ml.")).toBeTruthy();
    expect(s.sent.filter((a) => a.method === "DELETE").map((a) => a.path)).toEqual([`/v1/nutrition/dishware/${STANDARD_BOWL_ID}`]);
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "Bowl · 375 ml" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Bowl, half full" }));
    await waitFor(() => {
      expect(s.sent.filter((a) => a.path === "/v1/nutrition/meals/preview").at(-1)?.body).toEqual({ items: [{ canonical: "oats_rolled", dishwareId: STANDARD_DISHES[2].id, fillLevel: 0.5 }] });
    }, { timeout: 5000 });
    expect(dishPosts(s)).toHaveLength(0);
  });
});

describe("Kd's click-through (32b-ii-b): back goes one step, a count shows its grams, a food last had by a dish opens at it", () => {
  it("goes back one step at a time: renaming a dish, your dishes, the food's amount, the foods, then closes", async () => {
    await openFood({ targets: targets(), dishes: [BOWL], meals: [] });
    await pickOats();
    await fireEvent.press(await screen.findByRole("button", { name: "Edit your dishes" }));
    await fireEvent.press(screen.getByRole("button", { name: "Edit My blue bowl" }));
    expect(screen.getByText("Edit My blue bowl")).toBeTruthy();
    await pressBack();
    expect(await screen.findByText("Your dishes")).toBeTruthy();
    expect(screen.queryByText("Edit My blue bowl")).toBeNull();
    await pressBack();
    expect(await screen.findByRole("radio", { name: "My blue bowl · 375 ml" })).toBeTruthy();
    expect(screen.getByLabelText("Amount")).toBeTruthy();
    await pressBack();
    expect(await screen.findByLabelText("Search food")).toBeTruthy();
    expect(screen.queryByLabelText("Amount")).toBeNull();
    await pressBack();
    await waitFor(() => {
      expect(screen.queryByLabelText("Search food")).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Add to Breakfast" })).toBeTruthy();
  });

  it("goes back from a new dish to the amount, and from a logged food to its meal", async () => {
    const meal: Meal = {
      id: "44444444-4444-4444-8444-444444444444",
      takenAt: new Date().toISOString(),
      mealType: "breakfast",
      mealName: "Oats, rolled",
      items: [item(81, 307, { id: "usda-1", name: "cup", amount: 1 })] as Meal["items"],
      totals: totals(307),
      confirmed: true,
      origin: "manual",
      portionSource: "default",
      nutritionSources: ["usda"],
      calcVersion: 1,
      itemsVersion: "v1",
    };
    await openFood({ targets: targets(), dishes: [], meals: [meal] });
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Change Oats, rolled, 1 × cup · 81 g" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "New dish" }));
    expect(screen.getByLabelText("Name your dish")).toBeTruthy();
    await pressBack();
    expect(screen.queryByLabelText("Name your dish")).toBeNull();
    expect(screen.getByLabelText("Amount")).toBeTruthy();
    await pressBack();
    expect(await screen.findByRole("button", { name: "Remove meal" })).toBeTruthy();
    expect(screen.queryByLabelText("Amount")).toBeNull();
  });

  it("opens a food logged by a dish the person still has at that dish and how full, to change it", async () => {
    const meal: Meal = {
      id: "55555555-5555-4555-8555-555555555555",
      takenAt: new Date().toISOString(),
      mealType: "breakfast",
      mealName: "Oats, rolled",
      items: [item(113, 428, { id: "dish", name: "My blue bowl", amount: 0.75 })] as Meal["items"],
      totals: totals(428),
      confirmed: true,
      origin: "manual",
      portionSource: "user_dishware",
      nutritionSources: ["usda"],
      calcVersion: 1,
      itemsVersion: "v1",
    };
    await openFood({ targets: targets(), dishes: [BOWL], meals: [meal] });
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 428 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Change Oats, rolled, My blue bowl, three quarters full · 113 g" }));
    expect(await screen.findByRole("radio", { name: "My blue bowl, three quarters full", selected: true })).toBeTruthy();
    expect(await screen.findByText("= 113 g")).toBeTruthy();
  });

  const loggedInBowl = (): Meal => ({
    id: "55555555-5555-4555-8555-555555555555",
    takenAt: new Date().toISOString(),
    mealType: "breakfast",
    mealName: "Oats, rolled",
    items: [item(113, 428, { id: "dish", name: "My blue bowl", amount: 0.75 })] as Meal["items"],
    totals: totals(428),
    confirmed: true,
    origin: "manual",
    portionSource: "user_dishware",
    nutritionSources: ["usda"],
    calcVersion: 1,
    itemsVersion: "v1",
  });

  it("a food logged by a dish since made bigger opens at its logged grams, so Save rewrites nothing (round one, L2)", async () => {
    const meal = loggedInBowl();
    await openFood({ targets: targets(), dishes: [dish(BOWL.id, BOWL.label, "cereal_bowl", 600)], meals: [meal] });
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 428 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Change Oats, rolled, My blue bowl, three quarters full · 113 g" }));
    await waitFor(() => {
      expect(screen.getByLabelText("Amount").props.value).toBe("113");
    });
    expect(screen.getByRole("radio", { name: "grams", selected: true })).toBeTruthy();
  });

  it("a dish's size changed prices the amount again, in a logged food's box (re-check)", async () => {
    const meal = loggedInBowl();
    const s = await openFood({ targets: targets(), dishes: [BOWL], meals: [meal] });
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 428 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Change Oats, rolled, My blue bowl, three quarters full · 113 g" }));
    await screen.findByText("= 113 g");
    await fireEvent.press(screen.getByRole("button", { name: "Edit your dishes" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit My blue bowl" }));
    await fireEvent.changeText(screen.getByLabelText("Its size in ml"), "750");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved My blue bowl, 750 ml.");
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("= 225 g")).toBeTruthy();
    expect(s.sent.some((a) => a.path === `/v1/nutrition/meals/${meal.id}/preview`)).toBe(true);
  });

  it("un-picks a dish, a measure and how full when they are tapped again, back to the food's usual amount", async () => {
    await openFood({ targets: targets(), dishes: [BOWL], meals: [] });
    await pickOats();
    // A dish tapped again: back to a cup, the amount oats start at.
    await fireEvent.press(await screen.findByRole("radio", { name: "My blue bowl · 375 ml" }));
    await fireEvent.press(screen.getByRole("radio", { name: "My blue bowl, half full" }));
    expect(screen.getByRole("radio", { name: "My blue bowl, half full", selected: true })).toBeTruthy();
    // How full tapped again: not picked.
    await fireEvent.press(screen.getByRole("radio", { name: "My blue bowl, half full" }));
    expect(screen.getByText("Pick how full it was.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "My blue bowl · 375 ml" }));
    expect(screen.getByRole("radio", { name: "cup · 81 g", selected: true })).toBeTruthy();
    expect(screen.getByLabelText("Amount").props.value).toBe("1");
    // Grams tapped again: back to the cup.
    await fireEvent.press(screen.getByRole("radio", { name: "grams" }));
    expect(screen.getByRole("radio", { name: "grams", selected: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "grams" }));
    expect(screen.getByRole("radio", { name: "cup · 81 g", selected: true })).toBeTruthy();
    // The usual one tapped again: none picked, and nothing can be added until one is.
    await fireEvent.press(screen.getByRole("radio", { name: "cup · 81 g" }));
    expect(screen.getByRole("radio", { name: "cup · 81 g", selected: false })).toBeTruthy();
    expect(screen.getByText("Pick an amount.")).toBeTruthy();
    expect(screen.queryByLabelText("Amount")).toBeNull();
    expect(screen.getByRole("button", { name: "Add Oats, rolled" }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole("radio", { name: "grams" }));
    expect(screen.getByLabelText("Amount").props.value).toBe("100");
  });

  it("opens a food last had by a dish at the person's own dish of that name, and at none where two share it (review, L3)", async () => {
    const recentOats: RecentFood = {
      canonical: "oats_rolled",
      source: "usda",
      item: item(150, 568, { id: "dish", name: "Bowl", amount: 0.5 }) as RecentFood["item"],
      add: { measure: "usda-1", amount: 1 },
      measures: OATS.measures,
    };
    const mine = dish("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "Bowl", "bowl", 500);
    const s = await openFood({ targets: targets(), dishes: [mine], meals: [], recent: [recentOats] });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Oats, rolled, Bowl, half full/ }));
    await waitFor(() => {
      expect(s.sent.filter((a) => a.path === "/v1/nutrition/meals/preview").at(-1)?.body).toEqual({ items: [{ canonical: "oats_rolled", dishwareId: mine.id, fillLevel: 0.5 }] });
    }, { timeout: 5000 });
    await screen.unmount();

    // Two of the person's own share the name: it opens where the server starts it, never at a guess.
    const other = dish("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "Bowl", "bowl", 700);
    await openFood({ targets: targets(), dishes: [mine, other], meals: [], recent: [recentOats] });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Oats, rolled, Bowl, half full/ }));
    expect(await screen.findByRole("radio", { name: "cup · 81 g", selected: true })).toBeTruthy();
  });

  it("shows what a count weighs beside it, as the server works it out", async () => {
    await openFood({ targets: targets(), dishes: [], meals: [] });
    await pickOats();
    expect(await screen.findByText("= 81 g")).toBeTruthy();
    expect(screen.getByText("cup")).toBeTruthy();
  });

  it("opens a food last had by a saved dish at that dish and how full, and at its count where the dish is gone", async () => {
    const recentOats = (dishName: string): RecentFood => ({
      canonical: "oats_rolled",
      source: "usda",
      item: item(150, 568, { id: "dish", name: dishName, amount: 0.75 }) as RecentFood["item"],
      add: { measure: "usda-1", amount: 1 },
      measures: OATS.measures,
    });
    const s = await openFood({ targets: targets(), dishes: [BOWL], meals: [], recent: [recentOats("My blue bowl")] });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Oats, rolled, My blue bowl, three quarters full/ }));
    expect(await screen.findByRole("radio", { name: "My blue bowl, three quarters full", selected: true })).toBeTruthy();
    await waitFor(() => {
      expect(s.sent.filter((a) => a.path === "/v1/nutrition/meals/preview").at(-1)?.body).toEqual({ items: [{ canonical: "oats_rolled", dishwareId: BOWL.id, fillLevel: 0.75 }] });
    }, { timeout: 5000 });
    await screen.unmount();

    // The dish was removed since: the food opens at a cup of it, as the server starts it.
    await openFood({ targets: targets(), dishes: [], meals: [], recent: [recentOats("My blue bowl")] });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Oats, rolled, My blue bowl, three quarters full/ }));
    expect(await screen.findByLabelText("Amount")).toBeTruthy();
    expect(screen.getByLabelText("Amount").props.value).toBe("1");
    expect(screen.getByRole("radio", { name: "cup · 81 g", selected: true })).toBeTruthy();
  });
});

describe("33g: dishes, amounts and the 30 days (the food hunt, 2026-11-30)", () => {
  it("C1: a dish a food on the meal being built uses cannot be removed until the meal is logged", async () => {
    const state: State = { targets: targets(), dishes: [BOWL], meals: [] };
    const s = await openFood(state);
    await pickOats();
    await fireEvent.press(await screen.findByRole("radio", { name: "My blue bowl · 375 ml" }));
    await fireEvent.press(screen.getByRole("radio", { name: "My blue bowl, half full" }));
    await fireEvent.press(await screen.findByRole("button", { name: /^Add Oats, rolled · / }, { timeout: 5000 }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add another food" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup, USDA" }, { timeout: 5000 }));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit your dishes" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove My blue bowl" }));
    expect(screen.getByText("A food on this meal uses My blue bowl. Log the meal, then remove the dish.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove dish" })).toBeNull();
    expect(s.sent.filter((a) => a.method === "DELETE")).toHaveLength(0);
  });

  it("C2: removing the dish a logged meal was shared out over keeps the meal's amounts, as the box promises", async () => {
    const shared = { id: "dish", name: BOWL.label, amount: 1, share: 0.5 };
    const halves = [item(75, 284, shared), { ...item(75, 120, shared), name: "Banana", canonical: "banana" }] as Meal["items"];
    const meal: Meal = {
      id: "99999999-9999-4999-8999-999999999999", takenAt: new Date().toISOString(), mealType: "lunch", mealName: "Lunch plate", items: halves, totals: totals(404),
      confirmed: true, origin: "manual", portionSource: "user_dishware", nutritionSources: ["usda"], calcVersion: 1, itemsVersion: "v1",
    };
    const state: State = { targets: targets(), dishes: [BOWL], meals: [meal] };
    const s = await openFood(state);
    await fireEvent.press(await screen.findByRole("button", { name: "Lunch plate, 404 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Edit your dishes" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Remove My blue bowl" }));
    expect(screen.getByText("My blue bowl comes off your dishes. Meals you logged with it keep their amounts.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Remove dish" }));
    expect(await screen.findByText("My blue bowl removed.")).toBeTruthy();
    expect(s.sent.filter((a) => a.method === "PATCH")).toHaveLength(0);
    expect(screen.queryByText(/no longer shared out/)).toBeNull();
    expect(state.meals[0]?.items.map((i) => i.gramsPoint)).toEqual([75, 75]);
  });

  it("C3: an amount over what the server takes for one food is said and can't be added, with or without a signal", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [] };
    await openFood(state);
    await pickOats();
    // 130 cups of oats at 81 g each is 10.5 kg.
    await fireEvent.changeText(await screen.findByLabelText("Amount"), "130");
    expect(await screen.findByText("That comes to more than 10 kg. Pick a smaller amount.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Add Oats, rolled · / })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Amount"), "123");
    expect(screen.queryByText("That comes to more than 10 kg. Pick a smaller amount.")).toBeNull();
  });

  it("B5: a save of the daily numbers reads the 30 days again too, so its bars move to them", async () => {
    const state: State = { targets: targets(), dishes: [], meals: [] };
    const s = await openFood(state);
    await fireEvent.press(await screen.findByRole("tab", { name: "Week" }));
    await fireEvent.press(await screen.findByRole("radio", { name: "30 days" }));
    const monthReads = () => s.asked.filter((a) => a.path === "/v1/nutrition/food-week" && a.search === "?days=30").length;
    await waitFor(() => { expect(monthReads()).toBeGreaterThan(0); });
    const before = monthReads();
    await changeNumbers();
    await fireEvent.press(screen.getByRole("button", { name: "My own. Set your own numbers" }));
    await fireEvent.changeText(screen.getByLabelText("Calories (kcal)"), "2000");
    await fireEvent.changeText(screen.getByLabelText("Protein (g)"), "150");
    await fireEvent.changeText(screen.getByLabelText("Carbs (g)"), "200");
    await fireEvent.changeText(screen.getByLabelText("Fat (g)"), "60");
    await fireEvent.press(screen.getByRole("button", { name: "Use my numbers" }));
    expect(await screen.findByText("Now using your own numbers.")).toBeTruthy();
    await waitFor(() => { expect(monthReads()).toBeGreaterThan(before); });
  });
});
