import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { AppState } from "react-native";
import { mealTypeAtHour, type Meal, type NutritionTargetsResponse, type RecentFood } from "@app/shared";
import { mealTypeName } from "../../src/screens/food/day";
import { App } from "../../src/App";
import { Credits } from "../../src/screens/food/SourceLine";
import type { TextStore } from "../../src/screens/food/outbox";
import type { Ask, AskInit } from "../../src/session/calls";
import { RAVI, fakeServer, foodWeekReply, kept, lost, memoryStore, setupAnswers, tokens, type Reply, type Route } from "../kit";

const extra = { copyName: "Feature 2", apiUrl: "http://localhost:3000" };
const noWait = () => Promise.resolve();
const ok = (body: unknown) => (): Reply => ({ status: 200, body });

const PLAN = { kcal: 2300, bmr: 1600, tdee: 2300, proteinG: 120, carbsG: 280, fatG: 75, noCalorieCut: false };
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
const item = (grams: number, kcal: number) => ({
  name: "Oats, rolled",
  canonical: "oats_rolled",
  gramsPoint: grams,
  gramsRange: [grams, grams],
  portionSource: "default",
  nutritionSource: "usda",
  kcalPoint: kcal,
  kcalLow: kcal,
  kcalHigh: kcal,
  proteinG: 10.7,
  carbsG: 54.8,
  fatG: 5.3,
  measure: { id: "usda-1", name: "cup", amount: grams / 81 },
});
const totals = (kcal: number) => ({ kcalPoint: kcal, kcalLow: kcal, kcalHigh: kcal, proteinG: 10.7, carbsG: 54.8, fatG: 5.3 });

function savedMeal(id: string, body: { mealName: string; takenAt: string; mealType?: string }): Meal {
  return {
    id,
    takenAt: body.takenAt,
    mealType: (body.mealType ?? null) as Meal["mealType"],
    mealName: body.mealName,
    items: [item(81, 307)] as Meal["items"],
    totals: totals(307),
    confirmed: true,
    origin: "manual",
    portionSource: "default",
    nutritionSources: ["usda"],
    calcVersion: 1,
    itemsVersion: "v1",
  };
}

/** The phone's file for each person, kept across a restart of the app. */
function files() {
  const kept = new Map<string, string>();
  const store = (userId: string): TextStore => ({
    read: () => Promise.resolve(kept.get(userId) ?? null),
    write: (text) => {
      kept.set(userId, text);
      return Promise.resolve();
    },
  });
  return { kept, store };
}

interface Food {
  meals: Meal[];
  targets?: NutritionTargetsResponse;
  /** How a meal's save answers; by default as the server does (32a: one meal for an id). */
  save?: (body: { id: string }) => Reply;
  /** The day's list has no answer (a flaky signal). */
  listFails?: boolean;
  /** A change to a meal: no signal (`lost`), or made and its answer lost on the way back (`made_lost`),
   *  or refused as made from an older state of the meal (`changed`). */
  patch?: "lost" | "made_lost" | "changed";
  /** Each change the server made, by its id: sent again, it is made once (0172). */
  made?: string[];
  recent?: RecentFood[];
}

type Edit = { from?: number; canonical?: string; measure?: string; amount?: number };

/** The meal's foods after an edit, priced as the server prices oats: 81 g and 307 kcal a cup. */
function edited(meal: Meal, edits: Edit[]): Meal["items"] {
  return edits.map((e) => {
    const kept = e.from === undefined ? undefined : meal.items[e.from];
    if (e.canonical === undefined && kept !== undefined) return kept;
    const cups = e.measure === "g" ? (e.amount ?? 0) / 81 : (e.amount ?? 0);
    return item(Math.round(81 * cups * 10) / 10, Math.round(307 * cups)) as Meal["items"][number];
  });
}
const sum = (items: Meal["items"]) => ({
  kcalPoint: items.reduce((n, i) => n + i.kcalPoint, 0),
  kcalLow: items.reduce((n, i) => n + i.kcalLow, 0),
  kcalHigh: items.reduce((n, i) => n + i.kcalHigh, 0),
  proteinG: items.reduce((n, i) => n + i.proteinG, 0),
  carbsG: items.reduce((n, i) => n + i.carbsG, 0),
  fatG: items.reduce((n, i) => n + i.fatG, 0),
});

/** A server holding the person's meals: GET lists them newest first, POST keeps one, DELETE removes one. */
function foodServer(food: Food, more: Record<string, Route> = {}) {
  const server = fakeServer({
    "/v1/auth/refresh": ok({ tokens: tokens(2) }),
    "/v1/nutrition/targets": () => ({ status: 200, body: food.targets ?? targets() }),
    "/v1/nutrition/foods": ok({ items: [OATS] }),
    "/v1/nutrition/meals/preview": ok({ items: [item(81, 307)], totals: totals(307) }),
    ...more,
  });
  const ask: Ask = async (url: string, init: AskInit) => {
    const path = new URL(url).pathname;
    const method = init.method ?? "GET";
    const body = init.body === undefined ? undefined : (JSON.parse(init.body) as Record<string, unknown>);
    const id = /^\/v1\/nutrition\/meals\/([0-9a-f-]{36})$/.exec(path)?.[1];
    const [, of, part] = /^\/v1\/nutrition\/meals\/([0-9a-f-]{36})\/(measures|preview)$/.exec(path) ?? [];
    const answer = (reply: Reply) => ({ ok: reply.status < 300, status: reply.status, json: () => Promise.resolve(reply.body) });
    if (path === "/v1/nutrition/foods/recent") {
      server.asked.push({ method, path, body, headers: init.headers ?? {} });
      return answer({ status: 200, body: { items: food.recent ?? [] } });
    }
    if (of !== undefined) {
      server.asked.push({ method, path, body, headers: init.headers ?? {} });
      const meal = food.meals.find((m) => m.id === of);
      if (meal === undefined) return answer({ status: 404, body: { error: "not_found", message: "Not found", requestId: "r" } });
      if (part === "measures") return answer({ status: 200, body: { measures: meal.items.map(() => OATS.measures) } });
      const items = edited(meal, (body as { items: Edit[] }).items);
      return answer({ status: 200, body: { items, totals: sum(items) } });
    }
    if (path !== "/v1/nutrition/meals" && id === undefined) return server.ask(url, init);
    server.asked.push({ method, path, body, headers: init.headers ?? {} });
    if (method === "PATCH" && id !== undefined && body !== undefined) {
      if (food.patch === "lost") return lost() as never;
      // As the server: only a change to the foods carries the version it was made from, so only it is refused.
      if (food.patch === "changed" && (body as { items?: unknown }).items !== undefined) return answer({ status: 409, body: { error: "meal_changed", message: "This meal has changed since it was opened. Open it again.", requestId: "r" } });
      const at = food.meals.findIndex((m) => m.id === id);
      const meal = food.meals[at];
      if (meal === undefined) return answer({ status: 404, body: { error: "not_found", message: "Not found", requestId: "r" } });
      const change = body as { changeId: string; mealName?: string; mealType?: string; takenAt?: string; items?: Edit[] };
      food.made = food.made ?? [];
      let now = meal;
      if (!food.made.includes(change.changeId)) {
        food.made.push(change.changeId);
        const items = change.items === undefined ? meal.items : edited(meal, change.items);
        now = {
          ...meal,
          mealName: change.mealName ?? meal.mealName,
          mealType: (change.mealType ?? meal.mealType) as Meal["mealType"],
          takenAt: change.takenAt ?? meal.takenAt,
          items,
          totals: sum(items),
          itemsVersion: change.items === undefined ? meal.itemsVersion : `v${String(food.made.length + 1)}`,
        };
        food.meals = food.meals.map((m, i) => (i === at ? now : m));
      }
      if (food.patch === "made_lost") return lost() as never;
      return answer({ status: 200, body: { meal: now } });
    }
    if (method === "DELETE" && id !== undefined) {
      const had = food.meals.some((m) => m.id === id);
      food.meals = food.meals.filter((m) => m.id !== id);
      return answer(had ? { status: 204, body: undefined } : { status: 404, body: { error: "not_found", message: "Not found", requestId: "r" } });
    }
    if (method === "POST" && body !== undefined) {
      const sent = body as { id: string; mealName: string; takenAt: string; mealType?: string };
      if (food.save !== undefined) {
        const reply = food.save(sent);
        if (reply.status < 300 && !food.meals.some((m) => m.id === sent.id)) food.meals = [savedMeal(sent.id, sent), ...food.meals];
        return answer(reply);
      }
      const known = food.meals.find((m) => m.id === sent.id);
      if (known !== undefined) return answer({ status: 200, body: { meal: known } });
      const meal = savedMeal(sent.id, sent);
      food.meals = [meal, ...food.meals];
      return answer({ status: 201, body: { meal } });
    }
    if (food.listFails === true) return answer({ status: 503, body: { error: "unavailable", message: "Try again.", requestId: "r" } });
    const newest = [...food.meals].sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt));
    return answer({ status: 200, body: { items: newest, nextCursor: null } });
  };
  return { ...server, ask };
}

async function openFood(food: Food, store = files().store, more: Record<string, Route> = {}) {
  const server = foodServer(food, more);
  await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={store} />);
  await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
  return server;
}

const posts = (server: ReturnType<typeof foodServer>) => server.asked.filter((a) => a.method === "POST" && a.path === "/v1/nutrition/meals");
const deletes = (server: ReturnType<typeof foodServer>) => server.asked.filter((a) => a.method === "DELETE");
const patches = (server: ReturnType<typeof foodServer>) => server.asked.filter((a) => a.method === "PATCH");

/** Opens one of the Food tab's own tabs (32c-i): Meals, What to eat or Week. */
async function foodTab(name: "Meals" | "What to eat" | "Week") {
  await fireEvent.press(await screen.findByRole("tab", { name }));
}

/** Adds a cup of oats to Breakfast from the Food tab's Meals. */
async function addOats() {
  await foodTab("Meals");
  await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
  await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
  await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" }));
  const add = await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" });
  await fireEvent.press(add);
  // On the meal's list; then one save keeps the meal (Kd, 2026-10-30).
  await fireEvent.press(await screen.findByRole("button", { name: "Save meal to Breakfast" }));
}

describe("the worst thing: a meal is never lost or counted twice, and no calorie cut is shown that the health rules hold back", () => {
  it("somebody whose health answer holds back a cut sees the plan's own calories and why, and no smaller number", async () => {
    const held = { ...PLAN, noCalorieCut: true };
    await openFood({ meals: [], targets: targets({ targets: held, appTargets: held }) });
    expect(await screen.findByText("Your plan has no calorie cut, so these calories keep your weight.")).toBeTruthy();
    expect(screen.getByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
    expect(screen.getByText(/^2,300 kcal left/)).toBeTruthy();
    // Every calorie figure on the page is the plan's own 2,300, or none eaten: never a smaller target.
    const figures = screen
      .getAllByText(/[\d,]+ kcal/)
      .flatMap((t) => String(t.props.children instanceof Array ? t.props.children.join("") : t.props.children).match(/[\d,]+(?= kcal)/g) ?? []);
    expect(figures.length).toBeGreaterThan(0);
    expect(figures.filter((n) => n !== "2,300" && n !== "0")).toEqual([]);
  });

  it("a meal logged with no signal waits on the phone, survives a restart, and is saved once when the signal is back", async () => {
    const phone = files();
    const food: Food = { meals: [], save: () => lost() };
    const first = await openFood(food, phone.store);
    await addOats();
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    expect(await screen.findByText("Waiting to send")).toBeTruthy();
    await waitFor(() => {
      expect(posts(first).length).toBeGreaterThan(0);
    });
    expect(food.meals).toEqual([]);
    const waiting = JSON.parse(phone.kept.get(RAVI.id) ?? "") as { entries: { meal: { id: string } }[] };
    expect(waiting.entries).toHaveLength(1);
    const id = waiting.entries[0]?.meal.id ?? "";
    await screen.unmount();

    // The app opened again, the signal back.
    delete food.save;
    const second = await openFood(food, phone.store);
    await waitFor(() => {
      expect(food.meals.map((m) => m.id)).toEqual([id]);
    });
    expect(posts(second).map((p) => (p.body as { id: string }).id)).toEqual([id]);
    await waitFor(() => {
      expect(screen.queryByText("Waiting to send")).toBeNull();
    });
    expect(await screen.findByText("1 × cup · 81 g")).toBeTruthy();
    expect(JSON.parse(phone.kept.get(RAVI.id) ?? "")).toEqual({ version: 1, entries: [], refused: [] });
  });

  it("a meal removed while its save had no answer is removed on the server after it, and never comes back", async () => {
    const food: Food = { meals: [], save: () => lost() };
    const server = await openFood(food);
    await addOats();
    await fireEvent.press(await screen.findByRole("button", { name: /^Oats, rolled, 307 kcal, waiting to send$/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove meal" }));
    // The signal is back as the person says yes.
    delete food.save;
    await fireEvent.press(screen.getByRole("button", { name: "Remove meal" }));
    expect(await screen.findByText("Oats, rolled removed.")).toBeTruthy();
    await waitFor(() => {
      expect(deletes(server)).toHaveLength(1);
    });
    const writes = server.asked.filter((a) => a.path.startsWith("/v1/nutrition/meals") && a.method !== "GET").map((a) => a.method);
    expect(writes.at(-1)).toBe("DELETE");
    expect(writes.slice(0, -1).every((m) => m === "POST")).toBe(true);
    expect(food.meals).toEqual([]);
    expect(screen.getByText("No breakfast logged yet.")).toBeTruthy();
  });
});

describe("the day's food", () => {
  it("shows the rings against the person's numbers, what is left today, and each meal in its section", async () => {
    const now = new Date();
    const breakfast = savedMeal("11111111-1111-4111-8111-111111111111", {
      mealName: "Oats, rolled",
      takenAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 30).toISOString(),
      mealType: "breakfast",
    });
    await openFood({ meals: [breakfast] });
    expect(await screen.findByLabelText("Calories, 307 of 2,300 kcal")).toBeTruthy();
    expect(screen.getByLabelText("Remaining today, 1,993 kcal left")).toBeTruthy();
    expect(screen.getByText("of 2,300 kcal")).toBeTruthy();
    for (const [name, left] of [["Protein", "109 g left"], ["Carbs", "225 g left"], ["Fat", "70 g left"]] as const) {
      const part = screen.getByLabelText(new RegExp(`^${name}, `));
      expect(within(part).getByText(left)).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: "Oats, rolled, 307 kcal" })).toBeTruthy();
    expect(screen.getByText("No lunch logged yet.")).toBeTruthy();
  });

  it("adds a food by search and measure, sending the measure and the meal's own id", async () => {
    const server = await openFood({ meals: [] });
    await addOats();
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    await waitFor(() => {
      expect(posts(server)).toHaveLength(1);
    });
    const body = posts(server)[0]?.body as Record<string, unknown>;
    expect(body).toMatchObject({ mealName: "Oats, rolled", mealType: "breakfast", items: [{ canonical: "oats_rolled", measure: "usda-1", amount: 1 }] });
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" })).toBeTruthy();
  });

  it("removes a meal only after asking, and says so in its section", async () => {
    const meal = savedMeal("22222222-2222-4222-8222-222222222222", { mealName: "Oats, rolled", takenAt: new Date().toISOString(), mealType: "lunch" });
    const food: Food = { meals: [meal] };
    const server = await openFood(food);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove meal" }));
    expect(screen.getByText("Remove this meal?")).toBeTruthy();
    expect(deletes(server)).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Keep it" }));
    expect(deletes(server)).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Remove meal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove meal" }));
    expect(await screen.findByText("Oats, rolled removed.")).toBeTruthy();
    await waitFor(() => {
      expect(deletes(server).map((d) => d.path)).toEqual([`/v1/nutrition/meals/${meal.id}`]);
    });
    expect(food.meals).toEqual([]);
  });

  it("with an answer missing, names it and opens setup", async () => {
    await openFood({ meals: [], targets: targets({ targets: null, appTargets: null, missing: ["heightCm"] }) });
    expect(await screen.findByText(/^To see your daily calories and macros, answer /)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Answer now" }));
    expect(await screen.findByTestId("setup")).toBeTruthy();
  });

  it("goes back a day, where nothing can be added, and not past today", async () => {
    await openFood({ meals: [] });
    const next = await screen.findByRole("button", { name: "This is today" });
    expect(next.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole("button", { name: "Previous day" }));
    // The day shown is said in the plate's title and on Pick a day (32c-i).
    expect(await screen.findByText("Macros · Yesterday")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Yesterday, pick a day" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add to Breakfast" })).toBeNull();
  });
});

describe("what the numbers are, and where they come from", () => {
  it("a scanned meal's estimate says so beside the food and makes its calories about; the data's credit is named", async () => {
    const scanned = savedMeal("33333333-3333-4333-8333-333333333333", { mealName: "Lunch plate", takenAt: new Date().toISOString(), mealType: "lunch" });
    scanned.items = [{ ...scanned.items[0], nutritionSource: "estimate" } as Meal["items"][number]];
    await openFood({ meals: [scanned] });
    const row = await screen.findByRole("button", { name: "Lunch plate, about 307 kcal" });
    expect(within(row).getByText("1 × cup · 81 g · estimate")).toBeTruthy();
    expect(screen.getByText(/^about 1,993 kcal left/)).toBeTruthy();
    expect(screen.queryByText(/USDA FoodData Central/)).toBeNull();
  });

  it("a USDA food on the day carries USDA's credit behind the ⓘ, and a hand-checked food in the search reads Verified", async () => {
    const meal = savedMeal("44444444-4444-4444-8444-444444444444", { mealName: "Oats, rolled", takenAt: new Date().toISOString(), mealType: "breakfast" });
    const server = foodServer({ meals: [meal] }, { "/v1/nutrition/foods": ok({ items: [{ ...OATS, source: "curated" }] }) });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files().store} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    // Kd, 2026-12-21 (43d): the credit is one small round ⓘ under the list, its words under it once pressed.
    const info = await screen.findByRole("button", { name: "Where the food data comes from" });
    expect(screen.queryByRole("link", { name: "USDA FoodData Central" })).toBeNull();
    await fireEvent.press(info);
    expect(await screen.findByRole("link", { name: "USDA FoodData Central" })).toBeTruthy();
    await fireEvent.press(info);
    expect(screen.queryByRole("link", { name: "USDA FoodData Central" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    expect(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup, Verified" })).toBeTruthy();
    expect(screen.queryByText(/Our list/)).toBeNull();
  });

  const pickPackaged = async (packaged: Record<string, unknown>) => {
    const server = foodServer({ meals: [] }, { "/v1/nutrition/foods": ok({ items: [{ ...OATS, source: "usda", packaged }] }) });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files().store} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" }));
  };

  it("a product picked in the search says what its barcode says: why to check it, and its allergens", async () => {
    await pickPackaged({ check: "doesnt_add_up", allergens: ["milk"], mayContain: ["nuts"], listedAsTyped: [], allergensFrom: "openfoodfacts" });
    expect(await screen.findByText("These numbers don’t add up. Check the pack.")).toBeTruthy();
    expect(screen.getByText(/Milk/)).toBeTruthy();
    expect(screen.getByText(/Nuts/)).toBeTruthy();
  });

  it("a packaged product with no allergens listed never reads as safe once picked", async () => {
    await pickPackaged({ check: "fine", allergens: [], mayContain: [], listedAsTyped: [], allergensFrom: null });
    expect(await screen.findByText("No allergens listed. Check the pack.")).toBeTruthy();
  });

  it("a packaged product in the search carries Open Food Facts' licence notice", async () => {
    const server = foodServer({ meals: [] }, { "/v1/nutrition/foods": ok({ items: [{ ...OATS, source: "openfoodfacts" }] }) });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files().store} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup, Packaged product" });
    await fireEvent.press(lastInfo());
    expect(await screen.findByRole("link", { name: "Open Database License (ODbL)" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Food Facts" })).toBeTruthy();
  });
});

/** The ⓘ under the search's list: the last on screen, under the day's own. */
function lastInfo(): ReturnType<typeof screen.getByRole> {
  const last = screen.getAllByRole("button", { name: "Where the food data comes from" }).at(-1);
  if (last === undefined) throw new Error("no ⓘ on screen");
  return last;
}

describe("a dish of the UK's table (43d)", () => {
  it("brings the credits into view once each time the ⓘ opens them, as they open below the screen's edge", async () => {
    const onOpen = jest.fn();
    await render(<Credits sources={new Set(["usda", "uk"])} onOpen={onOpen} />);
    const info = screen.getByRole("button", { name: "Where the food data comes from" });
    await fireEvent.press(info);
    const words = screen.getByText(/^UK food data from/);
    await fireEvent(words, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 80 } } });
    await fireEvent(words, "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 90 } } });
    expect(onOpen).toHaveBeenCalledTimes(1);
    await fireEvent.press(info);
    expect(screen.queryByText(/^UK food data from/)).toBeNull();
    await fireEvent.press(info);
    await fireEvent(screen.getByText(/^UK food data from/), "layout", { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 80 } } });
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it("names nothing under it and carries the UK's licence behind the ⓘ", async () => {
    const raita = { ...OATS, canonical: "usda_cofid_1101700832", name: "Raita, yogurt and gram flour, homemade", source: "usda" };
    const server = foodServer({ meals: [] }, { "/v1/nutrition/foods": ok({ items: [raita] }) });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files().store} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "raita");
    await screen.findByRole("button", { name: "Raita, yogurt and gram flour, homemade, 307 kcal · 1 cup" });
    expect(screen.queryByText("USDA")).toBeNull();
    // The worst thing: a dish that holds milk never reads as having no allergens (43d round one).
    expect(screen.queryByText(/No allergens listed/)).toBeNull();
    expect(screen.getByText("Have a food allergy? Always check the label.")).toBeTruthy();
    await fireEvent.press(lastInfo());
    expect(await screen.findByRole("link", { name: "Open Government Licence v3.0" })).toBeTruthy();
    expect(screen.getByText(/Contains public sector information licensed under the/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "USDA FoodData Central" })).toBeNull();
  });
});

describe("picking a day", () => {
  it("opens a month, goes to the day pressed, and offers no day after today", async () => {
    await openFood({ meals: [] });
    await fireEvent.press(await screen.findByRole("button", { name: "Today, pick a day" }));
    expect(screen.getAllByText("Pick a day")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Next month" }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole("button", { name: "Previous month" }));
    const now = new Date();
    const fifteenth = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const label = `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][fifteenth.getDay()] ?? ""}, 15 ${
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][fifteenth.getMonth()] ?? ""
    }`;
    await fireEvent.press(screen.getByRole("button", { name: label }));
    expect(await screen.findByRole("button", { name: `${label}, pick a day` })).toBeTruthy();
    expect(screen.getAllByText("Pick a day")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Add to Breakfast" })).toBeNull();
  });
});

describe("round one's findings, on the screen", () => {
  it("a meal the server has just saved stays on the day though the next read of the day fails", async () => {
    const food: Food = { meals: [] };
    await openFood(food);
    await screen.findByText("No breakfast logged yet.");
    food.listFails = true;
    await addOats();
    await waitFor(() => {
      expect(food.meals).toHaveLength(1);
    });
    expect(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" })).toBeTruthy();
    expect(screen.queryByText("Waiting to send")).toBeNull();
    expect(screen.getByLabelText("Calories, 307 of 2,300 kcal")).toBeTruthy();
  });

  it("a meal saved and then changed, before a read of the day holds either, is one row counted once", async () => {
    const food: Food = { meals: [] };
    await openFood(food);
    await screen.findByText("No breakfast logged yet.");
    food.listFails = true;
    await addOats();
    await waitFor(() => {
      expect(food.meals).toHaveLength(1);
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Edit" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Big oats");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(food.meals[0]?.mealName).toBe("Big oats");
    });
    await waitFor(() => {
      expect(screen.queryByText("Waiting to send")).toBeNull();
    });
    expect(screen.getAllByRole("button", { name: /, 307 kcal/ }).map((b) => String(b.props.accessibilityLabel))).toEqual(["Big oats, 307 kcal"]);
    expect(screen.getByLabelText("Calories, 307 of 2,300 kcal")).toBeTruthy();
  });

  it("a meal just removed stays off the day though the next read of the day fails", async () => {
    const meal = savedMeal("55555555-5555-4555-8555-555555555555", { mealName: "Oats, rolled", takenAt: new Date().toISOString(), mealType: "lunch" });
    const food: Food = { meals: [meal] };
    await openFood(food);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    food.listFails = true;
    await fireEvent.press(screen.getByRole("button", { name: "Remove meal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove meal" }));
    await waitFor(() => {
      expect(food.meals).toEqual([]);
    });
    expect(screen.queryByRole("button", { name: "Oats, rolled, 307 kcal" })).toBeNull();
    expect(screen.getByText("No lunch logged yet.")).toBeTruthy();
  });

  it("a meal logged before its numbers came back makes the day's figures not known, and says why", async () => {
    const server = foodServer({ meals: [], save: () => lost() }, { "/v1/nutrition/meals/preview": () => lost() });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files().store} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Save meal to Breakfast" }));
    expect(await screen.findByText("1 meal is waiting for its numbers. They come once it is sent.")).toBeTruthy();
    expect(screen.getByLabelText("Calories, not known of 2,300 kcal")).toBeTruthy();
    expect(screen.queryByText(/kcal left/)).toBeNull();
  });

  it("a meal the server refuses for its shape is said in the app's own words, never the server's codes", async () => {
    await openFood({
      meals: [],
      save: () => ({ status: 400, body: { error: "validation_error", message: "takenAt: custom", requestId: "r" } }),
    });
    await addOats();
    expect(await screen.findByText("Oats, rolled wasn’t saved. This meal couldn’t be saved. Add it again.")).toBeTruthy();
    expect(screen.queryByText(/takenAt/)).toBeNull();
  });
});

describe("the re-check's finding", () => {
  it("two quick presses on Add keep one meal", async () => {
    // The phone's file is slow to write, so the second press lands while the first is still being kept.
    let written: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      written = resolve;
    });
    const phone = files();
    const store = (userId: string): TextStore => ({
      read: phone.store(userId).read,
      write: async (text) => {
        await slow;
        await phone.store(userId).write(text);
      },
    });
    const server = await openFood({ meals: [] }, store);
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" }));
    const keep = await screen.findByRole("button", { name: "Save meal to Breakfast" });
    await fireEvent.press(keep);
    await fireEvent.press(keep);
    written();
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    await waitFor(() => {
      expect(posts(server).length).toBeGreaterThan(0);
    });
    expect(new Set(posts(server).map((p) => (p.body as { id: string }).id)).size).toBe(1);
    expect(screen.getAllByRole("button", { name: /^Oats, rolled, 307 kcal/ })).toHaveLength(1);
  });
});

describe("changing a logged meal (32b-ii-a)", () => {
  const LUNCH = "66666666-6666-4666-8666-666666666666";
  const halfPastMidnight = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 30).toISOString();
  };
  const lunch = () => savedMeal(LUNCH, { mealName: "Oats, rolled", takenAt: halfPastMidnight(), mealType: "lunch" });

  it("the worst thing: a meal renamed and moved with no signal waits, survives a restart, and is changed once", async () => {
    const phone = files();
    const food: Food = { meals: [lunch()], patch: "made_lost" };
    const first = await openFood(food, phone.store);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Edit" }));
    await fireEvent.changeText(screen.getByLabelText("Name"), "Big oats");
    await fireEvent.press(screen.getByRole("radio", { name: "Dinner" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Big oats updated.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Big oats, 307 kcal, waiting to send" })).toBeTruthy();
    expect(screen.getByText("No lunch logged yet.")).toBeTruthy();
    await waitFor(() => {
      expect(patches(first).length).toBeGreaterThan(0);
    });
    await screen.unmount();

    // The app opened again, the signal back: the change is sent again under its own id, and made once.
    delete food.patch;
    const second = await openFood(food, phone.store);
    await waitFor(() => {
      expect(screen.queryByText("Waiting to send")).toBeNull();
    });
    const ids = [...patches(first), ...patches(second)].map((p) => (p.body as { changeId: string }).changeId);
    expect(new Set(ids).size).toBe(1);
    expect(ids.length).toBeGreaterThan(1);
    expect(food.made).toHaveLength(1);
    expect(food.meals[0]).toMatchObject({ mealName: "Big oats", mealType: "dinner" });
    expect(patches(second)[0]?.body).toEqual({ mealName: "Big oats", mealType: "dinner", changeId: ids[0] });
    expect(await screen.findByRole("button", { name: "Big oats, 307 kcal" })).toBeTruthy();
    expect(JSON.parse(phone.kept.get(RAVI.id) ?? "")).toEqual({ version: 1, entries: [], refused: [] });
  });

  it("a food saved from a photo keeps what the photo saw as its name, with the food its numbers are from under it (33b-ii)", async () => {
    const fromPhoto = lunch();
    fromPhoto.items = fromPhoto.items.map((it) => ({ ...it, seenAs: "Porridge" }));
    await openFood({ meals: [fromPhoto] });
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    expect(await screen.findByText("Porridge")).toBeTruthy();
    // The food its numbers are from, and no list named after it (43d).
    expect(screen.getAllByText("Oats, rolled").length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByRole("button", { name: "Change Porridge, Oats, rolled, 1 × cup · 81 g" }));
    expect(await screen.findByText("Logged: 1 × cup · 81 g · 307 kcal")).toBeTruthy();
    expect(screen.getAllByText("Porridge").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Oats, rolled").length).toBeGreaterThan(0);
  });

  it("changes a food's amount with the server's numbers, and the day's totals follow", async () => {
    const food: Food = { meals: [lunch()] };
    const server = await openFood(food);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Change Oats, rolled, 1 × cup · 81 g" }));
    expect(screen.getByText("Logged: 1 × cup · 81 g · 307 kcal")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "More" }));
    expect(await screen.findByText("461 kcal · Meal total 461 kcal")).toBeTruthy();
    expect(screen.getByText("= 122 g")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Oats, rolled updated.")).toBeTruthy();
    await waitFor(() => {
      expect(patches(server)).toHaveLength(1);
    });
    expect(patches(server)[0]?.body).toMatchObject({ items: [{ from: 0, canonical: "oats_rolled", measure: "usda-1", amount: 1.5 }], itemsVersion: "v1" });
    expect(await screen.findByLabelText("Calories, 461 of 2,300 kcal")).toBeTruthy();
  });

  it("a food that is a part of one dish opens at its grams, and saved untouched keeps them (round one, High 1)", async () => {
    const shared = { ...item(81, 307), measure: { id: "dish", name: "Bowl", amount: 1, share: 0.5 } };
    const two = { ...lunch(), mealName: "Shared bowl", items: [shared, { ...item(81, 307), name: "Banana", canonical: "banana", measure: { id: "dish", name: "Bowl", amount: 1, share: 0.5 } }] as Meal["items"] };
    two.totals = sum(two.items);
    const server = await openFood({ meals: [two] }, undefined, { "/v1/nutrition/dishware": ok({ items: [], nextCursor: null }) });
    await fireEvent.press(await screen.findByRole("button", { name: "Shared bowl, 614 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Change Oats, rolled, Part of Bowl, full · 81 g" }));
    // Not the whole bowl of oats: what it weighs.
    expect(await screen.findByText("307 kcal · Meal total 614 kcal")).toBeTruthy();
    expect(screen.getByLabelText("Amount").props.value).toBe("81");
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(patches(server)).toHaveLength(1);
    });
    expect(patches(server)[0]?.body).toMatchObject({ items: [{ from: 0, canonical: "oats_rolled", measure: "g", amount: 81 }, { from: 1 }] });
  });

  it("removes one food only after asking, and offers no removal of a meal's only food", async () => {
    const two = { ...lunch(), mealName: "Lunch plate", items: [item(81, 307), { ...item(40, 152), name: "Banana", canonical: "banana" }] as Meal["items"] };
    two.totals = sum(two.items);
    const food: Food = { meals: [two] };
    const server = await openFood(food);
    await fireEvent.press(await screen.findByRole("button", { name: "Lunch plate, 459 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Change Oats, rolled, 1 × cup · 81 g" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove from meal" }));
    expect(screen.getByText("Remove Oats, rolled?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Keep it" }));
    expect(patches(server)).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Remove from meal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove food" }));
    expect(await screen.findByText("Oats, rolled removed from Lunch plate.")).toBeTruthy();
    await waitFor(() => {
      expect(food.meals[0]?.items.map((i) => i.name)).toEqual(["Banana"]);
    });
    expect(patches(server)[0]?.body).toMatchObject({ items: [{ from: 1 }], itemsVersion: "v1" });
    expect(await screen.findByLabelText("Calories, 152 of 2,300 kcal")).toBeTruthy();

    await fireEvent.press(await screen.findByRole("button", { name: "Lunch plate, 152 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: /^Change Banana/ }));
    expect(screen.queryByRole("button", { name: "Remove from meal" })).toBeNull();
  });

  it("a meal still waiting to be sent keeps its foods as they are until it is sent", async () => {
    await openFood({ meals: [], save: () => lost() });
    await addOats();
    await fireEvent.press(await screen.findByRole("button", { name: /^Oats, rolled, 307 kcal, waiting to send$/ }));
    expect(screen.getByText("You can change its foods once it’s sent.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Change Oats/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("a change made after the meal was changed on another device is said, and the meal stays as the server has it", async () => {
    const food: Food = { meals: [lunch()], patch: "changed" };
    await openFood(food);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Change Oats, rolled, 1 × cup · 81 g" }));
    await fireEvent.press(await screen.findByRole("button", { name: "More" }));
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Your change to Oats, rolled wasn’t saved. The meal was changed on another device. Open it and make the change again."),
    ).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "OK" }));
    expect(screen.queryByText(/wasn’t saved/)).toBeNull();
  });

  it("moves a meal's time a quarter of an hour at a time, and sends only the time", async () => {
    const food: Food = { meals: [lunch()] };
    const server = await openFood(food);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByText("12:30 AM")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Later" }));
    await fireEvent.press(screen.getByRole("button", { name: "Later" }));
    expect(screen.getByText("1:00 AM")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(patches(server)).toHaveLength(1);
    });
    expect(patches(server)[0]?.body).toEqual({ takenAt: new Date(Date.parse(halfPastMidnight()) + 30 * 60_000).toISOString(), changeId: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown });
  });
});

describe("previously logged foods (32b-ii-a)", () => {
  const recentOats: RecentFood = {
    canonical: "oats_rolled",
    source: "usda",
    add: { measure: "usda-1", amount: 1.5 },
    item: { ...item(121.5, 461), measure: { id: "usda-1", name: "cup", amount: 1.5 } } as RecentFood["item"],
    measures: OATS.measures,
  };

  it("Add to a meal opens on the foods logged before; the + opens one at the amount last had, logged only on Add", async () => {
    const server = await openFood({ meals: [], recent: [recentOats] });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Lunch" }));
    expect(await screen.findByText("Previously logged")).toBeTruthy();
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled" }));
    expect(screen.getByLabelText("Amount").props.value).toBe("1.5");
    expect(posts(server)).toHaveLength(0);
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" }));
    expect(posts(server)).toHaveLength(0);
    await fireEvent.press(await screen.findByRole("button", { name: "Save meal to Lunch" }));
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    await waitFor(() => {
      expect(posts(server)).toHaveLength(1);
    });
    expect(posts(server)[0]?.body).toMatchObject({ mealName: "Oats, rolled", mealType: "lunch", items: [{ canonical: "oats_rolled", measure: "usda-1", amount: 1.5 }] });
    // The credit is behind the ⓘ under the list (43d).
    expect(screen.getAllByRole("button", { name: "Where the food data comes from" }).length).toBeGreaterThan(0);
  });

  it("with no signal, a food logged before is added at the amount last had with its numbers then, and waits to send", async () => {
    await openFood({ meals: [], recent: [recentOats], save: () => lost() }, undefined, { "/v1/nutrition/meals/preview": () => lost() });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Lunch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Save meal to Lunch" }));
    expect(await screen.findByRole("button", { name: "Oats, rolled, 461 kcal, waiting to send" })).toBeTruthy();
    expect(screen.getByLabelText("Calories, 461 of 2,300 kcal")).toBeTruthy();
  });

  it("a food logged before opens at the amount last had, to change before it is added", async () => {
    const server = await openFood({ meals: [], recent: [recentOats] });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Lunch" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 1.5 × cup · 122 g, 461 kcal" }));
    expect(screen.getByLabelText("Amount").props.value).toBe("1.5");
    expect(screen.getByRole("radio", { name: "cup · 81 g" }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("button", { name: "More" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Save meal to Lunch" }));
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    await waitFor(() => {
      expect(posts(server)).toHaveLength(1);
    });
    expect(posts(server)[0]?.body).toMatchObject({ mealType: "lunch", items: [{ canonical: "oats_rolled", measure: "usda-1", amount: 2 }] });
  });

  it("a search hides the recent foods, and an empty search brings them back", async () => {
    await openFood({ meals: [], recent: [recentOats] });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Lunch" }));
    expect(await screen.findByText("Previously logged")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oat");
    expect(screen.queryByText("Previously logged")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Search food"), "");
    expect(await screen.findByText("Previously logged")).toBeTruthy();
  });
});

describe("the ten figures (34b)", () => {
  const figures = { forWhom: "women aged 19 to 30", amounts: { fiberG: { kind: "about", amount: 25 }, sugarsG: null, satFatG: { kind: "most", amount: 20 }, unsatFatG: null, sodiumMg: { kind: "most", amount: 2300 }, potassiumMg: { kind: "about", amount: 2600 }, calciumMg: { kind: "about", amount: 1000 }, ironMg: { kind: "about", amount: 18 }, magnesiumMg: { kind: "about", amount: 310 }, vitaminDUg: { kind: "about", amount: 15 } } };
  const MORE = { fiberG: 11.9, sugarsG: 2.7, satFatG: 0.1, unsatFatG: null, sodiumMg: 3, potassiumMg: 554, calciumMg: 29, ironMg: 5, magnesiumMg: 54, vitaminDUg: 0 };
  const twoFoods = (): Meal => {
    const meal = savedMeal("66666666-6666-4666-8666-666666666666", { mealName: "Lunch", takenAt: new Date().toISOString(), mealType: "lunch" });
    const known = { ...item(150, 174), name: "Lentils", more: MORE } as Meal["items"][number];
    const estimate = { ...item(200, 500), name: "Pizza", nutritionSource: "estimate" } as Meal["items"][number];
    return { ...meal, items: [known, estimate] };
  };
  const daily = { "/v1/nutrition/daily-amounts": () => ({ status: 200, body: figures }) };

  it("the worst thing: a day with a food missing its sodium marks the total, names the food, with whose amount it is and that it is no goal", async () => {
    await openFood({ meals: [twoFoods()] }, undefined, daily);
    await fireEvent.press(await screen.findByRole("button", { name: "Nutrients" }));
    expect(await screen.findByLabelText("Sodium, 3 mg*. Limit 2,300 mg. 0% of the limit, from the foods that give it")).toBeTruthy();
    expect(screen.getByLabelText("Iron, 5 mg*. Recommended 18 mg. 28% of the recommended amount, from the foods that give it")).toBeTruthy();
    expect(screen.getByLabelText("Unsaturated fat, No data")).toBeTruthy();
    // The pantry (32c-ii-a): iron's leaf at 5 of 18 mg reads 28 %, with the * its value has, as Pizza gives
    // no iron (round one, H1); it is filled. A nutrient with no figure has no percent and no fill.
    expect(within(screen.getByTestId("jar-ironMg")).getByText("28%*")).toBeTruthy();
    expect(within(screen.getByTestId("jar-ironMg")).getByTestId("jar-fill")).toBeTruthy();
    expect(within(screen.getByTestId("jar-unsatFatG")).queryByText(/%/)).toBeNull();
    expect(within(screen.getByTestId("jar-unsatFatG")).queryByTestId("jar-fill")).toBeNull();
    expect(screen.getByText("* Some data is missing for Pizza.")).toBeTruthy();
    expect(screen.getByText("Daily amounts for women aged 19 to 30.")).toBeTruthy();
    expect(screen.getByText("These are general guidelines, not goals set by the app.")).toBeTruthy();
    expect(screen.getByText("Pregnancy or a health condition can change them.")).toBeTruthy();
    expect(screen.getByText("The saturated fat limit is the US Daily Value.")).toBeTruthy();
    expect(screen.getByText("Sources: Health Canada and the US FDA.")).toBeTruthy();
  });

  it("a saved meal shows its own figures", async () => {
    await openFood({ meals: [twoFoods()] }, undefined, daily);
    await fireEvent.press(await screen.findByRole("button", { name: /^Lunch, / }));
    const links = await screen.findAllByRole("button", { name: "Nutrients" });
    await fireEvent.press(links[links.length - 1] as NonNullable<(typeof links)[number]>);
    expect(await screen.findByText("Nutrients · Lunch")).toBeTruthy();
    expect(screen.getByLabelText("Calcium, 29 mg*. Recommended 1,000 mg. 3% of the recommended amount, from the foods that give it")).toBeTruthy();
  });

  it("the amounts not loading still shows the figures, and says nothing about whose they are", async () => {
    await openFood({ meals: [twoFoods()] });
    await fireEvent.press(await screen.findByRole("button", { name: "Nutrients" }));
    expect(await screen.findByLabelText("Sodium, 3 mg*")).toBeTruthy();
    expect(screen.queryByText(/^Daily amounts/)).toBeNull();
  });

  it("a packaged food says its values are from the label, and somebody with no age or gender is told whose amounts they read", async () => {
    const meal = twoFoods();
    const pack = { ...item(15, 67), name: "Parle-G", canonical: "off_8901719101038", nutritionSource: "openfoodfacts", more: MORE } as Meal["items"][number];
    await openFood({ meals: [{ ...meal, items: [pack] }] }, undefined, { "/v1/nutrition/daily-amounts": () => ({ status: 200, body: { ...figures, forWhom: null } }) });
    await fireEvent.press(await screen.findByRole("button", { name: "Nutrients" }));
    expect(await screen.findByText("Packaged food values are from the label.")).toBeTruthy();
    expect(screen.getByText("Daily amounts are the US Daily Values used on food labels.")).toBeTruthy();
    expect(screen.queryByText("The saturated fat limit is the US Daily Value.")).toBeNull();
  });

  it("answers changed in setup read the amounts again: a woman is not left with a man's", async () => {
    const hers = { ...figures, amounts: { ...figures.amounts, ironMg: { kind: "about", amount: 18 } } };
    const his = { forWhom: "men aged 19 to 30", amounts: { ...figures.amounts, ironMg: { kind: "about", amount: 8 } } };
    let now: unknown = his;
    await openFood(
      { meals: [twoFoods()], targets: targets({ targets: null, appTargets: null, missing: ["heightCm"] }) },
      undefined,
      { "/v1/nutrition/daily-amounts": () => ({ status: 200, body: now }) },
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Answer now" }));
    const setup = await screen.findByTestId("setup");
    now = hers;
    await fireEvent(setup, "requestClose");
    await fireEvent.press(await screen.findByRole("button", { name: "Nutrients" }));
    expect(await screen.findByLabelText("Iron, 5 mg*. Recommended 18 mg. 28% of the recommended amount, from the foods that give it")).toBeTruthy();
    expect(screen.getByText("Daily amounts for women aged 19 to 30.")).toBeTruthy();
  });

  it("a meal waiting to send marks the day's figures and says why", async () => {
    const server = foodServer({ meals: [], save: () => lost() }, { "/v1/nutrition/meals/preview": () => lost() });
    await render(<App extra={extra} ask={server.ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files().store} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Save meal to Breakfast" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Nutrients" }));
    expect(await screen.findByText("* A meal waiting to send isn’t counted yet.")).toBeTruthy();
    expect(screen.getByLabelText("Sodium, No data")).toBeTruthy();
  });

  it("a day cut short by the pages read marks its figures and says why", async () => {
    const whole = twoFoods();
    const lentils = whole.items[0];
    const meal = { ...whole, items: lentils === undefined ? [] : [lentils] };
    const server = foodServer({ meals: [meal] }, daily);
    const ask: Ask = (url, init) =>
      new URL(url).pathname === "/v1/nutrition/meals" && (init.method ?? "GET") === "GET"
        ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ items: new URL(url).searchParams.has("cursor") ? [] : [meal], nextCursor: "next" }) })
        : server.ask(url, init);
    await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files().store} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    const links = await screen.findAllByRole("button", { name: "Nutrients" });
    await fireEvent.press(links[0] as NonNullable<(typeof links)[number]>);
    expect(await screen.findByText("* Meals this far back couldn’t all be read.")).toBeTruthy();
    expect(await screen.findByLabelText("Fibre, 11.9 g*. Recommended 25 g. 48% of the recommended amount, from the foods that give it")).toBeTruthy();
  });

  it("an empty day offers no list", async () => {
    await openFood({ meals: [] }, undefined, daily);
    await screen.findByText("No lunch logged yet.");
    expect(screen.queryByRole("button", { name: "Nutrients" })).toBeNull();
  });
});

describe("your week in food (34f-ii)", () => {
  const eaten = (kcal: number, band: "under" | "on" | "over") => ({
    meals: 3, kcal, proteinG: 90, carbsG: 260, fatG: 70, bands: { kcal: band, proteinG: "under", carbsG: "on", fatG: "on" },
  });
  const facts = {
    kcal: { under: 2, on: 3, over: 1, judged: 6 },
    proteinG: { under: 6, on: 0, over: 0, judged: 6 },
    carbsG: { under: 0, on: 6, over: 0, judged: 6 },
    fatG: { under: 0, on: 6, over: 0, judged: 6 },
  };
  const week = (span: 7 | 30 = 7) => foodWeekReply(span, (back) => (back === 0 ? {} : eaten(2000 + back, back === 1 ? "over" : "on")), facts);

  it("the worst thing: today's bar is the rings' own numbers, never a half day judged, and yesterday is yesterday's", async () => {
    await openFood({ meals: [] }, undefined, { "/v1/nutrition/food-week": () => ({ status: 200, body: week() }) });
    await foodTab("Week");
    expect(await screen.findByText("Calories were on target on 3 of 6 days.")).toBeTruthy();
    expect(screen.getByLabelText("Today, no meals")).toBeTruthy();
    expect(screen.getAllByLabelText(/, 2,001 kcal of 2,300 kcal, over target$/)).toHaveLength(1);
    await addOats();
    await foodTab("Week");
    // The server still says today has none; the bar says what the plate says.
    expect(await screen.findByLabelText("Today, 307 kcal of 2,300 kcal, so far")).toBeTruthy();
    expect(screen.getByLabelText("Calories, 307 of 2,300 kcal")).toBeTruthy();
  });

  it("is read again once the server takes a meal", async () => {
    const server = await openFood({ meals: [] });
    await foodTab("Week");
    await screen.findByText("Your week shows here once you log meals.");
    const reads = () => server.asked.filter((a) => a.path === "/v1/nutrition/food-week").length;
    const before = reads();
    await addOats();
    await waitFor(() => { expect(reads()).toBeGreaterThan(before); });
  });

  it("the Week tab: any of the four figures, 7 or 30 days, and every fact in words", async () => {
    const server = foodServer({ meals: [] });
    const asked: string[] = [];
    const ask: Ask = (url, init) => {
      if (new URL(url).pathname !== "/v1/nutrition/food-week") return server.ask(url, init);
      asked.push(new URL(url).search);
      const body = week(new URL(url).searchParams.get("days") === "30" ? 30 : 7);
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
    };
    await render(<App extra={extra} ask={ask} store={memoryStore(kept(1))} wait={noWait} mealStore={files().store} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Food" }));
    await foodTab("Week");
    expect(await screen.findByText("Protein was under target on all 6 days.")).toBeTruthy();
    expect(screen.getByText("Carbs were on target on all 6 days.")).toBeTruthy();
    expect(screen.getByText("Fat was on target on all 6 days.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Protein" }));
    expect(screen.getAllByLabelText(/, 90 g of 120 g, under target$/)).toHaveLength(6);
    expect(screen.getByText("Line: your daily target, 120 g today")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "30 days" }));
    await waitFor(() => { expect(screen.getAllByLabelText(/, 90 g of 120 g, under target$/)).toHaveLength(29); });
    expect(asked).toContain("?days=30");
  });

  it("with no daily numbers: bars keyed No target, and a button to set them on the Week tab", async () => {
    const none = foodWeekReply(7, (back) => ({ targets: null, ...(back === 0 ? {} : { meals: 2, kcal: 1800 }) }));
    await openFood({ meals: [] }, undefined, { "/v1/nutrition/food-week": () => ({ status: 200, body: none }) });
    await foodTab("Week");
    expect(await screen.findByText("Set your daily numbers to compare your days.")).toBeTruthy();
    expect(screen.getByText("No target")).toBeTruthy();
    expect(screen.queryByText("On target")).toBeNull();
    expect(screen.getByRole("button", { name: "Set daily numbers" })).toBeTruthy();
  });

  it("a week that could not load says so, and Try again reads it", async () => {
    let fails = true;
    await openFood({ meals: [] }, undefined, {
      "/v1/nutrition/food-week": () => (fails ? { status: 503, body: { error: "unavailable", message: "Try again.", requestId: "r" } } : { status: 200, body: week() }),
    });
    await foodTab("Week");
    expect(await screen.findByText("Your week couldn’t load.")).toBeTruthy();
    fails = false;
    await fireEvent.press(screen.getByRole("button", { name: "Load your week again" }));
    expect(await screen.findByText("Calories were on target on 3 of 6 days.")).toBeTruthy();
  });
});

describe("the Food tab drawn again (32c-i)", () => {
  const short = (d: Date) =>
    `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()] ?? ""}, ${String(d.getDate())} ${
      ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()] ?? ""
    }`;

  it("a plate of the week goes to its day; a day to come is a plate that can't be pressed", async () => {
    await openFood({ meals: [] });
    // Whatever day of the week it is, nothing after today can be reached.
    expect((await screen.findByRole("button", { name: "This is today" })).props.accessibilityState).toMatchObject({ disabled: true });
    const now = new Date();
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      if (d.getTime() <= now.getTime()) continue;
      expect(screen.getByRole("button", { name: short(d) }).props.accessibilityState).toMatchObject({ disabled: true });
    }
    // A week wholly past: the 10th of last month, picked from the month, and another day of its week pressed.
    await fireEvent.press(await screen.findByRole("button", { name: "Today, pick a day" }));
    await fireEvent.press(screen.getByRole("button", { name: "Previous month" }));
    const tenth = new Date(now.getFullYear(), now.getMonth() - 1, 10);
    await fireEvent.press(screen.getByRole("button", { name: short(tenth) }));
    expect(await screen.findByRole("button", { name: `${short(tenth)}, pick a day` })).toBeTruthy();
    const other = new Date(tenth.getFullYear(), tenth.getMonth(), tenth.getDate() + (tenth.getDay() === 1 ? 1 : -((tenth.getDay() + 6) % 7)));
    await fireEvent.press(screen.getByRole("button", { name: short(other) }));
    expect(await screen.findByRole("button", { name: `${short(other)}, pick a day` })).toBeTruthy();
    // The day shown is never pressed again from its own plate.
    expect(screen.getByRole("button", { name: short(other) }).props.accessibilityState).toMatchObject({ selected: true, disabled: true });
  });

  it("Search beside Scan food opens the Add box for the meal that fits the hour, on today", async () => {
    await openFood({ meals: [] });
    await fireEvent.press(await screen.findByRole("button", { name: "Previous day" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Search" }));
    expect(await screen.findByText(`Add to ${mealTypeName(mealTypeAtHour(new Date().getHours()))}`)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Today, pick a day" })).toBeTruthy();
  });

  it("the Add box starts on the hour's meal and saves to the meal picked in it (Kd: what if I want Dinner?)", async () => {
    const server = await openFood({ meals: [] });
    await fireEvent.press(await screen.findByRole("button", { name: "Search" }));
    const hour = mealTypeName(mealTypeAtHour(new Date().getHours()));
    expect(screen.getByRole("radio", { name: hour }).props.accessibilityState).toMatchObject({ selected: true });
    const other = hour === "Dinner" ? "Lunch" : "Dinner";
    await fireEvent.press(screen.getByRole("radio", { name: other }));
    expect(await screen.findByText(`Add to ${other}`)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: `Save meal to ${other}` }));
    await waitFor(() => { expect(posts(server)).toHaveLength(1); });
    expect(posts(server)[0]?.body).toMatchObject({ mealType: other.toLowerCase() });
  });

  it("What to eat from another day says it is for today, and one press goes back there", async () => {
    await openFood({ meals: [] });
    await fireEvent.press(await screen.findByRole("button", { name: "Previous day" }));
    await foodTab("What to eat");
    expect(await screen.findByText("What to eat is for today.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Go to today" }));
    expect(await screen.findByRole("button", { name: "Today, pick a day" })).toBeTruthy();
    expect(screen.queryByText("What to eat is for today.")).toBeNull();
  });

  it("the Nutrients link stays with no daily numbers yet, as it was before the plate", async () => {
    const now = new Date();
    const breakfast = savedMeal("11111111-1111-4111-8111-111111111111", {
      mealName: "Oats, rolled",
      takenAt: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 30).toISOString(),
      mealType: "breakfast",
    });
    await openFood({ meals: [breakfast], targets: targets({ targets: null, appTargets: null, missing: ["heightCm"] }) });
    expect(await screen.findByText(/^To see your daily calories and macros, answer /)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Nutrients" })).toBeTruthy();
  });
});

describe("a meal shows two of its foods (Kd, 2026-11-14)", () => {
  it("See all opens the rest, and opening another meal's closes the first", async () => {
    const now = new Date();
    const at = (h: number, m: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).toISOString();
    const meals = [
      savedMeal("11111111-1111-4111-8111-111111111111", { mealName: "Oats one", takenAt: at(0, 10), mealType: "breakfast" }),
      savedMeal("11111111-1111-4111-8111-111111111112", { mealName: "Oats two", takenAt: at(0, 20), mealType: "breakfast" }),
      savedMeal("11111111-1111-4111-8111-111111111113", { mealName: "Oats three", takenAt: at(0, 30), mealType: "breakfast" }),
      savedMeal("11111111-1111-4111-8111-111111111114", { mealName: "Rice one", takenAt: at(0, 40), mealType: "lunch" }),
      savedMeal("11111111-1111-4111-8111-111111111115", { mealName: "Rice two", takenAt: at(0, 41), mealType: "lunch" }),
      savedMeal("11111111-1111-4111-8111-111111111116", { mealName: "Rice three", takenAt: at(0, 42), mealType: "lunch" }),
    ];
    await openFood({ meals });
    await screen.findByRole("button", { name: "See all 3 in Breakfast" });
    const shown = (word: string) => screen.queryAllByRole("button", { name: new RegExp(`^${word} (one|two|three), `) }).length;
    expect([shown("Oats"), shown("Rice")]).toEqual([2, 2]);
    await fireEvent.press(screen.getByRole("button", { name: "See all 3 in Breakfast" }));
    expect([shown("Oats"), shown("Rice")]).toEqual([3, 2]);
    await fireEvent.press(screen.getByRole("button", { name: "See all 3 in Lunch" }));
    expect([shown("Oats"), shown("Rice")]).toEqual([2, 3]);
    await fireEvent.press(screen.getByRole("button", { name: "Show less of Lunch" }));
    expect([shown("Oats"), shown("Rice")]).toEqual([2, 2]);
    // Every food still counts: each meal's line holds all three.
    expect(screen.getAllByText(/^3 meals · /)).toHaveLength(2);
  });
});

describe("See all only where a food is hidden (32c-i, the re-check's Low)", () => {
  it("a meal whose third food waits to send shows all three and no See all", async () => {
    // Earlier today, at whatever hour this runs: a share of the day so far, never a minute still to come, which just after
    // midnight put a saved food after the one added now.
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const at = (m: number) => new Date(midnight + ((now.getTime() - midnight) * m) / 60).toISOString();
    const meals = [
      savedMeal("11111111-1111-4111-8111-111111111121", { mealName: "Oats one", takenAt: at(10), mealType: "breakfast" }),
      savedMeal("11111111-1111-4111-8111-111111111122", { mealName: "Oats two", takenAt: at(20), mealType: "breakfast" }),
    ];
    await openFood({ meals, save: () => lost() });
    await addOats();
    expect(await screen.findByText("Waiting to send")).toBeTruthy();
    // Just added, the meal is open whole; closed, its waiting food is still shown and nothing is hidden.
    await fireEvent.press(screen.getByRole("button", { name: "Show less of Breakfast" }));
    expect(screen.getByText("Waiting to send")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Oats( one| two|, rolled)/ })).toHaveLength(3);
    expect(screen.queryByRole("button", { name: /^See all \d+ in Breakfast$/ })).toBeNull();
  });
});

describe("33e: a food the phone cannot read never jams the diary", () => {
  const today = (h: number, m: number): string => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).toISOString();
  };
  /** A meal a newer server sends that this app version cannot read: its food above the ceiling it knows. */
  const unreadable = (id: string, takenAt: string): Meal => {
    const meal = savedMeal(id, { mealName: "Coconut oil", takenAt, mealType: "lunch" });
    const first = meal.items[0];
    return { ...meal, items: first === undefined ? [] : [{ ...first, per100g: { kcal: 950, proteinG: 0, carbsG: 0, fatG: 100 } }] };
  };
  const recentOats: RecentFood = {
    canonical: "oats_rolled",
    source: "usda",
    add: { measure: "usda-1", amount: 1.5 },
    item: { ...item(121.5, 461), measure: { id: "usda-1", name: "cup", amount: 1.5 } } as RecentFood["item"],
    measures: OATS.measures,
  };

  it("a day of three meals, one this app cannot read, draws the two and says why, never \"couldn't load\"", async () => {
    await openFood({
      meals: [
        savedMeal("11111111-1111-4111-8111-111111111111", { mealName: "Oats, rolled", takenAt: today(0, 30), mealType: "breakfast" }),
        savedMeal("22222222-2222-4222-8222-222222222222", { mealName: "Oats again", takenAt: today(0, 40), mealType: "lunch" }),
        unreadable("33333333-3333-4333-8333-333333333333", today(0, 50)),
      ],
    });
    expect(await screen.findByText("1 meal can’t be shown here. Update the app to see it.")).toBeTruthy();
    expect(screen.getByText("1 meal isn’t counted. Update the app to see it.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Oats, rolled, 307 kcal" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Oats again, 307 kcal" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Coconut oil/ })).toBeNull();
    expect(screen.queryByText("Your meals couldn’t load.")).toBeNull();
    expect(screen.getByLabelText("Calories, 614 of 2,300 kcal")).toBeTruthy();
  });

  it("a search whose one food this app cannot read draws the rest, never \"No connection\"", async () => {
    await openFood({ meals: [] }, undefined, { "/v1/nutrition/foods": ok({ items: [{ ...OATS, canonical: "oats_newer", name: "Oats, newer", measures: [] }, OATS] }) });
    await foodTab("Meals");
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    await fireEvent.changeText(screen.getByLabelText("Search food"), "oats");
    expect(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" })).toBeTruthy();
    expect(screen.queryByText(/Oats, newer/)).toBeNull();
    expect(screen.queryByText("No connection. Try again.")).toBeNull();
  });

  it("\"Previously logged\" with one food this app cannot read shows the other", async () => {
    const newer = { ...recentOats, canonical: "oil_newer", item: { ...recentOats.item, name: "Oil, newer", canonical: "oil_newer", per100g: { kcal: 950, proteinG: 0, carbsG: 0, fatG: 100 } } } as RecentFood;
    await openFood({ meals: [], recent: [newer, recentOats] });
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Lunch" }));
    expect(await screen.findByText("Previously logged")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Add Oats, rolled" })).toBeTruthy();
    expect(screen.queryByText(/Oil, newer/)).toBeNull();
  });

  it("a meal the server keeps failing on reads \"Couldn’t be saved yet\", and the next meal logged still lands", async () => {
    let first: string | null = null;
    const food: Food = {
      meals: [],
      save: (body) => {
        first ??= body.id;
        return body.id === first
          ? { status: 500, body: { error: "internal_error", message: "Something went wrong", requestId: "r" } }
          : { status: 201, body: { meal: savedMeal(body.id, { mealName: "Oats, rolled", takenAt: new Date().toISOString(), mealType: "breakfast" }) } };
      },
    };
    const server = await openFood(food);
    await addOats();
    await waitFor(() => {
      expect(posts(server).length).toBeGreaterThan(0);
    });
    await addOats();
    await waitFor(() => {
      expect(food.meals.map((m) => m.id)).toHaveLength(1);
    });
    expect(food.meals[0]?.id).not.toBe(first);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal, waiting to send" }));
    expect(await screen.findByText("Couldn’t be saved yet. Trying again.")).toBeTruthy();
    expect(screen.queryByText("Saved on this phone. It’s sent when you’re online.")).toBeNull();
  });
});

describe("33g: the Food page's small faults (the food hunt, 2026-11-30)", () => {
  const LUNCH = "77777777-7777-4777-8777-777777777777";
  const noonToday = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 30).toISOString();
  };
  const hourMeal = () => mealTypeName(mealTypeAtHour(new Date().getHours()));

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("B2: a meal logged while the day could not load is drawn at once, above the line that says the rest couldn't load", async () => {
    await openFood({ meals: [], listFails: true, save: () => lost() });
    expect(await screen.findByText("Your meals couldn’t load.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Search" }));
    await fireEvent.changeText(await screen.findByLabelText("Search food"), "oats");
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal · 1 cup" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add Oats, rolled · 307 kcal" }));
    await fireEvent.press(await screen.findByRole("button", { name: `Save meal to ${hourMeal()}` }));
    expect(await screen.findByText("Oats, rolled added.")).toBeTruthy();
    expect(screen.getByText("Waiting to send")).toBeTruthy();
    expect(screen.getByText("Your other meals couldn’t load.")).toBeTruthy();
    expect(screen.queryByText("Your meals couldn’t load.")).toBeNull();
  });

  it("B3: a page left open past midnight is on the new today when the app comes back", async () => {
    const listeners: ((state: string) => void)[] = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      listeners.push(handler as (state: string) => void);
      return { remove: () => undefined };
    });
    await openFood({ meals: [] });
    expect(await screen.findByText("Today’s Macros")).toBeTruthy();
    // The phone's clock a day on, as after a night with the app left open. Only "now" moves; no timer is faked.
    const RealDate = Date;
    const later = RealDate.now() + 24 * 60 * 60 * 1000;
    class NextDay extends RealDate {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(later);
        else super(...(args as [string]));
      }
      static override now() {
        return later;
      }
    }
    global.Date = NextDay as DateConstructor;
    try {
      await act(async () => {
        for (const one of listeners) one("active");
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(await screen.findByText("Today’s Macros")).toBeTruthy();
      expect(screen.queryByText("Macros · Yesterday")).toBeNull();
      expect(screen.getByRole("button", { name: "Add to Breakfast" })).toBeTruthy();
    } finally {
      global.Date = RealDate;
    }
  });

  it("B3: a page left open past midnight is on the new today when its tab is opened again", async () => {
    await openFood({ meals: [] });
    expect(await screen.findByText("Today’s Macros")).toBeTruthy();
    const RealDate = Date;
    const later = RealDate.now() + 24 * 60 * 60 * 1000;
    class NextDay extends RealDate {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(later);
        else super(...(args as [string]));
      }
      static override now() {
        return later;
      }
    }
    global.Date = NextDay as DateConstructor;
    try {
      await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
      await fireEvent.press(screen.getByRole("tab", { name: "Food" }));
      expect(await screen.findByText("Today’s Macros")).toBeTruthy();
      expect(screen.queryByText("Macros · Yesterday")).toBeNull();
    } finally {
      global.Date = RealDate;
    }
  });

  it("C3: a logged food's amount over what the server takes is said, and Save waits", async () => {
    await openFood({ meals: [savedMeal(LUNCH, { mealName: "Oats, rolled", takenAt: noonToday(), mealType: "lunch" })] });
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Change Oats, rolled, 1 × cup · 81 g" }));
    // 124 cups of 81 g is 10.04 kg.
    await fireEvent.changeText(await screen.findByLabelText("Amount"), "124");
    expect(await screen.findByText("That comes to more than 10 kg. Pick a smaller amount.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("B3: a day picked by hand stays picked when the app comes back", async () => {
    await openFood({ meals: [] });
    await fireEvent.press(await screen.findByRole("button", { name: "Previous day" }));
    expect(await screen.findByText("Macros · Yesterday")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Dashboard" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Food" }));
    expect(await screen.findByText("Macros · Yesterday")).toBeTruthy();
  });

  it("B4: two quick taps on Remove food remove it once, with no false warning", async () => {
    let written: () => void = () => undefined;
    let slowNow = false;
    const phone = files();
    const store = (userId: string): TextStore => ({
      read: phone.store(userId).read,
      write: async (text) => {
        if (slowNow) await new Promise<void>((resolve) => { written = resolve; });
        await phone.store(userId).write(text);
      },
    });
    const two = { ...savedMeal(LUNCH, { mealName: "Lunch plate", takenAt: noonToday(), mealType: "lunch" }), items: [item(81, 307), { ...item(40, 152), name: "Banana", canonical: "banana" }] as Meal["items"] };
    two.totals = sum(two.items);
    const server = await openFood({ meals: [two] }, store);
    await fireEvent.press(await screen.findByRole("button", { name: "Lunch plate, 459 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Change Oats, rolled, 1 × cup · 81 g" }));
    await fireEvent.press(screen.getByRole("button", { name: "Remove from meal" }));
    const remove = screen.getByRole("button", { name: "Remove food" });
    const press = remove.props.onClick as (event: object) => void;
    slowNow = true;
    await act(async () => {
      press({});
      press({});
      await Promise.resolve();
    });
    slowNow = false;
    written();
    expect(await screen.findByText("Oats, rolled removed from Lunch plate.")).toBeTruthy();
    await waitFor(() => { expect(patches(server)).toHaveLength(1); });
    expect(screen.queryByText(/wasn’t saved/)).toBeNull();
  });

  it("B6: a change not kept because too much is waiting leaves Save to press again, and the line goes once the rest is sent", async () => {
    const listeners: ((state: string) => void)[] = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      listeners.push(handler as (state: string) => void);
      return { remove: () => undefined };
    });
    const phone = files();
    // The phone holds the most it may: yesterday's meals, waiting with no signal.
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const entries = Array.from({ length: 500 }, (_, i) => {
      const id = `88888888-8888-4888-8888-${String(i).padStart(12, "0")}`;
      return { kind: "save", meal: { id, body: { id, mealName: "Snack", takenAt: yesterday, items: [{ canonical: "oats_rolled", grams: 40 }] }, items: null, totals: null, tried: false } };
    });
    phone.kept.set(RAVI.id, JSON.stringify({ version: 1, entries }));
    const food: Food = { meals: [savedMeal(LUNCH, { mealName: "Oats, rolled", takenAt: noonToday(), mealType: "lunch" })], save: () => lost() };
    await openFood(food, phone.store);
    await fireEvent.press(await screen.findByRole("button", { name: "Oats, rolled, 307 kcal" }));
    await fireEvent.press(screen.getByRole("button", { name: "Change Oats, rolled, 1 × cup · 81 g" }));
    await fireEvent.press(await screen.findByRole("button", { name: "More" }));
    expect(await screen.findByText("461 kcal · Meal total 461 kcal")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Too many changes are waiting to be sent. Go online to send them, then make this one.")).toBeTruthy();
    await waitFor(() => { expect(screen.getByRole("button", { name: "Save" })).not.toBeDisabled(); });
    // The signal is back for a moment: the app comes to the front, the first waiting meal goes, and the line
    // goes with it, as the list is now shorter.
    let took = false;
    food.save = (sent) => {
      if (took) return lost();
      took = true;
      return { status: 201, body: { meal: savedMeal(sent.id, sent as unknown as { mealName: string; takenAt: string }) } };
    };
    await act(async () => {
      for (const one of listeners) one("active");
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await waitFor(() => {
      expect(screen.queryByText("Too many changes are waiting to be sent. Go online to send them, then make this one.")).toBeNull();
    });
  });

  it("B8: a past day's big plate is measured by the target that day had, as its small plate is", async () => {
    const kept2000 = { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 };
    await openFood({ meals: [] }, undefined, {
      "/v1/nutrition/food-week": () => ({ status: 200, body: foodWeekReply(7, (back) => (back === 1 ? { targets: kept2000, targetsOfTheDay: true } : {})) }),
    });
    expect(await screen.findByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Previous day" }));
    expect(await screen.findByLabelText("Calories, 0 of 2,000 kcal")).toBeTruthy();
    expect(screen.getByText("of 2,000 kcal")).toBeTruthy();
    // Today is still today's own.
    await fireEvent.press(screen.getByRole("button", { name: "Next day" }));
    expect(await screen.findByLabelText("Calories, 0 of 2,300 kcal")).toBeTruthy();
  });
});

// ── 14f: how the person eats, asked where Food needs it ─────────────────────────────────────────────────────────────

describe("how the person eats, asked where Food needs it (14f)", () => {
  const SETUP = "/v1/users/me/onboarding";
  const saved = (server: ReturnType<typeof foodServer>) => server.asked.filter((a) => a.path === SETUP && a.body !== undefined).map((a) => a.body);
  const off = (name: string | RegExp): unknown => {
    const state: unknown = within(screen.getByTestId("sheet")).getByRole("button", { name }).props.accessibilityState;
    return typeof state === "object" && state !== null && "disabled" in state ? state.disabled : undefined;
  };
  const answerBoth = async (last: string) => {
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByRole("header", { name: "How do you eat?" })).toBeTruthy();
    await waitFor(() => {
      expect(off("2 meals a day")).toBe(false);
    });
    expect(off(last)).toBe(true);
    await fireEvent.press(sheet.getByRole("button", { name: /^Vegetarian, no eggs\./ }));
    await fireEvent.press(sheet.getByRole("button", { name: "3 meals a day" }));
    await waitFor(() => {
      expect(off(last)).toBe(false);
    });
    await fireEvent.press(sheet.getByRole("button", { name: last }));
  };

  // The worst thing this job could do: somebody who eats no meat is suggested meat because setup no longer asked. Food's
  // first actions ask how they eat before anything goes on, so the meal ideas and plans are never on a guess.
  it("Add to Breakfast asks how the person eats first, and the food search opens only once both answers are saved", async () => {
    const held = setupAnswers();
    const server = await openFood({ meals: [] }, files().store, { [SETUP]: held.route });
    await foodTab("Meals");
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    expect(screen.queryByLabelText("Search food")).toBeNull();
    await answerBoth("Continue");
    expect(await screen.findByLabelText("Search food")).toBeTruthy();
    expect(saved(server)).toEqual([{ diet: "vegetarian" }, { mealsPerDay: 3 }]);
  });

  it("Search asks first too; ✕ opens nothing, and the next press asks again", async () => {
    const held = setupAnswers();
    await openFood({ meals: [] }, files().store, { [SETUP]: held.route });
    await fireEvent.press(await screen.findByRole("button", { name: "Search" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByRole("button", { name: "Search" })).toBeTruthy();
    await fireEvent.press(sheet.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTestId("sheet")).toBeNull();
    });
    expect(screen.queryByLabelText("Search food")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Search" }));
    await answerBoth("Search");
    expect(await screen.findByLabelText("Search food")).toBeTruthy();
  });

  it("Scan food asks first, its last button Scan food", async () => {
    await openFood({ meals: [] }, files().store, { [SETUP]: setupAnswers().route });
    await fireEvent.press(await screen.findByRole("button", { name: "Scan food" }));
    const sheet = within(await screen.findByTestId("sheet"));
    expect(sheet.getByRole("header", { name: "How do you eat?" })).toBeTruthy();
    expect(sheet.getByRole("button", { name: "Scan food" })).toBeTruthy();
  });

  it("with both answers given nothing is asked: Add to Breakfast opens the food search at once", async () => {
    await openFood({ meals: [] }, files().store, { [SETUP]: setupAnswers({ diet: "vegan", mealsPerDay: 4 }).route });
    await foodTab("Meals");
    await fireEvent.press(await screen.findByRole("button", { name: "Add to Breakfast" }));
    expect(await screen.findByLabelText("Search food")).toBeTruthy();
    expect(screen.queryByRole("header", { name: "How do you eat?" })).toBeNull();
  });

  it("What to eat says the answers with Change, which opens the same box on them", async () => {
    await openFood({ meals: [] }, files().store, { [SETUP]: setupAnswers({ diet: "vegan", mealsPerDay: 4 }).route });
    await foodTab("What to eat");
    const line = within(await screen.findByTestId("food-answers"));
    expect(line.getByText("Vegan")).toBeTruthy();
    expect(line.getByText(" · 4 meals a day")).toBeTruthy();
    await fireEvent.press(line.getByRole("button", { name: "Change how you eat" }));
    const sheet = within(await screen.findByTestId("sheet"));
    await waitFor(() => {
      expect((sheet.getByRole("button", { name: /^Vegan\./ }).props.accessibilityState as { selected: boolean }).selected).toBe(true);
    });
    expect(sheet.getByRole("button", { name: "Done" })).toBeTruthy();
  });

  it("answers that do not load hold nothing up: Search opens at once", async () => {
    await openFood({ meals: [] }, files().store, { [SETUP]: lost });
    await fireEvent.press(await screen.findByRole("button", { name: "Search" }));
    expect(await screen.findByLabelText("Search food")).toBeTruthy();
  });
});
